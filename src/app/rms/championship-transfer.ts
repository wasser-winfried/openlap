import { z } from 'zod';
import { canonical } from '../shared/canonical';

import type { Championship, ChampionshipEvent } from './championship';
import type { RaceRecord } from './race-history.service';
import type { ProfileConflict } from '../settings/profile-transfer';
import { DriverDirectory } from '../driver-directory';
import { championshipProfiles, checkReferences, collectProfiles, previewChampionshipProfiles, ProfileState } from './championship-profiles';

const name = z.string().trim().min(1);
const count = z.int().nonnegative();
const flag = z.boolean();
const date = z.iso.datetime();
const timing = z.array(z.number().nullable());
const level = count.max(15).optional();
const options = z.strictObject({
  mode: z.literal('race'), laps: count, time: count, pause: flag.optional(), slotmode: flag.optional(),
  stopfin: flag, drivers: z.int().min(1).max(6).optional(), auto: flag, pace: flag, minLapTime: count,
  assignments: z.array(z.strictObject({driver: z.string(), car: z.string()})).max(6).optional(),
  rotation: z.enum(['drivers', 'cars']).optional(),
  waiting: z.array(name).optional(),
  changeSeat: count.max(5).optional(),
  countIncidents: flag, penaltyMs: count
}).refine(o => o.laps > 0 || o.time > 0);

function raceOptions(o: z.infer<typeof options>) {
  // Disabled controls are omitted by the race setup form.
  return {...o, pause: o.pause, slotmode: o.slotmode};
}
const track = z.strictObject({id: name, name, length: z.number().positive().optional()});
const templateSchema = z.strictObject({
  options, drivers: z.array(name), cars: z.array(name), fuel: z.enum(['', 'OFF', 'ON', 'REAL'])
});
const setup = templateSchema.extend({date: z.iso.date(), track, fixed: flag}).refine(({fixed, options}) => {
  if (!fixed) {
    return true;
  }
  const grid = options.assignments || [];
  return options.rotation == 'drivers' && !options.waiting?.length && !options.auto && !options.pace &&
    grid.length > 0 && options.drivers == grid.length && grid.every(row => row.driver.trim() && row.car.trim()) &&
    unique(grid.map(row => row.driver.trim())) && unique(grid.map(row => row.car.trim()));
}).transform(value => ({...value, options: raceOptions(value.options)}));
const event = z.strictObject({
  id: name, name, state: z.enum(['active', 'paused', 'final']),
  setup: setup.optional(),
  raceTarget: z.int().positive().optional(),
  bonuses: z.array(z.strictObject({driver: name, points: count}))
});
const result = z.strictObject({
  id: count.max(7), position: count.max(7),
  driver: z.strictObject({name, code: z.string(), color: z.string(), controllerName: z.string().optional(), profileId: name.optional()}),
  car: z.string().optional(), incidents: count.optional(), time: count.nullish(), laps: count,
  setup: z.strictObject({speed: level, brake: level, fuel: level}).optional(),
  last: timing, best: timing, times: z.array(z.array(count.nullable()).min(1)), finished: flag,
  fuel: z.number().optional(), pit: flag.optional(), pits: count.optional(), sector: count.optional(),
  gridpos: count.optional(), refuel: flag.optional(),
  average: z.number().optional(), pitTimes: z.array(count).optional(), pitSince: count.optional(),
  fuelPerLap: z.number().optional(), range: z.number().optional(), stops: count.optional()
}).refine(item => Math.max(0, item.times.length - 1) == item.laps &&
  item.times.every(row => row[0] != null) && (!item.laps || item.time == item.times[item.laps][0]))
  .transform(item => ({...item, time: item.time}));
const heat = z.strictObject({
  id: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z-[a-z0-9]+$/),
  startedAt: date, savedAt: date, options, event: z.strictObject({id: name, name, championship: name}),
  track: track.optional(),
  results: z.array(result).min(1).max(8)
}).refine(record => unique(record.results.map(item => item.id)) && record.results.some(item => item.laps > 0) &&
  record.results.every((item, i) => item.position == i && (!record.options.countIncidents || item.incidents != null)));

function unique(values: (string | number)[]) {
  return new Set(values).size == values.length;
}

const archive = z.strictObject({
  format: z.literal('openlap-championship'), version: z.literal(1), exportedAt: date,
  championship: z.strictObject({
    id: name, name, bestN: z.int().positive(), points: z.array(count).length(6),
    fastestLapPoints: count.optional(),
    template: templateSchema.transform(value => ({...value, options: raceOptions(value.options)})).optional(),
    events: z.array(event)
  }),
  records: z.array(heat),
  profiles: championshipProfiles.optional()
}).refine(({championship, records}) => {
  const events = championship.events;
  const names = new Map(events.map(e => [e.id, e.name]));
  return names.size == events.length && unique(events.map(e => e.name)) &&
    events.filter(e => e.state == 'active').length <= 1 &&
    events.every(e => unique(e.bonuses.map(b => b.driver))) && unique(records.map(r => r.id)) &&
    records.every(r => r.event.championship == championship.name && names.get(r.event.id) == r.event.name);
});

export function championshipFile(championship: Championship, records: RaceRecord[], state?: ProfileState) {
  const ids = new Set(championship.events.map(e => e.id));
  const directory = new DriverDirectory(state?.driverProfiles ?? []);
  championship = directory.championship(championship);
  let races = records.filter(r => ids.has(r.event?.id) && r.options.mode == 'race').map(directory.record);
  const profiles = state && collectProfiles(championship, races, state);
  if (profiles) {
    const refs = checkReferences(championship, races, profiles);
    races = races.map(race => ({...race, results: race.results.map(item => {
      const {controllerName, ...driver} = item.driver;
      return controllerName && !refs.drivers.has(controllerName) ? {...item, driver} : item;
    })}));
  }
  const data = JSON.stringify({
    format: 'openlap-championship', version: 1, exportedAt: new Date().toISOString(), championship,
    records: races, profiles
  });
  archive.parse(JSON.parse(data));
  return new Blob([data], {type: 'application/json'});
}

export interface Conflict extends ProfileConflict {
  heats?: RaceRecord[];
}

export function previewImport(text: string, championships: Championship[], records: RaceRecord[],
    state: ProfileState = {}, includeProfiles = true) {
  const file = archive.parse(JSON.parse(text));
  const incoming: Championship = file.championship;
  const races = file.records.map(source => ({...source, options: raceOptions(source.options)}));
  if (file.profiles) {
    checkReferences(incoming, races, file.profiles);
  }
  const profiles = file.profiles && includeProfiles ? previewChampionshipProfiles(file.profiles, state) : undefined;
  if (profiles) {
    const linkTrack = (track?: RaceRecord['track']) => {
      if (track) {
        track.id = profiles.trackIds.get(track.id) ?? track.id;
      }
    };
    incoming.events.forEach(event => linkTrack(event.setup?.track));
    for (const race of races) {
      linkTrack(race.track);
      for (const {driver} of race.results) {
        if (driver.profileId) {
          driver.profileId = profiles.driverIds.get(driver.profileId) ?? driver.profileId;
        }
      }
    }
  }
  const local = championships.find(c => c.id == incoming.id);
  if (championships.some(c => (c.name == incoming.name) != (c.id == incoming.id) ||
      (c != local && c.events.some(e => incoming.events.some(other => e.id == other.id))))) {
    throw new Error('Championship identity collision');
  }
  const target: Championship = local ? JSON.parse(JSON.stringify(local)) : {...incoming, events: []};
  const conflicts: Conflict[] = [];
  const writes: RaceRecord[] = [];
  const merge = (label: string, detail: string, before: unknown, after: unknown, apply: () => void, heats?: RaceRecord[]) => {
    if (canonical(before) != canonical(after)) {
      conflicts.push({label, detail, local: before, incoming: after, apply, heats});
    }
  };
  merge('Best Race Events to count', '', target.bestN, incoming.bestN, () => target.bestN = incoming.bestN);
  merge('Points', '', target.points, incoming.points, () => target.points = incoming.points);
  merge('Fastest lap bonus per race', '', target.fastestLapPoints ?? 0, incoming.fastestLapPoints ?? 0,
    () => target.fastestLapPoints = incoming.fastestLapPoints);
  if (!target.template) {
    target.template = incoming.template;
  } else if (incoming.template) {
    merge('Race template', '', target.template, incoming.template, () => target.template = incoming.template);
  }
  for (const source of incoming.events) {
    const existing = target.events.find(e => e.id == source.id);
    if (target.events.some(e => (e.id == source.id) != (e.name == source.name))) {
      throw new Error('Event identity collision');
    }
    if (!existing) {
      target.events.push({...source, state: source.state == 'active' ? 'paused' : source.state});
      continue;
    }
    const state: ChampionshipEvent['state'] = source.state == 'active' ?
      (existing.state == 'active' ? 'active' : 'paused') : source.state;
    merge('Race Event', source.name, existing.state, state, () => existing.state = state);
    merge('Planned races', source.name, existing.raceTarget, source.raceTarget,
      () => existing.raceTarget = source.raceTarget);
    if (source.setup) {
      merge('Race Event setup', source.name, existing.setup, source.setup, () => existing.setup = source.setup);
    }
    const drivers = new Set([...existing.bonuses, ...source.bonuses].map(b => b.driver));
    for (const driver of drivers) {
      const before = existing.bonuses.find(b => b.driver == driver)?.points ?? 0;
      const after = source.bonuses.find(b => b.driver == driver)?.points ?? 0;
      merge('Bonus points', `${source.name} · ${driver}`, before, after, () => {
        existing.bonuses = existing.bonuses.filter(b => b.driver != driver);
        if (after) {
          existing.bonuses.push({driver, points: after});
        }
      });
    }
  }
  const byId = new Map(records.map(r => [r.id, r]));
  for (const record of races) {
    const existing = byId.get(record.id);
    if (!existing) {
      writes.push(record);
    } else if (existing.event?.id != record.event.id || existing.startedAt != record.startedAt) {
      throw new Error('Heat identity collision');
    } else {
      for (const item of record.results) {
        const original = existing.results.find(row => row.id == item.id);
        if (original?.driver.controllerName && !item.driver.controllerName) {
          item.driver.controllerName = original.driver.controllerName;
        }
      }
      merge('Race', `${record.event.name} · ${record.startedAt}`, existing, record,
        () => writes.push(record), [existing, record]);
    }
  }
  const newHeats = writes.length;
  const newEvents = target.events.length - (local?.events.length || 0);
  const profileConflicts = profiles?.conflicts ?? [];
  const allConflicts: Conflict[] = [...conflicts, ...profileConflicts];
  return {
    local, target, conflicts: allConflicts, newHeats, newEvents, exportedAt: file.exportedAt,
    hasProfiles: !!file.profiles, additions: profiles?.additions ?? [], profileConflicts,
    older: records.some(r => r.event?.championship == incoming.name && r.savedAt > file.exportedAt),
    paused: incoming.events.some(e => e.state == 'active' && !local?.events.some(l => l.id == e.id && l.state == 'active')),
    commit() {
      if (allConflicts.some(c => !c.choice)) {
        throw new Error('Unresolved import conflicts');
      }
      for (const conflict of conflicts) {
        if (conflict.choice == 'file') {
          conflict.apply();
        }
      }
      const changes = profiles?.commit();
      const merged = changes?.links ? changes.links.championship(target) : target;
      return {championships: local ? championships.map(c => c == local ? merged : c) : [...championships, merged],
        writes: changes?.links ? writes.map(changes.links.record) : writes, profiles: changes};
    }
  };
}
