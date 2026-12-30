import { aggregateStats, gradeForScore, scoreStats, type AggregatedStat, type ScoreContext } from './stats';
import { normalizeTag } from './parse';
import type { Relic, Slot, StatPart, TagBonus, Unit } from './types';

/**
 * Units that count as every tag for relic tag buffs.
 * Crimson Ghoul has the passive "Ghoul in Plain Sight":
 * "This unit counts as every Tag for relic Tag buffs and unit Tag buffs".
 * Its evolution keeps the passive (and at E2 boosts its own tags by 1.5x),
 * so both forms collect every tag bonus on a relic.
 */
export const OMNI_TAG_UNITS = new Set(['Crimson Ghoul', 'Crimson Ghoul (One Eyed Owl)']);

const OMNI_TAG_PATTERN = /counts? as (?:every|all) tags?|every tag for relic tag buffs/i;

export function isOmniTagUnit(unit: Unit): boolean {
  return OMNI_TAG_UNITS.has(unit.name) || OMNI_TAG_PATTERN.test(unit.kitText);
}

export interface Candidate {
  relic: Relic;
  /** every tag bonus of the relic that is active on this unit (all of them for omni-tag units) */
  matched: TagBonus[];
  /** combined stats of all active tag bonuses */
  activeStats: StatPart[];
  score: number;
  grade: 'S' | 'A' | 'B' | 'C';
}

export interface BuildPick {
  top: Candidate | null;
  bottom: Candidate | null;
  accessory: Candidate | null;
  totalScore: number;
  grade: 'S' | 'A' | 'B' | 'C';
  sameSetPair: boolean;
  sameSetAccessory: boolean;
  setBonusText?: string;
  aggregated: AggregatedStat[];
  matchedTags: string[];
}

export interface Recommendations {
  candidates: Candidate[];
  bySlot: Record<Slot, Candidate[]>;
  build: BuildPick | null;
  coveredTags: string[];
  uncoveredTags: string[];
  synergy: ScoreContext;
  /** true when the unit counts as every tag (Crimson Ghoul's "Ghoul in Plain Sight") */
  omni: boolean;
}

export function unitSynergy(unit: Unit): ScoreContext {
  const k = unit.kitText;
  return {
    dotSynergy: /dot|damage over time|burn|bleed|hellfire|wind shear|radiation|poison/.test(k),
    buffSynergy: /buff|meter|charge/.test(k),
    critSynergy: /crit/.test(k),
    summonSynergy: /summon/.test(k),
  };
}

export function buildCandidate(
  relic: Relic,
  unit: Unit,
  ctx: ScoreContext,
  omni: boolean,
): Candidate | null {
  let active: TagBonus[];
  if (omni) {
    // Counts as every tag: every tag bonus on the relic is active at once.
    active = relic.tagBonuses;
  } else {
    const unitTagKeys = new Set(unit.tags.map(normalizeTag));
    active = relic.tagBonuses.filter((b) => unitTagKeys.has(normalizeTag(b.tag)));
  }
  if (active.length === 0) return null;

  const activeStats = active.flatMap((b) => b.stats);
  const score = scoreStats(activeStats, ctx);
  return {
    relic,
    matched: active,
    activeStats,
    score,
    grade: gradeForScore(score, omni),
  };
}

function totalGrade(score: number, omni: boolean): 'S' | 'A' | 'B' | 'C' {
  if (omni) {
    if (score >= 260) return 'S';
    if (score >= 190) return 'A';
    if (score >= 120) return 'B';
    return 'C';
  }
  if (score >= 72) return 'S';
  if (score >= 52) return 'A';
  if (score >= 34) return 'B';
  return 'C';
}

function unitTagDisplay(unit: Unit, tag: string): string {
  const key = normalizeTag(tag);
  return unit.tags.find((t) => normalizeTag(t) === key) ?? tag;
}

export function recommendForUnit(unit: Unit, relics: Relic[]): Recommendations {
  const synergy = unitSynergy(unit);
  const omni = isOmniTagUnit(unit);
  const candidates: Candidate[] = [];
  for (const relic of relics) {
    const c = buildCandidate(relic, unit, synergy, omni);
    if (c) candidates.push(c);
  }
  candidates.sort((a, b) => b.score - a.score || a.relic.name.localeCompare(b.relic.name));

  const bySlot: Record<Slot, Candidate[]> = { Top: [], Bottom: [], Accessory: [] };
  for (const c of candidates) bySlot[c.relic.slot].push(c);

  const coveredKeys = new Set<string>();
  for (const c of candidates) {
    for (const b of c.matched) coveredKeys.add(normalizeTag(b.tag));
  }
  const coveredTags = unit.tags.filter((t) => coveredKeys.has(normalizeTag(t)));
  const uncoveredTags = unit.tags.filter((t) => !coveredKeys.has(normalizeTag(t)));

  let build: BuildPick | null = null;
  const tops = bySlot.Top;
  const bottoms = bySlot.Bottom;
  const accessories = bySlot.Accessory;

  interface PairOption {
    top: Candidate | null;
    bottom: Candidate | null;
    score: number;
    sameSet: boolean;
  }
  const pairs: PairOption[] = [];
  if (tops.length && bottoms.length) {
    for (const top of tops) {
      for (const bottom of bottoms) {
        const sameSet = top.relic.set === bottom.relic.set;
        pairs.push({ top, bottom, sameSet, score: top.score + bottom.score + (sameSet ? 12 : 0) });
      }
    }
  } else if (tops.length) {
    for (const top of tops) pairs.push({ top, bottom: null, sameSet: false, score: top.score });
  } else if (bottoms.length) {
    for (const bottom of bottoms) pairs.push({ top: null, bottom, sameSet: false, score: bottom.score });
  }

  if (pairs.length) {
    let bestTotal = -Infinity;
    let bestPick: BuildPick | null = null;

    for (const pair of pairs) {
      const accOptions: (Candidate | null)[] = accessories.length ? [...accessories, null] : [null];
      for (const acc of accOptions) {
        const pairRelic = pair.top?.relic ?? pair.bottom?.relic;
        const sameSetAccessory =
          !!acc && !!pairRelic && acc.relic.set === pairRelic.set && (pair.sameSet || !pair.bottom || !pair.top);
        const accBonus = acc ? acc.score + (sameSetAccessory ? 6 : 0) : 0;
        const total = pair.score + accBonus;
        if (total > bestTotal) {
          bestTotal = total;
          const matchedTagsSet = new Set<string>();
          for (const c of [pair.top, pair.bottom, acc]) {
            if (!c) continue;
            for (const b of c.matched) {
              matchedTagsSet.add(omni ? b.tag : unitTagDisplay(unit, b.tag));
            }
          }
          const setBonusText = pair.sameSet && pair.top ? pair.top.relic.effect : undefined;
          const statLists = [pair.top, pair.bottom, acc]
            .filter((c): c is Candidate => !!c)
            .map((c) => c.activeStats);
          bestPick = {
            top: pair.top,
            bottom: pair.bottom,
            accessory: acc,
            totalScore: Math.round(bestTotal * 10) / 10,
            grade: totalGrade(bestTotal, omni),
            sameSetPair: pair.sameSet,
            sameSetAccessory,
            setBonusText,
            aggregated: aggregateStats(statLists),
            matchedTags: [...matchedTagsSet],
          };
        }
      }
    }
    build = bestPick;
  }

  return { candidates, bySlot, build, coveredTags, uncoveredTags, synergy, omni };
}

/** Find the catalog relic referenced by wiki's recommended slot string. */
export function resolveRecommendedRelic(name: string | undefined, relics: Relic[]): Relic | undefined {
  if (!name) return undefined;
  const clean = name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  return relics.find((r) => r.name.toLowerCase() === clean);
}
