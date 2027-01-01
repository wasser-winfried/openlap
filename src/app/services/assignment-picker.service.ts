import { Injectable } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { AppSettings, defaultTuning, Vehicle } from '../app-settings';
import { vehicleCode, vehicleOption } from '../vehicle-codes';
import { pickVehicle } from '../shared/vehicle-picker.component';
import { RaceHistoryService, RaceRecord } from '../rms/race-history.service';
import { I18nAlertService } from './i18n-alert.service';
import { I18nToastService } from './i18n-toast.service';
import { LoggingService } from './logging.service';

interface PickerOptions {
  qualifying?: boolean;
  subHeader?: string;
  exclude?: string[];
  clearable?: boolean;
}

@Injectable({providedIn: 'root'})
export class AssignmentPickerService {
  constructor(private settings: AppSettings, private history: RaceHistoryService,
    private alert: I18nAlertService, private translate: TranslateService, private modal: ModalController,
    private logger: LoggingService, private toast: I18nToastService) {}

  async names(field: 'driver' | 'car', extra: string[] = [], history?: RaceRecord[]) {
    return (await this.loadChoices(field, extra, history)).names;
  }

  private async loadChoices(field: 'driver' | 'car', extra: string[], history?: RaceRecord[]) {
    const [race, qualifying, championships, records] = await Promise.all([
      firstValueFrom(this.settings.getRaceSettings()), firstValueFrom(this.settings.getQualifyingSettings()),
      this.history.championships(), history ?? this.history.list()
    ]);
    const names = new Set<string>();
    const profiles = new Map<string, Vehicle>();
    const add = (name: string) => {
      if (name?.trim()) {
        names.add(name.trim());
      }
    };
    if (field == 'car') {
      const tuning = await firstValueFrom(this.settings.getTuning());
      for (const profile of tuning.profiles) {
        add(profile.code);
        profiles.set(profile.code, profile);
      }
      add(qualifying.sharedCar?.car);
      championships.forEach(c => c.template?.cars.forEach(add));
      championships.forEach(c => c.events.forEach(event => (event.setup || event.initialGrid)?.cars.forEach(add)));
    } else {
      (await this.settings.driverNames()).forEach(add);
      const controllers = await firstValueFrom(this.settings.getDrivers());
      controllers.slice(0, 6).forEach(driver => add(driver.name));
      race.waiting?.forEach(add);
      qualifying.sharedCar?.drivers.forEach(add);
      championships.forEach(c => {
        c.template?.drivers.forEach(add);
        c.template?.options.assignments?.forEach(row => add(row.driver));
        c.template?.options.waiting?.forEach(add);
        c.events.forEach(event => {
          (event.setup || event.initialGrid)?.drivers.forEach(add);
          event.bonuses.forEach(bonus => add(bonus.driver));
        });
      });
    }
    race.assignments?.forEach(row => add(row[field]));
    for (const record of records) {
      if (field == 'car') {
        record.results.forEach(item => add(item.car));
      } else if (record.qualifyingDriver) {
        add(record.qualifyingDriver);
      } else {
        record.results.filter(item => item.id < 6).forEach(item => add(item.driver.name));
      }
    }
    extra.forEach(add);
    if (field == 'driver') {
      const directory = await firstValueFrom(this.settings.getDirectory());
      directory.profiles.forEach(profile => add(profile.name));
      return {profiles, names: [...new Set([...names].filter(name => directory.isSelectable(name)).map(directory.name))]
        .sort((a, b) => a.localeCompare(b))};
    }
    return {profiles, names: [...names].sort((a, b) => a.localeCompare(b))};
  }

  async pick(field: 'driver' | 'car', current = '', extra: string[] = [], options: PickerOptions = {}): Promise<string | undefined> {
    const {names, profiles} = await this.loadChoices(field, [...extra, current]).catch(error => {
      this.logger.error(`Loading ${field} names`, error);
      this.toast.showLongCenter('Could not load history');
      return {names: [...new Set([...extra, current].filter(Boolean))], profiles: new Map<string, Vehicle>()};
    });
    const choices = names.filter(name => !options.exclude?.includes(name));
    if (options.clearable) {
      choices.unshift('');
    }
    while (true) {
      if (choices.length && field == 'car') {
        const {role, data} = await pickVehicle(this.modal, {
          header: 'Car', subHeader: options.subHeader, selected: choices.indexOf(current), allowNew: true,
          choices: choices.map(name => {
            const car = profiles.get(name);
            return {none: !name, label: name ? vehicleOption(car ?? {name, code: name}) : this.translate.instant('None'),
              image: car?.image, removeWhite: car?.removeWhite};
          })
        });
        if (role != 'new') {
          return role == 'confirm' ? choices[data] : undefined;
        }
      } else if (choices.length) {
        const picker = await this.alert.create({
          header: options.qualifying ? 'Qualifying' : 'Driver',
          subHeader: options.subHeader,
          backdropDismiss: !options.qualifying,
          inputs: choices.map(name => ({
            type: 'radio', value: name, checked: name == current,
            label: name || this.translate.instant('None')
          })),
          buttons: [
            ...(options.qualifying ? [] : [{text: 'Cancel', role: 'cancel'}]),
            {text: 'New', role: 'new'},
            {text: 'OK', role: 'confirm', handler: value => value != null}
          ]
        });
        await picker.present();
        const {role, data} = await picker.onWillDismiss<{values: string}>();
        if (role != 'new') {
          return role == 'confirm' ? data.values : undefined;
        }
        await picker.onDidDismiss();
      }
      const name = await this.create(field, names, options, options.qualifying && !choices.length);
      if (name || !choices.length) {
        return name;
      }
    }
  }

  private async create(field: 'driver' | 'car', names: string[], options: PickerOptions, required: boolean) {
    let selected: string;
    const dialog = await this.alert.create({
      header: field == 'car' ? 'New car' : 'New driver', backdropDismiss: !required,
      inputs: [{name: 'name', placeholder: this.translate.instant(field == 'car' ? 'Car name' : 'Driver name')}],
      buttons: [
        ...(required ? [] : [{text: 'Cancel', role: 'cancel'}]),
        {text: 'Save', role: 'save', handler: async (input: {name: string}) => {
          const name = input.name?.trim();
          if (!name) {
            return false;
          }
          if (field == 'driver' && options.exclude?.includes(name)) {
            this.toast.showShortCenter('Name already used');
            return false;
          }
          try {
            if (field == 'driver') {
              const directory = await firstValueFrom(this.settings.getDirectory());
              const profile = directory.find(name);
              if (profile && (profile.archived || profile.name != name)) {
                this.toast.showShortCenter('Name already used');
                return false;
              }
              await this.settings.addDriver(name);
              selected = name;
            } else {
              const tuning = await firstValueFrom(this.settings.getTuning());
              const existing = tuning.profiles.find(p => p.name.toLowerCase() == name.toLowerCase());
              if (existing && options.exclude?.includes(existing.code)) {
                this.toast.showShortCenter('Name already used');
                return false;
              }
              if (existing) {
                selected = existing.code;
              } else {
                const code = vehicleCode({name}, new Set([...names, ...tuning.profiles.map(p => p.code), ...tuning.retiredCodes ?? []]));
                const car = {name, code, values: defaultTuning(tuning)};
                await this.settings.setTuning({...tuning, profiles: [...tuning.profiles, car]});
                selected = code;
              }
            }
            return true;
          } catch (error) {
            this.logger.error(`Saving ${field}`, error);
            this.toast.showLongCenter('Could not save settings');
            return false;
          }
        }}
      ]
    });
    await dialog.present();
    await dialog.onDidDismiss();
    return selected;
  }
}
