import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { AppSettings, defaultPresets } from '../app-settings';
import { newId } from '../rms/championship';
import { parseSlotForgePlan, slotForgeFiles } from '../rms/slotforge';
import { AppService, I18nToastService, LoggingService, TracksService } from '../services';
import { canonical } from '../shared/canonical';
import { matchTrack } from '../track-codes';
import { carImage, describeProfile, localTrackImages, localVehicleImages } from '../tuning/car-image';
import type { ProfileData, previewProfiles } from './profile-transfer';

@Component({
  templateUrl: 'profile-transfer.page.html',
  standalone: false
})
export class ProfileTransferPage {
  readonly section: 'tracks' | 'vehicles' | 'drivers' | undefined = this.route.snapshot.data['section'];
  readonly backHref = (this.section == 'vehicles' ? '/garage' : this.section && '/' + this.section) || '/settings';
  readonly sections = ([
    {key: 'vehicles', label: 'Garage'}, {key: 'drivers', label: 'Drivers'}, {key: 'tracks', label: 'Tracks'},
    {key: 'tuning', label: 'Tuning'}
  ] as const).filter(section => !this.section || section.key == this.section);
  selected = {vehicles: !this.section || this.section == 'vehicles', drivers: !this.section || this.section == 'drivers',
    tracks: !this.section || this.section == 'tracks', tuning: !this.section};
  entries: {id: string, name: string, code?: string}[] = [];
  allEntries = true;
  entryIds: string[] = [];
  busy = false;
  preview: ReturnType<typeof previewProfiles>;
  private before: ProfileData;

  constructor(private settings: AppSettings, private app: AppService, private translate: TranslateService,
    private toast: I18nToastService, private logger: LoggingService, private tracks: TracksService,
    private route: ActivatedRoute) {}

  get keys() {
    return this.sections.map(s => s.key).filter(key => this.selected[key]);
  }

  get canExport() {
    return !this.busy && this.keys.length > 0 && (!this.section || this.allEntries || this.entryIds.length > 0);
  }

  setEntries(entries: {id: string}[]) {
    this.entryIds = entries.map(entry => entry.id);
  }

  async ionViewWillEnter() {
    if (!this.section) {
      return;
    }
    this.allEntries = true;
    this.entryIds = [];
    this.entries = [];
    this.busy = true;
    try {
      switch (this.section) {
      case 'tracks':
        this.entries = (await firstValueFrom(this.tracks.tracks)).list;
        break;
      case 'vehicles':
        this.entries = (await firstValueFrom(this.settings.getTuning())).profiles
          .map(({name, code, image, removeWhite}) => ({id: code, name, code, image, removeWhite}));
        break;
      case 'drivers':
        this.entries = (await firstValueFrom(this.settings.getDirectory())).profiles;
        break;
      }
    } catch (error) {
      this.logger.error('Loading export options', error);
      await this.toast.showLongCenter('Could not load profiles');
    } finally {
      this.busy = false;
    }
  }

  private async snapshot(): Promise<ProfileData> {
    const [saved, controllers, names, directory, tracks] = await Promise.all([
      firstValueFrom(this.settings.getTuning()), firstValueFrom(this.settings.getDrivers()), this.settings.driverNames(),
      firstValueFrom(this.settings.getDirectory()), firstValueFrom(this.tracks.tracks)
    ]);
    const {profiles, ...tuning} = saved;
    const assigned = controllers.slice(0, 6).map(d => d.name?.trim()).filter(Boolean);
    return {
      vehicles: profiles,
      tracks: tracks.list,
      drivers: {controllers, names: [...new Set([...names, ...assigned])], profiles: directory.profiles},
      tuning: {...tuning, images: Array.from(tuning.images || [], image => image || ''),
        presets: tuning.presets ?? defaultPresets(key => this.translate.instant(key))}
    };
  }

  async exportProfiles(format: 'json' | 'csv' = 'json') {
    this.busy = true;
    try {
      const {profileFile, selectProfiles} = await import('./profile-transfer');
      const data = await this.snapshot();
      const selection = this.section && !this.allEntries ? selectProfiles(data, this.section, this.entryIds) : undefined;
      const selected = selection?.data ?? Object.fromEntries(this.keys.map(key => [key, data[key]]));
      const date = new Date().toISOString().replace(/[:.]/g, '-');
      const file = format == 'csv' ? (await import('./profile-csv')).profileCsv(selected) : profileFile(selected);
      const name = this.section == 'vehicles' ? 'garage' : this.section || 'profiles';
      const entry = selection?.entry;
      const entryName = entry && [entry.code, entry.name].filter(Boolean).join('-')
        .replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60);
      await this.app.exportFile(`${entryName ? `${name}-${entryName}` : name}-${date}.openlap.${format}`, file);
    } catch (error) {
      this.logger.error('Exporting profiles', error);
      await this.toast.showLongCenter('Could not export profiles');
    } finally {
      this.busy = false;
    }
  }

  async readFile(input: HTMLInputElement, slotForge = false) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) {
      return;
    }
    this.busy = true;
    try {
      const {previewProfiles, profileFile} = await import('./profile-transfer');
      this.before = await this.snapshot();
      const {layout: file, picture} = slotForge ? slotForgeFiles(files) : {layout: files[0], picture: undefined};
      let text = await file.text();
      if (slotForge) {
        const {title, lengths} = parseSlotForgePlan(text);
        const local = matchTrack(this.before.tracks, {name: title});
        const image = picture ? await carImage(picture) : local?.image;
        let length = local?.length;
        if (lengths.length) {
          length = await this.tracks.chooseSlotForgeLength(lengths);
          if (length == null) {
            this.cancel();
            return;
          }
        } else {
          this.toast.showLongCenter('No closed lap found; track length unchanged');
        }
        text = await profileFile({tracks: [{...local, id: local?.id ?? newId(), name: local?.name ?? title, length, image,
          slotForgePlan: text, planner: 'slotforge', records: local?.records ?? {}}]}).text();
      }
      this.preview = previewProfiles(text, this.before, this.keys, !slotForge && /\.csv$/i.test(file.name));
    } catch (error) {
      this.cancel();
      this.logger.error('Reading profile file', error);
      await this.toast.showLongCenter('Invalid file or no selected data');
    } finally {
      this.busy = false;
    }
  }

  get canImport() {
    if (!this.preview || this.busy) {
      return false;
    }
    const {conflicts, additions, lookup} = this.preview;
    return !lookup.loading && conflicts.every(c => c.choice) &&
      (additions.length > 0 || conflicts.some(c => c.choice == 'file') || lookup.chosen.length > 0);
  }

  readonly describe = describeProfile;

  localImage(value: unknown) {
    const image = value && typeof value == 'object' && 'image' in value ? value.image : value;
    return typeof image == 'string' && /^data:image\/(jpeg|png);/.test(image) ? image : undefined;
  }

  cancel() {
    this.preview = null;
    this.before = null;
  }

  async importProfiles() {
    if (!this.canImport) {
      return;
    }
    this.busy = true;
    try {
      if (canonical(await this.snapshot()) != canonical(this.before)) {
        throw new Error('Profiles changed during preview');
      }
      const {drivers, vehicles: incomingVehicles, tuning, tracks: incomingTracks} = this.preview.commit();
      const [vehicles, tracks] = await Promise.all([
        localVehicleImages(incomingVehicles, this.before.vehicles, this.logger),
        localTrackImages(incomingTracks, this.before.tracks, this.logger)
      ]);
      if (canonical(await this.snapshot()) != canonical(this.before)) {
        throw new Error('Profiles changed during image download');
      }
      const currentTracks = await firstValueFrom(this.tracks.tracks);
      const driversChanged = canonical(drivers) != canonical(this.before.drivers);
      const tuningChanged = canonical(tuning) != canonical(this.before.tuning);
      const vehiclesChanged = canonical(vehicles) != canonical(this.before.vehicles);
      const current = await firstValueFrom(this.settings.getTuning());
      await this.settings.importProfiles({
        ...(canonical(tracks) != canonical(this.before.tracks) ? {tracks: {...currentTracks, list: tracks}} : {}),
        ...(driversChanged ? {drivers: drivers.controllers, driverNames: drivers.names, driverProfiles: drivers.profiles} : {}),
        ...(vehiclesChanged || tuningChanged ? {tuning: {...(tuningChanged ? tuning : current), profiles: vehicles}} : {})
      });
      this.cancel();
      await this.toast.showShortCenter('Saved');
    } catch (error) {
      this.cancel();
      this.logger.error('Importing profiles', error);
      await this.toast.showLongCenter('Could not save settings');
    } finally {
      this.busy = false;
    }
  }
}
