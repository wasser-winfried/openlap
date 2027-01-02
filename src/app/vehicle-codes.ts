import type { Vehicle } from './app-settings';

export const vehicleCodeLength = 8;

const modelNumber = /(?:#|\b(?:no\.?|nr\.?|n\.|number|car\s))\s*(\d+[a-z]?)\b/gi;
const quoted = /["„“«″][^"“”«»″]*["“”«»″]/g;

export function vehicleName(car: Pick<Vehicle, 'model' | 'team'>) {
  let name = (car.model || '').replace(quoted, ' ').replace(modelNumber, ' ');
  const team = car.team?.trim();
  if (team) {
    const escaped = team.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    name = name.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'), '$1');
  }
  return name.replace(/\s+"[^"]*$/, '').replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s+/g, ' ').replace(/\s+([,;:])/g, '$1')
    .replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '').replace(/([,;:|–—-])\s*[,;:|–—-]+/g, '$1');
}

export function vehicleDetails(car: Pick<Vehicle, 'code' | 'team' | 'racingNumber'>) {
  const number = car.racingNumber?.trim().replace(/^#\s*/, '');
  return [car.code, number && `#${number}`, car.team?.trim()].filter(Boolean).join(' - ').replace(/\s+/g, ' ');
}

export function vehicleOption(car: Pick<Vehicle, 'code' | 'model' | 'team' | 'racingNumber' | 'name'>) {
  const title = vehicleDetails({...car, code: car.code || vehicleCode(car, new Set())});
  const model = car.model?.trim() || car.name;
  return `${title}\n${model.replace(/\s+/g, ' ')}`;
}

export function prefix(value: string) {
  return value?.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3);
}

export function vehicleCode(car: Pick<Vehicle, 'name' | 'model' | 'racingNumber' | 'team'>, used: ReadonlySet<string>) {
  const model = prefix(vehicleName(car)) || prefix(car.name) || 'CAR';
  const racingNumber = car.racingNumber?.trim() || car.model?.matchAll(modelNumber).next().value?.[1];
  const number = racingNumber?.replace(/\D/g, '').slice(0, 3);
  const base = model + (number ? number.padStart(2, '0') : '');
  if (!used.has(base)) {
    return base;
  }
  const variant = car.team?.trim() || car.model?.match(quoted)?.[0].replace(modelNumber, '');
  if (variant) {
    const suffix = prefix(variant).slice(0, vehicleCodeLength - base.length - 1);
    if (suffix && !used.has(`${base}-${suffix}`)) {
      return `${base}-${suffix}`;
    }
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

export function vehicleCodes(profiles: Vehicle[], reserved: readonly string[] = []): (Vehicle & {code: string})[] {
  const used = new Set(reserved);
  // Reserve explicit codes before filling gaps, even when a car occurs later in the file.
  const codes = profiles.map(car => {
    const code = car.code?.trim().toUpperCase();
    if (!code || code.length > vehicleCodeLength || used.has(code)) {
      return undefined;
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

function normalized(value?: string) {
  return value?.trim().replace(/\s+/g, ' ').toLowerCase() || '';
}

function article(car: Vehicle) {
  return normalized(car.article).replace(/^200(\d{5})$/, '$1');
}

export function matchVehicle(car: Vehicle, local: Vehicle[]) {
  const sku = article(car);
  const ean = normalized(car.ean);
  const model = normalized(car.model);
  const compatible = (other: Vehicle) => !(sku && article(other) && sku != article(other)) &&
    !(ean && normalized(other.ean) && ean != normalized(other.ean));
  let matches = local.filter(other => (sku && sku == article(other)) || (ean && ean == normalized(other.ean)));
  if (!matches.length && model) {
    matches = local.filter(other => compatible(other) && normalized(other.model) == model);
  }
  if (matches.length > 1) {
    const exact = matches.find(other => car.code && car.code == other.code &&
      normalized(car.name) == normalized(other.name) && compatible(other));
    if (exact && matches.every(compatible)) {
      return exact;
    }
    throw new Error('Ambiguous vehicle identifiers');
  }
  if (matches.length) {
    return matches[0];
  }
  // Older profiles may only contain a name, with no catalog identifiers.
  const named = local.find(other => normalized(other.name) == normalized(car.name));
  if (named && (!compatible(named) || (model && normalized(named.model) && model != normalized(named.model)))) {
    throw new Error('Vehicle name already used by another model');
  }
  return named;
}

export function importVehicles(incoming: Vehicle[], local: Vehicle[], reserved: readonly string[] = [],
    trackIds?: ReadonlyMap<string, string>): (Vehicle & {code: string})[] {
  const matches = incoming.map(car => matchVehicle(car, local));
  const fresh = vehicleCodes(incoming.filter((_, i) => !matches[i]), [...reserved, ...local.map(car => car.code)]);
  let next = 0;
  const mapped = incoming.map((car, i) => {
    const existing = matches[i];
    const trackTuning = car.trackTuning && trackIds ? Object.fromEntries(
      Object.entries(car.trackTuning).map(([id, values]) => [trackIds.get(id) ?? id, values])) : car.trackTuning;
    if (!existing) {
      return {...fresh[next++], trackTuning};
    }
    return {...car, name: existing.name, code: existing.code,
      removeWhite: car.removeWhite ?? existing.removeWhite,
      trackTuning: trackTuning ? {...existing.trackTuning, ...trackTuning} : existing.trackTuning,
      article: car.article || existing.article, ean: car.ean || existing.ean, model: car.model || existing.model};
  });
  if (new Set(mapped.map(car => car.code)).size != mapped.length ||
      new Set(mapped.map(car => normalized(car.name))).size != mapped.length) {
    throw new Error('Duplicate vehicle identity');
  }
  return mapped;
}
