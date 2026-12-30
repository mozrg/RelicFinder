import { useState } from 'react';
import { Gem } from 'lucide-react';
import type { Lang, Slot, StatPart } from '../lib/types';
import { statLabel, statDef } from '../lib/stats';
import { normalizeTag } from '../lib/parse';

export function RelicMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      className="relic-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path d="M16 2.5 29.5 16 16 29.5 2.5 16 16 2.5Z" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16 8.5 23.5 16 16 23.5 8.5 16 16 8.5Z" fill="currentColor" />
      <path d="M16 13.2 18.8 16 16 18.8 13.2 16 16 13.2Z" fill="var(--bg)" />
    </svg>
  );
}

export function RelicImage({
  src,
  alt,
  size = 'md',
}: {
  src: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={`relic-img relic-img--${size} relic-img--empty`} aria-hidden="true">
        <Gem size={size === 'lg' ? 32 : size === 'md' ? 22 : 16} strokeWidth={1.5} />
      </span>
    );
  }
  return (
    <span className={`relic-img relic-img--${size}`}>
      <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />
    </span>
  );
}

export function UnitImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={`unit-img-fallback ${className ?? ''}`} aria-hidden="true">
        {alt.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export function TagSeal({
  tag,
  variant = 'neutral',
  onClick,
  title,
}: {
  tag: string;
  variant?: 'neutral' | 'matched' | 'muted' | 'brass';
  onClick?: () => void;
  title?: string;
}) {
  const cls = `tag-seal tag-seal--${variant}${onClick ? ' tag-seal--button' : ''}`;
  const content = (
    <>
      <span className="tag-seal-mark" aria-hidden="true" />
      <span>{tag}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} title={title}>
        {content}
      </button>
    );
  }
  return (
    <span className={cls} title={title}>
      {content}
    </span>
  );
}

function isGoodStat(key: StatPart['key'], value: number): boolean {
  const def = statDef(key);
  if (def?.negativeIsGood) return value < 0;
  return value > 0;
}

export function StatChips({
  stats,
  lang,
  emptyLabel,
}: {
  stats: StatPart[];
  lang: Lang;
  emptyLabel?: string;
}) {
  if (!stats.length) return emptyLabel ? <span className="muted-small">{emptyLabel}</span> : null;
  return (
    <span className="stat-chips">
      {stats.map((s, i) => {
        const good = isGoodStat(s.key, s.value);
        const value = `${s.value > 0 ? '+' : '−'}${Math.abs(s.value)}%`;
        return (
          <span key={`${s.key}-${i}`} className={`stat ${good ? 'stat--good' : 'stat--bad'}`}>
            <b>{value}</b> {statLabel(s.key, lang)}
          </span>
        );
      })}
    </span>
  );
}

export function GradeBadge({ grade, small }: { grade: 'S' | 'A' | 'B' | 'C'; small?: boolean }) {
  return (
    <span className={`grade grade--${grade}${small ? ' grade--small' : ''}`} aria-label={`${grade}`}>
      {grade}
    </span>
  );
}

export function slotLabel(slot: Slot, t: (key: string) => string): string {
  return t(`rec.slot.${slot}`);
}

export function tagMatches(unitTags: string[], tag: string): boolean {
  const key = normalizeTag(tag);
  return unitTags.some((ut) => normalizeTag(ut) === key);
}
