import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';
import { Subject } from 'rxjs';
import { startWith, switchMap } from 'rxjs/operators';

import { RaceOptions } from '../app-settings';
import { Championship, defaultPoints, RaceTemplate } from './championship';
import { LeaderboardItem } from './leaderboard';

const CHAMPIONSHIPS = 'championships';
const IMPORT = 'pending-import';

interface ImportJournal {
  championships: Championship[];
  previous: {id: string, record?: RaceRecord}[];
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
  private database = this.open();
  private changed = new Subject<void>();
  private pending = Promise.resolve();

  readonly records = this.changed.pipe(startWith(undefined), switchMap(() => this.list()));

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
    return db;
  }

  private async restore(db: Storage, journal: ImportJournal) {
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

  async importChampionship(before: Championship[], records: RaceRecord[], after: Championship[], writes: RaceRecord[]) {
    await this.write(async db => {
      const previous = new Map(records.map(record => [record.id, record]));
      if (JSON.stringify(await db.get(CHAMPIONSHIPS) ?? []) != JSON.stringify(before)) {
        throw new Error('Championships changed during preview');
      }
      const journal: ImportJournal = {championships: before, previous: []};
      for (const {id} of writes) {
        const record = previous.get(id);
        if (JSON.stringify(await db.get(id) ?? null) != JSON.stringify(record ?? null)) {
          throw new Error('Heat changed during preview');
        }
        journal.previous.push({id, record});
      }
      await db.set(IMPORT, journal);
      try {
        for (const record of writes) {
          await db.set(record.id, record);
        }
        await db.set(CHAMPIONSHIPS, after);
        await db.remove(IMPORT);
      } catch (error) {
        await this.restore(db, journal);
        throw error;
      }
    });
    this.changed.next();
  }

  async championships(): Promise<Championship[]> {
    await this.pending;
    return (await (await this.database).get(CHAMPIONSHIPS)) ?? [];
  }

  async saveChampionships(championships: Championship[]) {
    await this.write(async db => { await db.set(CHAMPIONSHIPS, championships); });
  }

  async activeEvent(): Promise<RaceRecord['event']> {
    return (await this.activeRace()).event;
  }

  async activeRace(): Promise<{event?: RaceRecord['event'], template?: RaceTemplate}> {
    for (const championship of await this.championships()) {
      const event = championship.events.find(entry => entry.state == 'active');
      if (event) {
        return {event: {id: event.id, name: event.name, championship: championship.name}, template: championship.template};
      }
    }
    return {};
  }

  async save(record: RaceRecord) {
    await this.write(async db => { await db.set(record.id, record); });
    this.changed.next();
  }

  async list(): Promise<RaceRecord[]> {
    await this.pending;
    const db = await this.database;
    const records: RaceRecord[] = [];
    await db.forEach((record: RaceRecord, key) => {
      if (key != CHAMPIONSHIPS && key != IMPORT) {
        records.push(record);
      }
    });
    return records.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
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
