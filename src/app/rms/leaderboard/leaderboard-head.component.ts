import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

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
}
