import { computed, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Platform } from '@ionic/angular';
import { fromEvent, map } from 'rxjs';

import { AppSettings, DisplayOptions } from '../app-settings';
import { AppService } from './app.service';
import { I18nToastService } from './i18n-toast.service';
import { LoggingService } from './logging.service';

@Injectable({providedIn: 'root'})
export class DisplayService {
  readonly options = toSignal(this.settings.getDisplay(), {initialValue: new DisplayOptions()});
  private readonly viewport = toSignal(this.platform.resize.pipe(map(() => this.size())), {initialValue: this.size()});
  readonly wide = computed(() => this.viewport().width >= 1200 && this.viewport().height >= 500);
  readonly mode = computed(() => {
    const {mode} = this.options();
    const {width, height} = this.viewport();
    if (mode != 'auto') {
      return mode;
    }
    if (width < 600 || height < 500) {
      return 'mobile';
    }
    return this.wide() ? 'desktop' : 'tablet';
  });
  readonly narrow = computed(() => this.mode() == 'mobile' || this.viewport().width < 600);
  readonly phonePortrait = computed(() => this.viewport().width < 600);
  readonly native = this.app.isCordova() && this.app.isAndroid();
  readonly canFullscreen = this.native || document.fullscreenEnabled;
  private readonly webFullscreen = toSignal(fromEvent(document, 'fullscreenchange').pipe(
    map(() => !!document.fullscreenElement)), {initialValue: !!document.fullscreenElement});
  readonly fullscreen = computed(() => this.native ? this.options().fullscreen : this.webFullscreen());
  saving = false;

  constructor(private platform: Platform, private settings: AppSettings, private app: AppService,
    private logger: LoggingService, private toast: I18nToastService) {}

  private size() {
    return {width: this.platform.width(), height: this.platform.height()};
  }

  async save(change: Partial<DisplayOptions>) {
    this.saving = true;
    try {
      await this.settings.setDisplay({...this.options(), ...change});
    } catch (error) {
      this.logger.error('Saving display preferences', error);
      await this.toast.showLongCenter('Could not save settings');
    } finally {
      this.saving = false;
    }
  }

  async toggleFullscreen() {
    const enable = !this.fullscreen();
    try {
      if (!this.native) {
        if (enable) {
          await document.documentElement.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      }
      await this.save({fullscreen: enable});
    } catch (error) {
      this.logger.error('Changing fullscreen mode', error);
      await this.toast.showLongCenter('Fullscreen unavailable');
    }
  }
}
