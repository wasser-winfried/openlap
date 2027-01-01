import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ModalController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';

import { AppSettings, defaultTuning, Tuning, TuningSettings, Vehicle } from '../app-settings';
import { GarageService, I18nAlertService, I18nToastService, LoggingService, TracksService } from '../services';
import { RaceHistoryService, RaceRecord } from '../rms/race-history.service';
import { carImage } from './car-image';
import { fromCU, toCU } from './controller-tuning';
import { loadVehicleCatalog, matchingDetails, Product, requestedNumber, searchProducts } from './catalog';
import { vehicleHistory } from './vehicle-history';
import { vehicleCode, vehicleCodeLength, vehicleDetails, vehicleName, vehicleOption } from '../vehicle-codes';
import { pickVehicle } from '../shared/vehicle-picker.component';

@Component({
  templateUrl: 'garage.page.html',
  styleUrls: ['../shared/profile-tiles.scss', 'garage.page.scss'],
  standalone: false
})
export class GaragePage {
  readonly vehicleDetails = vehicleDetails;

  tileDetails(car: Vehicle) {
    const model = car.model || '';
    const number = car.racingNumber?.trim().replace(/^#\s*/, '');
    const team = car.team?.trim();
    return vehicleDetails({
      racingNumber: requestedNumber(model) == number ? undefined : number,
      team: team && !model.toLowerCase().includes(team.toLowerCase()) ? team : undefined
    });
  }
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
  private customName = false;
  editing = false;
  draft: Vehicle;
  history: ReturnType<typeof vehicleHistory>;
  readonly lastSent = (run: {setup?: Partial<Vehicle['values']>}) =>
    run.setup && [run.setup.speed, run.setup.brake, run.setup.fuel].map(value => value ?? '—').join(' / ');
  private records: RaceRecord[];
  readonly controllers = [0, 1, 2, 3, 4, 5];
  readonly tuningFields = [{key: 'speed', label: 'Speed'}, {key: 'brake', label: 'Brake'}, {key: 'fuel', label: 'Fuel'}] as const;
  readonly options = this.settings.getOptions();
  tuningType: keyof Tuning = 'speed';
  readonly fields = [
    {key: 'manufacturer', label: 'Manufacturer'}, {key: 'model', label: 'Model'},
    {key: 'team', label: 'Team or driver'}, {key: 'racingNumber', label: 'Racing number'},
    {key: 'scale', label: 'Scale'}, {key: 'article', label: 'Article number'},
    {key: 'ean', label: 'EAN'}, {key: 'decoder', label: 'Decoder'}
  ] as const;
  query = '';
  index?: Awaited<ReturnType<typeof loadVehicleCatalog>>;
  matches: Product[];
  busy = false;

  constructor(public garage: GarageService, private route: ActivatedRoute, private settings: AppSettings,
    private races: RaceHistoryService, private logger: LoggingService, private toast: I18nToastService,
    private alert: I18nAlertService, private modal: ModalController, public tracks: TracksService) {}

  async chooseProfile() {
    const profiles = this.profiles;
    const {role, data} = await pickVehicle(this.modal, {
      header: 'Car profile', selected: profiles.findIndex(car => car.code == this.selected),
      choices: profiles.map(car => ({label: vehicleOption(car), image: car.image, removeWhite: car.removeWhite}))
    });
    if (role == 'confirm' && profiles[data].code != this.selected) {
      this.select(profiles[data]);
    }
  }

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
    this.selected = profile?.code || '';
    this.customName = !!profile;
    this.usedCodes = new Set([...this.profiles.filter(car => car.code != this.selected).map(car => car.code),
      ...this.tuning.retiredCodes ?? []]);
    this.draft = profile ? {...profile, values: {...profile.values}} : {name: '', values: defaultTuning(this.tuning)};
    this.history = this.records && vehicleHistory(this.records, this.selected);
    this.matches = undefined;
  }

  savedTuningLevel(trackId?: string) {
    return (trackId ? this.draft.trackTuning?.[trackId] : this.draft.values)?.[this.tuningType];
  }

  displayedTuningLevel(trackId: string, cuMode: boolean) {
    const value = this.savedTuningLevel(trackId) ?? this.draft.values[this.tuningType];
    return value != null && cuMode ? toCU[this.tuningType][value] : value;
  }

  setTuningLevel(trackId: string, level: unknown, cuMode: boolean) {
    if (level !== null && (typeof level != 'number' || !Number.isInteger(level) ||
        level < (cuMode ? 1 : 0) || level > (cuMode ? 10 : 15))) {
      this.logger.error('Invalid tuning level', level);
      return;
    }
    const key = this.tuningType;
    const value = typeof level == 'number' ? (cuMode ? fromCU[key][level] : level) : null;
    if (!trackId) {
      this.draft.values[key] = value;
      return;
    }
    const values = {...(this.draft.trackTuning?.[trackId] ?? {speed: null, brake: null, fuel: null}), [key]: value};
    const overrides = {...this.draft.trackTuning};
    if (Object.values(values).some(level => level != null)) {
      overrides[trackId] = values;
    } else {
      delete overrides[trackId];
    }
    this.draft.trackTuning = Object.keys(overrides).length ? overrides : undefined;
  }

  find(code: string) {
    return this.profiles.find(p => p.code == code);
  }

  changeName(name: string) {
    this.draft.name = name || '';
    this.customName = !!this.draft.name.trim();
  }

  suggestName() {
    if (!this.customName && !this.selected) {
      this.draft.name = vehicleName(this.draft);
    }
  }

  sourceName(url: string) {
    return new URL(url).hostname.replace(/^www\./, '');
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
    return !!name && (this.selected ? name == this.find(this.selected)?.name :
      !this.profiles.some(car => car.name.toLowerCase() == name.toLowerCase()));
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

  async save(setup?: Pick<Vehicle, 'code' | 'values'>) {
    this.busy = true;
    try {
      await this.pending;
      if (setup) {
        this.tuning = await firstValueFrom(this.settings.getTuning());
        if (!this.find(setup.code)) {
          this.toast.showShortCenter('Select or save a car profile');
          return;
        }
      }
      const car = setup ? {...this.find(setup.code), ...setup} : {
        ...this.draft, name: this.draft.name.trim(), code: this.selected || this.code
      };
      const profiles = [...this.profiles.filter(p => p.code != car.code), car];
      if (!await this.persist({profiles})) {
        return;
      }
      // Saving a setup must not commit or discard edits on the Details tab.
      const draft = setup && this.selected == car.code ? this.draft : car;
      this.select({...draft, name: car.name, values: car.values});
      if (!setup) {
        this.editing = this.tab == 'Tuning';
      }
      this.toast.showShortCenter('Saved');
    } finally {
      this.busy = false;
    }
  }

  deleteProfile() {
    const code = this.selected;
    this.alert.show({
      header: 'Delete', message: this.draft.name,
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: async () => {
        if (!await this.persist({profiles: this.profiles.filter(p => p.code != code),
          retiredCodes: [...this.tuning.retiredCodes ?? [], code]})) {
          return;
        }
        this.garage.confirmed = this.garage.confirmed.map(car => car == code ? '' : car);
        this.overview();
      }}]
    });
  }

  async search() {
    this.busy = true;
    this.matches = undefined;
    try {
      if (!this.index?.complete) {
        this.index = await loadVehicleCatalog(this.logger);
      }
      this.matches = searchProducts(this.index.cars, this.query);
    } catch (error) {
      this.logger.error('Searching vehicle catalog', error);
      this.toast.showLongCenter('Catalog unavailable');
    } finally {
      this.busy = false;
    }
  }

  get similar() {
    const number = requestedNumber(this.query);
    return number && this.matches?.length && this.matches[0].racingNumber != number;
  }

  async importProduct(product: Product) {
    const details = matchingDetails(product, requestedNumber(this.query));
    Object.assign(this.draft, {ean: undefined, article: undefined, team: undefined, racingNumber: undefined,
      sources: undefined, photos: undefined}, details);
    this.suggestName();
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
