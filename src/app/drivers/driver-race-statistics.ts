import { Championship, eventStandings, seasonStandings } from '../rms/championship';
import { lapSummaries, racePerformances } from '../rms/championship-statistics';
import type { RaceRecord } from '../rms/race-history.service';
import { accumulate, penaltyMs, Stats } from '../rms/race-results';

function trackStats(record: RaceRecord) {
  return {
    track: record.track, event: record.event?.name,
    total: new Map<string, Stats>(), cars: new Map<string, Stats>()
  };
}

function driverStats() {
  return {
    starts: 0, finishes: 0, wins: 0, podiums: 0, incidents: 0, penalty: 0,
    tracks: new Map<string, ReturnType<typeof trackStats>>(),
    championships: [] as {name: string, points: number, fastest: number, bonus: number, provisional: boolean}[]
  };
}

export function driverRaceStatistics(records: RaceRecord[], championships: Championship[], championshipId = '') {
  const drivers = new Map<string, ReturnType<typeof driverStats>>();
  const series = championships.filter(c => !championshipId || c.id == championshipId);
  const events = new Map<string, RaceRecord[]>();
  for (const championship of series) {
    for (const event of championship.events) {
      events.set(event.id, []);
    }
  }
  for (const record of records) {
    const heats = events.get(record.event?.id);
    if (record.options.mode != 'race' || (championshipId && !heats)) {
      continue;
    }
    heats?.push(record);
    const track = record.track;
    const key = JSON.stringify(track ? [track.id, track.length] : [record.event?.id]);
    for (const {driver, item, car, laps, incidents, position} of racePerformances(record)) {
      const stats = drivers.get(driver) ?? driverStats();
      drivers.set(driver, stats);
      stats.starts++;
      stats.incidents += incidents ?? 0;
      stats.penalty += penaltyMs(record, item) ?? 0;
      if (position) {
        stats.finishes++;
        if (position == 1) {
          stats.wins++;
        }
        if (position <= 3) {
          stats.podiums++;
        }
      }
      const group = stats.tracks.get(key) ?? trackStats(record);
      stats.tracks.set(key, group);
      accumulate(group.total, driver, laps, incidents);
      if (car) {
        accumulate(group.cars, car, laps, incidents);
      }
    }
  }

  for (const championship of series) {
    const results = championship.events.map(event =>
      eventStandings(event, events.get(event.id), championship.points, championship.fastestLapPoints));
    const provisional = championship.events.some(e => e.state != 'final' && events.get(e.id).length);
    const points = new Map(seasonStandings(results, championship.bestN).map(row => [row.driver, row.points]));
    const awards = new Map<string, number>();
    for (const row of results.flat()) {
      awards.set(row.driver, (awards.get(row.driver) ?? 0) + row.fastestRaces.size);
    }
    for (const [driver, fastest] of awards) {
      drivers.get(driver)?.championships.push({
        name: championship.name, points: points.get(driver) ?? 0, fastest,
        bonus: fastest * (championship.fastestLapPoints ?? 0), provisional
      });
    }
  }

  return new Map(Array.from(drivers, ([name, stats]) => [name, {
    ...stats, name, winRate: 100 * stats.wins / stats.starts,
    tracks: Array.from(stats.tracks.values(), group => ({
      ...lapSummaries(group.total)[0], name: group.track?.name ?? group.event,
      track: group.track, event: group.event, cars: lapSummaries(group.cars)
    }))
  }]));
}
