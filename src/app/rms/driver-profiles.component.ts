import { Component, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular';

import type { RaceRecord } from './race-history.service';
import { accumulate, lapTimes, Stats } from './race-results';

interface Profile extends Stats {
  name: string;
  wins: number;
  podiums: number;
  finishes: Map<string, number>;
}

export function driverProfiles(records: RaceRecord[]): Profile[] {
  const stats = new Map<string, Stats>();
  const standings = new Map<string, Map<string, number>>();
  for (const record of records) {
    const names = record.results.map(item => (record.qualifyingDriver || item.driver.name).trim());
    record.results.forEach((item, index) => {
      const name = names[index];
      if (!item.laps || !name) {
        return;
      }
      accumulate(stats, name, lapTimes(item).map(lap => lap.timeMs), item.incidents);
      // One result per person is required for an unambiguous finishing order.
      if (record.options.mode == 'race' && item.finished && names.indexOf(name) == names.lastIndexOf(name)) {
        const finishes = standings.get(name) ?? new Map<string, number>();
        finishes.set(record.id, item.position + 1);
        standings.set(name, finishes);
      }
    });
  }
  return Array.from(stats, ([name, values]) => {
    const finishes = standings.get(name) ?? new Map<string, number>();
    const places = [...finishes.values()];
    return {...values, name, finishes, wins: places.filter(p => p == 1).length, podiums: places.filter(p => p <= 3).length};
  }).sort((a, b) => a.name.localeCompare(b.name));
}

@Component({
  templateUrl: 'driver-profiles.component.html',
  standalone: false
})
export class DriverProfilesComponent implements OnInit {
  @Input() records: RaceRecord[];
  @Input() selected?: string;
  profiles: Profile[] = [];
  first: Profile;
  second: Profile;
  compared: Profile[] = [];
  readonly finished = (profile: Profile) => profile.finishes.size;
  ahead = 0;
  behind = 0;

  constructor(public controller: ModalController) {}

  ngOnInit() {
    this.profiles = driverProfiles(this.records);
    this.first = this.profiles.find(p => p.name == this.selected) ?? this.profiles[0];
    this.second = this.profiles.find(p => p != this.first);
    this.compare();
  }

  select(profile: Profile, first: boolean) {
    if (first) {
      if (profile == this.second) {
        this.second = this.first;
      }
      this.first = profile;
    } else {
      if (profile == this.first) {
        this.first = this.second;
      }
      this.second = profile;
    }
    this.compare();
  }

  private compare() {
    this.compared = this.second ? [this.first, this.second] : [this.first];
    this.ahead = this.behind = 0;
    if (this.first && this.second) {
      for (const [id, place] of this.first.finishes) {
        const other = this.second.finishes.get(id);
        if (other != null) {
          if (place < other) {
            this.ahead++;
          } else {
            this.behind++;
          }
        }
      }
    }
  }
}
