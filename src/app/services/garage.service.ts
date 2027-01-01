import { Injectable } from '@angular/core';
import { firstValueFrom, Subscription, timer } from 'rxjs';
import { map } from 'rxjs/operators';

import type { Tuning } from '../app-settings';
import { ControlUnitService } from './control-unit.service';
import { I18nToastService } from './i18n-toast.service';
import { LoggingService } from './logging.service';
import { SettingsService } from './settings.service';

interface ControllerLog {
  car?: string;
  sent?: Partial<Tuning>;
  date?: string;
}

@Injectable({providedIn: 'root'})
export class GarageService {
  private connection = new Subscription();
  private pending = Promise.resolve();
  private key: string;
  private seen: number[] = [];
  readonly recent = timer(0, 1000).pipe(map(() => this.seen.map(time => Date.now() - time < 30000)));
  logs: ControllerLog[] = [];
  connected = false;
  confirmed: string[] = [];
  current: Partial<Tuning>[] = [];

  constructor(private cu: ControlUnitService, private settings: SettingsService,
    private logger: LoggingService, private toast: I18nToastService) {
    cu.subscribe(unit => {
      this.connection.unsubscribe();
      this.connection = new Subscription();
      this.logs = [];
      this.reset();
      if (!unit) {
        return;
      }
      const device = unit.peripheral;
      this.key = device.type == 'demo' ? undefined : 'garage:' + JSON.stringify([device.type, device.address || device.name]);
      if (this.key) {
        this.connection.add(settings.observe(this.key).subscribe(logs => this.logs = logs ?? []));
      }
      this.connection.add(unit.getState().subscribe(state => {
        this.connected = state == 'connected';
        if (!this.connected) {
          this.reset();
        }
      }));
      this.connection.add(unit.getTimer().subscribe(([id]) => {
        if (id < 6) {
          this.seen[id] = Date.now();
        }
      }));
      this.connection.add(unit.tuningSent.subscribe(({id, field, value}) => {
        this.current[id] = {...this.current[id], [field]: value};
        const date = new Date().toISOString();
        this.update(id, log => ({...log, date, sent: {...log.sent, [field]: value}}));
      }));
    });
  }

  private reset() {
    this.connected = false;
    this.seen = [];
    this.confirmed = [];
    this.current = [];
  }

  confirm(id: number, car: string) {
    this.confirmed = this.confirmed.map(name => name == car ? '' : name);
    this.confirmed[id] = car;
    this.remember(id, car);
  }

  remember(id: number, car: string) {
    if (this.cu.value && id < 6 && car) {
      this.update(id, log => ({...log, car}));
    }
  }

  private update(id: number, change: (log: ControllerLog) => ControllerLog) {
    const key = this.key;
    if (!key) {
      this.logs[id] = change(this.logs[id] ?? {});
      return;
    }
    this.pending = this.pending.then(async () => {
      const logs: ControllerLog[] = [...(await firstValueFrom(this.settings.observe(key)) ?? [])];
      logs[id] = change(logs[id] ?? {});
      await this.settings.set(key, logs);
    }).catch(error => {
      this.logger.error('Saving controller history', error);
      this.toast.showLongCenter('Could not save settings');
    });
  }
}
