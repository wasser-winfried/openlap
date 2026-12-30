import { EventResult, raceEntries } from './championship';
import type { RaceRecord } from './race-history.service';
import { accumulate, lapTimes, Stats } from './race-results';

interface DriverResults {
  wins: number;
  podiums: number;
  fastest: number;
}

function trackGroup(heat: RaceRecord) {
  return {
    track: heat.track, event: heat.event.name, races: 0,
    drivers: new Map<string, Stats>(),
    cars: new Map<string, Stats>(),
    results: new Map<string, DriverResults>(),
    rotations: new Map<string, Map<string, Stats>>()
  };
}

export function lapSummaries(groups: Map<string, Stats>) {
  return Array.from(groups, ([name, stats]) => ({
    name, ...stats, deviation: stats.laps > 1 ? Math.sqrt(stats.sumSquares / stats.laps) : null
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export function racePerformances(heat: RaceRecord) {
  const entries = raceEntries(heat);
  return entries.filter(entry => entry.unique).map(({driver, item, time}) => ({
    driver, item, car: item.car?.trim(),
    laps: lapTimes(item).map(lap => lap.timeMs).filter(ms => Number.isFinite(ms) && ms > 0),
    incidents: heat.options.countIncidents ? item.incidents : 0,
    position: Number.isFinite(time) ? 1 + entries.filter(entry => entry.time < time).length : 0
  }));
}

function comparisons(rotations: Map<string, Map<string, Stats>>) {
  const pairs = new Map<string, {first: string, second: string, count: number, delta: number}>();
  for (const cars of rotations.values()) {
    const names = [...cars.keys()].sort();
    names.forEach((first, i) => {
      for (const second of names.slice(i + 1)) {
        const key = JSON.stringify([first, second]);
        const pair = pairs.get(key) ?? {first, second, count: 0, delta: 0};
        // Each driver contributes once per event, regardless of extra runs in either car.
        pair.delta += cars.get(first).mean - cars.get(second).mean;
        pair.count++;
        pairs.set(key, pair);
      }
    });
  }
  return Array.from(pairs.values(), pair => ({
    ...pair, label: `${pair.first} ↔ ${pair.second}`, difference: Math.abs(pair.delta / pair.count),
    faster: pair.delta < 0 ? pair.first : pair.delta > 0 ? pair.second : null
  }));
}

export function championshipStatistics(events: {heats: RaceRecord[], results: EventResult[]}[]) {
  const tracks = new Map<string, ReturnType<typeof trackGroup>>();
  for (const {heats, results} of events) {
    const classified = new Map(results.map(row => [row.driver, row.fastestRaces]));
    for (const heat of heats) {
      if (heat.options.mode != 'race') {
        continue;
      }
      const key = JSON.stringify(heat.track ? [heat.track.id, heat.track.length] : [heat.event.id]);
      const group = tracks.get(key) ?? trackGroup(heat);
      tracks.set(key, group);
      group.races++;
      for (const {driver, item, car, laps, incidents, position} of racePerformances(heat)) {
        accumulate(group.drivers, driver, laps, incidents);
        const result = group.results.get(driver) ?? {wins: 0, podiums: 0, fastest: 0};
        group.results.set(driver, result);
        if (classified.get(driver)?.has(heat.id)) {
          result.fastest++;
        }
        if (car) {
          accumulate(group.cars, car, laps, incidents);
        }
        if (!position) {
          continue;
        }
        if (position == 1) {
          result.wins++;
        }
        if (position <= 3) {
          result.podiums++;
        }
        if (heat.track && car && laps.length == item.laps) {
          const id = JSON.stringify([heat.event.id, driver]);
          const cars = group.rotations.get(id) ?? new Map<string, Stats>();
          accumulate(cars, car, laps, incidents);
          group.rotations.set(id, cars);
        }
      }
    }
  }
  return Array.from(tracks.values(), group => {
    const drivers = lapSummaries(group.drivers).map(row => ({...row, ...group.results.get(row.name)}));
    const best = Math.min(...drivers.map(row => row.best));
    const holders = drivers.filter(row => row.laps && row.best == best).map(row => row.name).join(', ');
    return {
      track: group.track, event: group.event, races: group.races, best, holders, drivers,
      cars: lapSummaries(group.cars), comparisons: comparisons(group.rotations)
    };
  });
}
