import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { IonicModule } from '@ionic/angular';

import { SharedModule } from '../shared';

import { TuningMenu } from './tuning.menu';
import { TuningComponent } from './tuning.component';
import { GaragePage } from './garage.page';

@NgModule({
  declarations: [
    GaragePage,
    TuningMenu,
    TuningComponent
  ],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RouterModule,
    SharedModule
  ]
})
export class TuningModule {}
