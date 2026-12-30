import { z } from 'zod';

import type { RaceOptions, TuningSettings } from '../app-settings';
import { DriverDirectory, DriverProfile } from '../driver-directory';
import type { Tracks } from '../services/tracks.service';
import { profile, ProfileConflict, vehicle } from '../settings/profile-transfer';
import { canonical } from '../shared/canonical';
import type { Championship, RaceTemplate } from './championship';
import type { RaceRecord } from './race-history.service';

export interface ProfileState {
  driverProfiles?: DriverProfile[];
  driverNames?: string[];
  tuning?: TuningSettings;
  tracks?: Tracks;
}

const name = z.string().trim().min(1);
const lap = z.strictObject({driver: name, date: z.iso.datetime(), time: z.int().positive()}).optional();
const circuit = z.strictObject({
  id: name, name, length: z.number().positive().optional(),
  records: z.strictObject({overall: lap, practice: lap, qualifying: lap, race: lap})
});
const driver = profile.pick({id: true, name: true, code: true, color: true});

export const championshipProfiles = z.strictObject({
  drivers: z.array(driver),
  vehicles: z.array(vehicle.transform(value => ({...value, values: value.values}))),
  tracks: z.array(circuit)
});

type Profiles = z.infer<typeof championshipProfiles>;

function references(series: Championship, records: RaceRecord[]) {
  const drivers = new Set<string>();
  const cars = new Set<string>();
  const tracks = new Map<string, RaceRecord['track']>();
  const addOptions = (options: RaceOptions) => {
    options.assignments?.forEach(row => {
      drivers.add(row.driver.trim());
      cars.add(row.car.trim());
    });
    options.waiting?.forEach(value => drivers.add(value.trim()));
  };
  const addTemplate = (template?: RaceTemplate) => {
    if (template) {
      template.drivers.forEach(value => drivers.add(value.trim()));
      template.cars.forEach(value => cars.add(value.trim()));
      addOptions(template.options);
    }
  };
  addTemplate(series.template);
  for (const event of series.events) {
    event.bonuses.forEach(b => drivers.add(b.driver.trim()));
    addTemplate(event.setup);
    if (event.setup) {
      tracks.set(event.setup.track.id, event.setup.track);
    }
  }
  for (const record of records) {
    addOptions(record.options);
    if (record.track && !tracks.has(record.track.id)) {
      tracks.set(record.track.id, record.track);
    }
    for (const item of record.results) {
      if (item.id < 6) {
        drivers.add(item.driver.name.trim());
      }
      if (item.car) {
        cars.add(item.car.trim());
      }
    }
  }
  return {drivers, cars, tracks};
}

export function checkReferences(series: Championship, records: RaceRecord[], profiles: Profiles) {
  const refs = references(series, records);
  const unique = (values: string[]) => new Set(values).size == values.length;
  if (!unique(profiles.drivers.map(p => p.id)) || !unique(profiles.drivers.map(p => p.name)) ||
      !unique(profiles.vehicles.map(p => p.name)) || !unique(profiles.tracks.map(p => p.id)) ||
      !unique(profiles.tracks.map(p => p.name.toLowerCase())) ||
      profiles.drivers.some(p => !refs.drivers.has(p.name)) ||
      profiles.vehicles.some(p => !refs.cars.has(p.name)) ||
      profiles.tracks.some(p => !refs.tracks.has(p.id) ||
        Object.values(p.records).some(record => record && !refs.drivers.has(record.driver)))) {
    throw new Error('Duplicate or unrelated championship profiles');
  }
  return refs;
}

function publicDriver({id, name, code, color}: DriverProfile) {
  return {id, name, code, color};
}

function catalogLink(value: string) {
  const url = new URL(value);
  const width = url.searchParams.get('width');
  const version = url.searchParams.get('v');
  url.username = url.password = url.hash = url.search = '';
  if (width && /^\d+$/.test(width)) {
    url.searchParams.set('width', width);
  }
  if (version && /^\d+$/.test(version)) {
    url.searchParams.set('v', version);
  }
  return url.href;
}

export function collectProfiles(series: Championship, records: RaceRecord[], state: ProfileState): Profiles {
  const refs = references(series, records);
  const directory = new DriverDirectory(state.driverProfiles ?? []);
  const drivers = directory.profiles.filter(p => refs.drivers.has(p.name)).map(publicDriver);
  const vehicles = (state.tuning?.profiles ?? []).filter(p => refs.cars.has(p.name)).map(p => ({
    ...p, image: p.image && !p.image.startsWith('data:') ? catalogLink(p.image) : p.image,
    photos: p.photos?.map(catalogLink), sources: p.sources?.map(catalogLink)
  }));
  const tracks = Array.from(refs.tracks.values(), snapshot => {
    const local = state.tracks?.list.find(t => t.id == snapshot.id);
    const {id, name, length} = local ?? snapshot;
    const records: z.infer<typeof circuit>['records'] = {};
    for (const mode of ['overall', 'practice', 'qualifying', 'race'] as const) {
      const record = local?.records[mode];
      if (record) {
        const driver = directory.name(record.driver);
        if (refs.drivers.has(driver)) {
          records[mode] = {driver, time: record.time, date: record.date};
        }
      }
    }
    return {id, name, length, records};
  });
  return {drivers, vehicles, tracks};
}

export function previewChampionshipProfiles(file: Profiles, state: ProfileState) {
  const additions: {label: string, detail: string}[] = [];
  const conflicts: ProfileConflict[] = [];
  const drivers = [...(state.driverProfiles ?? [])];
  const vehicles = [...(state.tuning?.profiles ?? [])];
  const tracks = [...(state.tracks?.list ?? [])];
  const directory = new DriverDirectory(drivers);
  const trackIds = new Map<string, string>();
  const driverIds = new Map<string, string>();
  const matched = new Set<string>();

  function compare(label: string, detail: string, local: unknown, incoming: unknown, apply: () => void) {
    if (!local) {
      additions.push({label, detail});
      apply();
    } else if (canonical(local) != canonical(incoming)) {
      conflicts.push({label, detail, local, incoming, apply});
    }
  }

  for (const incoming of file.drivers) {
    const local = directory.find(incoming.name, incoming.id);
    const named = directory.find(incoming.name);
    if (local && (matched.has(local.id) || (named && named != local))) {
      throw new Error('Ambiguous driver identity');
    }
    const id = local?.id ?? incoming.id;
    matched.add(id);
    driverIds.set(incoming.id, id);
    const value = {...incoming, id, code: incoming.code, color: incoming.color};
    compare('Driver', incoming.name, local && publicDriver(local), value, () => {
      const aliases = new Set(local?.aliases);
      if (local) {
        aliases.add(local.name);
      }
      aliases.delete(value.name);
      const entry = {...local, ...value, aliases: [...aliases]};
      if (local) {
        drivers[drivers.indexOf(local)] = entry;
      } else {
        drivers.push(entry);
      }
    });
  }
  for (const incoming of file.vehicles) {
    const index = vehicles.findIndex(p => p.name == incoming.name);
    compare('Car', incoming.name, vehicles[index], incoming, () => {
      vehicles[index < 0 ? vehicles.length : index] = incoming;
    });
  }
  for (const incoming of file.tracks) {
    const index = tracks.findIndex(t => t.id == incoming.id);
    const named = tracks.findIndex(t => t.name.toLowerCase() == incoming.name.toLowerCase());
    const slot = index < 0 ? named : index;
    const local = tracks[slot];
    if ((index >= 0 && named >= 0 && index != named) || (local && [...trackIds.values()].includes(local.id))) {
      throw new Error('Ambiguous track identity');
    }
    const id = local?.id ?? incoming.id;
    trackIds.set(incoming.id, id);
    const records = {...local?.records};
    for (const mode of ['overall', 'practice', 'qualifying', 'race'] as const) {
      const record = incoming.records[mode];
      if (record && record.time < (records[mode]?.time ?? Infinity)) {
        records[mode] = record;
      }
    }
    const value = {...incoming, id, records};
    compare('Track', incoming.name, local, value, () => {
      tracks[slot < 0 ? tracks.length : slot] = value;
    });
  }
  return {
    additions, conflicts, trackIds, driverIds,
    commit() {
      if (conflicts.some(c => !c.choice)) {
        throw new Error('Unresolved championship profile conflicts');
      }
      conflicts.filter(c => c.choice == 'file').forEach(c => c.apply());
      const links = file.drivers.flatMap(incoming => {
        const id = driverIds.get(incoming.id);
        const local = drivers.find(p => p.id == id);
        return local.name == incoming.name ? [] : [{id, name: local.name, aliases: [incoming.name]}];
      });
      const names = links.length ? new DriverDirectory(links) : undefined;
      const before: ProfileState = {};
      const after: ProfileState = {};
      if (canonical(drivers) != canonical(state.driverProfiles ?? [])) {
        const updated = new DriverDirectory(drivers);
        before.driverProfiles = state.driverProfiles;
        before.driverNames = state.driverNames;
        after.driverProfiles = drivers;
        after.driverNames = [...new Set([...(state.driverNames ?? []).map(updated.name), ...drivers.map(p => p.name)])];
      }
      if (canonical(vehicles) != canonical(state.tuning?.profiles ?? [])) {
        before.tuning = state.tuning;
        after.tuning = {controllers: [], ...state.tuning, profiles: vehicles};
      }
      if (canonical(tracks) != canonical(state.tracks?.list ?? [])) {
        before.tracks = state.tracks;
        if (names) {
          // Only incoming laps are shared with the file; leave local records untouched.
          for (const track of file.tracks) {
            for (const record of Object.values(track.records)) {
              record.driver = names.name(record.driver);
            }
          }
        }
        after.tracks = {active: state.tracks?.active ?? '', list: tracks};
      }
      return {before, after, links: names};
    }
  };
}
