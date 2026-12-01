import { useMemo, useState } from 'react';
import { TECHNIQUES, TECHNIQUE_CATEGORIES, type TechniqueCategory } from '../data/techniques.ts';
import { Chip, PageHead } from '../components/ui.tsx';
import { IconArrowRight, IconSearch } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';

export default function Techniques({ navigate, back }: { navigate: (path: string) => void; back: () => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<TechniqueCategory | 'All'>('All');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TECHNIQUES.filter((t) => {
      const catOk = category === 'All' || t.category === category;
      const queryOk =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.steps.join(' ').toLowerCase().includes(q) ||
        (t.number ? String(t.number) === q : false);
      return catOk && queryOk;
    });
  }, [query, category]);

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Technique library')}
        title={t('Learn the craft.')}
        sub={t('Every punch, every defensive move, every step — with the mistakes that actually matter.')}
        onBack={back}
      />

      <div className="search">
        <IconSearch size={18} />
        <input
          className="search-input"
          placeholder={t('Search techniques, e.g. jab, slip, pivot')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t('Search techniques')}
        />
        {query && (
          <button type="button" className="text-link" onClick={() => setQuery('')}>
            Clear
          </button>
        )}
      </div>

      <div className="chip-wrap">
        <Chip active={category === 'All'} onClick={() => setCategory('All')}>
          {t('All')}
        </Chip>
        {TECHNIQUE_CATEGORIES.map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
            {tr(c)}
          </Chip>
        ))}
      </div>

      <div className="stack">
        {results.map((t) => (
          <button key={t.id} type="button" className="tech-card" onClick={() => navigate(`technique/${t.id}`)}>
            <span className={`tech-badge${t.number ? ' is-number' : ''}`}>
              {t.number ?? t.name.charAt(0)}
            </span>
            <span className="tech-main">
              <span className="tech-top">
                <span className="mini-title">{t.name}</span>
                <span className="chip chip-static">{tr(t.level)}</span>
              </span>
              <span className="tech-summary">{t.summary}</span>
              <span className="tiny muted">
                {tr(t.category)} · {t.steps.length} {tr('key points')}
              </span>
            </span>
            <IconArrowRight size={16} />
          </button>
        ))}
      </div>

      {!results.length && (
        <div className="empty">
          <p className="display">{t('Nothing by that name.')}</p>
          <p className="small muted">{t('Try “jab”, “slip”, “footwork” or clear the filter.')}</p>
        </div>
      )}

      <p className="tiny muted center mt-24">{t("Written guidance is not a substitute for a coach who can see you. Ask a qualified coach to check your form in person.")}</p>
    </div>
  );
}
