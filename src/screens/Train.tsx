import { useStore } from '../lib/store';
import { CONDITIONING } from '../data/conditioning';
import { STRENGTH_CATEGORIES } from '../data/strength';
import { launch } from '../lib/start';
import { makeRecoveryPlan } from '../lib/build';
import { PageHead, SectionHead } from '../components/ui';
import {
  IconArrowRight,
  IconBag,
  IconBolt,
  IconBook,
  IconCalendar,
  IconCamera,
  IconDumbbell,
  IconGlove,
  IconMobility,
  IconTarget,
  IconTimer,
  IconUsers,
} from '../components/Icons';

const CATEGORY_SLUG: Record<string, string> = {
  'Upper body': 'upper',
  'Lower body': 'lower',
  Core: 'core',
  Explosive: 'explosive',
};

export default function Train({ navigate }: { navigate: (path: string) => void }) {
  const { state } = useStore();
  const bagNote = state.profile.hasBag ? 'Bag rounds, timed.' : 'Timed rounds — shadow or bag.';

  return (
    <div className="screen">
      <PageHead
        eyebrow="Train"
        title="Pick your work."
        sub="Every session starts in one tap and runs on its own clock."
      />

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
        <button type="button" className="train-card" onClick={() => navigate('footwork')}>
          <span className="train-icon">
            <IconMobility size={24} />
          </span>
          <span className="eyebrow">Footwork</span>
          <h3 className="display">Build the base</h3>
          <p className="small muted">Step, shuffle, pivot and angle out — animated from above, then timed.</p>
          <span className="train-cta">
            Learn the steps <IconArrowRight size={16} />
          </span>
        </button>
      </div>

      <section>
        <SectionHead title="Strength" action="Build a session" onAction={() => navigate('strength')} />
        <div className="mini-grid">
          {STRENGTH_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className="mini-card"
              onClick={() => navigate(`strength/${CATEGORY_SLUG[cat]}`)}
            >
              <IconDumbbell size={18} />
              <span>
                <span className="mini-title">{cat}</span>
                <span className="tiny muted block">Sets, reps, rest</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <SectionHead title="Conditioning" action="All workouts" onAction={() => navigate('conditioning')} />
        <div className="stack">
          {CONDITIONING.slice(1, 4).map((w) => (
            <button key={w.id} type="button" className="list-card" onClick={() => navigate('conditioning')}>
              <span className="train-icon sm">
                <IconBolt size={18} />
              </span>
              <span className="list-main">
                <span className="mini-title">{w.name}</span>
                <span className="tiny muted block">
                  {w.workSec}s / {w.restSec}s · {w.type} · {w.level}
                </span>
              </span>
              <IconArrowRight size={16} />
            </button>
          ))}
        </div>
      </section>

      <section>
        <SectionHead title="Made for you" />
        <div className="stack">
          <button type="button" className="list-card camera-entry" onClick={() => navigate('camera')}>
            <span className="train-icon sm">
              <IconCamera size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Camera coach</span>
              <span className="tiny muted block">Counts push-ups, squats and punches on-device — new</span>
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
          <button type="button" className="list-card" onClick={() => navigate('circle')}>
            <span className="train-icon sm">
              <IconUsers size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Your circle</span>
              <span className="tiny muted block">Add a friend by code and see each other&apos;s progress</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </div>
      </section>

      <section>
        <SectionHead title="Learn & recover" />
        <div className="stack">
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
          <button type="button" className="list-card" onClick={() => navigate('programs')}>
            <span className="train-icon sm">
              <IconBag size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Training programs</span>
              <span className="tiny muted block">Four weeks, structured, progressive</span>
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
