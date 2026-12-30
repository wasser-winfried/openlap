import { Component } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import { I18nAlertService, Track, TracksService } from '../services';

@Component({
  templateUrl: 'tracks.page.html',
  standalone: false
})
export class TracksPage {
  readonly modes = ['overall', 'practice', 'qualifying', 'race'] as const;
  readonly labels = {overall: 'Overall', practice: 'Free Practice', qualifying: 'Qualifying', race: 'Race'};
  readonly current = this.tracks.current.pipe(map(track => track && ({
    track, rows: this.modes.map(mode => ({mode: this.translate.instant(this.labels[mode]), ...track.records[mode]}))
  })));

  constructor(public tracks: TracksService, private alert: I18nAlertService, private translate: TranslateService) {}

  confirm(track: Track, remove: boolean) {
    this.alert.show({
      header: remove ? 'Delete' : 'Clear records', message: track.name,
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: () => {
        if (remove) {
          this.tracks.remove(track.id);
        } else {
          this.tracks.clear(track.id);
        }
      }}]
    });
  }
}
