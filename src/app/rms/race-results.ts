import { TimePipe } from '../shared/time.pipe';
import { LeaderboardItem } from './leaderboard';
import { RaceRecord } from './race-history.service';

export interface Stats {
  runs: number;
  incidents: number;
  laps: number;
  best: number;
  mean: number;
  sumSquares: number;
}

export function accumulate(groups: Map<string, Stats>, key: string, laps: number[], incidents: number) {
  const stats = groups.get(key) || {runs: 0, incidents: 0, laps: 0, best: Infinity, mean: 0, sumSquares: 0};
  stats.runs++;
  stats.incidents += incidents ?? 0;
  for (const lap of laps) {
    if (Number.isFinite(lap)) {
      // Online variance avoids retaining every lap for each grouping.
      const delta = lap - stats.mean;
      stats.laps++;
      stats.mean += delta / stats.laps;
      stats.sumSquares += delta * (lap - stats.mean);
      stats.best = Math.min(stats.best, lap);
    }
  }
  groups.set(key, stats);
}

function spreadsheetText(value: string) {
  return value.replace(/[\t\r\n]+/g, ' ').replace(/^\s*[=+@-]/, "'$&");
}

export function formatRaceResults(items: LeaderboardItem[]): string {
  const time = new TimePipe();
  const leader = items.find(item => item.position == 0);
  return [...items].sort((a, b) => a.id - b.id).map(item => {
    const behind = leader.laps - item.laps;
    let result = time.transform(item.time, 'm:ss.sss');
    if (item.position && result) {
      result = behind ? `+${behind} ${behind == 1 ? 'Lap' : 'Laps'}` :
        time.transform(item.time - leader.time, '+s.sss');
    }
    // Keep one cell per line and prevent spreadsheet formulas in driver names.
    const name = spreadsheetText(item.car || item.driver?.name || '');
    return [
      item.position + 1, item.id + 1, name, result,
      time.transform(item.best[0], 's.sss'), time.transform(item.last[0], 's.sss'),
      item.laps, item.pits
    ].join('\r\n');
  }).join('\r\n');
}

export function csvText(value: string) {
  return '"' + spreadsheetText(value).replace(/"/g, '""') + '"';
}

export function penaltyMs(record: RaceRecord, item: LeaderboardItem) {
  return record.options.countIncidents ? item.incidents * record.options.penaltyMs : null;
}

export function resultsCsv(records: RaceRecord[]) {
  const rows = [
    'Heat;SessionId;StartedAt;Mode;Position;Controller;Driver;Name;Code;Laps;TimeMs;GapMs;LapsBehind;BestLapMs;LastLapMs;Pits;Finished;Car;Incidents;PenaltyMs;Championship;Event;Track;TrackLengthM'
  ];
  records.forEach((record, index) => {
    const leader = record.results[0];
    for (const item of record.results) {
      const race = record.options.mode == 'race';
      const behind = race && (!leader.summary || leader.laps) && (!item.summary || item.laps)
        ? leader.laps - item.laps : null;
      const gap = behind == 0 && Number.isFinite(item.time) && Number.isFinite(leader.time)
        ? item.time - leader.time : null;
      const name = item.driver?.name || '';
      rows.push([
        index + 1, record.id, record.startedAt, record.options.mode, item.position + 1,
        !item.summary || item.summary.controllerKnown ? item.id + 1 : null,
        csvText(record.qualifyingDriver || name), csvText(item.driver?.controllerName || name), csvText(item.driver?.code || ''),
        item.summary && !item.laps ? null : item.laps, Number.isFinite(item.time) ? item.time : null, gap, behind,
        Number.isFinite(item.best[0]) ? item.best[0] : null,
        Number.isFinite(item.last[0]) ? item.last[0] : null, item.pits, item.finished,
        csvText(item.car || item.summary?.carLabel || ''), item.incidents, penaltyMs(record, item),
        csvText(record.event?.championship || ''), csvText(record.event?.name || ''),
        csvText(record.track?.name || ''), record.track?.length
      ].join(';'));
    }
  });
  return '\ufeff' + rows.join('\r\n');
}

export function lapTimes(item: LeaderboardItem) {
  return item.times.slice(0, -1).map((start, i) => {
    const finish = item.times[i + 1][0];
    const crossings = [...start, finish];
    return {
      timeMs: finish - start[0],
      sectorsMs: start.length > 1 ? crossings.slice(1).map((t, j) => t - crossings[j]) : []
    };
  });
}

export function resultsJson(records: RaceRecord[]) {
  return JSON.stringify(records.map((record, index) => ({
    ...record,
    vehicleReferences: 'code',
    heat: index + 1,
    results: record.results.map(item => ({
      ...item,
      controller: item.id + 1,
      position: item.position + 1,
      penaltyMs: penaltyMs(record, item),
      lapTimes: lapTimes(item)
    }))
  })), null, 2);
}
