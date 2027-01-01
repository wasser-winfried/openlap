import { z } from 'zod';
import { canonical } from '../shared/canonical';

import { Championship, ChampionshipEvent, eventStandings, seasonStandings } from './championship';
import { csvText } from './race-results';
import type { RaceRecord } from './race-history.service';
import type { ProfileConflict } from '../settings/profile-transfer';
import { DriverDirectory } from '../driver-directory';
import { legacyVehicleCodes, linkVehicles } from '../vehicle-references';
import { vehicleCodeLength } from '../vehicle-codes';
import { championshipProfiles, checkReferences, collectProfiles, previewChampionshipProfiles, ProfileState } from './championship-profiles';

const name = z.string().trim().min(1);
const count = z.int().nonnegative();
const flag = z.boolean();
const date = z.iso.datetime();
const timing = z.array(z.number().nullable());
const level = count.max(15).optional();
const raceOptionsSchema = z.strictObject({
  mode: z.literal('race'), laps: count, time: count, pause: flag.optional(), slotmode: flag.optional(),
  stopfin: flag, drivers: z.int().min(1).max(6).optional(), auto: flag, pace: flag, minLapTime: count,
  assignments: z.array(z.strictObject({driver: z.string(), car: z.string()})).max(6).optional(),
  rotation: z.enum(['drivers', 'cars']).optional(),
  waiting: z.array(name).optional(),
  changeSeat: count.max(5).optional(),
  countIncidents: flag, penaltyMs: count
});
const options = raceOptionsSchema.refine(o => o.laps > 0 || o.time > 0);

function raceOptions<T extends {pause?: boolean, slotmode?: boolean}>(o: T) {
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
  initialGrid: templateSchema.transform(value => ({...value, options: raceOptions(value.options)})).optional(),
  raceTarget: z.int().positive().optional(),
  bonuses: z.array(z.strictObject({driver: name, points: count})),
  classification: z.array(z.strictObject({
    driver: name, position: count.min(1).max(6), points: count, time: count.optional()
  })).min(1).optional()
});
const result = z.strictObject({
  id: count.max(7), position: count.max(7),
  driver: z.strictObject({name, code: z.string(), color: z.string(), controllerName: z.string().optional(), profileId: name.optional()}),
  car: z.string().optional(), summary: z.strictObject({carLabel: name.optional(), controllerKnown: flag.optional()}).optional(),
  incidents: count.optional(), time: count.nullish(), laps: count,
  setup: z.strictObject({speed: level, brake: level, fuel: level}).optional(),
  last: timing, best: timing, times: z.array(z.array(count.nullable()).min(1)), finished: flag,
  fuel: z.number().optional(), pit: flag.optional(), pits: count.optional(), sector: count.optional(),
  gridpos: count.optional(), refuel: flag.optional(),
  average: z.number().optional(), pitTimes: z.array(count).optional(), pitSince: count.optional(),
  fuelPerLap: z.number().optional(), range: z.number().optional(), stops: count.optional()
}).refine(item => item.summary ? item.times.length == 0 && (!item.finished || item.time > 0) :
  Math.max(0, item.times.length - 1) == item.laps && item.times.every(row => row[0] != null) &&
  (!item.laps || item.time == item.times[item.laps][0]))
  .transform(item => ({...item, time: item.time}));
const measured = (item: z.infer<typeof result>) => item.laps > 0 || !!item.summary && (item.time > 0 || item.best[0] > 0);
const sessionOptions = z.strictObject({
  ...raceOptionsSchema.shape, mode: z.enum(['race', 'practice', 'qualifying']),
  sharedCar: z.strictObject({controller: count.max(5), car: name, drivers: z.array(name)}).optional()
});
const heat = z.strictObject({
  id: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z-[a-z0-9]+$/),
  startedAt: date, savedAt: date, options: sessionOptions, event: z.strictObject({id: name, name, championship: name}),
  qualifyingDriver: name.optional(),
  track: track.optional(),
  results: z.array(result).min(1).max(8)
}).refine(record => (record.options.mode == 'race' ? !record.qualifyingDriver && !record.options.sharedCar :
    record.options.mode == 'qualifying' && !!record.qualifyingDriver && !!record.options.sharedCar &&
    record.results.length == 1 && record.results.every(item => !item.summary && item.id == record.options.sharedCar.controller)) &&
  unique(record.results.map(item => item.id)) && record.results.some(measured) &&
  (!!(record.options.laps || record.options.time) || record.results.every(item => !!item.summary)) &&
  record.results.every((item, i) => item.position == i && (!record.options.countIncidents || item.incidents != null)));

// History reports use one-based positions and include derived columns. Rebuild
// the stored shape from the original crossings, not the report's calculations.
const reportItem = z.looseObject({
  id: count.max(7), controller: z.int().min(1).max(8), position: z.int().min(1).max(8),
  penaltyMs: count.nullable(), lapTimes: z.array(z.unknown())
}).refine(item => item.controller == item.id + 1)
  .transform(({controller, position, penaltyMs, lapTimes, ...item}) => ({...item, position: position - 1}))
  .pipe(result);
const report = z.strictObject({
  vehicleReferences: z.literal('code').optional(),
  ...heat.shape, heat: count.positive(), qualifyingDriver: name.optional(), event: heat.shape.event.optional(),
  options: sessionOptions,
  results: z.array(reportItem).min(1).max(8)
}).refine(r => unique(r.results.map(i => i.id)) && unique(r.results.map(i => i.position)) &&
  r.results.some(measured) && (!r.options.countIncidents || r.results.every(i => i.incidents != null)) &&
  (r.options.mode == 'race' ? (!!(r.options.laps || r.options.time) || r.results.every(i => !!i.summary)) &&
    !r.qualifyingDriver && r.results.every((item, index) => item.position == index) :
    (!r.event || r.options.mode == 'qualifying' && !!r.qualifyingDriver && !!r.options.sharedCar) &&
    r.results.every(i => !i.summary)) &&
  (r.options.mode == 'qualifying' || (!r.qualifyingDriver && !r.options.sharedCar)))
  .transform(({heat, options, vehicleReferences, ...record}) => ({
    vehicleReferences, record: {...record, options: {...options, pause: options.pause, slotmode: options.slotmode}}
  }));

export function previewSessions(text: string, championships: Championship[], records: RaceRecord[], state: ProfileState = {}) {
  const reserved = [...state.tuning?.retiredCodes ?? []];
  const aliases = new Map(state.tuning?.legacyVehicles);
  const legacy = linkVehicles(legacyVehicleCodes(state.tuning?.profiles ?? [], reserved, aliases));
  const codes = linkVehicles(value => {
    if (value && (value.length > vehicleCodeLength || value != value.trim().toUpperCase())) {
      throw new Error('Invalid vehicle code');
    }
    return value;
  });
  const incoming: RaceRecord[] = z.array(report).min(1).parse(JSON.parse(text)).map(({record, vehicleReferences}) => {
    (vehicleReferences ? codes : legacy).record(record);
    return record;
  });
  if (!unique(incoming.map(r => r.id))) {
    throw new Error('Duplicate session IDs');
  }
  const existing = new Map(records.map(r => [r.id, r]));
  const events = new Map<string, RaceRecord['event']>();
  for (const {event} of [...records, ...incoming]) {
    if (event) {
      const known = events.get(event.id);
      if (known && canonical(known) != canonical(event)) {
        throw new Error('Inconsistent Race Event references');
      }
      events.set(event.id, event);
    }
  }
  const additions: RaceRecord[] = [];
  const conflicts: {local: RaceRecord, incoming: RaceRecord, choice?: 'local' | 'file'}[] = [];
  for (const race of incoming) {
    const local = existing.get(race.id);
    if (local && (local.startedAt != race.startedAt || local.options.mode != race.options.mode ||
        canonical(local.event) != canonical(race.event))) {
      throw new Error('Session identity collision');
    }
    if (race.event && championships.some(c => c.events.some(e => e.id == race.event.id &&
        (c.name != race.event.championship || e.name != race.event.name)))) {
      throw new Error('Race Event identity collision');
    }
    if (!local) {
      additions.push(race);
    } else if (canonical(local) != canonical(race)) {
      conflicts.push({local, incoming: race});
    }
  }
  return {
    additions, conflicts, aliases,
    commit() {
      if (conflicts.some(c => !c.choice)) {
        throw new Error('Unresolved session conflicts');
      }
      return [...additions, ...conflicts.filter(c => c.choice == 'file').map(c => c.incoming)];
    }
  };
}

function unique(values: (string | number)[]) {
  return new Set(values).size == values.length;
}

const archive = z.strictObject({
  format: z.literal('openlap-championship'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), exportedAt: date,
  championship: z.strictObject({
    id: name, name, code: z.string().regex(/^[\p{L}\p{N}]{3}-\d{4}-\d{2}(?:-\d{2})?$/u).optional(),
    bestN: z.int().positive(), points: z.array(count).min(1), penaltyMs: count.optional(), completed: flag.optional(),
    fastestLapPoints: count.optional(),
    template: templateSchema.transform(value => ({...value, options: raceOptions(value.options)})).optional(),
    events: z.array(event)
  }),
  records: z.array(heat),
  profiles: championshipProfiles.optional()
}).refine(({version, championship, records}) => {
  const events = championship.events;
  const names = new Map(events.map(e => [e.id, e.name]));
  return (version == 4 || (!championship.code && championship.penaltyMs == null && championship.completed == null &&
      championship.points.length == 6 && events.every(event => !event.initialGrid) &&
      records.every(record => record.options.mode == 'race'))) &&
    (!championship.completed || events.every(e => e.state == 'final')) &&
    names.size == events.length && unique(events.map(e => e.name)) &&
    events.filter(e => e.state == 'active').length <= 1 &&
    events.every(e => unique(e.bonuses.map(b => b.driver)) &&
      (!e.classification || version >= 3 && e.state == 'final' && unique(e.classification.map(row => row.driver)))) &&
    (version >= 3 || records.every(r => r.results.every(item => !item.summary))) &&
    unique(records.map(r => r.id)) &&
    records.every(r => r.event.championship == championship.name && names.get(r.event.id) == r.event.name);
});

export function championshipCsv(championship: Championship, records: RaceRecord[], eventId?: string, code?: string) {
  const rows = ['Championship;Event;Date;Track;Driver;FinishedRaces;Races;Position;TimeWithPenaltiesMs;BestLapMs;FastestLaps;FastestBonus;ManualBonus;EventPoints;ChampionshipPosition;ChampionshipPoints;ChampionshipCode'];
  const races = championship.events.map(event => records.filter(r => r.options.mode == 'race' && r.event?.id == event.id));
  const results = championship.events.map((event, i) =>
    eventStandings(event, races[i], championship.points, championship.fastestLapPoints));
  const standings = new Map(seasonStandings(results, championship.bestN).map(row => [row.driver, row]));
  championship.events.forEach((event, i) => {
    if (eventId && event.id != eventId) {
      return;
    }
    const tracks = new Set(races[i].map(r => r.track?.name).filter(Boolean));
    if (event.setup) {
      tracks.add(event.setup.track.name);
    }
    const day = event.setup?.date ?? (event.classification ? races[i][0]?.startedAt.slice(0, 10) : undefined);
    const prefix = [championship.name, event.name, day ?? '', [...tracks].join(', ')].map(csvText);
    if (!results[i].length) {
      rows.push([...prefix, ...Array(12).fill(''), csvText(code ?? '')].join(';'));
    }
    for (const row of results[i]) {
      const season = standings.get(row.driver);
      rows.push([...prefix, csvText(row.driver), row.heats, races[i].length, row.position || '', row.position && Number.isFinite(row.time) ? row.time : '',
        Number.isFinite(row.best) ? row.best : '', row.fastestRaces.size, row.fastestBonus, row.bonus, row.points,
        season?.position, season?.points, csvText(code ?? '')].join(';'));
    }
  });
  return new Blob(['\ufeff', rows.join('\r\n')], {type: 'text/csv;charset=utf-8'});
}

export function championshipFile(championship: Championship, records: RaceRecord[], state?: ProfileState, code?: string) {
  const ids = new Set(championship.events.map(e => e.id));
  const directory = new DriverDirectory(state?.driverProfiles ?? [], state?.deletedDrivers ?? []);
  championship = directory.championship(championship);
  let races = records.filter(r => ids.has(r.event?.id) &&
    (r.options.mode == 'race' || r.options.mode == 'qualifying')).map(directory.record);
  const profiles = state && collectProfiles(championship, races, state);
  if (profiles) {
    const refs = checkReferences(championship, races, profiles);
    races = races.map(race => ({...race, results: race.results.map(item => {
      const {controllerName, ...driver} = item.driver;
      return controllerName && !refs.drivers.has(controllerName) ? {...item, driver} : item;
    })}));
  }
  const data = JSON.stringify({
    format: 'openlap-championship',
    version: code || championship.penaltyMs != null || championship.completed != null || championship.points.length != 6 ||
      championship.events.some(event => event.initialGrid) || races.some(record => record.options.mode == 'qualifying') ? 4 :
      championship.events.some(e => e.classification) || races.some(r => r.results.some(item => item.summary)) ? 3 : 2,
    exportedAt: new Date().toISOString(), championship: {...championship, code},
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
  // The code in the file describes the exporting installation; redraw it using local dates and collisions.
  const {code: _code, ...incoming} = file.championship;
  const names = new Map(incoming.events.map(event => [event.id, event.name]));
  if (records.some(({event}) => event && names.has(event.id) &&
      (event.championship != incoming.name || event.name != names.get(event.id)))) {
    throw new Error('Race history belongs to another Race Event');
  }
  const races = file.records.map(source => ({...source, options: raceOptions(source.options)}));
  const data = file.profiles ?? {drivers: [], vehicles: [], tracks: []};
  const legacy = file.version == 1;
  const refs = checkReferences(incoming, races, data, legacy);
  const preview = previewChampionshipProfiles(data, state, refs, legacy);
  const links = linkVehicles(value => preview.codes.get(value?.trim()) ?? value);
  links.championship(incoming);
  races.forEach(links.record);
  const profiles = includeProfiles ? preview : undefined;
  if (file.profiles && profiles) {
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
  if (incoming.completed != null) {
    merge('Completed', '', target.completed, incoming.completed, () => target.completed = incoming.completed);
  }
  if (incoming.penaltyMs != null || file.version == 4) {
    merge('Penalty per incident (seconds)', '', target.penaltyMs == null ? undefined : target.penaltyMs / 1000,
      incoming.penaltyMs == null ? undefined : incoming.penaltyMs / 1000, () => target.penaltyMs = incoming.penaltyMs);
  }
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
    if (source.classification) {
      merge('Results', source.name, existing.classification, source.classification,
        () => existing.classification = source.classification);
    }
    if (source.setup) {
      merge('Race Event setup', source.name, existing.setup, source.setup, () => existing.setup = source.setup);
    }
    if (source.initialGrid) {
      merge('Race Event setup', source.name, existing.initialGrid, source.initialGrid, () => existing.initialGrid = source.initialGrid);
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
    } else if (existing.event?.id != record.event.id || existing.startedAt != record.startedAt ||
        existing.options.mode != record.options.mode) {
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
  const hasProfiles = !!file.profiles || refs.drivers.size > 0;
  return {
    local, target, conflicts: allConflicts, newHeats, newEvents, exportedAt: file.exportedAt,
    aliases: legacy ? preview.codes : undefined,
    hasProfiles, additions: profiles?.additions ?? [], profileConflicts, lookup: profiles?.lookup,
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
      if (target.completed) {
        target.events.forEach(event => event.state = 'final');
      }
      const changes = hasProfiles || profiles?.lookup.chosen.length ? profiles?.commit() : undefined;
      const merged = changes?.links ? changes.links.championship(target) : target;
      return {championships: local ? championships.map(c => c == local ? merged : c) : [...championships, merged],
        writes: changes?.links ? writes.map(changes.links.record) : writes, profiles: changes};
    }
  };
}
