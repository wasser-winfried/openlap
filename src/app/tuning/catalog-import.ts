import type { Vehicle } from '../app-settings';
import type { ProfileConflict } from '../settings/profile-transfer';
import { vehicleCodes } from '../vehicle-codes';
import { matchingDetails, Product, requestedNumber, searchProducts } from './catalog';

const specifications = ['manufacturer', 'model', 'article', 'ean', 'series', 'scale', 'team', 'racingNumber'] as const;

function article(value: string) {
  return value?.trim().replace(/^(\d{5})$/, '200$1');
}

export class CarMatch {
  query: string;
  matches: Product[] = [];
  selected?: Product;
  replace = false;
  readonly number: string;

  constructor(readonly car: Vehicle, readonly conflict?: ProfileConflict, readonly existingCode?: string) {
    this.number = car.racingNumber || requestedNumber(car.name) || requestedNumber(car.model ?? '');
    this.query = car.article || car.ean || [car.model || car.name,
      this.number && !requestedNumber(car.model || car.name) ? '#' + this.number : '', car.team].join(' ').trim();
  }

  get similar() {
    const number = this.number || requestedNumber(this.query);
    return !!number && this.matches.length > 0 && !this.matches.some(p => p.racingNumber == number);
  }

  search(products: Product[], automatic = false) {
    const car = this.car;
    this.replace = false;
    this.selected = undefined;
    if (automatic && (car.article || car.ean)) {
      this.matches = products.filter(p => (!car.article || article(p.article) == article(car.article)) &&
        (!car.ean || p.ean == car.ean));
    } else {
      this.matches = /[\p{L}\p{N}]/u.test(this.query) ? searchProducts(products, this.query) : [];
    }
    if (!automatic) {
      return;
    }
    this.matches = this.matches.filter(p => (!car.series || car.series == p.series) &&
      (!car.scale || car.scale == p.scale));
    if (this.matches.length == 1 && !this.similar) {
      this.selected = this.matches[0];
    }
  }

  get merged(): Vehicle {
    const result = {...this.car};
    if (!this.selected) {
      return result;
    }
    const product = matchingDetails(this.selected, this.number || requestedNumber(this.query));
    for (const key of specifications) {
      if (product[key] && (this.replace || !result[key]?.trim())) {
        result[key] = product[key];
      }
    }
    for (const key of ['photos', 'sources'] as const) {
      if (product[key]?.length) {
        result[key] = [...new Set([...(result[key] ?? []), ...product[key]])];
      }
    }
    if (!result.image && product.photos?.length) {
      result.image = product.photos[0];
    }
    return result;
  }
}

export class CatalogImport {
  enabled = false;
  loading = false;
  readonly rows: CarMatch[];

  constructor(cars: Vehicle[], conflicts: ProfileConflict[], local: Vehicle[]) {
    const choices = new Map(conflicts.filter(c => c.label == 'Car').map(c => [c.detail, c]));
    const codes = new Map(local.map(car => [car.name, car.code]));
    this.rows = cars.map(car => new CarMatch(car, choices.get(car.name), codes.get(car.name)));
  }

  get chosen() {
    return this.enabled ? this.rows.filter(row => row.selected && row.conflict?.choice != 'local') : [];
  }

  apply(cars: Vehicle[]) {
    if (this.loading) {
      throw new Error('Catalog search in progress');
    }
    const chosen = this.chosen;
    if (!chosen.length) {
      return cars;
    }
    const byName = new Map(cars.map(car => [car.name, car]));
    for (const row of chosen) {
      const merged = row.merged;
      const current = byName.get(merged.name);
      const code = row.car.code || row.existingCode ? current?.code : undefined;
      byName.set(merged.name, {...merged, code, values: current?.values ?? merged.values});
    }
    return vehicleCodes([...byName.values()]);
  }
}
