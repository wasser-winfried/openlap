import { Component, Input } from '@angular/core';

import { RaceBreakService } from './race-break.service';

@Component({
  selector: 'race-break',
  templateUrl: 'race-break.component.html',
  standalone: false
})
export class RaceBreakComponent {
  @Input() eventId: string;
  private draft?: number;

  constructor(public countdown: RaceBreakService) {}

  get minutes() {
    return this.draft === undefined ? this.countdown.options.breakMinutes : this.draft;
  }

  set minutes(value: number) {
    this.draft = value;
  }

  async save() {
    await this.countdown.configure({breakMinutes: this.minutes});
    this.draft = undefined;
  }

  get valid() {
    return Number.isInteger(this.minutes) && this.minutes > 0 && Number.isSafeInteger(this.minutes * 60000);
  }
}
