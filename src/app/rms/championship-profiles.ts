import { z } from 'zod';

import { defaultTuning, type RaceOptions, type TuningSettings } from '../app-settings';
import { CatalogImport } from '../tuning/catalog-import';
import { DriverDirectory, DriverIdentity, DriverProfile, withDriverCodes } from '../driver-directory';
import type { Tracks } from '../services/tracks.service';
import { circuit, mergeTracks, profile, ProfileConflict, vehicle } from '../settings/profile-transfer';
import { importVehicles, vehicleCodeLength, vehicleCodes } from '../vehicle-codes';
import { canonical } from '../shared/canonical';
import { newId, type Championship, type RaceTemplate } from './championship';
import type { RaceRecord } from './race-history.service';

export interface ProfileState {
  driverProfiles?: DriverProfile[];
  driverNames?: string[];
  deletedDrivers?: DriverIdentity[];
  tuning?: TuningSettings;
  tracks?: Tracks;
}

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
    if (options.sharedCar) {
      cars.add(options.sharedCar.car.trim());
      options.sharedCar.drivers.forEach(driver => drivers.add(driver.trim()));
    }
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
    event.classification?.forEach(row => drivers.add(row.driver.trim()));
    addTemplate(event.setup);
    addTemplate(event.initialGrid);
    if (event.setup) {
      tracks.set(event.setup.track.id, event.setup.track);
    }
  }
  for (const record of records) {
    addOptions(record.options);
    if (record.qualifyingDriver) {
      drivers.add(record.qualifyingDriver.trim());
    }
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
  drivers.delete('');
  return {drivers, cars, tracks};
}

export function checkReferences(series: Championship, records: RaceRecord[], profiles: Profiles, legacy = false) {
  const refs = references(series, records);
  const unique = (values: string[]) => new Set(values).size == values.length;
  if (!legacy && [...refs.cars].some(code => code.length > vehicleCodeLength || code != code.toUpperCase())) {
    throw new Error('Invalid championship vehicle code');
  }
  if (!unique(profiles.drivers.map(p => p.id)) || !unique(profiles.drivers.map(p => p.name)) ||
      !unique(profiles.vehicles.map(p => p.name)) || !unique(profiles.tracks.map(p => p.id)) ||
      !unique(profiles.tracks.map(p => p.name.toLowerCase())) ||
      profiles.drivers.some(p => !refs.drivers.has(p.name)) ||
      (!legacy && !unique(profiles.vehicles.map(p => p.code))) ||
      profiles.vehicles.some(p => !refs.cars.has(legacy ? p.name : p.code)) ||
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
  const directory = new DriverDirectory(withDriverCodes(state.driverProfiles ?? []), state.deletedDrivers ?? []);
  const drivers = directory.profiles.filter(p => refs.drivers.has(p.name)).map(publicDriver);
  const vehicles = vehicleCodes(state.tuning?.profiles ?? []).filter(p => refs.cars.has(p.code)).map(p => ({
    ...p, image: p.image && !p.image.startsWith('data:') ? catalogLink(p.image) : p.image,
    trackTuning: p.trackTuning && Object.fromEntries(Object.entries(p.trackTuning).filter(([id]) => refs.tracks.has(id))),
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
    return {id, name, code: local?.code, length, records};
  });
  return {drivers, vehicles, tracks};
}

export function previewChampionshipProfiles(file: Profiles, state: ProfileState, refs: ReturnType<typeof references>, legacy = false) {
  const additions: {label: string, detail: string}[] = [];
  const conflicts: ProfileConflict[] = [];
  const drivers = [...(state.driverProfiles ?? [])];
  const vehicles = vehicleCodes(state.tuning?.profiles ?? []);
  const tracks = [...(state.tracks?.list ?? [])];
  const directory = new DriverDirectory(drivers, state.deletedDrivers ?? []);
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
  const knownNames = new Set([...drivers.flatMap(profile => [profile.name, ...profile.aliases]),
    ...file.drivers.map(profile => profile.name)]);
  const knownIds = new Set(drivers.map(profile => profile.id));
  for (const reference of refs.drivers) {
    const deleted = directory.findDeleted(reference);
    const name = deleted?.name ?? reference;
    if (knownNames.has(reference) || knownNames.has(name)) {
      continue;
    }
    const id = deleted && !knownIds.has(deleted.id) ? deleted.id : newId();
    const aliases = deleted?.aliases.filter(alias => !knownNames.has(alias)) ?? [];
    drivers.push({id, name, aliases});
    knownIds.add(id);
    [name, ...aliases].forEach(alias => knownNames.add(alias));
    additions.push({label: 'Driver', detail: name});
  }
  const codes = new Map<string, string>();
  const trackIds = mergeTracks(tracks, file.tracks, compare);
  const cars = importVehicles(file.vehicles, vehicles, state.tuning?.retiredCodes, trackIds);
  cars.forEach((incoming, i) => {
    const source = file.vehicles[i];
    codes.set(legacy ? source.name : source.code, incoming.code);
    const index = vehicles.findIndex(p => p.code == incoming.code);
    compare('Car', incoming.code, vehicles[index], incoming, () => {
      vehicles[index < 0 ? vehicles.length : index] = incoming;
    });
  });
  const aliases = new Map(state.tuning?.legacyVehicles);
  for (const name of refs.cars) {
    if (name && !codes.has(name)) {
      const local = vehicles.find(car => (legacy ? car.name : car.code) == name);
      if (legacy && !local && aliases.has(name)) {
        codes.set(name, aliases.get(name));
        continue;
      }
      const car = local ?? vehicleCodes([{name, code: legacy ? undefined : name,
        values: defaultTuning(state.tuning ?? {controllers: [], profiles: []})}],
        [...vehicles.map(v => v.code), ...codes.values(), ...(legacy ? state.tuning?.retiredCodes ?? [] : [])])[0];
      codes.set(name, car.code);
      cars.push(car);
    }
  }
  const lookup = new CatalogImport(cars, conflicts);
  return {
    additions, conflicts, trackIds, driverIds, codes, lookup,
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
        after.driverProfiles = withDriverCodes(drivers);
        after.driverNames = [...new Set([...(state.driverNames ?? []).map(updated.name), ...drivers.map(p => p.name)])];
      }
      const enriched = lookup.apply(vehicles);
      if (canonical(enriched) != canonical(state.tuning?.profiles ?? [])) {
        before.tuning = state.tuning;
        after.tuning = {controllers: [], ...state.tuning, profiles: enriched};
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
