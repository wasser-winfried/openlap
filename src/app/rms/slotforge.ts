import { z } from 'zod';

export const slotForgeUrl = 'https://slotforge.github.io/circuit/online/';

export function slotForgeFiles(files: File[]) {
  const layouts = files.filter(file => /\.(json|slotforge)$/i.test(file.name));
  const pictures = files.filter(file => /^image\/(?:png|jpeg|webp)$/.test(file.type));
  if (layouts.length != 1 || pictures.length > 1 || layouts.length + pictures.length != files.length) {
    throw new Error('Expected one SlotForge layout and at most one image');
  }
  return {layout: layouts[0], picture: pictures[0]};
}

const layout = z.object({
  format: z.literal('slotforge.layout'),
  version: z.literal(1),
  units: z.literal('mm'),
  title: z.string().trim().min(1),
  pieces: z.array(z.unknown()),
  definitions: z.array(z.unknown()),
  track: z.object({
    laneCount: z.number().int().positive().nullable(),
    validClosedRouteCount: z.number().int().nonnegative(),
    lanes: z.array(z.object({id: z.string().min(1), lengthMm: z.number().min(1)}))
  }),
  compatibility: z.object({
    liveTracker: z.enum(['through-routes', 'unavailable'])
  })
});

export function parseSlotForgePlan(text: string) {
  const {title, track, compatibility} = layout.parse(JSON.parse(text));
  const {lanes, laneCount, validClosedRouteCount} = track;
  // A pit spur can have an open end even when the main through routes are closed.
  if (!validClosedRouteCount || compatibility.liveTracker != 'through-routes') {
    return {title, lengths: []};
  }
  if (laneCount != validClosedRouteCount || lanes.length != validClosedRouteCount
      || new Set(lanes.map(lane => lane.id)).size != lanes.length) {
    throw new Error('Inconsistent SlotForge closed routes');
  }
  return {title, lengths: lanes.map(({lengthMm}) => Math.round(lengthMm) / 1000)};
}
