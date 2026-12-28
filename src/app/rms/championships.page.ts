import { Component } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { combineLatest, Subscription } from 'rxjs';

import { I18nAlertService, I18nToastService, LoggingService } from '../services';
import { RaceOptions } from '../app-settings';
import { Championship, ChampionshipEvent, defaultPoints, eventStandings, EventResult, newId, RaceTemplate, seasonStandings } from './championship';
import { RaceHistoryService, RaceRecord } from './race-history.service';
import { RaceSettingsComponent } from './race-settings.component';

@Component({
  templateUrl: 'championships.page.html',
  standalone: false
})
export class ChampionshipsPage {
  championships: Championship[];
  championship: Championship;
  event: ChampionshipEvent;
  standings: ReturnType<typeof seasonStandings> = [];
  results: EventResult[] = [];
  heatCount = 0;
  bestN: number;
  points = [...defaultPoints];
  readonly places = [0, 1, 2, 3, 4, 5];
  newName = '';
  eventName = '';
  busy = false;
  creating = false;
  provisional = false;
  private records: RaceRecord[];
  private subscription: Subscription;

  constructor(private history: RaceHistoryService, private alert: I18nAlertService,
    private logger: LoggingService, private toast: I18nToastService,
    private modal: ModalController) {}

  ionViewWillEnter() {
    this.subscription?.unsubscribe();
    this.busy = true;
    this.subscription = combineLatest([this.history.championships(), this.history.records]).subscribe({
      next: ([championships, records]) => {
        this.records = records;
        if (this.championships != championships) {
          this.championships = championships;
          const selected = championships.find(c => c.id == this.championship?.id) ||
            championships.find(c => c.events.some(event => event.state == 'active')) || championships[0];
          this.selectChampionship(selected);
          this.busy = false;
        } else if (this.championship) {
          this.calculate();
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
  }

  async editTemplate() {
    const template = this.championship.template;
    const modal = await this.modal.create({
      component: RaceSettingsComponent,
      componentProps: {...(template?.options || new RaceOptions('race')), editingTemplate: true, template}
    });
    await modal.present();
    const {data} = await modal.onDidDismiss<RaceTemplate>();
    if (data) {
      this.championship.template = data;
      await this.persist();
    }
  }

  newChampionship() {
    this.creating = true;
    this.bestN = 3;
    this.points = [...defaultPoints];
  }

  selectChampionship(championship: Championship) {
    this.championship = championship;
    this.creating = !championship;
    this.bestN = championship?.bestN ?? 3;
    this.points = [...(championship?.points || defaultPoints)];
    this.newName = '';
    this.eventName = '';
    if (championship) {
      const events = championship.events;
      this.event = events.find(event => event.id == this.event?.id) ||
        events.find(event => event.state == 'active') || events[events.length - 1];
      this.calculate();
    }
  }

  calculate() {
    this.results = [];
    this.heatCount = 0;
    this.provisional = false;
    const events = this.championship.events.map(event => {
      const heats = this.records.filter(record => record.event?.id == event.id);
      const results = eventStandings(event, heats, this.championship.points);
      if (heats.length && event.state != 'final') {
        this.provisional = true;
      }
      if (event == this.event) {
        this.heatCount = heats.length;
        this.results = results;
      }
      return results;
    });
    this.standings = seasonStandings(events, this.championship.bestN);
  }

  get validSettings() {
    return this.points.every(p => Number.isSafeInteger(p) && p >= 0) &&
      Number.isSafeInteger(this.bestN) && this.bestN > 0 && (!this.creating ||
      (this.newName?.trim() && !this.championships.some(c => c.name == this.newName.trim())));
  }

  get settingsChanged() {
    return this.creating || this.bestN != this.championship.bestN ||
      this.points.some((p, i) => p != this.championship.points[i]);
  }

  get validEvent() {
    return this.eventName?.trim() && !this.championship.events.some(e => e.name == this.eventName.trim());
  }

  saveSettings() {
    if (this.creating) {
      const championship = {id: newId(), name: this.newName.trim(), bestN: this.bestN, points: [...this.points], events: []};
      this.championships.push(championship);
      this.selectChampionship(championship);
    } else {
      this.championship.bestN = this.bestN;
      this.championship.points = [...this.points];
    }
    return this.persist();
  }

  startEvent() {
    this.event = {id: newId(), name: this.eventName.trim(), state: 'active', bonuses: []};
    this.championship.events.push(this.event);
    this.eventName = '';
    return this.setState('active');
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
      message: 'Finalize this event?',
      buttons: [
        {text: 'Cancel', role: 'cancel'},
        {text: 'OK', handler: () => this.setState('final')}
      ]
    });
  }

  changeBonus(row: EventResult, delta: 1 | -1) {
    const bonuses = this.event.bonuses.filter(entry => entry.driver != row.driver);
    const points = row.bonus + delta;
    if (points > 0) {
      bonuses.push({driver: row.driver, points});
    }
    this.event.bonuses = bonuses;
    return this.persist();
  }

  private async persist() {
    this.busy = true;
    try {
      await this.history.saveChampionships(this.championships);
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
