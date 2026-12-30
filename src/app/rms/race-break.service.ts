import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { interval, Subscription } from 'rxjs';

import { AppSettings, Options } from '../app-settings';
import { I18nToastService, LoggingService, SpeechService } from '../services';

@Injectable({providedIn: 'root'})
export class RaceBreakService {
  options: Options;
  eventId?: string;
  remaining = 0;
  paused = false;
  saving = false;
  private deadline: number;
  private timer: Subscription;

  constructor(private settings: AppSettings, private speech: SpeechService, private translate: TranslateService,
      private logger: LoggingService, private toast: I18nToastService) {
    settings.getOptions().subscribe(options => this.options = options);
  }

  async configure(change: Partial<Pick<Options, 'breakMinutes' | 'automaticBreaks' | 'breakSpeech'>>) {
    this.saving = true;
    try {
      await this.settings.setOptions({...this.options, ...change});
    } catch (error) {
      this.logger.error('Saving race break settings', error);
      await this.toast.showLongCenter('Could not save settings');
    } finally {
      this.saving = false;
    }
  }

  start(eventId: string) {
    this.stop();
    this.eventId = eventId;
    this.remaining = this.options.breakMinutes * 60000;
    this.resume();
    if (this.remaining == 60000) {
      this.announce('notifications.oneminute');
    }
  }

  resume() {
    this.paused = false;
    this.deadline = Date.now() + this.remaining;
    this.timer = interval(250).subscribe(() => this.tick());
  }

  pause() {
    this.tick();
    this.timer.unsubscribe();
    this.paused = this.remaining > 0;
  }

  extend() {
    if (!this.paused) {
      this.deadline += 60000;
    }
    this.remaining += 60000;
  }

  stop() {
    this.timer?.unsubscribe();
    this.eventId = undefined;
    this.remaining = 0;
    this.paused = false;
  }

  get displayTime() {
    return Math.ceil(this.remaining / 1000) * 1000;
  }

  private tick() {
    const previous = this.remaining;
    this.remaining = Math.max(0, this.deadline - Date.now());
    if (!this.remaining) {
      this.timer.unsubscribe();
      this.announce('Break over');
    } else if (previous > 10000 && this.remaining <= 10000) {
      this.announce('Ten seconds to go');
    } else if (previous > 60000 && this.remaining <= 60000) {
      this.announce('notifications.oneminute');
    }
  }

  private announce(key: string) {
    if (this.options.speech && this.options.breakSpeech) {
      this.speech.speak(this.translate.instant(key));
    }
  }
}
