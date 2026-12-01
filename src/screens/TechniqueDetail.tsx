import { COMBINATIONS, PUNCHES, describeNotation } from '../data/combinations.ts';
import { TECHNIQUES } from '../data/techniques.ts';
import { useStore } from '../lib/store.tsx';
import { makeComboPlan, makeShadowboxPlan } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import TechniqueFigure from '../components/TechniqueFigure.tsx';
import { PageHead } from '../components/ui.tsx';
import { IconArrowRight, IconPlay } from '../components/Icons.tsx';
import { t } from '../lib/i18n.ts';

export default function TechniqueDetail({
  id,
  navigate,
  back,
}: {
  id: string;
  navigate: (path: string) => void;
  back: () => void;
}) {
  const { state } = useStore();
  const technique = TECHNIQUES.find((t) => t.id === id);
  if (!technique) {
    return (
      <div className="screen">
        <PageHead title={t('Not found')} sub={t('That technique is not in the library.')} onBack={back} />
      </div>
    );
  }

  const related = technique.number
    ? COMBINATIONS.filter((c) => c.notation.split('-').includes(String(technique.number))).slice(0, 3)
    : [];

  return (
    <div className="screen">
      <PageHead
        eyebrow={`${technique.category}${technique.number ? ` · Number ${technique.number}` : ''}`}
        title={technique.name}
        sub={technique.summary}
        onBack={back}
      />

      <TechniqueFigure demo={technique.demo} level={technique.level} />

      <div className="chip-wrap">
        <span className="chip chip-static">{technique.level}</span>
        <span className="chip chip-static">{technique.category}</span>
        {technique.number && (
          <span className="chip chip-static">
            {PUNCHES[String(technique.number)]?.hand} hand
          </span>
        )}
      </div>

      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => launch(makeShadowboxPlan(10, state.profile.experience), navigate)}
      >
        <IconPlay size={15} /> Practise in a 10-minute shadowbox
      </button>

      <section className="card">
        <span className="eyebrow">{t('How to throw it')}</span>
        <ol className="step-list">
          {technique.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>

      <div className="two-col">
        <section className="card">
          <span className="eyebrow">{t('Common mistakes')}</span>
          <ul className="bullet-list is-warn">
            {technique.mistakes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </section>
        <section className="card">
          <span className="eyebrow">{t("Coach's tips")}</span>
          <ul className="bullet-list is-good">
            {technique.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card cue-card">
        <span className="eyebrow">{t('Say it in the round')}</span>
        <p className="display cue-text">“{technique.cue}”</p>
      </section>

      {related.length > 0 && (
        <section>
          <span className="eyebrow">{t('Combinations that use it')}</span>
          <div className="stack mt-12">
            {related.map((c) => (
              <button
                key={c.id}
                type="button"
                className="list-card"
                onClick={() => launch(makeComboPlan(c, state.profile.experience, 3), navigate)}
              >
                <span className="combo-mini display">{c.notation.replace(/-/g, '–')}</span>
                <span className="list-main">
                  <span className="tiny muted block">{describeNotation(c.notation)}</span>
                  <span className="tiny muted block">{c.level}</span>
                </span>
                <IconArrowRight size={16} />
              </button>
            ))}
          </div>
        </section>
      )}

      <p className="disclaimer">{t("If a movement causes sharp pain, stop. Technique descriptions are general guidance, not individual medical or coaching advice.")}</p>
    </div>
  );
}
