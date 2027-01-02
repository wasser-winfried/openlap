import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';

import { PopoverController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';

import { Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

import { AppSettings, defaultPresets, defaultTuning, Driver, Options, Tuning, TuningSettings, Vehicle } from '../app-settings';
import { AppService, AssignmentPickerService, ControlUnitService, GarageService, I18nAlertService, I18nToastService, LoggingService } from '../services';

import { TuningMenu } from './tuning.menu';
import { carImage } from './car-image';
import { fromCU, sendControllerTuning, toCU } from './controller-tuning';

@Component({
    selector: 'vehicle-tuning',
    templateUrl: 'tuning.component.html',
    standalone: false
})
export class TuningComponent implements OnChanges {

  @Input() saved: TuningSettings;
  @Input() vehicle: Vehicle;
  @Output() tuningChange = new EventEmitter<Omit<TuningSettings, 'profiles'>>();
  @Output() profileSave = new EventEmitter<{code: string, values: Tuning}>();

  connected: Observable<boolean>;

  drivers: Observable<Driver[]>;

  options: Observable<Options>;

  orientation: Observable<string>;

  models: (Tuning & {id: number})[] = [];
  images: string[] = [];
  presets: TuningSettings['presets'] = [];
  preset = '';
  controller = 0;

  locked = false;

  type: keyof Tuning = 'speed';
  defaults: Tuning;

  readonly placeholder = 'Driver {{number}}';

  readonly fromCU = fromCU;
  readonly toCU = toCU;
  readonly presetLabel = ({name, speed, brake}: TuningSettings['presets'][number]) =>
    `${name} · ${this.translate.instant('Speed')} ${speed}/15 · ${this.translate.instant('Brake')} ${brake}/15`;

  constructor(private logger: LoggingService, private cu: ControlUnitService, private popover: PopoverController,
    private alert: I18nAlertService, private toast: I18nToastService, app: AppService, settings: AppSettings,
    private translate: TranslateService, public garage: GarageService, private picker: AssignmentPickerService
  ) {
    this.connected = cu.pipe(
      switchMap(cu => cu ? cu.getState() : of('disconnected')),
      map(state => state == 'connected')
    );
    this.drivers = settings.getDrivers();
    this.options = settings.getOptions();
    this.orientation = app.orientation;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!changes['saved']) {
      return;
    }
    const saved = this.saved;
    this.defaults = defaultTuning(saved);
    this.images = saved.images ?? [];
    this.presets = saved.presets ?? defaultPresets(key => this.translate.instant(key));
    this.models = Array.from({length: 6}, (_, id) => {
      const values = saved.controllers[id];
      return {id, speed: values?.speed ?? null, brake: values?.brake ?? null,
        fuel: id < 4 ? values?.fuel ?? null : null};
    });
  }

  private save() {
    const controllers = this.models.map(({speed, brake, fuel}) => ({speed, brake, fuel}));
    this.tuningChange.emit({controllers, images: this.images, presets: this.presets, defaults: {...this.defaults}});
  }

  reset(id: number) {
    Object.assign(this.models[id], this.defaults, {fuel: id < 4 ? this.defaults.fuel : null});
    this.save();
  }

  clearDefault() {
    this.defaults[this.type] = null;
    this.save();
  }

  configured(values: Tuning) {
    return values.speed != null || values.brake != null || values.fuel != null;
  }

  async saveProfile() {
    const code = await this.picker.pick('car', this.vehicle?.code);
    if (code) {
      const {speed, brake, fuel} = this.models[this.controller];
      const previous = this.saved.profiles.find(p => p.code == code);
      const defaults = previous ? undefined : this.defaults;
      const values = {
        speed: speed ?? defaults?.speed ?? null,
        brake: brake ?? defaults?.brake ?? null,
        fuel: (this.controller < 4 ? fuel : previous?.values.fuel) ?? defaults?.fuel ?? null
      };
      this.profileSave.emit({code, values});
    }
  }

  loadProfile() {
    const {values} = this.vehicle;
    Object.assign(this.models[this.controller], values, {fuel: this.controller < 4 ? values.fuel : null});
    this.save();
  }

  async upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    input.value = '';
    const id = this.controller;
    try {
      this.setImage(await carImage(file), id);
    } catch (error) {
      this.logger.error('Loading car image', error);
      this.toast.showLongCenter('Could not load image');
    }
  }

  setImage(image: string, id = this.controller) {
    this.images = [...this.images];
    this.images[id] = image;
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
    const cu = this.cu.value;
    if (cu) {
      this.models.forEach(model => sendControllerTuning(cu, model.id, model));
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

  update(type: keyof Tuning, event: {detail: {value: unknown}}, id?: number | 'default', cuMode = false) {
    const level = event.detail.value;
    if (typeof level != 'number' || !Number.isInteger(level) || level < (cuMode ? 1 : 0) || level > (cuMode ? 10 : 15)) {
      this.logger.error('Invalid tuning level', level);
      return;
    }
    const value = cuMode ? this.fromCU[type][level] : level;
    if (id == 'default') {
      this.defaults[type] = value;
      this.save();
      return;
    }
    for (let model of (id !== undefined ? [this.models[id]] : this.models)) {
      if (type != 'fuel' || model.id < 4) {
        this.logger.debug('Set', type, 'to', value, 'for', model.id);
        model[type] = value;
      }
    }
    this.save();
  }

}
