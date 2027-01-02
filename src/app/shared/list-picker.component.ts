import { Component, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular';

interface ListChoice {
  label: string;
  none?: boolean;
  image?: string;
  removeWhite?: boolean;
  softenEdges?: boolean;
  removeShadow?: boolean;
  trimEmpty?: boolean;
}

interface PickerOptions<T extends number | number[]> {
  header: string;
  subHeader?: string;
  choices: ListChoice[];
  selected: T;
  allowNew?: boolean;
  required?: boolean;
  sort?: boolean;
}

function searchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

@Component({
  templateUrl: 'list-picker.component.html',
  styleUrls: ['list-picker.component.scss'],
  standalone: false
})
export class ListPickerComponent implements OnInit {
  @Input() options: PickerOptions<number | number[]>;
  choices: (ListChoice & {index: number, name: string, search: string})[];
  filtered: ListPickerComponent['choices'];
  multiple = false;
  hasImages = false;
  selected = -1;
  checked = new Set<number>();

  constructor(private modalCtrl: ModalController) {}

  ngOnInit() {
    this.choices = this.options.choices.map((choice, index) => ({
      ...choice, index, name: choice.none ? '' : choice.label, search: searchText(choice.label)
    }));
    this.multiple = Array.isArray(this.options.selected);
    this.hasImages = this.choices.some(choice => !!choice.image);
    if (Array.isArray(this.options.selected)) {
      this.checked = new Set(this.options.selected);
    } else {
      this.selected = this.options.selected;
    }
    this.filter('');
  }

  filter(query: string) {
    const words = searchText(query || '').trim().split(/\s+/);
    this.filtered = this.choices.filter(choice => words.every(word => choice.search.includes(word)));
  }

  check(index: number, checked: boolean) {
    if (checked) {
      this.checked.add(index);
    } else {
      this.checked.delete(index);
    }
  }

  dismiss(role: string) {
    this.modalCtrl.dismiss(this.multiple ? [...this.checked] : this.selected, role);
  }
}

export async function pickList<T extends number | number[]>(modal: ModalController, options: PickerOptions<T>) {
  const picker = await modal.create({
    component: ListPickerComponent, componentProps: {options}, cssClass: 'list-picker',
    backdropDismiss: !options.required, canDismiss: (_data, role) => Promise.resolve(!options.required || role == 'confirm' || role == 'new'),
    htmlAttributes: {'aria-labelledby': 'list-picker-title'}
  });
  picker.style.setProperty('--choice-height', `${options.choices.length * 4}rem`);
  await picker.present();
  return picker.onDidDismiss<T>();
}

export function pickVehicle(modal: ModalController, options: PickerOptions<number>) {
  return pickList(modal, {...options, sort: true});
}
