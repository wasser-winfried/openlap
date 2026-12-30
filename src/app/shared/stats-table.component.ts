import { Component, Input, OnChanges, ViewEncapsulation } from '@angular/core';

type Value = number | string;
type Column<T> = [string, keyof T | ((row: T) => Value)];

function compare(a: unknown, b: unknown) {
  if (typeof a == 'number' && typeof b == 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b), undefined, {numeric: true});
}

@Component({
  selector: 'stats-table',
  templateUrl: 'stats-table.component.html',
  styleUrls: ['stats-table.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: false
})
export class StatsTableComponent<T> implements OnChanges {
  @Input() caption: string;
  @Input() rows: T[];
  @Input() columns: Column<T>[];
  @Input() nested = false;
  ordered: T[] = [];
  index = -1;
  descending = false;

  ngOnChanges() {
    if (!this.nested && this.rows.length < 2) {
      this.index = -1;
    }
    this.ordered = this.order(this.rows);
  }

  sort(index: number) {
    if (this.index != index) {
      this.index = index;
      this.descending = false;
    } else if (!this.descending) {
      this.descending = true;
    } else {
      this.index = -1;
    }
    this.ordered = this.order(this.rows);
  }

  private order(rows: T[]) {
    const key = this.columns[this.index]?.[1];
    if (key == null) {
      return rows;
    }
    return this.sorted(rows, row => typeof key == 'function' ? key(row) : row[key]);
  }

  orderChildren<U extends Partial<T>>(rows: U[]) {
    const key = this.columns[this.index]?.[1];
    return key == null || typeof key == 'function' ? rows : this.sorted(rows, row => row[key]);
  }

  private sorted<R>(rows: R[], value: (row: R) => unknown) {
    const missing = (v: unknown) => v == null || (typeof v == 'string' && !v) ||
      (typeof v == 'number' && !Number.isFinite(v));
    return [...rows].sort((a, b) => {
      const left = value(a);
      const right = value(b);
      if (missing(left) || missing(right)) {
        return Number(missing(left)) - Number(missing(right));
      }
      return this.descending ? compare(right, left) : compare(left, right);
    });
  }
}
