import { Injectable, isDevMode } from '@angular/core';

import { SettingsService } from './services/settings.service';

import { Observable } from 'rxjs';

import { map } from 'rxjs/operators';

const DRIVERS = isDevMode() ? [
  {name: 'Max', code: 'MAX', color: '#3670c6'},
  {name: 'Fernando', code: 'FER', color: '#358c75'},
  {name: 'Lewis', code: 'LEW', color: '#6cd3bf'},
  {name: 'Charles', code: 'CHA', color: '#f91537'},
  {name: 'Lando', code: 'LAN', color: '#f58020'},
  {name: 'Nico', code: 'NIC', color: '#b6babd'},
  {name: 'Ghost', code: 'GHO', color: '#606060'},
  {name: 'Pace Car', code: 'PAC', color: '#d4af37'}
] : [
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

export class Options {
  leaderboard: 'classic' | 'compact' | 'strategy' = 'classic';
  leaderboardName: 'driver' | 'driverCar' | 'carDriver' | 'car' = 'driverCar';
  cumode = true;
  debug = isDevMode();
  fixedorder = false;
  language = '';
  speech = true;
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
  values: Tuning;
  image?: string;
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

  constructor(private settings: SettingsService) {}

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
        return result;
      })
    );
  }

  setDrivers(value: Array<Driver>) {
    return this.settings.set('drivers', value);
  }

  async driverNames(): Promise<string[]> {
    return await this.settings.get('driverNames') ?? [];
  }

  async addDriver(name: string) {
    const names = await this.driverNames();
    if (!names.includes(name)) {
      await this.settings.set('driverNames', [...names, name]);
    }
  }

  getTuning(): Observable<TuningSettings> {
    return this.settings.observe('tuning').pipe(
      map(value => value ?? {controllers: [], profiles: []})
    );
  }

  setTuning(value: TuningSettings) {
    return this.settings.set('tuning', value);
  }

  importProfiles(changes: {drivers?: Driver[], driverNames?: string[], tuning?: TuningSettings}) {
    return this.settings.setMany(changes);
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

  setOptions(value: Options) {
    return this.settings.set('options', value);
  }

  getQualifyingSettings(): Observable<RaceOptions> {
    return this.settings.observe('qualifying').pipe(
      map(value => Object.assign(new RaceOptions('qualifying'), value))
    );
  }

  setQualifyingSettings(value: RaceOptions) {
    return this.settings.set('qualifying', value);
  }

  getRaceSettings(): Observable<RaceOptions> {
    return this.settings.observe('race').pipe(
      map(value => Object.assign(new RaceOptions('race'), value))
    );
  }

  async nextRaceSettings() {
    const next = await this.settings.get('nextRace');
    return Object.assign(new RaceOptions('race'), next || await this.settings.get('race'));
  }

  stageNextRace(value: RaceOptions) {
    return this.settings.set('nextRace', value);
  }

  async setRaceSettings(value: RaceOptions) {
    await this.settings.remove('nextRace');
    return this.settings.set('race', value);
  }
}
