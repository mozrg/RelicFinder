import { evalLuaModule } from './lua';
import { parseBonusText } from './stats';
import type {
  CoreDataset,
  RawModules,
  RecommendedRelics,
  Relic,
  Slot,
  TagBonus,
  TagInfo,
  Unit,
} from './types';

export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function cleanText(input: unknown): string {
  return String(input ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, (_m, t: string) => t.replace(/_/g, ' '))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

function tidy(value: unknown): string {
  const s = cleanText(value).replace(/\s+/g, ' ').trim();
  if (!s || /^(tba|tbd|n\/a|none)$/i.test(s)) return '';
  return s;
}

function parseRecommended(raw: any): RecommendedRelics | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec: RecommendedRelics = {
    trait: tidy(raw.trait),
    top: tidy(raw.relicTop),
    bottom: tidy(raw.relicBottom),
    accessory: tidy(raw.accessory),
    mainPerks: tidy(raw.mainPerks),
    sidePerks: tidy(raw.sidePerks),
  };
  const hasAny = rec.trait || rec.top || rec.bottom || rec.accessory || rec.mainPerks;
  return hasAny ? rec : undefined;
}

function stripRelicSuffix(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function parseUnitModule(src: string, fallbackRarity: string): Unit[] {
  const out: Unit[] = [];
  let table: any;
  try {
    table = evalLuaModule(src);
  } catch (err) {
    console.warn('Failed to parse unit module', fallbackRarity, err);
    return out;
  }
  if (!table || typeof table !== 'object') return out;

  for (const [rawName, raw] of Object.entries<any>(table)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(rawName).trim();
    if (!name || /^tbd$/i.test(name)) continue;
    const tagString = String(raw.tags ?? '');
    const seen = new Set<string>();
    const tags: string[] = [];
    for (const part of tagString.split(',')) {
      const tag = part.trim();
      if (!tag || /^(none|tbd|n\/a)$/i.test(tag)) continue;
      const key = normalizeTag(tag);
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push(tag);
    }

    const recommended = parseRecommended(raw.recommended);
    if (recommended) {
      if (recommended.top) recommended.top = stripRelicSuffix(recommended.top);
      if (recommended.bottom) recommended.bottom = stripRelicSuffix(recommended.bottom);
      if (recommended.accessory) recommended.accessory = stripRelicSuffix(recommended.accessory);
    }

    let kitText = '';
    if (raw.passives && typeof raw.passives === 'object') {
      const chunks: string[] = [];
      for (const p of Object.values<any>(raw.passives)) {
        if (!p || typeof p !== 'object') continue;
        chunks.push(`${p.name ?? ''} ${p.description ?? ''}`);
      }
      kitText = cleanText(chunks.join(' ')).toLowerCase();
    }

    out.push({
      id: name,
      name,
      rarity: tidy(raw.rarity) || fallbackRarity,
      tags,
      element: tidy(raw.element),
      subtype: tidy(raw.subtype),
      unitType: tidy(raw.unitType),
      aoe: tidy(raw.aoe),
      series: tidy(raw.series),
      placements: typeof raw.placements === 'number' ? raw.placements : undefined,
      image: tidy(raw.image) || undefined,
      shinyImage: tidy(raw.shinyImage) || undefined,
      obtainable: tidy(raw.obtainable),
      totalCost: typeof raw.totalCost === 'number' ? raw.totalCost : undefined,
      recommended,
      kitText,
    });
  }
  return out;
}

interface ItemEntry {
  name: string;
  type: string;
  rarity?: string;
  set?: string;
  stage?: string;
  info?: string;
}

interface RawRelic {
  id: string;
  name: string;
  set: string;
  rarity: string;
  stage: string;
  slot: Slot;
  effect: string;
  effectKind: 'set' | 'accessory';
  tagBonuses: TagBonus[];
  drop: string;
}

const SLOT_KEYS: Slot[] = ['Top', 'Bottom', 'Accessory'];

function parseItemsAndStats(itemsSrc: string, statsSrc: string): RawRelic[] {
  const itemsTable: any = evalLuaModule(itemsSrc) ?? [];
  const items: ItemEntry[] = (Array.isArray(itemsTable) ? itemsTable : Object.values(itemsTable)).filter(
    Boolean,
  ) as ItemEntry[];
  const statsData: any = evalLuaModule(statsSrc) ?? {};
  const sets: Record<string, any> = statsData.sets && typeof statsData.sets === 'object' ? statsData.sets : {};

  // Slot map and set info collected from the stats-calculator module.
  const slotByRelic = new Map<string, Slot>();
  for (const set of Object.values<any>(sets)) {
    if (!set || typeof set !== 'object' || !set.slots) continue;
    for (const key of SLOT_KEYS) {
      const relicName = set.slots[key];
      if (typeof relicName === 'string' && relicName) {
        slotByRelic.set(relicName, key);
      }
    }
  }

  const entries = items.filter((it) => it && it.type === 'Relics' && it.name);
  const relics: RawRelic[] = [];

  for (const item of entries) {
    const name = String(item.name).trim();
    const set = tidy(item.set) || '—';
    const cleanedRaw = String(item.info ?? '').replace(/<br\s*\/?>/gi, '\n');
    const rawLines = cleanedRaw.split('\n');
    const tagBonuses: TagBonus[] = [];
    const effectLines: string[] = [];
    const dropLines: string[] = [];

    for (const rawLine of rawLines) {
      let line = cleanText(rawLine).replace(/\s+/g, ' ').trim();
      if (!line) continue;
      if (/^drop\s*:/i.test(line)) {
        dropLines.push(line.replace(/^drop\s*:\s*/i, ''));
        continue;
      }
      // "<b>Drop:</b> ..." was already stripped of tags and becomes "Drop: ..."
      const tagMatch = line.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (tagMatch && tagMatch[1].trim().toLowerCase() !== 'full set bonus') {
        const tag = tagMatch[1].trim();
        const text = tagMatch[2].trim();
        if (text && !tagBonuses.some((b) => normalizeTag(b.tag) === normalizeTag(tag))) {
          tagBonuses.push({ tag, text, stats: parseBonusText(text) });
        }
        continue;
      }
      line = line.replace(/^\[full set bonus\]\s*/i, '');
      if (line) effectLines.push(line);
    }

    const stage = tidy(item.stage).replace(/^obtained from\s+/i, '');
    const rarity = tidy(item.rarity) || 'Variable';
    let slot: Slot = slotByRelic.get(name) ?? 'Accessory';
    if (!slotByRelic.has(name)) {
      // Fallback inference for brand-new sets that aren't in RelicsData yet.
      if (/\b(top|shirt|jacket|cloak|coat|uniform|chestplate|vest|armor|suit)\b/i.test(name)) slot = 'Top';
      else if (/\b(bottom|pants|skirt|leggings|trousers)\b/i.test(name)) slot = 'Bottom';
    }

    relics.push({
      id: name,
      name,
      set,
      rarity,
      stage,
      slot,
      effect: effectLines.join(' ').replace(/^\[full set bonus\]\s*/i, '').trim(),
      effectKind: slot === 'Accessory' ? 'accessory' : 'set',
      tagBonuses,
      drop: dropLines.join(' '),
    });
  }

  // Merge structured tag perks / effects from the stats-calculator module.
  const byName = new Map(relics.map((r) => [r.name, r]));
  const visitedSets = new Set<any>();
  for (const set of Object.values<any>(sets)) {
    if (!set || typeof set !== 'object' || visitedSets.has(set)) continue;
    visitedSets.add(set);
    const slots: Record<string, string> = set.slots ?? {};
    for (const key of SLOT_KEYS) {
      const relicName = slots[key];
      if (!relicName) continue;
      const relic = byName.get(relicName);
      if (!relic) continue;
      if (set.rarity && (relic.rarity === 'Variable' || !relic.rarity)) {
        relic.rarity = String(set.rarity);
      }
      if (set.text && !relic.effect) {
        relic.effect = tidy(set.text);
      }
      const groups = set.groups;
      if (groups && typeof groups === 'object') {
        for (const [tag, group] of Object.entries<any>(groups)) {
          if (!group || typeof group !== 'object') continue;
          const text = tidy(group.text);
          if (!text) continue;
          if (relic.tagBonuses.some((b) => normalizeTag(b.tag) === normalizeTag(tag))) continue;
          relic.tagBonuses.push({ tag, text, stats: parseBonusText(text) });
        }
      }
    }
  }

  return relics;
}

export function buildCoreDataset(raw: RawModules): CoreDataset {
  const relicsRaw = parseItemsAndStats(raw.items, raw.relicStats);

  const unitMap = new Map<string, Unit>();
  for (const [modName, src] of Object.entries(raw.unitModules)) {
    const rarity = modName.split('/').pop() ?? '';
    for (const unit of parseUnitModule(src, rarity)) {
      const existing = unitMap.get(unit.name);
      if (!existing) {
        unitMap.set(unit.name, unit);
        continue;
      }
      // Prefer the richer entry if a unit appears in more than one module.
      const existingScore = existing.tags.length + existing.kitText.length / 1000;
      const nextScore = unit.tags.length + unit.kitText.length / 1000;
      if (nextScore > existingScore) unitMap.set(unit.name, unit);
    }
  }
  const units = [...unitMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  // Tag index with canonical display casing (prefer unit tag casing).
  interface TagBucket {
    display: string;
    displayScore: number;
    units: number;
    relics: number;
  }
  const bucketMap = new Map<string, TagBucket>();
  const addTag = (tag: string, kind: 'unit' | 'relic') => {
    const key = normalizeTag(tag);
    if (!key) return;
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = { display: tag, displayScore: 0, units: 0, relics: 0 };
      bucketMap.set(key, bucket);
    }
    if (kind === 'unit') {
      bucket.units += 1;
      // Tags written with normal title casing are preferred for display.
      const title = /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/.test(tag);
      bucket.displayScore += title ? 2 : 1;
      if (title && bucket.display !== tag && bucket.displayScore <= 2) bucket.display = tag;
    } else {
      bucket.relics += 1;
      if (bucket.units === 0) bucket.display = tag;
    }
  };
  for (const unit of units) for (const tag of unit.tags) addTag(tag, 'unit');
  for (const relic of relicsRaw) for (const bonus of relic.tagBonuses) addTag(bonus.tag, 'relic');

  const tags: TagInfo[] = [...bucketMap.values()]
    .map((b) => ({ tag: b.display, units: b.units, relics: b.relics }))
    .sort((a, b) => b.units - a.units || b.relics - a.relics || a.tag.localeCompare(b.tag));

  const relics: Relic[] = relicsRaw.map((r) => ({ ...r }));

  return { units, relics, tags };
}

/** Extract the relic that can be rolled for a given tag from the parsed dataset. */
export function relicMatchesUnit(relic: Relic, unit: Unit): TagBonus[] {
  const unitTags = new Set(unit.tags.map(normalizeTag));
  return relic.tagBonuses.filter((b) => unitTags.has(normalizeTag(b.tag)));
}

export function findTagInfo(tags: TagInfo[], tag: string): TagInfo | undefined {
  const key = normalizeTag(tag);
  return tags.find((t) => normalizeTag(t.tag) === key);
}
