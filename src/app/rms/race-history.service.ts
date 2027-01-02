import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';
import { BehaviorSubject, Subject } from 'rxjs';
import { startWith, switchMap } from 'rxjs/operators';

import { RaceOptions, TuningSettings } from '../app-settings';
import { vehicleCodes } from '../vehicle-codes';
import { legacyVehicleCodes, linkVehicles } from '../vehicle-references';
import { SettingsService } from '../services/settings.service';
import { LoggingService } from '../services/logging.service';
import { canonical } from '../shared/canonical';
import { localTrackImages, localVehicleImages } from '../tuning/car-image';
import { applyChampionshipPenalty, Championship, defaultPoints, EventSetup, RaceTemplate } from './championship';
import type { ProfileState } from './championship-profiles';
import { nextEventSetup, rotationSize } from './rotation';
import { LeaderboardItem } from './leaderboard';

const CHAMPIONSHIPS = 'championships';
const IMPORT = 'pending-import';
const VEHICLE_CODES = 'vehicle-code-references';

interface ImportJournal {
  migration?: boolean;
  championships: Championship[];
  previous: {id: string, record?: RaceRecord}[];
  profiles?: ProfileState;
}

export interface RaceRecord {
  id: string;
  startedAt: string;
  savedAt: string;
  options: RaceOptions;
  qualifyingDriver?: string;
  track?: {id: string, name: string, length?: number};
  event?: {id: string, name: string, championship: string};
  results: LeaderboardItem[];
}

@Injectable({ providedIn: 'root' })
export class RaceHistoryService {
  constructor(private settings: SettingsService, private logger: LoggingService) {}

  private database = this.open();
  private changed = new Subject<void>();
  private demoRuns = new BehaviorSubject<RaceRecord[]>([]);
  private removedEvents = new Set<string>();
  private pending = Promise.resolve();

  readonly records = this.changed.pipe(startWith(undefined), switchMap(() => this.list()));
  readonly demoQualifyingRuns = this.demoRuns.asObservable();

  recordDemoQualifyingRun(record: RaceRecord) {
    if (this.removedEvents.has(record.event.id)) {
      return;
    }
    this.demoRuns.next([record, ...this.demoRuns.value.filter(run => run.id != record.id)]);
  }

  private async open() {
    const db = await new Storage({name: 'openlap_history'}).create();
    const journal: ImportJournal = await db.get(IMPORT);
    if (journal) {
      await this.restore(db, journal);
    }
    const championships: Championship[] = await db.get(CHAMPIONSHIPS) ?? [];
    if (championships.some(c => !c.id || !c.points)) {
      for (const c of championships) {
        c.id ??= 'legacy-' + (c.events[0]?.id || c.name);
        c.points ??= [...defaultPoints];
      }
      await db.set(CHAMPIONSHIPS, championships);
    }
    if (!await db.get(VEHICLE_CODES)) {
      await this.migrateCars(db, championships);
    }
    return db;
  }

  async ready() {
    await this.database;
  }

  private async migrateCars(db: Storage, championships: Championship[]) {
    const keys = (await this.settings.keys()).filter(key =>
      ['race', 'qualifying', 'nextRace', 'tuning'].includes(key) || key.startsWith('garage:'));
    const before = Object.fromEntries(await Promise.all(keys.map(async key => [key, await this.settings.get(key)])));
    const after = structuredClone(before);
    const tuning: TuningSettings = after['tuning'] ?? {controllers: [], profiles: []};
    tuning.profiles = vehicleCodes(tuning.profiles ?? []);
    const reserved: string[] = [];
    const aliases = new Map<string, string>();
    const resolve = legacyVehicleCodes(tuning.profiles, reserved, aliases);
    const links = linkVehicles(resolve);
    for (const key of keys) {
      if (key.startsWith('garage:')) {
        for (const log of after[key] ?? []) {
          if (log?.car) {
            log.car = resolve(log.car);
          }
        }
      } else if (key != 'tuning') {
        links.options(after[key]);
      }
    }
    const updated = structuredClone(championships);
    updated.forEach(links.championship);
    const journal: ImportJournal = {migration: true, championships, previous: [], profiles: before};
    const writes: RaceRecord[] = [];
    await db.forEach((record: RaceRecord, key) => {
      if (key == CHAMPIONSHIPS || key == IMPORT || key == VEHICLE_CODES) {
        return;
      }
      const copy = structuredClone(record);
      links.record(copy);
      if (canonical(copy) != canonical(record)) {
        journal.previous.push({id: key, record});
        writes.push(copy);
      }
    });
    if (reserved.length) {
      tuning.retiredCodes = reserved;
      tuning.legacyVehicles = [...aliases];
      before['tuning'] ??= null;
      after['tuning'] = tuning;
    }
    await db.set(IMPORT, journal);
    try {
      await this.settings.setMany(after);
      for (const record of writes) {
        await db.set(record.id, record);
      }
      await db.set(CHAMPIONSHIPS, updated);
      await db.set(VEHICLE_CODES, true);
      await db.remove(IMPORT);
    } catch (error) {
      await this.restore(db, journal);
      throw error;
    }
  }

  private async restore(db: Storage, journal: ImportJournal) {
    if (journal.migration) {
      await db.remove(VEHICLE_CODES);
    }
    if (journal.profiles) {
      await this.settings.setMany({...journal.profiles});
    }
    for (const {id, record} of journal.previous) {
      if (record) {
        await db.set(id, record);
      } else {
        await db.remove(id);
      }
    }
    await db.set(CHAMPIONSHIPS, journal.championships);
    await db.remove(IMPORT);
  }

  // Ionic Storage has no multi-key transactions. Queue writes and recover interrupted imports on open.
  private write(action: (db: Storage) => Promise<void>) {
    const task = this.pending.then(() => this.database).then(action);
    this.pending = task.then(() => undefined, () => undefined);
    return task;
  }

  async profileState(): Promise<ProfileState> {
    await this.database;
    const [driverProfiles, driverNames, tuning, tracks, deletedDrivers] = await Promise.all([
      this.settings.get('driverProfiles'), this.settings.get('driverNames'),
      this.settings.get('tuning'), this.settings.get('tracks'), this.settings.get('deletedDrivers')
    ]);
    return {driverProfiles, driverNames, tuning, tracks, deletedDrivers};
  }

  async importChampionship(before: Championship[], records: RaceRecord[], after: Championship[], writes: RaceRecord[],
      profiles?: {before: ProfileState, after: ProfileState}, aliases?: Map<string, string>) {
    if (profiles) {
      const {tuning, tracks} = profiles.after;
      const [cars, circuits] = await Promise.all([
        tuning && localVehicleImages(tuning.profiles, profiles.before.tuning?.profiles ?? [], this.logger),
        tracks && localTrackImages(tracks.list, profiles.before.tracks?.list ?? [], this.logger)
      ]);
      profiles = {before: profiles.before, after: {...profiles.after,
        ...(cars ? {tuning: {...tuning, profiles: cars}} : {}),
        ...(circuits ? {tracks: {...tracks, list: circuits}} : {})
      }};
    }
    await this.write(async db => {
      const previous = new Map(records.map(record => [record.id, record]));
      if (JSON.stringify(await db.get(CHAMPIONSHIPS) ?? []) != JSON.stringify(before)) {
        throw new Error('Championships changed during preview');
      }
      const journal: ImportJournal = {championships: before, previous: []};
      const oldPenalties = new Map(before.flatMap(series => series.events.map(event => [event.id, series.penaltyMs] as const)));
      const penalties = new Map(after.flatMap(series => series.events.map(event => [event.id, series.penaltyMs] as const)));
      const updates = new Map(writes.map(record => [record.id, applyChampionshipPenalty(record, penalties.get(record.event?.id))]));
      for (const record of records) {
        const event = record.event?.id;
        if (!updates.has(record.id) && oldPenalties.get(event) != penalties.get(event)) {
          const updated = applyChampionshipPenalty(record, penalties.get(event));
          if (updated != record) {
            updates.set(record.id, updated);
          }
        }
      }
      writes = [...updates.values()];
      // Archives without Garage profiles must not let a later car claim a historical code.
      const saved: TuningSettings = await this.settings.get('tuning');
      const tuning = profiles?.after.tuning ?? saved;
      const assigned = new Set(tuning?.profiles?.map(car => car.code));
      const reserved = new Set(tuning?.retiredCodes);
      const legacy = new Map(tuning?.legacyVehicles);
      const reserve = (code: string) => {
        if (code && !assigned.has(code)) {
          reserved.add(code);
        }
      };
      for (const series of after) {
        for (const template of [series.template, ...series.events.flatMap(event => [event.setup, event.initialGrid])]) {
          template?.cars.forEach(reserve);
          template?.options.assignments?.forEach(row => reserve(row.car));
        }
      }
      for (const record of writes) {
        record.results.forEach(item => reserve(item.car));
        record.options.assignments?.forEach(row => reserve(row.car));
        reserve(record.options.sharedCar?.car);
      }
      aliases?.forEach((code, name) => {
        if (reserved.has(code)) {
          legacy.set(name, code);
        }
      });
      if (reserved.size > (tuning?.retiredCodes?.length ?? 0) || legacy.size > (tuning?.legacyVehicles?.length ?? 0)) {
        profiles ??= {before: {}, after: {}};
        if (!profiles.after.tuning) {
          profiles.before.tuning = saved;
        }
        profiles.after.tuning = {controllers: [], profiles: [], ...tuning, retiredCodes: [...reserved], legacyVehicles: [...legacy]};
      }
      for (const {id} of writes) {
        const record = previous.get(id);
        if (JSON.stringify(await db.get(id) ?? null) != JSON.stringify(record ?? null)) {
          throw new Error('Heat changed during preview');
        }
        journal.previous.push({id, record});
      }
      if (profiles && Object.keys(profiles.after).length) {
        for (const [key, value] of Object.entries(profiles.before)) {
          if (canonical(await this.settings.get(key)) != canonical(value)) {
            throw new Error('Profiles changed during preview');
          }
        }
        journal.profiles = profiles.before;
      }
      await this.commitChampionships(db, journal, after, writes, profiles?.after);
      after.forEach(series => series.events.forEach(event => this.removedEvents.delete(event.id)));
    });
    this.changed.next();
  }

  private async commitChampionships(db: Storage, journal: ImportJournal, championships: Championship[],
      records: RaceRecord[], profiles?: ProfileState) {
    await db.set(IMPORT, journal);
    try {
      for (const record of records) {
        await db.set(record.id, record);
      }
      await db.set(CHAMPIONSHIPS, championships);
      if (journal.profiles) {
        await this.settings.setMany({...profiles});
      }
      await db.remove(IMPORT);
    } catch (error) {
      await this.restore(db, journal);
      throw error;
    }
  }

  async deleteEvent(championshipId: string, eventId: string) {
    await this.write(async db => {
      const championships: Championship[] = await db.get(CHAMPIONSHIPS) ?? [];
      const series = championships.find(entry => entry.id == championshipId);
      if (!series?.events.some(event => event.id == eventId)) {
        throw new Error('Race Event no longer exists');
      }
      const after = championships.map(entry => entry == series
        ? {...series, events: series.events.filter(event => event.id != eventId)} : entry);
      const previous: ImportJournal['previous'] = [];
      const detached: RaceRecord[] = [];
      await db.forEach((record: RaceRecord, key) => {
        if (key != CHAMPIONSHIPS && key != IMPORT && key != VEHICLE_CODES && record.event?.id == eventId) {
          previous.push({id: key, record});
          detached.push({...record, event: undefined});
        }
      });
      await this.commitChampionships(db, {championships, previous}, after, detached);
      this.removedEvents.add(eventId);
    });
    this.demoRuns.next(this.demoRuns.value.filter(run => run.event.id != eventId));
    this.changed.next();
  }

  async championships(): Promise<Championship[]> {
    await this.pending;
    return (await (await this.database).get(CHAMPIONSHIPS)) ?? [];
  }

  async saveChampionships(championships: Championship[], scoring = false) {
    if (scoring) {
      const [before, records] = await Promise.all([this.championships(), this.list()]);
      await this.importChampionship(before, records, championships, []);
      return;
    }
    await this.write(async db => { await db.set(CHAMPIONSHIPS, championships); });
  }

  async activeRace(): Promise<{
    event?: RaceRecord['event'], template?: RaceTemplate, setup?: EventSetup, initialGrid?: RaceTemplate,
    targetReached?: boolean, penaltyMs?: number, sessions?: RaceRecord[], track?: RaceRecord['track']
  }> {
    for (const championship of await this.championships()) {
      const event = championship.events.find(entry => entry.state == 'active');
      if (event) {
        const setup = event.setup;
        const sessions = (await this.list()).filter(record => record.event?.id == event.id);
        const heats = sessions.filter(record => record.options.mode == 'race');
        const next = nextEventSetup(setup, heats);
        const target = event.raceTarget ?? rotationSize(setup?.options) ?? rotationSize(next?.options);
        return {
          event: {id: event.id, name: event.name, championship: championship.name},
          template: championship.template,
          sessions, track: setup?.track,
          initialGrid: !setup && !heats.length ? event.initialGrid : undefined,
          penaltyMs: championship.penaltyMs,
          setup: next, targetReached: target != null && heats.length >= target
        };
      }
    }
    return {};
  }

  async save(record: RaceRecord) {
    await this.write(async db => {
      const series: Championship[] = record.event ? await db.get(CHAMPIONSHIPS) ?? [] : [];
      const championship = series.find(c => c.events.some(event => event.id == record.event.id));
      const current = !championship && this.removedEvents.has(record.event?.id) ? {...record, event: undefined} : record;
      await db.set(record.id, applyChampionshipPenalty(current, championship?.penaltyMs));
    });
    this.changed.next();
  }

  async list(): Promise<RaceRecord[]> {
    await this.pending;
    const db = await this.database;
    const records: RaceRecord[] = [];
    await db.forEach((record: RaceRecord, key) => {
      if (key != CHAMPIONSHIPS && key != IMPORT && key != VEHICLE_CODES) {
        records.push(record);
      }
    });
    return records.sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id));
  }

  async remove(ids: string[]) {
    try {
      await this.write(async db => {
        for (const id of ids) {
          await db.remove(id);
        }
      });
    } finally {
      this.changed.next();
    }
  }
}
