import { Component } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { EMPTY, Subscription } from 'rxjs';
import { distinctUntilChanged, switchMap } from 'rxjs/operators';

import { DataView, isStatus, isTiming } from '../carrera';
import { ControlUnitService, I18nToastService, LoggingService } from '../services';

@Component({
  templateUrl: 'protocol.page.html',
  standalone: false
})
export class ProtocolPage {
  messages: {date: number, raw: string, description: string}[] = [];
  paused = false;
  private subscription: Subscription;

  constructor(public cu: ControlUnitService, private translate: TranslateService,
    private logger: LoggingService, private toast: I18nToastService) {}

  ionViewWillEnter() {
    this.paused = false;
    this.subscription = this.cu.pipe(
      switchMap(unit => unit ? unit.getMessages().pipe(
        distinctUntilChanged((a, b) => isStatus(a) && a.toString() == b.toString())
      ) : EMPTY)
    ).subscribe(view => {
      if (!this.paused) {
        this.messages.unshift({date: Date.now(), raw: view.toString(), description: this.decode(view)});
        if (this.messages.length > 200) {
          this.messages.pop();
        }
      }
    });
  }

  ionViewWillLeave() {
    this.subscription.unsubscribe();
  }

  private decode(view: DataView) {
    const t = (key: string) => this.translate.instant(key);
    if (isStatus(view)) {
      const fuel = Array.from(view.getUint8Array(2, 8)).join(' ');
      const pit = view.getUint8(12).toString(2).padStart(8, '0');
      return `${t('Fuel')}: ${fuel} · ${t('Start')}: ${view.getUint4(10)} · ${t('Mode')}: ${view.getUint4(11)} · PIT: ${pit}`;
    }
    if (isTiming(view)) {
      return `#${view.getUint4(1)} · ${t('Time')}: ${view.getUint32(2)} ms · ${t('Sensor')}: ${view.getUint4(10)}`;
    }
    if (view.byteLength == 6 && view.toString(0, 1) == '0') {
      return `${t('Firmware version')}: ${view.toString(1, 4)}`;
    }
    return t('Raw message');
  }

  async copy() {
    const text = this.messages.map(m => `${new Date(m.date).toISOString()}  ${m.raw}  ${m.description}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      this.logger.error('Copying protocol messages', error);
      await this.toast.showLongCenter('Could not copy results. Check clipboard access.');
      return;
    }
    await this.toast.showShortCenter('Copied');
  }
}
