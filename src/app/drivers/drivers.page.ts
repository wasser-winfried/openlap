import { Component, OnDestroy } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { firstValueFrom, Observable } from 'rxjs';

import { TranslateService } from '@ngx-translate/core';

import { AppSettings, Driver } from '../app-settings';
import { AppService, AssignmentPickerService, ControlUnitService, I18nAlertService, I18nToastService, LoggingService, SpeechService } from '../services';
import { driverCode, DriverDirectory, DriverProfile, withDriverCodes } from '../driver-directory';
import { Championship, newId } from '../rms/championship';
import { RaceHistoryService, RaceRecord } from '../rms/race-history.service';
import { DriverProfilesComponent } from '../rms/driver-profiles.component';
import { driverRaceStatistics } from './driver-race-statistics';

import { ColorComponent } from './color.component';

import { ControlUnitButton } from '../carrera';

@Component({
    templateUrl: 'drivers.page.html',
    styleUrls: ['../shared/profile-tiles.scss', 'drivers.page.scss'],
    standalone: false
})
export class DriversPage implements OnDestroy {

  drivers: Driver[];
  tab = 'details';
  profiles: DriverProfile[] = [];
  stats: ReturnType<typeof driverRaceStatistics>;
  filteredStats: ReturnType<typeof driverRaceStatistics>;
  championships: Championship[] = [];
  championshipId = '';
  selectedName: string;
  allDrivers = false;
  comparison: ReturnType<typeof this.stats.get>[];
  readonly expanded = new WeakSet<object>();
  editing = false;
  draft: DriverProfile;
  runs: RaceRecord[] = [];
  readonly trackName = (run: RaceRecord) => run.track?.name;
  readonly seriesName = (run: RaceRecord) => run.event?.championship;
  readonly eventName = (run: RaceRecord) => run.event?.name;
  readonly modeName = (run: RaceRecord) => this.translate.instant(
    run.options.mode == 'race' ? 'Race' : run.options.mode == 'qualifying' ? 'Qualifying' : 'Free Practice');
  busy = true;
  private records: RaceRecord[];
  private directory: DriverDirectory;

  private loaded = false;

  orientation: Observable<string>;

  readonly placeholder = 'Driver {{number}}';

  constructor(
    app: AppService,
    private cu: ControlUnitService, 
    private logger: LoggingService,
    private settings: AppSettings,
    private history: RaceHistoryService,
    private alert: I18nAlertService,
    private toast: I18nToastService,
    private picker: AssignmentPickerService,
    private mc: ModalController,
    private speech: SpeechService,
    private translate: TranslateService) 
  {
    this.orientation = app.orientation;
  }

  async ionViewWillEnter() {
    this.busy = true;
    try {
      const [drivers, directory, records, championships] = await Promise.all([
        firstValueFrom(this.settings.getDrivers()), firstValueFrom(this.settings.getDirectory()), this.history.list(),
        this.history.championships()
      ]);
      const names = await this.picker.names('driver', [], records);
      const profiles = [...directory.profiles];
      for (const name of names) {
        if (!directory.find(name)) {
          const controller = drivers.slice(0, 6).find(d => d.name?.trim() == name);
          profiles.push({id: newId(), name, aliases: [], code: controller?.code, color: controller?.color});
        }
      }
      if (profiles.length != directory.profiles.length) {
        await this.settings.saveProfiles(profiles);
      }
      this.records = records;
      this.championships = championships;
      this.drivers = drivers.map((d, i) => i < 6 ? {...d, name: directory.name(d.name)} : d);
      this.refresh(new DriverDirectory(withDriverCodes(profiles), directory.deleted));
      this.select(this.profiles[0]?.id);
      this.allDrivers = true;
      this.loaded = true;
    } catch (error) {
      this.logger.error('Error getting drivers', error);
      this.toast.showLongCenter('Could not load history');
    } finally {
      this.busy = false;
    }
  }

  private refresh(directory: DriverDirectory) {
    this.directory = directory;
    this.profiles = [...directory.profiles].sort((a, b) =>
      Number(!!a.archived) - Number(!!b.archived) || a.name.localeCompare(b.name));
    this.stats = this.statisticsFor('');
    this.filterStatistics(this.championshipId);
  }

  private statisticsFor(id: string) {
    return driverRaceStatistics(this.records.map(this.directory.record),
      this.championships.map(c => this.directory.championship(c)), id);
  }

  filterStatistics(id: string) {
    this.championshipId = id;
    this.filteredStats = id ? this.statisticsFor(id) : this.stats;
    this.comparison = [...this.filteredStats.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  showStatistics(name: string) {
    const profile = this.directory.find(name);
    if (profile) {
      this.select(profile.id);
    } else {
      this.allDrivers = false;
      this.selectedName = name;
    }
  }

  edit(id?: string) {
    this.select(id);
    this.editing = true;
  }

  cancelEdit() {
    this.tab = 'details';
    this.select(this.draft.id || this.profiles[0]?.id);
    this.editing = false;
  }

  select(id?: string) {
    this.allDrivers = false;
    const profile = this.profiles.find(p => p.id == id);
    this.selectedName = profile?.name;
    this.draft = profile ? {...profile} : {id: '', name: '', aliases: []};
    this.runs = profile ? this.records.filter(record => record.qualifyingDriver
      ? this.directory.find(record.qualifyingDriver)?.id == id
      : record.results.some(item => item.id < 6 && this.directory.find(item.driver.name, item.driver.profileId)?.id == id)) : [];
  }

  async save() {
    const name = this.draft.name?.trim();
    const existing = this.directory.find(name);
    if (!name || (existing && existing.id != this.draft.id)) {
      this.toast.showShortCenter('Name already used');
      return;
    }
    const previous = this.profiles.find(p => p.id == this.draft.id);
    const aliases = new Set(this.draft.aliases);
    if (previous) {
      aliases.add(previous.name);
    }
    aliases.delete(name);
    const others = this.profiles.filter(p => p != previous);
    const profile = {...this.draft, name, id: previous?.id || newId(), aliases: [...aliases],
      code: this.draft.code?.trim().toUpperCase().slice(0, 3) ||
        driverCode(name, new Set(others.map(p => p.code?.trim().toUpperCase())))};
    const profiles = [...others, profile];
    const drivers = this.drivers.map((driver, i) => {
      if (i >= 6 || !previous || this.directory.find(driver.name) != previous) {
        return driver;
      }
      return {...driver, name, code: profile.code,
        color: previous.color != profile.color && profile.color ? profile.color : driver.color};
    });
    this.busy = true;
    try {
      await this.settings.saveProfiles(profiles, drivers);
      this.drivers = drivers;
      this.refresh(new DriverDirectory(profiles, this.directory.deleted));
      this.select(profile.id);
      this.editing = false;
      this.toast.showShortCenter('Saved');
    } catch (error) {
      this.logger.error('Saving driver profile', error);
      this.toast.showLongCenter('Could not save settings');
    } finally {
      this.busy = false;
    }
  }

  confirmDelete() {
    const profile = this.profiles.find(p => p.id == this.draft.id);
    this.alert.show({
      header: 'Delete driver', subHeader: profile.name,
      message: 'Saved races and championship results will be kept.',
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'Delete', role: 'destructive', handler: () => this.deleteProfile(profile)}]
    });
  }

  private async deleteProfile(profile: DriverProfile) {
    const profiles = this.profiles.filter(p => p.id != profile.id);
    const {id, name, aliases} = profile;
    const deleted = [...this.directory.deleted.filter(identity => identity.id != id), {id, name, aliases}];
    const drivers = this.drivers.map((driver, i) => i < 6 && this.directory.find(driver.name)?.id == id ?
      {...driver, name: undefined, code: undefined} : driver);
    this.busy = true;
    try {
      await this.settings.saveProfiles(profiles, drivers, deleted);
      this.drivers = drivers;
      this.refresh(new DriverDirectory(profiles, deleted));
      this.editing = false;
      this.select(this.profiles[0]?.id);
    } catch (error) {
      this.logger.error('Deleting driver profile', error);
      await this.toast.showLongCenter('Could not save settings');
    } finally {
      this.busy = false;
    }
  }

  async compare() {
    const modal = await this.mc.create({
      component: DriverProfilesComponent,
      componentProps: {records: this.records.map(this.directory.record), selected: this.draft.name}
    });
    await modal.present();
  }

  ngOnDestroy() {
    if (!this.loaded || !this.drivers) {
      return;
    }
    this.settings.setDrivers(this.drivers).catch(error => {
      this.logger.error('Error setting drivers', error);
    });
  }

  getCode(name: string, id: number) {
    return name?.trim() ? driverCode(name, new Set(this.drivers.filter((_, index) => index != id)
      .map(driver => driver.code?.trim().toUpperCase()))) : undefined;
  }

  async chooseDriver(id: number) {
    const driver = this.drivers[id];
    const name = await this.picker.pick('driver', driver.name, this.drivers.slice(0, 6).map(d => d.name),
      {clearable: true, subHeader: '#' + (id + 1)});
    if (name != null && name != driver.name) {
      this.refresh(await firstValueFrom(this.settings.getDirectory()));
      const profile = this.directory.find(name);
      driver.name = name;
      driver.code = profile?.code || this.getCode(name, id);
      driver.color = profile?.color || driver.color;
    }
  }

  reorderItems(event: any) {
    // TODO: optionally stick color to controller ID
    let element = this.drivers[event.detail.from];
    this.drivers.splice(event.detail.from, 1);
    this.drivers.splice(event.detail.to, 0, element);
    event.detail.complete();
  }

  chooseColor(id?: number) {
    const driver = id == null ? this.draft : this.drivers[id];
    return this.mc.create({
      component: ColorComponent, 
      componentProps: {id, driver}
    }).then(modal => {
      modal.onDidDismiss().then(detail => {
        if (detail.data) {
          driver.color = detail.data;
        }
      });
      modal.present();
    });
  }

  speak(id: number) {
    this.getDriverName(id).then(name => {
      this.speech.speak(name);
    })
  }

  pressCodeButton() {
    this.cu.value?.trigger(ControlUnitButton.CODE);
  }

  onChangeName(event) {
    event?.target?.getInputElement().then(e => e.blur());
  }

  private getDriverName(id) {
    if (this.drivers[id] && this.drivers[id].name) {
      return Promise.resolve(this.drivers[id].name);
    } else {
      return firstValueFrom(this.translate.get(this.placeholder, {number: id + 1}));
    }
  }
}
