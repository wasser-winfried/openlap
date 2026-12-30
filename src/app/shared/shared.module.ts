import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { CarPhotoDirective } from './car-photo.directive';
import { CatalogImportComponent } from './catalog-import.component';
import { CatalogLinksComponent } from './catalog-links.component';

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
    CatalogImportComponent,
    CatalogLinksComponent,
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
    CatalogImportComponent,
    CatalogLinksComponent,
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
    IonicModule,
    CommonModule,
    TranslateModule
  ]
})
export class SharedModule {}
