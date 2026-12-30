import type { RaceRecord } from '../rms/race-history.service';
import type { Tuning } from '../app-settings';
import { accumulate, lapTimes, Stats } from '../rms/race-results';

interface VehicleRun {
  date: string;
  driver: string;
  controller: number;
  track?: string;
  setup?: Partial<Tuning>;
  average: number;
  fuel?: number;
}

export function vehicleHistory(records: RaceRecord[], name: string) {
  const groups = new Map<string, Stats>();
  const circuits = new Map<string, string>();
  const setupStats = new Map<string, Stats>();
  const comparisons = new Map<string, {setup: Partial<Tuning>, stats: Stats}[]>();
  let metres = 0;
  let measured = 0;
  let fuel = 0;
  let samples = 0;
  const runs: VehicleRun[] = [];
  for (const record of records) {
    for (const item of record.results) {
      if (!name || item.car?.trim() != name || !item.laps) {
        continue;
      }
      const laps = lapTimes(item).map(lap => lap.timeMs);
      accumulate(groups, '', laps, item.incidents);
      if (item.setup && Object.values(item.setup).some(value => value != null)) {
        const track = record.track?.id ?? '';
        const {speed, brake, fuel} = item.setup;
        const key = JSON.stringify([track, speed, brake, fuel]);
        const first = !setupStats.has(key);
        accumulate(setupStats, key, laps, item.incidents);
        if (first) {
          const rows = comparisons.get(track) ?? [];
          rows.push({setup: item.setup, stats: setupStats.get(key)});
          comparisons.set(track, rows);
        }
      }
      if (record.track) {
        const {id, name, length} = record.track;
        if (!circuits.has(id)) {
          circuits.set(id, name);
        }
        accumulate(groups, id, laps, item.incidents);
        if (length) {
          metres += length * item.laps;
          measured += item.laps;
        }
      }
      if (item.fuelPerLap > 0) {
        fuel += item.fuelPerLap;
        samples++;
      }
      runs.push({date: record.startedAt, driver: record.qualifyingDriver || item.driver.name,
        controller: item.id + 1, track: record.track?.name, setup: item.setup,
        average: laps.reduce((sum, lap) => sum + lap, 0) / laps.length, fuel: item.fuelPerLap});
    }
  }
  return {total: groups.get(''), runs, metres, measured, fuel: samples ? fuel / samples : undefined,
    comparisons: Array.from(comparisons, ([id, rows]) => ({
      track: circuits.get(id), rows: rows.map(row => ({...row.setup, ...row.stats})).sort((a, b) => a.mean - b.mean)
    })),
    tracks: Array.from(circuits, ([id, name]) => ({name, ...groups.get(id)}))};
}
