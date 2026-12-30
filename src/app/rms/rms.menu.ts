import { Component, Input, OnDestroy, OnInit } from '@angular/core';

import { PopoverController } from '@ionic/angular';

import { Observable, Subscription } from 'rxjs';

import { AppSettings, Options } from '../app-settings';

import { DisplayService, I18nAlertService, I18nToastService, LoggingService } from '../services';
import { LeaderboardItem } from './leaderboard';
import { formatRaceResults } from './race-results';

@Component({
    templateUrl: 'rms.menu.html',
    standalone: false
})
export class RmsMenu implements OnDestroy, OnInit  {

  @Input() mode: string;

  @Input() active: boolean;

  @Input() items: Observable<LeaderboardItem[]>;

  @Input() save: () => void;
  @Input() analyze: () => Promise<void>;

  @Input() restart: () => void;

  @Input() cancel: () => void;

  options = new Options();

  private subscription: Subscription;

  constructor(
    public display: DisplayService,
    private alert: I18nAlertService,
    private toast: I18nToastService,
    private logger: LoggingService,
    private settings: AppSettings,
    private controller: PopoverController) {}

  async setView(leaderboard: Options['leaderboard']) {
    await this.settings.setOptions({...this.options, leaderboard});
    await this.dismiss();
  }

  async setName(leaderboardName: Options['leaderboardName']) {
    await this.settings.setOptions({...this.options, leaderboardName});
    await this.dismiss();
  }

  get sectors() {
    return this.options.sectors;
  }

  set sectors(value) {
    this.options.sectors = value;
    this.settings.setOptions(this.options);
    this.dismiss();
  }

  get fixedOrder() {
    return this.options.fixedorder;
  }

  set fixedOrder(value) {
    this.options.fixedorder = value;
    this.settings.setOptions(this.options);
    this.dismiss();
  }

  get speech() {
    return this.options.speech;
  }

  set speech(value) {
    this.options.speech = value;
    this.settings.setOptions(this.options);
    this.dismiss();
  }

  ngOnInit() {
    this.subscription = this.settings.getOptions().subscribe(options => {
      this.options = options;
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  async onCopy(results: LeaderboardItem[]) {
    const text = formatRaceResults(results);
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      this.logger.error('Error copying race results', error);
      await this.toast.showLongCenter('Could not copy results. Check clipboard access.');
      return;
    }

    await this.dismiss();
    await this.toast.showShortCenter('Results copied');
  }

  async onAnalyze() {
    await this.dismiss();
    await this.analyze();
  }

  onSave() {
    this.save();
    this.dismiss();
  }

  onRestart() {
    this.dismiss().then(() => {
      if (this.active) {
        this.alert.show({
          message: 'Restart ' + this.mode + '?',
          buttons: [{
            text: 'Cancel',
            role: 'cancel',
          }, {
            text: 'OK',
            handler: () => this.restart()
          }]
        });
      } else {
        this.restart();
      }
    });
  }

  onCancel() {
    this.dismiss().then(() => {
      if (this.active) {
        this.alert.show({
          message: 'Cancel ' + this.mode + '?',
          buttons: [{
            text: 'Cancel',
            role: 'cancel',
          }, {
            text: 'OK',
            handler: () => this.cancel()
          }]
        });
      } else {
        this.cancel();
      }
    });
  }

  private dismiss() {
    return this.controller.dismiss({});
  }
}
