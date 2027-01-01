import ExcelJS, { Workbook, Worksheet } from 'exceljs';

import { Championship, eventStandings, seasonStandings } from './championship';
import type { RaceRecord } from './race-history.service';
import { accumulate, lapTimes, penaltyMs, Stats } from './race-results';
import { Chart, sheetRef, writeWorkbook } from './workbook-charts';

type Translate = (key: string) => string;
type Item = RaceRecord['results'][number];

function duration(ms: number) {
  return Number.isFinite(ms) ? ms / 86400000 : null;
}

function calc(formula: string, result: number) {
  return {formula, result};
}

function table(book: Workbook, name: string, headers: string[], times: number[] = [], title?: string) {
  const sheet = book.addWorksheet(name, {
    views: [{state: 'frozen', xSplit: 1, ySplit: title ? 2 : 1}],
    pageSetup: {orientation: 'landscape', fitToPage: true, fitToHeight: 0, fitToWidth: 1}
  });
  if (title) {
    sheet.mergeCells(1, 1, 1, headers.length);
    sheet.getCell('A1').value = title;
    sheet.getCell('A1').font = {bold: true, size: 14, color: {argb: 'FF124765'}};
    sheet.getRow(1).height = 26;
  }
  const row = sheet.addRow(headers);
  row.height = 22;
  row.eachCell((cell, index) => {
    cell.font = {bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF126677'}};
    const column = sheet.getColumn(index);
    column.width = Math.max(16, Math.min(45, cell.text.length + 5));
    if (times.includes(index)) {
      column.numFmt = '[h]:mm:ss.000';
    }
  });
  return sheet;
}

function highlight(sheet: Worksheet, column: string, fastest = false) {
  const first = sheet.getCell('A1').isMerged ? 3 : 2;
  if (sheet.rowCount < first) {
    return;
  }
  const start = column + first;
  const ref = `${start}:${column}${sheet.rowCount}`;
  const formula = fastest ? `AND(ISNUMBER(${start}),${start}=MIN(${column}$${first}:${column}$${sheet.rowCount}))` :
    `${start}=1`;
  sheet.addConditionalFormatting({
    ref, rules: [{type: 'expression', priority: fastest ? 2 : 1, formulae: [formula],
      style: {font: {bold: true, color: {argb: fastest ? 'FF8229AB' : 'FF008048'}}}}]
  });
}

function eventSheet(book: Workbook, t: Translate, pointsRef: string, pointsLength: number, number: number, name: string,
    heats: RaceRecord[], rows: ReturnType<typeof eventStandings>, sources: Map<Item, number>, results: Worksheet, historical: boolean) {
  const resultRef = sheetRef(results);
  const sheet = table(book, `${t('Race Event')} ${number}`, [
    ...['Position', 'Driver', 'Total', 'Fastest lap', 'Incidents', 'Penalty', 'Manual bonus', 'Points'].map(t),
    ...heats.flatMap((_, j) => [`${t('Car')} ${j + 1}`, `${t('Race')} ${j + 1}`]), t('Fastest lap bonus')
  ], [3, 4, 6, ...heats.map((_, j) => 10 + j * 2)], `${name} · ${t('Races')}: ${heats.length}`);
  const bonusColumn = sheet.getColumn(sheet.columnCount).letter;
  const last = rows.length + 2;
  const totals = `C$3:C$${last}`;
  for (const row of rows) {
    const n = sheet.rowCount + 1;
    const refs: number[] = [];
    let incidents = 0;
    let penalty = 0;
    const cells = heats.flatMap(heat => {
      const matches = heat.results.filter(item => item.id < 6 && item.driver.name.trim() == row.driver);
      if (matches.length != 1) {
        return [t(matches.length ? 'Duplicate' : 'Missing'), null];
      }
      const item = matches[0];
      const source = sources.get(item);
      if (row.fastestRaces.has(heat.id)) {
        results.getCell(`O${source}`).value = calc(`${pointsRef}$B$${pointsLength + 2}`, row.fastestBonus / row.fastestRaces.size);
      }
      refs.push(source);
      incidents += item.incidents ?? 0;
      penalty += penaltyMs(heat, item) ?? 0;
      return [item.car || item.summary?.carLabel || `#${item.id + 1}`, Number.isFinite(item.time) ?
        calc(`${resultRef}G${source}`, duration(item.time)) : null];
    });
    const sum = (column: string, value: number) => refs.length ?
      calc(refs.map(r => `${resultRef}${column}${r}`).join('+'), value) : value;
    const rawTimes = heats.map((_, i) => sheet.getColumn(10 + i * 2).letter + n).join('+');
    // Concatenated COUNTIF criteria round Excel time fractions and can count the driver against themselves.
    const best = `D$3:D$${last}`;
    const rank = `1+SUMPRODUCT(ISNUMBER(${totals})*(${totals}<C${n}))` +
      `+SUMPRODUCT((${totals}=C${n})*ISNUMBER(${best})*(${best}<IF(ISNUMBER(D${n}),D${n},1E99)))`;
    sheet.addRow([
      row.position ? (historical ? row.position : calc(rank, row.position)) : t('Incomplete'), row.driver,
      row.position ? (historical ? duration(row.time) :
        calc(`ROUND((${rawTimes}+F${n})*86400000,0)/86400000`, duration(row.time))) : null,
      duration(row.best), sum('L', incidents), sum('M', duration(penalty)), row.bonus,
      row.position ? (historical ? row.points :
        calc(`IF(A${n}<=${pointsLength},INDEX(${pointsRef}$B$2:$B$${pointsLength + 1},A${n}),0)+G${n}+${bonusColumn}${n}`,
          row.points)) : 0,
      ...cells, sum('O', row.fastestBonus)
    ]);
  }
  highlight(sheet, 'A');
  highlight(sheet, 'D', true);
  return sheet;
}

function championshipSheets(book: Workbook, t: Translate, championship: Championship, records: RaceRecord[],
    charts: Chart[], sources: Map<Item, number>, resultSheet: Worksheet) {
  const {bestN, events} = championship;
  const heats = events.map(event => records.filter(record => record.event?.id == event.id && record.options.mode == 'race'));
  const results = events.map((event, i) => eventStandings(event, heats[i], championship.points, championship.fastestLapPoints));
  const standings = seasonStandings(results, bestN);
  const state = events.some((e, i) => heats[i].length && e.state != 'final') ? 'Provisional' : 'Final';
  const placeCount = Math.max(championship.points.length, ...results.flatMap(rows => rows.map(row => row.position)));
  const season = table(book, t('Championship'), [t('Position'), t('Driver'), t('Points'),
    ...Array.from({length: placeCount}, (_, i) => `${t('Position')} ${i + 1}`),
    ...events.map((event, i) => `${i + 1}. ${event.name}`)], [],
    `${championship.name} · ${t(state)} · ${t('Best Race Events to count')}: ${bestN} · ${t('Crossed out = dropped')}`);
  book.views = [{x: 0, y: 0, width: 24000, height: 14000, firstSheet: 0, activeTab: season.id - 1, visibility: 'visible'}];
  const points = table(book, t('Points'), [t('Position'), t('Points')]);
  championship.points.forEach((value, i) => points.addRow([i + 1, value]));
  points.addRow([t('Fastest lap bonus per race'), championship.fastestLapPoints ?? 0]);
  const sheets = events.map((event, i) => eventSheet(book, t, sheetRef(points), championship.points.length, i + 1,
    `${event.name} · ${t({active: 'Active', paused: 'Paused', final: 'Final'}[event.state])}`,
    heats[i], results[i], sources, resultSheet, !!event.classification));
  const progress = table(book, t('Points progression'), [t('Race Event'), ...standings.map(row => row.driver)]);
  const history = events.map((event, i) => {
    progress.addRow([event.name]);
    return seasonStandings(results.slice(0, i + 1), bestN);
  });
  const lines: Chart['series'] = [];
  const size = events.length;
  const limit = Math.min(size, bestN);
  const last = standings.length + 2;
  const prefix = sheetRef(season);
  const firstEventColumn = placeCount + 4;
  const col = (i: number) => season.getColumn(firstEventColumn + i).letter;
  const places = Array.from({length: placeCount}, (_, i) => season.getColumn(4 + i).letter);
  const weight = placeCount + 1;
  standings.forEach((driver, index) => {
    const n = index + 3;
    const row = season.addRow([driver.position, driver.driver, driver.points]);
    const keys = `${col(size)}${n}:${col(2 * size - 1)}${n}`;
    const cutoff = `LARGE(${keys},${limit})`;
    const values = events.map((_, i) => {
      const r = results[i].findIndex(result => result.driver == driver.driver && result.position);
      const key = row.getCell(firstEventColumn + size + i);
      const place = row.getCell(firstEventColumn + 2 * size + i);
      const score = row.getCell(firstEventColumn + i);
      if (r >= 0) {
        const entry = results[i][r];
        const ref = sheetRef(sheets[i]);
        score.value = calc(`${ref}H${r + 3}`, entry.points);
        // Unique ordering: points first, then better place, then earlier event.
        key.value = calc(`(${score.address}*${weight}+${weight}-${ref}A${r + 3})*${size}-${i}`,
          (entry.points * weight + weight - entry.position) * size - i);
        place.value = calc(`IF(${key.address}>=${cutoff},${ref}A${r + 3},0)`,
          driver.counted.includes(entry) ? entry.position : 0);
      } else {
        key.value = 0;
      }
      const points = history[i].find(result => result.driver == driver.driver)?.points ?? 0;
      const range = `${prefix}${col(size)}${n}:${col(size + i)}${n}`;
      progress.getCell(i + 2, index + 2).value = calc(
        `SUMIF(${range},">="&LARGE(${range},${Math.min(limit, i + 1)}),${prefix}${col(0)}${n}:${col(i)}${n})`, points);
      return points;
    });
    const letter = progress.getColumn(index + 2).letter;
    lines.push({label: driver.driver, range: `${sheetRef(progress)}$${letter}$2:$${letter}$${size + 1}`, values});
    row.getCell(3).value = calc(`SUMIF(${keys},">="&${cutoff},${col(0)}${n}:${col(size - 1)}${n})`, driver.points);
    const counts = `${col(2 * size)}${n}:${col(3 * size - 1)}${n}`;
    places.forEach((_, i) => {
      row.getCell(4 + i).value = calc(`COUNTIF(${counts},${i + 1})`, driver.finishes.filter(p => p == i + 1).length);
    });
    const criteria: string[] = [];
    const rank = ['C', ...places].map(letter => {
      const range = `${letter}$3:${letter}$${last}`;
      const cell = `${letter}${n}`;
      const better = `COUNTIFS(${[...criteria, range, `">"&${cell}`].join(',')})`;
      criteria.push(range, cell);
      return better;
    });
    row.getCell(1).value = calc(`1+${rank.join('+')}`, driver.position);
  });
  if (standings.length) {
    for (let i = size; i < size * 3; i++) {
      season.getColumn(firstEventColumn + i).hidden = true;
    }
    season.addConditionalFormatting({
      ref: `${col(0)}3:${col(size - 1)}${last}`,
      rules: [{type: 'expression', priority: 2,
        formulae: [`AND(ISNUMBER(${col(0)}3),${col(size)}3<LARGE($${col(size)}3:$${col(2 * size - 1)}3,${limit}))`],
        style: {font: {strike: true, color: {argb: 'FF777777'}}}}]
    });
  }
  highlight(season, 'A');
  for (let i = 0; i < lines.length; i += 12) {
    charts.push({title: `${t('Points progression')} · ${championship.name}`, series: lines.slice(i, i + 12)});
  }
}

export async function raceWorkbook(records: RaceRecord[], t: Translate, championship?: Championship) {
  const book = new ExcelJS.Workbook();
  book.creator = 'Open Lap';
  book.calcProperties.fullCalcOnLoad = true;
  const charts: Chart[] = [];
  const results = table(book, t('Results'), ['Race', 'Controller', 'Driver', 'Car', 'Position', 'Laps', 'Time',
    'Fastest lap', 'Last lap', 'Pits', 'Finished', 'Incidents', 'Penalty', 'Controller name',
    ...(championship ? ['Fastest lap bonus'] : [])].map(t), [7, 8, 9, 13]);
  const overview = table(book, t('Overview'), ['Race', 'Started (UTC)', 'Mode', 'Entries', 'Championship', 'Race Event', 'Session ID'].map(t));
  const identityHeaders = ['Race', 'Controller', 'Driver', 'Car'].map(t);
  const laps = table(book, t('Lap times'), [...identityHeaders, t('Lap'), t('Time')], [6]);
  const sectors = table(book, t('Sector times'), [...identityHeaders, t('Lap'), t('Sector'), t('Time')], [7]);
  const incidents = table(book, t('Incidents'), [...identityHeaders, t('Incidents'), t('Per incident'), t('Penalty')], [6, 7]);
  const sources = new Map<Item, number>();
  const drivers = new Map<string, Stats>();
  const cars = new Map<string, Stats>();
  const pairs = new Map<string, Map<string, Stats>>();
  const modes = {race: 'Race', qualifying: 'Qualifying', practice: 'Free Practice'};
  records.forEach((record, index) => {
    const heat = index + 1;
    overview.addRow([heat, record.startedAt, t(modes[record.options.mode]), record.results.length,
      record.event?.championship, record.event?.name, record.id]);
    const series: Chart['series'] = [];
    for (const item of record.results) {
      const driver = (record.qualifyingDriver || item.driver.name).trim();
      const controller = !item.summary || item.summary.controllerKnown ? item.id + 1 : null;
      const car = item.car?.trim() || item.summary?.carLabel || (controller ? `#${controller}` : '');
      const identity = [heat, controller, driver, car];
      const penalty = duration(penaltyMs(record, item));
      const row = results.addRow([...identity, item.position + 1, item.summary && !item.laps ? null : item.laps,
        duration(item.time), duration(item.best[0]),
        duration(item.last[0]), item.pits, item.finished, item.incidents, penalty, item.driver.controllerName || item.driver.name]);
      sources.set(item, row.number);
      if (record.options.countIncidents) {
        const n = incidents.rowCount + 1;
        incidents.addRow([...identity, item.incidents, duration(record.options.penaltyMs), calc(`E${n}*F${n}`, penalty)]);
        row.getCell(12).value = calc(`${sheetRef(incidents)}E${n}`, item.incidents);
        row.getCell(13).value = calc(`${sheetRef(incidents)}G${n}`, penalty);
      }
      const first = laps.rowCount + 1;
      const times = lapTimes(item).map(({timeMs, sectorsMs}, i) => {
        laps.addRow([...identity, i + 1, duration(timeMs)]);
        sectorsMs.forEach((time, j) => sectors.addRow([...identity, i + 1, j + 1, duration(time)]));
        return timeMs;
      });
      if (times.length) {
        series.push({label: `#${item.id + 1} ${driver}`, values: times.map(duration),
          range: `${sheetRef(laps)}$F$${first}:$F$${laps.rowCount}`});
      }
      accumulate(drivers, driver, times, item.incidents);
      accumulate(cars, car, times, item.incidents);
      const byCar = pairs.get(driver) || new Map<string, Stats>();
      accumulate(byCar, car, times, item.incidents);
      pairs.set(driver, byCar);
    }
    if (series.length) {
      charts.push({title: `${t('Race')} ${heat} · ${t('Lap times')}`, series, format: '[s].000'});
    }
  });
  highlight(results, 'E');
  highlight(laps, 'F', true);
  if (championship) {
    championshipSheets(book, t, championship, records, charts, sources, results);
  }
  const headers = ['Runs', 'Laps', 'Fastest lap', 'Average lap', 'Std deviation', 'Incidents'].map(t);
  for (const [name, groups, column] of [['Driver', drivers, 'C'], ['Car', cars, 'D']] as const) {
    const sheet = table(book, t(name + ' statistics'), [t(name), ...headers], [4, 5, 6]);
    const ref = sheetRef(results);
    const names = `${ref}${column}$2:${column}$${results.rowCount}`;
    const counts = `${ref}L$2:L$${results.rowCount}`;
    groups.forEach(({runs, laps, best, mean, sumSquares, incidents}, key) => {
      const total = `SUMPRODUCT(--EXACT(${names},A${sheet.rowCount + 1}),${counts})`;
      sheet.addRow([key, runs, laps, duration(best), laps ? duration(mean) : null,
        duration(Math.sqrt(sumSquares / laps)), calc(total, incidents)]);
    });
    highlight(sheet, 'D', true);
  }
  const matrix = table(book, t('Driver vs car'), [t('Driver'), ...cars.keys()],
    Array.from(cars.keys(), (_, i) => i + 2), t('Average lap by driver and car'));
  pairs.forEach((byCar, driver) => matrix.addRow([driver, ...Array.from(cars.keys(), car =>
    byCar.get(car)?.laps ? duration(byCar.get(car).mean) : null)]));
  book.eachSheet(sheet => {
    const header = sheet.getCell('A1').isMerged ? 2 : 1;
    sheet.autoFilter = {from: {row: header, column: 1}, to: {row: sheet.rowCount, column: sheet.getRow(header).cellCount}};
    sheet.eachRow((row, index) => {
      if (index > header) {
        row.eachCell(cell => {
          if (typeof cell.value == 'string') {
            const column = sheet.getColumn(cell.col);
            column.width = Math.max(column.width, Math.min(45, cell.text.length + 3));
          }
        });
      }
    });
  });
  return writeWorkbook(book, t('Charts'), charts);
}
