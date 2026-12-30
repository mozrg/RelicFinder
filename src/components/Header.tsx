import { RefreshCw } from 'lucide-react';
import type { Lang } from '../lib/types';
import type { Route } from '../lib/router';
import type { DataState } from '../lib/useData';
import { RelicMark } from './ui';

interface HeaderProps {
  route: Route;
  navigate: (hash: string) => void;
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  data: DataState;
}

function formatTime(iso: string | null, lang: Lang): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const isToday = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', {
    ...(isToday ? {} : { day: 'numeric', month: 'short', year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function Header({ route, navigate, lang, setLang, t, data }: HeaderProps) {
  const { source, refreshing, error, fetchedAt, refresh, dataset } = data;

  let statusKey = 'status.live';
  let hintKey = 'status.hint.live';
  let tone: 'live' | 'busy' | 'warn' | 'error' = 'live';

  if (refreshing) {
    statusKey = 'status.refreshing';
    hintKey = 'status.hint.refreshing';
    tone = 'busy';
  } else if (source === 'live' && error) {
    statusKey = 'status.error';
    hintKey = 'status.hint.error';
    tone = 'warn';
  } else if (source === 'live') {
    statusKey = 'status.live';
    hintKey = 'status.hint.live';
    tone = 'live';
  } else if (source === 'fallback') {
    statusKey = 'status.fallback';
    hintKey = error ? 'status.hint.fallback' : 'status.hint.live';
    tone = 'warn';
  }

  const time = formatTime(fetchedAt, lang);
  const statusText = `${t(statusKey)}${time && !refreshing ? ` · ${time}` : ''}`;

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button type="button" className="brand" onClick={() => navigate('#/')} aria-label={t('nav.units')}>
          <RelicMark size={26} />
          <span className="brand-name">{t('app.name')}</span>
          <span className="brand-tag">UTDX</span>
        </button>

        <nav className="topnav" aria-label="Main">
          <button
            type="button"
            className={`nav-link${route.name !== 'relics' ? ' is-active' : ''}`}
            onClick={() => navigate('#/')}
          >
            {t('nav.units')}
            {dataset ? <span className="nav-count">{dataset.units.length}</span> : null}
          </button>
          <button
            type="button"
            className={`nav-link${route.name === 'relics' ? ' is-active' : ''}`}
            onClick={() => navigate('#/relics')}
          >
            {t('nav.relics')}
            {dataset ? <span className="nav-count">{dataset.relics.length}</span> : null}
          </button>
        </nav>

        <div className="topbar-tools">
          <button
            type="button"
            className={`status-chip status-chip--${tone}`}
            onClick={refresh}
            title={`${t(hintKey)}. ${t('status.refresh')}`}
            aria-label={t('status.refresh')}
          >
            <span className="status-dot" aria-hidden="true" />
            <span className="status-label">{statusText}</span>
            <RefreshCw size={13} strokeWidth={2} className={refreshing ? 'spin' : undefined} aria-hidden="true" />
          </button>

          <div className="lang-switch" role="group" aria-label={t('lang.switch')}>
            <button
              type="button"
              className={lang === 'ru' ? 'is-on' : undefined}
              onClick={() => setLang('ru')}
              aria-pressed={lang === 'ru'}
            >
              RU
            </button>
            <button
              type="button"
              className={lang === 'en' ? 'is-on' : undefined}
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
            >
              EN
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
