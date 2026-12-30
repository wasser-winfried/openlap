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

export class DriverDirectory {
  private byName = new Map<string, DriverProfile>();
  private byId = new Map<string, DriverProfile>();

  constructor(readonly profiles: DriverProfile[] = []) {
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
  }

  find(name: string, id?: string) {
    return this.byId.get(id) ?? this.byName.get(name?.trim());
  }

  name = (name: string) => this.find(name)?.name ?? name;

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
      ...event, setup: this.template(event.setup), bonuses: event.bonuses.map(b => ({...b, driver: this.name(b.driver)}))
    }))};
  }

  // Resolve legacy names for reporting without rewriting the original timing records.
  record = (record: RaceRecord): RaceRecord => ({
    ...record, options: this.options(record.options),
    qualifyingDriver: this.name(record.qualifyingDriver),
    results: record.results.map(item => {
      const driver = item.driver;
      const profile = item.id < 6 && this.find(driver.name, driver.profileId);
      return profile ? {...item, driver: {...driver, name: profile.name}} : item;
    })
  });
}
