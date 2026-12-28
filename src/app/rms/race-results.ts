import { TimePipe } from '../shared/time.pipe';
import { LeaderboardItem } from './leaderboard';

function spreadsheetText(value: string) {
  return value.replace(/[\t\r\n]+/g, ' ').replace(/^\s*[=+@-]/, "'$&");
}

export function formatRaceResults(items: LeaderboardItem[]): string {
  const time = new TimePipe();
  const leader = items.find(item => item.position == 0);
  return [...items].sort((a, b) => a.id - b.id).map(item => {
    const behind = leader.laps - item.laps;
    let result = time.transform(item.time, 'm:ss.sss');
    if (item.position && result) {
      result = behind ? `+${behind} ${behind == 1 ? 'Lap' : 'Laps'}` :
        time.transform(item.time - leader.time, '+s.sss');
    }
    // Keep one cell per line and prevent spreadsheet formulas in driver names.
    const name = spreadsheetText(item.car || item.driver?.name || '');
    return [
      item.position + 1, item.id + 1, name, result,
      time.transform(item.best[0], 's.sss'), time.transform(item.last[0], 's.sss'),
      item.laps, item.pits
    ].join('\r\n');
  }).join('\r\n');
}
