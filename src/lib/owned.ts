import { useSyncExternalStore } from 'react';
import { normalizeTag } from './parse';
import type { Relic } from './types';

/** One relic the player has, with the tags that rolled on it. */
export interface OwnedCopy {
  key: string;
  relicId: string;
  tags: string[];
}

const STORAGE_KEY = 'utdx-relic-finder:owned:v1';

function read(): OwnedCopy[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let copies = read();
const listeners = new Set<() => void>();

function save(next: OwnedCopy[]) {
  copies = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage disabled: the list lives until the page is closed */
  }
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useOwned = () => useSyncExternalStore(subscribe, () => copies);

export function addCopy(relicId: string, tags: string[]) {
  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  save([...copies, { key, relicId, tags }]);
}

export function removeCopy(key: string) {
  save(copies.filter((c) => c.key !== key));
}

/** Each copy becomes its own relic that only has the bonuses of its tags. */
export function ownedRelics(relics: Relic[], owned: OwnedCopy[]): Relic[] {
  return owned.flatMap((copy) => {
    const relic = relics.find((r) => r.id === copy.relicId);
    if (!relic) return [];
    const keys = new Set(copy.tags.map(normalizeTag));
    return [
      {
        ...relic,
        id: `${relic.id}|${copy.key}`,
        tagBonuses: relic.tagBonuses.filter((b) => keys.has(normalizeTag(b.tag))),
      },
    ];
  });
}
