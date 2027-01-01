import type { RaceOptions, Vehicle } from './app-settings';
import type { Championship, RaceTemplate } from './rms/championship';
import type { RaceRecord } from './rms/race-history.service';
import { vehicleCode } from './vehicle-codes';

export function legacyVehicleCodes(profiles: Vehicle[], reserved: string[], aliases: Map<string, string>) {
  const codes = new Map(aliases);
  profiles.forEach(car => codes.set(car.name.trim(), car.code));
  const used = new Set([...codes.values(), ...reserved]);
  return (value: string) => {
    const name = value?.trim();
    if (!name) {
      return value;
    }
    if (!codes.has(name)) {
      const code = vehicleCode({name}, used);
      codes.set(name, code);
      aliases.set(name, code);
      used.add(code);
      reserved.push(code);
    }
    return codes.get(name);
  };
}

// Only call on detached storage or import objects, before publishing them.
export function linkVehicles(resolve: (value: string) => string) {
  const seen = new WeakSet<object>();
  function options(value?: RaceOptions) {
    if (!value || seen.has(value)) {
      return;
    }
    seen.add(value);
    value.assignments?.forEach(row => row.car = resolve(row.car));
    if (value.sharedCar) {
      value.sharedCar.car = resolve(value.sharedCar.car);
    }
  }
  function template(value?: RaceTemplate) {
    if (value && !seen.has(value)) {
      seen.add(value);
      value.cars = value.cars.map(resolve);
      options(value.options);
    }
  }
  function championship(value: Championship) {
    template(value.template);
    value.events.forEach(event => {
      template(event.setup);
      template(event.initialGrid);
    });
  }
  function record(value: RaceRecord) {
    options(value.options);
    for (const item of value.results) {
      if (item.car) {
        item.car = resolve(item.car);
      }
    }
  }
  return {options, championship, record};
}
