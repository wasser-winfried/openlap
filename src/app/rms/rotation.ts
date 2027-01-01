import type { RaceOptions } from '../app-settings';
import type { ChampionshipEvent, EventSetup, RaceTemplate } from './championship';
import type { RaceRecord } from './race-history.service';

export function nextQualifyingLineup(lineup: string[], driver?: string): string[] {
  const next = lineup.indexOf(driver) + 1;
  return [...lineup.slice(next), ...lineup.slice(0, next)];
}

export function nextHeat(options: RaceOptions): RaceOptions {
  const grid = options.assignments;
  if (!options.rotation || !grid?.length) {
    return options;
  }
  // The driver of the last car joins the queue, even when cars move between controllers.
  const seat = options.rotation == 'cars' ? (options.changeSeat ?? grid.length - 1) % grid.length : grid.length - 1;
  const queue = [...(options.waiting || []), grid[seat].driver];
  const first = queue.shift();
  if (options.rotation == 'cars') {
    const assignments = grid.map(({driver}, i) => ({
      driver: i == seat ? first : driver, car: grid[(i + 1) % grid.length].car
    }));
    return {...options, assignments, waiting: queue, changeSeat: (seat + grid.length - 1) % grid.length};
  }
  const assignments = grid.map(({car}, i) => ({
    car, driver: i ? grid[i - 1].driver : first
  }));
  return {...options, assignments, waiting: queue};
}

// History is newest first. Fixed grids belong to the event, even after a deletion or import.
export function nextEventSetup(setup: EventSetup, heats: RaceRecord[]): EventSetup {
  if (!setup || !heats.length) {
    return setup;
  }
  if (!setup.fixed) {
    return {...setup, options: nextHeat(heats[0].options)};
  }
  let grid = setup.options;
  for (let i = 0; i < heats.length % grid.assignments.length; i++) {
    grid = nextHeat(grid);
  }
  const options: RaceOptions = {...heats[0].options, assignments: grid.assignments, drivers: grid.drivers,
    rotation: 'drivers', waiting: [], auto: false, pace: false};
  return {...setup, options};
}

export function rotationSize(options?: RaceOptions) {
  return options?.rotation && options.assignments?.length
    ? options.assignments.length + (options.waiting?.length || 0) : undefined;
}

export function previousEventGrid(event?: ChampionshipEvent, heat?: RaceRecord): RaceTemplate | undefined {
  const setup = event?.setup;
  if (setup?.options.assignments?.some(row => row.driver || row.car)) {
    return setup;
  }
  if (!heat) {
    return event?.initialGrid ?? setup;
  }
  const assignments = [...(heat.options.assignments ?? [])];
  for (const item of heat.results) {
    if (item.id < 6) {
      assignments[item.id] = {driver: item.driver.name || assignments[item.id]?.driver || '',
        car: item.car || assignments[item.id]?.car || ''};
    }
  }
  const grid = Array.from(assignments, row => row ?? {driver: '', car: ''});
  const waiting = heat.options.waiting?.filter(name => !grid.some(row => row.driver == name));
  if (!grid.some(row => row.driver || row.car)) {
    return event?.initialGrid ?? setup;
  }
  const drivers = [...new Set([...(setup?.drivers ?? []), ...grid.map(row => row.driver), ...(waiting ?? [])].filter(Boolean))];
  const cars = [...new Set([...(setup?.cars ?? []), ...grid.map(row => row.car)].filter(Boolean))];
  return {drivers, cars, fuel: '', options: {...heat.options, assignments: grid, drivers: grid.length, waiting}};
}
