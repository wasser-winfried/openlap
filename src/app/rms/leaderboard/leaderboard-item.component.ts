import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { Observable } from 'rxjs';

import type { Options } from '../../app-settings';
import { LeaderboardItem } from './leaderboard.component';

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'leaderboard-item',
    host: {'[class.extended]': 'extended'},
    styleUrls: ['leaderboard.component.scss'],
    templateUrl: 'leaderboard-item.component.html',
    standalone: false
})
export class LeaderboardItemComponent {
  @Input() fields: string[];
  @Input() extended = false;
  @Input() abbreviate = false;
  @Input() pitAdvice: 'Box this lap' | 'No stop' | null;
  @Input() clock: Observable<number>;
  @Input() item: LeaderboardItem;
  @Input() nameMode: Options['leaderboardName'];
  @Input() car: string;
  @Input() image: string;
  @Input() showVehiclePhoto = false;
  @Input() removeWhite = false;
  @Input() ranked: LeaderboardItem[];
  @Input() best: number[];

  get driverLabel() {
    return this.abbreviate && this.item.driver.code ? this.item.driver.code : this.item.driver.name;
  }

  get carFirst() {
    return this.car && (this.nameMode == 'car' || this.nameMode == 'carDriver');
  }

  get primary() {
    return this.carFirst ? this.car : this.driverLabel;
  }

  get secondary() {
    return this.carFirst && this.nameMode == 'carDriver' ? this.driverLabel :
      this.nameMode == 'driverCar' ? this.car : null;
  }

  abs(n: number) {
    return n < 0 ? -n : n;
  }
}
