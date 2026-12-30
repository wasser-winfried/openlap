import type { Vehicle } from '../app-settings';

export type Product = Pick<Vehicle, 'manufacturer' | 'model' | 'article' | 'series' |
  'scale' | 'racingNumber' | 'team' | 'ean' | 'sources' | 'photos'>;

function details(p: Product): Product {
  const quoted = p.model.match(/["„“«]([^"“”»]+)["“”»]/)?.[1] || '';
  const number = quoted.match(/(?:^|,\s*)(?:No\.\s*|#)?(\d{1,3})\s*$/i);
  const team = number ? quoted.slice(0, number.index).trim() : '';
  return {...p, article: p.article.replace(/^(\d{5})$/, '200$1'),
    scale: p.scale || (p.series == 'DIGITAL 124' ? '1:24' : '1:32'),
    racingNumber: p.racingNumber || number?.[1] || p.model.match(/\bNo\.\s*(\d{1,3})\b/i)?.[1],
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

export function searchProducts(products: Product[], query: string) {
  const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const racingNumber = /(?:#|\bno\.?\s*)(\d+)\b/gi;
  const numbers = [...query.matchAll(racingNumber)].map(match => match[1]);
  const terms = normalize(query.replace(racingNumber, ' ')).split(/\s+/);
  return products.filter(p => {
    const text = normalize([p.manufacturer, p.model, p.team, p.racingNumber, p.article, p.ean, p.series, p.scale].join(' '));
    return numbers.every(n => p.racingNumber == n) && terms.every(term => text.includes(term));
  });
}

interface Listing {
  title: string;
  handle: string;
  vendor: string;
  tags: string[];
  variants: {sku: string}[];
  images: {src: string}[];
}

export async function catalog(scale: '132' | '124'): Promise<Product[]> {
  const response = await fetch(`https://carrera-toys.com/collections/digital-${scale}/products.json?limit=250`,
    {credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000)});
  if (!response.ok) {
    throw new Error(`Carrera catalog: ${response.status}`);
  }
  const {products}: {products: Listing[]} = await response.json();
  return products.filter(p => p.tags.includes('Autos') && p.tags.includes('DIGITAL ' + scale))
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
        model: p.title, article: v.sku, manufacturer: p.vendor, series: 'DIGITAL ' + scale, photos,
        sources: [`https://carrera-toys.com/products/${p.handle}`]
      }));
    });
}
