import { Component, Input, OnChanges } from '@angular/core';
import { LoggingService } from '../services/logging.service';
import { loadVehicleCatalog } from '../tuning/catalog';
import type { CarMatch, CatalogImport } from '../tuning/catalog-import';

@Component({
  selector: 'catalog-import',
  templateUrl: 'catalog-import.component.html',
  standalone: false
})
export class CatalogImportComponent implements OnChanges {
  @Input() lookup: CatalogImport;
  @Input() disabled = false;
  index?: Awaited<ReturnType<typeof loadVehicleCatalog>>;

  constructor(private logger: LoggingService) {}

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
