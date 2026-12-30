import type { Track } from './services/tracks.service';
import { prefix } from './vehicle-codes';

export const trackCodeLength = 8;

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
