import { Injectable, isDevMode } from '@angular/core';

import { SettingsService } from './services/settings.service';
import type { Tracks } from './services/tracks.service';
import { DriverDirectory, DriverIdentity, DriverProfile, withDriverCodes } from './driver-directory';
import { vehicleCodes } from './vehicle-codes';
import { newId } from './rms/championship';
import type { RaceRecord } from './rms/race-history.service';

import { BehaviorSubject, combineLatest, firstValueFrom, Observable, of } from 'rxjs';

import { map, switchMap, take } from 'rxjs/operators';

const DRIVERS: Driver[] = [
  {color: '#ff0000'},
  {color: '#00ff00'},
  {color: '#0000ff'},
  {color: '#ffff00'},
  {color: '#ff00ff'},
  {color: '#00ffff'},
  {color: '#ffffff'},
  {color: '#cccccc'}
];

const NOTIFICATIONS = {
  bestlap: true,
  bests1: false,
  bests2: false,
  bests3: false,
  falsestart: true,
  finallap: true,
  finished: true,
  finished1st: true,
  finished2nd: true,
  finished3rd: true,
  fivelaps: true,
  fuel0: true,
  fuel1: true,
  fuel2: true,
  greenflag: true,
  newleader: true,
  oneminute: true,
  pitenter: false,
  pitexit: false,
  timeout: true,
  yellowflag: true
};

function defaultBackendFilter(): string {
  const navigator: any = window.navigator;
  // FIXME: Assume app environment supports neither, otherwise check platform
  // TODO: change to array?
  if (navigator.bluetooth && navigator.serial) {
    return 'web-bluetooth';
  } else {
    return '';
  }
}

export class Connection {
  type?: string;
  name?: string;
  address?: string;
  connectionTimeout = 3000;
  requestTimeout = 2000;
  minReconnectDelay = 3000;
  maxReconnectDelay = 8000;
  backendFilter = defaultBackendFilter();
  demoControlUnit = isDevMode();
}

export class DisplayOptions {
  mode: 'auto' | 'mobile' | 'tablet' | 'desktop' | 'tv' = 'auto';
  scale = 100;
  density: 'auto' | 'compact' | 'normal' | 'spacious' = 'auto';
  fit = true;
  images: 'auto' | 'off' | 'small' | 'medium' | 'large' = 'auto';
  hideControls: 'never' | 'auto' | 'always' = 'never';
  fullscreen = false;
}

export class Options {
  leaderboard: 'classic' | 'compact' | 'compactPlus' | 'strategy' = 'compactPlus';
  leaderboardName: 'driver' | 'driverCar' | 'carDriver' | 'car' = 'driverCar';
  cumode = true;
  debug = isDevMode();
  fixedorder = false;
  language = '';
  speech = true;
  breakMinutes = 5;
  automaticBreaks = false;
  breakSpeech = false;
  sectors = false;
  voice = '';
  rate = 1000;
  pitch = 1000;
}

export interface Tuning {
  speed: number | null;
  brake: number | null;
  fuel: number | null;
}

export interface Vehicle {
  name: string;
  code?: string;
  values: Tuning;
  trackTuning?: Record<string, Tuning>;
  image?: string;
  removeWhite?: boolean;
  photos?: string[];
  manufacturer?: string;
  model?: string;
  article?: string;
  series?: string;
  scale?: string;
  racingNumber?: string;
  team?: string;
  ean?: string;
  sources?: string[];
  decoder?: string;
}

export interface TuningSettings {
  retiredCodes?: string[];
  legacyVehicles?: [string, string][];
  defaults?: Tuning;
  controllers: Tuning[];
  profiles: Vehicle[];
  images?: string[];
  presets?: {name: string, speed: number, brake: number}[];
}

export function defaultTuning(settings: TuningSettings): Tuning {
  return {...(settings.defaults ?? {speed: null, brake: null, fuel: null})};
}

export function defaultPresets(translate: (key: string) => string) {
  return [
    {name: translate('Beginner'), speed: 6, brake: 15},
    {name: translate('Intermediate'), speed: 11, brake: 11},
    {name: translate('Expert'), speed: 15, brake: 8}
  ];
}

export interface Notification {
  enabled: boolean;
  message?: string;
}

export interface Driver {
  name?: string;
  code?: string;
  color: string;
}

export interface RaceAssignment {
  driver: string;
  car: string;
}

export class RaceOptions {
  constructor(public mode: 'practice' | 'qualifying' | 'race') {
    switch (mode) {
    case 'practice':
      this.laps = 0;
      this.time = 0;
      this.auto = true;
      this.pace = true;
      break;
    case 'qualifying':
      this.laps = 0;
      this.time = 3 * 60 * 1000;
      break;
    case 'race':
      this.laps = 30;
      this.time = 0;
      break;
    }
  }
  laps: number;
  time: number;
  pause = false;
  slotmode = false;
  stopfin = false;
  drivers?: number;
  assignments?: RaceAssignment[];
  evening?: {event: RaceRecord['event'], track?: RaceRecord['track']};
  rotation?: 'drivers' | 'cars';
  waiting?: string[];
  changeSeat?: number;
  sharedCar?: {controller: number, car: string, drivers: string[]};
  countIncidents = false;
  penaltyMs = 2000;
  auto = false;
  pace = false;
  minLapTime = 500;  // FIXME: Configurable?
}

@Injectable({
  providedIn: 'root'
})
export class AppSettings {
  private eveningRace = new BehaviorSubject<RaceOptions>(undefined);
  private practice = new BehaviorSubject(new RaceOptions('practice'));

  constructor(private settings: SettingsService) {}

  getPracticeSettings() {
    return this.practice.asObservable();
  }

  startPractice() {
    this.practice.next(new RaceOptions('practice'));
  }

  clear() {
    return this.settings.clear();
  }

  getConnection(): Observable<Connection> {
    return this.settings.observe('connection').pipe(
      map(value => Object.assign(new Connection(), value))
    );
  }

  setConnection(value: Connection) {
    return this.settings.set('connection', value);
  }

  getDrivers(): Observable<Array<Driver>> {
    return this.settings.observe('drivers').pipe(
      map(value => {
        const result = new Array<Driver>(8);
        for (let i = 0; i != result.length; ++i) {
          result[i] = Object.assign({}, DRIVERS[i], value ? value[i] : null);
        }
        return withDriverCodes(result);
      })
    );
  }

  setDrivers(value: Array<Driver>) {
    return this.settings.set('drivers', withDriverCodes(value));
  }

  async driverNames(): Promise<string[]> {
    return await this.settings.get('driverNames') ?? [];
  }

  getDirectory(): Observable<DriverDirectory> {
    return combineLatest([this.settings.observe('driverProfiles'), this.settings.observe('deletedDrivers')]).pipe(
      map(([profiles, deleted]) => new DriverDirectory(withDriverCodes(profiles ?? []), deleted ?? []))
    );
  }

  saveProfiles(profiles: DriverProfile[], drivers?: Driver[], deleted?: DriverIdentity[]) {
    return this.settings.setMany({
      ...(deleted ? {deletedDrivers: deleted} : {}),
      driverProfiles: withDriverCodes(profiles), driverNames: profiles.map(p => p.name),
      ...(drivers ? {drivers: withDriverCodes(drivers)} : {})
    });
  }

  async addDriver(name: string) {
    const directory = await firstValueFrom(this.getDirectory());
    if (!directory.find(name)) {
      const names = await this.driverNames();
      await this.settings.setMany({
        driverProfiles: withDriverCodes([...directory.profiles, {id: newId(), name, aliases: []}]),
        driverNames: [...new Set([...names, name])]
      });
    }
  }

  getTuning(): Observable<TuningSettings> {
    return this.settings.observe('tuning').pipe(
      map((value: TuningSettings) => value ? {...value, profiles: vehicleCodes(value.profiles ?? [], value.retiredCodes)} :
        {controllers: [], profiles: []})
    );
  }

  setTuning(value: TuningSettings) {
    return this.settings.set('tuning', {...value, profiles: vehicleCodes(value.profiles, value.retiredCodes)});
  }

  importProfiles(changes: {drivers?: Driver[], driverNames?: string[], driverProfiles?: DriverProfile[],
      tuning?: TuningSettings, tracks?: Tracks}) {
    return this.settings.setMany({...changes,
      ...(changes.drivers ? {drivers: withDriverCodes(changes.drivers)} : {}),
      ...(changes.driverProfiles ? {driverProfiles: withDriverCodes(changes.driverProfiles)} : {})
    });
  }

  getNotifications(): Observable<{[key: string]: Notification}> {
    return this.settings.observe('notifications').pipe(
      map(value => {
        const result = {};
        for (let key of Object.keys(NOTIFICATIONS)) {
          result[key] = Object.assign({enabled: NOTIFICATIONS[key]}, value ? value[key] : null);
        }
        return result;
      })
    );
  }

  setNotifications(value: {[key: string]: Notification}) {
    return this.settings.set('notifications', value);
  } 

  getOptions(): Observable<Options> {
    return this.settings.observe('options').pipe(
      map(value => Object.assign(new Options(), value))
    );
  }

  getDisplay(): Observable<DisplayOptions> {
    return this.settings.observe('display').pipe(
      map(value => Object.assign(new DisplayOptions(), value))
    );
  }

  setDisplay(value: DisplayOptions) {
    return this.settings.set('display', value);
  }

  setOptions(value: Options) {
    return this.settings.set('options', value);
  }

  private sessionSettings(mode: 'qualifying' | 'race'): Observable<RaceOptions> {
    // A profile edit must not emit new settings and restart a live session.
    return this.settings.observe(mode).pipe(
      switchMap(value => this.getDirectory().pipe(
        take(1), map(directory => directory.options(Object.assign(new RaceOptions(mode), value)))
      ))
    );
  }

  getQualifyingSettings(includeEvent = true): Observable<RaceOptions> {
    const standalone = this.sessionSettings('qualifying');
    return includeEvent ? this.settings.observe('eveningQualifying').pipe(
      switchMap((options: RaceOptions) => options ? of(options) : standalone)
    ) : standalone;
  }

  async setQualifyingSettings(value: RaceOptions) {
    if (value.evening) {
      return this.settings.set('eveningQualifying', value);
    }
    await this.settings.set('qualifying', value);
    await this.settings.remove('eveningQualifying');
  }

  getRaceSettings() {
    return this.eveningRace.pipe(switchMap(options => options ? of(options) : this.sessionSettings('race')));
  }

  async nextRaceSettings() {
    const next = await this.settings.get('nextRace');
    const directory = await firstValueFrom(this.getDirectory());
    return directory.options(Object.assign(new RaceOptions('race'), next || await this.settings.get('race')));
  }

  stageNextRace(value: RaceOptions) {
    return this.settings.set('nextRace', value);
  }

  async setRaceSettings(value: RaceOptions) {
    // Evening grids resume from their own heats, not the standalone race settings.
    if (value.evening) {
      this.eveningRace.next(value);
      return;
    }
    await this.settings.remove('nextRace');
    await this.settings.set('race', value);
    if (this.eveningRace.value) {
      this.eveningRace.next(undefined);
    }
  }
}
