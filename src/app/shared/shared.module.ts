import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { CarPhotoDirective } from './car-photo.directive';
import { PhotoPreviewDirective } from './photo-preview.directive';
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
import { ListPickerComponent } from './list-picker.component';
import { FilterSelectComponent } from './filter-select.component';

@NgModule({
  declarations: [
    ListPickerComponent,
    FilterSelectComponent,
    CarPhotoDirective,
    PhotoPreviewDirective,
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
    FilterSelectComponent,
    CarPhotoDirective,
    PhotoPreviewDirective,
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
