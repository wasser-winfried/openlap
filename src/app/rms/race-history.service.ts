import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';
import { Subject } from 'rxjs';
import { startWith, switchMap } from 'rxjs/operators';

import { RaceOptions } from '../app-settings';
import { Championship, defaultPoints, RaceTemplate } from './championship';
import { LeaderboardItem } from './leaderboard';

const CHAMPIONSHIPS = 'championships';

export interface RaceRecord {
  id: string;
  startedAt: string;
  savedAt: string;
  options: RaceOptions;
  qualifyingDriver?: string;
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

  private write(action: (db: Storage) => Promise<void>) {
    const task = this.pending.then(() => this.database).then(action);
    this.pending = task.then(() => undefined, () => undefined);
    return task;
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
      if (key != CHAMPIONSHIPS) {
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
