import { Component } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom, of, Subscription } from 'rxjs';
import { AppSettings } from '../app-settings';

import { AppService, I18nAlertService, I18nToastService, LoggingService } from '../services';
import { RaceHistoryService, RaceRecord } from './race-history.service';
import { DriverProfilesComponent } from './driver-profiles.component';
import { RaceAnalysisComponent } from './race-analysis.component';
import { penaltyMs, resultsCsv, resultsJson } from './race-results';
import type { previewSessions } from './championship-transfer';
import type { Championship } from './championship';

@Component({
  templateUrl: 'race-history.page.html',
  standalone: false
})
export class RaceHistoryPage {
  records: RaceRecord[];
  editing: RaceRecord;
  saving = false;
  exporting = false;
  preview: ReturnType<typeof previewSessions>;
  private baseline: {championships: Championship[], records: RaceRecord[]};
  penaltyMs = penaltyMs;
  selected = new Set<string>();
  private subscription: Subscription;
  modes = {practice: 'Free Practice', qualifying: 'Qualifying', race: 'Race'};

  constructor(private history: RaceHistoryService, private app: AppService,
    private alert: I18nAlertService, private toast: I18nToastService, private logger: LoggingService,
    private translate: TranslateService, private modal: ModalController, private settings: AppSettings) {}

  async profiles() {
    const directory = await firstValueFrom(this.settings.getDirectory());
    const modal = await this.modal.create({
      component: DriverProfilesComponent, componentProps: {records: this.records.map(directory.record)}
    });
    await modal.present();
  }

  async analyze(record: RaceRecord) {
    const modal = await this.modal.create({
      component: RaceAnalysisComponent, cssClass: 'wide-dialog',
      componentProps: {results: of(record.results), qualifyingDriver: record.qualifyingDriver}
    });
    await modal.present();
  }

  ionViewWillEnter() {
    this.selected.clear();
    this.editing = null;
    this.subscription = this.history.records.subscribe({
      next: records => {
        this.records = records;
        this.selected = new Set(records.filter(record => this.selected.has(record.id)).map(record => record.id));
      },
      error: error => {
        this.records = null;
        this.logger.error('Error loading history', error);
        this.toast.showLongCenter('Could not load history');
      }
    });
  }

  ionViewWillLeave() {
    this.subscription.unsubscribe();
    this.cancelImport();
  }

  async readFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.saving = true;
    try {
      const {previewSessions} = await import('./championship-transfer');
      const text = await file.text();
      const championships = await this.history.championships();
      this.baseline = {championships, records: this.records};
      this.preview = previewSessions(text, championships, this.records, await this.history.profileState());
    } catch (error) {
      this.cancelImport();
      this.logger.error('Reading race history', error);
      await this.toast.showLongCenter('Invalid file or no selected data');
    } finally {
      this.saving = false;
    }
  }

  get canImport() {
    return !this.saving && this.preview.conflicts.every(c => c.choice) &&
      (this.preview.additions.length || this.preview.conflicts.some(c => c.choice == 'file'));
  }

  cancelImport() {
    this.preview = null;
    this.baseline = null;
  }

  async importSessions() {
    if (!this.canImport) {
      return;
    }
    this.saving = true;
    try {
      const {championships, records} = this.baseline;
      await this.history.importChampionship(championships, records, championships, this.preview.commit(),
        undefined, this.preview.aliases);
      this.selected.clear();
      await this.toast.showShortCenter('Results saved');
    } catch (error) {
      this.logger.error('Importing race history', error);
      await this.toast.showLongCenter('Could not save results');
    } finally {
      this.cancelImport();
      this.saving = false;
    }
  }

  editIncidents(record: RaceRecord) {
    this.editing = {...record, results: record.results.map(item => ({...item}))};
  }

  async saveIncidents() {
    const updated = {...this.editing, savedAt: new Date().toISOString()};
    this.saving = true;
    try {
      await this.history.save(updated);
      this.records = this.records.map(record => record.id == updated.id ? updated : record);
      this.editing = null;
    } catch (error) {
      this.logger.error('Error updating incidents', error);
      await this.toast.showLongCenter('Could not save results');
    } finally {
      this.saving = false;
    }
  }

  select(id: string, checked: boolean) {
    if (checked) {
      this.selected.add(id);
    } else {
      this.selected.delete(id);
    }
  }

  selectAll(checked: boolean) {
    this.records.forEach(record => this.select(record.id, checked));
  }

  hasLapHistory(record: RaceRecord) {
    return record.results.some(item => !item.summary);
  }

  async exportResults(format: 'csv' | 'json' | 'xlsx') {
    const records = this.records.filter(record => this.selected.has(record.id)).reverse();
    const name = 'openlap-' + new Date().toISOString().replace(/[:.]/g, '-') + '.' + format;
    this.exporting = true;
    try {
      let file: Blob;
      if (format == 'xlsx') {
        const { raceWorkbook } = await import('./race-workbook');
        file = await raceWorkbook(records, key => this.translate.instant(key));
      } else {
        file = format == 'csv' ? new Blob([resultsCsv(records)], {type: 'text/csv'}) :
          new Blob([resultsJson(records)], {type: 'application/json'});
      }
      await this.app.exportFile(name, file);
    } catch (error) {
      this.logger.error('Error exporting results', error);
      await this.toast.showLongCenter('Could not export results');
    } finally {
      this.exporting = false;
    }
  }

  confirmDelete() {
    this.alert.show({
      message: 'Delete selected sessions?',
      buttons: [
        {text: 'Cancel', role: 'cancel'},
        {text: 'Delete', role: 'destructive', handler: () => this.deleteSelected()}
      ]
    });
  }

  private async deleteSelected() {
    try {
      await this.history.remove([...this.selected]);
      this.selected.clear();
    } catch (error) {
      this.logger.error('Error deleting results', error);
      await this.toast.showLongCenter('Could not delete results');
    }
  }
}
