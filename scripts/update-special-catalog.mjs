import { readFile } from 'node:fs/promises';
import { writeCatalog } from './write-catalog.mjs';
import { setTimeout as wait } from 'node:timers/promises';

const searches = [
  ['Scalextric', 'Aston Martin Vantage GT3', 10],
  ['Slot.it', 'Porsche 962', 4],
  ['NSR', 'Porsche 911', 4]
];

async function request(url) {
  await wait(600);
  const response = await fetch(url, {signal: AbortSignal.timeout(45000)});
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response;
}

async function page(url) {
  return (await request(url)).text();
}

async function* wordpress(url) {
  let pages = 1;
  for (let i = 1; i <= pages; i++) {
    const response = await request(`${url}&page=${i}`);
    pages = Number(response.headers.get('x-wp-totalpages'));
    if (!Number.isInteger(pages) || pages < i) {
      throw new Error(`Invalid pagination: ${url}`);
    }
    console.log(`${new URL(url).hostname}: page ${i}/${pages}`);
    yield* await response.json();
  }
}

function plain(text) {
  return text.replace(/<[^>]*>/g, ' ').replaceAll('&amp;', '&').replaceAll('&quot;', '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/\s+/g, ' ').trim();
}

const cars = new Map();

function add(car) {
  const key = `${car.manufacturer}:${car.article}`.toLowerCase();
  const current = cars.get(key);
  if (!current) {
    cars.set(key, car);
    return;
  }
  if (current.racingNumber && car.racingNumber && Number(current.racingNumber) != Number(car.racingNumber)) {
    console.warn(`Not merging conflicting racing numbers for ${key}: ${current.racingNumber} / ${car.racingNumber}`);
    return;
  }
  current.racingNumber ||= car.racingNumber;
  current.team ||= car.team;
  current.ean ||= car.ean;
  for (const field of ['sources', 'photos']) {
    current[field] = [...new Set([...current[field], ...car[field]])];
  }
}

async function slotCarCorner(collection) {
  for (let n = 1; ; n++) {
    console.log(`Slot Car Corner: ${collection}, page ${n}`);
    const {products} = JSON.parse(await page(`https://slotcarcorner.com/collections/${collection}/products.json?limit=250&page=${n}`));
    if (n == 1 && !products.length) {
      throw new Error(`Empty Slot Car Corner collection: ${collection}`);
    }
    for (const p of products) {
      if (!/^1:32 Slot Cars?$/.test(p.product_type) || p.vendor == 'Carrera' ||
          /\b(?:(?:twin|triple)(?: car)? pack|car set)\b/i.test(p.title)) {
        continue;
      }
      const manufacturer = p.vendor == 'Slot.It' ? 'Slot.it' : p.vendor;
      const sku = p.variants[0]?.sku?.trim();
      if (!manufacturer || !sku || !p.handle || p.variants.length != 1) {
        throw new Error(`Invalid product: ${p.title}`);
      }
      const article = sku.replace(/^NSR /, 'NSR-');
      const model = p.title.replace(sku, '').replace(p.vendor, '').trim()
        .replace(/^\d{4}(?:SW|AW)\s+/, '')
        .replace(/\s*\|\s*1:32 Slot Car.*$/i, '').replace(/\s*\(pre-?order\)$/i, '');
      const photos = p.images.filter(i => i.src.startsWith('https://cdn.shopify.com/')).slice(0, 3).map(i => {
        const image = new URL(i.src);
        image.searchParams.set('width', '320');
        return image.href;
      });
      add({manufacturer, model, article, series: manufacturer, scale: '1:32',
        racingNumber: model.match(/(?:\bNo\.?\s*|#)(\d{1,3})\b/i)?.[1], photos,
        sources: [`https://slotcarcorner.com/products/${p.handle}`]});
    }
    if (products.length < 250) {
      break;
    }
  }
}

async function slotIt() {
  const fields = '_embed=wp:featuredmedia&_fields=slug,link,excerpt,title,_links,_embedded';
  for await (const post of wordpress(`https://www.slot.it/wp-json/wp/v2/posts?per_page=25&${fields}`)) {
    // Some product pages reuse another car's slug. Use the printed reference.
    const excerpt = plain(post.excerpt.rendered);
    const article = excerpt.match(/\bC[AW]\d+[a-z]*$/i)?.[0];
    const photo = post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
    if (!article || !plain(post.title.rendered) || !photo?.startsWith('https://www.slot.it/wp-content/uploads/')) {
      continue;
    }
    const text = excerpt.slice(0, -article.length);
    const [, racingNumber, drivers] = text.split(/#(\d{1,3})\b/);
    add({manufacturer: 'Slot.it', model: plain(post.title.rendered), article,
      series: 'Slot.it', scale: '1:32', racingNumber, team: drivers?.replace(/^[\s–/-]+/, '').trim() || undefined,
      photos: [photo], sources: [post.link]});
  }
}

async function nsr() {
  const url = 'https://nsrslot.com/wp-json/wc/store/v1/products?category=slot-cars&per_page=100&_fields=sku,name,images,permalink';
  for await (const product of wordpress(url)) {
    const model = plain(product.name);
    if (/\b(?:bodykit|kit)\b|#\d+.*#\d+/i.test(model) || product.sku.includes('/')) {
      continue;
    }
    if (!/^[\w-]+$/.test(product.sku) || !model || !product.permalink.startsWith('https://nsrslot.com/prodotto/')) {
      console.warn('Skipping incomplete NSR listing', model);
      continue;
    }
    const photos = product.images.map(i => i.thumbnail || i.src)
      .filter(src => src.startsWith('https://nsrslot.com/wp-content/uploads/')).slice(0, 3);
    add({manufacturer: 'NSR', article: `NSR-${product.sku.trim()}`, model, series: 'NSR', scale: '1:32',
      racingNumber: model.match(/#\s*(\d{1,3})\b/)?.[1], photos, sources: [product.permalink]});
  }
}

async function scalextric(existing, save) {
  const sitemap = await page('https://uk.scalextric.com/sitemaps/uk.scalextric/sitemap-products-gb-1.xml');
  const listings = [...sitemap.matchAll(/<loc>(https:\/\/uk\.scalextric\.com\/products\/[\w-]+-(c4\d{3}[a-z]*))<\/loc>/gi)];
  if (!listings.length) {
    throw new Error('Empty Scalextric product sitemap');
  }
  const known = new Set(existing.flatMap(car => car.sources || []));
  const pending = listings.filter(([, source]) => !known.has(source) && !/-(?:pack|set)-/.test(source));
  console.log(`Scalextric: ${pending.length} new listings to check`);
  for (const [i, [, source, sku]] of pending.entries()) {
    if (i % 25 == 0) {
      await save();
    }
    const article = sku.toUpperCase();
    console.log(`Scalextric: ${i + 1}/${pending.length} ${article}`);
    await wait(600);
    const response = await fetch(source, {signal: AbortSignal.timeout(20000)});
    if (response.status == 404 || response.status == 410) {
      console.warn('Unavailable Scalextric model:', source);
      continue;
    }
    if (!response.ok) {
      throw new Error(`${source}: ${response.status}`);
    }
    const html = await response.text();
    const title = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
    if (!title?.startsWith(article + ' ') || !/<meta name="description" content="[^"]*1:32 Scale/i.test(html)) {
      console.warn('Unconfirmed Scalextric model:', source);
      continue;
    }
    const photo = html.match(/<meta property="og:image" content="(https:\/\/d63oxfkn1m8sf\.cloudfront\.net\/[^"]+)"/)?.[1];
    const racingNumber = html.match(/>Car Number<\/dt>\s*<dd [^>]+>#?(\d{1,3})<\/dd>/)?.[1];
    const drivers = html.match(/>Drivers<\/dt>\s*<dd [^>]+>([^<]+)<\/dd>/)?.[1];
    add({manufacturer: 'Scalextric', model: plain(title.slice(article.length)), article,
      series: 'Scalextric', scale: '1:32', racingNumber, team: drivers ? plain(drivers) : undefined,
      photos: photo ? [photo] : [], sources: [source]});
  }
}

for (const [manufacturer, query, limit] of searches) {
  console.log(`Slot Car-Union: ${manufacturer} ${query}`);
  const url = new URL('https://www.slotcar-union.com/en/search?controller=search');
  url.searchParams.set('s', `${manufacturer} ${query}`);
  const html = await page(url);
  const brand = manufacturer.toLowerCase().replaceAll('.', '');
  const links = new Set(html.match(/https:\/\/www\.slotcar-union\.com\/en\/cars\/\d+-[\w-]+\.html/g));
  const sources = [...links].filter(link => link.includes(`-${brand}-`)).slice(0, limit);
  if (!sources.length) {
    throw new Error(`No listings for ${manufacturer} ${query}`);
  }
  for (const source of sources) {
    const product = await page(source);
    const [, title, article] = product.match(/<h1>([^<]+)<\/h1>\s*<h3>Reference : ([^<]+)<\/h3>/) ?? [];
    const scale = product.match(/>Scale<\/span>\s*<span class="product_feature_value">(1:\d+)</)?.[1];
    const racingNumber = product.match(/>Race Car Number<\/span>\s*<span class="product_feature_value">(\d+)</)?.[1];
    const image = product.match(/property="og:image" content="(https:\/\/www\.slotcar-union\.com\/[\w./-]+)"/)?.[1];
    if (!article || !title.toLowerCase().startsWith(manufacturer.toLowerCase()) || !scale) {
      throw new Error(`Incomplete product: ${source}`);
    }
    const model = title.slice(manufacturer.length).trim().replace(article, '').trim()
      .replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#039;', "'");
    const ean = source.match(/-(\d{13})\.html$/)?.[1];
    add({manufacturer, model, article, ean, series: manufacturer, scale, racingNumber,
      photos: image ? [image] : [], sources: [source]});
  }
}
await slotIt();
for (const collection of ['slot-cars', 'revoslot-1-32', 'scalextric-1-32', 'nsr-1-32', 'slot-it-1-32',
  'mr-slotcar-1-32', 'policar-1-32', 'scaleauto-1-32', 'sideways-1-32', 'scx-1-32']) {
  await slotCarCorner(collection);
}
await nsr();
const url = new URL('../src/assets/digital-132.json', import.meta.url);
const existing = JSON.parse(await readFile(url, 'utf8'));
// Keep previous listings even when the retailer no longer carries them.
for (const car of existing) {
  if (car.manufacturer != 'Carrera' && car.article) {
    add(car);
  }
}
const retained = existing.filter(p => p.manufacturer == 'Carrera' || !p.article);
const save = () => writeCatalog(url, [...retained, ...cars.values()]);
await scalextric(existing, save);
await save();
console.log(`${cars.size} cars from ${new Set([...cars.values()].map(p => p.manufacturer)).size} manufacturers`);
