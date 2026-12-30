import { useState } from 'react';
import { X } from 'lucide-react';
import { addCopy, removeCopy, useOwned } from '../lib/owned';
import type { Relic } from '../lib/types';

export function OwnedControls({ relic, t }: { relic: Relic; t: (key: string) => string }) {
  const mine = useOwned().filter((c) => c.relicId === relic.id);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (tag: string) =>
    setPicked((prev) => (prev.includes(tag) ? prev.filter((p) => p !== tag) : [...prev, tag]));

  return (
    <div className="owned">
      {mine.map((copy) => (
        <span className="owned-copy" key={copy.key}>
          {t('owned.have')}: {copy.tags.join(', ')}
          <button type="button" onClick={() => removeCopy(copy.key)} aria-label={t('owned.remove')}>
            <X size={14} />
          </button>
        </span>
      ))}
      <button type="button" className="link-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {t('owned.add')}
      </button>
      {open ? (
        <div className="owned-form">
          <span className="muted-small">{t('owned.pick')}</span>
          {relic.tagBonuses.map((b) => (
            <label key={b.tag}>
              <input type="checkbox" checked={picked.includes(b.tag)} onChange={() => toggle(b.tag)} />
              {b.tag}
            </label>
          ))}
          <button
            type="button"
            className="btn btn--primary"
            disabled={!picked.length}
            onClick={() => {
              addCopy(relic.id, picked);
              setPicked([]);
              setOpen(false);
            }}
          >
            {t('owned.save')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
