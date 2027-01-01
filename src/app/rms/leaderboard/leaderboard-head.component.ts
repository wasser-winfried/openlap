import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import type { Options } from '../../app-settings';

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'leaderboard-head',
    host: {'[class.extended]': 'extended'},
    styleUrls: ['leaderboard.component.scss'],
    templateUrl: 'leaderboard-head.component.html',
    standalone: false
})
export class LeaderboardHeadComponent {
  @Input() fields: string[];
  @Input() extended = false;
  @Input() pos: boolean;  // FIXME: move to fields?
  @Input() nameMode: Options['leaderboardName'];

  get carFirst() {
    return this.nameMode == 'car' || this.nameMode == 'carDriver';
  }
}
