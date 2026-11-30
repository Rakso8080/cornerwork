import { useStore } from '../lib/store';
import { launch } from '../lib/start';
import { makeRecoveryPlan } from '../lib/build';
import { PageHead, SectionHead } from '../components/ui';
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
} from '../components/Icons';

export default function Train({ navigate }: { navigate: (path: string) => void }) {
  const { state } = useStore();
  const bagNote = state.profile.hasBag ? 'Bag rounds, timed.' : 'Timed rounds — shadow or bag.';

  return (
    <div className="screen">
      <PageHead
        eyebrow="Train"
        title="Pick your work."
        sub="Start something now, or build and learn underneath."
      />

      <section>
        <SectionHead title="Train now" />
        <div className="train-grid">
          <button type="button" className="train-card train-card-lg" onClick={() => navigate('boxing/boxing')}>
            <span className="train-icon">
              <IconGlove size={26} />
            </span>
            <span className="eyebrow accent-text">Boxing timer</span>
            <h3 className="display">Rounds on the clock</h3>
            <p className="small muted">Set the rounds, the work and the rest. The corner calls the combinations.</p>
            <span className="train-cta">
              Open timer <IconArrowRight size={16} />
            </span>
          </button>
          <button type="button" className="train-card" onClick={() => navigate('boxing/shadow')}>
            <span className="train-icon">
              <IconMobility size={24} />
            </span>
            <span className="eyebrow">Shadowboxing</span>
            <h3 className="display">5 to 30 minutes</h3>
            <p className="small muted">Guided rounds: warm-up, technique, defence, speed, finisher.</p>
            <span className="train-cta">
              Start <IconArrowRight size={16} />
            </span>
          </button>
          <button type="button" className="train-card" onClick={() => navigate('combos')}>
            <span className="train-icon">
              <IconTarget size={24} />
            </span>
            <span className="eyebrow">Combinations</span>
            <h3 className="display">Learn the numbers</h3>
            <p className="small muted">Curated combinations, generated drills, defence built in.</p>
            <span className="train-cta">
              Open <IconArrowRight size={16} />
            </span>
          </button>
          <button type="button" className="train-card" onClick={() => navigate('conditioning')}>
            <span className="train-icon">
              <IconBolt size={24} />
            </span>
            <span className="eyebrow">Conditioning</span>
            <h3 className="display">Intervals & circuits</h3>
            <p className="small muted">Timed work that builds the engine behind the boxing.</p>
            <span className="train-cta">
              Open <IconArrowRight size={16} />
            </span>
          </button>
        </div>
      </section>

      <section>
        <SectionHead title="Build" />
        <div className="stack">
          <button type="button" className="list-card" onClick={() => navigate('strength')}>
            <span className="train-icon sm">
              <IconDumbbell size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Strength session</span>
              <span className="tiny muted block">Pick a category and equipment, then log every set</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('programs')}>
            <span className="train-icon sm">
              <IconCalendar size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Training programs</span>
              <span className="tiny muted block">Four weeks, structured, progressive</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('week')}>
            <span className="train-icon sm">
              <IconCalendar size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Week plan &amp; calendar</span>
              <span className="tiny muted block">Pick your days, generate the work, add classes and gym days</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('custom')}>
            <span className="train-icon sm">
              <IconTimer size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">My workouts</span>
              <span className="tiny muted block">Build your own blocks and save them</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('import')}>
            <span className="train-icon sm">
              <IconSparkle size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Paste a workout</span>
              <span className="tiny muted block">A plan or finished workout from Notes — sets and reps become a session</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </div>
      </section>

      <section>
        <SectionHead title="Learn & recover" />
        <div className="stack">
          <button type="button" className="list-card" onClick={() => navigate('footwork')}>
            <span className="train-icon sm">
              <IconMobility size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Footwork</span>
              <span className="tiny muted block">Six drills, animated from above, then timed</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('basics')}>
            <span className="train-icon sm">
              <IconBook size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">The numbers</span>
              <span className="tiny muted block">1–6 explained in two minutes, then the combos worth knowing</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => navigate('techniques')}>
            <span className="train-icon sm">
              <IconBook size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Technique library</span>
              <span className="tiny muted block">Punches, defence, footwork — with the detail that matters</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card camera-entry" onClick={() => navigate('camera')}>
            <span className="train-icon sm">
              <IconCamera size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Camera coach</span>
              <span className="tiny muted block">Counts push-ups, squats and punches on-device</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          <button type="button" className="list-card" onClick={() => launch(makeRecoveryPlan(), navigate)}>
            <span className="train-icon sm">
              <IconMobility size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Recovery flow</span>
              <span className="tiny muted block">Seven minutes of mobility · {bagNote}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}
