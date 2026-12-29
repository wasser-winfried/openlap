import { Component, OnInit } from '@angular/core';

import { PopoverController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';

import { Observable, firstValueFrom, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

import { AppSettings, Driver, Options, Tuning, TuningSettings } from '../app-settings';
import { AppService, ControlUnitService, I18nAlertService, I18nToastService, LoggingService } from '../services';

import { TuningMenu } from './tuning.menu';

@Component({
    templateUrl: 'tuning.page.html',
    standalone: false
})
export class TuningPage implements OnInit {

  connected: Observable<boolean>;

  drivers: Observable<Driver[]>;

  options: Observable<Options>;

  orientation: Observable<string>;

  models: (Tuning & {id: number})[] = [];
  profiles: TuningSettings['profiles'] = [];
  images: string[] = [];
  presets: TuningSettings['presets'] = [];
  preset = '';
  controller = 0;
  profile = '';
  private pending = Promise.resolve();

  locked = false;

  type = 'speed';

  readonly placeholder = 'Driver {{number}}';

  readonly fromCU = {
    'speed': [0, 1, 2, 3, 5, 6, 7, 9, 11, 13, 15],
    'brake': [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    'fuel':  [0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  };

  readonly toCU = {
    'speed': [1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10],
    'brake': [1, 1, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    'fuel':  [1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10]
  }

  constructor(private logger: LoggingService, private cu: ControlUnitService, private popover: PopoverController,
    private alert: I18nAlertService, private toast: I18nToastService, app: AppService, private settings: AppSettings,
    private translate: TranslateService
  ) {
    this.connected = cu.pipe(
      switchMap(cu => cu ? cu.getState() : of('disconnected')),
      map(state => state == 'connected')
    );
    this.drivers = settings.getDrivers();
    this.options = settings.getOptions();
    this.orientation = app.orientation;
  }

  async ngOnInit() {
    const saved = await firstValueFrom(this.settings.getTuning());
    this.profiles = saved.profiles;
    this.images = saved.images ?? [];
    this.presets = saved.presets ?? [
      {name: this.translate.instant('Beginner'), speed: 6, brake: 15},
      {name: this.translate.instant('Intermediate'), speed: 11, brake: 11},
      {name: this.translate.instant('Expert'), speed: 15, brake: 8}
    ];
    this.models = Array.from({length: 6}, (_, id) => {
      const values = saved.controllers[id];
      return {id, speed: values?.speed ?? null, brake: values?.brake ?? null,
        fuel: id < 4 ? values?.fuel ?? null : null};
    });
  }

  private save() {
    const controllers = this.models.map(({speed, brake, fuel}) => ({speed, brake, fuel}));
    const {profiles, images, presets} = this;
    this.pending = this.pending.then(() => this.settings.setTuning({controllers, profiles, images, presets})).catch(error => {
      this.logger.error('Saving tuning', error);
      this.toast.showLongCenter('Could not save settings');
    });
  }

  configured(values: Tuning) {
    return values.speed != null || values.brake != null || values.fuel != null;
  }

  saveProfile() {
    this.alert.show({
      header: 'Car name',
      inputs: [{name: 'name', value: this.profile}],
      buttons: [{text: 'Cancel', role: 'cancel'}, {
        text: 'Save',
        handler: ({name}: {name: string}) => {
          name = name?.trim();
          if (!name) {
            return false;
          }
          const {speed, brake, fuel} = this.models[this.controller];
          const previous = this.profiles.find(p => p.name == name);
          const values = {speed, brake, fuel: this.controller < 4 ? fuel : previous?.values.fuel ?? null};
          this.profiles = [...this.profiles.filter(p => p.name != name), {name, values, image: previous?.image}];
          this.profile = name;
          this.save();
          return true;
        }
      }]
    });
  }

  loadProfile() {
    const {values} = this.profiles.find(p => p.name == this.profile);
    Object.assign(this.models[this.controller], values, {fuel: this.controller < 4 ? values.fuel : null});
    this.save();
  }

  deleteProfile() {
    this.alert.show({
      header: 'Delete', message: this.profile,
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: () => {
        this.profiles = this.profiles.filter(p => p.name != this.profile);
        this.profile = '';
        this.save();
      }}]
    });
  }

  get profileImage() {
    return this.profiles.find(p => p.name == this.profile)?.image;
  }

  async upload(input: HTMLInputElement, profile?: string) {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    input.value = '';
    const id = this.controller;
    const url = URL.createObjectURL(file);
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        throw new Error('Expected a JPEG, PNG or WebP image up to 10 MB');
      }
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 320 / image.width, 200 / image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      this.setImage(canvas.toDataURL('image/jpeg', 0.85), profile, id);
    } catch (error) {
      this.logger.error('Loading car image', error);
      this.toast.showLongCenter('Could not load image');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  setImage(image: string, profile?: string, id = this.controller) {
    if (profile) {
      this.profiles = this.profiles.map(p => p.name == profile ? {...p, image} : p);
    } else {
      this.images = [...this.images];
      this.images[id] = image;
    }
    this.save();
  }

  loadPreset() {
    const {speed, brake} = this.presets.find(p => p.name == this.preset);
    for (const model of this.locked ? this.models : [this.models[this.controller]]) {
      Object.assign(model, {speed, brake});
    }
    this.save();
  }

  savePreset() {
    const {speed, brake} = this.models[this.controller];
    this.alert.show({
      header: 'Difficulty preset',
      inputs: [{name: 'name', value: this.preset}],
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'Save', handler: ({name}: {name: string}) => {
        name = name?.trim();
        if (!name) {
          return false;
        }
        this.presets = [...this.presets.filter(p => p.name != name), {name, speed, brake}];
        this.preset = name;
        this.save();
        return true;
      }}]
    });
  }

  deletePreset() {
    this.alert.show({
      header: 'Delete', message: this.preset,
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: () => {
        this.presets = this.presets.filter(p => p.name != this.preset);
        this.preset = '';
        this.save();
      }}]
    });
  }

  applyAll() {
    for (let model of this.models) {
      if (model.speed !== null) {
        this.cu.value?.setSpeed(model.id, model.speed);
      }
      if (model.brake !== null) {
        this.cu.value?.setBrake(model.id, model.brake);
      }
      if (model.fuel !== null && model.id < 4) {
        this.cu.value?.setFuel(model.id, model.fuel);
      }
    }
  }

  showMenu(event) {
    return this.popover.create({
      component: TuningMenu, 
      event: event
    }).then(menu => {
      menu.present();
    });
  }

  update(type: keyof Tuning, event: {detail: {value: unknown}}, id?: number, cuMode = false) {
    const level = event.detail.value;
    if (typeof level != 'number' || !Number.isInteger(level) || level < (cuMode ? 1 : 0) || level > (cuMode ? 10 : 15)) {
      this.logger.error('Invalid tuning level', level);
      return;
    }
    const value = cuMode ? this.fromCU[type][level] : level;
    for (let model of (id !== undefined ? [this.models[id]] : this.models)) {
      if (type != 'fuel' || model.id < 4) {
        this.logger.debug('Set', type, 'to', value, 'for', model.id);
        model[type] = value;
      }
    }
    this.save();
  }

}
