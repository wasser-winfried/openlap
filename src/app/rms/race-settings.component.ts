import { AfterViewInit, Component, Input, OnInit, ViewChild } from '@angular/core';

import { AbstractControl, AbstractControlOptions, FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';

import { IonInput, IonToggle, ModalController } from '@ionic/angular';

import { firstValueFrom } from 'rxjs';
import { AppSettings, RaceAssignment, RaceOptions } from '../app-settings';
import { AssignmentPickerService, ControlUnitService, GarageService, I18nToastService, LoggingService, TracksService } from '../services';
import { assignedCarTuning, sendControllerTuning } from '../tuning/controller-tuning';
import { EventSetup, eventStartOrder, RaceTemplate } from './championship';
import { RaceHistoryService, RaceRecord } from './race-history.service';
import { nextQualifyingLineup } from './rotation';

function formatTime(milliseconds: number) {
  const h = Math.floor(milliseconds / 3600000);
  const m = Math.floor(milliseconds / 60000 % 60);
  const s = ("" + h).padStart(1, '0') + ':' + ("" + m).padStart(2, '0');
  return s;
}

function parseTime(s: string) {
  const [h, m] = s.split(':');
  const time = (parseInt(h) * 3600 + parseInt(m) * 60) * 1000;
  return time;
}

function timeRequired(control: AbstractControl): {[key: string]: any} {
  if (!control.value || !parseTime(control.value)) {
    return {'required': true};
  } else {
    return null;
  }
}

function lapsOrTimeRequired(group: FormGroup): {[key: string]: any} {
  const laps = parseInt(group.get('laps').value);
  if (laps && laps > 0) {
    return null;
  }
  if (!timeRequired(group.get('time'))) {
    return null;
  }
  return {'required': true};
}

function qualifyingLimitRequired(group: AbstractControl) {
  const timed = group.get('limit').value == 'time';
  const value = group.get(timed ? 'seconds' : 'laps').value;
  return value > 0 && Number.isSafeInteger(value) && (!timed || Number.isSafeInteger(value * 1000)) ?
    null : {required: true};
}

function createQualifyingForm(fb: FormBuilder, params: RaceSettingsComponent, event = false, lineup: string[] = [],
    previous?: RaceOptions) {
  const sharedCar = previous?.sharedCar ?? params.sharedCar;
  return fb.group({
    shared: event || !!sharedCar,
    controller: sharedCar?.controller ?? 0,
    car: sharedCar?.car || '',
    lineup: fb.control(event ? lineup : sharedCar?.drivers ?? []),
    limit: previous?.laps && !previous.time ? 'laps' : 'time',
    laps: fb.control(event ? previous?.laps || 10 : 0),
    seconds: fb.control(previous?.time ? previous.time / 1000 : 120),
    time: new FormControl(formatTime(params['time'] || 300000), timeRequired),
    pause: new FormControl({
      value: previous?.pause ?? params.pause ?? false,
      disabled: !event && !params.time
    }),
    stopfin: new FormControl(params['stopfin'] || false),
    drivers: new FormControl(params['drivers'] || ''),
    auto: new FormControl(params['auto'] || false),
    pace: new FormControl(params['pace'] || false)
  }, {validators: event ? qualifyingLimitRequired : undefined});
}

function createRaceForm(fb: FormBuilder, params: RaceSettingsComponent) {
  return fb.group({
    driverPool: fb.control(params.template?.drivers || []),
    carPool: fb.control(params.template?.cars || []),
    fuel: params.template?.fuel || '',
    useAssignments: params.fixed || !!params.assignments?.length,
    rotation: params.rotation || '',
    waiting: fb.control(params.waiting || []),
    assignments: fb.array(Array.from({length: 6}, (_, i) => fb.group({
      driver: params.assignments?.[i]?.driver || '',
      car: params.assignments?.[i]?.car || ''
    }))),
    countIncidents: params.countIncidents,
    penaltySeconds: new FormControl(params.penaltyMs / 1000, [
      Validators.required, Validators.min(0), Validators.pattern(/^\d+(\.\d{1,3})?$/)
    ]),
    laps: new FormControl(params.laps || '0'),
    time: new FormControl(formatTime(params.time || 0)),
    pause: new FormControl({
      value: !!params['pause'],
      disabled: !params['time']
    }),
    slotmode: new FormControl({
      value: !!params['slotmode'],
      disabled: !params['laps']
    }),
    stopfin: new FormControl(params['stopfin'] || false),
    drivers: new FormControl(params['drivers'] || ''),
    auto: new FormControl(params['auto'] || false),
    pace: new FormControl(params['pace'] || false)
  }, {
    validators: lapsOrTimeRequired
  } as AbstractControlOptions);
}

@Component({
    templateUrl: 'race-settings.component.html',
    styleUrls: ['race-settings.component.scss'],
    standalone: false
})
export class RaceSettingsComponent implements AfterViewInit, OnInit {

  @Input() mode: 'practice' | 'qualifying' | 'race';
  @Input() laps: number;
  @Input() time: number;
  @Input() pause: boolean;
  @Input() slotmode: boolean;
  @Input() stopfin: boolean;
  @Input() drivers: number;
  @Input() assignments: RaceAssignment[];
  @Input() sharedCar: RaceOptions['sharedCar'];
  @Input() rotation: RaceOptions['rotation'];
  @Input() waiting: string[];
  @Input() changeSeat: number;
  @Input() countIncidents = false;
  @Input() penaltyMs = 2000;
  championshipPenaltyMs?: number;
  @Input() auto: boolean;
  @Input() pace: boolean;
  @Input() editingTemplate = false;
  @Input() configuring = false;
  @Input() fixed = false;
  @Input() eventDate?: string;
  @Input() trackId?: string;
  @Input() template?: RaceTemplate;

  form: FormGroup;
  setup?: EventSetup;
  private initialGrid?: RaceTemplate;
  eventQualifying = false;
  startOrder: string[] = [];
  qualifyingTrack?: RaceRecord['track'];
  loading = false;
  starting = false;
  applyCarTuning = false;
  activeEvent: Promise<RaceRecord['event']>;

  @ViewChild('time') timeInput: IonInput;

  @ViewChild('laps') lapsInput: IonInput;

  @ViewChild('pause', { static: true }) pauseToggle: IonToggle;

  @ViewChild('slotmode') slotmodeToggle: IonToggle;

  async newTrack() {
    const id = await this.tracks.edit(undefined, false);
    if (id) {
      this.trackId = id;
    }
  }
  
  constructor(private fb: FormBuilder, private mod: ModalController, private history: RaceHistoryService,
    public garage: GarageService, private picker: AssignmentPickerService, public tracks: TracksService,
    private settings: AppSettings, private logger: LoggingService, private toast: I18nToastService,
    private cu: ControlUnitService) {
  }

  async ngOnInit() {
    if (this.mode == 'practice') {
      this.form = this.fb.group({});
      return;
    }
    if (this.mode == 'race') {
      if (!this.editingTemplate) {
        this.loading = true;
        this.activeEvent = this.history.activeRace().then(async ({event, template, setup, initialGrid, penaltyMs, sessions}) => {
          const directory = await firstValueFrom(this.settings.getDirectory());
          this.setup = directory.template(setup);
          this.template = this.setup || directory.template(template);
          this.initialGrid = directory.template(initialGrid);
          this.startOrder = eventStartOrder((sessions ?? []).map(directory.record));
          if (this.setup) {
            this.fixed = this.setup.fixed;
            this.loadTemplate();
          } else if (this.initialGrid) {
            const {assignments, drivers, rotation, waiting, changeSeat} = this.initialGrid.options;
            this.form.patchValue({
              useAssignments: !!assignments?.length, drivers: drivers || '', rotation: rotation || '',
              waiting: waiting || [],
              assignments: Array.from({length: 6}, (_, i) => assignments?.[i] || {driver: '', car: ''})
            });
            this.changeSeat = changeSeat;
          }
          this.championshipPenaltyMs = penaltyMs;
          if (penaltyMs != null) {
            this.form.patchValue({countIncidents: true, penaltySeconds: penaltyMs / 1000}, {emitEvent: false});
            this.form.get('countIncidents').disable();
            this.form.get('penaltySeconds').disable();
          }
          this.loading = false;
          return event;
        }).catch(error => {
          this.logger.error('Loading active race', error);
          this.toast.showLongCenter('Could not load history');
          this.mod.dismiss();
          return undefined;
        });
      }
      this.form = createRaceForm(this.fb, this);
      this.togglePenalty(this.countIncidents);
      if (this.configuring) {
        const now = new Date();
        this.eventDate ??= new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        const {active, list} = await firstValueFrom(this.tracks.tracks);
        this.trackId = list.find(t => t.id == (this.trackId ?? active))?.id;
      }
    } else {
      this.form = createQualifyingForm(this.fb, this);
      if (this.mode == 'qualifying') {
        this.loading = true;
        this.activeEvent = this.history.activeRace().then(async ({event, setup, track, initialGrid, template, sessions}) => {
          if (event && !sessions.some(record => record.options.mode == 'race')) {
            const [directory, current] = await Promise.all([
              firstValueFrom(this.settings.getDirectory()), firstValueFrom(this.settings.getQualifyingSettings())
            ]);
            this.eventQualifying = true;
            this.qualifyingTrack = track;
            if (track) {
              this.trackId = track.id;
            }
            const grid = setup || initialGrid || template;
            const lastRun = sessions.find(record => record.options.mode == 'qualifying');
            const previous = current.evening?.event.id == event.id ? current : lastRun?.options;
            const lineup = [...new Set((previous?.sharedCar?.drivers ??
              (grid?.drivers.length ? grid.drivers : this.sharedCar?.drivers ?? [])).map(directory.name))];
            this.form = createQualifyingForm(this.fb, this, true,
              nextQualifyingLineup(lineup, directory.name(lastRun?.qualifyingDriver)), previous);
            return event;
          }
          return undefined;
        }).catch(error => {
          this.logger.error('Loading active qualifying', error);
          this.toast.showLongCenter('Could not load history');
          this.mod.dismiss();
          return undefined;
        }).finally(() => this.loading = false);
      }
    }
  }

  loadTemplate() {
    const options = this.template.options;
    const form = createRaceForm(this.fb, this);
    form.patchValue({
      ...options, drivers: options.drivers || '', time: formatTime(options.time),
      rotation: options.rotation || '', waiting: options.waiting || [],
      useAssignments: !!options.assignments?.length, penaltySeconds: options.penaltyMs / 1000,
      assignments: Array.from({length: 6}, (_, i) => options.assignments?.[i] || {driver: '', car: ''})
    });
    this.form = form;
    this.changeSeat = options.changeSeat;
    this.penaltyMs = options.penaltyMs;
    this.togglePenalty(options.countIncidents);
    options.time ? form.controls.pause.enable() : form.controls.pause.disable();
    options.laps ? form.controls.slotmode.enable() : form.controls.slotmode.disable();
  }

  pool(field: 'driver' | 'car') {
    return this.editingTemplate ? this.form.value[field + 'Pool'] :
      (this.initialGrid || this.template)?.[field == 'driver' ? 'drivers' : 'cars'] || [];
  }

  async choose(field: 'driver' | 'car', i?: number) {
    const control = this.form.get(i == null ? field : ['assignments', i, field]);
    const name = await this.picker.pick(field, control.value, this.pool(field), {
      clearable: i != null, subHeader: '#' + ((i ?? this.form.value.controller) + 1)
    });
    if (name != null) {
      control.setValue(name);
    }
  }

  async addToList(field: string) {
    const control = this.form.get(field);
    const exclude: string[] = [...control.value];
    if (field == 'waiting') {
      this.controllers.forEach(i => exclude.push(this.form.value.assignments[i].driver));
    }
    const kind = field == 'carPool' ? 'car' : 'driver';
    const name = await this.picker.pick(kind, '', this.pool(kind), {exclude});
    if (name) {
      control.setValue([...control.value, name]);
    }
  }

  removeFromList(field: string, name: string) {
    const control = this.form.get(field);
    control.setValue(control.value.filter((value: string) => value != name));
  }

  get assignmentError() {
    const value = this.form.value;
    if (value.shared && !value.car?.trim()) {
      return 'Select a car';
    }
    if (value.useAssignments && value.rotation) {
      const rows: RaceAssignment[] = value.assignments.slice(0, this.gridSize);
      const drivers = [...rows.map(row => row.driver?.trim()), ...value.waiting];
      const cars = rows.map(row => row.car?.trim());
      if (!rows.length || drivers.some(name => !name) || cars.some(name => !name) ||
          new Set(drivers).size != drivers.length || new Set(cars).size != cars.length) {
        return 'Use a different driver and car for each controller. Include each driver only once.';
      }
    }
    return '';
  }

  private get gridSize() {
    const value = this.form.value;
    if (value.drivers || !value.rotation) {
      return this.controllers.length;
    }
    const rows: RaceAssignment[] = value.assignments;
    return rows.reduce((size, row, i) => row.driver?.trim() || row.car?.trim() ? i + 1 : size, 0);
  }

  togglePenalty(enabled: boolean) {
    const penalty = this.form.get('penaltySeconds');
    if (enabled) {
      penalty.enable();
    } else {
      penalty.disable();
    }
  }

  rotateDrivers() {
    const names = this.controllers
      .map(i => this.form.get(['assignments', i, 'driver']))
      .filter(control => control.value?.trim());
    const values = names.map(control => control.value);
    names.forEach((control, i) => control.setValue(values[(i + values.length - 1) % values.length]));
  }

  get controllers() {
    return [0, 1, 2, 3, 4, 5].slice(0, this.form.value.drivers || 6);
  }

  ngAfterViewInit() {
    // see https://github.com/driftyco/ionic/issues/9041
    if (this.pauseToggle) {
      this.pauseToggle.disabled = this.form.get('pause').disabled;
    }
    if (this.slotmodeToggle) {
      this.slotmodeToggle.disabled = this.form.get('slotmode').disabled;
    }
  }

  onTimeInput(event) {
    const value = event.target!.value;
    // Remove non alphanumeric characters
    const filteredValue: string = value
    .replace(/[^0-9]+/g, '')
    .replace(/^0+/, '');
    const minutes = filteredValue
      .substring(filteredValue.length - 2)
      .padStart(2, '0');
    const hours = filteredValue
      .substring(0, filteredValue.length - 2)
      .padStart(1, '0');
    const finalValue = hours + ':' + minutes;
    this.timeInput.value = finalValue;
    this.form.get("time").setValue(finalValue);
  }

  onChangeTime(event) {
    const time = parseTime(event.detail.value);
    this.timeInput.value = formatTime(time);
    if (time != 0) {
      this.form.get('pause').enable();
    } else {
      this.form.get('pause').disable();
    }
    if (this.pauseToggle) {
      this.pauseToggle.disabled = this.form.get('pause').disabled;
    }
    this.timeInput.getInputElement().then(e => e.blur());
  }

  onLapsInput(event) {
    const value = event.target!.value;
    const filteredValue = value.replace(/[^0-9]+/g, '').replace(/^0+/, '') || "0";
    this.lapsInput.value = filteredValue;
    this.form.get("laps").setValue(filteredValue);
  }

  onChangeLaps(event) {
    if (parseInt(event.detail.value || '0') > 0) {
      this.form.get('slotmode').enable();
    } else {
      this.form.get('slotmode').disable();
    }
    if (this.slotmodeToggle) {
      this.slotmodeToggle.disabled = this.form.get('slotmode').disabled;
    }
    this.lapsInput.getInputElement().then(e => e.blur());
  }

  async onSubmit(options) {
    if (this.starting) {
      return;
    }
    if (this.trackId != null && !this.configuring && !this.setup && !this.qualifyingTrack) {
      this.starting = true;
      if (!await this.tracks.select(this.trackId)) {
        this.starting = false;
        return;
      }
    }
    if (this.mode == 'practice') {
      this.mod.dismiss(undefined, 'start');
      return;
    }
    const assignments: RaceAssignment[] = options.assignments;
    const settings = Object.assign(new RaceOptions(this.mode), {
      assignments: options.useAssignments ? assignments.slice(0, this.gridSize).map(row => ({
        driver: row.driver?.trim() || '', car: row.car?.trim() || ''
      })) : undefined,
      countIncidents: this.championshipPenaltyMs != null || !!options.countIncidents,
      penaltyMs: this.championshipPenaltyMs ?? (options.countIncidents ? Math.round(options.penaltySeconds * 1000) : this.penaltyMs),
      laps: this.eventQualifying ? (options.limit == 'laps' ? options.laps : 0) : parseInt(options.laps || '0'),
      time: this.eventQualifying ? (options.limit == 'time' ? options.seconds * 1000 : 0) : parseTime(options.time || '0:00'),
      pause: this.eventQualifying && options.limit == 'laps' ? false : options.pause,
      drivers: options.drivers ? parseInt(options.drivers) : undefined,
      auto: options.auto,
      pace: options.pace,
      slotmode: options.slotmode,
      stopfin: options.stopfin
    });
    if (options.shared) {
      settings.sharedCar = {controller: options.controller, car: options.car.trim(), drivers: options.lineup};
      settings.drivers = 1;
      settings.auto = settings.pace = false;
    }
    if (options.useAssignments && options.rotation) {
      settings.rotation = options.rotation;
      settings.waiting = options.waiting;
      settings.drivers = settings.assignments.length;
      if (settings.rotation == 'cars' && this.changeSeat < settings.drivers) {
        settings.changeSeat = this.changeSeat;
      }
    }
    if (this.editingTemplate) {
      const names = (key: 'driver' | 'car') => [...new Set([
        ...this.pool(key), ...(settings.assignments || []).map(row => row[key]).filter(Boolean),
        ...(key == 'driver' ? settings.waiting || [] : [])
      ])];
      const template = {options: settings, drivers: names('driver'), cars: names('car'), fuel: options.fuel};
      if (this.configuring) {
        const {list} = await firstValueFrom(this.tracks.tracks);
        const track = list.find(track => track.id == this.trackId);
        if (!track) {
          this.trackId = undefined;
          this.toast.showLongCenter('Unknown track');
          return;
        }
        const {id, name, length} = track;
        this.mod.dismiss({...template, date: this.eventDate, track: {id, name, length}, fixed: this.fixed});
      } else {
        this.mod.dismiss(template);
      }
    } else {
      if (this.setup || this.championshipPenaltyMs != null || this.eventQualifying || this.initialGrid) {
        settings.evening = {event: await this.activeEvent, track: this.setup?.track || this.qualifyingTrack};
      }
      if (this.mode == 'race' && !this.configuring && options.useAssignments && this.applyCarTuning) {
        this.starting = true;
        try {
          const {profiles} = await firstValueFrom(this.settings.getTuning());
          const trackId = settings.evening?.track?.id ?? (await firstValueFrom(this.tracks.tracks)).active;
          const commands = assignedCarTuning(settings.assignments, profiles, trackId);
          const cu = this.cu.value;
          if (!cu || await firstValueFrom(cu.getState()) != 'connected' || this.cu.value != cu) {
            await this.toast.showLongCenter('No connection');
            return;
          }
          if (!commands.length) {
            await this.toast.showLongCenter('No saved car tuning for this grid');
            return;
          }
          commands.forEach(({id, values}) => sendControllerTuning(cu, id, values));
        } catch (error) {
          this.logger.error('Applying car tuning', error);
          await this.toast.showLongCenter('Could not apply car tuning');
          return;
        } finally {
          this.starting = false;
        }
      }
      this.mod.dismiss(settings);
    }
  }

  onCancel() {
    this.mod.dismiss();
  }
}
