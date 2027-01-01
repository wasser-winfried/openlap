import type { RaceRecord } from './race-history.service';
import type { RaceOptions } from '../app-settings';
import { penaltyMs } from './race-results';

export const defaultPoints = [6, 5, 4, 3, 2, 1];

export interface RaceTemplate {
  options: RaceOptions;
  drivers: string[];
  cars: string[];
  fuel: string;
}

export interface EventSetup extends RaceTemplate {
  date: string;
  track: RaceRecord['track'];
  fixed: boolean;
}

export interface Championship {
  id: string;
  name: string;
  bestN: number;
  points: number[];
  penaltyMs?: number;
  completed?: boolean;
  fastestLapPoints?: number;
  template?: RaceTemplate;
  events: ChampionshipEvent[];
}

export function newId() {
  return new Date().toISOString() + '-' + Math.random().toString(36).slice(2);
}

export interface ChampionshipEvent {
  id: string;
  name: string;
  state: 'active' | 'paused' | 'final';
  setup?: EventSetup;
  initialGrid?: RaceTemplate;
  raceTarget?: number;
  bonuses: {driver: string, points: number}[];
  classification?: {driver: string, position: number, points: number, time?: number}[];
}

export function applyChampionshipPenalty(record: RaceRecord, penaltyMs?: number): RaceRecord {
  return penaltyMs != null && record.options.mode == 'race' && record.options.countIncidents &&
    record.options.penaltyMs != penaltyMs
    ? {...record, options: {...record.options, penaltyMs}} : record;
}

export interface EventResult {
  driver: string;
  time: number;
  best: number;
  heats: number;
  position: number;
  bonus: number;
  fastestRaces: Set<string>;
  fastestBonus: number;
  points: number;
}

export function raceEntries(heat: RaceRecord) {
  const cars = heat.results.filter(item => item.id < 6);
  const laps = Math.max(...cars.map(item => item.laps));
  return cars.map(item => {
    const driver = item.driver.name.trim();
    const unique = driver && !cars.some(other => other != item && other.driver.name.trim() == driver);
    const finished = unique && item.finished && (item.summary || laps > 0 && item.laps == laps) && Number.isFinite(item.time);
    return {
      driver, item, unique,
      time: finished ? item.time + (penaltyMs(heat, item) ?? 0) : Infinity,
      best: item.best[0] > 0 ? item.best[0] : Infinity
    };
  });
}

export function qualifyingOrder(records: RaceRecord[]) {
  const best = new Map<string, number>();
  for (const record of records) {
    if (record.options.mode != 'qualifying') {
      continue;
    }
    for (const item of record.results) {
      const driver = (record.qualifyingDriver || item.driver.name).trim();
      const lap = item.best[0];
      if (item.id < 6 && driver && lap > 0 && Number.isFinite(lap) && lap < (best.get(driver) ?? Infinity)) {
        best.set(driver, lap);
      }
    }
  }
  return [...best].map(([driver, lap]) => ({driver, lap}))
    .sort((a, b) => a.lap - b.lap || a.driver.localeCompare(b.driver));
}

export function eventStartOrder(records: RaceRecord[]) {
  const previous = records.find(record => record.options.mode == 'race');
  return previous ? raceEntries(previous).filter(entry => entry.unique)
    .sort((a, b) => a.item.laps - b.item.laps || b.time - a.time || b.item.position - a.item.position)
    .map(entry => entry.driver) : qualifyingOrder(records).map(entry => entry.driver);
}

export function raceSummary(heat: RaceRecord, rows: EventResult[]) {
  const entries = raceEntries(heat);
  const time = Math.min(...entries.map(entry => entry.time));
  const winners = entries.filter(entry => Number.isFinite(time) && entry.time == time);
  const fastest = entries.filter(entry => rows.some(row => row.driver == entry.driver && row.fastestRaces.has(heat.id)));
  return {
    heat, time, winners: winners.map(entry => entry.driver).join(', '),
    best: fastest[0]?.best, fastest: fastest.map(entry => entry.driver).join(', ')
  };
}

export function eventStandings(event: ChampionshipEvent, heats: RaceRecord[], points = defaultPoints,
    fastestLapPoints = 0): EventResult[] {
  const drivers = new Map<string, EventResult>();
  const races = heats.map(raceEntries);
  for (const entries of races) {
    for (const {driver, time, best} of entries) {
      const row = drivers.get(driver) || {
        driver, time: 0, best: Infinity, heats: 0, position: 0, bonus: 0, fastestRaces: new Set<string>(),
        fastestBonus: 0, points: 0
      };
      drivers.set(driver, row);
      if (!Number.isFinite(time)) {
        continue;
      }
      row.heats++;
      row.time += time;
      row.best = Math.min(row.best, best);
    }
  }

  // Eligibility depends on the whole event, so even an earlier race's bonus can change.
  races.forEach((entries, i) => {
    const eligible = entries.filter(entry => drivers.get(entry.driver).heats == heats.length && Number.isFinite(entry.best));
    const best = Math.min(...eligible.map(entry => entry.best));
    for (const entry of eligible) {
      if (entry.best == best) {
        drivers.get(entry.driver).fastestRaces.add(heats[i].id);
      }
    }
  });

  const rows = [...drivers.values()].sort((a, b) =>
    b.heats - a.heats || a.time - b.time || a.best - b.best || a.driver.localeCompare(b.driver)
  );
  if (event.classification) {
    const classified = new Set(event.classification.map(row => row.driver));
    return [...event.classification.map(({driver, position, points: total, time}) => {
      const row = drivers.get(driver);
      return {
        driver, position, points: total, time: time ?? (row?.heats && row.heats == heats.length ? row.time : Infinity),
        best: row?.best ?? Infinity, heats: row?.heats ?? 0,
        fastestRaces: row?.fastestRaces ?? new Set<string>(), fastestBonus: 0,
        bonus: event.bonuses.find(bonus => bonus.driver == driver)?.points ?? 0
      };
    }).sort((a, b) => a.position - b.position), ...rows.filter(row => !classified.has(row.driver))];
  }
  rows.forEach((row, index) => {
    if (row.heats != heats.length) {
      return;
    }
    const previous = rows[index - 1];
    row.position = previous && previous.time == row.time && previous.best == row.best
      ? previous.position : index + 1;
    row.bonus = event.bonuses.find(bonus => bonus.driver == row.driver)?.points ?? 0;
    row.fastestBonus = row.fastestRaces.size * fastestLapPoints;
    row.points = (points[row.position - 1] ?? 0) + row.bonus + row.fastestBonus;
  });
  return rows;
}

interface SeasonResult {
  driver: string;
  points: number;
  position: number;
  finishes: number[];
  counted: EventResult[];
}

function compareSeason(a: SeasonResult, b: SeasonResult) {
  if (a.points != b.points) {
    return b.points - a.points;
  }
  // Compare best finishes first: more wins, then more seconds, and so on.
  for (let i = 0; i < Math.max(a.finishes.length, b.finishes.length); ++i) {
    if (a.finishes[i] != b.finishes[i]) {
      return (a.finishes[i] ?? Infinity) - (b.finishes[i] ?? Infinity);
    }
  }
  return 0;
}

export function seasonStandings(events: EventResult[][], bestN: number): SeasonResult[] {
  const drivers = new Map<string, EventResult[]>();
  for (const result of events.flat()) {
    if (!result.position) {
      continue;
    }
    const entries = drivers.get(result.driver) || [];
    entries.push(result);
    drivers.set(result.driver, entries);
  }
  const rows = Array.from(drivers, ([driver, entries]) => {
    const counted = entries.sort((a, b) => b.points - a.points || a.position - b.position).slice(0, bestN);
    return {
      driver, position: 0, counted,
      points: counted.reduce((sum, result) => sum + result.points, 0),
      finishes: counted.map(result => result.position).sort((a, b) => a - b)
    };
  }).sort((a, b) => compareSeason(a, b) || a.driver.localeCompare(b.driver));
  rows.forEach((row, index) => {
    row.position = index && !compareSeason(row, rows[index - 1]) ? rows[index - 1].position : index + 1;
  });
  return rows;
}
