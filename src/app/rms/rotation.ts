import type { RaceOptions } from '../app-settings';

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
