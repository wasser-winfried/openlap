import { newId } from '../rms/championship';
import { DriverDirectory } from '../driver-directory';
import type { ProfileData, ProfileExportData } from './profile-transfer';
import { matchVehicle } from '../vehicle-codes';

const carFields = ['manufacturer', 'model', 'article', 'series', 'scale', 'racingNumber', 'team', 'ean', 'decoder'] as const;
const columns = ['type', 'id', 'name', 'code', 'color', 'archived', 'nickname', 'notes',
  ...carFields, 'speed', 'brake', 'fuel', 'length'];

function escapeCell(value: string) {
  const safe = value.replace(/^(?='|[\s]*[=+\-@]|\t|\r)/, "'");
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function profileCsv(data: ProfileExportData) {
  const header = data.vehicles?.some(car => Object.keys(car.trackTuning ?? {}).length) ?
    [...columns, 'trackTuning'] : columns;
  const lines = [header.join(';')];
  function add(values: Record<string, unknown>) {
    lines.push(header.map(key => escapeCell(String(values[key] ?? ''))).join(';'));
  }
  if (data.drivers) {
    const directory = new DriverDirectory(data.drivers.profiles);
    for (const profile of directory.profiles) {
      add({type: 'driver', ...profile});
    }
    for (const name of data.drivers.names) {
      if (!directory.find(name)) {
        const controller = data.drivers.controllers?.slice(0, 6).find(d => d.name?.trim() == name);
        add({type: 'driver', name, code: controller?.code, color: controller?.color});
      }
    }
  }
  data.vehicles?.forEach(car => add({type: 'car', ...car, ...car.values,
    trackTuning: car.trackTuning && JSON.stringify(car.trackTuning)}));
  data.tracks?.forEach(track => add({type: 'track', ...track}));
  return new Blob(['\ufeff', lines.join('\r\n')], {type: 'text/csv;charset=utf-8'});
}

// Parse the exported semicolon dialect, including quoted line breaks and doubled quotes.
function parseRows(text: string) {
  const rows: string[][] = [];
  const cell = /(?:"((?:[^"]|"")*)"|([^";\r\n]*))(;|\r\n?|\n)/y;
  const source = text.replace(/^\ufeff/, '') + '\n';
  let row: string[] = [];
  while (cell.lastIndex < source.length) {
    const match = cell.exec(source);
    if (!match) {
      throw new Error('Malformed CSV field');
    }
    row.push((match[1]?.replace(/""/g, '"') ?? match[2]).replace(/^'(?='|\s*[=+\-@]|\t|\r)/, ''));
    if (match[3] != ';') {
      if (row.length > 1 || row[0]) {
        rows.push(row);
      }
      row = [];
    }
  }
  return rows;
}

export function parseProfileCsv(text: string, before: ProfileData): Partial<ProfileData> {
  const [header, ...rows] = parseRows(text);
  if (!rows.length || ![columns.length, columns.length + 1].includes(header.length) ||
      columns.some((key, i) => key != header[i]) ||
      (header.length > columns.length && header[columns.length] != 'trackTuning')) {
    throw new Error('Invalid profile CSV header or no data');
  }
  const data: Partial<ProfileData> = {};
  const directory = new DriverDirectory(before.drivers.profiles);
  for (const row of rows) {
    if (row.length != header.length) {
      throw new Error('Invalid profile CSV width');
    }
    const fields = Object.fromEntries(header.map((key, i) => [key, row[i]]));
    const {type, id, code, color, archived, nickname, notes} = fields;
    const name = fields['name'].trim();
    const value = (key: string) => fields[key].trim() ? Number(fields[key]) : null;
    switch (type) {
    case 'driver': {
      if (!['', 'true', 'false'].includes(archived)) {
        throw new Error('Invalid archived flag');
      }
      const local = directory.find(name, id);
      data.drivers ??= {profiles: [], names: [], controllers: before.drivers.controllers};
      data.drivers.profiles.push({
        id: id || local?.id || newId(), name, aliases: local?.aliases.filter(alias => alias != name) ?? [],
        code: code || undefined, color: color || undefined, archived: archived ? archived == 'true' : undefined,
        nickname: nickname || undefined, notes: notes || undefined
      });
      data.drivers.names.push(name);
      break;
    }
    case 'car': {
      const specifications = Object.fromEntries(carFields.map(key => [key, fields[key] || undefined]));
      const values = {speed: value('speed'), brake: value('brake'), fuel: value('fuel')};
      const local = matchVehicle({name, ...specifications, values}, before.vehicles);
      data.vehicles ??= [];
      const trackTuning = fields['trackTuning'] ? JSON.parse(fields['trackTuning']) : undefined;
      data.vehicles.push({...local, name, code: code || local?.code, ...specifications, values, trackTuning});
      break;
    }
    case 'track': {
      const local = before.tracks.find(t => t.name.toLowerCase() == name.toLowerCase());
      data.tracks ??= [];
      data.tracks.push({id: id || local?.id || newId(), name, code: code || undefined,
        length: value('length') ?? undefined, records: {}});
      break;
    }
    default:
      throw new Error('Invalid profile type');
    }
  }
  return data;
}
