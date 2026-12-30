import { Component, Input, OnChanges } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { LoggingService } from '../services/logging.service';
import { loadVehicleCatalog } from '../tuning/catalog';
import type { CarMatch, CatalogImport } from '../tuning/catalog-import';
import { vehicleOption } from '../vehicle-codes';
import { pickVehicle } from './vehicle-picker.component';

@Component({
  selector: 'catalog-import',
  templateUrl: 'catalog-import.component.html',
  standalone: false
})
export class CatalogImportComponent implements OnChanges {
  @Input() lookup: CatalogImport;
  @Input() disabled = false;
  index?: Awaited<ReturnType<typeof loadVehicleCatalog>>;

  constructor(private logger: LoggingService, private modal: ModalController, private translate: TranslateService) {}

  async choose(row: CarMatch) {
    const matches = row.matches;
    const {role, data} = await pickVehicle(this.modal, {
      header: 'Use', selected: matches.indexOf(row.selected) + 1,
      choices: [{none: true, label: this.translate.instant('None')}, ...matches.map(car => ({
        label: vehicleOption({name: car.model, ...car}) + ` · ${car.series} · ${car.article || this.translate.instant('Assumed model')}`,
        image: car.photos?.[0], removeWhite: false
      }))]
    });
    if (role == 'confirm' && row.selected != matches[data - 1]) {
      row.selected = matches[data - 1];
      row.replace = false;
    }
  }

  ngOnChanges() {
    if (!this.lookup?.enabled) {
      this.index = undefined;
    }
  }

  async toggle(enabled: boolean) {
    const lookup = this.lookup;
    lookup.enabled = enabled;
    if (!enabled) {
      return;
    }
    lookup.loading = true;
    this.index = undefined;
    try {
      const index = await loadVehicleCatalog(this.logger);
      if (lookup != this.lookup) {
        return;
      }
      this.index = index;
      for (const row of lookup.rows) {
        row.search(index.cars, index.complete);
      }
    } finally {
      lookup.loading = false;
    }
  }

  edit(row: CarMatch, query: string) {
    row.query = query;
    row.search(this.index.cars);
  }
}
