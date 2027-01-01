import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { PopoverController, MenuController, AlertController, ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BehaviorSubject, Observable, Subscription, combineLatest, defer, firstValueFrom, from, of, merge } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, filter, map, mergeMap, pairwise, shareReplay, skipWhile, startWith, switchMap, take, tap, withLatestFrom } from 'rxjs/operators';

import { AppSettings, Driver, Options, RaceAssignment, RaceOptions, Vehicle } from '../app-settings';
import { DemoPeripheral } from '../backend/demo';
import { ControlUnit } from '../carrera';
import { DriverDirectory } from '../driver-directory';
import { DisplayService } from '../services';
import { AppService, AssignmentPickerService, ControlUnitService, GarageService, LoggingService, SpeechService, I18nAlertService, I18nToastService, Track, TracksService } from '../services';
import { assignedCarTuning } from '../tuning/controller-tuning';

import { LeaderboardItem } from './leaderboard';
import { RaceAnalysisComponent } from './race-analysis.component';
import { RaceHistoryService, RaceRecord } from './race-history.service';
import { RaceSettingsComponent } from './race-settings.component';
import { eventStartOrder } from './championship';
import { nextHeat, nextQualifyingLineup } from './rotation';
import { RaceBreakService } from './race-break.service';
import { RmsMenu } from './rms.menu';
import { Session } from './session';

const compare = {
  'position': (lhs: LeaderboardItem, rhs: LeaderboardItem) => {
    return lhs.position - rhs.position;
  },
  'number':  (lhs: LeaderboardItem, rhs: LeaderboardItem) => {
    return lhs.id - rhs.id;
  }
};

interface DemoProfiles {
  drivers: Driver[];
  directory: DriverDirectory;
  cars: Vehicle[];
}

function demoAssignments(options: RaceOptions, {drivers, directory, cars}: DemoProfiles, confirmed: string[]) {
  const shared = options.sharedCar;
  const count = shared ? shared.controller + 1 : options.drivers || 6;
  const rows: RaceAssignment[] = Array.from({length: count}, (_, id) => {
    const configured = options.assignments?.[id];
    return shared && id != shared.controller ? {driver: '', car: ''} : {
      driver: directory.name(shared?.drivers[0] || configured?.driver || drivers[id]?.name)?.trim() || '',
      car: (shared?.car || configured?.car || confirmed[id])?.trim() || ''
    };
  });
  const pools = {
    driver: directory.profiles.filter(profile => !profile.archived).map(profile => profile.name),
    car: cars.map(profile => profile.code).filter(Boolean)
  };
  for (const key of ['driver', 'car'] as const) {
    const assigned = new Set(rows.map(row => row[key]));
    const available = pools[key].filter(value => !assigned.has(value));
    rows.forEach((row, id) => {
      if (!row[key] && (!shared || id == shared.controller)) {
        row[key] = available.shift() || '';
      }
    });
  }
  return rows;
}

@Component({
    templateUrl: 'rms.page.html',
    styleUrls: ['rms.page.scss'],
    standalone: false
})
export class RmsPage implements OnDestroy, OnInit {

  mode: 'practice' | 'qualifying' | 'race';

  session: Session;
  sessionTrack?: Track;
  sessionEvent: Observable<RaceRecord['event']>;
  trackLocked = false;
  controlsRevealed = false;

  get controlsHidden() {
    const hide = this.display.options().hideControls;
    return hide == 'always' || (hide == 'auto' && this.session?.started && !this.session.finished.value);
  }

  options: Options;
  
  pitlane: Observable<boolean>;
  sectors: Observable<boolean>;
  items: Observable<LeaderboardItem[]>;

  lapcount: Observable<{count: number, total: number}>;

  start: Observable<number>;

  orientation: Observable<string>;

  legacyAndroid: Promise<boolean>;

  isBluetoothConnection: Observable<boolean>;
  isSerialConnection: Observable<boolean>;

  private sessionSubscription: Subscription;
  private saveResults: () => Promise<boolean>;
  private qualifyingSelection?: Promise<string>;
  private demoProfiles?: DemoProfiles;
  private savedHeat: Session;
  breakEvent?: string;
  nextGrid?: RaceOptions;
  nextStartOrder: string[] = [];
  private readonly liveResults = new BehaviorSubject<LeaderboardItem[]>([]);
  private get latest() {
    return this.liveResults.value;
  }
  private decidingRestart: Session;
  private backButtonSubscription: Subscription;

  private subscription = new Subscription();

  constructor(public cu: ControlUnitService, private app: AppService, public tracks: TracksService,
    private logger: LoggingService, private settings: AppSettings, private speech: SpeechService,
    private popover: PopoverController, private translate: TranslateService, route: ActivatedRoute,
    private alertCtrl: AlertController, private menuCtrl: MenuController, private modalCtrl: ModalController, private alert: I18nAlertService,
    private history: RaceHistoryService, private toast: I18nToastService, private garage: GarageService,
    private picker: AssignmentPickerService, public countdown: RaceBreakService, public display: DisplayService)
  {
    const mode = route.snapshot.paramMap.get('mode');
    switch (mode) {
    case 'practice':
    case 'qualifying':
    case 'race':
      this.mode = mode;
      break;
    default:
      this.mode = 'practice';
    }

    this.pitlane = cu.pipe(
      switchMap(cu => cu ? cu.getMode() : of(0)),
      startWith(0),
      distinctUntilChanged(),
      // switching fuel mode on physical CU seems to toggle this for a short time, but
      // also seems to be a bit unreliable, so debounce to avoid spurious updates
      debounceTime(250),
      map(value => (value & 0x03) != 0)
    );

    this.sectors = settings.getOptions().pipe(
      map(options => options.sectors)
    );

    this.isBluetoothConnection = settings.getConnection().pipe(
      map(connection => !!connection.backendFilter?.includes("web-bluetooth"))
    )

    this.isSerialConnection = settings.getConnection().pipe(
      map(connection => !!connection.backendFilter?.includes("web-serial"))
    )

    this.start = cu.pipe(
      switchMap(cu => cu ? cu.getStart() : of(0)),
      distinctUntilChanged()
    );

    this.orientation = app.orientation;  // for showing/hiding additional icons

    // flag for older Android versions that require Location services and support USB OTG connections
    this.legacyAndroid = app.isAndroid() && app.isCordova() ?
      app.getDeviceInfo().then(device => (device.version < '12')) :
      Promise.resolve(false);
    }

  ngOnInit() {
    this.subscription.add(combineLatest([this.cu, this.getRaceOptions(this.mode)]).pipe(
      switchMap(([cu, options]) => cu?.peripheral instanceof DemoPeripheral && options
        ? combineLatest([this.settings.getDrivers(), this.settings.getDirectory(), this.settings.getTuning()]).pipe(
          map(([drivers, directory, tuning]) => ({cu, options, profiles: {drivers, directory, cars: tuning.profiles}}))
        ) : of({cu, options, profiles: undefined})),
      tap(({profiles}) => this.demoProfiles = profiles),
      distinctUntilChanged((previous, current) => previous.cu == current.cu && previous.options == current.options)
    ).subscribe(({cu, options}) => {
      if (this.session?.options.mode == 'qualifying') {
        this.saveResults();
      }
      if (cu && options && this.mode == 'race' && this.session?.cu == cu) {
        this.restartSession(options);
      } else if (cu && options) {
        this.session = this.startSession(cu, options);
      } else {
        this.sessionSubscription?.unsubscribe();
        this.session = null;
        this.trackLocked = false;
        this.sessionTrack = undefined;
        this.sessionEvent = undefined;
        this.liveResults.next([]);
      }
    }));
    this.subscription.add(this.settings.getOptions().subscribe(options => {
      this.options = options;
    }));
  }

  startSession(cu: ControlUnit, options: RaceOptions) {
    this.controlsRevealed = false;
    if (options.mode == 'race') {
      this.countdown.stop();
      this.breakEvent = undefined;
      this.nextGrid = undefined;
      this.nextStartOrder = [];
    }
    const demo = cu.peripheral.type == 'demo';
    const assignments = demo && this.demoProfiles ? demoAssignments(options, this.demoProfiles, this.garage.confirmed) : undefined;
    if (assignments && options.sharedCar) {
      const shared = options.sharedCar;
      const assigned = assignments[shared.controller];
      options = {...options, sharedCar: {...shared, car: assigned.car,
        drivers: shared.drivers.length ? shared.drivers : assigned.driver ? [assigned.driver] : []}};
    }
    const session = new Session(cu, options);
    const event = options.evening?.event;
    this.sessionEvent = !event && options.mode == 'race' ? defer(() => this.manualRaceEvent()).pipe(
      catchError(error => {
        this.logger.error('Loading active Race Event', error);
        this.toast.showLongCenter('Could not load history');
        return of(undefined);
      })
    ) : of(event);

    this.lapcount = session.currentLap.pipe(
      map(lap => {
        return {
          count: lap,
          total: options.laps
        };
      }),
      startWith({
          count: 0,
          total: options.laps
      })
    );

    const qualifying = options.mode == 'qualifying' ?
      demo ? this.demoQualifyingDriver(options.sharedCar) : this.qualifyingDriver(options.sharedCar) : undefined;
    this.qualifyingSelection = qualifying;
    const drivers = combineLatest([this.settings.getDrivers(), this.settings.getDirectory()]).pipe(switchMap(([drivers, directory]) => {
      const observables = drivers.map((obj, index) => {
        if (demo) {
          const shared = options.sharedCar?.controller == index ? options.sharedCar : undefined;
          const assigned = shared?.drivers[0] || assignments?.[index]?.driver;
          const selection = shared && qualifying ? from(qualifying).pipe(startWith(assigned)) : of(assigned);
          return combineLatest([selection, this.getTranslations('Driver {{number}}', {number: index + 1})]).pipe(
            map(([selected, fallback]) => {
              const profile = directory.find(selected);
              const code = profile?.code || (directory.name(obj.name) == selected ? obj.code : undefined);
              return {name: `Demo · ${directory.name(selected) || fallback}`, code: code ? `D·${code}` : `D${index + 1}`,
                color: profile?.color || obj.color};
            })
          );
        }
        const code = obj.code || '#' + (index + 1);
        const identity = (name: string, assigned = false) => {
          const profile = index < 6 ? directory.find(name) : undefined;
          return {
            name: profile?.name || name, profileId: profile?.id,
            code: profile?.code || code, color: assigned && profile?.color || obj.color,
            controllerName: assigned ? directory.name(obj.name) || code : undefined
          };
        };
        if (options.sharedCar?.controller == index) {
          return from(qualifying).pipe(
            startWith(options.sharedCar.drivers[0] || obj.name || code),
            map(name => identity(name, true))
          );
        }
        const assigned = options.assignments?.[index]?.driver;
        if (assigned) {
          return of(identity(assigned, true));
        }
        if (obj.name) {
          return of(identity(obj.name));
        } else {
          return this.getTranslations('Driver {{number}}', {number: index + 1}).pipe(map((name: string) => {
            return {name: name, code: code, color: obj.color}
          }));
        }
      });
      return combineLatest(observables);
    }));

    const best = [Infinity, Infinity, Infinity, Infinity];
    const events = merge(
      session.grid.pipe(
        map(obs => obs.pipe(pairwise())),
        mergeMap(obs => obs),
        mergeMap(([prev, curr]) => {
          const events = [];
          curr.best.forEach((time, index) => {
            if ((time || Infinity) < best[index]) {
              best[index] = time;
              if (curr.laps >= 3) {
                events.push([index ? 'bests' + index : 'bestlap', curr.id]);
              }
            }
          });
          if (!curr.finished && curr.time) {
            if (curr.fuel < prev.fuel) {
              events.push(['fuel' + curr.fuel, curr.id]);
            }
            if (curr.pit && !prev.pit) {
              events.push(['pitenter', curr.id]);
            }
            if (!curr.pit && prev.pit) {
              events.push(['pitexit', curr.id]);
            }
          }
          return from(events);
        }),
      ),
      session.ranking.pipe(
        filter(items => items.length > 0 && options.mode == 'race'),
        map(items => items.map(e => {return {id: e.id, finished: e.finished}})),
        pairwise(),
        filter(([_, curr]) => curr[0].finished),
        mergeMap(([prev, curr]) => {
          const events = [];
          if (!prev[0].finished && curr[0].finished) {
            if (curr.length > 1) {
              events.push(['finished1st', curr[0].id]);
            } else {
              events.push(['finished', null]);
            }
          }
          if (curr.length >= 2 && !prev[1]?.finished && curr[1].finished) {
            events.push(['finished2nd', curr[1].id]);
          }
          if (curr.length >= 3 && !prev[2]?.finished && curr[2].finished) {
            events.push(['finished3rd', curr[2].id]);
          }
          return from(events);
        }),
      ),
      session.ranking.pipe(
        filter(items => items.length != 0 && options.mode == 'race'),
        map(items => items[0]),
        pairwise(),
        filter(([prev, curr]) => prev.id != curr.id),
        map(([_, curr]) => ['newleader', curr.id])
      ),
      session.timer.pipe(
        filter(time => {
          return options.time >= 120_000 && time <= 60_000 && !session.finished.value;
        }),
        take(1),
        map(() => ['oneminute', null])
      ),
      session.timer.pipe(
        map(time => [time, session.finished.value]),
        pairwise(),
        map(([prev, curr]) => [curr[0], prev[1]]),
        filter(([time, fin]) => {
          return time == 0 && !fin;
        }),
        take(1),
        map(() => ['timeout', null])
      ),
      session.yellowFlag.pipe(
        distinctUntilChanged(),
        skipWhile(value => !value),
        map(value => [value ? 'yellowflag' : 'greenflag', null])
      ),
      session.allFinished.pipe(
        filter(v => v),
        take(1),
        map(() => ['alldone', null])  // TODO: add notification, qualifying vs. race?
      ),
      this.lapcount.pipe(
        filter(laps => {
          return options.laps >= 10 && laps.count === options.laps - 4 && !session.finished.value;
        }),
        take(1),
        map(() => ['fivelaps', null])  // TODO: threelaps, too?
      ),
      this.lapcount.pipe(
        filter(laps => {
          return options.laps && laps.count === options.laps && !session.finished.value;
        }),
        take(1),
        map(() => ['finallap', null])
      ),
      this.start.pipe(
        distinctUntilChanged(),
        filter(value => value === 9),
        map(() => ['falsestart', null])
      )
    ).pipe(
      withLatestFrom(drivers),
      map(([[event, id], drivers]) => {
        return <[string, any]>[event, id !== null ? drivers[id] : null];
      })
    );

    const order = this.settings.getOptions().pipe(
      map(options => options.fixedorder ? 'number' : 'position')
    );
    const gridpos = [];
    const pitfuel = [];
    const cars = demo ? assignments?.map(row => row.car) ?? [] :
      options.mode == 'race' ? options.assignments?.map(row => row.car) ?? [] : [...this.garage.confirmed];
    if (options.sharedCar) {
      cars[options.sharedCar.controller] = options.sharedCar.car;
    }
    const carLabel = demo ? this.getTranslations('Car') : of('');
    this.items = combineLatest([session.ranking, drivers, order, session.incidents, carLabel]).pipe(
      map(([ranks, drivers, order, incidents, carLabel]) => {
        const items = ranks.map((item, index) => {
          if (options.mode == 'race' && gridpos[item.id] === undefined && item.time !== undefined) {
            gridpos[item.id] = index;
          }
          if (!item.pit || item.fuel < pitfuel[item.id]) {
            pitfuel[item.id] = item.fuel;
          }
          return Object.assign({}, item, {
            position: index,
            driver: drivers[item.id],
            car: demo ? `Demo · ${cars[item.id] || `${carLabel} ${item.id + 1}`}` : cars[item.id] || undefined,
            demo: demo || undefined,
            incidents: options.countIncidents ? incidents[item.id] || 0 : undefined,
            gridpos: gridpos[item.id],
            refuel: item.pit && item.fuel > pitfuel[item.id]
          });
        });
        items.sort(compare[order || 'position']);
        return items;
      }),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    if (this.sessionSubscription) {
      this.sessionSubscription.unsubscribe();
    }
    this.sessionSubscription = events.pipe(withLatestFrom(
      this.settings.getOptions(),
      this.settings.getNotifications(),
      this.getTranslations('notifications')
    )).subscribe(([[event, driver], options, notifications, translations]) => {
      this.logger.debug('Race event: ' + event, driver);
      if (options.speech && notifications[event] && notifications[event].enabled) {
        let message = notifications[event].message || translations[event];
        if (driver && driver.name) {
          this.speech.speak(driver.name + ': ' + message);
        } else {
          this.speech.speak(message);
        }
      }
    });

    this.sessionSubscription.add(
      this.lapcount.subscribe({
        next: laps => {
          cu.setLap(laps.count);
        },
        error: error => {
          this.logger.error('Lap counter error:', error);
        },
        complete: () => {
          this.logger.info('Lap counter finished');
        }
      })
    );

    this.sessionSubscription.add(
      events.pipe(
        filter(([event]) => event == 'alldone'),
        withLatestFrom(this.getRaceOptions(options.mode))
      ).subscribe(([[,], options]) => {
        if (options.stopfin) {
          cu.toggleStart();  // TODO: read state?
        }
      })
    );

    const peripheral = cu.peripheral;
    const profiles = this.demoProfiles?.cars;
    this.trackResults(session, qualifying, peripheral instanceof DemoPeripheral && assignments && profiles
      ? track => peripheral.setTuning(assignedCarTuning(assignments, profiles, track)) : undefined);

    if (options.mode != 'practice') {
      const start = cu.getStart().pipe(distinctUntilChanged());
      this.sessionSubscription.add(start.pipe(take(1)).subscribe(value => {
        if (value === 0) {
          cu.toggleStart();
        }
      }));
      this.sessionSubscription.add(start.pipe(pairwise()).subscribe(([prev, curr]) => {
        if (!session.started && prev != 0 && curr == 0) {
          this.logger.info('Start ' + options.mode + ' mode');
          this.trackLocked = true;
          session.start();
        } else if (options.mode == 'qualifying' && session.started && prev == 1 && curr >= 2 && curr <= 7) {
          // START stops the cars; only the next countdown starts another run.
          this.restartSession();
        }
      }));

    }

    return session;
  }

  private trackResults(session: Session, driver?: Promise<string>, tune?: (trackId?: string) => void) {
    const mode = session.options.mode;
    const demo = session.cu.peripheral.type == 'demo';
    const createdAt = new Date().toISOString();
    const id = createdAt + '-' + Math.random().toString(36).slice(2);
    const evening = session.options.evening;
    const demoQualifying = demo && mode == 'qualifying' && !!evening?.event;
    this.trackLocked = !!evening?.track;
    this.sessionTrack = evening?.track ? {...evening.track, records: {}} : undefined;
    const setups: LeaderboardItem['setup'][] = [];
    const crossings = new Map<number, {time: number, track: string}>();
    let initialized = !!evening?.track;
    let tunedTrack: string = null;
    this.sessionSubscription.add(this.tracks.tracks.subscribe(({active, list}) => {
      if (!initialized || !this.trackLocked) {
        this.sessionTrack = list.find(t => t.id == active);
        initialized = true;
      } else if (this.sessionTrack) {
        const current = list.find(t => t.id == this.sessionTrack.id);
        if (current && current.length == this.sessionTrack.length) {
          this.sessionTrack = {...this.sessionTrack, records: current.records};
        }
      }
      const trackId = this.sessionTrack?.id || '';
      if (tune && trackId !== tunedTrack) {
        tune(trackId);
        tunedTrack = trackId;
      }
    }));
    this.liveResults.next([]);
    let saving: Promise<boolean>;
    let attempted = false;
    this.saveResults = () => {
      if (demo && !demoQualifying) {
        return Promise.resolve(false);
      }
      if (saving) {
        return saving;
      }
      const active = this.latest.filter(item => item.laps > 0);
      if (!active.length) {
        if (mode == 'practice') {
          this.toast.showShortCenter('No completed laps');
        }
        return Promise.resolve(false);
      }
      const results = (mode == 'race' ? this.latest : active).slice().sort(compare.position);
      const circuit = this.sessionTrack;
      const {evening, ...options} = session.options;
      const record: RaceRecord = {
        id, startedAt: session.startedAt || createdAt, savedAt: new Date().toISOString(), options,
        event: evening?.event,
        track: circuit ? {id: circuit.id, name: circuit.name, length: circuit.length} : undefined,
        results: results.map(item => ({
          ...item, setup: setups[item.id], driver: {...item.driver}, last: [...item.last], best: [...item.best],
          times: item.times.map(row => [...row])
        }))
      };
      attempted = true;
      const store = async () => {
        if (demoQualifying) {
          record.qualifyingDriver = await driver;
          this.history.recordDemoQualifyingRun(record);
        } else {
          await this.storeResults(record, driver);
        }
      };
      saving = store().then(() => {
        if (mode == 'race') {
          this.savedHeat = session;
          if (record.event && this.session == session && results.every(item => item.finished)) {
            this.prepareBreak(session, record);
          }
        }
        if (mode == 'practice') {
          saving = null;
        }
        return true;
      }).catch(error => {
        saving = null;
        this.logger.error('Error saving results', error);
        this.toast.showLongCenter('Could not save results');
        return false;
      });
      return saving;
    };
    this.sessionSubscription.add(this.items.subscribe(items => {
      this.liveResults.next(items);
      if (demo) {
        if (items.some(item => item.time != null)) {
          this.trackLocked = true;
        }
        if (demoQualifying && !attempted && this.decidingRestart != session &&
            items.some(item => item.finished && item.laps > 0)) {
          this.saveResults();
        }
        return;
      }
      for (const item of items) {
        const previous = crossings.get(item.id);
        if (item.time == null || item.time == previous?.time) {
          continue;
        }
        this.trackLocked = true;
        const track = this.sessionTrack;
        const id = track?.id;
        if (!previous && item.car) {
          if (mode == 'race') {
            this.garage.remember(item.id, item.car);
          }
          setups[item.id] = this.garage.current[item.id];
        }
        crossings.set(item.id, {time: item.time, track: id});
        const time = item.last[0];
        if (id && previous?.track == id && time > 0 && time < (track.records[mode]?.time ?? Infinity)) {
          const date = new Date().toISOString();
          Promise.resolve(driver ?? item.driver.name).then(name => {
            this.tracks.record(track, mode, {driver: name, time, date});
          });
        }
      }
      if (attempted || this.decidingRestart == session) {
        return;
      }
      if (mode == 'race' && !session.cancelled && items.every(item => item.finished)) {
        this.saveResults();
      } else if (mode == 'qualifying' && items.some(item => item.finished && item.laps > 0)) {
        this.saveResults();
      }
    }));
    if (mode == 'qualifying' && evening?.event && session.options.time) {
      this.sessionSubscription.add(session.timer.pipe(filter(time => time == 0), take(1)).subscribe(() => {
        this.saveResults();
      }));
    }
  }

  private async prepareBreak(session: Session, record: RaceRecord) {
    try {
      const [{event, setup, targetReached}, directory] = await Promise.all([
        this.history.activeRace(), firstValueFrom(this.settings.getDirectory())
      ]);
      if (this.subscription.closed || session != this.session || event?.id != record.event.id || targetReached) {
        return;
      }
      this.breakEvent = event.id;
      this.nextGrid = directory.options(setup?.options ?? nextHeat(record.options));
      this.nextStartOrder = eventStartOrder([directory.record(record)]);
      if (this.options?.automaticBreaks) {
        this.countdown.start(event.id);
      }
    } catch (error) {
      this.logger.error('Loading next race for break', error);
      await this.toast.showLongCenter('Could not load history');
    }
  }

  private qualifyingDriver(shared?: RaceOptions['sharedCar']) {
    return this.picker.pick('driver', shared?.drivers[0], shared?.drivers, {
      qualifying: true, subHeader: shared ? `#${shared.controller + 1} · ${shared.car}` : undefined
    });
  }

  private demoQualifyingDriver(shared?: RaceOptions['sharedCar']): Promise<string> | undefined {
    if (!shared?.drivers.length) {
      return undefined;
    }
    return this.alert.create({
      header: 'Qualifying', subHeader: `Demo · #${shared.controller + 1} · ${shared.car}`,
      inputs: shared.drivers.map((name, index) => ({
        type: 'radio', label: name, value: name, checked: index == 0
      })),
      buttons: [{text: 'OK', role: 'confirm'}]
    }).then(async dialog => {
      await dialog.present();
      const {data} = await dialog.onDidDismiss<{values: string}>();
      return data?.values ?? shared.drivers[0];
    });
  }

  private async manualRaceEvent() {
    const {event, setup} = await this.history.activeRace();
    return setup ? undefined : event;
  }

  private async storeResults(record: RaceRecord, driver?: Promise<string>) {
    const configured = !!record.event;
    if (record.options.mode == 'race' && !record.event) {
      record.event = await this.manualRaceEvent();
    }
    if (driver) {
      record.qualifyingDriver = await driver;
      if (record.options.sharedCar) {
        record.results[0].driver.name = record.qualifyingDriver;
      }
    }
    await this.history.save(record);
    if (record.options.rotation && !configured) {
      await this.settings.stageNextRace(nextHeat(record.options));
    }
    this.toast.showShortCenter('Results saved').catch(error => {
      this.logger.error('Error showing toast', error);
    });
  }

  ngOnDestroy() {
    if (this.session?.options.mode == 'qualifying') {
      this.saveResults();
    }
    if (this.sessionSubscription) {
      this.sessionSubscription.unsubscribe();
    }
    this.subscription.unsubscribe();
  }

  ionViewDidEnter() {
    this.backButtonSubscription = this.app.backButton.subscribe(async () => {
      
      if (await this.menuCtrl.isOpen()) {
        await this.menuCtrl.close();
        return; 
      }

      if (await this.popover.getTop()) {
        await this.popover.dismiss();
        return;
      }

      if (await this.modalCtrl.getTop()) {
        await this.modalCtrl.dismiss();
        return;
      }

      const alert = await this.alertCtrl.getTop();
      if (alert) {
        if (alert.backdropDismiss) {
          await alert.dismiss();
        }
        return;
      }

      this.onExitApp();
    });
  }

  ionViewWillLeave(){
    if (this.session?.options.mode == 'qualifying') {
      this.saveResults();
    }
    this.backButtonSubscription.unsubscribe();
  }

  async restartSession(options = this.session?.options): Promise<void> {
    const session = this.session;
    if (!session || this.decidingRestart == session) {
      return;
    }
    const demo = session.cu.peripheral.type == 'demo';
    if (demo && this.mode != 'qualifying') {
      this.session = this.startSession(session.cu, options);
      return;
    }
    if (this.mode == 'race' && session.finished.value && !session.cancelled && this.latest.some(item => item.laps)) {
      if (this.savedHeat != session && !this.latest.every(item => item.finished)) {
        // A late crossing must not autosave a heat the user is deciding whether to discard.
        this.decidingRestart = session;
        try {
          const alert = await this.alert.create({
            message: 'Some cars have not finished. Save this race before restarting?',
            buttons: [
              {text: 'Cancel', role: 'cancel'},
              {text: 'Discard', role: 'destructive'},
              {text: 'Save results', role: 'save'}
            ]
          });
          await alert.present();
          const {role} = await alert.onDidDismiss();
          if (this.session != session) {
            return;
          }
          if (role == 'destructive') {
            this.session = this.startSession(session.cu, options);
            return;
          }
          if (role != 'save') {
            if (this.latest.every(item => item.finished)) {
              this.saveResults();
            }
            return;
          }
        } finally {
          this.decidingRestart = null;
        }
      }
      if (!await this.saveResults() || this.session != session) {
        return;
      }
      if (options == session.options && options.rotation) {
        this.decidingRestart = session;
        try {
          const modal = await this.modalCtrl.create({
            component: RaceSettingsComponent, cssClass: 'wide-dialog',
            componentProps: options.evening && !options.evening.track ? nextHeat(options) : await this.settings.nextRaceSettings()
          });
          await modal.present();
          const {data} = await modal.onDidDismiss<RaceOptions>();
          if (!data || this.session != session) {
            return;
          }
          options = data;
        } finally {
          this.decidingRestart = null;
        }
        await this.settings.setRaceSettings(options);
        return;
      }
    } else if (this.mode == 'qualifying') {
      const saved = this.saveResults();
      const shared = options.sharedCar;
      if (shared && this.latest.some(item => item.laps)) {
        this.decidingRestart = session;
        try {
          if ((!await saved && (!demo || !!session.options.evening?.event)) || this.session != session) {
            return;
          }
          const driver = await this.qualifyingSelection;
          if (this.session != session) {
            return;
          }
          options = {...options, sharedCar: {...shared, drivers: nextQualifyingLineup(shared.drivers, driver)}};
        } finally {
          this.decidingRestart = null;
        }
      }
    }
    this.session = this.startSession(session.cu, options);
  }

  cancelSession() {
    if (this.session) {
      this.session.stop();
    }
  }

  private getRaceOptions(mode: string) {
    switch (mode) {
      case 'race':
        return this.settings.getRaceSettings();
      case 'qualifying':
        return this.settings.getQualifyingSettings().pipe(
          switchMap(options => options.evening ? from(this.history.activeRace()).pipe(
            switchMap(({event, sessions}) => event?.id == options.evening.event.id &&
              options.sharedCar && !sessions.some(record => record.options.mode == 'race')
              ? of({...options, evening: {...options.evening, event}})
              : this.settings.getQualifyingSettings(false)),
            catchError(error => {
              this.logger.error('Restoring event qualifying', error);
              this.toast.showLongCenter('Could not load history');
              return of(undefined);
            })
          ) : of(options))
        );
      default:
        return of(new RaceOptions('practice'));
    }
  }

  async newTrack() {
    const id = await this.tracks.edit(undefined, false);
    if (id && !this.trackLocked) {
      await this.tracks.select(id);
    }
  }

  toggleSpeech() {
    if (this.options) {
      this.settings.setOptions(Object.assign({}, this.options, {speech: !this.options.speech}));
    }
  }

  toggleYellowFlag() {
    if (this.session) {
      this.session.toggleYellowFlag();
    }
  }

  private async analyze() {
    const modal = await this.modalCtrl.create({
      component: RaceAnalysisComponent, cssClass: 'wide-dialog', componentProps: {results: this.liveResults.asObservable()}
    });
    await modal.present();
  }

  showMenu(event: Event) {
    const demo = this.session?.cu.peripheral.type == 'demo';
    return this.popover.create({
      component: RmsMenu,
      componentProps: {
        mode: this.mode,
        items: this.session && this.mode == 'race' && !demo ? this.items : null,
        analyze: this.session ? () => this.analyze() : null,
        save: this.session && this.mode == 'practice' && !demo ? this.saveResults : null,
        active: this.session && !this.session.finished.value && this.mode != 'practice',
        restart: () => this.restartSession(),
        cancel:  () => this.cancelSession()
      }, 
      event: event
    }).then(menu => {
      menu.present();
    });
  }

  // see https://github.com/ngx-translate/core/issues/330
  private getTranslations(key: string, params?: Object) {
    return this.translate.stream(key, params);
  }

  onExitApp() {
    this.alert.show({
      message: 'Exit Open Lap?',
      buttons: [{
        text: 'Cancel',
        role: 'cancel',
      }, {
        text: 'OK',
        handler: () => this.exit()
      }]
    });
  }

 private exit() {
    this.logger.info('Exiting application');
    if (this.cu.value) {
      this.cu.value.disconnect().catch(error => {
        this.logger.error('Error disconnecting from CU:', error);
      }).then(() => {
        this.app.exit();
      });
    } else {
      this.app.exit();
    }
    this.logger.info('Exited application');
  }
}
