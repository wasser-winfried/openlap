import type { Championship } from './championship';
import type { RaceRecord } from './race-history.service';

function alternate(chars: string[], available: (prefix: string) => boolean, prefix = '', from = 0, length = 0): string {
  if (length == 3) {
    return available(prefix) ? prefix : undefined;
  }
  const seen = new Set<string>();
  for (let i = from; i <= chars.length - (3 - length); i++) {
    const char = chars[i];
    if (!seen.has(char)) {
      seen.add(char);
      const code = alternate(chars, available, prefix + char, i + 1, length + 1);
      if (code) {
        return code;
      }
    }
  }
  return undefined;
}

export function championshipStartDates(championships: readonly Championship[], records: readonly RaceRecord[]) {
  const first = new Map<string, string>();
  for (const {options, event, startedAt} of records) {
    if (options.mode == 'race' && event && (!first.has(event.id) || startedAt < first.get(event.id))) {
      first.set(event.id, startedAt);
    }
  }
  const dates = new Map<string, string>();
  for (const series of championships) {
    const actual = series.events.map(event => first.get(event.id)).filter(Boolean).sort()[0];
    const date = actual?.slice(0, 10) ?? series.events.map(event => event.setup?.date).filter(Boolean).sort()[0];
    if (date) {
      dates.set(series.id, date);
    }
  }
  return dates;
}

export function championshipCodes(championships: readonly Championship[], records: readonly RaceRecord[]) {
  const dates = championshipStartDates(championships, records);
  const entries = championships.flatMap(series => {
    const date = dates.get(series.id);
    if (!date) {
      return [];
    }
    const chars = series.name.normalize('NFKD').toUpperCase().match(/[\p{L}\p{N}]/gu) ?? [];
    const prefix = chars.length ? chars.slice(0, 3).join('') + '0'.repeat(Math.max(0, 3 - chars.length)) : 'CHP';
    return [{id: series.id, chars, date, base: `${prefix}-${date.slice(0, 7)}`}];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const counts = new Map<string, number>();
  for (const {base} of entries) {
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  const natural = entries.map(entry => counts.get(entry.base) > 1 ? `${entry.base}-${entry.date.slice(8)}` : entry.base);
  const reserved = new Set(natural);
  const used = new Map<string, number>();
  const codes = new Map<string, string>();
  const assign = (i: number, tried: Set<string>): boolean => {
    const {id, date, chars} = entries[i];
    const take = (code: string) => {
      if (tried.has(code)) {
        return false;
      }
      tried.add(code);
      const owner = used.get(code);
      // A series with no alternatives can take the code if its owner can switch.
      if (owner != null && !assign(owner, tried)) {
        return false;
      }
      used.set(code, i);
      codes.set(id, code);
      return true;
    };
    if (!used.has(natural[i]) && take(natural[i])) {
      return true;
    }
    return !!alternate(chars, candidate => {
      const code = `${candidate}-${date}`;
      return !reserved.has(code) && take(code);
    }) || take(natural[i]);
  };
  entries.forEach((_, i) => {
    assign(i, new Set());
  });
  return codes;
}
