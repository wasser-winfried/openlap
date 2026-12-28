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

export interface Championship {
  id: string;
  name: string;
  bestN: number;
  points: number[];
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
  bonuses: {driver: string, points: number}[];
}

export interface EventResult {
  driver: string;
  time: number;
  best: number;
  heats: number;
  position: number;
  bonus: number;
  points: number;
}

export function eventStandings(event: ChampionshipEvent, heats: RaceRecord[], points = defaultPoints): EventResult[] {
  const drivers = new Map<string, EventResult>();
  for (const heat of heats) {
    const cars = heat.results.filter(item => item.id < 6);
    const laps = Math.max(...cars.map(item => item.laps));
    for (const item of cars) {
      const driver = item.driver.name.trim();
      const row = drivers.get(driver) || {
        driver, time: 0, best: Infinity, heats: 0, position: 0, bonus: 0, points: 0
      };
      drivers.set(driver, row);
      // A duplicate name cannot identify a unique driver in this heat.
      if (!driver || cars.some(other => other != item && other.driver.name.trim() == driver) ||
          !item.finished || !laps || item.laps != laps || !Number.isFinite(item.time)) {
        continue;
      }
      row.heats++;
      row.time += item.time + (penaltyMs(heat, item) ?? 0);
      row.best = Math.min(row.best, item.best[0] || Infinity);
    }
  }

  const rows = [...drivers.values()].sort((a, b) =>
    b.heats - a.heats || a.time - b.time || a.best - b.best || a.driver.localeCompare(b.driver)
  );
  rows.forEach((row, index) => {
    if (row.heats != heats.length) {
      return;
    }
    const previous = rows[index - 1];
    row.position = previous && previous.time == row.time && previous.best == row.best
      ? previous.position : index + 1;
    row.bonus = event.bonuses.find(bonus => bonus.driver == row.driver)?.points ?? 0;
    row.points = points[row.position - 1] + row.bonus;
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
