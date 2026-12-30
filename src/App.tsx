import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ExternalLink, RotateCw } from 'lucide-react';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { UnitPage } from './components/UnitPage';
import { CatalogPage } from './components/CatalogPage';
import { useData } from './lib/useData';
import { useHashRoute } from './lib/router';
import { translate } from './lib/i18n';
import type { Lang } from './lib/types';
import { WIKI_ORIGIN } from './lib/api';

const LANG_KEY = 'utdx-relic-finder:lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
  } catch {
    /* ignore */
  }
  return 'ru';
}

export default function App() {
  const data = useData();
  const [route, navigate] = useHashRoute();
  const [lang, setLangState] = useState<Lang>(initialLang);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [route.name, route.unitId]);

  const dataset = data.dataset;
  const unit =
    route.name === 'unit' && dataset
      ? dataset.units.find((u) => u.id === route.unitId || u.name === route.unitId)
      : undefined;

  useEffect(() => {
    if (!dataset) {
      document.title = 'UTDX Relic Finder';
      return;
    }
    if (route.name === 'unit') {
      document.title = `${unit?.name ?? route.unitId ?? ''} — ${t('app.name')}`;
    } else if (route.name === 'relics') {
      document.title = `${t('catalog.title')} — ${t('app.name')}`;
    } else {
      document.title = `${t('app.name')} — ${t('app.context')}`;
    }
  }, [dataset, route.name, route.unitId, unit, t]);

  let content: ReactNode = null;
  if (!dataset) {
    if (data.error && !data.loading) {
      content = (
        <div className="page">
          <div className="empty-panel empty-panel--error">
            <AlertTriangle size={24} strokeWidth={1.5} aria-hidden="true" />
            <h3>{t('common.error')}</h3>
            <p>{data.error}</p>
            <button type="button" className="btn btn--primary" onClick={data.refresh}>
              <RotateCw size={15} strokeWidth={2} aria-hidden="true" />
              {t('common.retry')}
            </button>
          </div>
        </div>
      );
    } else {
      content = (
        <div className="page">
          <div className="loading-panel" role="status" aria-live="polite">
            <span className="loading-mark" aria-hidden="true" />
            <span>{t('common.loading')}</span>
          </div>
        </div>
      );
    }
  } else if (route.name === 'relics') {
    content = <CatalogPage dataset={dataset} images={data.images} lang={lang} t={t} />;
  } else if (route.name === 'unit') {
    if (unit) {
      content = (
        <UnitPage
          key={unit.id}
          unit={unit}
          dataset={dataset}
          images={data.images}
          lang={lang}
          t={t}
          navigate={navigate}
          tab={route.tab ?? 'tags'}
          onSelectTab={(nextTab) =>
            navigate(`#/unit/${encodeURIComponent(unit.id)}${nextTab === 'all' ? '?tab=all' : ''}`, {
              replace: true,
            })
          }
        />
      );
    } else {
      content = (
        <div className="page">
          <div className="empty-panel">
            <h3>{t('unit.notFoundTitle')}</h3>
            <p>{t('unit.notFoundBody')}</p>
            <button type="button" className="btn btn--primary" onClick={() => navigate('#/')}>
              {t('unit.back')}
            </button>
          </div>
        </div>
      );
    }
  } else {
    content = (
      <HomePage
        dataset={dataset}
        images={data.images}
        t={t}
        navigate={navigate}
        initialTag={route.tag}
      />
    );
  }

  return (
    <div className="app">
      <Header
        route={route}
        navigate={navigate}
        lang={lang}
        setLang={setLang}
        t={t}
        data={data}
      />
      {content}
      <footer className="site-footer">
        <div className="site-footer-inner">
          <p>{t('footer.data')}</p>
          <p>{t('footer.fan')}</p>
          <a href={`${WIKI_ORIGIN}/wiki/Universal_Tower_Defense_X_Wiki`} target="_blank" rel="noreferrer noopener">
            {t('footer.wikiLink')}
            <ExternalLink size={12} strokeWidth={1.8} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
