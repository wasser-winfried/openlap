import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';

import type { RaceOptions } from '../app-settings';
import { newId } from '../rms/championship';
import { I18nToastService } from './i18n-toast.service';
import { LoggingService } from './logging.service';
import { SettingsService } from './settings.service';

interface LapRecord {
  driver: string;
  date: string;
  time: number;
}

export interface Track {
  id: string;
  name: string;
  length?: number;
  records: Partial<Record<RaceOptions['mode'] | 'overall', LapRecord>>;
}

export interface Tracks {
  active: string;
  list: Track[];
}

@Injectable({providedIn: 'root'})
export class TracksService {
  readonly tracks = this.settings.observe('tracks').pipe(
    map((value: Tracks) => value ?? {active: '', list: []})
  );
  readonly current = this.tracks.pipe(map(({active, list}) => list.find(track => track.id == active)));
  private pending = Promise.resolve();

  constructor(private settings: SettingsService, private logger: LoggingService, private toast: I18nToastService) {}

  // Compare against the latest record even when two cars cross before storage finishes.
  private change(update: (tracks: Tracks) => Tracks) {
    const task = this.pending.then(async () => {
      const before = await firstValueFrom(this.tracks);
      const after = update(before);
      if (after != before) {
        await this.settings.set('tracks', after);
      }
      return true;
    }).catch(error => {
      this.logger.error('Saving tracks', error);
      this.toast.showLongCenter('Could not save settings');
      return false;
    });
    this.pending = task.then(() => undefined);
    return task;
  }

  select(id: string) {
    return this.change(tracks => {
      if (id && !tracks.list.some(track => track.id == id)) {
        throw new Error('Track no longer exists');
      }
      return tracks.active == id ? tracks : {...tracks, active: id};
    });
  }

  save(name: string, track?: Track, length?: number) {
    this.change(({active, list}) => {
      if (track) {
        return {active, list: list.map(t => t.id == track.id ? {...t, name, length} : t)};
      }
      const id = newId();
      return {active: id, list: [...list, {id, name, length, records: {}}]};
    });
  }

  remove(id: string) {
    this.change(({active, list}) => ({active: active == id ? '' : active, list: list.filter(t => t.id != id)}));
  }

  clear(id: string) {
    this.change(({active, list}) => ({active, list: list.map(t => t.id == id ? {...t, records: {}} : t)}));
  }

  record(circuit: Track, mode: RaceOptions['mode'], lap: LapRecord) {
    this.change(tracks => {
      const track = tracks.list.find(t => t.id == circuit.id && t.length == circuit.length);
      if (!track || lap.time >= (track.records[mode]?.time ?? Infinity)) {
        return tracks;
      }
      const records = {...track.records, [mode]: lap};
      if (lap.time < (records.overall?.time ?? Infinity)) {
        records.overall = lap;
      }
      return {...tracks, list: tracks.list.map(t => t == track ? {...t, records} : t)};
    });
  }
}
