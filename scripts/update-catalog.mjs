import { readFile } from 'node:fs/promises';
import { writeCatalog } from './write-catalog.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { catalog, catalogIncludingArchive, mergeProducts } from '../src/app/tuning/catalog.ts';

const historical = [{
  article: '20030995', ean: '4007486309951', manufacturer: 'Carrera', series: 'DIGITAL 132',
  model: 'Aston Martin Vantage GT3 "Heart of Racing, No.23"',
  photos: [
    'https://www.carreraslots.com/Merchant5/graphics/00000001/1/30995.jpg',
    'https://www.slotcar-union.com/52782-product_main_2x/carrera-digital-132-30995-aston-martin-vantage-gt3-heart-of-racing-no23.jpg',
    // Carrera's Evolution 20027676 photo shows the same 1:32 body and No. 23 livery.
    'https://cdn.shopify.com/s/files/1/0944/1037/5507/files/82975.webp?v=1754393008&width=320'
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

async function gokarli(scale) {
  const origin = 'https://www.gokarli.de';
  const category = scale == '124' ? 'Carrera-Digital-124-Fahrzeuge-Autos' : 'Autos-132-Fahrzeuge-Carrera-Digital-132';
  const articlePattern = scale == '124' ? /^(?:23|24)\d{3}$/ : /^(?:30|31|32)\d{3}$/;
  const titlePattern = new RegExp(`^Carrera Digital ${scale} Auto\\s+(.+?)\\s+(\\d{5})$`, 'i');
  const cars = [];
  const seen = new Set();
  for (let url = `${origin}/${category}`; url;) {
    if (seen.has(url) || !new RegExp(`^/${category}(?:_s\\d+)?$`).test(new URL(url).pathname) ||
        new URL(url).origin != origin) {
      throw new Error(`Unexpected GOKarli pagination: ${url}`);
    }
    seen.add(url);
    await wait(500);
    const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
    if (!response.ok) {
      throw new Error(`GOKarli ${url}: ${response.status}`);
    }
    const html = await response.text();
    const cards = html.split(/<div class="col product-wrapper [^"]+"[^>]*itemtype="https:\/\/schema\.org\/Product">/).slice(1);
    if (!cards.length) {
      throw new Error(`No product cards at ${url}`);
    }
    for (const card of cards) {
      const listing = card.match(/class="productbox-title" itemprop="name" data-href="([^"]+)">\s*<a[^>]*>\s*([^<]+)/);
      const match = listing?.[2].trim().replace(/\s+/g, ' ').match(titlePattern);
      if (!match) {
        continue;
      }
      const [, title, sku] = match;
      if (!articlePattern.test(sku) || !listing[1].startsWith(`${origin}/`) || !listing[1].endsWith(`-${sku}`)) {
        console.warn('Skipping unconfirmed GOKarli vehicle:', title, sku);
        continue;
      }
      const model = title.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replace(/&#(\d+);/g,
        (_, code) => String.fromCodePoint(Number(code)));
      const image = card.match(/<meta itemprop="image" content="([^"]+)"/)?.[1];
      const ean = card.match(/<meta itemprop="gtin13" content="(\d{13})"/)?.[1];
      cars.push({article: sku, model, manufacturer: 'Carrera', series: 'DIGITAL ' + scale,
        ean: ean?.startsWith('4007486' + sku) && validEan(ean) ? ean : undefined,
        photos: image?.startsWith(`${origin}/media/image/product/`) ? [image] : [],
        sources: [listing[1]]});
    }
    url = html.match(/<link rel="next" href="([^"]+)"/)?.[1];
  }
  if (!cars.length) {
    throw new Error(`No DIGITAL ${scale} cars found at GOKarli`);
  }
  console.log(`GOKarli DIGITAL ${scale}: ${cars.length} confirmed listings across ${seen.size} pages`);
  return cars;
}

function validEan(ean) {
  return /^\d{13}$/.test(ean) && [...ean].reduce((sum, n, i) => sum + Number(n) * (i % 2 ? 3 : 1), 0) % 10 == 0;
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
  if (validEan(ean)) {
    product.ean = ean;
  } else {
    console.warn('No valid EAN for', product.article);
  }
}

console.log('Loading the Carrera product feed including archived cars');
const official = await catalogIncludingArchive();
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
    ...official.filter(included), ...await dealer(scale), ...await gokarli(scale)]);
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
