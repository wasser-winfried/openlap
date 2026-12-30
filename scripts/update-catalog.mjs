import { readFile } from 'node:fs/promises';
import { writeCatalog } from './write-catalog.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { catalog, mergeProducts } from '../src/app/tuning/catalog.ts';

const historical = [{
  article: '20030995', ean: '4007486309951', manufacturer: 'Carrera', series: 'DIGITAL 132',
  model: 'Aston Martin Vantage GT3 "Heart of Racing, No.23"',
  photos: [
    'https://www.carreraslots.com/Merchant5/graphics/00000001/1/30995.jpg',
    'https://www.slotcar-union.com/52782-product_main_2x/carrera-digital-132-30995-aston-martin-vantage-gt3-heart-of-racing-no23.jpg'
  ],
  sources: [
    'https://www.slotcar-union.com/en/digital-132/19760-carrera-digital-132-30995-aston-martin-vantage-gt3-heart-of-racing-no23-4007486309951.html',
    'https://www.carreraslots.com/slot-car/30995.html'
  ]
}];

async function dealer(scale) {
  const category = scale == '124' ? '124cars' : '132Cars';
  const response = await fetch(`https://www.carreraslots.com/slot-cars/${category}.html?Per_Page=-1`,
    {signal: AbortSignal.timeout(20000)});
  if (!response.ok) {
    throw new Error(`Carrera Slots: ${response.status}`);
  }
  const html = await response.text();
  const cars = [];
  for (const [card] of html.matchAll(/<figure class="x-product-list__figure">[\s\S]*?<\/figure>/gi)) {
    const match = card.match(/class="x-product-list__name">Carrera (\d{5}) ([^<]+)/i);
    if (!match) {
      continue;
    }
    const [, sku, title] = match;
    const model = title.split(/,?\s+Digital\s+1\/?(?:24|32)\b/i)[0].trim();
    if (model && model != title && card.includes(`/slot-car/${sku}.html`)) {
      const image = card.match(/class="x-product-list__image" src="(graphics\/[\w./-]+\.(?:jpg|png|webp))"/i)?.[1];
      cars.push({article: sku, model: model.replaceAll('&amp;', '&').replaceAll('&quot;', '"'),
        photos: image?.split('/').pop().includes(sku) ? [`https://www.carreraslots.com/Merchant5/${image}`] : [],
        series: 'DIGITAL ' + scale, manufacturer: 'Carrera',
        sources: [`https://www.carreraslots.com/slot-car/${sku}.html`]});
    }
  }
  if (!cars.length) {
    throw new Error(`No DIGITAL ${scale} cars found at Carrera Slots`);
  }
  return cars;
}

async function addBarcode(product) {
  const source = product.sources?.find(url => url.startsWith('https://carrera-toys.com/products/'));
  if (!source || product.ean) {
    return;
  }
  await wait(500);
  const response = await fetch(source + '.js', {signal: AbortSignal.timeout(10000)});
  if (response.status == 404) {
    console.warn('No product details for', product.article);
    return;
  }
  if (!response.ok) {
    throw new Error(`${product.article}: ${response.status}`);
  }
  const {variants} = await response.json();
  const ean = variants.find(v => v.sku == product.article)?.barcode;
  if (/^\d{13}$/.test(ean) && [...ean].reduce((sum, n, i) => sum + Number(n) * (i % 2 ? 3 : 1), 0) % 10 == 0) {
    product.ean = ean;
  } else {
    console.warn('No valid EAN for', product.article);
  }
}

for (const scale of ['124', '132']) {
  console.log(`Loading Carrera ${scale} listings`);
  const url = new URL(`../src/assets/digital-${scale}.json`, import.meta.url);
  const previous = JSON.parse(await readFile(url, 'utf8')).map(({photo, ...product}) =>
    photo ? {...product, photos: [photo]} : product);
  const live = await catalog(scale);
  if (scale == '132') {
    const evolution = await catalog('evolution');
    if (!evolution.length) {
      throw new Error('Empty EVOLUTION catalog');
    }
    live.push(...evolution);
  }
  if (!live.length || live.some(p => !p.model || !p.article)) {
    throw new Error(`Invalid DIGITAL ${scale} catalog`);
  }
  const included = p => p.series == 'DIGITAL ' + scale || (scale == '132' && p.series == 'EVOLUTION');
  const products = mergeProducts([...live, ...previous.filter(included), ...historical.filter(included),
    ...await dealer(scale)]);
  if (!process.argv.includes('--skip-barcodes')) {
    const missing = products.filter(p => !p.ean && p.sources?.some(s => s.startsWith('https://carrera-toys.com/products/')));
    for (const [index, product] of missing.entries()) {
      console.log(`Checking barcode ${index + 1}/${missing.length}: ${product.article}`);
      await addBarcode(product);
    }
  }
  const combined = [...products, ...previous.filter(p => !included(p))];
  await writeCatalog(url, combined);
  console.log(`Carrera ${scale}: ${products.length} cars`);
}
