import { Component, Input } from '@angular/core';
import { stores } from '../tuning/catalog';

@Component({
  selector: 'catalog-links',
  templateUrl: 'catalog-links.component.html',
  standalone: false
})
export class CatalogLinksComponent {
  readonly stores = stores;
  term = '';

  @Input() set query(value: string) {
    this.term = encodeURIComponent(value.trim());
  }
}
