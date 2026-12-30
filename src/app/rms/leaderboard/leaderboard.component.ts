import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, Output, ViewChild } from '@angular/core';

import { IonModal, Platform } from '@ionic/angular';

import { Subscription, timer } from 'rxjs';
import { map } from 'rxjs/operators';

import { AppSettings, Options, Tuning, Vehicle } from '../../app-settings';
import type { Telemetry } from '../telemetry';

const FIELDS = [{
  // no fuel/pit lane
  practice: [
    'bestlap gap int lastlap laps status',
    'bestlap sector1 sector2 sector3 lastlap status'
  ],
  qualifying: [
    'bestlap gap int lastlap laps status',
    'bestlap sector1 sector2 sector3 lastlap status'
  ],
  race: [
    'time bestlap lastlap laps status',
    'time sector1 sector2 sector3 lastlap status',
  ]
}, {
  // with fuel/pit lane
  practice: [
    'bestlap gap int lastlap laps fuel status',
    'bestlap sector1 sector2 sector3 lastlap fuel status'
  ],
  qualifying: [
    'bestlap gap int lastlap laps fuel status',
    'bestlap sector1 sector2 sector3 lastlap fuel status'
  ],
  race: [
    'time bestlap lastlap laps pits fuel status',
    'time sector1 sector2 sector3 lastlap fuel status'
  ]
}];

const DETAIL_FIELDS = [
  'lap laptime gap int status',
  'lap laptime sector1 sector2 sector3 status'
];

export interface LeaderboardItem extends Telemetry {
  id: number;
  driver: { name: string, code: string, color: string, controllerName?: string, profileId?: string };
  car?: string;
  setup?: Partial<Tuning>;
  incidents?: number;
  position: number;
  time: number;
  laps: number;
  last: number[];
  best: number[];
  times: number[][];
  fuel?: number;
  pit?: boolean;
  pits?: number;
  sector?: number;
  gridpos?: number;
  refuel?: boolean;
  finished?: boolean;
}

// TODO: merge with LeaderboardItem, i.e. times == laptimes?
interface LeaderboardDetail extends LeaderboardItem {
  laptimes: number[][];
}

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'leaderboard',
    styleUrls: ['leaderboard.component.scss'],
    templateUrl: 'leaderboard.component.html',
    standalone: false
})
export class LeaderboardComponent implements OnDestroy {

  readonly placeholder = 'Driver {{number}}';
  
  @ViewChild(IonModal) modal: IonModal;

  @Input() mode: 'practice' | 'qualifying' | 'race';

  @Input() sectors: boolean;

  @Input() pitlane: boolean;

  @Input() view: Options['leaderboard'];

  @Input() nameMode: Options['leaderboardName'];

  readonly clock = timer(0, 250).pipe(map(() => Date.now()));

  @Output() incidentChange = new EventEmitter<{id: number, delta: 1 | -1}>();

  allFinished = false;

  controllerId(_index: number, item: LeaderboardItem) {
    return item.id;
  }

  get extended() {
    return this.view == 'compactPlus' || this.view == 'strategy';
  }

  get compact() {
    return this.view == 'compact';
  }

  pitAdvice(item: LeaderboardItem): 'Box this lap' | 'No stop' | null {
    if (!this.pitlane || item.finished || item.pit || item.range == null) {
      return null;
    }
    return item.stops == 0 ? 'No stop' : item.range < 2 ? 'Box this lap' : null;
  }

  @Input() set items(items: LeaderboardItem[]) {
    this._items = items;
    this.allFinished = items?.every(item => item.finished);
    if (items) {
      this.ranked = [...items];
      this.ranked.sort((lhs, rhs) => lhs.position - rhs.position);
      // TODO: move to rms?
      this.best = items.map(item => item.best).reduce((acc, times) => {
        times.forEach((time, index) => {
          if (time < (acc[index] || Infinity)) {
            acc[index] = time;
          }
        });
        return acc;
      }, []);
    } else {
      this.ranked = [];
      this.best = [];
    }
    // FIXME: sort by id, extend item.times?
    if (this.detail) {
      const item = items?.find(item => item.id == this.detail.id);
      if (item) {
        this.showDetails(item);
      } else {
        this.detail = null;
      }
    }
  }

  get items() {
    return this._items;
  }

  get compactIdentity() {
    return this.view == 'strategy' || this.platform.isPortrait();
  }

  get fields() {
    const vehicles = !this.compact && this.nameMode != 'driver' && this.items?.some(item => item.car || this.image(item));
    const identity = vehicles ? ['controller', 'identity'] :
      this.compactIdentity ? ['code'] : ['number', 'name'];
    if (this.view == 'strategy') {
      return [...identity, ...(this.mode == 'race' ? ['time'] : []), 'bestlap', 'laps',
        ...(this.pitlane ? ['pits', 'fuel'] : []), 'status'];
    }
    const f = FIELDS[this.pitlane ? 1 : 0][this.mode][this.sectors ? 1 : 0];
    const fields = [...identity, ...f.split(/\s+/)];
    if (this.view == 'compactPlus' && !fields.includes('bestlap')) {
      fields.splice(fields.indexOf('time') + 1, 0, 'bestlap');
    }
    return fields;
  }

  get detailFields() {
    return DETAIL_FIELDS[this.sectors ? 1 : 0].split(/\s+/);
  }

  public ranked: LeaderboardItem[];

  public best: number[];

  public detail: LeaderboardDetail = null;

  public intlaps: {};

  private _items: LeaderboardItem[];

  private subscription: Subscription;

  private profiles = new Map<string, Vehicle>();
  private images: string[] = [];

  constructor(ref: ChangeDetectorRef, private platform: Platform, settings: AppSettings) {
    this.subscription = platform.resize.subscribe(() => ref.markForCheck());
    this.subscription.add(settings.getTuning().subscribe(tuning => {
      this.profiles = new Map(tuning.profiles.map(car => [car.name, car]));
      this.images = tuning.images ?? [];
      ref.markForCheck();
    }));
  }

  image(item: LeaderboardItem) {
    return this.profiles.get(item.car?.trim())?.image || this.images[item.id];
  }

  carLabel(item: LeaderboardItem, compact = false) {
    const profile = this.profiles.get(item.car?.trim());
    const number = profile?.racingNumber?.trim().replace(/^#/, '');
    const label = compact && profile?.code ? profile.code : item.car;
    if (compact && number && profile?.code?.split('-')[0].endsWith(number.padStart(2, '0'))) {
      return label;
    }
    return number ? `#${number} ${label}` : label;
  }

  getLapTimes(item: LeaderboardItem) {
    let laptimes = [];
    for (let i = item.times.length - 2; i >= 0; --i) {
      const row = [item.times[i + 1]?.[0]].concat(item.times[i]);
      laptimes.push(row);
    }
    return laptimes;
  }

  getIntLaps(items: LeaderboardItem[]) {
    let intlaps = {};
    const bestlaps = items.map(item => {
      return [item.id, item.best[0]];
    }).sort((a, b) => {
      return a[1] - b[1];
    });
    bestlaps.map(([id, time], index) => {
      return [id, index ? bestlaps[index - 1][1] : time];
    }).forEach(([id, time]) => {
      intlaps[id] = time;
    });
    return intlaps;
  }

  showDetails(item: LeaderboardItem) {
    this.detail = Object.assign({}, item, {
      laptimes: this.getLapTimes(item)
    });
    this.intlaps = this.getIntLaps(this._items);
  }

  onWillDismissDetails(_event) {
    this.detail = null;
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }
}
