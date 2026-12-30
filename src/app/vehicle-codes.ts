import type { Vehicle } from './app-settings';

export function vehicleCode(name: string, used: ReadonlySet<string>) {
  const base = (name.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '') || 'CAR').slice(0, 5);
  if (!used.has(base)) {
    return base;
  }
  for (let i = 2; i <= 99999; i++) {
    const suffix = String(i);
    const code = base.slice(0, 5 - suffix.length) + suffix;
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
    if (!code || code.length > 5 || used.has(code)) {
      return previous;
    }
    used.add(code);
    return code;
  });
  return profiles.map((car, index) => {
    const code = codes[index] || vehicleCode(car.name, used);
    used.add(code);
    return {...car, code};
  });
}
