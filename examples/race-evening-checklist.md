# Open Lap · Track rehearsal

**Date:** ____________  **Circuit:** ______________________  **Operator:** __________________

**Build:** ____________  **Device / browser:** __________________  **Control Unit firmware:** _______

Use a **test championship** and a **copy** of the [example workbook](championship.xlsm).
Keep the official event paused. Use the same device, browser profile and app address all evening.

## 1. Connect and check timing

- [ ] Connect the physical Control Unit, not the Demo Control Unit. Check the firmware version and controller numbers. Connect the device to power.
- [ ] In **Freies Training**, cross the line twice with each car. Verify one completed lap per car. If installed, check sector order and pit detection.
- [ ] Choose **⋮ → Ergebnisse speichern**, drive another lap and save again. **Rennverlauf** should show one updated practice session, not two.
- [ ] With cars stopped, reconnect once. Confirm new crossings register once, not twice.

## 2. Qualify two drivers on the same car

- [ ] Start **Qualifying**, enter `Test A` and complete two laps. Note best lap: __________ s.
- [ ] Press physical **START** once to stop, then again for the countdown. Enter `Test B` when prompted. Complete two laps. Best lap: __________ s.
- [ ] Choose **⋮ → Neustart** and confirm. Check **Rennverlauf** for two distinct results with the right names, controller and best laps. An empty run must not add a result.

## 3. Run two short races

- [ ] In **Meisterschaften**, create a test championship, set **Best Race Events to count** to 1 and save. Choose **Keine** under **Rennveranstaltung einrichten** for this manual rotation test. Start a test Race Event and verify its name in **Rennen**.
- [ ] Set two drivers, three laps, **Alle Runden beenden**, **Abflüge zählen** and 2 seconds per incident. Enable **Fahrer und Autos zuordnen**.
- [ ] Race 1: assign A to car 1 and B to car 2. Tap **+ + −** for A. After a position change, the count must stay with car 1. Finish both cars and wait for **Ergebnisse gespeichert**.
- [ ] Race 2: reopen **Rennen** and tap **Fahrer rotieren** once. Check A is now on car 2, B on car 1, counts zero. Finish both cars. Check two races, not four sessions, count in the event.

| Driver | Race 1 time | Race 2 time | Penalty | Expected total | App total |
|:-------|:------------|:------------|:--------|:---------------|:----------|
| Test A |             |             | +2 s    |                |           |
| Test B |             |             | 0 s     |                |           |

- [ ] In **Rennverlauf → Abflüge bearbeiten**, change A's first count from 1 to 2 and save. A's total must increase by 2 s; raw race times and positions must not change.
- [ ] Finalize the **test** event. In a standalone race, stop one car before the winner finishes. Choose **Neustart → Abbrechen**, then **Neustart → Ergebnisse speichern**. Verify **Unvollständig** for the stopped car and no new test event points.

**Go / no-go:** If timing, driver identity or saves disagree, keep an independent paper record and resolve the discrepancy before using the app for official scoring.

# Open Lap · Race evening

**Date:** ____________  **Championship:** ____________________  **Race Event:** __________________

**Laps per race:** ______  **Penalty per incident:** ______ s  **Best events counted:** ______

## 1. Prepare the official event

- [ ] Select the official championship in **Meisterschaften**. Start **Neue Rennveranstaltung** or resume the correct event. Check its name in race setup. Keep it active until the last race is saved.
- [ ] Restore official lap count and driver count after rehearsal. Check **Alle Runden beenden**, fuel, pit and penalty settings. Use one distinct, consistent name per driver.
- [ ] In Microsoft Excel, duplicate **Vorlage**. Match driver order, initial car order and exact car names to the first race. Use a separate workbook copy; macros are not needed for pasting.

## 2. Repeat for each race

- [ ] Before starting, read out controller, car and driver. With **Feste Fahrzeuge**, verify the automatic rotation in **Rennen**. Only use **Fahrer rotieren** manually when automatic rotation is off.
- [ ] Set **Rennpause** (default: five minutes, manual). During the break, verify the next assignments. Start the race manually when everyone is ready.
- [ ] Check counters start at zero. Record incidents against the correct car using **+ / −**. Wait for all finishers and the saved confirmation. Check **Rennverlauf** before rotating.
- [ ] Before restarting, choose **⋮ → Ergebnisse kopieren**. Paste at the cell below. Check eight rows per controller, including the car name, winner's time and signed gaps. The workbook expects equal laps.

**Five-driver rotation** · A–E are the drivers initially on controllers 1–5. Cars stay fixed.

| Race | #1 | #2 | #3 | #4 | #5 | Paste | Saved | Pasted | Incidents / notes |
|:-----|:---|:---|:---|:---|:---|:------|:------|:-------|:------------------|
| 1    | A  | B  | C  | D  | E  | Y24   |       |        |                   |
| 2    | E  | A  | B  | C  | D  | Z24   |       |        |                   |
| 3    | D  | E  | A  | B  | C  | AA24  |       |        |                   |
| 4    | C  | D  | E  | A  | B  | AB24  |       |        |                   |
| 5    | B  | C  | D  | E  | A  | AC24  |       |        |                   |

**Unfinished race:** After the flag, **Neustart** offers **Abbrechen** (keep waiting), **Ergebnisse speichern** (keep incomplete results) or **Verwerfen** (discard). An incomplete driver receives no event points. If saving fails, do not restart or clear storage; record the leaderboard first.

## 3. Verify and back up

- [ ] Confirm every driver completed each race exactly once. Check total times plus penalties, 6–5–4–3–2–1 points, fastest lap bonuses per race and **Manueller Bonus**. Clipboard data does not include penalties; enter them separately in Excel.
- [ ] In **Rennverlauf**, select only the official races. Export **CSV** and **JSON**. Open both files. Five races × five cars should give 25 CSV data rows and five JSON sessions. Check one lap, one assignment and one penalty. Save a second copy off the timing device.
- [ ] Choose **Rennveranstaltung abschließen**. Reopen the app and check **Gesamtwertung**. Do not delete official races: even finalized standings recalculate after edits or deletions.

**Backup location:** ________________________  **Verified by:** ______________________

**Issues (race / controller / expected / actual):** ______________________________________
