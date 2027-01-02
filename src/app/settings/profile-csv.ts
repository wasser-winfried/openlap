import { newId } from '../rms/championship';
import { DriverDirectory } from '../driver-directory';
import type { ProfileData, ProfileExportData } from './profile-transfer';
import { matchVehicle } from '../vehicle-codes';

const carFields = ['manufacturer', 'model', 'article', 'series', 'scale', 'racingNumber', 'team', 'ean', 'decoder'] as const;
const columns = ['type', 'id', 'name', 'code', 'color', 'archived', 'nickname', 'notes',
  ...carFields, 'speed', 'brake', 'fuel', 'length'];
const trackColumns = ['softyRoyalId', 'image', 'slotForgePlan', 'planner'];

function escapeCell(value: string) {
  const safe = value.replace(/^(?='|[\s]*[=+\-@]|\t|\r)/, "'");
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function profileCsv(data: ProfileExportData) {
  const header = [...columns];
  if (data.vehicles?.some(car => Object.keys(car.trackTuning ?? {}).length)) {
    header.push('trackTuning');
  }
  if (data.tracks?.length) {
    header.push(...trackColumns, 'aliases');
  }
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
  data.tracks?.forEach(track => add({type: 'track', ...track, aliases: track.aliases && JSON.stringify(track.aliases)}));
  return new Blob(['\ufeff', lines.join('\r\n')], {type: 'text/csv;charset=utf-8'});
}

// Parse the exported semicolon dialect, including quoted line breaks and doubled quotes.
function parseRows(text: string) {
  const rows: string[][] = [];
  const quoted = /"([^"]*)"/y;
  const unquoted = /[^";\r\n]*/y;
  const separator = /;|\r\n?|\n/y;
  const source = text.replace(/^\ufeff/, '') + '\n';
  let row: string[] = [];
  let index = 0;
  while (index < source.length) {
    let value: string;
    if (source[index] == '"') {
      const parts: string[] = [];
      do {
        quoted.lastIndex = index;
        const part = quoted.exec(source);
        if (!part) {
          throw new Error('Unterminated CSV field');
        }
        parts.push(part[1]);
        index = quoted.lastIndex;
      } while (source[index] == '"');
      value = parts.join('"');
    } else {
      unquoted.lastIndex = index;
      value = unquoted.exec(source)[0];
      index = unquoted.lastIndex;
    }
    separator.lastIndex = index;
    const next = separator.exec(source);
    if (!next) {
      throw new Error('Malformed CSV field');
    }
    index = separator.lastIndex;
    row.push(value.replace(/^'(?='|\s*[=+\-@]|\t|\r)/, ''));
    if (next[0] != ';') {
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
  const extra = header?.slice(columns.length) ?? [];
  if (extra[0] == 'trackTuning') {
    extra.shift();
  }
  if (extra.at(-1) == 'aliases' && extra.length == trackColumns.length + 1) {
    extra.pop();
  }
  if (!rows.length || columns.some((key, i) => key != header[i]) ||
      (extra.length && (extra.length != trackColumns.length || trackColumns.some((key, i) => key != extra[i])))) {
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
      data.tracks ??= [];
      const valuePlanner = fields['planner'];
      const planner = valuePlanner == 'none' || valuePlanner == 'softyroyal' || valuePlanner == 'slotforge' ?
        valuePlanner : undefined;
      if (valuePlanner && !planner) {
        throw new Error('Invalid track planner');
      }
      data.tracks.push({id: id || newId(), name, code: code || undefined,
        aliases: fields['aliases'] ? JSON.parse(fields['aliases']) : undefined,
        length: value('length') ?? undefined, records: {}, image: fields['image'] || undefined,
        softyRoyalId: fields['softyRoyalId'] || undefined, slotForgePlan: fields['slotForgePlan'] || undefined,
        planner});
      break;
    }
    default:
      throw new Error('Invalid profile type');
    }
  }
  return data;
}
