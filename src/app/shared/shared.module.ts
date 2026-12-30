import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CarPhotoDirective } from './car-photo.directive';

import { TranslateModule } from '@ngx-translate/core';

import { CheckerboardComponent } from './checkerboard.component';
import { GaugeComponent } from './gauge.component';
import { OutlineComponent } from './outline.component';
import { SortTilesPipe } from './sort-tiles.pipe';
import { TargetDirective } from './target.directive';
import { TimePipe } from './time.pipe';
import { StatsTableComponent } from './stats-table.component';

@NgModule({
  declarations: [
    CarPhotoDirective,
    CheckerboardComponent,
    GaugeComponent,
    OutlineComponent,
    SortTilesPipe,
    TargetDirective,
    StatsTableComponent,
    TimePipe
  ],
  exports: [
    CarPhotoDirective,
    CheckerboardComponent,
    GaugeComponent,
    OutlineComponent,
    SortTilesPipe,
    TargetDirective,
    StatsTableComponent,
    TimePipe,
    TranslateModule
  ],
  imports: [
    CommonModule,
    TranslateModule
  ]
})
export class SharedModule {}
