import { Component } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import { AppService, I18nAlertService, I18nToastService, LoggingService, Track, TracksService } from '../services';
import { trackPlanner } from '../services/tracks.service';
import { carImage, localProfileImage } from '../tuning/car-image';
import { trackCode, trackCodeLength } from '../track-codes';
import { parseSlotForgePlan, slotForgeFiles, slotForgeUrl } from './slotforge';
import { softyRoyalPlanId, softyRoyalPlanUrl, softyRoyalPreviewUrl } from './softyroyal';

@Component({
  templateUrl: 'tracks.page.html',
  styleUrls: ['../shared/profile-tiles.scss', 'tracks.page.scss'],
  standalone: false
})
export class TracksPage {
  readonly modes = ['overall', 'practice', 'qualifying', 'race'] as const;
  readonly labels = {overall: 'Overall', practice: 'Free Practice', qualifying: 'Qualifying', race: 'Race'};
  draft: Track;
  aliasInput = '';
  planInput = '';
  private previewPlanId: string;
  previewFailed = false;
  readonly codeLength = trackCodeLength;
  readonly planUrl = softyRoyalPlanUrl;
  readonly planPreviewUrl = softyRoyalPreviewUrl;
  readonly slotForgeUrl = slotForgeUrl;
  readonly trackPlanner = trackPlanner;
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
    private logger: LoggingService, private toast: I18nToastService, private app: AppService) {}

  get automaticCode() {
    return this.draft.name?.trim() ? trackCode(this.draft.name, this.usedCodes) : '';
  }

  get codeTaken() {
    return this.usedCodes.has(this.draft.code?.trim().toUpperCase() || this.automaticCode);
  }

  get invalidPlan() {
    return this.draft.planner == 'softyroyal' && !!this.planInput.trim() && !this.planId;
  }

  get planId() {
    return softyRoyalPlanId(this.planInput);
  }

  get plannerUrl() {
    return this.planUrl(this.planId);
  }

  get previewUrl() {
    return this.draft.planner == 'softyroyal' ? this.planPreviewUrl(this.previewPlanId) : undefined;
  }

  updatePreview() {
    this.previewPlanId = this.planId;
    this.previewFailed = false;
  }

  edit(list: Track[], track?: Track) {
    this.usedCodes = new Set(list.filter(t => t.id != track?.id).map(t => t.code));
    this.tab = 'Details';
    this.draft = {...(track ?? {id: '', name: '', records: {}}), planner: trackPlanner(track)};
    this.aliasInput = track?.aliases?.join('\n') ?? '';
    this.planInput = track?.softyRoyalId ?? '';
    this.updatePreview();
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

  async importSlotForge(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) {
      return;
    }
    this.busy = true;
    try {
      const {layout, picture} = slotForgeFiles(files);
      const plan = await layout.text();
      const {title, lengths} = parseSlotForgePlan(plan);
      const image = picture ? await carImage(picture) : this.draft.image;
      if (lengths.length) {
        const length = await this.tracks.chooseSlotForgeLength(lengths);
        if (length == null) {
          return;
        }
        this.draft.length = length;
      } else {
        this.toast.showLongCenter('No closed lap found; track length unchanged');
      }
      this.draft.slotForgePlan = plan;
      this.draft.image = image;
      this.draft.name ||= title;
    } catch (error) {
      this.logger.error('Importing SlotForge track', error);
      this.toast.showLongCenter('Could not import SlotForge track');
    } finally {
      this.busy = false;
    }
  }

  async exportSlotForge() {
    const {slotForgePlan, name} = this.draft;
    this.busy = true;
    try {
      const filename = name.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'track';
      await this.app.exportFile(`${filename}.slotforge.json`, new Blob([slotForgePlan], {type: 'application/json'}));
    } catch (error) {
      this.logger.error('Exporting SlotForge track', error);
      this.toast.showLongCenter('Could not export profiles');
    } finally {
      this.busy = false;
    }
  }

  async save() {
    this.busy = true;
    try {
      const softyRoyalId = this.draft.planner == 'softyroyal' ? this.planId : this.draft.softyRoyalId;
      const url = this.draft.planner == 'softyroyal' && this.planPreviewUrl(softyRoyalId);
      const image = this.draft.image || (url && await localProfileImage(url, this.logger));
      if (await this.tracks.save({...this.draft, aliases: this.aliasInput.split(/\r?\n/), image,
        length: this.draft.length ?? undefined, softyRoyalId})) {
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
