import { useState } from 'react';
import { FOOTWORK_DRILLS, type FootworkDrill } from '../data/footwork.ts';
import { useStore } from '../lib/store.tsx';
import { makeFootworkPlan } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import FootworkFigure from '../components/FootworkFigure.tsx';
import { Modal, PageHead, SectionHead } from '../components/ui.tsx';
import { IconArrowRight, IconMobility, IconPlay } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';

export default function Footwork({
  navigate,
  back,
}: {
  navigate: (path: string) => void;
  back: () => void;
}) {
  const { state } = useStore();
  const stance = state.athlete?.stance ?? 'Orthodox';
  const [open, setOpen] = useState<FootworkDrill | null>(null);

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Footwork')}
        title={t('Feet first.')}
        sub={t('Your hands cannot fix a bad base. These are the six shapes every boxer uses — watch the feet from above, then drill them on the clock.')}
        onBack={back}
      />

      <section className="card footwork-hero">
        <div className="footwork-hero-icon">
          <IconMobility size={24} />
        </div>
        <span className="eyebrow accent-text">{t('The base')}</span>
        <p className="display footwork-hero-title">{t('Move first. Punch second.')}</p>
        <p className="small muted">{t("A punch starts in the floor. If your feet are square, crossed or too narrow, you lose power before your hand moves. The lead foot asks the question; the rear foot supplies the answer.")}</p>
        <div className="footwork-hero-points">
          <span>{t('Lead foot forward, rear heel light')}</span>
          <span>{t('Never cross your feet')}</span>
          <span>{t('Step, then reset to stance')}</span>
        </div>
      </section>

      <section>
        <SectionHead title={t('Six drills')} />
        <p className="small muted footwork-intro">
          {t('Each card shows the movement from above. The solid foot is your lead; the dashed outline is where it started.')}{' '}
          {t('Tap one to see the exact steps and start a timed block.')}
        </p>
        <div className="footwork-list">
          {FOOTWORK_DRILLS.map((drill) => (
            <button
              key={drill.id}
              type="button"
              className="footwork-card"
              onClick={() => setOpen(drill)}
              aria-label={`${drill.name}: ${drill.cue}`}
            >
              <FootworkFigure pattern={drill.pattern} stance={stance} active={!open} />
              <span className="footwork-card-body">
                <span className="row-between">
                  <span className="mini-title">{drill.name}</span>
                  <span className="chip chip-static">{drill.tag}</span>
                </span>
                <span className="tiny muted block">{drill.cue}</span>
                <span className="footwork-card-meta">
                  {tr(drill.level)} · {drill.seconds}s
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="card footwork-note">
        <span className="eyebrow">{t('How to learn it')}</span>
        <p className="small muted">{t("Do the shape slowly for ten reps before you add speed. If your feet click together or your head leans outside your base, the step is too big. Small, balanced steps are faster than big, off-balance ones.")}</p>
        <button type="button" className="text-link" onClick={() => navigate('basics')}>
          {t('Learn the punch numbers')} <IconArrowRight size={14} />
        </button>
      </section>

      <Modal
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        title={open?.name ?? 'Footwork'}
        footer={
          open ? (
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                launch(makeFootworkPlan(open, 3), navigate);
                setOpen(null);
              }}
            >
              <IconPlay size={14} /> Drill 3 rounds · cadence called
            </button>
          ) : null
        }
      >
        {open && (
          <>
            <FootworkFigure pattern={open.pattern} stance={stance} className="footwork-figure-lg" />
            <p className="small">{open.why}</p>
            <p className="footwork-cue">
              <strong>{t("Think:")}</strong> {open.cue}
            </p>
            <span className="eyebrow">{t('Cadence')}</span>
            <div className="footwork-cadence" aria-label={t('Cadence words called during the drill')}>
              {open.cadence.map((beat, index) => (
                <span key={`${beat}-${index}`} className="footwork-beat">
                  {beat}
                </span>
              ))}
            </div>
            <p className="tiny muted">{t("The timer calls one word every 2.5 seconds. Follow the feet, not the clock — the next beat is the next move.")}</p>
            <span className="eyebrow">{t('What to do')}</span>
            <ol className="footwork-steps">
              {open.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="notice">
              <strong>{t('Watch the lead foot.')}</strong> It moves first in almost every drill. The rear foot follows, never
              crosses, and always finishes in a stance.
            </p>
            <p className="tiny muted">{open.cameraLine}</p>
          </>
        )}
      </Modal>
    </div>
  );
}
