import { Injectable } from '@angular/core';

import { Storage } from '@ionic/storage-angular';

import { Observable, ReplaySubject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class SettingsService {

  private subjects = new Map<string, ReplaySubject<any>>();

  constructor(private storage: Storage) {}

  async keys() {
    await this.storage.create();
    return this.storage.keys();
  }

  async clear(): Promise<void> {
    await this.storage.clear();
    this.subjects.forEach(subject => subject.next(undefined));
  }

  async get(key: string): Promise<any> {
    await this.storage.create();
    const value = await this.storage.get(key);
    return value;
  }

  observe(key: string): Observable<any> {
    let subject = this.subjects.get(key);
    if (!subject) {
      subject = new ReplaySubject<any>(1);
      this.subjects.set(key, subject);
      this.storage.create().then(() => {
        this.storage.get(key).then(value => {
          subject.next(value);
        }).catch(error => {
          subject.error(error);
        });
      });
    }
    return subject;
  }

  async remove(key: string): Promise<void> {
    await this.storage.create();
    await this.storage.remove(key);
    const subject = this.subjects.get(key);
    if (subject) {
      subject.next(undefined);
    }
  }

  async set(key: string, value: any): Promise<void> {
    await this.storage.create();
    await this.storage.set(key, value);
    const subject = this.subjects.get(key);
    if (subject) {
      subject.next(value);
    }

  }

  async setMany(values: Record<string, unknown>) {
    await this.storage.create();
    const previous = new Map<string, unknown>();
    try {
      for (const [key, value] of Object.entries(values)) {
        const old = await this.storage.get(key);
        await this.storage.set(key, value);
        previous.set(key, old);
      }
    } catch (error) {
      for (const [key, old] of previous) {
        if (old == null) {
          await this.storage.remove(key);
        } else {
          await this.storage.set(key, old);
        }
      }
      throw error;
    }
    for (const [key, value] of Object.entries(values)) {
      this.subjects.get(key)?.next(value);
    }
  }
}
