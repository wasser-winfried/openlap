# Open Lap [![CI build status](https://img.shields.io/github/actions/workflow/status/tkem/openlap/ci.yml)](https://github.com/tkem/openlap/actions/workflows/ci.yml)

Open Lap is a simple, no-nonsense slot car race management app for
Carrera® DIGITAL 124/132 systems.

In a nutshell, Open Lap lets you

- connect your desktop browser or mobile device via Bluetooth LE using
  [Carrera® Bluetooth
  Connect](https://carrera-toys.com/products/20030369-carrera-bluetooth-connect)
  (formerly AppConnect®).
- take it easy during free practice, go for fastest lap in qualifying,
  or compete in lap or time based race sessions.
- get informed about important events, such as fastest lap or low fuel
  conditions, by personalized voice messages.
- adjust vehicle speed, brake force and fuel tank size for each car
  individually.
- measure up to three intermediate or sector times (S1, S2, S3) using
  [Carrera® Check
  Lane](https://carrera-toys.com/products/20030371-check-lane) or
  compatible equipment.
- send out the pace car in case of emergency, or temporarily disable
  lap counting during a "yellow flag" phase.

### Tuning, tracks and live timing

- **Garage** keeps the same car selected across **Details**, **Tuning**,
  **Controllers** and **History**. Switching tabs keeps unsaved edits.
  Use **Details → New** to create a car without changing controller
  settings. Names identify cars in saved results, so give each physical
  car a distinct name. Deleting a profile in Details keeps its history.
  The `/tuning` shortcut opens Garage on the Tuning tab.
- In Garage, choose DIGITAL 124 or 132. Search by model, team, driver,
  manufacturer, racing number (`#23`), article number or EAN. Try
  `Heart of Racing`, `30995` or `4007486309951` under DIGITAL 132.
  **Load** previews the details. Check the editable team/driver and racing
  number inferred from the title, scale and series before saving. Source
  links open the original listings. Tap a thumbnail to select another
  photo before saving. The Garage tries the manufacturer's images first,
  then retailer images when available. Shopify images are stored locally;
  **Online only** photos are links to retailer servers and require an
  internet connection in the Garage and leaderboard. Use **Car image**
  to replace one with a local photo. Load an existing car from the catalog
  again to add the new image choices.
- Searches run locally against a merged index: the first 250 listings
  from the current Carrera collection, plus retained models from earlier
  updates, Carrera Slots listings and individually verified references
  such as Slot Car-Union. The app matches short and full article numbers
  and EANs, preferring Carrera data. It does not send search terms to
  dealers. The bundled index remains available if the live feed fails.
  Refresh it with `node --experimental-strip-types scripts/update-catalog.mjs`
  on Node 22.18 or newer. The script checks official product pages for
  missing barcodes and retains prior entries, so coverage is not exhaustive.
- A timing sensor crossing marks controllers 1–6 active for 30 seconds.
  The Control Unit cannot identify the physical car. In Garage, select
  the suggested or another car and **Assign** it for the next practice
  or qualifying session. Confirmations reset on disconnect. Races use
  the assignments in race setup; tap **Load** to accept a suggestion.
- **Last sent** shows the most recent speed, brake and tank commands
  dispatched per controller for the selected device (0–15, dash if
  unknown). The timestamp is for the latest command. Devices without
  an address use the backend and device name. This is not a readback
  or acknowledgement, and changing cars or using hardware buttons
  may make the values obsolete.
- Garage history compares saved runs by name, showing lap times, best
  laps per track and the settings sent during this connection before
  the first crossing. Fuel is the mean of available per-run consumption
  estimates. Set track length in metres under **Settings → Tracks** to
  measure distance for future runs. Sessions that change circuits or
  track length are excluded from track and distance totals.
- **History → Setup comparison** groups runs by track and the speed,
  brake and tank values last sent before the first crossing. Each row
  shows the number of runs and laps, best lap and average across all
  laps. The gap is relative to the fastest average in that group.
  A dash means a setting was not sent. Runs without recorded settings
  remain in history but not in the comparison. The unknown-track group
  may include different layouts.
- In **Garage → Tuning**, set **Global defaults** on the speed, brake and
  fuel tabs. New cars copy these values; existing cars stay unchanged.
  Use the reset arrow beside a driver to stage all three defaults for
  that controller only, even when linked. A `?` clears that setting
  locally, not on the track.
- **Tuning** remembers speed, brake and fuel settings per controller on
  this device. Select a controller and save its values as a named car
  profile, or load a profile onto another controller. Only **Apply all**
  sends the configured values to the Control Unit. Fuel tank capacity for
  controllers 5 and 6 must be set on the Control Unit itself.
- **Difficulty preset** loads speed and brake for the selected controller
  (all six when linked), without changing fuel. Adjust both sliders and
  save under a new or existing name. Loading a preset does not send it.
  Add a local JPEG, PNG or WebP image (up to 10 MB) to a controller or
  saved car profile. The leaderboard prefers the image of a profile whose
  name matches the assigned car, then the controller image. Race setup
  offers Garage cars alongside saved grids, templates and historical cars.
  Choose **New** to immediately create a Garage profile with the current defaults.
  Add photos and vehicle details later in **Garage**. Selecting a
  car does not load its tuning or send settings to the Control Unit.
- **Settings → Import / Export** transfers selected sections together or
  separately as JSON: Garage profiles (including images, links and tuning),
  saved driver names and controller assignments with colors, and tuning
  defaults, presets, controller values and controller images. Online-only
  photos remain links. Select sections before choosing a file. Review new
  entries and choose **Local** or **File** for each conflict, then confirm
  **Import**. Cars and presets match by name, controllers by number.
  Local-only entries remain. No history or device connection is transferred
  and no tuning commands are sent.
- In **Settings → Tracks**, create or select a track to record the fastest
  completed lap overall and in each session type, with driver and date.
  Select **None** to stop recording. Clearing records does not delete
  saved sessions.
- The race menu offers **Classic**, **Compact** and **Strategy** leaderboards.
  Under **Show**, choose **Driver only**, **Driver + Car** (default),
  **Car + Driver** or **Car only**. The **NO** column shows the controller
  number and a small Garage or controller photo when available. A `#`
  before the car name identifies its racing number, not the controller.
  Unassigned cars fall back to the driver. Tap the row for the full name
  and a larger image. Driver only keeps the traditional layout.
  Compact and Strategy show **AVG LAP** below **BEST LAP**, estimated
  range below **FUEL** and pit duration below the **PIT** indicator.
  Tap a driver for details, including individual pit durations measured
  from pit entry to exit. Average lap time includes stops but excludes
  the delay before the first crossing.
- With fuel enabled, range is estimated from fuel used on complete laps
  without a pit visit or refill. The strategy view estimates extra full
  tanks needed for the remaining laps, using average pace for timed
  sessions. These are estimates, not instructions sent to the car.

### Race analysis and diagnostics

- Open **Race analysis** from the live session menu or a saved session
  in **Race history**. Select lap times, position or gap to leader, move
  the lap slider and tap a driver to highlight their line. Position and
  gap compare crossings of the same lap, before incident penalties.
- **Race history → Driver profiles** groups saved laps by driver name,
  including the name entered for qualifying. Head-to-head counts who
  finished ahead in races where both drivers finished and each name
  appeared once. Use distinct names for different drivers.
- **Settings → Protocol monitor** shows the last 200 incoming messages,
  suppressing repeated identical status frames. Pause to inspect or copy
  the log. Monitoring sends no commands and does not pause the race.

Some features, such as the start light and pace car buttons, will
require Carrera® Control Unit firmware version 5331 or higher.
Carrera® Check Lane support requires at least firmware version 5336.

Open Lap is available as a [Progressive Web
App](https://en.wikipedia.org/wiki/Progressive_web_applications) for
use with modern desktop browsers at
[https://tkem.github.io/openlap/](https://tkem.github.io/openlap/).

To use this with Carrera® Bluetooth Connect, you'll need a Bluetooth
4.0 or higher adapter and a recent version of [Google
Chrome](https://www.google.com/chrome) or [Microsoft
Edge](https://explore.microsoft.com/edge).

An Android version is available on [Google
Play](https://play.google.com/store/apps/details?id=at.co.kemmer.openlap).
You may also want to join the [Beta testing
program](https://play.google.com/apps/testing/at.co.kemmer.openlap) to
preview unreleased versions.

An iOS version, maintained by [Philipp
Anné](https://itunes.apple.com/us/developer/id965549566), is available
on the [App
Store](https://itunes.apple.com/us/app/open-lap/id1448048406).


For a hardware rehearsal and a five-heat rotation sheet, use the
[race-evening checklist](examples/race-evening-checklist.md).

Copying race results to Excel
------------------------------------------------------------------------

In race mode, choose **⋮ → Copy results** before restarting. Clipboard
access requires a supported browser and a secure context (HTTPS or localhost).
Each controller contributes eight rows in number order: position, controller
number, name, winner's time or gap, best lap, last lap, laps and pit stops.

In the [example championship workbook](examples/championship.xlsm), copy the
`Vorlage` sheet and paste each heat into row 24, starting at `Y24` for the
first heat, `Z24` for the second, through `AD24` for the sixth. The name
cell uses the assigned car name, or the driver name if no car was entered.
The example uses generic drivers, cars, tracks and dates. Match car
names exactly in the workbook.
Wait for all cars to finish the same lap count: the workbook expects time
gaps, not lap deficits. The workbook's VBA is not needed for pasting.

Rotating drivers and counting incidents
------------------------------------------------------------------------

In race setup, enable **Driver and car assignments** to enter names for
each controller. Blank driver fields use the configured controller names.
**Rotate drivers** moves each entered driver to the next named slot,
wrapping the last to the first. Cars stay with their controllers. Choose
this in race setup before starting the next heat; **Restart** keeps the
same assignments and resets incident counts.

Enable **Count incidents** to show **− / +** controls below each race
entry. The penalty defaults to two seconds per incident and can be set
to zero. After the race, use **Race history → Edit incidents → Save
results** to correct counts. Penalties are reported separately and never
change measured times, positions or the eight-row clipboard format.

Race history and export
------------------------------------------------------------------------

Completed races are saved automatically. If the finish flag is out but
some cars have not finished, restarting offers **Save results**, **Discard**
or **Cancel**. Saved unfinished drivers receive no event points. In CSV,
unavailable lap times are blank.

**Drivers**, qualifying, race assignments and templates share a driver
picker. Choose an existing driver or **New** to save a name locally for
future selections, without reserving a controller. The picker includes
configured drivers, saved grids, templates and historical participants.
Use **+ Driver** to build an ordered list and tap a name to remove it
from that list only.

For **Qualifying → One car for all drivers**, choose a controller and
select a car or choose **New**. Only that controller is timed.
Select drivers in running order or leave the list empty to choose
each time. Confirm or change the suggested driver for each run.
**Restart** after a completed lap saves the result and suggests the next
driver, wrapping back to the first. Restarting without a lap repeats the
same suggestion. This overrides the Garage assignment for qualifying only.

For regular single-driver qualifying,
select the driver for each run, independently of the controller's
configured name. After at least one complete lap, finishing, choosing
**Restart**, or pressing **START** to stop and **START** again for a new
countdown saves the run. In free practice use **⋮ → Save results**.
Saving again updates that practice session.

Open **Race history** from the main menu, even when disconnected. Select
one or more sessions for export or deletion. Records stay in local app or
browser storage until deleted; clearing site data or uninstalling the app
can remove them. Resetting preferences does not clear history.

Exports are ordered oldest first and numbered from 1 within the selection.
The browser downloads a file; the native app opens the share sheet.

- **CSV**: UTF-8, semicolon-separated, one row per controller per heat.
  `Driver` identifies the assigned or qualifying driver; `Name` is the
  controller name. `Car`, `Incidents` and `PenaltyMs` report the assignment,
  count and total penalty. Times are milliseconds. Lapped cars have a lap
  deficit instead of a time gap.
- **JSON**: session settings, results, raw crossing timestamps (`times`)
  and completed lap and sector durations (`lapTimes`) in milliseconds.
- **Excel**: a macro-free `.xlsx` workbook with an overview, results,
  lap and sector times, incidents, driver and car statistics, a driver/car
  matrix of average lap times and lap charts. Statistics use completed
  laps across the selection; standard deviation measures lap consistency.
  Without an assigned car name, the controller number identifies the car.

Championships
------------------------------------------------------------------------

Open **Championships**, enter a name and the number of best events to
count per driver, then save. Name an event and choose **Start**. Completed
races are assigned to the event active when they are saved. Race setup
shows that event. Starting or resuming another event pauses the previous
one. Pause to run standalone races. Practice and qualifying never count.

Use the same driver names across rotations (spaces at the ends are
ignored). Each driver must appear exactly once in every heat, finish it
and match that heat's highest lap count among controllers 1–6. Incomplete
entries receive no points. Lowest total time including penalties wins;
fastest lap breaks ties. An exact tie shares the place and points, skipping
the next place. Places 1–6 default to 6–1 points respectively. Set the
six nonnegative integer values in **Championships** and save to apply
them to the entire season, including earlier events. Use **Bonus points**
to add or remove extra points per driver.

Event and overall standings are provisional while counting open events.
**Finalize event** stops new heats being assigned. Editing incidents or
deleting a heat in race history still recalculates finalized standings.
Each driver's highest-scoring N events count, preferring better finishes
for equal scores. Equal totals are resolved by most wins, then most
second places and so on, using only counted events. Remaining ties share
the position.

### Moving one championship between computers

1. Finish saving the evening's heats. In **Championships**, select the
   series and choose **Export championship**. Take the `.openlap.json`
   file to the next computer. It contains only this series, its events,
   bonuses, scoring, template and associated races, including assignments,
   incidents, timestamps and sectors. It does not transfer unrelated
   history, practice, qualifying, device settings or local driver profiles.
2. On the other computer choose **Championships → Import championship**,
   even if there are no championships yet. Do not create a second series
   with the same name. Review the new events and heats. Choose **Local**
   or **File** for each conflict, then confirm. Cancel leaves storage
   unchanged. A newly imported active event is paused: choose **Resume**
   to continue it or start a new event at the next venue.
3. Export again after racing. When returning to the first computer,
   import the newer file. Identical heats are skipped. Local-only heats
   and events stay; deletions are not synchronized. A changed heat is
   replaced only if you choose **File** for that heat. Before updating
   an existing series Open Lap exports a `backup-` file; keep that copy.
   Importing a backup also merges rather than deleting newer heats.

The transfer is offline, not a live synchronization service. Use the
dedicated championship file, not Excel or the **Race history** JSON
report. Unrelated series or events with colliding names or identifiers
cannot be merged. Keep the files private: they contain names and results.

### Race templates

Choose **Race template** to save a driver pool and a car pool using
**+ Driver** and **+ Car**, race rules and an optional starting grid for up to six
controllers. Pools can contain more than six names. In **Race**, while
an event is active, choose **Load template** to reset the form to the
saved grid and rules. Enable **Driver and car assignments** to pick from
the pools or create a driver with **New**. **Rotate drivers** moves only the
selected drivers. For automatic rotation choose **After each saved heat**:

- **Rotate drivers** keeps cars on their controllers. Drivers move to
  the next controller.
- **Rotate cars** keeps continuing drivers on their controllers. Recode
  the cars on the track to match the new assignments before starting.

Enter one distinct driver and car per occupied controller, starting at
number 1. Add extra drivers under **Waiting drivers** in queue order.
After each saved heat the first waiting driver enters and one driver
joins the back of the queue. With an unchanged grid, each driver runs
each car once in as many heats as there are drivers. Review or edit the
next grid via **Restart** or **Race** before pressing **Start**.
No car settings are sent by rotation.

Do not reload the template between heats unless you
want the original grid. The fuel setting is a reminder: set the physical
Control Unit switch at the track. Importing does not change the switch.

### Championship spreadsheets

Choose **Excel** on **Championships** to export the selected championship,
including paused and provisional events. The workbook includes the same
detail as a history export, plus overall standings, a sheet per event
with car assignments and raw heat times, and points progression after
each event. Event totals include penalties. Crossed-out scores are outside
the best N. Event sheets number heats within the event; the overview and
detail sheets number all exported sessions chronologically.

Both Excel reports use the app language and numeric Excel durations.
The charts are native, editable Excel charts linked to lap times and
points progression. To try a scoring change, edit the incident count or
per-incident duration on **Incidents**, the raw time on **Results**, the
place values on **Points**, or the bonus on an event sheet. Formulas update penalties, event totals,
places, points, best-N selection and championship standings. The six
place columns count finishes used for tie-breaking.

The workbook keeps the exported row order, eligibility, fastest laps,
lap statistics and best-N setting. Read the position column after edits;
filter rather than sorting or moving rows, since formulas and charts
refer to specific rows. Workbook changes do not update Open Lap.
Make official corrections in the app and export again.

Building from Source
------------------------------------------------------------------------

Open Lap is built using [Ionic](https://ionicframework.com/) and
[Apache Cordova](https://cordova.apache.org/).  To install the
necessary dependencies, first run

```
npm install
```

To test and develop the app in your browser, please follow the Ionic
CLI [installation
guide](https://ionicframework.com/docs/installation/cli), then run


```
ionic serve
```

To build the app version, please make sure you have everything needed
for [Android](https://ionicframework.com/docs/installation/android) or
[iOS](https://ionicframework.com/docs/installation/ios) development.
Then simply run

```
ionic cordova build android
```

or

```
ionic cordova build ios
```

Please refer to the [Ionic CLI](https://ionicframework.com/docs/cli/)
documentation for further information on how to run the application on
an actual device, or in a Web browser or emulator for testing.


Contributing Translations
------------------------------------------------------------------------

If you'd like to see Open Lap in your native language, start by having
a look at the existing [translations](./src/assets/i18n).  Open Lap
uses [ngx-translate](http://www.ngx-translate.com/) for
internationalization, which stores translations as simple
[JSON](http://www.json.org/) files.  Just take one of the existing
files and replace all foreign language text as you see fit.  When
you're done, please open a new issue - or even a full-fledged pull
request, if you like - for submitting your translations.


License
------------------------------------------------------------------------

Copyright (c) 2016-2026 Thomas Kemmer.

Translations: Haarman (Nederlands), SdiF (Italiano), Maikeru
(Español), nico12 (Français), Ludevik (Slovak), Ilduario (Português),
Antoni-Czaplicki (Polish), bembee (Hungarian).

iOS support: [softyde](https://github.com/softyde),
[elliot2extreme](https://github.com/elliot2extreme).

Licensed under the [Apache License, Version
2.0](http://www.apache.org/licenses/LICENSE-2.0).

Carrera® and Carrera AppConnect® are registered trademarks of Carrera
Toys GmbH.

Open Lap is not an official Carrera® product, and is not affiliated
with or endorsed by Carrera Toys GmbH.

Thanks to Stephan Heß (a.k.a. [slotbaer](http://www.slotbaer.de/)) for
doing all the hard work.
