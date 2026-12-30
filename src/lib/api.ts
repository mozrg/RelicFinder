import { buildCoreDataset } from './parse';
import type { CoreDataset, RawModules, Relic, Snapshot, Unit } from './types';

export const WIKI_ORIGIN = 'https://universal-tdx.fandom.com';

export const UNIT_RARITY_MODULES = [
  'Universal',
  'Boundless',
  'Unrivaled',
  'Synchro',
  'Secret',
  'Exclusive',
  'Mythic',
  'Legendary',
  'Epic',
  'Rare',
];

const ITEMS_TITLE = 'Module:Items/data';
const RELIC_STATS_TITLE = 'Module:StatsCalculator/RelicsData';

const CACHE_KEY = 'utdx-relic-finder:cache:v1';

export function fileKey(name: string): string {
  return name.trim().replace(/ /g, '_');
}

/** Fallback URL for images that aren't in the resolved image map (e.g. brand-new relics). */
export function filePathUrl(fileName: string, width = 420): string {
  const key = fileKey(fileName);
  if (!key) return '';
  return `${WIKI_ORIGIN}/wiki/Special:FilePath/${encodeURIComponent(key)}?width=${width}`;
}

export function unitImage(unit: Unit, images: Record<string, string>): string {
  const file = unit.image || `${unit.name.replace(/ /g, '_')}.png`;
  return images[file] || images[fileKey(file)] || filePathUrl(file);
}

export function relicImage(relic: Pick<Relic, 'name'>, images: Record<string, string>): string {
  const file = `${fileKey(relic.name)}.png`;
  return images[file] || images[relic.name] || filePathUrl(file, 420);
}

export function wikiPageUrl(title: string): string {
  return `${WIKI_ORIGIN}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

/** Fetch every data module in a single MediaWiki API request (CORS enabled via origin=*). */
export async function fetchWikiModules(signal?: AbortSignal): Promise<RawModules> {
  const titles = [...UNIT_RARITY_MODULES.map((r) => `Module:Unit/data/${r}`), ITEMS_TITLE, RELIC_STATS_TITLE];
  const params = new URLSearchParams({
    action: 'query',
    titles: titles.join('|'),
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
    format: 'json',
    formatversion: '2',
    origin: '*',
  });
  const url = `${WIKI_ORIGIN}/api.php?${params.toString()}`;
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`Wiki API responded with ${res.status}`);
  const data = await res.json();
  if (data?.error) throw new Error(data.error.info || data.error.code || 'Wiki API error');
  const pages: any[] = data?.query?.pages ?? [];
  const byTitle = new Map<string, string>();
  for (const page of pages) {
    if (page.missing) continue;
    const content = page.revisions?.[0]?.slots?.main?.content;
    if (typeof content === 'string') byTitle.set(page.title, content);
  }

  const items = byTitle.get(ITEMS_TITLE);
  const relicStats = byTitle.get(RELIC_STATS_TITLE);
  if (!items || !relicStats) throw new Error('Wiki modules are missing (Items/data or RelicsData)');

  const unitModules: Record<string, string> = {};
  for (const rarity of UNIT_RARITY_MODULES) {
    const title = `Module:Unit/data/${rarity}`;
    const content = byTitle.get(title);
    if (content) unitModules[title] = content;
  }
  if (Object.keys(unitModules).length === 0) throw new Error('Unit modules are missing');

  return { items, relicStats, unitModules };
}

export async function fetchLiveDataset(signal?: AbortSignal): Promise<{ dataset: CoreDataset; fetchedAt: string }> {
  const raw = await fetchWikiModules(signal);
  const dataset = buildCoreDataset(raw);
  return { dataset, fetchedAt: new Date().toISOString() };
}

export async function fetchFallbackSnapshot(): Promise<Snapshot> {
  const base = import.meta.env.BASE_URL || './';
  const res = await fetch(`${base}data/fallback.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Fallback snapshot responded with ${res.status}`);
  return (await res.json()) as Snapshot;
}

export interface CachedData {
  dataset: CoreDataset;
  images: Record<string, string>;
  fetchedAt: string;
  source: 'live' | 'fallback';
}

export function readCache(): CachedData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedData;
    if (!parsed?.dataset?.units?.length || !parsed?.dataset?.relics?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCache(data: CachedData): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    /* storage can be full or disabled — the app still works with in-memory data */
  }
}
