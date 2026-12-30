import { writeFile } from 'node:fs/promises';

const {compare} = new Intl.Collator('en', {numeric: true, sensitivity: 'base'});

export function writeCatalog(url, cars) {
  cars.sort((a, b) => compare(a.model, b.model) || compare(a.manufacturer, b.manufacturer) ||
    compare(a.article ?? '', b.article ?? ''));
  return writeFile(url, JSON.stringify(cars, null, 2) + '\n');
}
