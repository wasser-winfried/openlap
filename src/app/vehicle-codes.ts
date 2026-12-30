import type { Vehicle } from './app-settings';

export const vehicleCodeLength = 8;

function prefix(value: string) {
  return value?.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3);
}

export function vehicleCode(car: Pick<Vehicle, 'name' | 'model' | 'racingNumber'>, used: ReadonlySet<string>) {
  const model = prefix(car.model) || prefix(car.name) || 'CAR';
  const number = car.racingNumber?.replace(/\D/g, '').slice(0, 3);
  const base = model + (number ? number.padStart(2, '0') : '');
  if (!used.has(base)) {
    return base;
  }
  for (let i = 2; i <= 99999; i++) {
    const suffix = base.length + String(i).length < vehicleCodeLength ? '-' + i : String(i);
    const code = base.slice(0, vehicleCodeLength - suffix.length) + suffix;
    if (!used.has(code)) {
      return code;
    }
  }
  throw new Error('No available vehicle code');
}

export function vehicleCodes(profiles: Vehicle[], local: Vehicle[] = []): (Vehicle & {code: string})[] {
  const existing = new Map(local.map(car => [car.name, car.code]));
  const used = new Set(existing.values());
  // Reserve explicit codes before filling gaps, even when a car occurs later in the file.
  const codes = profiles.map(car => {
    const previous = existing.get(car.name);
    const code = car.code?.trim().toUpperCase();
    if (!code || code.length > vehicleCodeLength || used.has(code)) {
      return previous;
    }
    used.add(code);
    return code;
  });
  return profiles.map((car, index) => {
    const code = codes[index] || vehicleCode(car, used);
    used.add(code);
    return {...car, code};
  });
}
