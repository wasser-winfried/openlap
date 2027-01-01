import { formatDate } from '@angular/common';
import { Component } from '@angular/core';
import { ModalController, NavController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { combineLatest, firstValueFrom, Subscription } from 'rxjs';

import { AppService, I18nAlertService, I18nToastService, LoggingService } from '../services';
import { AppSettings, RaceOptions } from '../app-settings';
import { DriverDirectory } from '../driver-directory';
import { describeProfile } from '../tuning/car-image';
import { championshipCodes, championshipStartDates } from './championship-codes';
import { Championship, ChampionshipEvent, defaultPoints, EventSetup, eventStandings, eventStartOrder, EventResult, newId,
  qualifyingOrder, raceSummary, RaceTemplate, seasonStandings } from './championship';
import { championshipStatistics } from './championship-statistics';
import { RaceBreakService } from './race-break.service';
import type { previewImport } from './championship-transfer';
import { RaceHistoryService, RaceRecord } from './race-history.service';
import { lapTimes } from './race-results';
import { RaceSettingsComponent } from './race-settings.component';
import { nextEventSetup, nextHeat, previousEventGrid, rotationSize } from './rotation';

const tileStatus = {
  active: {label: 'Active', color: 'success'},
  paused: {label: 'Paused', color: 'warning'},
  final: {label: 'Completed', color: 'medium'}
};

@Component({
  templateUrl: 'championships.page.html',
  styleUrls: ['../shared/profile-tiles.scss', 'championships.page.scss'],
  standalone: false
})
export class ChampionshipsPage {
  championships: Championship[];
  tiles: {name: string, code?: string, series: Championship, status?: typeof tileStatus.active,
    active?: ChampionshipEvent, drivers: number, races: number}[] = [];
  codes = new Map<string, string>();
  championship: Championship;
  event: ChampionshipEvent;
  standings: ReturnType<typeof seasonStandings> = [];
  statistics: ReturnType<typeof championshipStatistics> = [];
  results: EventResult[] = [];
  qualifying: ReturnType<typeof qualifyingOrder> = [];
  qualifyingRuns: {record: RaceRecord, laps: ReturnType<typeof lapTimes>, demo: boolean}[] = [];
  startOrder: string[] = [];
  readonly place = (row: EventResult) => row.position || null;
  readonly finishTime = (row: EventResult) => row.position ? row.time : null;
  readonly bestLap = (row: EventResult) => row.position ? row.best : null;
  races: ReturnType<typeof raceSummary>[] = [];
  upcoming: RaceOptions[] = [];
  automaticTarget?: number;
  targetInput?: number;
  bestN: number;
  fastestLapPoints = 1;
  penaltySeconds?: number;
  points = [...defaultPoints];
  readonly pointIndex = (index: number) => index;
  preview: ReturnType<typeof previewImport>;
  includeProfiles = true;
  private previewText: string;
  private previewRecords: RaceRecord[];
  newName = '';
  eventName = '';
  tab = 'Race Events';
  eventTab = 'New';
  eventTabs: {event: ChampionshipEvent, date: string}[] = [];
  readonly eventKey = (_: number, tab: {event: ChampionshipEvent}) => tab.event.id;
  setupMode: 'fixed' | 'flexible' | 'none' = 'fixed';
  setup?: EventSetup;
  busy = false;
  exporting = false;
  creating = false;
  provisional = false;
  private records: RaceRecord[];
  private demoQualifyingRuns: RaceRecord[] = [];
  private directory: DriverDirectory;
  private subscription: Subscription;

  constructor(private history: RaceHistoryService, private app: AppService, private alert: I18nAlertService,
    private logger: LoggingService, private toast: I18nToastService, private translate: TranslateService,
    private modal: ModalController, private settings: AppSettings, private countdown: RaceBreakService,
    private nav: NavController) {}

  ionViewWillEnter() {
    this.subscription?.unsubscribe();
    this.busy = true;
    this.subscription = combineLatest([this.history.championships(), this.history.records,
      this.settings.getDirectory(), this.history.demoQualifyingRuns]).subscribe({
      next: ([championships, records, directory, demoQualifyingRuns]) => {
        this.directory = directory;
        this.records = records;
        this.demoQualifyingRuns = demoQualifyingRuns;
        this.codes = championshipCodes(championships, records);
        this.checkBreak(championships);
        if (this.championships != championships) {
          this.championships = championships;
          this.selectChampionship(championships.find(c => c.id == this.championship?.id));
          this.busy = false;
        } else if (this.championship) {
          this.calculate();
        } else if (!this.creating) {
          this.updateTiles();
        }
      },
      error: error => {
        this.championships = null;
        this.busy = false;
        this.logger.error('Error loading championships', error);
        this.toast.showLongCenter('Could not load history');
      }
    });
  }

  ionViewWillLeave() {
    this.subscription.unsubscribe();
    this.cancelImport();
    this.championship = undefined;
  }

  private async download(championship: Championship, records: RaceRecord[], backup = false,
      format: 'json' | 'csv' = 'json', event?: ChampionshipEvent) {
    const { championshipFile, championshipCsv } = await import('./championship-transfer');
    const date = new Date().toISOString().replace(/[:.]/g, '-');
    const code = this.codes.get(championship.id);
    const title = [code, championship.name, event?.name].filter(Boolean).join('-');
    const name = title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60);
    const series = event ? {...championship, template: undefined, completed: undefined, events: [event]} : championship;
    const file = format == 'csv' ?
      championshipCsv(this.directory.championship(championship), records.map(this.directory.record), event?.id, code) :
      championshipFile(series, records, await this.history.profileState(), code);
    await this.app.exportFile(`${backup ? 'backup-' : ''}${name}-${date}.openlap.${format}`, file);
  }

  async exportChampionship(format: 'json' | 'csv' = 'json', event?: ChampionshipEvent) {
    this.exporting = true;
    try {
      await this.download(this.championship, this.records, false, format, event);
    } catch (error) {
      this.logger.error('Error exporting championship', error);
      await this.toast.showLongCenter('Could not export results');
    } finally {
      this.exporting = false;
    }
  }

  async readFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    input.value = '';
    this.includeProfiles = true;
    return this.prepareImport(file);
  }

  async prepareImport(file?: File) {
    this.busy = true;
    try {
      const { previewImport } = await import('./championship-transfer');
      if (file) {
        this.previewText = await file.text();
      }
      this.previewRecords = this.records;
      this.preview = previewImport(this.previewText, this.championships, this.previewRecords,
        await this.history.profileState(), this.includeProfiles);
    } catch (error) {
      this.cancelImport();
      this.logger.error('Invalid championship import', error);
      await this.toast.showLongCenter('Invalid championship file or conflicting IDs');
    } finally {
      this.busy = false;
    }
  }

  get canImport() {
    return !this.busy && !this.preview.lookup?.loading && this.preview.conflicts.every(c => !!c.choice);
  }

  cancelImport() {
    this.preview = null;
    this.previewRecords = null;
    this.previewText = null;
  }

  readonly describeProfile = describeProfile;

  async confirmImport() {
    if (!this.canImport) {
      return;
    }
    this.busy = true;
    const preview = this.preview;
    const records = this.previewRecords;
    try {
      const {championships, writes, profiles} = preview.commit();
      if (writes.length || Object.keys(profiles?.after ?? {}).length ||
          JSON.stringify(championships) != JSON.stringify(this.championships)) {
        if (preview.local) {
          await this.download(preview.local, records, true);
        }
        await this.history.importChampionship(this.championships, records, championships, writes, profiles, preview.aliases);
      }
      this.championship = preview.target;
      this.ionViewWillEnter();
      await this.toast.showShortCenter('Championship imported');
    } catch (error) {
      this.logger.error('Error importing championship', error);
      this.ionViewWillEnter();
      await this.toast.showLongCenter('Could not import championship');
    } finally {
      this.cancelImport();
    }
  }

  async editTemplate() {
    const template = this.directory.template(this.championship.template);
    const modal = await this.modal.create({
      component: RaceSettingsComponent, cssClass: 'wide-dialog',
      componentProps: {...(template?.options || new RaceOptions('race')), editingTemplate: true, template}
    });
    await modal.present();
    const {data} = await modal.onDidDismiss<RaceTemplate>();
    if (data) {
      this.championship.template = data;
      await this.persist();
    }
  }

  async exportExcel() {
    const championship = this.championship;
    const ids = new Set(championship.events.map(event => event.id));
    const records = this.records.filter(record => ids.has(record.event?.id)).reverse();
    this.exporting = true;
    try {
      const { raceWorkbook } = await import('./race-workbook');
      const file = await raceWorkbook(records.map(this.directory.record), key => this.translate.instant(key),
        this.directory.championship(championship));
      const date = new Date().toISOString().replace(/[:.]/g, '-');
      const code = this.codes.get(championship.id);
      await this.app.exportFile(`openlap-championship-${code ? code + '-' : ''}${date}.xlsx`, file);
    } catch (error) {
      this.logger.error('Error exporting championship', error);
      await this.toast.showLongCenter('Could not export results');
    } finally {
      this.exporting = false;
    }
  }

  private updateTiles() {
    const dates = championshipStartDates(this.championships, this.records);
    const date = ({id}: Championship) => dates.get(id) ?? /^\d{4}-\d{2}-\d{2}(?=T)/.exec(id)?.[0] ?? '';
    const latest = [...this.championships].reverse().reduce<Championship>((newest, series) =>
      !newest || date(series) > date(newest) ? series : newest, undefined);
    const results = new Map<string, {races: number, drivers: Set<string>}>();
    for (const {event, options, results: items} of this.records) {
      if (options.mode != 'race' || !event) {
        continue;
      }
      const stats = results.get(event.id) ?? {races: 0, drivers: new Set<string>()};
      stats.races++;
      items.filter(item => item.id < 6).forEach(({driver}) => {
        stats.drivers.add(this.directory.resultName(driver.name, driver.profileId)?.trim() ?? '');
      });
      results.set(event.id, stats);
    }
    this.tiles = this.championships.map(series => {
      const active = series.events.find(event => event.state == 'active');
      const status = series.completed ? tileStatus.final : active ? tileStatus.active :
        series.completed == false || series == latest || series.events.some(event => event.state == 'paused') ? tileStatus.paused :
        series.events.length ? tileStatus.final : undefined;
      const drivers = new Set<string>();
      let races = 0;
      for (const event of series.events) {
        const stats = results.get(event.id);
        races += stats?.races ?? 0;
        stats?.drivers.forEach(name => drivers.add(name));
        event.classification?.forEach(({driver}) => drivers.add(this.directory.name(driver)));
      }
      drivers.delete('');
      return {name: series.name, code: this.codes.get(series.id), series, active, status, drivers: drivers.size, races};
    });
  }

  selectChampionship(championship?: Championship) {
    this.championship = championship;
    this.creating = false;
    this.fastestLapPoints = championship ? championship.fastestLapPoints ?? 0 : 1;
    this.bestN = championship?.bestN ?? 3;
    this.points = [...(championship?.points || defaultPoints)];
    this.penaltySeconds = championship?.penaltyMs == null ? undefined : championship.penaltyMs / 1000;
    this.newName = '';
    this.eventName = '';
    if (championship) {
      const events = championship.events;
      this.event = events.find(event => event.id == this.event?.id) ||
        events.find(event => event.state == 'active') || events[events.length - 1];
      this.tab = championship.completed ? 'Details' : 'Race Events';
      this.eventTab = this.event ? 'event:' + this.event.id : 'New';
      this.calculate();
    } else {
      this.event = undefined;
      this.updateTiles();
    }
  }

  selectEventTab(tab: string) {
    this.eventTab = tab;
    if (tab.startsWith('event:')) {
      this.event = this.championship.events.find(entry => 'event:' + entry.id == tab);
      this.calculate();
    }
  }

  deleteChampionship() {
    const series = this.championship;
    this.alert.show({
      header: 'Delete championship', subHeader: series.name,
      message: 'Race Events will be deleted. Saved races will remain in Race history.',
      buttons: [{text: 'Cancel', role: 'cancel'}, {
        text: 'Delete', role: 'destructive', handler: async () => {
          this.busy = true;
          try {
            const remaining = this.championships.filter(c => c.id != series.id);
            await this.history.saveChampionships(remaining);
            this.championships = remaining;
            this.checkBreak(remaining);
            this.selectChampionship();
          } catch (error) {
            this.logger.error('Deleting championship', error);
            await this.toast.showLongCenter('Could not save results');
          } finally {
            this.busy = false;
          }
        }
      }]
    });
  }

  deleteEvent() {
    const series = this.championship;
    const event = this.event;
    this.alert.show({
      header: 'Delete Race Event', subHeader: event.name,
      message: 'Saved races and qualifying runs will remain in Race history.',
      buttons: [{text: 'Cancel', role: 'cancel'}, {
        text: 'Delete', role: 'destructive', handler: async () => {
          this.busy = true;
          try {
            await this.history.deleteEvent(series.id, event.id);
            this.championships = await this.history.championships();
            this.checkBreak(this.championships);
            this.selectChampionship(this.championships.find(entry => entry.id == series.id));
            if (this.championship && (!this.championship.completed || this.event)) {
              this.tab = 'Race Events';
            }
          } catch (error) {
            this.logger.error('Deleting Race Event', error);
            await this.toast.showLongCenter('Could not save results');
          } finally {
            this.busy = false;
          }
        }
      }]
    });
  }

  calculate() {
    this.setup = this.directory.template(this.event?.setup);
    this.results = [];
    this.races = [];
    this.qualifying = [];
    this.qualifyingRuns = [];
    this.startOrder = [];
    this.upcoming = [];
    this.targetInput = this.event?.raceTarget;
    this.automaticTarget = rotationSize(this.setup?.options);
    this.provisional = false;
    this.eventTabs = [];
    const events = this.directory.championship(this.championship).events.map(event => {
      const sessions = this.records.filter(record => record.event?.id == event.id).map(this.directory.record);
      const heats = sessions.filter(record => record.options.mode == 'race');
      const date = event.setup?.date || (heats.length ? formatDate(heats[heats.length - 1].startedAt, 'yyyy-MM-dd', 'en') : '');
      this.eventTabs.push({event, date});
      const results = eventStandings(event, heats, this.championship.points, this.championship.fastestLapPoints);
      if (heats.length && event.state != 'final') {
        this.provisional = true;
      }
      if (event.id == this.event?.id) {
        const qualifying = sessions.filter(record => record.options.mode == 'qualifying');
        this.qualifying = qualifyingOrder(qualifying);
        this.qualifyingRuns = [
          ...qualifying.map(record => ({record, demo: false})),
          ...this.demoQualifyingRuns.filter(record => record.event.id == event.id).map(record => ({record, demo: true}))
        ].sort((a, b) => a.record.startedAt.localeCompare(b.record.startedAt) || a.record.id.localeCompare(b.record.id))
          .map(run => ({...run, laps: run.record.results.flatMap(lapTimes)}));
        this.startOrder = eventStartOrder(sessions);
        const next = nextEventSetup(this.setup, heats);
        this.races = heats.reverse().map(heat => raceSummary(heat, results));
        if (next && event.state != 'final') {
          this.automaticTarget ??= rotationSize(next.options);
          this.upcoming = [next.options];
          this.showMoreRaces();
        }
        this.results = results;
      }
      return {heats, results};
    });
    this.eventTabs.sort((a, b) => Number(!a.date) - Number(!b.date) || a.date.localeCompare(b.date));
    this.standings = seasonStandings(events.map(event => event.results), this.championship.bestN);
    this.statistics = championshipStatistics(events);
  }

  get heatCount() {
    return this.races.length;
  }

  get raceTarget() {
    return this.event?.raceTarget ?? this.automaticTarget;
  }

  get progress() {
    return this.raceTarget ? Math.min(1, this.heatCount / this.raceTarget) : 0;
  }

  get validTarget() {
    return this.targetInput == null || (Number.isSafeInteger(this.targetInput) && this.targetInput > 0);
  }

  saveTarget() {
    this.event.raceTarget = this.targetInput ?? undefined;
    return this.persist();
  }

  showMoreRaces() {
    const limit = Math.min((this.raceTarget ?? 0) - this.heatCount, this.upcoming.length + 5);
    while (this.upcoming.length < limit) {
      this.upcoming.push(nextHeat(this.upcoming[this.upcoming.length - 1]));
    }
  }

  get validSettings() {
    return [...this.points, this.fastestLapPoints].every(p => Number.isSafeInteger(p) && p >= 0) &&
      (this.penaltySeconds == null || Number.isFinite(this.penaltySeconds) && this.penaltySeconds >= 0 &&
        Number.isSafeInteger(this.savedPenalty)) &&
      Number.isSafeInteger(this.bestN) && this.bestN > 0 && (!this.creating ||
      (this.newName?.trim() && !this.championships.some(c => c.name == this.newName.trim())));
  }

  get settingsChanged() {
    return this.creating || this.bestN != this.championship.bestN ||
      this.savedPenalty != this.championship.penaltyMs || this.points.length != this.championship.points.length ||
      this.fastestLapPoints != (this.championship.fastestLapPoints ?? 0) ||
      this.points.some((p, i) => p != this.championship.points[i]);
  }

  get validEvent() {
    return this.eventName?.trim() && !this.championship.events.some(e => e.name == this.eventName.trim());
  }

  changeChampionshipState() {
    const series = this.championship;
    if (series.completed) {
      series.completed = false;
      return this.persist();
    }
    return this.alert.show({
      header: 'Finalize championship',
      message: 'Finalize this championship and all open Race Events?',
      buttons: [{text: 'Cancel', role: 'cancel'}, {text: 'OK', handler: () => {
        series.completed = true;
        series.events.forEach(event => event.state = 'final');
        return this.persist();
      }}]
    });
  }

  private get savedPenalty() {
    return this.penaltySeconds == null ? undefined : Math.round(this.penaltySeconds * 1000);
  }

  saveSettings() {
    if (this.creating) {
      const championship = {id: newId(), name: this.newName.trim(), bestN: this.bestN, points: [...this.points],
        fastestLapPoints: this.fastestLapPoints, penaltyMs: this.savedPenalty, events: []};
      this.championships.push(championship);
      this.selectChampionship(championship);
    } else {
      this.championship.bestN = this.bestN;
      this.championship.fastestLapPoints = this.fastestLapPoints;
      this.championship.points = [...this.points];
      this.championship.penaltyMs = this.savedPenalty;
    }
    return this.persist(true);
  }

  async startEvent(edit = false) {
    const previous = edit ? this.setup : undefined;
    const lastEvent = edit ? undefined : this.championship.events[this.championship.events.length - 1];
    const lastHeat = lastEvent && this.records.find(record => record.event?.id == lastEvent.id && record.options.mode == 'race');
    const grid = this.directory.template(previousEventGrid(lastEvent, lastHeat));
    const base = previous || this.directory.template(this.championship.template);
    const options = base?.options || new RaceOptions('race');
    const fixed = previous?.fixed ?? (this.setupMode == 'fixed');
    const assignments = fixed ? grid?.options.assignments?.filter(row => row.driver || row.car) : grid?.options.assignments;
    const template: RaceTemplate = grid ? {
      drivers: grid.drivers, cars: grid.cars, fuel: base?.fuel || '',
      options: {...options, assignments, drivers: fixed && assignments?.length ? assignments.length : grid.options.drivers,
        rotation: grid.options.rotation, waiting: grid.options.waiting, changeSeat: grid.options.changeSeat}
    } : base;
    let setup: EventSetup;
    if (edit || this.setupMode != 'none') {
      const modal = await this.modal.create({
        component: RaceSettingsComponent, cssClass: 'wide-dialog',
        componentProps: {
          ...(template?.options || options), template, editingTemplate: true, configuring: true, fixed,
          eventDate: previous?.date, trackId: previous?.track.id,
          ...(fixed ? {rotation: 'drivers', waiting: [], auto: false, pace: false} : {})
        }
      });
      await modal.present();
      const {data} = await modal.onDidDismiss<EventSetup>();
      if (!data) {
        return;
      }
      setup = data;
    }
    if (edit) {
      this.event.setup = setup;
      return this.persist();
    }
    this.event = {id: newId(), name: this.eventName.trim(), state: 'active', bonuses: [], setup,
      initialGrid: !setup && grid ? template : undefined};
    this.championship.events.push(this.event);
    this.eventTab = 'event:' + this.event.id;
    this.eventName = '';
    return this.setState('active');
  }

  async startQualifying() {
    try {
      const options = await firstValueFrom(this.settings.getQualifyingSettings());
      const modal = await this.modal.create({
        component: RaceSettingsComponent, cssClass: 'wide-dialog', componentProps: options
      });
      await modal.present();
      const {data} = await modal.onDidDismiss<RaceOptions>();
      if (data) {
        await this.settings.setQualifyingSettings(data);
        await this.nav.navigateRoot('rms/qualifying');
      }
    } catch (error) {
      this.logger.error('Opening event qualifying', error);
      await this.toast.showLongCenter('Could not load history');
    }
  }

  setState(state: ChampionshipEvent['state']) {
    if (state == 'active') {
      for (const championship of this.championships) {
        for (const event of championship.events) {
          if (event.state == 'active') {
            event.state = 'paused';
          }
        }
      }
    }
    this.event.state = state;
    return this.persist();
  }

  finalize() {
    this.alert.show({
      message: 'Finalize this Race Event?',
      buttons: [
        {text: 'Cancel', role: 'cancel'},
        {text: 'OK', handler: () => this.setState('final')}
      ]
    });
  }

  changeBonus(row: EventResult, delta: 1 | -1) {
    const bonuses = this.event.bonuses.filter(entry => this.directory.name(entry.driver) != row.driver);
    const points = row.bonus + delta;
    if (points > 0) {
      bonuses.push({driver: row.driver, points});
    }
    this.event.bonuses = bonuses;
    return this.persist();
  }

  private checkBreak(championships: Championship[]) {
    if (this.countdown.eventId && !championships.some(c =>
      c.events.some(e => e.id == this.countdown.eventId && e.state == 'active'))) {
      this.countdown.stop();
    }
  }

  private async persist(scoring = false) {
    this.busy = true;
    try {
      await this.history.saveChampionships(this.championships, scoring);
      this.codes = championshipCodes(this.championships, this.records);
      this.checkBreak(this.championships);
      this.calculate();
    } catch (error) {
      this.logger.error('Error saving championships', error);
      this.ionViewWillEnter();
      await this.toast.showLongCenter('Could not save results');
    } finally {
      this.busy = false;
    }
  }
}
