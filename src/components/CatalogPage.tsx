import type { CoreDataset, Lang } from '../lib/types';
import { AllRelicsView } from './AllRelicsView';

interface CatalogPageProps {
  dataset: CoreDataset;
  images: Record<string, string>;
  lang: Lang;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export function CatalogPage({ dataset, images, lang, t }: CatalogPageProps) {
  return (
    <div className="page catalog-page">
      <header className="page-head">
        <p className="context-line">{t('app.context')}</p>
        <h1 className="page-title">{t('catalog.title')}</h1>
        <p className="page-sub">{t('catalog.sub')}</p>
      </header>
      <AllRelicsView units={dataset.units} relics={dataset.relics} tags={dataset.tags} images={images} t={t} lang={lang} />
    </div>
  );
}
