import type { RaceAssignment, Tuning, Vehicle } from '../app-settings';
import type { ControlUnit } from '../carrera/control-unit';

export const fromCU = {
  speed: [0, 1, 2, 3, 5, 6, 7, 9, 11, 13, 15],
  brake: [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  fuel: [0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
};

export const toCU = {
  speed: [1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10],
  brake: [1, 1, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  fuel: [1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10]
};

export function assignedCarTuning(assignments: RaceAssignment[], profiles: Vehicle[], trackId?: string) {
  return assignments.slice(0, 6).flatMap(({car}, id) => {
    const profile = car && profiles.find(profile => profile.code == car);
    if (!profile) {
      return [];
    }
    const track = trackId && profile.trackTuning?.[trackId];
    const values = {speed: track?.speed ?? profile.values.speed, brake: track?.brake ?? profile.values.brake,
      fuel: track?.fuel ?? profile.values.fuel};
    const {speed, brake, fuel} = values;
    return speed != null || brake != null || (id < 4 && fuel != null) ? [{id, values}] : [];
  });
}

export function sendControllerTuning(cu: ControlUnit, id: number, {speed, brake, fuel}: Tuning) {
  if (speed != null) {
    cu.setSpeed(id, speed);
  }
  if (brake != null) {
    cu.setBrake(id, brake);
  }
  if (fuel != null && id < 4) {
    cu.setFuel(id, fuel);
  }
}
