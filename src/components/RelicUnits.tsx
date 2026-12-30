import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Relic, Unit } from '../lib/types';
import { normalizeTag } from '../lib/parse';
import { unitImage } from '../lib/api';
import { buildCandidate, isOmniTagUnit, unitSynergy } from '../lib/recommend';
import { TagSeal, UnitImage } from './ui';

interface RelicUnitsProps {
  relic: Relic;
  units: Unit[];
  images: Record<string, string>;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onClose: () => void;
}

/** Reverse lookup: every unit that activates a tag bonus of this relic, best first. */
export function RelicUnits({ relic, units, images, t, onClose }: RelicUnitsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const matches = useMemo(
    () =>
      units
        .flatMap((unit) => {
          const candidate = buildCandidate(relic, unit, unitSynergy(unit), isOmniTagUnit(unit));
          return candidate ? [{ unit, candidate }] : [];
        })
        .sort((a, b) => b.candidate.score - a.candidate.score || a.unit.name.localeCompare(b.unit.name)),
    [relic, units],
  );

  const q = query.trim().toLowerCase();
  const shown = q ? matches.filter(({ unit }) => unit.name.toLowerCase().includes(q)) : matches;

  return (
    <dialog
      ref={ref}
      className="relic-units"
      aria-label={relic.name}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className="relic-units-body">
        <header className="relic-units-head">
          <div>
            <h2>{relic.name}</h2>
            <p>{t('relic.unitsCount', { n: matches.length })}</p>
          </div>
          <button type="button" className="relic-units-close" onClick={() => ref.current?.close()} aria-label={t('relic.close')}>
            <X size={18} />
          </button>
        </header>
        <div className="search-field search-field--compact">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('home.search')}
            aria-label={t('home.search')}
          />
        </div>
        <ul className="relic-units-list">
          {shown.map(({ unit, candidate }) => (
            <li key={unit.id}>
              <a href={`#/unit/${encodeURIComponent(unit.name)}`}>
                <span className="relic-units-art">
                  <UnitImage src={unitImage(unit, images)} alt={unit.name} />
                </span>
                <span className="relic-units-info">
                  <strong>{unit.name}</strong>
                  <span className="tag-row">
                    {candidate.matched.map((bonus) => (
                      <TagSeal
                        key={bonus.tag}
                        tag={unit.tags.find((u) => normalizeTag(u) === normalizeTag(bonus.tag)) ?? bonus.tag}
                        variant="matched"
                      />
                    ))}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        {shown.length === 0 ? <p className="muted-small">{t('relic.unitsNone')}</p> : null}
      </div>
    </dialog>
  );
}
