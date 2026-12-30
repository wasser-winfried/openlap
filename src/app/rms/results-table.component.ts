import { Component, Input } from '@angular/core';

import type { RaceRecord } from './race-history.service';
import { penaltyMs } from './race-results';

@Component({
  selector: 'results-table',
  templateUrl: 'results-table.component.html',
  standalone: false
})
export class ResultsTableComponent {
  @Input() record: RaceRecord;
  readonly name = (item: RaceRecord['results'][number]) => item.driver.name;
  readonly best = (item: RaceRecord['results'][number]) => item.best[0];
  readonly penalty = (item: RaceRecord['results'][number]) => penaltyMs(this.record, item);
}
