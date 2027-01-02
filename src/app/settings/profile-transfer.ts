import { z } from 'zod';

import type { Driver, TuningSettings } from '../app-settings';
import { DriverDirectory, DriverProfile } from '../driver-directory';
import { canonical } from '../shared/canonical';
import type { Track } from '../services/tracks.service';
import { softyRoyalIdPattern } from '../rms/softyroyal';
import { parseSlotForgePlan } from '../rms/slotforge';
import { parseProfileCsv } from './profile-csv';
import { importVehicles, vehicleCodeLength } from '../vehicle-codes';
import { matchTrack, trackAliases, trackCode, trackCodeLength, trackNames } from '../track-codes';
import { CatalogImport } from '../tuning/catalog-import';

const name = z.string().trim().min(1);
const image = z.union([z.literal(''), z.string().regex(/^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo)[A-Za-z0-9+/]+=*$/)]);
const lap = z.strictObject({driver: name, date: z.iso.datetime(), time: z.int().positive()}).optional();
const slotForgePlan = z.string().refine(text => {
  try {
    parseSlotForgePlan(text);
    return true;
  } catch {
    return false;
  }
}, 'Invalid SlotForge plan');
export const circuit = z.strictObject({
  id: name, name, length: z.number().positive().optional(), image: image.optional(),
  aliases: z.array(name).optional(),
  softyRoyalId: z.string().regex(softyRoyalIdPattern).optional(),
  slotForgePlan: slotForgePlan.optional(),
  planner: z.enum(['none', 'softyroyal', 'slotforge']).optional(),
  code: z.string().trim().toUpperCase().max(trackCodeLength).optional(),
  records: z.strictObject({overall: lap, practice: lap, qualifying: lap, race: lap})
});
const level = z.int().min(0).max(15);
const values = z.strictObject({speed: level.nullable(), brake: level.nullable(), fuel: level.nullable()})
  .transform(({speed, brake, fuel}) => ({speed, brake, fuel}));
const text = z.string().optional();
const photo = z.url({protocol: /^https$/, hostname: /^(cdn\.shopify\.com|www\.carreraslots\.com|www\.slotcar-union\.com|www\.slot\.it|nsrslot\.com|d63oxfkn1m8sf\.cloudfront\.net|slot32\.de|www\.gokarli\.de)$/});
const source = z.url({protocol: /^https$/, hostname: /^(carrera-toys\.com|www\.carreraslots\.com|www\.slotcar-union\.com|www\.slot\.it|slotcarcorner\.com|nsrslot\.com|uk\.scalextric\.com|slot32\.de|www\.gokarli\.de)$/});
export const vehicle = z.strictObject({
  code: z.string().trim().toUpperCase().max(vehicleCodeLength).optional(),
  name, values, trackTuning: z.record(name, values).optional(),
  image: z.union([image, photo]).optional(), photos: z.array(photo).optional(),
  removeWhite: z.boolean().optional(), manufacturer: text, model: text, article: text, series: text, scale: text, racingNumber: text,
  team: text, ean: text, sources: z.array(source).optional(), decoder: text
});
const driver = z.strictObject({name: text, code: text, color: z.string().regex(/^#[a-f\d]{6}$/i)});
export const profile = z.strictObject({
  id: name, name, aliases: z.array(name), code: text, color: driver.shape.color.optional(),
  nickname: text, notes: text, archived: z.boolean().optional()
});
const preset = z.strictObject({name, speed: level, brake: level});

function unique(items: {name: string}[]) {
  return new Set(items.map(item => item.name)).size == items.length;
}

const archive = z.strictObject({
  format: z.literal('openlap-profiles'), version: z.literal(1), exportedAt: z.iso.datetime(),
  vehicles: z.array(vehicle).refine(unique).optional(),
  tracks: z.array(circuit).optional(),
  drivers: z.strictObject({names: z.array(name), controllers: z.array(driver).length(8).optional(),
    profiles: z.array(profile).optional()}).optional(),
  tuning: z.strictObject({
    defaults: values.optional(),
    controllers: z.array(values).max(6).refine(rows => rows.slice(4).every(row => row.fuel == null)),
    images: z.array(image).max(6).optional(), presets: z.array(preset).refine(unique).optional()
  }).optional()
}).refine(file => !!(file.vehicles || file.drivers || file.tuning || file.tracks));

export interface ProfileData {
  tracks: Track[];
  drivers: {names: string[], controllers: Driver[], profiles: DriverProfile[]};
  vehicles: TuningSettings['profiles'];
  tuning: Omit<TuningSettings, 'profiles'>;
}

export type ProfileExportData = Omit<Partial<ProfileData>, 'drivers'> & {
  drivers?: Omit<ProfileData['drivers'], 'controllers'> & {controllers?: Driver[]};
};

export function selectProfiles(data: ProfileData, section: 'tracks' | 'vehicles' | 'drivers', ids: string[]):
    {entry?: {name: string, code?: string}, data: ProfileExportData} {
  const selected = new Set(ids);
  function entries<T>(items: T[], key: (item: T) => string) {
    const result = items.filter(item => selected.has(key(item)));
    if (!result.length || result.length != selected.size) {
      throw new Error('Selected profiles no longer exist or selection is empty');
    }
    return result;
  }
  switch (section) {
  case 'tracks': {
    const tracks = entries(data.tracks, track => track.id);
    return {entry: tracks.length == 1 ? tracks[0] : undefined, data: {tracks}};
  }
  case 'vehicles': {
    const vehicles = entries(data.vehicles, car => car.code);
    return {entry: vehicles.length == 1 ? vehicles[0] : undefined, data: {vehicles}};
  }
  case 'drivers': {
    const profiles = entries(data.drivers.profiles, driver => driver.id);
    return {entry: profiles.length == 1 ? profiles[0] : undefined,
      data: {drivers: {names: profiles.map(driver => driver.name), profiles}}};
  }
  }
}

export function profileFile(data: ProfileExportData) {
  const {retiredCodes, legacyVehicles, ...tuning} = data.tuning ?? {};
  const file = archive.parse({format: 'openlap-profiles', version: 1, exportedAt: new Date().toISOString(), ...data,
    tuning: data.tuning && tuning});
  return new Blob([JSON.stringify(file)], {type: 'application/json'});
}

export interface ProfileConflict {
  label: string;
  detail: string;
  local: unknown;
  incoming: unknown;
  choice?: 'local' | 'file';
  apply: () => void;
}

export function mergeTracks(tracks: Track[], incomingTracks: Track[],
    compare: (label: string, detail: string, local: unknown, incoming: unknown, apply: () => void) => void) {
  const ids = new Map<string, string>();
  const matched = new Set<string>();
  const names = new Set<string>();
  const used = new Set(tracks.map(t => t.code).filter(Boolean));
  const reserved = new Set([...used, ...incomingTracks.map(t => t.code).filter(Boolean)]);
  for (const incoming of incomingTracks) {
    const namesInFile = [...trackNames(incoming)];
    const local = matchTrack(tracks, incoming);
    const id = local?.id ?? incoming.id;
    if (ids.has(incoming.id) || namesInFile.some(name => names.has(name)) || matched.has(id)) {
      throw new Error('Ambiguous track identity');
    }
    ids.set(incoming.id, id);
    namesInFile.forEach(name => names.add(name));
    matched.add(id);
    const records = {...local?.records};
    for (const mode of ['overall', 'practice', 'qualifying', 'race'] as const) {
      const record = incoming.records[mode];
      if (record && record.time < (records[mode]?.time ?? Infinity)) {
        records[mode] = record;
      }
    }
    const code = incoming.code && !used.has(incoming.code) ? incoming.code :
      local?.code || trackCode(incoming.name, reserved);
    used.add(code);
    reserved.add(code);
    const name = local && local.id != incoming.id ? local.name : incoming.name;
    const aliases = trackAliases(name, [local?.name ?? '', ...(local?.aliases ?? []), incoming.name, ...(incoming.aliases ?? [])]);
    const value = {...incoming, id, name, aliases: aliases.length ? aliases : undefined, code, records, image: incoming.image || local?.image,
      softyRoyalId: incoming.softyRoyalId ?? local?.softyRoyalId,
      slotForgePlan: incoming.slotForgePlan ?? local?.slotForgePlan, planner: incoming.planner ?? local?.planner};
    compare('Track', incoming.name, local, value, () => {
      tracks[local ? tracks.indexOf(local) : tracks.length] = value;
    });
  }
  return ids;
}

export function previewProfiles(text: string, before: ProfileData, sections: (keyof ProfileData)[], csv = false) {
  const file = archive.parse(csv ? {format: 'openlap-profiles', version: 1, exportedAt: new Date().toISOString(),
    ...parseProfileCsv(text, before)} : JSON.parse(text));
  const conflicts: ProfileConflict[] = [];
  const additions: {label: string, detail: string}[] = [];
  const result: ProfileData = structuredClone(before);
  const included = sections.filter(key => file[key] != null);
  if (!included.length) {
    throw new Error('No selected sections in file');
  }

  function compare(label: string, detail: string, local: unknown, incoming: unknown, apply: () => void) {
    if (local == null) {
      additions.push({label, detail});
      apply();
    } else if (canonical(local) != canonical(incoming)) {
      conflicts.push({label, detail, local, incoming, apply});
    }
  }

  function mergeNamed<T extends {name: string}>(label: string, target: T[], entries: T[]) {
    for (const entry of entries) {
      const index = target.findIndex(item => item.name == entry.name);
      compare(label, entry.name, target[index], entry, () => {
        if (index < 0) {
          target.push(entry);
        } else {
          target[index] = entry;
        }
      });
    }
  }

  const trackIds = included.includes('tracks') ? mergeTracks(result.tracks, file.tracks, compare) : undefined;
  const incomingCars = included.includes('vehicles') ? file.vehicles.map(car => ({...car, values: car.values})) : [];
  const cars = importVehicles(incomingCars, result.vehicles, before.tuning?.retiredCodes, trackIds);
  for (const car of cars) {
    const index = result.vehicles.findIndex(local => local.code == car.code);
    compare('Car', car.code, result.vehicles[index], car, () => {
      result.vehicles[index < 0 ? result.vehicles.length : index] = car;
    });
  }
  if (included.includes('drivers')) {
    const drivers = result.drivers;
    const profiles = file.drivers.profiles ?? [];
    new DriverDirectory(profiles);
    for (const incoming of profiles) {
      const index = drivers.profiles.findIndex(p => p.id == incoming.id || p.name == incoming.name);
      const local = drivers.profiles[index];
      compare('Driver', incoming.name, local, incoming, () => {
        if (!local) {
          drivers.profiles.push(incoming);
        } else {
          const aliases = new Set([...local.aliases, local.name, ...incoming.aliases]);
          aliases.delete(incoming.name);
          drivers.profiles[index] = {...incoming, id: local.id, aliases: [...aliases]};
        }
      });
    }
    const names = new Set(drivers.names);
    for (const value of file.drivers.names) {
      if (!names.has(value)) {
        additions.push({label: 'Driver', detail: value});
        names.add(value);
      }
    }
    drivers.names = [...names];
    file.drivers.controllers?.forEach((row, i) => {
      compare('Driver', '#' + (i + 1), drivers.controllers[i], row, () => drivers.controllers[i] = row);
    });
  }
  if (included.includes('tuning')) {
    const tuning = result.tuning;
    const incoming = file.tuning;
    tuning.images ??= [];
    tuning.presets ??= [];
    if (incoming.defaults) {
      compare('Global defaults', '', tuning.defaults, incoming.defaults, () => tuning.defaults = incoming.defaults);
    }
    incoming.controllers.forEach((row, i) => {
      compare('Tuning', '#' + (i + 1), tuning.controllers[i], row, () => tuning.controllers[i] = row);
    });
    incoming.images?.forEach((value, i) => {
      if (value) {
        compare('Car image', '#' + (i + 1), tuning.images[i] || undefined, value, () => {
          while (tuning.images.length < i) {
            tuning.images.push('');
          }
          tuning.images[i] = value;
        });
      }
    });
    mergeNamed('Difficulty preset', tuning.presets, incoming.presets || []);
  }
  const lookup = new CatalogImport(cars, conflicts);
  return {
    exportedAt: csv ? undefined : file.exportedAt, included, conflicts, additions, lookup,
    commit() {
      if (conflicts.some(c => !c.choice)) {
        throw new Error('Unresolved profile conflicts');
      }
      conflicts.filter(c => c.choice == 'file').forEach(c => c.apply());
      result.vehicles = lookup.apply(result.vehicles);
      const directory = new DriverDirectory(result.drivers.profiles);
      result.drivers.names = [...new Set(result.drivers.names.map(directory.name))];
      return result;
    }
  };
}
