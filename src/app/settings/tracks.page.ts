import { Component } from '@angular/core';

import { I18nAlertService, Track, TracksService } from '../services';

@Component({
  templateUrl: 'tracks.page.html',
  standalone: false
})
export class TracksPage {
  readonly modes = ['overall', 'practice', 'qualifying', 'race'] as const;
  readonly labels = {overall: 'Overall', practice: 'Free Practice', qualifying: 'Qualifying', race: 'Race'};

  constructor(public tracks: TracksService, private alert: I18nAlertService) {}

  edit(list: Track[], track?: Track) {
    this.alert.show({
      header: track ? 'Rename' : 'New track',
      inputs: [{name: 'name', value: track?.name}],
      buttons: [{text: 'Cancel', role: 'cancel'}, {
        text: 'Save', handler: ({name}: {name: string}) => {
          name = name?.trim();
          if (!name || list.some(t => t.id != track?.id && t.name.toLowerCase() == name.toLowerCase())) {
            return false;
          }
          this.tracks.save(name, track);
          return true;
        }
      }]
    });
  }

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
