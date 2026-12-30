import { Fragment, useMemo, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, Layers } from 'lucide-react';
import type { CoreDataset, Lang, Slot, TagBonus, Unit } from '../lib/types';
import { normalizeTag } from '../lib/parse';
import { relicImage, unitImage, wikiPageUrl } from '../lib/api';
import { aggregateStats } from '../lib/stats';
import { recommendForUnit, resolveRecommendedRelic, type Candidate } from '../lib/recommend';
import { ownedRelics, useOwned } from '../lib/owned';
import { AllRelicsView } from './AllRelicsView';
import { GradeBadge, RelicImage, StatChips, TagSeal, UnitImage, slotLabel } from './ui';
import { openHomeWithTag, rarityClass } from './HomePage';

interface UnitPageProps {
  unit: Unit;
  dataset: CoreDataset;
  images: Record<string, string>;
  lang: Lang;
  t: (key: string, vars?: Record<string, string | number>) => string;
  navigate: (hash: string) => void;
  tab: 'tags' | 'all';
  onSelectTab: (tab: 'tags' | 'all') => void;
}

/** The toggle stays on while the player moves between units. */
let onlyOwnedMemory = false;
const readOnlyOwned = () => onlyOwnedMemory;
const saveOnlyOwned = (value: boolean) => {
  onlyOwnedMemory = value;
};

const SLOTS: Slot[] = ['Top', 'Bottom', 'Accessory'];

function displayTag(unit: Unit, tag: string): string {
  const key = normalizeTag(tag);
  return unit.tags.find((t) => normalizeTag(t) === key) ?? tag;
}

export function UnitPage({ unit, dataset, images, lang, t, navigate, tab, onSelectTab }: UnitPageProps) {
  const fullRec = useMemo(() => recommendForUnit(unit, dataset.relics), [unit, dataset.relics]);
  const owned = useOwned();
  const [onlyOwned, setOnlyOwned] = useState(readOnlyOwned);
  const rec = useMemo(
    () => (onlyOwned ? recommendForUnit(unit, ownedRelics(dataset.relics, owned)) : fullRec),
    [onlyOwned, unit, dataset.relics, owned, fullRec],
  );
  const build = rec.build;
  const [expandedSlots, setExpandedSlots] = useState<Record<Slot, boolean>>({
    Top: false,
    Bottom: false,
    Accessory: false,
  });
  const toggleSlot = (slot: Slot) => {
    setExpandedSlots((prev) => ({ ...prev, [slot]: !prev[slot] }));
  };
  const buildIds = useMemo(() => {
    const ids = new Set<string>();
    if (build?.top) ids.add(build.top.relic.id.split('|')[0]);
    if (build?.bottom) ids.add(build.bottom.relic.id.split('|')[0]);
    if (build?.accessory) ids.add(build.accessory.relic.id.split('|')[0]);
    return ids;
  }, [build]);

  const coveredKeys = useMemo(() => new Set(rec.coveredTags.map(normalizeTag)), [rec.coveredTags]);
  const wikiRec = unit.recommended;
  const hasWikiRec = !!(wikiRec && (wikiRec.trait || wikiRec.top || wikiRec.bottom || wikiRec.accessory));
  const isPartial = !!build && (!build.top || !build.bottom || !build.accessory);

  return (
    <div className="page unit-page">
      <button type="button" className="back-link" onClick={() => navigate('#/')}>
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        {t('unit.back')}
      </button>

      <div className="unit-layout">
        <aside className="dossier">
          <div className={`dossier-art ${rarityClass(unit.rarity)}`}>
            <UnitImage src={unitImage(unit, images)} alt={unit.name} className="dossier-img" />
          </div>

          <div className="dossier-head">
            <h1 className="dossier-name">{unit.name}</h1>
            <p className="dossier-rarity">
              <span className="rarity-dot" aria-hidden="true" />
              {unit.rarity}
              {unit.series ? <span className="meta-sep">·</span> : null}
              {unit.series ? <span className="dossier-series">{unit.series}</span> : null}
            </p>
          </div>

          <dl className="dossier-meta">
            {unit.subtype || unit.unitType ? (
              <>
                <dt>{t('unit.meta.class')}</dt>
                <dd>
                  {[unit.subtype, unit.unitType].filter(Boolean).join(' · ')}
                </dd>
              </>
            ) : null}
            {unit.element ? (
              <>
                <dt>{t('unit.meta.element')}</dt>
                <dd>{unit.element}</dd>
              </>
            ) : null}
            {unit.placements ? (
              <>
                <dt>{t('unit.meta.placement')}</dt>
                <dd>×{unit.placements}</dd>
              </>
            ) : null}
            {unit.obtainable ? (
              <>
                <dt>{t('unit.meta.source')}</dt>
                <dd>{unit.obtainable}</dd>
              </>
            ) : null}
          </dl>

          <div className="dossier-section dossier-tags">
            <h2 className="block-label">{t('unit.tags')}</h2>
            <div className="tag-row">
              {unit.tags.length ? (
                unit.tags.map((tag) => {
                  const covered = coveredKeys.has(normalizeTag(tag));
                  const active = rec.omni || covered;
                  return (
                    <TagSeal
                      key={tag}
                      tag={tag}
                      variant={active ? 'brass' : 'muted'}
                      title={
                        rec.omni
                          ? t('unit.tagOmni')
                          : t(covered ? 'unit.tagHasRelics' : 'unit.tagNoRelics')
                      }
                      onClick={() => {
                        openHomeWithTag(tag);
                        navigate(`#/?tag=${encodeURIComponent(tag)}`);
                      }}
                    />
                  );
                })
              ) : (
                <span className="muted-small">—</span>
              )}
            </div>
          </div>

          {hasWikiRec && wikiRec ? (
            <div className="dossier-section wiki-build">
              <div className="aside-head">
                <h2 className="block-label">{t('unit.wikiTitle')}</h2>
                <a
                  className="icon-link"
                  href={wikiPageUrl(unit.name)}
                  target="_blank"
                  rel="noreferrer noopener"
                  title={t('relic.openWiki')}
                  aria-label={t('relic.openWiki')}
                >
                  <ExternalLink size={14} strokeWidth={1.8} />
                </a>
              </div>
              <p className="aside-note">{t('unit.wikiNote')}</p>
              <dl className="wiki-list">
                {wikiRec.trait ? (
                  <>
                    <dt>{t('unit.wikiTrait')}</dt>
                    <dd>{wikiRec.trait}</dd>
                  </>
                ) : null}
                {(
                  [
                    ['unit.wikiTop', wikiRec.top],
                    ['unit.wikiBottom', wikiRec.bottom],
                    ['unit.wikiAccessory', wikiRec.accessory],
                  ] as const
                ).map(([label, value]) => {
                  if (!value) return null;
                  const relic = resolveRecommendedRelic(value, dataset.relics);
                  const candidate = relic ? fullRec.candidates.find((c) => c.relic.id === relic.id) : undefined;
                  return (
                    <Fragment key={label}>
                      <dt>{t(label)}</dt>
                      <dd>
                        {relic ? (
                          <a className="wiki-relic" href={wikiPageUrl(relic.name)} target="_blank" rel="noreferrer noopener">
                            <RelicImage src={relicImage(relic, images)} alt="" size="sm" />
                            <span>{value}</span>
                          </a>
                        ) : (
                          value
                        )}
                        {candidate ? (
                          <>
                            <StatChips
                              lang={lang}
                              stats={aggregateStats([candidate.activeStats]).map((a) => ({ ...a, raw: '' }))}
                            />
                            {buildIds.has(candidate.relic.id) ? (
                              <span className="wiki-same">{t('unit.wikiSame')}</span>
                            ) : null}
                          </>
                        ) : relic ? (
                          <span className="muted-small">{t('unit.wikiNoTag')}</span>
                        ) : null}
                      </dd>
                    </Fragment>
                  );
                })}
              </dl>
            </div>
          ) : null}

          {hasWikiRec ? null : (
            <a
              className="aside-wiki-link"
              href={wikiPageUrl(unit.name)}
              target="_blank"
              rel="noreferrer noopener"
            >
              {t('relic.openWiki')}
              <ExternalLink size={13} strokeWidth={1.8} aria-hidden="true" />
            </a>
          )}
        </aside>

        <main className="unit-main">
          <div className="tabs" role="tablist" aria-label={unit.name}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'tags'}
              className={`tab${tab === 'tags' ? ' is-active' : ''}`}
              onClick={() => onSelectTab('tags')}
            >
              {t('unit.tab.tags')}
              <span className="tab-count">{rec.candidates.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={`tab${tab === 'all' ? ' is-active' : ''}`}
              onClick={() => onSelectTab('all')}
            >
              {t('unit.tab.all')}
              <span className="tab-count">{dataset.relics.length}</span>
            </button>
          </div>

          {tab === 'tags' ? (
            <label className="check owned-toggle">
              <input
                type="checkbox"
                checked={onlyOwned}
                onChange={(e) => {
                  setOnlyOwned(e.target.checked);
                  saveOnlyOwned(e.target.checked);
                }}
              />
              <span className="check-box" aria-hidden="true">
                <Check size={12} strokeWidth={2.5} />
              </span>
              {t('owned.only')}
            </label>
          ) : null}

          {tab === 'all' ? (
            <AllRelicsView
              units={dataset.units}
              relics={dataset.relics}
              tags={dataset.tags}
              images={images}
              unit={unit}
              t={t}
              lang={lang}
            />
          ) : rec.candidates.length === 0 ? (
            <div className="empty-panel empty-panel--tags">
              <Layers size={24} strokeWidth={1.5} aria-hidden="true" />
              <h3>{t(onlyOwned ? 'owned.noneTitle' : 'rec.noneTitle')}</h3>
              <p>{t(onlyOwned ? 'owned.noneBody' : 'rec.noneBody')}</p>
              <button type="button" className="btn btn--primary" onClick={() => onSelectTab('all')}>
                {t('rec.noneBtn')}
              </button>
            </div>
          ) : (
            <>
              {rec.omni ? (
                <div className="omni-note" role="note">
                  <span className="omni-icon" aria-hidden="true">
                    <Layers size={17} strokeWidth={1.8} />
                  </span>
                  <div className="omni-text">
                    <strong>{t('omni.title')}</strong>
                    <p>{t('omni.body')}</p>
                    {unit.name === 'Crimson Ghoul (One Eyed Owl)' ? (
                      <p className="omni-sub">{t('omni.owlNote')}</p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {build ? (
                <section className="build-panel" aria-label={t('rec.buildTitle')}>
                  <header className="build-head">
                    <div>
                      <h2 className="build-title">{t('rec.buildTitle')}</h2>
                      <p className="build-sub">{t('rec.buildSub')}</p>
                    </div>
                    <div className="build-score" title={t('rec.score')}>
                      <GradeBadge grade={build.grade} />
                      <div className="build-score-text">
                        <span className="build-score-num">{build.totalScore}</span>
                        <span className="build-score-label">{t(`tier.${build.grade}`)}</span>
                      </div>
                    </div>
                  </header>

                  <div className="build-slots">
                    {SLOTS.map((slot) => {
                      const candidate =
                        slot === 'Top' ? build.top : slot === 'Bottom' ? build.bottom : build.accessory;
                      return (
                        <BuildSlot
                          key={slot}
                          slot={slot}
                          candidate={candidate}
                          unit={unit}
                          images={images}
                          lang={lang}
                          t={t}
                        />
                      );
                    })}
                  </div>

                  {build.sameSetPair && build.setBonusText ? (
                    <div className="build-setbonus">
                      <span className="effect-kind">{t('rec.setBonus')}</span>
                      <span>{build.setBonusText}</span>
                    </div>
                  ) : null}

                  {build.accessory?.relic.effect ? (
                    <div className="build-setbonus">
                      <span className="effect-kind">{t('rec.accEffect')}</span>
                      <span>{build.accessory.relic.effect}</span>
                    </div>
                  ) : null}

                  {build.aggregated.length ? (
                    <div className="build-combined">
                      <span className="block-label">{t('rec.combined')}</span>
                      <StatChips
                        lang={lang}
                        stats={build.aggregated.map((a) => ({ key: a.key, value: a.value, raw: '' }))}
                      />
                    </div>
                  ) : null}

                  {isPartial ? <p className="build-note">{t('rec.partial')}</p> : null}
                </section>
              ) : null}

              {!rec.omni && (rec.coveredTags.length || rec.uncoveredTags.length) ? (
                <div className="tag-summary">
                  {rec.coveredTags.length ? (
                    <div className="tag-summary-group">
                      <span className="block-label">{t('unit.covered')}</span>
                      <div className="tag-row">
                        {rec.coveredTags.map((tag) => (
                          <TagSeal key={tag} tag={tag} variant="matched" />
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {rec.uncoveredTags.length ? (
                    <div className="tag-summary-group">
                      <span className="block-label">{t('unit.uncovered')}</span>
                      <div className="tag-row">
                        {rec.uncoveredTags.map((tag) => (
                          <TagSeal key={tag} tag={tag} variant="muted" />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <section className="alts" aria-label={t('rec.alternatives')}>
                <header className="section-head">
                  <h2 className="section-title">{t('rec.alternatives')}</h2>
                  <p className="section-sub">
                    {rec.omni ? t('rec.alternativesSubOmni') : t('rec.alternativesSub')}
                  </p>
                </header>
                <div className="alts-grid">
                  {SLOTS.map((slot) => {
                    const list = rec.bySlot[slot];
                    const expanded = expandedSlots[slot];
                    const visibleList = expanded ? list : list.slice(0, 4);
                    return (
                      <div className="alt-col" key={slot}>
                        <div className="alt-col-head">
                          <span className="slot-label">{slotLabel(slot, t)}</span>
                          <span className="alt-count">{list.length}</span>
                        </div>
                        {list.length ? (
                          visibleList.map((c) => (
                            <CandidateCard
                              key={c.relic.id}
                              candidate={c}
                              unit={unit}
                              images={images}
                              lang={lang}
                              t={t}
                              inBuild={
                                [build?.top, build?.bottom, build?.accessory].some((b) => b?.relic.id === c.relic.id)
                              }
                            />
                          ))
                        ) : (
                          <p className="alt-empty">{t('rec.slotEmptyBody')}</p>
                        )}
                        {list.length > 4 ? (
                          <button
                            type="button"
                            className="alt-toggle link-btn"
                            onClick={() => toggleSlot(slot)}
                            aria-expanded={expanded}
                          >
                            {expanded ? t('rec.collapse') : t('rec.showAll', { n: list.length })}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <p className="score-note">{t('rec.scoreNote')}</p>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function BuildSlot({
  slot,
  candidate,
  unit,
  images,
  lang,
  t,
}: {
  slot: Slot;
  candidate: Candidate | null;
  unit: Unit;
  images: Record<string, string>;
  lang: Lang;
  t: (key: string) => string;
}) {
  if (!candidate) {
    return (
      <div className="build-slot build-slot--empty">
        <span className="slot-label">{slotLabel(slot, t)}</span>
        <div className="build-empty">
          <strong>{t('rec.slotEmptyTitle')}</strong>
          <span>{t('rec.slotEmptyBody')}</span>
        </div>
      </div>
    );
  }
  const relic = candidate.relic;
  return (
    <div className="build-slot">
      <div className="build-slot-head">
        <span className="slot-label">{slotLabel(slot, t)}</span>
        <GradeBadge grade={candidate.grade} small />
      </div>
      <div className="build-slot-main">
        <RelicImage src={relicImage(relic, images)} alt={relic.name} size="lg" />
      </div>
      <div className="build-slot-name">
        <h3>{relic.name}</h3>
        <p>{relic.set}</p>
      </div>
      <div className="build-slot-tag">
        {candidate.matched.map((bonus) => (
          <TagSeal key={bonus.tag} tag={displayTag(unit, bonus.tag)} variant="matched" />
        ))}
        <span className="build-slot-tag-note">
          {candidate.matched.length > 1 ? t('rec.allActive') : t('rec.bestTag')}
        </span>
      </div>
      <StatChips stats={candidate.activeStats} lang={lang} />
    </div>
  );
}

function CandidateCard({
  candidate,
  unit,
  images,
  lang,
  t,
  inBuild,
}: {
  candidate: Candidate;
  unit: Unit;
  images: Record<string, string>;
  lang: Lang;
  t: (key: string) => string;
  inBuild: boolean;
}) {
  const relic = candidate.relic;
  const matched = candidate.matched;
  return (
    <article className={`candidate${inBuild ? ' is-in-build' : ''}`}>
      <div className="candidate-top">
        <RelicImage src={relicImage(relic, images)} alt={relic.name} size="sm" />
        <div className="candidate-title">
          <h3>{relic.name}</h3>
          <p>{relic.set}</p>
        </div>
        <GradeBadge grade={candidate.grade} small />
      </div>
      <div className="candidate-tags">
        {matched.map((bonus: TagBonus) => (
          <div key={bonus.tag} className="candidate-tag-row">
            <TagSeal tag={displayTag(unit, bonus.tag)} variant="matched" />
            <StatChips stats={bonus.stats} lang={lang} />
          </div>
        ))}
      </div>
      {inBuild ? <span className="in-build-flag">{t('rec.inBuild')}</span> : null}
    </article>
  );
}
