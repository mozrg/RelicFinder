import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { CoreDataset, TagInfo, Unit } from '../lib/types';
import { normalizeTag } from '../lib/parse';
import { unitImage } from '../lib/api';
import { TagSeal, UnitImage } from './ui';

const RARITY_ORDER = [
  'Unrivaled',
  'Universal',
  'Boundless',
  'Secret',
  'Exclusive',
  'Synchro',
  'Mythic',
  'Legendary',
  'Epic',
  'Rare',
];

function rarityRank(rarity: string): number {
  const idx = RARITY_ORDER.findIndex((r) => r.toLowerCase() === rarity.toLowerCase());
  return idx === -1 ? 99 : idx;
}

export function rarityClass(rarity: string): string {
  return `rarity-${rarity.toLowerCase().replace(/[^a-z]/g, '')}`;
}

interface HomePageProps {
  dataset: CoreDataset;
  images: Record<string, string>;
  t: (key: string, vars?: Record<string, string | number>) => string;
  navigate: (hash: string) => void;
  initialTag?: string;
}

const PAGE_SIZE = 36;

interface HomeState {
  query: string;
  activeTag: string | null;
  visible: number;
  scrollY: number;
}

/** Survives leaving the page, so filters and position come back with the user. */
let savedState: HomeState | null = null;

/** Start the home page fresh with one tag selected (used by tag clicks elsewhere). */
export function openHomeWithTag(tag: string): void {
  savedState = { query: '', activeTag: tag, visible: PAGE_SIZE, scrollY: 0 };
}

export function HomePage({ dataset, images, t, navigate, initialTag }: HomePageProps) {
  const [query, setQuery] = useState(savedState?.query ?? '');
  const [activeTag, setActiveTag] = useState<string | null>(
    savedState ? savedState.activeTag : (initialTag ?? null),
  );
  const [visible, setVisible] = useState(savedState?.visible ?? PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousTag = useRef(initialTag);

  // React only to a tag in the URL that changes while the page is open.
  useEffect(() => {
    if (previousTag.current === initialTag) return;
    previousTag.current = initialTag;
    if (!initialTag) return;
    setActiveTag(initialTag);
    setVisible(PAGE_SIZE);
  }, [initialTag]);

  useEffect(() => {
    savedState = { query, activeTag, visible, scrollY: savedState?.scrollY ?? 0 };
  }, [query, activeTag, visible]);

  // Wait a frame: App scrolls to the top after a route change.
  useLayoutEffect(() => {
    const y = savedState?.scrollY ?? 0;
    const frame = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const popularTags = useMemo(
    () =>
      dataset.tags
        .filter((tag) => tag.relics > 0 && tag.units > 0)
        .sort((a, b) => b.units - a.units || b.relics - a.relics)
        .slice(0, 8),
    [dataset.tags],
  );

  const tagsWithRelics = useMemo(() => dataset.tags.filter((tag) => tag.relics > 0).length, [dataset.tags]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tagKey = activeTag ? normalizeTag(activeTag) : null;
    const list = dataset.units.filter((unit) => {
      if (tagKey && !unit.tags.some((tag) => normalizeTag(tag) === tagKey)) return false;
      if (!q) return true;
      return (
        unit.name.toLowerCase().includes(q) ||
        unit.series.toLowerCase().includes(q) ||
        unit.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
    const sorted = [...list].sort((a, b) => {
      if (q) {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      const ra = rarityRank(a.rarity);
      const rb = rarityRank(b.rarity);
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [dataset.units, query, activeTag]);

  const shown = filtered.slice(0, visible);

  const changeQuery = (value: string) => {
    setQuery(value);
    setVisible(PAGE_SIZE);
  };
  const toggleTag = (tag: string) => {
    setActiveTag((prev) => (prev && normalizeTag(prev) === normalizeTag(tag) ? null : tag));
    setVisible(PAGE_SIZE);
  };
  const clearFilters = () => {
    setQuery('');
    setActiveTag(null);
    setVisible(PAGE_SIZE);
  };

  const openUnit = (unit: Unit) => {
    savedState = { query, activeTag, visible, scrollY: window.scrollY };
    navigate(`#/unit/${encodeURIComponent(unit.name)}`);
  };

  return (
    <div className="page home-page">
      <section className="home-hero">
        <div className="home-hero-main">
          <p className="context-line">{t('app.context')}</p>
          <h1 className="hero-title">{t('home.headline')}</h1>
          <p className="hero-sub">{t('home.sub')}</p>

          <div className="search-field">
            <Search size={18} strokeWidth={1.8} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              placeholder={t('home.search')}
              aria-label={t('home.search')}
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button
                type="button"
                className="search-clear"
                onClick={() => changeQuery('')}
                aria-label={t('home.clear')}
              >
                <X size={15} />
              </button>
            ) : (
              <kbd className="key-hint" title={t('home.searchHint')}>
                /
              </kbd>
            )}
          </div>

          <div className="popular-tags">
            <span className="block-label">{t('home.popularTags')}</span>
            <div className="tag-row">
              {popularTags.map((tag: TagInfo) => {
                const isOn = !!activeTag && normalizeTag(activeTag) === normalizeTag(tag.tag);
                return (
                  <button
                    key={tag.tag}
                    type="button"
                    className={`filter-chip${isOn ? ' is-active' : ''}`}
                    onClick={() => toggleTag(tag.tag)}
                    aria-pressed={isOn}
                  >
                    {tag.tag}
                    <span className="filter-chip-count">{tag.units}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="hero-stats">
            {t('home.stats', {
              units: dataset.units.length,
              relics: dataset.relics.length,
              tags: tagsWithRelics,
            })}
          </p>

          <button type="button" className="relics-callout" onClick={() => navigate('#/relics')}>
            <div className="relics-callout-text">
              <strong>{t('home.allRelicsTitle')}</strong>
              <span>{t('home.allRelicsBody')}</span>
            </div>
            <span className="relics-callout-action">
              {t('home.allRelicsBtn')}
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>

      <section className="home-directory" aria-label={t('home.directory')}>
        <div className="directory-head">
          <h2 className="section-title">{t('home.directory')}</h2>
          <span className="directory-count">
            {t('home.count', { n: filtered.length })}
            {activeTag ? <span className="directory-tag"> · {activeTag}</span> : null}
          </span>
        </div>

        {shown.length === 0 ? (
          <div className="empty-panel">
            <Search size={22} strokeWidth={1.5} aria-hidden="true" />
            <h3>{t('home.nothingTitle')}</h3>
            <p>{t('home.nothingBody')}</p>
            <button type="button" className="btn btn--ghost" onClick={clearFilters}>
              {t('home.clear')}
            </button>
          </div>
        ) : (
          <>
            <div className="unit-grid">
              {shown.map((unit) => (
                <button
                  key={unit.id}
                  type="button"
                  className={`unit-card ${rarityClass(unit.rarity)}`}
                  onClick={() => openUnit(unit)}
                >
                  <span className="unit-card-art">
                    <UnitImage src={unitImage(unit, images)} alt={unit.name} />
                  </span>
                  <span className="unit-card-body">
                    <span className="unit-card-name">{unit.name}</span>
                    <span className="unit-card-meta">
                      <span className="rarity-dot" aria-hidden="true" />
                      {unit.rarity}
                      {unit.subtype ? <span className="meta-sep">·</span> : null}
                      {unit.subtype ? unit.subtype : null}
                    </span>
                    <span className="unit-card-tags">
                      {unit.tags.slice(0, 3).map((tag) => (
                        <TagSeal
                          key={tag}
                          tag={tag}
                          variant={
                            activeTag && normalizeTag(activeTag) === normalizeTag(tag)
                              ? 'matched'
                              : 'muted'
                          }
                        />
                      ))}
                      {unit.tags.length > 3 ? (
                        <span className="tag-more">+{unit.tags.length - 3}</span>
                      ) : null}
                    </span>
                  </span>
                </button>
              ))}
            </div>

            {visible < filtered.length ? (
              <div className="load-more-row">
                <button type="button" className="btn btn--ghost" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                  {t('home.showMore')}
                  <span className="btn-count">
                    {shown.length} / {filtered.length}
                  </span>
                </button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}


