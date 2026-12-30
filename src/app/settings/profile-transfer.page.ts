import { Component } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { AppSettings, defaultPresets } from '../app-settings';
import { AppService, I18nToastService, LoggingService } from '../services';
import { canonical } from '../shared/canonical';
import type { ProfileData, previewProfiles } from './profile-transfer';

@Component({
  templateUrl: 'profile-transfer.page.html',
  standalone: false
})
export class ProfileTransferPage {
  readonly sections = [
    {key: 'vehicles', label: 'Garage'}, {key: 'drivers', label: 'Drivers'}, {key: 'tuning', label: 'Tuning'}
  ] as const;
  selected = {vehicles: true, drivers: true, tuning: true};
  busy = false;
  preview: ReturnType<typeof previewProfiles>;
  private before: ProfileData;

  constructor(private settings: AppSettings, private app: AppService, private translate: TranslateService,
    private toast: I18nToastService, private logger: LoggingService) {}

  get keys() {
    return this.sections.map(s => s.key).filter(key => this.selected[key]);
  }

  private async snapshot(): Promise<ProfileData> {
    const [saved, controllers, names, directory] = await Promise.all([
      firstValueFrom(this.settings.getTuning()), firstValueFrom(this.settings.getDrivers()), this.settings.driverNames(),
      firstValueFrom(this.settings.getDirectory())
    ]);
    const {profiles, ...tuning} = saved;
    const assigned = controllers.slice(0, 6).map(d => d.name?.trim()).filter(Boolean);
    return {
      vehicles: profiles,
      drivers: {controllers, names: [...new Set([...names, ...assigned])], profiles: directory.profiles},
      tuning: {...tuning, images: Array.from(tuning.images || [], image => image || ''),
        presets: tuning.presets ?? defaultPresets(key => this.translate.instant(key))}
    };
  }

  async exportProfiles() {
    this.busy = true;
    try {
      const {profileFile} = await import('./profile-transfer');
      const data = await this.snapshot();
      const selected = Object.fromEntries(this.keys.map(key => [key, data[key]]));
      const date = new Date().toISOString().replace(/[:.]/g, '-');
      await this.app.exportFile(`profiles-${date}.openlap.json`, profileFile(selected));
    } catch (error) {
      this.logger.error('Exporting profiles', error);
      await this.toast.showLongCenter('Could not export profiles');
    } finally {
      this.busy = false;
    }
  }

  async readFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.busy = true;
    try {
      const {previewProfiles} = await import('./profile-transfer');
      this.before = await this.snapshot();
      this.preview = previewProfiles(await file.text(), this.before, this.keys);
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
    const {conflicts, additions} = this.preview;
    return conflicts.every(c => c.choice) && (additions.length > 0 || conflicts.some(c => c.choice == 'file'));
  }

  describe(value: unknown) {
    return JSON.stringify(value, (_, v) => typeof v == 'string' && v.startsWith('data:image/') ? 'JPEG' : v);
  }

  localImage(value: unknown) {
    const image = value && typeof value == 'object' && 'image' in value ? value.image : value;
    return typeof image == 'string' && image.startsWith('data:image/jpeg;') ? image : undefined;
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
      const {drivers, vehicles, tuning} = this.preview.commit();
      const driversChanged = canonical(drivers) != canonical(this.before.drivers);
      const tuningChanged = canonical(tuning) != canonical(this.before.tuning);
      const vehiclesChanged = canonical(vehicles) != canonical(this.before.vehicles);
      const current = await firstValueFrom(this.settings.getTuning());
      await this.settings.importProfiles({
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
