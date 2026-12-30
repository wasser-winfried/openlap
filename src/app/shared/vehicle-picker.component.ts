import { Component, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular';

interface VehicleChoice {
  label: string;
  none?: boolean;
  image?: string;
  removeWhite?: boolean;
}

interface PickerOptions {
  header: string;
  subHeader?: string;
  choices: VehicleChoice[];
  selected: number;
  allowNew?: boolean;
}

@Component({
  templateUrl: 'vehicle-picker.component.html',
  styleUrls: ['vehicle-picker.component.scss'],
  standalone: false
})
export class VehiclePickerComponent implements OnInit {
  @Input() options: PickerOptions;
  choices: (VehicleChoice & {index: number, name: string})[];

  constructor(private modalCtrl: ModalController) {}

  ngOnInit() {
    this.choices = this.options.choices.map((choice, index) => ({
      ...choice, index, name: choice.none ? '' : choice.label
    }));
  }

  dismiss(role: string) {
    this.modalCtrl.dismiss(this.options.selected, role);
  }
}

export async function pickVehicle(modal: ModalController, options: PickerOptions) {
  const picker = await modal.create({
    component: VehiclePickerComponent, componentProps: {options}, cssClass: 'vehicle-picker',
    htmlAttributes: {'aria-labelledby': 'vehicle-picker-title'}
  });
  picker.style.setProperty('--choice-height', `${options.choices.length * 4}rem`);
  await picker.present();
  return picker.onDidDismiss<number>();
}
