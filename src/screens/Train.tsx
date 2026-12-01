import { useStore } from '../lib/store.tsx';
import { launch } from '../lib/start.ts';
import { makeRecoveryPlan } from '../lib/build.ts';
import { t, useT } from '../lib/i18n.ts';
import { PageHead, SectionHead } from '../components/ui.tsx';
import {
  IconArrowRight,
  IconBolt,
  IconBook,
  IconCalendar,
  IconCamera,
  IconDumbbell,
  IconGlove,
  IconMobility,
  IconSparkle,
  IconTarget,
  IconTimer,
} from '../components/Icons.tsx';

export default function Train({ navigate }: { navigate: (path: string) => void }) {
  const { state } = useStore();
  useT();
  const bagNote = state.profile.hasBag ? t('Bag rounds, timed.') : t('Timed rounds — shadow or bag.');

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Train')}
        title={t('Pick your work.')}
        sub={t('Start something now, or build and learn underneath.')}
      />

      <section>
        <SectionHead title={t('Train now')} />
        <div className="train-grid">
          <button type="button" className="train-card train-card-lg" onClick={() => navigate('boxing/boxing')}>
            <span className="train-icon">
              <IconGlove size={26} />
            </span>
            <span className="eyebrow accent-text">{t('Boxing timer')}</span>
            <h3 className="display">{t('Rounds on the clock')}</h3>
            <p className="small muted">{t('Set the rounds, the work and the rest. The corner calls the combinations.')}</p>
            <span className="train-cta">
              {t('Open timer')} <IconArrowRight size={16} />
            </span>
          </button>
          <button type="button" className="train-card" onClick={() => navigate('boxing/shadow')}>
            <span className="train-icon">
              <IconMobility size={24} />
            </span>
            <span className="eyebrow">{t('Shadowboxing')}</span>
            <h3 className="display">{t('5 to 30 minutes')}</h3>
            <p className="small muted">{t('Guided rounds: warm-up, technique, defence, speed, finisher.')}</p>
            <span className="train-cta">
              {t('Start')} <IconArrowRight size={16} />
            </span>
          </button>
          <button type="button" className="train-card" onClick={() => navigate('combos')}>
            <span className="train-icon">
              <IconTarget size={24} />
            </span>
            <span className="eyebrow">{t('Combinations')}</span>
            <h3 className="display">{t('Learn the numbers')}</h3>
            <p className="small muted">{t('Curated combinations, generated drills, defence built in.')}</p>
            <span className="train-cta">
              {t('Open')} <IconArrowRight size={16} />
            </span>
          </button>
          <button type="button" className="train-card" onClick={() => navigate('conditioning')}>
            <span className="train-icon">
              <IconBolt size={24} />
            </span>
            <span className="eyebrow">{t('Conditioning')}</span>
            <h3 className="display">{t('Intervals & circuits')}</h3>
            <p className="small muted">{t('Intervals and circuits that build the engine behind the boxing.')}</p>
            <span className="train-cta">
              {t('Open')} <IconArrowRight size={16} />
            </span>
          </button>
        </div>
      </section>

      <section>
        <SectionHead title={t('Build')} />
        <div className="stack">
          <button type="button" className="list-card" onClick={() => navigate('strength')}>
            <span className="train-icon sm">
              <IconDumbbell size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Strength session')}</span>
              <span className="tiny muted block">{t('Pick a category and equipment, then log every set')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('programs')}>
            <span className="train-icon sm">
              <IconCalendar size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Training programs')}</span>
              <span className="tiny muted block">{t('Four weeks, structured, progressive')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('week')}>
            <span className="train-icon sm">
              <IconCalendar size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Week plan & calendar')}</span>
              <span className="tiny muted block">{t('Pick your days, generate the work, add classes and gym days')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('custom')}>
            <span className="train-icon sm">
              <IconTimer size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('My workouts')}</span>
              <span className="tiny muted block">{t('Build your own blocks and save them')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('import')}>
            <span className="train-icon sm">
              <IconSparkle size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Paste a workout')}</span>
              <span className="tiny muted block">{t('A plan or finished workout from Notes — sets and reps become a session')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </div>
      </section>

      <section>
        <SectionHead title={t('Learn & recover')} />
        <div className="stack">
          <button type="button" className="list-card" onClick={() => navigate('footwork')}>
            <span className="train-icon sm">
              <IconMobility size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Footwork')}</span>
              <span className="tiny muted block">{t('Six drills, animated from above, then timed')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('basics')}>
            <span className="train-icon sm">
              <IconBook size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('The numbers')}</span>
              <span className="tiny muted block">{t('1–6 explained in two minutes, then the combos worth knowing')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('techniques')}>
            <span className="train-icon sm">
              <IconBook size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Technique library')}</span>
              <span className="tiny muted block">{t('Punches, defence, footwork — with the detail that matters')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card camera-entry" onClick={() => navigate('camera')}>
            <span className="train-icon sm">
              <IconCamera size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Camera coach')}</span>
              <span className="tiny muted block">{t('Counts push-ups, squats and punches on-device')}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => launch(makeRecoveryPlan(), navigate)}>
            <span className="train-icon sm">
              <IconMobility size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">{t('Recovery flow')}</span>
              <span className="tiny muted block">{t('Seven minutes of mobility · {note}', { note: bagNote })}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}
