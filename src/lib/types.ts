export type Lang = 'ru' | 'en';

export type Slot = 'Top' | 'Bottom' | 'Accessory';

export type StatKey =
  | 'damage'
  | 'dot'
  | 'spa'
  | 'range'
  | 'critRate'
  | 'critDamage'
  | 'elemental'
  | 'buffPotency'
  | 'hyperArmor'
  | 'armorPen'
  | 'bossDamage'
  | 'summonHp'
  | 'area'
  | 'other';

export interface StatPart {
  key: StatKey;
  value: number;
  raw: string;
}

export interface TagBonus {
  tag: string;
  text: string;
  stats: StatPart[];
}

export interface Relic {
  id: string;
  name: string;
  set: string;
  slot: Slot;
  rarity: string;
  stage: string;
  effect: string;
  effectKind: 'set' | 'accessory';
  tagBonuses: TagBonus[];
  drop: string;
}

export interface RecommendedRelics {
  trait?: string;
  top?: string;
  bottom?: string;
  accessory?: string;
  mainPerks?: string;
  sidePerks?: string;
}

export interface Unit {
  id: string;
  name: string;
  rarity: string;
  tags: string[];
  element: string;
  subtype: string;
  unitType: string;
  aoe: string;
  series: string;
  placements?: number;
  image?: string;
  shinyImage?: string;
  obtainable: string;
  totalCost?: number;
  recommended?: RecommendedRelics;
  /** lowercased passives text used for synergy hints */
  kitText: string;
}

export interface TagInfo {
  tag: string;
  units: number;
  relics: number;
}

export interface CoreDataset {
  units: Unit[];
  relics: Relic[];
  tags: TagInfo[];
}

export interface Snapshot extends CoreDataset {
  generatedAt: string;
  images: Record<string, string>;
}

export interface RawModules {
  items: string;
  relicStats: string;
  unitModules: Record<string, string>;
}
