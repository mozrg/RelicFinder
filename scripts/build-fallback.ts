/**
 * Builds public/data/fallback.json — a bundled snapshot of the wiki data
 * plus resolved image URLs. The website still refreshes live on every load;
 * the snapshot is only used if the wiki API is unreachable.
 *
 * Run with: npm run snapshot
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchWikiModules, fileKey, WIKI_ORIGIN } from '../src/lib/api';
import { buildCoreDataset } from '../src/lib/parse';
import type { Snapshot } from '../src/lib/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '..', 'public', 'data', 'fallback.json');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(params: Record<string, string>): Promise<any> {
  const url = `${WIKI_ORIGIN}/api.php?${new URLSearchParams({ ...params, format: 'json', formatversion: '2' })}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'utdx-relic-finder/1.0 (fan site snapshot builder)' },
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

async function resolveFileImages(files: string[]): Promise<Record<string, string>> {
  const images: Record<string, string> = {};
  const unique = [...new Set(files.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    try {
      const data = await api({
        action: 'query',
        titles: batch.map((f) => `File:${f}`).join('|'),
        prop: 'imageinfo',
        iiprop: 'url',
        iiurlwidth: '480',
      });
      for (const page of data?.query?.pages ?? []) {
        if (page.missing || !page.imageinfo?.[0]) continue;
        const rawTitle = String(page.title || '').replace(/^File:/i, '');
        const url = page.imageinfo[0].thumburl || page.imageinfo[0].url;
        if (url) images[fileKey(rawTitle)] = url;
      }
    } catch (err) {
      console.warn('imageinfo batch failed:', err);
    }
    await sleep(120);
  }
  return images;
}

async function resolvePageImages(pages: string[]): Promise<Record<string, string>> {
  const images: Record<string, string> = {};
  const unique = [...new Set(pages.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 20) {
    const batch = unique.slice(i, i + 20);
    try {
      const data = await api({
        action: 'query',
        titles: batch.join('|'),
        prop: 'pageimages',
        piprop: 'thumbnail',
        pithumbsize: '480',
      });
      for (const page of data?.query?.pages ?? []) {
        const url = page.thumbnail?.source;
        if (url) images[page.title] = url;
      }
    } catch (err) {
      console.warn('pageimages batch failed:', err);
    }
    await sleep(120);
  }
  return images;
}

async function main() {
  console.log('Fetching wiki modules…');
  const raw = await fetchWikiModules();
  const dataset = buildCoreDataset(raw);
  console.log(`Parsed ${dataset.units.length} units, ${dataset.relics.length} relics, ${dataset.tags.length} tags`);

  const files: string[] = [];
  for (const unit of dataset.units) {
    if (unit.image) files.push(unit.image);
  }
  for (const relic of dataset.relics) files.push(`${fileKey(relic.name)}.png`);

  console.log(`Resolving ${files.length} image files…`);
  const images = await resolveFileImages(files);

  const missingRelics = dataset.relics.filter((r) => !images[`${fileKey(r.name)}.png`]).map((r) => r.name);
  if (missingRelics.length) {
    console.log(`Trying pageimages for ${missingRelics.length} relics…`);
    const found = await resolvePageImages(missingRelics);
    for (const name of missingRelics) {
      const url = found[name];
      if (url) images[`${fileKey(name)}.png`] = url;
    }
  }

  const missingUnits = dataset.units.filter((u) => {
    const file = u.image || `${fileKey(u.name)}.png`;
    return !images[fileKey(file)];
  });
  if (missingUnits.length) {
    console.log(`Trying pageimages for ${missingUnits.length} units…`);
    const found = await resolvePageImages(missingUnits.map((u) => u.name));
    for (const unit of missingUnits) {
      const url = found[unit.name];
      const key = fileKey(unit.image || `${fileKey(unit.name)}.png`);
      if (url) images[key] = url;
    }
  }

  const snapshot: Snapshot = {
    generatedAt: new Date().toISOString(),
    images,
    units: dataset.units,
    relics: dataset.relics,
    tags: dataset.tags,
  };

  await mkdir(dirname(OUT), { recursive: true });
  const json = JSON.stringify(snapshot);
  await writeFile(OUT, json, 'utf8');
  const resolvedRelic = dataset.relics.filter((r) => images[`${fileKey(r.name)}.png`]).length;
  const resolvedUnits = dataset.units.filter((u) => {
    const file = u.image || `${fileKey(u.name)}.png`;
    return !!images[fileKey(file)];
  }).length;
  console.log(`Wrote ${OUT} (${(json.length / 1024).toFixed(1)} KB)`);
  console.log(`Images resolved: units ${resolvedUnits}/${dataset.units.length}, relics ${resolvedRelic}/${dataset.relics.length}`);
  if (missingRelics.length) console.log('Relics without image:', missingRelics.join(', '));
  const stillMissingUnits = dataset.units.filter((u) => {
    const file = u.image || `${fileKey(u.name)}.png`;
    return !images[fileKey(file)];
  });
  if (stillMissingUnits.length) console.log('Units without image:', stillMissingUnits.map((u) => u.name).join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

