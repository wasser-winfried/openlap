import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';

import { softyRoyalPreviewUrl } from '../rms/softyroyal';
import { Track, trackPlanner } from '../services/tracks.service';
import { pickList } from './list-picker.component';

type FilterItem = {name: string, code?: string, archived?: boolean, removeWhite?: boolean} &
  Pick<Track, 'image' | 'planner' | 'slotForgePlan' | 'softyRoyalId'>;

@Component({
  selector: 'filter-select',
  templateUrl: 'filter-select.component.html',
  styleUrls: ['filter-select.component.scss'],
  standalone: false
})
export class FilterSelectComponent<T extends FilterItem> {
  @Input() label: string;
  @Input() placeholder = '';
  @Input() noneLabel?: string;
  @Input() items: T[] = [];
  @Input() itemKey?: keyof T;
  @Input() value: unknown;
  @Input() values?: unknown[];
  @Input() disabled = false;
  @Input() format?: (item: T) => string;
  @Input() pictures?: 'track' | 'vehicle';
  @Output() selectionChange = new EventEmitter<T | undefined>();
  @Output() multipleChange = new EventEmitter<T[]>();
  opening = false;

  constructor(private modal: ModalController, private translate: TranslateService) {}

  private key(item: T) {
    return this.itemKey ? item[this.itemKey] : item;
  }

  private text(item?: T) {
    if (!item) {
      return this.noneLabel;
    }
    return this.format ? this.format(item) : [item.code, item.name,
      item.archived && this.translate.instant('Archived')].filter(Boolean).join(' · ');
  }

  get summary() {
    if (this.values) {
      return this.items.filter(item => this.values.includes(this.key(item))).map(item => this.text(item)).join(', ');
    }
    const item = this.items.find(item => this.key(item) == this.value);
    return item ? this.text(item) : this.value == '' ? this.noneLabel : this.placeholder;
  }

  private choice(item?: T) {
    const label = this.text(item);
    if (!item || !this.pictures) {
      return {label};
    }
    if (this.pictures == 'track') {
      const image = item.image || (trackPlanner(item) == 'softyroyal' ? softyRoyalPreviewUrl(item.softyRoyalId) : undefined);
      return {label: item.code ? `${item.code}\n${item.name}` : label, image,
        removeWhite: !!item.image, trimEmpty: !!item.image, softenEdges: false, removeShadow: false};
    }
    return {label: item.code ? `${item.code}\n${item.name}` : label, image: item.image, removeWhite: item.removeWhite};
  }

  async open() {
    this.opening = true;
    try {
      const items = this.noneLabel ? [undefined, ...this.items] : this.items;
      const options = {header: this.label, choices: items.map(item => this.choice(item))};
      if (this.values) {
        const selected = items.flatMap((item, i) => item && this.values.includes(this.key(item)) ? [i] : []);
        const {role, data} = await pickList(this.modal, {...options, selected});
        if (role == 'confirm') {
          this.multipleChange.emit(data.map(i => items[i]));
        }
      } else {
        const selected = items.findIndex(item => item ? this.key(item) == this.value : this.value == '');
        const {role, data} = await pickList(this.modal, {...options, selected});
        if (role == 'confirm' && data != selected) {
          this.selectionChange.emit(items[data]);
        }
      }
    } finally {
      this.opening = false;
    }
  }
}
