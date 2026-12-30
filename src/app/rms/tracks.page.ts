import { Component } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import { I18nAlertService, I18nToastService, LoggingService, Track, TracksService } from '../services';
import { carImage } from '../tuning/car-image';
import { trackCode, trackCodeLength } from '../track-codes';

@Component({
  templateUrl: 'tracks.page.html',
  styleUrls: ['../shared/profile-tiles.scss'],
  standalone: false
})
export class TracksPage {
  readonly modes = ['overall', 'practice', 'qualifying', 'race'] as const;
  readonly labels = {overall: 'Overall', practice: 'Free Practice', qualifying: 'Qualifying', race: 'Race'};
  draft: Track;
  readonly codeLength = trackCodeLength;
  private usedCodes = new Set<string>();
  tab = 'Details';
  busy = false;
  readonly selected = this.tracks.tracks.pipe(
    map(data => data.list.find(track => track.id == this.draft?.id)),
    map(track => track && ({
      track, rows: this.modes.map(mode => ({mode: this.translate.instant(this.labels[mode]), ...track.records[mode]}))
    }))
  );

  constructor(public tracks: TracksService, private alert: I18nAlertService, private translate: TranslateService,
    private logger: LoggingService, private toast: I18nToastService) {}

  get automaticCode() {
    return this.draft.name?.trim() ? trackCode(this.draft.name, this.usedCodes) : '';
  }

  get codeTaken() {
    return this.usedCodes.has(this.draft.code?.trim().toUpperCase() || this.automaticCode);
  }

  edit(list: Track[], track?: Track) {
    this.usedCodes = new Set(list.filter(t => t.id != track?.id).map(t => t.code));
    this.tab = 'Details';
    this.draft = track ? {...track} : {id: '', name: '', records: {}};
  }

  async picture(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.busy = true;
    try {
      this.draft.image = await carImage(file);
    } catch (error) {
      this.logger.error('Loading track image', error);
      this.toast.showLongCenter('Could not load image');
    } finally {
      this.busy = false;
    }
  }

  async save() {
    this.busy = true;
    try {
      if (await this.tracks.save({...this.draft, length: this.draft.length ?? undefined})) {
        this.draft = undefined;
      }
    } finally {
      this.busy = false;
    }
  }

  confirm(track: Track, remove: boolean) {
    this.alert.show({
      header: remove ? 'Delete' : 'Clear records', message: track.name,
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: async () => {
        if (remove) {
          if (await this.tracks.remove(track.id)) {
            this.draft = undefined;
          }
        } else {
          this.tracks.clear(track.id);
        }
      }}]
    });
  }
}
