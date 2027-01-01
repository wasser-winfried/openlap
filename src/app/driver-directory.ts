import type { RaceOptions } from './app-settings';
import type { Championship, RaceTemplate } from './rms/championship';
import type { RaceRecord } from './rms/race-history.service';

export interface DriverProfile {
  id: string;
  name: string;
  aliases: string[];
  code?: string;
  color?: string;
  nickname?: string;
  notes?: string;
  archived?: boolean;
}

export type DriverIdentity = Pick<DriverProfile, 'id' | 'name' | 'aliases'>;

export function driverCode(name: string, used: ReadonlySet<string> = new Set()) {
  const chars = Array.from((name?.normalize('NFKD').toUpperCase().match(/[\p{L}\p{N}]/gu) ?? []));
  const base = chars.slice(0, 3).join('') || 'DRV';
  if (!used.has(base)) {
    return base;
  }
  for (const char of chars.slice(3)) {
    const code = chars.slice(0, 2).join('') + char;
    if (!used.has(code)) {
      return code;
    }
  }
  for (let i = 1; i < 36 ** 3; i++) {
    const suffix = i.toString(36).toUpperCase();
    const code = Array.from(base).slice(0, 3 - suffix.length).join('') + suffix;
    if (!used.has(code)) {
      return code;
    }
  }
  throw new Error('No available driver code');
}

export function withDriverCodes<T extends {name?: string, code?: string}>(drivers: T[]): T[] {
  const used = new Set(drivers.map(driver => driver.code?.trim().toUpperCase()).filter(Boolean));
  const byName = new Map(drivers.filter(driver => driver.name?.trim() && driver.code?.trim())
    .map(driver => [driver.name.trim(), driver.code]));
  return drivers.map(driver => {
    const name = driver.name?.trim();
    if (!name || driver.code?.trim()) {
      return driver;
    }
    const code = byName.get(name) ?? driverCode(name, used);
    used.add(code.trim().toUpperCase());
    byName.set(name, code);
    return {...driver, code};
  });
}

export class DriverDirectory {
  private byName = new Map<string, DriverProfile>();
  private byId = new Map<string, DriverProfile>();
  private deletedByName = new Map<string, DriverIdentity>();
  private deletedById = new Map<string, DriverIdentity>();

  constructor(readonly profiles: DriverProfile[] = [], readonly deleted: DriverIdentity[] = []) {
    for (const profile of profiles) {
      if (this.byId.has(profile.id)) {
        throw new Error('Duplicate driver ID');
      }
      this.byId.set(profile.id, profile);
      for (const name of [profile.name, ...profile.aliases]) {
        if (this.byName.has(name)) {
          throw new Error('Duplicate driver name');
        }
        this.byName.set(name, profile);
      }
    }
    for (const identity of deleted) {
      this.deletedById.set(identity.id, identity);
      for (const name of [identity.name, ...identity.aliases]) {
        this.deletedByName.set(name, identity);
      }
    }
  }

  find(name: string, id?: string) {
    return this.byId.get(id) ?? this.byName.get(name?.trim());
  }

  findDeleted(name: string, id?: string) {
    return this.deletedById.get(id) ?? this.deletedByName.get(name?.trim());
  }

  isSelectable(name: string) {
    const profile = this.find(name);
    return profile ? !profile.archived : !this.findDeleted(name);
  }

  resultName(name: string, id?: string) {
    return (this.byId.get(id) ?? this.deletedById.get(id) ??
      this.byName.get(name?.trim()) ?? this.deletedByName.get(name?.trim()))?.name ?? name;
  }

  name = (name: string) => this.resultName(name);

  options(options: RaceOptions): RaceOptions {
    const shared = options.sharedCar;
    return {
      ...options,
      assignments: options.assignments?.map(row => ({...row, driver: this.name(row.driver)})),
      waiting: options.waiting?.map(this.name),
      ...(shared ? {sharedCar: {...shared, drivers: shared.drivers.map(this.name)}} : {})
    };
  }

  template<T extends RaceTemplate>(template: T): T {
    return template && {...template, drivers: template.drivers.map(this.name), options: this.options(template.options)};
  }

  championship(series: Championship): Championship {
    return {...series, template: this.template(series.template), events: series.events.map(event => ({
      ...event, setup: this.template(event.setup), initialGrid: this.template(event.initialGrid),
      bonuses: event.bonuses.map(b => ({...b, driver: this.name(b.driver)})),
      classification: event.classification?.map(row => ({...row, driver: this.name(row.driver)}))
    }))};
  }

  // Resolve legacy names for reporting without rewriting the original timing records.
  record = (record: RaceRecord): RaceRecord => ({
    ...record, options: this.options(record.options),
    qualifyingDriver: this.name(record.qualifyingDriver),
    results: record.results.map(item => {
      const driver = item.driver;
      const profile = item.id < 6 && this.find(driver.name, driver.profileId);
      const name = item.id < 6 ? this.resultName(driver.name, driver.profileId) : driver.name;
      const code = driver.code?.trim() ? driver.code : profile?.code || (name?.trim() ? driverCode(name) : driver.code);
      return name != driver.name || code != driver.code ? {...item, driver: {...driver, name, code}} : item;
    })
  });
}
