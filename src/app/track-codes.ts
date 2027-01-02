import type { Track } from './services/tracks.service';
import { prefix } from './vehicle-codes';

export const trackCodeLength = 8;

type TrackIdentity = Pick<Track, 'name' | 'aliases'> & {id?: string};

function nameKey(value: string) {
  return value.trim().toLowerCase();
}

export function trackAliases(name: string, aliases: string[]) {
  const seen = new Set([nameKey(name)]);
  return aliases.map(alias => alias.trim()).filter(alias => {
    const key = nameKey(alias);
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function trackNames(track: TrackIdentity) {
  return new Set([track.name, ...(track.aliases ?? [])].map(nameKey));
}

export function matchTrack<T extends TrackIdentity>(tracks: T[], incoming: TrackIdentity): T | undefined {
  const names = trackNames(incoming);
  const matches = tracks.filter(track => (incoming.id && track.id == incoming.id) ||
    [...trackNames(track)].some(name => names.has(name)));
  if (matches.length > 1) {
    throw new Error('Ambiguous track identity');
  }
  return matches[0];
}

export function trackCode(name: string, used: ReadonlySet<string>) {
  const base = (prefix(name) || 'TRK').padEnd(3, '0');
  if (!used.has(base)) {
    return base;
  }
  for (let i = 2; i < 36 ** 3; i++) {
    const suffix = i < 1000 ? String(i) : i.toString(36).toUpperCase();
    const code = base.slice(0, 3 - suffix.length) + suffix;
    if (!used.has(code)) {
      return code;
    }
  }
  throw new Error('No available track code');
}

export function trackCodes(list: Track[]) {
  const used = new Set(list.map(track => track.code).filter(Boolean));
  return list.map(track => {
    if (track.code) {
      return track;
    }
    const code = trackCode(track.name, used);
    used.add(code);
    return {...track, code};
  });
}
