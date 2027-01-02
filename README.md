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

The main menu groups **Drivers**, **Garage**, **Tracks**, **Championships** and
**Race history** above **Settings**. All four are available without a
Control Unit connection, including while selecting a device.

- **Garage** keeps the same car selected across **Details**, **Tuning**,
  **Controllers** and **History**. Switching tabs keeps unsaved edits.
  These three tabs show the full vehicle image, name and available short
  code, racing number and team or driver. Tap the header to switch cars.
  Select a vehicle tile to edit it and reveal the tabs. If the Garage
  is empty, **Tuning** is available beside **New car**. Tiles show the saved
  car image and a unique **Short code**. Open Lap combines the first three
  letters or digits of the model (or car name) with the race number if
  available: `POR07`, `POR23`, `POR123`. For duplicates, Open Lap tries
  a suffix from the team or quoted variant, then a number such as `-2`.
  Before the first save, enter up to eight characters in Details or leave
  the field empty to use the suggestion. The saved code is permanent and
  identifies the car in controller assignments, grids, championships and
  results. Existing name-based references are converted once at startup.
  In portrait and strategy views the leaderboard uses this code in place
  of the car name when available. Use **New car** to create a car without changing controller
  settings. Give each physical car a distinct name. Deleting a profile in
  Details keeps its history and reserves its code.
  The `/tuning` shortcut opens Garage on the Tuning tab.
- Garage searches DIGITAL 124, DIGITAL 132, EVOLUTION and other manufacturers together.
  Enter a model, team, driver, racing number (`#23`), article number or EAN.
  No manufacturer or scale is required. Try `Vantage GT3`, `30995` or `4007486309951`.
  **Load** previews the details. For a new car, the suggested name omits
  quoted additions, the team/driver and marked racing numbers. The full model
  stays intact and the racing number is used for the short code. Enter a
  distinct name if the suggestion is already taken. Explicit names, including
  those in imported profiles, are preserved.
  Check the editable team/driver and racing
  number inferred from the title, scale and series before saving. Source
  links open the original listings. Tap a thumbnail to select another
  photo before saving. The Garage prefers the first catalog photo with verified
  transparency. If none can be verified, it uses the first usable photo in
  catalog order. The selected image is stored locally if the image host allows
  downloads. Each vehicle profile offers a manual Google Images link based on
  its details, even without a catalog match. In the Garage overview, use
  **Search for transparent photos** to check saved catalog links and matching
  catalog entries for all profiles. Review the proposed photos before saving.
  Profiles that already have a photo are not selected for replacement by default.
  **Online only** photos are links to external servers and require an
  internet connection in the Garage and leaderboard. Use **Car image**
  to replace one with a local photo. Load an existing car from the catalog
  again to add the new image choices.
- **Remove white background** is off by default, including for imported cars
  without an explicit setting. Enable it per car in the Garage to make near-white
  areas connected to the image border transparent and lightly soften the
  resulting edges in the Garage and leaderboard. The stored image is unchanged.
  New PNG and WebP uploads retain existing transparency.
  Online photos are shown unchanged if their host blocks pixel access.
- Searches run locally against a merged index: the live Carrera DIGITAL car
  collections, a bundled snapshot of publicly listed DIGITAL 124, DIGITAL 132
  and EVOLUTION cars (including the Carrera archive), retained models from earlier
  updates, confirmed Carrera DIGITAL 124/132 cars from Carrera Slots and GOKarli,
  and individually verified references from retailers such as Slot Car-Union and
  Slot32. The app matches short and full article numbers
  and EANs, preferring Carrera data. Use `#51`, `No. 51` or `Nr. 51`
  to search by racing number. It does not send search terms to
  dealers. The bundled index remains available if the live feed fails.
  Refresh it with `node --experimental-strip-types scripts/update-catalog.mjs`
  on Node 22.18 or newer. The script paginates Carrera's public product feed
  and retains prior entries. It also checks official product pages for missing
  barcodes (use `--skip-barcodes` to skip this step). Records not published
  in Carrera's feed may still be missing; linked photos need internet access.
- The same search includes a bundled selection from Slot Car-Union,
  Slot Car Corner and the official Scalextric, NSR and Slot.it sites. It includes Scalextric, NSR,
  Slot.it, RevoSlot, Sideways, Scaleauto, Policar, SCX, MR Slotcar and Thunder Slot.
  Listings for the same manufacturer and article share photos and source links.
  Try `CA52a` for a Porsche with driver details and photos from all three sources.
  The 1:32 models share [one catalog](src/assets/digital-132.json) with DIGITAL 132.
  Refresh the non-Carrera selection with `node scripts/update-special-catalog.mjs`.
  The script retains discontinued models and skips previously indexed Scalextric
  product pages. The first run can take several minutes because it checks individual
  pages. It reports progress and saves before each batch of 25 Scalextric pages,
  so rerunning after interruption skips saved listings.
  Run the two refresh scripts separately, not concurrently, since both update this file.
  `Aston No. 47` matches a **Scalextric Aston Martin Vantage GT3** marked
  **Assumed model**. Its article number, EAN and photo are unverified and left blank.
  Aston Martin Vantage searches also include NSR and Sideways models sold as ASV.
  For an unknown racing number, choose a similar livery manually to use its
  details and photos without adopting its racing number, article or EAN.
  The external search links open the selected website with your query for more listings.
  A known article such as `30779` takes priority over spelling
  differences in older names (Audi RS 5 DTM, T. Scheider, No. 10).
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
- Garage history compares saved runs by short code, showing lap times, best
  laps per track and the settings sent during this connection before
  the first crossing. Fuel is the mean of available per-run consumption
  estimates. Set track length in metres under **Tracks** to
  measure distance for future runs. Sessions that change circuits or
  track length are excluded from track and distance totals.
- **History → Setup comparison** groups runs by track and the speed,
  brake and tank values last sent before the first crossing. Each row
  shows the number of runs and laps, best lap and average across all
  laps. The gap is relative to the fastest average in that group.
  A dash means a setting was not sent. Runs without recorded settings
  remain in history but not in the comparison. The unknown-track group
  may include different layouts.
- In **Garage → Controllers**, set **Global defaults** on the speed, brake and
  fuel tabs. New cars copy these values; existing cars stay unchanged.
  Use the reset arrow beside a driver to stage all three defaults for
  that controller only, even when linked. A `?` clears that setting
  locally, not on the track.
- The **Controllers** tab remembers speed, brake and fuel settings per controller on
  this device. Select a controller and save its values as a named car
  profile, or load a profile onto another controller. **Apply all** sends
  the configured values to the Control Unit. Fuel tank capacity for
  controllers 5 and 6 must be set on the Control Unit itself.
- Edit **Speed**, **Brake** and **Fuel** directly in each car's **Tuning** tab.
  Each setting has a **Default** slider and a separate slider per track.
  Use the reset arrow beside a track to inherit the car's default again.
  In race setup, assign the cars and turn on **Apply saved car tuning**
  before pressing **Start**. The switch is off for every new setup. Only
  saved values for the race track (or the car's defaults) are sent to the
  assigned controllers; unset values remain unchanged. Driver changes do not
  affect a car's settings. When cars rotate,
  match their physical controller numbers to the new grid before applying.
- **Difficulty preset** loads speed and brake for the selected controller
  (all six when linked), without changing fuel. Adjust both sliders and
  save under a new or existing name. Loading a preset does not send it.
  Add a local JPEG, PNG or WebP image (up to 10 MB) to a controller or
  saved car profile. The leaderboard prefers the image of a profile whose
  code matches the assigned car, then the controller image. Race setup
  offers Garage cars alongside saved grids, templates and historical cars.
  Vehicle pickers sort by the displayed short code in natural order
  (e.g. `GT2` before `GT10`), with **None** first when available.
  They show the short code, racing number and team or driver
  on the first line and the model (or saved name) on the second.
  When space allows, a thumbnail appears beside the text. Hover over
  a vehicle or track thumbnail with a mouse for a larger preview.
  Choose **New** to immediately create a Garage profile with the current defaults.
  Add photos and vehicle details later in **Garage**. Selecting a car alone
  does not send settings to the Control Unit.
- Open Lap assigns driver profiles a short code when none is set. Existing
  codes are kept.
- The live qualifying and race screens show the linked championship and
  Race Event below the track.
  Leaderboard views that show vehicles use the Garage model name in smaller,
  wrapping text instead of the vehicle code. On desktop and TV layouts with
  at least a 1200 × 500 CSS-pixel viewport, a small vehicle photo appears to
  the left of the names when vehicle images are enabled. The photos share a
  common width. The photo frame follows the height of the adjacent names;
  taller photos are cropped at the top and bottom without stretching.
  If no photo is saved, an illustrated car uses the position marker's color
  for its bodywork.
- The Demo Control Unit uses the configured controller assignments and shared
  qualifying car first. It fills unassigned drivers and cars from available
  driver profiles and Garage entries, using demo placeholders only when those
  profiles run out. The leaderboard uses the assigned Garage photo when available.
  The selected track (or the Race Event track) determines
  which saved vehicle tuning overrides the defaults for the simulation.
  Drivers and cars are marked as **Demo**. After a completed demo qualifying lap,
  **Restart** suggests the next driver in the configured pool.
  Demo qualifying runs for a Race Event appear under **Qualifying → Runs**
  until the app reloads. Simulated results do not enter race history,
  track records, official rankings or exports.
- Open **Import / Export** from the **Garage**, **Drivers** or **Tracks**
  overview for JSON or CSV export. Leave **All entries** enabled or turn it
  off and select one or more entries. Exporting selected drivers does not
  include controller assignments.
  Use **Search** in long pickers to filter by name or displayed short code.
  In a multi-select picker, changing the search keeps choices already checked.
  Vehicle and track pickers show available images inline at a common width,
  cropped to the height of the row's text. Hovering does not open a preview.
  **Settings → Import / Export** transfers selected sections together or
  separately as JSON: Garage profiles (including images, links and tuning),
  driver profiles (including previous names, notes and archived drivers),
  controller assignments with colors, tracks with images, lengths and lap records, and tuning
  defaults, presets, controller values and controller images. Online images
  are saved locally on import when the host allows downloads. Select sections before choosing a file. Review new
  entries and choose **Local** or **File** for each conflict, then confirm
  **Import**. Cars match by article number or EAN, then by full model
  designation. Older entries without identifiers can match by name.
  Matching cars keep their local name and code. Unrelated cars with a
  conflicting code receive a free code. Ambiguous matches stop the import.
  Presets match by name and controllers by number.
  Local-only entries remain. No history or device connection is transferred
  and no tuning commands are sent. Track imports retain the active selection
  and faster local records. Use **JSON** for a full transfer.
  Transfer cars and tracks together to preserve car tuning overrides when
  matching tracks have different IDs.
  **CSV** supports drivers (including notes), cars with tuning levels and
  tracks with short codes and lengths. Use the exported UTF-8 semicolon header and column
  order, one `driver`, `car` or `track` per row. CSV excludes previous
  names, controller configuration, photos, links and lap records; local
  copies of those fields are retained. Car overrides are stored in an optional
  `trackTuning` column; older CSV files without that column remain importable.
- In the Garage JSON/CSV, championship or Race Event import preview, enable
  **Search vehicle catalogs** to look up cars in DIGITAL 132, DIGITAL 124, EVOLUTION
  and the bundled multi-brand selection. This is
  off for each new import. Keep profile import enabled for championship files.
  A unique match is preselected; for other cars, refine the search (e.g.
  `Porsche #23` or an article number) and choose a listing, or leave **None**.
  A missing live feed falls back to the bundled catalog.
  The import fills blank details and adds photo and source links. Select
  **Replace existing specifications** per car to prefer the catalog's nonempty
  specifications. Names, tuning, custom codes, decoders and selected images
  are not replaced by the catalog. **Local** skips catalog changes for that car.
  For older championships with car names only, selected matches update the
  corresponding Garage car or create one with default tuning. Changes are
  saved only when you confirm the import.
- **New track** in practice, qualifying, race or Race Event setup saves the
  track immediately. Cancelling setup keeps the new track in the list
  without switching the active track.
- In **Tracks**, use **New track** to create and activate a track.
  The **Short code** defaults to the first three letters or digits of
  the name, padded with zeros for short names. Numeric suffixes resolve
  collisions. Enter up to eight characters or clear the field to regenerate it.
  In **Details**, load a JPEG, PNG or WebP image (up to 10 MB) and
  save to show it on the card. Images are resized to fit 320 × 200 pixels.
  Use **Open in SoftyRoyal** to plan a layout. Paste a shared plan URL or its
  ID to link the track. Open Lap tries to save the preview locally; when
  SoftyRoyal blocks the download, the preview remains online. The current
  track image also appears in the leaderboard footer to the right of **PACE CAR / ESC**.
  Cards center the image below the track name and trim
  empty edges from local images without changing the saved image. Below
  the image, the length appears on the left and the plan ID links directly
  to SoftyRoyal on the right. To keep
  an image offline, export a PNG in SoftyRoyal and use **Load**.
  Copy the lap distance from the planner into **Track length (m)**;
  the dimensions in SoftyRoyal's track search describe the footprint, not the
  lap distance.
  Select the **Track planner** in the editor, or choose **None** to use the
  track without a planner link. For [SlotForge Circuit](https://slotforge.github.io/circuit/online/),
  export the **Track file** (`.slotforge.json`) and optionally a PNG, then select
  both together under **Import SlotForge track**. The image is saved locally.
  Select a closed lane's length and save the track. If the file has no supported
  closed lap, the current length is kept. **Export SlotForge** downloads the
  original plan to reopen in SlotForge; the tile opens the editor, not a shared plan.
  **Tracks → Import / Export** also accepts SlotForge files directly. Open Lap
  JSON and CSV include the planner, IDs, locally saved picture and full SlotForge
  plan. JSON also includes lap records and is recommended for backups because
  spreadsheet programs may truncate long CSV fields. Older files still import;
  omitted planner details and images keep their local values. Add former or
  alternative names under **Track aliases**, one per line. JSON and CSV include
  these aliases. Imports match track IDs, names and aliases without regard to
  name casing; ambiguous matches are rejected.
  Open a card to edit its details or view records under **Statistics**
  without changing the active track. Use **Active** to select a track to record the fastest
  completed lap overall and in each session type, with driver and date.
  Choose a track in the **Free Practice**, **Qualifying** or **Race** setup
  before selecting **Start**. In Free Practice, you can also change the
  track directly before the first crossing.
  The selection is remembered. **None** disables track records. A running
  session keeps its track, including the original name and length, until
  restart. Clearing records does not delete saved sessions.
- **Settings → Display** stores layout preferences on this device, separately from race
  and championship data. Automatic uses the viewport: mobile below 600 px wide or
  500 px high, tablet below 1200 px wide, otherwise desktop. Select **TV** manually
  for viewing at a distance, including on Full HD or 4K displays.
  Garage, driver and championship overviews fit at least 2 × 2 tiles on
  mobile, 3 × 3 on tablet, 5 × 4 on desktop and 8 × 6 at 4K (from 3200 CSS
  pixels wide). Tiles are sorted by short code or, if absent, by name,
  with numbers in natural order (e.g. `AST2` before `AST10`).
  Garage tiles show the short code and saved vehicle name above the photo,
  followed by the full model name. The racing number and team appear
  below it only when not already included in the model name.
  Rows grow when long names need more space.
  In Garage, Drivers and Championships, **Overview** at the top left returns
  to the tiles without saving profile edits. Use Back from the tile overview
  to leave the page.
- Adjust text size (75–150%), row density and car images independently of the
  leaderboard profile. **Fit all drivers** limits text size to the available area.
  On phones, some columns are omitted; tap a driver for details. Scroll within the
  leaderboard when the rows or timing columns cannot fit at a readable size.
- Race controls are visible by default. Automatic hiding applies during a running
  session; use the game controller button in the header to show them again.
  Enable fullscreen in Display or the race menu. Browsers require a user gesture
  to re-enter after a reload or exit; the header shortcut remains available.
  Android keeps its automatic landscape fullscreen behavior.
- The race menu offers **Classic**, **Compact**, **Extended** (default) and **Strategy**.
  **Compact** restores the original driver-only leaderboard: driver codes
  in portrait, numbers and names in landscape, and the original lap detail
  table. Tap a driver to record incidents when enabled. **Extended** keeps
  the previous Compact layout with vehicle information and telemetry.
  The following **Show** options apply to all views except **Compact**.
  Under **Show**, choose **Driver only**, **Driver + Car** (default),
  **Car + Driver** or **Car only**. The **DRIVER** and **CAR** headings follow
  the selected order. **POS** shows the current race position.
  The **CTRL** column shows the controller
  number and a small Garage or controller photo when available. A `#`
  before the car name identifies its racing number, not the controller.
  Unassigned cars fall back to the driver. Tap the row for the full name
  and a larger image. Driver only keeps the traditional layout.
  Extended and Strategy show **AVG LAP** below **BEST LAP**, estimated
  range below **FUEL** and pit duration below the **PIT** indicator.
  The driver and vehicle column, **BEST LAP** and **FUEL** align at the top of each row across
  practice, qualifying and races. Their text scales with the available space;
  with **Fit all drivers** enabled, it can shrink further on narrow screens.
  On wide displays, Extended and Strategy leave more room for names in
  practice, qualifying and races rather than enlarging the timing text indefinitely.
  In Extended only, a bold **PIT** on red beside the range means to pit this lap (less
  than two laps of fuel left). A check mark means no stop is expected
  before the finish. Extended keeps both hints within the fuel cell.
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

The `championship` branch of `wasser-winfried/openlap` is deployed to
[https://wasser-winfried.github.io/openlap/](https://wasser-winfried.github.io/openlap/)
after a successful PWA build. In the fork's **Settings → Pages**, set
**Source** to **GitHub Actions**. If the `github-pages` environment restricts
deployments to specific branches, allow `championship` there as well.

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


For a hardware rehearsal and a five-race rotation sheet, use the
[race-evening checklist](examples/race-evening-checklist.md).

Copying race results to Excel
------------------------------------------------------------------------

In race mode, choose **⋮ → Copy results** before restarting. Clipboard
access requires a supported browser and a secure context (HTTPS or localhost).
Each controller contributes eight rows in number order: position, controller
number, name, winner's time or gap, best lap, last lap, laps and pit stops.

In the [example championship workbook](examples/championship.xlsm), copy the
`Vorlage` sheet and paste each race into row 24, starting at `Y24` for the
first race, `Z24` for the second, through `AD24` for the sixth. The name
cell uses the assigned car code, or the driver name if no car was entered.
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
this in race setup before starting the next race; **Restart** keeps the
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

In **Drivers**, select a driver card to edit a profile and reveal the tabs.
With no profiles, **Controllers** is available beside **New**. Cards
show the preferred colour, short code and totals from all saved races.
Archived drivers appear last. Select **New** to create a driver without
assigning a controller. Save a name, short code, preferred color, nickname
and notes. **Controllers** assigns drivers to hardware; **History** lists
their sessions and opens the statistics and head-to-head comparison.
**Drivers → Statistics** includes standalone and championship races by
default. **All drivers** compares drivers with race results in the current
filter. Select a driver to see championship points and track times.
Expand **Car statistics** under a track to compare cars in the same columns.
Choose one championship to filter the tab without changing the
cards. Practice and qualifying remain in History. Each unique human driver
entry counts as a start, including incomplete races. Finishes require full
distance. Wins and podiums include incident penalties and allow ties. Win
rate is wins divided by starts. Track and car summaries use positive timed
laps, including those from incomplete races. Lower standard deviation means
more consistent laps. Championship points use the best-N rule, while fastest
lap counts and their bonuses cover all Race Events, including discarded ones.

In statistics and results tables, select a column heading to sort ascending,
again for descending, and a third time to restore the original order.
Sorting only changes the display, not saved positions, scoring or exports.
On narrow screens, scroll horizontally; the first column stays visible.

Opening **Drivers** creates profiles from existing names in controllers,
saved grids, templates and history. Matching ignores surrounding spaces
but preserves case and spelling. Renaming reserves the old name for that
driver so past results and bonuses stay linked without rewriting history.
Enable **Archived** and save to hide a driver from new selections without
removing existing assignments or results. Disable it to restore the driver.
Choose **Delete driver** in a profile's **Details** to remove the profile
and clear its controller assignments. The driver is no longer offered in
the picker. Saved grids, races and championship standings are not changed.
Open Lap keeps the name and its previous spellings locally so older
results still count together and do not recreate the profile.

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
**Restart** after a completed lap saves the result and suggests the driver
after the one confirmed for that run, wrapping back to the first.
Reopening event qualifying uses its last saved run to suggest the next
driver again. Restarting without a lap repeats the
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
Use **Import JSON** in Race history to restore sessions, including practice
and qualifying. Identical sessions are skipped. Review changed results
and choose **Local** or **File** before confirming. Race Event references
are retained, but this does not create championships or restore scoring rules.

- **CSV**: UTF-8, semicolon-separated, one row per controller per race.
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
  Without an assigned car code, the controller number identifies the car.

Championships
------------------------------------------------------------------------

**Championship → Race Event → Race → Lap**

A **Race Event** is one race evening. It groups the individual races
that count towards that evening's standings.

Open **Championships** and select a tile, or choose **New championship**,
enter a name, set **Best Race Events to count** per driver and save.
**Overview** returns to the tiles. **Delete championship** removes the
series and its Race Events after confirmation but keeps saved races in
Race history. Export JSON first to keep a copy of the rules and events.

Championship tiles show a code such as `STO-2026-11`, using three characters
from the name and the date of the earliest saved race. Until there is a saved
race, the earliest planned event date is used; without either date there is
no code. A collision in the same month adds the day. If the day also
matches, Open Lap tries another three characters from the name. If no
unique combination remains, Open Lap leaves that code blank.
Tiles are sorted by code (or name if there is no code) and list the number
of distinct drivers in the results, Race Events and saved races on separate
lines. A championship is **Active** if any event is active and **Paused** if
none is active but an event is paused. The newest championship stays
**Paused** when no event is active, even if all its events are final,
unless the championship has been manually completed. Older championships
are **Completed** once all their events are final.

In **Details**, choose **Finalize championship** and confirm to complete
the championship and finalize all its active and paused Race Events.
Saved races and standings remain available. Choose **Resume** to allow
new Race Events again; existing events stay final. Championship JSON
archives preserve this explicitly set status.

The main tabs are **Details** (championship settings), **Race Events**,
**Standings** and **Statistics**. Under **Race Events**, the sub-tabs show
the date below each name, earliest first, with **+ New** at the right.
Events without a configured date use the first saved race date. Undated
events appear last with a dash. Long names appear in full above the event details.
Use **Delete Race Event** in the selected event to remove just that event
from the championship. Its saved races and qualifying runs stay in Race
history, but no longer count towards the championship.
Choose **+ New**, enter a unique **New Race Event** name and choose
one of these modes under **Race Event setup**:

- **Fixed cars · Rotate drivers** (default): choose **Settings**, select
  the date and track, and assign one distinct driver and car to each
  occupied controller, starting at #1. Cars stay on their controllers.
  Each saved race advances the drivers one place. Race setup shows the
  next grid without letting you accidentally change it.
- **Flexible assignments**: choose **Settings** and select a date and
  track. Assignments are optional. You can change the grid and rotation
  between races, including using waiting drivers or rotating cars.
- **None**: choose **Start** for the original workflow. Select the track
  and grid in Race, and optionally load the championship template.
  Races without a configured evening count towards the active Race Event
  at save time if it also uses **None**.

New Race Events automatically copy the grid and participant pools from the
last event added to the same championship. If that event has no configured
controller assignments, Open Lap uses its most recent saved race, or its
inherited grid if it has not run yet. Cars without a saved vehicle code
must be selected manually. **Settings** opens an editable copy. Fixed events do not use
waiting drivers. If there is no grid to copy, the championship template or
defaults still apply. Race rules do not come from the previous event. Check
today's date and the active track before saving. In **None** mode the copied
grid pre-fills the first race without fixing its track or race rules.

For the first two modes, create tracks under **Tracks** first.
You can reuse a track on multiple dates. **Save** starts the evening
with its own copy of the championship template. Use **Race Event setup** to
edit it before the first saved race. Open **Race** to review and start
each race. The race keeps the evening and track selected at start, even
if global track settings change. Returning to an evening picks up from
its last saved race, not from another evening's grid.

Starting or resuming another Race Event pauses the previous one. Pause before
starting standalone races. Practice and qualifying do not count as races.

Before the first race in an active event, open **Qualifying** from the event.
Choose **Laps** or **Time**, then enter the number of laps or seconds per
driver (defaults: 10 laps or 120 seconds). Select the common qualifying
car and its controller independently of the race grid. Reloading the page
keeps this setup for the active event, but starts a new timed run.
The single-driver leaderboard uses the same display sizing as practice
without showing empty driver rows. Drivers take turns. The
event ranks each driver's fastest valid lap and uses that rank for the
first race. The event's **Qualifying** section also keeps each saved run
with its date, track, limit, car, controller and individual lap times.
Qualifying runs are included in championship and Race Event JSON exports.
Subsequent races show the previous race's result in reverse
order. Use this list to position the cars on the track by hand; it does
not change the controller assignments or rotation. Change the race car
assignments separately before starting the race.

### Race Event dashboard

Select a Race Event under **Championships** to see event details, event
results and saved races stacked in that order at every screen size.
The details include progress and the next controller, car and driver assignments. **Race schedule**
previews later grids, including waiting drivers. Flexible assignments
can change; the preview updates after a race is saved. Expand **Saved
races** to check each result, including incomplete finishes and incidents.

**Planned races** defaults to one rotation (one race per driver, including
waiting drivers). Without a rotation, the count is open-ended. Enter a
positive whole number and select **Save** to override it, or clear the
field and save to restore automatic counting. The target travels with
the Race Event in championship exports. Reaching it does not affect
scoring or prevent further races. Choose **Finalize Race Event** when done.

### Race breaks

Open **Race break** in an active Race Event or after a completed race.
The default is **Manual**, five minutes. Save a different whole number
of minutes or enable **Automatic** to begin a break after each fully
finished, saved Race Event race until the race target is reached.
Settings are local to this device and apply across Race Events.

Use **Start**, **Pause**, **Resume**, **+60 s** or **Skip break** while
checking the upcoming assignments. Optional **Spoken reminders** announce
one minute, ten seconds and the end of the break when speech is unmuted.
Keep the app open for reminders. The countdown is shared between the race
screen and the dashboard, but does not survive an app reload. Pausing or
finalizing the Race Event ends its break. The next race always starts
manually, even when the timer reaches zero.

### Race Event scoring

Use the same driver names across rotations (spaces at the ends are
ignored). Each driver must appear exactly once in every race, finish it
and match that race's highest lap count among controllers 1–6. Incomplete
entries receive no points. Lowest total time including penalties wins;
fastest lap breaks ties. An exact tie shares the place and points, skipping
the next place. Places 1–6 default to 6–1 points respectively. Add or
remove positions in **Details** and save to apply the nonnegative whole
points to the entire season. Places without a configured value earn zero
placement points.

**Penalty per incident (seconds)** overrides the race setting, including
for saved races that recorded incidents. Use `0` for no time penalty.
Clearing the override restores per-race settings for future races and
leaves stored rates unchanged. Official classifications from historical
imports are not recalculated.

**Fastest lap bonus per race** defaults to 1 point for new championships.
Existing championships and older imports start at 0 (disabled). Save a
nonnegative whole number to apply it to every race in the championship.
Only drivers classified for the entire Race Event compete for the bonus.
If the fastest driver misses a race, the point goes to the fastest
classified driver instead. Exact ties earn the full bonus for each driver.
A race without a valid lap by a classified driver awards no bonus.

Expand **Saved races** to see the winning time after incident penalties
and the fastest eligible lap. Winning a race earns no extra points.
Automatic bonuses and **Manual bonus** adjustments add to the driver's
Race Event points without changing their finishing position. Manual
adjustments stay separate when results or scoring settings change.

Race Event and championship standings are provisional while counting open events.
**Finalize Race Event** stops new races being assigned. Editing incidents or
deleting a race in race history still recalculates finalized standings.
Each driver's highest-scoring N events count, preferring better finishes
for equal scores. Equal totals are resolved by most wins, then most
second places and so on, using only counted events. Remaining ties share
the position.

### Championship statistics by track

Below the standings, expand a track to see all saved championship races
on that layout, including provisional and discarded results. Different
recorded lengths stay separate. Races with no track are grouped by Race
Event and excluded from car comparisons.

Wins and podiums use full-distance race times including penalties. Ties
share a place. Fastest-lap counts use Race Event eligibility even when
the bonus is disabled. Lap statistics include positive timed laps from
unfinished runs, but exclude special controllers and ambiguous driver
names. A lower standard deviation means more consistent lap times.

**Head-to-head** shows the faster car and its average advantage per lap.
Each driver who finished at full distance in both cars in the same Race
Event contributes one comparison of their two average lap times. Repeated
runs count towards those averages, not as extra comparisons. Times exclude
added penalties. Small samples, incidents and track conditions can affect
the result. These statistics never change championship points.

### Moving one championship between computers

Championship JSON version 2 uses vehicle codes. Version 3 also supports
historical Race Event classifications and race summaries without individual
lap crossings. These imports retain the recorded points and do not provide a
lap-by-lap analysis where no crossings are available. Version 4 includes
the championship code shown at export. The importer recalculates it from
the races, event dates and other championships in the destination.
Importing a version 1 file
converts vehicle names to codes. When a car matches a local profile, its
local code is used throughout the imported grids, templates and results.

1. Finish saving the evening's races. In **Championships**, select the
   series and choose **Export championship JSON** under **Details**. Take the `.openlap.json`
   file to the next computer. It contains only this series, its events,
   bonuses, scoring, template and associated races, including assignments,
   incidents, timestamps and sectors. It also includes referenced driver
   profiles (current race name, ID, code and colour only), Garage cars
   with photos and tuning, and tracks. Only lap records held by championship
   drivers travel with a track. Other session history and device settings
   stay on the original device.
2. On the other computer choose **Championships → Import championship**,
   even if there are no championships yet. Do not create a second series
   with the same name. Review the new Race Events and races. Clear **Import
   drivers, cars and tracks** to skip profile changes. With the option
   enabled, names from results or event setups also create driver profiles
   when the file has no profile for them, including previously deleted
   drivers. Matching drivers and tracks keep their local IDs.
   Driver notes, nicknames and previous names stay local. For tracks,
   **File** keeps the faster record in each category and retains categories
   missing from the file. The active track does not change. Choose **Local**
   or **File** for each conflict, then confirm. Cancel leaves storage
   unchanged. A newly imported active event is paused: choose **Resume**
   to continue it or start a new event at the next venue.
3. Export again after racing. When returning to the first computer,
   import the newer file. Identical races are skipped. Local-only races
   and events stay; deletions are not synchronized. A changed race is
   replaced only if you choose **File** for that race. Before updating
   an existing series Open Lap exports a `backup-` file; keep that copy.
   Importing a backup also merges rather than deleting newer races.

To share just one Race Event, select it and export **Race Event JSON**.
Use **Import championship** to merge it. The file includes the parent
scoring rules but not other events or the championship-wide template.
Race Event and championship **CSV** reports show event results alongside
the current full championship standings. Reports and Excel are export only.

The transfer is offline, not a live synchronization service. Use the
dedicated championship file, not Excel or the **Race history** JSON
report. Unrelated series or events with colliding names or identifiers
cannot be merged. Keep the files private: they contain names and results.

### Race templates

Choose **Race template** to save a driver pool and a car pool using
**+ Driver** and **+ Car**, race rules and an optional starting grid for up to six
controllers. Pools can contain more than six names. In **Race**, while
a Race Event without a setup is active, choose **Load template** to reset the form to the
saved grid and rules. Enable **Driver and car assignments** to pick from
the pools or create a driver with **New**. **Rotate drivers** moves only the
selected drivers. For automatic rotation choose **After each saved race**:

- **Rotate drivers** keeps cars on their controllers. Drivers move to
  the next controller.
- **Rotate cars** keeps continuing drivers on their controllers. Recode
  the cars on the track to match the new assignments before starting.

Enter one distinct driver and car per occupied controller, starting at
number 1. Add extra drivers under **Waiting drivers** in queue order.
After each saved race the first waiting driver enters and one driver
joins the back of the queue. With an unchanged grid, each driver runs
each car once in as many races as there are drivers. Review or edit the
next grid via **Restart** or **Race** before pressing **Start**.
No car settings are sent by rotation.

Do not reload the template between races unless you
want the original grid. The fuel setting is a reminder: set the physical
Control Unit switch at the track. Importing does not change the switch.

### Championship spreadsheets

Choose **Excel** on **Championships** to export the selected championship,
including paused and provisional events. The workbook includes the same
detail as a history export, plus overall standings, a sheet per Race Event
with car assignments and raw race times, and points progression after
each event. Event totals include penalties. Crossed-out scores are outside
the best N. Race Event sheets number races within the event; the overview and
detail sheets number all exported sessions chronologically.

Both Excel reports use the app language and numeric Excel durations.
The charts are native, editable Excel charts linked to lap times and
points progression. To try a scoring change, edit the incident count or
per-incident duration on **Incidents**, the raw time on **Results**, the
place values or fastest lap bonus on **Points**, or the manual bonus on
a Race Event sheet. **Results** shows the automatic bonus for each race.
Formulas update penalties, event totals,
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
