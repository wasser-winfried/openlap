import type { Vehicle } from '../app-settings';
import type { LoggingService } from '../services/logging.service';

export type Product = Pick<Vehicle, 'manufacturer' | 'model' | 'article' | 'series' |
  'scale' | 'racingNumber' | 'team' | 'ean' | 'sources' | 'photos'>;

function details(p: Product): Product {
  const quoted = p.model.match(/["„“«]([^"“”»]+)["“”»]/)?.[1] || '';
  const number = quoted.match(/(?:^|,\s*)(?:No\.\s*|#)?(\d{1,3})\s*$/i);
  const team = number ? quoted.slice(0, number.index).trim() : '';
  return {...p, article: p.article.replace(/^(\d{5})$/, '200$1'),
    scale: p.scale || (p.series == 'DIGITAL 124' ? '1:24' : '1:32'),
    racingNumber: p.racingNumber || number?.[1] || requestedNumber(p.model),
    team: p.team || team || undefined};
}

// Prefer the first source, retaining supplementary identifiers and references.
export function mergeProducts(products: Product[]) {
  const articles = new Map<string, Product>();
  const barcodes = new Map<string, Product>();
  const cars: Product[] = [];
  for (const p of products) {
    const incoming = details(p);
    let car = articles.get(incoming.article) || (p.ean && barcodes.get(p.ean));
    if (!car) {
      car = incoming;
      cars.push(car);
    } else {
      car.ean ||= p.ean;
      car.team ||= incoming.team;
      car.racingNumber ||= incoming.racingNumber;
      car.sources = [...new Set([...(car.sources || []), ...(p.sources || [])])];
      car.photos = [...new Set([...(car.photos || []), ...(p.photos || [])])];
    }
    articles.set(incoming.article, car);
    if (car.ean) {
      barcodes.set(car.ean, car);
    }
  }
  return cars;
}

const catalogs = [
  {id: '132', label: '1:32'},
  {id: '124', label: '1:24'}
] as const;

type CatalogId = typeof catalogs[number]['id'];

export const stores = [
  {name: 'Slot Car-Union', search: 'https://www.slotcar-union.com/en/search?controller=search&s='},
  {name: 'Slot Car Corner', search: 'https://slotcarcorner.com/search?q='},
  {name: 'Professor Motor', search: 'https://www.professormotor.com/searchresults.php?Search='},
  {name: 'Slot.it', search: 'https://www.slot.it/?s='}
];

const numberPattern = /(?:#|\b(?:no|nr)\.?\s*)(\d+)\b/gi;

export function requestedNumber(query: string) {
  return query.matchAll(numberPattern).next().value?.[1];
}

export function matchingDetails(product: Product, number?: string): Product {
  if (!number || number == product.racingNumber) {
    return product;
  }
  // A different livery can supply a photo, but not the requested car's identifiers.
  const {article, ean, ...details} = product;
  return {...details, racingNumber: number};
}

export function searchProducts(products: Product[], query: string) {
  const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const numbers = [...query.matchAll(numberPattern)].map(match => match[1]);
  const textQuery = normalize(query.replace(numberPattern, ' ')).replace(/\bscalectrix\b/g, 'scalextric');
  const terms = textQuery.split(/\s+/);
  // A catalog identifier survives spelling errors in historical car names.
  const ids = terms.filter(term => /^(?:\d{5}|200\d{5}|\d{13}|c\d{4}[a-z]*)$/.test(term));
  const identified = ids.length ? products.filter(p => ids.some(id =>
    p.article?.toLowerCase() == id || p.ean == id ||
    (p.manufacturer == 'Carrera' && p.article == '200' + id))) : [];
  const candidates = identified.length ? identified : products.filter(p => {
    const alias = /^(NSR|Sideways)$/.test(p.manufacturer) && /^ASV\b/i.test(p.model) ? 'Aston Martin Vantage' : '';
    const text = normalize([p.manufacturer, p.model, alias, p.team, p.racingNumber, p.article, p.ean, p.series, p.scale].join(' '));
    return terms.every(term => text.includes(term));
  });
  const exact = candidates.filter(p => numbers.every(n => p.racingNumber == n));
  return !exact.length && textQuery && numbers.length == 1 ? candidates : exact;
}

interface Listing {
  title: string;
  handle: string;
  vendor: string;
  tags: string[];
  variants: {sku: string}[];
  images: {src: string}[];
}

async function localCatalog(scale: CatalogId): Promise<Product[]> {
  const response = await fetch(`assets/digital-${scale}.json`);
  if (!response.ok) {
    throw new Error(`Local catalog: ${response.status}`);
  }
  return response.json();
}

async function loadCatalog(scale: CatalogId, logger: LoggingService) {
  const [live, local] = await Promise.allSettled([catalog(scale), localCatalog(scale)]);
  const products: Product[] = [];
  for (const result of [live, local]) {
    if (result.status == 'fulfilled') {
      products.push(...result.value);
    } else {
      logger.warn('Catalog source unavailable', result.reason);
    }
  }
  if (!products.length) {
    throw new Error('No catalog entries available');
  }
  // Only Carrera listings use the short-to-full article number conversion.
  const series = 'DIGITAL ' + scale;
  return {
    cars: [...mergeProducts(products.filter(p => p.series == series)), ...products.filter(p => p.series != series)],
    fallback: live.status == 'rejected' || !live.value.length,
    local: local.status == 'fulfilled'
  };
}

export async function loadVehicleCatalog(logger: LoggingService) {
  const results = await Promise.allSettled(catalogs.map(source => loadCatalog(source.id, logger)));
  const cars: Product[] = [];
  const warnings: {source: string, message: string}[] = [];
  let complete = true;
  results.forEach((result, i) => {
    const source = catalogs[i].label;
    if (result.status == 'rejected') {
      logger.error(`Loading ${source} catalog`, result.reason);
      warnings.push({source, message: 'Catalog unavailable'});
      complete = false;
      return;
    }
    const index = result.value;
    cars.push(...index.cars);
    if (index.fallback) {
      warnings.push({source, message: 'Using local catalog'});
    }
    if (!index.local) {
      warnings.push({source, message: 'Local catalog unavailable'});
      complete = false;
    }
  });
  return {cars, warnings, complete};
}

export async function catalog(scale: '132' | '124' | 'evolution'): Promise<Product[]> {
  const collection = scale == 'evolution' ? scale : `digital-${scale}`;
  const series = collection.toUpperCase().replace('-', ' ');
  return carListings(await catalogListings(`${collection}-cars`), series);
}

export async function catalogIncludingArchive(): Promise<Product[]> {
  const listings = await catalogListings('all');
  return ['DIGITAL 124', 'DIGITAL 132', 'EVOLUTION'].flatMap(series => {
    const cars = carListings(listings, series);
    if (!cars.length) {
      throw new Error(`No ${series} cars in the Carrera product feed`);
    }
    return cars;
  });
}

async function catalogListings(collection: string) {
  const products: Listing[] = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`https://carrera-toys.com/collections/${collection}/products.json?limit=250&page=${page}`,
      {credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000)});
    if (!response.ok) {
      throw new Error(`Carrera catalog ${collection}, page ${page}: ${response.status}`);
    }
    const batch: {products: Listing[]} = await response.json();
    products.push(...batch.products);
    if (batch.products.length < 250) {
      break;
    }
  }
  return products;
}

function carListings(products: Listing[], series: string): Product[] {
  return products.filter(p => p.tags.includes('Autos') && p.tags.includes(series))
    .flatMap(p => {
      const photos = p.images.flatMap(({src}) => {
        if (!src?.startsWith('https://cdn.shopify.com/')) {
          return [];
        }
        const url = new URL(src);
        url.searchParams.set('width', '320');
        return [url.href];
      }).slice(0, 3);
      return p.variants.filter(v => v.sku).map(v => ({
        model: p.title, article: v.sku, manufacturer: p.vendor, series, photos,
        sources: [`https://carrera-toys.com/products/${p.handle}`]
      }));
    });
}
