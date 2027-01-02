import type { Vehicle } from '../app-settings';
import type { LoggingService } from '../services/logging.service';
import { Track, trackPlanner } from '../services/tracks.service';
import { softyRoyalPreviewUrl } from '../rms/softyroyal';

export function describeProfile(value: unknown) {
  return JSON.stringify(value, (key, field) => {
    if (key == 'slotForgePlan') {
      return field && 'SlotForge';
    }
    if (typeof field == 'string' && field.startsWith('data:image/')) {
      return field.startsWith('data:image/png;') ? 'PNG' : 'JPEG';
    }
    return field;
  });
}

export async function carImage(file: Blob) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error('Expected a JPEG, PNG or WebP image up to 10 MB');
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 320 / image.width, 200 / image.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (file.type != 'image/jpeg') {
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      if (pixels.data.some((value, i) => i % 4 == 3 && value < 255)) {
        return canvas.toDataURL('image/png');
      }
    }
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function localProfileImage(url: string, logger: LoggingService) {
  try {
    const response = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(5000)});
    if (!response.ok) {
      throw new Error(`Profile image: HTTP ${response.status}`);
    }
    return await carImage(await response.blob());
  } catch (error) {
    logger.warn('Could not store online image locally', error);
    return undefined;
  }
}

export async function localVehicleImages(cars: Vehicle[], before: Vehicle[], logger: LoggingService) {
  const previous = new Map(before.map(car => [car.code, car.image]));
  return Promise.all(cars.map(async car => {
    if (!car.image?.startsWith('https://') || previous.get(car.code) == car.image) {
      return car;
    }
    const image = await localProfileImage(car.image, logger);
    return image ? {...car, image} : car;
  }));
}

export async function localTrackImages(tracks: Track[], before: Track[], logger: LoggingService) {
  const previous = new Map(before.filter(track => trackPlanner(track) == 'softyroyal')
    .map(track => [track.id, track.softyRoyalId]));
  return Promise.all(tracks.map(async track => {
    if (track.image || trackPlanner(track) != 'softyroyal' || !track.softyRoyalId ||
        previous.get(track.id) == track.softyRoyalId) {
      return track;
    }
    const image = await localProfileImage(softyRoyalPreviewUrl(track.softyRoyalId), logger);
    return image ? {...track, image} : track;
  }));
}
