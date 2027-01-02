import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';

import type { RaceOptions } from '../app-settings';
import { newId } from '../rms/championship';
import { softyRoyalIdPattern } from '../rms/softyroyal';
import { matchTrack, trackAliases, trackCode, trackCodeLength, trackCodes } from '../track-codes';
import { I18nAlertService } from './i18n-alert.service';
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
  aliases?: string[];
  code?: string;
  length?: number;
  image?: string;
  softyRoyalId?: string;
  slotForgePlan?: string;
  planner?: 'softyroyal' | 'slotforge' | 'none';
  records: Partial<Record<RaceOptions['mode'] | 'overall', LapRecord>>;
}

export function trackPlanner(track?: Pick<Track, 'planner' | 'slotForgePlan' | 'softyRoyalId'>): NonNullable<Track['planner']> {
  return track?.planner ?? (track?.slotForgePlan ? 'slotforge' : track?.softyRoyalId ? 'softyroyal' : 'none');
}

export interface Tracks {
  active: string;
  list: Track[];
}

@Injectable({providedIn: 'root'})
export class TracksService {
  readonly tracks = this.settings.observe('tracks').pipe(
    map((value: Tracks) => value ? {...value, list: trackCodes(value.list)} : {active: '', list: []})
  );
  readonly current = this.tracks.pipe(map(({active, list}) => list.find(track => track.id == active)));
  private pending = Promise.resolve();

  constructor(private settings: SettingsService, private logger: LoggingService, private toast: I18nToastService,
    private alert: I18nAlertService, private translate: TranslateService) {}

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

  async save(track: Omit<Track, 'records'>, activate = true) {
    const {id, image, length, softyRoyalId, slotForgePlan, planner} = track;
    const name = track.name.trim();
    const aliases = trackAliases(name, track.aliases ?? []);
    if (!name || (length != null && (!Number.isFinite(length) || length <= 0))) {
      return undefined;
    }
    const savedId = id || newId();
    let saved = false;
    const success = await this.change(before => {
      if (softyRoyalId != null && !softyRoyalIdPattern.test(softyRoyalId)) {
        throw new Error('Invalid SoftyRoyal plan ID');
      }
      const {active, list} = before;
      if (matchTrack(list.filter(t => t.id != id), {name, aliases})) {
        this.toast.showShortCenter('Name already used');
        return before;
      }
      if (id && !list.some(t => t.id == id)) {
        throw new Error('Track no longer exists');
      }
      const used = new Set(list.filter(t => t.id != id).map(t => t.code));
      const code = track.code?.trim().toUpperCase() || trackCode(name, used);
      if (code.length > trackCodeLength) {
        throw new Error('Track code too long');
      }
      if (used.has(code)) {
        this.toast.showShortCenter('Short code already used');
        return before;
      }
      saved = true;
      const details = {name, aliases: aliases.length ? aliases : undefined, code, length, image, softyRoyalId, slotForgePlan, planner};
      if (id) {
        return {active, list: list.map(t => t.id == id ? {...t, ...details} : t)};
      }
      return {active: activate ? savedId : active,
        list: [...list, {id: savedId, ...details, records: {}}]};
    });
    return success && saved ? savedId : undefined;
  }

  async edit(track?: Track, activate = true) {
    let saved: string;
    const dialog = await this.alert.create({
      header: track ? 'Edit track' : 'New track',
      inputs: [{name: 'name', placeholder: this.translate.instant('Track'), value: track?.name},
        {name: 'length', type: 'number', value: track?.length, placeholder: this.translate.instant('Track length (m)'),
          attributes: {step: 'any', min: 0}}],
      buttons: [{text: 'Cancel', role: 'cancel'}, {
        text: 'Save', handler: async (input: {name: string, length: string}) => {
          saved = await this.save({id: track?.id, name: input.name ?? '', aliases: track?.aliases, code: track?.code, image: track?.image,
            softyRoyalId: track?.softyRoyalId, slotForgePlan: track?.slotForgePlan, planner: track?.planner,
            length: input.length ? Number(input.length) : undefined}, activate);
          return !!saved;
        }
      }]
    });
    await dialog.present();
    await dialog.onDidDismiss();
    return saved;
  }

  async chooseSlotForgeLength(lengths: number[]) {
    const format = new Intl.NumberFormat(this.translate.getCurrentLang(), {maximumFractionDigits: 3});
    let selected: number;
    const dialog = await this.alert.create({
      header: 'Choose a lap length',
      inputs: lengths.map((length, index) => ({
        type: 'radio' as const,
        label: this.translate.instant('Lane {{lane}}: {{length}} m', {lane: index + 1, length: format.format(length)}),
        value: length
      })),
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: (length?: number) => {
        selected = length;
        return length != null;
      }}]
    });
    await dialog.present();
    await dialog.onDidDismiss();
    return selected;
  }

  remove(id: string) {
    return this.change(({active, list}) => ({active: active == id ? '' : active, list: list.filter(t => t.id != id)}));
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
