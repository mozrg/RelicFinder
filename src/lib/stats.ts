import type { Lang, StatKey, StatPart } from './types';

interface StatDef {
  key: StatKey;
  pattern: RegExp;
  ru: string;
  en: string;
  shortRu: string;
  shortEn: string;
  /** points per 1% when the value is positive; negative values count against the score */
  weight: number;
  /** for SPA / cooldown, a negative value is the desirable direction */
  negativeIsGood?: boolean;
}

/**
 * Order matters: more specific stats must be tested before the plain "damage".
 */
export const STAT_DEFS: StatDef[] = [
  { key: 'critRate', pattern: /\bcrit(?:ical)?\s*(?:rate|chance)\b/i, ru: 'Крит. шанс', en: 'Crit Rate', shortRu: 'крит', shortEn: 'CR', weight: 0.85 },
  { key: 'critDamage', pattern: /\bcrit(?:ical)?\s*(?:damage|dmg)\b/i, ru: 'Крит. урон', en: 'Crit Damage', shortRu: 'крит. урон', shortEn: 'CD', weight: 0.45 },
  { key: 'dot', pattern: /\b(?:dot|damage\s+over\s+time)\b/i, ru: 'Урон DoT', en: 'DoT Damage', shortRu: 'DoT', shortEn: 'DoT', weight: 0.85 },
  { key: 'hyperArmor', pattern: /\bhyper\s*armou?r\b/i, ru: 'Урон по Hyper Armor', en: 'Hyper Armor Damage', shortRu: 'hyper armor', shortEn: 'HA', weight: 0.5 },
  { key: 'armorPen', pattern: /\barmou?r\s*pen(?:etration)?\b/i, ru: 'Пробитие брони', en: 'Armor Penetration', shortRu: 'пробитие', shortEn: 'AP', weight: 0.7 },
  { key: 'bossDamage', pattern: /\bboss\s*(?:damage|dmg)\b/i, ru: 'Урон по боссам', en: 'Boss Damage', shortRu: 'боссы', shortEn: 'Boss', weight: 0.6 },
  { key: 'summonHp', pattern: /\bsummon\s*hp\b/i, ru: 'HP призывов', en: 'Summon HP', shortRu: 'HP призывов', shortEn: 'Summon HP', weight: 0.3 },
  { key: 'area', pattern: /\baoe(?:\s*size)?\b/i, ru: 'Размер AoE', en: 'AoE Size', shortRu: 'AoE', shortEn: 'AoE', weight: 0.25 },
  { key: 'elemental', pattern: /\b(?:elemental|element)\s*(?:damage|dmg)\b/i, ru: 'Стихийный урон', en: 'Elemental Damage', shortRu: 'стихии', shortEn: 'Elem', weight: 0.75 },
  { key: 'buffPotency', pattern: /\bbuff\s*potency\b/i, ru: 'Сила баффов', en: 'Buff Potency', shortRu: 'баффы', shortEn: 'Buff', weight: 0.55 },
  { key: 'spa', pattern: /\b(?:spa|cooldown|attack\s+speed)\b/i, ru: 'SPA', en: 'SPA', shortRu: 'SPA', shortEn: 'SPA', weight: 1.4, negativeIsGood: true },
  { key: 'range', pattern: /\brange\b/i, ru: 'Радиус', en: 'Range', shortRu: 'радиус', shortEn: 'Range', weight: 0.45 },
  { key: 'damage', pattern: /\b(?:damage|dmg)\b/i, ru: 'Урон', en: 'Damage', shortRu: 'урон', shortEn: 'DMG', weight: 1.0 },
];

export function statLabel(key: StatKey, lang: Lang, short = false): string {
  const def = STAT_DEFS.find((d) => d.key === key);
  if (!def) return key;
  if (short) return lang === 'ru' ? def.shortRu : def.shortEn;
  return lang === 'ru' ? def.ru : def.en;
}

export function statDef(key: StatKey): StatDef | undefined {
  return STAT_DEFS.find((d) => d.key === key);
}

/** Parse a tag-bonus line like "+20% Damage, -5% SPA, +10% Range" into structured parts. */
export function parseBonusText(text: string): StatPart[] {
  const parts: StatPart[] = [];
  const chunks = text
    .replace(/\s+/g, ' ')
    .split(/,\s*(?=[+-]?\d)/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const chunk of chunks) {
    const m = chunk.match(/([+-]?\d+(?:[.,]\d+)?)\s*%\s*(.+)$/);
    if (!m) continue;
    const value = Number(m[1].replace(',', '.'));
    const label = m[2].trim();
    const def = STAT_DEFS.find((d) => d.pattern.test(label));
    parts.push({
      key: def?.key ?? 'other',
      value,
      raw: label,
    });
  }
  return parts;
}

export interface ScoreContext {
  dotSynergy?: boolean;
  buffSynergy?: boolean;
  critSynergy?: boolean;
  summonSynergy?: boolean;
}

export function scoreStats(stats: StatPart[], ctx: ScoreContext = {}): number {
  let score = 0;
  for (const s of stats) {
    const def = statDef(s.key);
    if (!def) {
      score += Math.abs(s.value) * 0.2;
      continue;
    }
    let weight = def.weight;
    if (s.key === 'dot' && ctx.dotSynergy) weight *= 1.3;
    if (s.key === 'buffPotency' && ctx.buffSynergy) weight *= 1.3;
    if (s.key === 'critRate' || s.key === 'critDamage') {
      if (ctx.critSynergy) weight *= 1.15;
    }
    if (s.key === 'summonHp' && ctx.summonSynergy) weight *= 1.2;
    if (def.negativeIsGood) {
      score += -s.value * weight;
    } else {
      score += s.value * weight;
    }
  }
  return Math.round(score * 10) / 10;
}

export interface AggregatedStat {
  key: StatKey;
  value: number;
}

export function aggregateStats(statLists: StatPart[][]): AggregatedStat[] {
  const map = new Map<StatKey, number>();
  for (const list of statLists) {
    for (const s of list) {
      map.set(s.key, (map.get(s.key) ?? 0) + s.value);
    }
  }
  return [...map.entries()]
    .filter(([, value]) => Math.abs(value) > 0.001)
    .map(([key, value]) => ({ key, value: Math.round(value * 10) / 10 }));
}

export function gradeForScore(score: number, allTags = false): 'S' | 'A' | 'B' | 'C' {
  if (allTags) {
    if (score >= 70) return 'S';
    if (score >= 48) return 'A';
    if (score >= 28) return 'B';
    return 'C';
  }
  if (score >= 30) return 'S';
  if (score >= 22) return 'A';
  if (score >= 14) return 'B';
  return 'C';
}

export function formatPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded}%`;
}
