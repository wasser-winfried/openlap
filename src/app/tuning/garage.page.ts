import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AppSettings, defaultTuning, TuningSettings, Vehicle } from '../app-settings';
import { GarageService, I18nAlertService, I18nToastService, LoggingService } from '../services';
import { RaceHistoryService, RaceRecord } from '../rms/race-history.service';
import { carImage } from './car-image';
import { catalog, mergeProducts, Product, searchProducts } from './catalog';
import { vehicleHistory } from './vehicle-history';
import { vehicleCode, vehicleCodeLength, vehicleCodes } from '../vehicle-codes';

@Component({
  templateUrl: 'garage.page.html',
  styleUrls: ['../shared/profile-tiles.scss'],
  standalone: false
})
export class GaragePage {
  readonly tabs = ['Details', 'Tuning', 'Controllers', 'History'];
  tab = this.route.snapshot.data['tab'] || 'Details';
  tuning: TuningSettings;
  private pending = Promise.resolve(true);
  get profiles() {
    return this.tuning.profiles;
  }
  selected = '';
  readonly codeLength = vehicleCodeLength;
  private usedCodes = new Set<string>();
  editing = false;
  draft: Vehicle;
  history: ReturnType<typeof vehicleHistory>;
  readonly lastSent = (run: {setup?: Partial<Vehicle['values']>}) =>
    run.setup && [run.setup.speed, run.setup.brake, run.setup.fuel].map(value => value ?? '—').join(' / ');
  private records: RaceRecord[];
  readonly controllers = [0, 1, 2, 3, 4, 5];
  readonly fields = [
    {key: 'manufacturer', label: 'Manufacturer'}, {key: 'model', label: 'Model'},
    {key: 'team', label: 'Team or driver'}, {key: 'racingNumber', label: 'Racing number'},
    {key: 'scale', label: 'Scale'}, {key: 'article', label: 'Article number'},
    {key: 'ean', label: 'EAN'}, {key: 'decoder', label: 'Decoder'}
  ] as const;
  scale: '132' | '124' = '132';
  query = '';
  private catalogs = new Map<string, {cars: Product[], fallback: boolean}>();
  fallback = false;
  matches: Product[];
  busy = false;

  constructor(public garage: GarageService, private route: ActivatedRoute, private settings: AppSettings,
    private races: RaceHistoryService, private logger: LoggingService, private toast: I18nToastService,
    private alert: I18nAlertService) {}

  async ionViewWillEnter() {
    await this.pending;
    const [tuning, records] = await Promise.all([firstValueFrom(this.settings.getTuning()),
      this.races.list().catch(error => {
        this.logger.error('Loading vehicle history', error);
        this.toast.showLongCenter('Could not load history');
        return undefined;
      })]);
    this.tuning = {...tuning};
    this.records = records;
    const linked = this.find(this.route.snapshot.queryParamMap.get('car'));
    this.editing = !!linked;
    this.select(linked || this.find(this.selected) || this.profiles[0]);
  }

  edit(profile?: Vehicle) {
    this.select(profile);
    this.editing = true;
  }

  overview() {
    this.tab = 'Details';
    this.select(this.find(this.selected) || this.profiles[0]);
    this.editing = false;
  }

  select(profile?: Vehicle) {
    this.selected = profile?.name || '';
    this.usedCodes = new Set(this.profiles.filter(car => car.name != this.selected).map(car => car.code));
    this.draft = profile ? {...profile} : {name: '', values: defaultTuning(this.tuning)};
    this.scale = profile?.series == 'DIGITAL 124' ? '124' : '132';
    this.history = this.records && vehicleHistory(this.records, this.selected);
    this.matches = undefined;
  }

  find(name: string) {
    return this.profiles.find(p => p.name == name);
  }

  sourceName(url: string) {
    return new URL(url).hostname.replace(/^www\./, '');
  }

  private async localCatalog(scale: string): Promise<Product[]> {
    const response = await fetch(`assets/digital-${scale}.json`);
    if (!response.ok) {
      throw new Error(`Local catalog: ${response.status}`);
    }
    return response.json();
  }

  get automaticCode() {
    return this.draft.model?.trim() || this.draft.name.trim() ? vehicleCode(this.draft, this.usedCodes) : '';
  }

  get code() {
    return this.draft.code?.trim().toUpperCase().slice(0, this.codeLength) || this.automaticCode;
  }

  get codeTaken() {
    return this.usedCodes.has(this.code);
  }

  get validName() {
    const name = this.draft.name.trim();
    return !!name && (this.selected ? name == this.selected : !this.find(name));
  }

  get valid() {
    return this.validName && !this.codeTaken;
  }

  private persist(change: Partial<TuningSettings>) {
    this.pending = this.pending.then(async () => {
      const latest = await firstValueFrom(this.settings.getTuning());
      await this.settings.setTuning({...latest, ...change});
      Object.assign(this.tuning, change);
      return true;
    }).catch(error => {
      this.logger.error('Saving garage', error);
      this.toast.showLongCenter('Could not save settings');
      return false;
    });
    return this.pending;
  }

  stage(change: Omit<TuningSettings, 'profiles'>) {
    this.persist(change);
  }

  async save(setup?: Pick<Vehicle, 'name' | 'values'>) {
    this.busy = true;
    try {
      await this.pending;
      if (!setup && !this.selected) {
        this.draft.values = defaultTuning(this.tuning);
      }
      const car = setup ? vehicleCodes([{...this.find(setup.name), ...setup}], this.profiles)[0] : {
        ...this.draft, name: this.draft.name.trim(), code: this.code
      };
      const profiles = [...this.profiles.filter(p => p.name != car.name), car];
      if (!await this.persist({profiles})) {
        return;
      }
      // Saving a setup must not commit or discard edits on the Details tab.
      const draft = setup && this.draft.name.trim() == car.name ? this.draft : car;
      this.select({...draft, name: car.name, values: car.values});
      if (!setup) {
        this.editing = false;
      }
      this.toast.showShortCenter('Saved');
    } finally {
      this.busy = false;
    }
  }

  deleteProfile() {
    const name = this.selected;
    this.alert.show({
      header: 'Delete', message: name,
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: async () => {
        if (!await this.persist({profiles: this.profiles.filter(p => p.name != name)})) {
          return;
        }
        this.garage.confirmed = this.garage.confirmed.map(car => car == name ? '' : car);
        this.overview();
      }}]
    });
  }

  async search() {
    this.busy = true;
    this.matches = undefined;
    try {
      const scale = this.scale;
      let index = this.catalogs.get(scale);
      if (!index) {
        const [live, local] = await Promise.allSettled([catalog(scale), this.localCatalog(scale)]);
        const products: Product[] = [];
        for (const result of [live, local]) {
          if (result.status == 'fulfilled') {
            products.push(...result.value);
          } else {
            this.logger.warn('Catalog source unavailable', result.reason);
          }
        }
        if (!products.length) {
          throw new Error('No catalog entries available');
        }
        index = {cars: mergeProducts(products), fallback: live.status == 'rejected' || !live.value.length};
        if (local.status == 'fulfilled') {
          this.catalogs.set(scale, index);
        } else {
          this.toast.showLongCenter('Local catalog unavailable');
        }
      }
      this.fallback = index.fallback;
      this.matches = searchProducts(index.cars, this.query);
    } catch (error) {
      this.logger.error('Searching Carrera catalog', error);
      this.toast.showLongCenter('Catalog unavailable');
    } finally {
      this.busy = false;
    }
  }

  async importProduct(product: Product) {
    Object.assign(this.draft, {ean: undefined, sources: undefined, photos: undefined}, product);
    if (!this.selected) {
      this.draft.name = product.model;
    }
    this.matches = undefined;
    if (product.photos?.length) {
      await this.picture(product.photos);
    }
  }

  nextPreview(image: HTMLImageElement, photos: string[]) {
    const next = photos[photos.indexOf(image.src) + 1];
    if (next && next != image.src) {
      image.src = next;
    } else {
      image.hidden = true;
    }
  }

  private async catalogImage(photos: string[]) {
    for (const url of photos) {
      try {
        if (!url.startsWith('https://cdn.shopify.com/')) {
          // Retailers allow display but not cross-origin canvas access.
          const image = new Image();
          image.referrerPolicy = 'no-referrer';
          image.src = url;
          await image.decode();
          return url;
        }
        const response = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(15000)});
        if (!response.ok) {
          throw new Error(`Car image: ${response.status}`);
        }
        return await carImage(await response.blob());
      } catch (error) {
        this.logger.warn('Catalog image unavailable', this.sourceName(url), error);
      }
    }
    throw new Error('No usable catalog image');
  }

  async picture(source: string[] | HTMLInputElement) {
    const draft = this.draft;
    this.busy = true;
    try {
      if (Array.isArray(source)) {
        draft.image = await this.catalogImage(source);
      } else {
        const file = source.files?.[0];
        source.value = '';
        if (file) {
          draft.image = await carImage(file);
        }
      }
    } catch (error) {
      this.logger.error('Loading car image', error);
      this.toast.showLongCenter('Could not load image');
    } finally {
      this.busy = false;
    }
  }
}
