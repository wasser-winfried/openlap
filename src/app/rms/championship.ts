import type { RaceOptions } from '../app-settings';

export const defaultPoints = [6, 5, 4, 3, 2, 1];

export interface RaceTemplate {
  options: RaceOptions;
  drivers: string[];
  cars: string[];
  fuel: string;
}

export interface Championship {
  id: string;
  name: string;
  bestN: number;
  points: number[];
  template?: RaceTemplate;
  events: ChampionshipEvent[];
}

export function newId() {
  return new Date().toISOString() + '-' + Math.random().toString(36).slice(2);
}

export interface ChampionshipEvent {
  id: string;
  name: string;
  state: 'active' | 'paused' | 'final';
  bonuses: {driver: string, points: number}[];
}
