import { useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink, MapPin, Search, X } from 'lucide-react';
import type { Lang, Relic, Slot, TagInfo, Unit } from '../lib/types';
import { normalizeTag } from '../lib/parse';
import { relicImage, wikiPageUrl } from '../lib/api';
import { isOmniTagUnit, recommendForUnit, type Candidate } from '../lib/recommend';
import { useOwned } from '../lib/owned';
import { OwnedControls } from './OwnedControls';
import { RelicUnits } from './RelicUnits';
import { RelicImage, StatChips, TagSeal, slotLabel } from './ui';

interface AllRelicsViewProps {
  units: Unit[];
  relics: Relic[];
  tags: TagInfo[];
  images: Record<string, string>;
  unit?: Unit;
  t: (key: string, vars?: Record<string, string | number>) => string;
  lang: Lang;
}

type SlotFilter = 'all' | Slot;

/** Catalog filters survive a visit to a unit page. */
let savedCatalog: { query: string; slot: SlotFilter; tagFilter: string } | null = null;

export function AllRelicsView({ units, relics, tags, images, unit, t, lang }: AllRelicsViewProps) {
  const saved = unit ? null : savedCatalog;
  const [query, setQuery] = useState(saved?.query ?? '');
  const [slot, setSlot] = useState<SlotFilter>(saved?.slot ?? 'all');
  const [tagFilter, setTagFilter] = useState(saved?.tagFilter ?? 'all');
  const [onlyMatching, setOnlyMatching] = useState(false);
  const [openRelic, setOpenRelic] = useState<Relic | null>(null);

  useEffect(() => {
    if (!unit) savedCatalog = { query, slot, tagFilter };
  }, [unit, query, slot, tagFilter]);

  const [onlyOwned, setOnlyOwned] = useState(false);
  const owned = useOwned();
  const ownedIds = useMemo(() => new Set(owned.map((c) => c.relicId)), [owned]);

  const candidateMap = useMemo(() => {
    const map = new Map<string, Candidate>();
    if (!unit) return map;
    const rec = recommendForUnit(unit, relics);
    for (const c of rec.candidates) map.set(c.relic.id, c);
    return map;
  }, [unit, relics]);

  const tagOptions = useMemo(() => {
    return [...tags].filter((tag) => tag.relics > 0).sort((a, b) => b.relics - a.relics || a.tag.localeCompare(b.tag));
  }, [tags]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tagKey = tagFilter !== 'all' ? normalizeTag(tagFilter) : null;
    const list = relics.filter((relic) => {
      if (slot !== 'all' && relic.slot !== slot) return false;
      if (onlyOwned && !ownedIds.has(relic.id)) return false;
      if (onlyMatching && unit && !candidateMap.has(relic.id)) return false;
      if (tagKey && !relic.tagBonuses.some((b) => normalizeTag(b.tag) === tagKey)) return false;
      if (q && !`${relic.name} ${relic.set}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (unit) {
      return [...list].sort((a, b) => {
        const ca = candidateMap.get(a.id);
        const cb = candidateMap.get(b.id);
        if (ca && cb) return cb.score - ca.score || a.name.localeCompare(b.name);
        if (ca) return -1;
        if (cb) return 1;
        return a.name.localeCompare(b.name);
      });
    }
    // Default catalog order: relics with tag bonuses first, grouped by set;
    // exclusive/generic relics follow alphabetically.
    const slotRank: Record<Slot, number> = { Top: 0, Bottom: 1, Accessory: 2 };
    return [...list].sort((a, b) => {
      const ta = a.tagBonuses.length ? 0 : 1;
      const tb = b.tagBonuses.length ? 0 : 1;
      if (ta !== tb) return ta - tb;
      if (ta === 0) {
        const bySet = a.set.localeCompare(b.set);
        if (bySet) return bySet;
        const bySlot = slotRank[a.slot] - slotRank[b.slot];
        if (bySlot) return bySlot;
        return a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
  }, [relics, query, slot, tagFilter, onlyMatching, unit, candidateMap, onlyOwned, ownedIds]);

  const reset = () => {
    setQuery('');
    setSlot('all');
    setTagFilter('all');
    setOnlyMatching(false);
    setOnlyOwned(false);
  };

  const hasFilters = !!query.trim() || slot !== 'all' || tagFilter !== 'all' || onlyMatching || onlyOwned;
  const unitTagKeys = useMemo(() => new Set((unit?.tags ?? []).map(normalizeTag)), [unit]);
  const allTagsActive = unit ? isOmniTagUnit(unit) : false;

  return (
    <div className="catalog-view">
      <div className="catalog-toolbar">
        <div className="search-field search-field--compact">
          <Search size={16} strokeWidth={1.8} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('catalog.search')}
            aria-label={t('catalog.search')}
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label={t('home.clear')}>
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="segmented" role="group" aria-label={t('common.step')}>
          {(['all', 'Top', 'Bottom', 'Accessory'] as SlotFilter[]).map((value) => (
            <button
              key={value}
              type="button"
              className={slot === value ? 'is-on' : undefined}
              onClick={() => setSlot(value)}
              aria-pressed={slot === value}
            >
              {value === 'all' ? t('catalog.slotAll') : slotLabel(value, t)}
            </button>
          ))}
        </div>

        <label className="select-wrap">
          <span className="visually-hidden">{t('relic.tags')}</span>
          <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="select">
            <option value="all">{t('catalog.tagAll')}</option>
            {tagOptions.map((tag) => (
              <option key={tag.tag} value={tag.tag}>
                {tag.tag} · {tag.relics}
              </option>
            ))}
          </select>
        </label>

        <label className="check">
          <input type="checkbox" checked={onlyOwned} onChange={(e) => setOnlyOwned(e.target.checked)} />
          <span className="check-box" aria-hidden="true">
            <Check size={12} strokeWidth={2.5} />
          </span>
          {t('owned.filter')}
        </label>

        {unit ? (
          <label className="check">
            <input
              type="checkbox"
              checked={onlyMatching}
              onChange={(e) => setOnlyMatching(e.target.checked)}
            />
            <span className="check-box" aria-hidden="true">
              <Check size={12} strokeWidth={2.5} />
            </span>
            {t('catalog.onlyMatching')}
          </label>
        ) : null}
      </div>

      <div className="catalog-meta">
        <span>{t('catalog.count', { shown: filtered.length, total: relics.length })}</span>
        {hasFilters ? (
          <button type="button" className="link-btn" onClick={reset}>
            {t('catalog.reset')}
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-panel">
          <Search size={22} strokeWidth={1.5} aria-hidden="true" />
          <h3>{t('catalog.noneTitle')}</h3>
          <p>{t('catalog.noneBody')}</p>
          <button type="button" className="btn btn--ghost" onClick={reset}>
            {t('catalog.reset')}
          </button>
        </div>
      ) : (
        <div className="relic-grid">
          {filtered.map((relic) => {
            const candidate = candidateMap.get(relic.id);
            return (
              <RelicCard
                key={relic.id}
                relic={relic}
                imageSrc={relicImage(relic, images)}
                matched={!!candidate}
                unitTagKeys={unit ? unitTagKeys : null}
                allTagsActive={allTagsActive}
                t={t}
                lang={lang}
                onShowUnits={() => setOpenRelic(relic)}
              />
            );
          })}
        </div>
      )}

      {openRelic ? (
        <RelicUnits relic={openRelic} units={units} images={images} t={t} onClose={() => setOpenRelic(null)} />
      ) : null}
    </div>
  );
}

interface RelicCardProps {
  onShowUnits: () => void;
  relic: Relic;
  imageSrc: string;
  matched: boolean;
  unitTagKeys: Set<string> | null;
  /** unit counts as every tag (Crimson Ghoul): every tag bonus on the relic is active */
  allTagsActive: boolean;
  t: (key: string, vars?: Record<string, string | number>) => string;
  lang: Lang;
}

function RelicCard({ relic, imageSrc, matched, unitTagKeys, allTagsActive, t, lang, onShowUnits }: RelicCardProps) {
  const rarityShown = relic.rarity && relic.rarity !== 'Variable' ? relic.rarity : null;
  return (
    <article className={`relic-card${matched ? ' is-match' : ''}`}>
      <header className="relic-card-head">
        <RelicImage src={imageSrc} alt={relic.name} size="md" />
        <div className="relic-card-title">
          <h3 className="relic-name">{relic.name}</h3>
          <p className="relic-set">{relic.set}</p>
          <div className="relic-badges">
            <span className={`slot-badge slot-badge--${relic.slot.toLowerCase()}`}>
              {slotLabel(relic.slot, t)}
            </span>
            {rarityShown ? (
              <span className={`rarity-text rarity-${rarityShown.toLowerCase().replace(/[^a-z]/g, '')}`}>
                <span className="rarity-dot" aria-hidden="true" />
                {rarityShown}
              </span>
            ) : null}
            {matched ? (
              <span className="fit-badge">
                <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                {t('relic.fit')}
              </span>
            ) : null}
          </div>
        </div>
        <a
          className="icon-link"
          href={wikiPageUrl(relic.name)}
          target="_blank"
          rel="noreferrer noopener"
          title={t('relic.openWiki')}
          aria-label={t('relic.openWiki')}
        >
          <ExternalLink size={15} strokeWidth={1.8} />
        </a>
      </header>

      {relic.effect ? (
        <p className="relic-effect" title={relic.effect}>
          <span className="effect-kind">
            {t(relic.effectKind === 'set' ? 'rec.setBonus' : 'rec.accEffect')}
          </span>
          {relic.effect}
        </p>
      ) : null}

      <div className="relic-tags">
        {relic.tagBonuses.length ? (
          relic.tagBonuses.map((bonus) => {
            const isMatch = allTagsActive || (!!unitTagKeys && unitTagKeys.has(normalizeTag(bonus.tag)));
            return (
              <div key={bonus.tag} className={`tag-bonus${isMatch ? ' is-match' : ''}`}>
                <TagSeal tag={bonus.tag} variant={isMatch ? 'matched' : 'neutral'} />
                <StatChips stats={bonus.stats} lang={lang} />
              </div>
            );
          })
        ) : (
          <span className="muted-small">{t('relic.noTags')}</span>
        )}
      </div>

      {relic.tagBonuses.length ? (
        <button type="button" className="link-btn relic-units-btn" onClick={onShowUnits}>
          {t('relic.units')}
        </button>
      ) : null}

      {relic.tagBonuses.length ? <OwnedControls relic={relic} t={t} /> : null}

      <footer className="relic-card-foot">
        {relic.stage ? (
          <span className="relic-source">
            <MapPin size={13} strokeWidth={1.8} aria-hidden="true" />
            {relic.stage}
          </span>
        ) : (
          <span />
        )}
        {relic.drop ? (
          <span className="relic-drop">
            {t('relic.drop')}: {relic.drop}
          </span>
        ) : null}
      </footer>
    </article>
  );
}
