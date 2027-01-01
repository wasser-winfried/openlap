import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { Observable, Subscription } from 'rxjs';

import type { LeaderboardItem } from './leaderboard';
import { lapTimes } from './race-results';

type Metric = 'Lap times' | 'Position' | 'Gap to leader';

export function lapSeries(items: LeaderboardItem[], metric: Metric) {
  const cars = items.filter(item => item.laps && !item.summary).sort((a, b) => a.id - b.id);
  const series = cars.map(car => ({car, values: [] as number[]}));
  if (metric == 'Lap times') {
    for (const line of series) {
      line.values = lapTimes(line.car).map(lap => lap.timeMs);
    }
  } else {
    // Compare the same crossing number, not each car's latest timestamp.
    const laps = Math.max(0, ...cars.map(car => car.laps));
    for (let lap = 1; lap <= laps; lap++) {
      const order = series.filter(line => line.car.laps >= lap)
        .sort((a, b) => a.car.times[lap][0] - b.car.times[lap][0]);
      order.forEach((line, index) => {
        line.values.push(metric == 'Position' ? index + 1 : line.car.times[lap][0] - order[0].car.times[lap][0]);
      });
    }
  }
  return series;
}

@Component({
  templateUrl: 'race-analysis.component.html',
  styleUrls: ['race-analysis.component.scss'],
  standalone: false
})
export class RaceAnalysisComponent implements OnInit, OnDestroy {
  @Input() results: Observable<LeaderboardItem[]>;
  @Input() qualifyingDriver?: string;
  readonly metrics: Metric[] = ['Lap times', 'Position', 'Gap to leader'];
  metric: Metric = 'Lap times';
  lines: {car: LeaderboardItem, values: number[], points: string}[] = [];
  readonly driverName = (line: {car: LeaderboardItem}) => this.qualifyingDriver || line.car.driver.name;
  readonly controllerId = (line: {car: LeaderboardItem}) => line.car.id;
  readonly lapValue = (line: {values: number[]}) => line.values[this.lap - 1];
  highlight: number;
  lap = 0;
  laps = 0;
  min = 0;
  max = 0;
  private items: LeaderboardItem[] = [];
  private subscription: Subscription;

  constructor(public controller: ModalController) {}

  ngOnInit() {
    this.subscription = this.results.subscribe(items => {
      if (this.items.length == items.length && items.every((item, i) => {
        const prev = this.items[i];
        return item.id == prev.id && item.laps == prev.laps && item.driver.name == prev.driver.name &&
          item.driver.color == prev.driver.color;
      })) {
        return;
      }
      this.items = items;
      if (!items.length) {
        this.highlight = undefined;
      }
      this.draw(this.metric);
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  draw(metric: Metric) {
    this.metric = metric;
    const series = lapSeries(this.items, metric);
    const latest = this.lap == this.laps;
    this.laps = Math.max(0, ...series.map(line => line.values.length));
    this.lap = latest ? this.laps : Math.min(this.lap, this.laps);
    this.min = metric == 'Lap times' ? Infinity : metric == 'Position' ? 1 : 0;
    this.max = 0;
    for (const line of series) {
      for (const value of line.values) {
        this.min = Math.min(this.min, value);
        this.max = Math.max(this.max, value);
      }
    }
    this.lines = series.map(line => ({
      ...line, points: line.values.map((value, i) => `${this.x(i + 1)},${this.y(value)}`).join(' ')
    }));
  }

  x(lap: number) {
    return this.laps > 1 ? 12 + 576 * (lap - 1) / (this.laps - 1) : 300;
  }

  y(value: number) {
    if (this.max == this.min) {
      return 110;
    }
    const fraction = (value - this.min) / (this.max - this.min);
    return 10 + 200 * (this.metric == 'Position' ? fraction : 1 - fraction);
  }

  selectLap(value: unknown) {
    if (typeof value == 'number') {
      this.lap = value;
      this.lines = [...this.lines];
    }
  }
}
