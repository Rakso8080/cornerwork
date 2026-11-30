import { useState } from 'react';
import { Wordmark } from '../components/Layout';
import type { Equipment, Level, Profile } from '../types';
import { DEFAULT_PROFILE, useStore } from '../lib/store';

const GOALS = [
  'Get fit through boxing',
  'Lose fat',
  'Build muscle',
  'Improve boxing technique',
  'Improve conditioning',
  'General fitness',
];

const LEVELS: { value: Level; hint: string }[] = [
  { value: 'Beginner', hint: 'New, or back after a long break' },
  { value: 'Intermediate', hint: 'Training consistently for a while' },
  { value: 'Advanced', hint: 'Experienced, competing or close to it' },
];

const EQUIPMENT: { value: Equipment; label: string }[] = [
  { value: 'none', label: 'Nothing' },
  { value: 'dumbbells', label: 'Dumbbells' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'pullup-bar', label: 'Pull-up bar' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'medicine-ball', label: 'Medicine ball' },
  { value: 'bands', label: 'Bands' },
  { value: 'machines', label: 'Machines' },
  { value: 'cable', label: 'Cable station' },
  { value: 'full-gym', label: 'Full gym' },
];

const STYLES = ['Boxing technique', 'Shadowboxing', 'Heavy bag', 'Conditioning', 'Strength', 'Mobility'];
const LIMITS = ['None', 'Knees', 'Lower back', 'Shoulders', 'Wrists', 'Asthma'];

const TOTAL = 8;

export default function Onboarding() {
  const { completeOnboarding } = useStore();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Profile>({ ...DEFAULT_PROFILE, equipment: ['none'] });

  const patch = (p: Partial<Profile>) => setDraft((d) => ({ ...d, ...p }));

  const toggleEquipment = (value: Equipment) => {
    if (value === 'none') {
      patch({ equipment: ['none'] });
      return;
    }
    const current = draft.equipment.filter((e) => e !== 'none');
    const next = current.includes(value) ? current.filter((e) => e !== value) : [...current, value];
    patch({ equipment: next.length ? next : ['none'] });
  };

  const toggleStyle = (style: string) => {
    const next = draft.styles.includes(style)
      ? draft.styles.filter((s) => s !== style)
      : [...draft.styles, style];
    patch({ styles: next });
  };

  const toggleLimit = (limit: string) => {
    if (limit === 'None') {
      patch({ limitations: '' });
      return;
    }
    const parts = draft.limitations
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .filter((p) => p !== 'None');
    const next = parts.includes(limit) ? parts.filter((p) => p !== limit) : [...parts, limit];
    patch({ limitations: next.join(', ') });
  };

  const finish = () => {
    completeOnboarding({ ...draft, name: draft.name.trim() });
    window.location.hash = '#/home';
  };

  const next = () => {
    if (step >= TOTAL - 1) finish();
    else setStep((s) => s + 1);
  };

  const skipAll = () => {
    completeOnboarding({ ...DEFAULT_PROFILE, name: draft.name.trim() });
    window.location.hash = '#/home';
  };

  const selectedLimits = draft.limitations
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="onboard">
      <header className="onboard-top">
        <Wordmark />
        <button type="button" className="text-link" onClick={skipAll}>
          Skip setup
        </button>
      </header>

      <div className="onboard-progress" aria-hidden>
        {Array.from({ length: TOTAL }).map((_, i) => (
          <span key={i} className={`onboard-dot${i <= step ? ' is-on' : ''}`} />
        ))}
      </div>

      <div className="onboard-body" key={step}>
        {step === 0 && (
          <>
            <span className="eyebrow">Step 1 · Goal</span>
            <h1 className="display onboard-title">What are you here for?</h1>
            <p className="onboard-sub">This shapes your daily recommendation. You can change it later.</p>
            <div className="option-list">
              {GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`option${draft.goal === g ? ' is-on' : ''}`}
                  onClick={() => patch({ goal: g })}
                >
                  <span>{g}</span>
                  <span className="option-check" aria-hidden />
                </button>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <span className="eyebrow">Step 2 · Experience</span>
            <h1 className="display onboard-title">How much boxing have you done?</h1>
            <div className="option-list">
              {LEVELS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  className={`option option-tall${draft.experience === l.value ? ' is-on' : ''}`}
                  onClick={() => patch({ experience: l.value })}
                >
                  <span>
                    <strong>{l.value}</strong>
                    <span className="tiny muted block">{l.hint}</span>
                  </span>
                  <span className="option-check" aria-hidden />
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <span className="eyebrow">Step 3 · Fitness</span>
            <h1 className="display onboard-title">How is your general fitness?</h1>
            <p className="onboard-sub">Be honest — it only changes where you start, not where you can get to.</p>
            <div className="option-list">
              {LEVELS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  className={`option option-tall${draft.fitness === l.value ? ' is-on' : ''}`}
                  onClick={() => patch({ fitness: l.value })}
                >
                  <span>
                    <strong>{l.value}</strong>
                    <span className="tiny muted block">{l.hint}</span>
                  </span>
                  <span className="option-check" aria-hidden />
                </button>
              ))}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <span className="eyebrow">Step 4 · Frequency</span>
            <h1 className="display onboard-title">How many days a week can you train?</h1>
            <p className="onboard-sub">Pick a number you can actually hit. Consistency beats volume.</p>
            <div className="choice-grid">
              {[2, 3, 4, 5, 6].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`choice${draft.daysPerWeek === d ? ' is-on' : ''}`}
                  onClick={() => patch({ daysPerWeek: d })}
                >
                  <span className="choice-value display">{d}</span>
                  <span className="tiny muted">days</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <span className="eyebrow">Step 5 · Time</span>
            <h1 className="display onboard-title">How long do you want to train?</h1>
            <p className="onboard-sub">Sessions are built around this. You can always go longer.</p>
            <div className="choice-grid">
              {[15, 20, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`choice${draft.duration === m ? ' is-on' : ''}`}
                  onClick={() => patch({ duration: m })}
                >
                  <span className="choice-value display">{m}</span>
                  <span className="tiny muted">minutes</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <span className="eyebrow">Step 6 · Equipment</span>
            <h1 className="display onboard-title">What do you have access to?</h1>
            <p className="onboard-sub">Select everything you can train with. Bodyweight is always included.</p>
            <div className="chip-wrap">
              {EQUIPMENT.map((e) => {
                const on = draft.equipment.includes(e.value);
                return (
                  <button
                    key={e.value}
                    type="button"
                    className={`chip${on ? ' is-on' : ''}`}
                    aria-pressed={on}
                    onClick={() => toggleEquipment(e.value)}
                  >
                    {e.label}
                  </button>
                );
              })}
            </div>
            <div className="onboard-note card">
              <span className="eyebrow">Heavy bag</span>
              <p className="small">Do you have a heavy bag you can use?</p>
              <div className="row-gap">
                <button
                  type="button"
                  className={`chip${draft.hasBag ? ' is-on' : ''}`}
                  onClick={() => patch({ hasBag: true, equipment: draft.equipment.filter((e) => e !== 'none').concat(draft.equipment.includes('boxing-bag') ? [] : ['boxing-bag']) })}
                >
                  Yes
                </button>
                <button
                  type="button"
                  className={`chip${!draft.hasBag ? ' is-on' : ''}`}
                  onClick={() => patch({ hasBag: false, equipment: draft.equipment.filter((e) => e !== 'boxing-bag') })}
                >
                  No
                </button>
              </div>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <span className="eyebrow">Step 7 · Style</span>
            <h1 className="display onboard-title">What training do you enjoy?</h1>
            <p className="onboard-sub">Pick as many as you like.</p>
            <div className="chip-wrap">
              {STYLES.map((s) => {
                const on = draft.styles.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    className={`chip${on ? ' is-on' : ''}`}
                    aria-pressed={on}
                    onClick={() => toggleStyle(s)}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            <div className="onboard-note">
              <span className="eyebrow">Your name (optional)</span>
              <input
                className="input"
                value={draft.name}
                maxLength={20}
                placeholder="What should the corner call you?"
                onChange={(e) => patch({ name: e.target.value })}
              />
            </div>
          </>
        )}

        {step === 7 && (
          <>
            <span className="eyebrow">Step 8 · Limitations</span>
            <h1 className="display onboard-title">Anything I should account for?</h1>
            <p className="onboard-sub">
              Injuries, joints that complain, or anything that changes what you can do. This stays on your device.
            </p>
            <div className="chip-wrap">
              {LIMITS.map((l) => {
                const on = l === 'None' ? selectedLimits.length === 0 : selectedLimits.includes(l);
                return (
                  <button
                    key={l}
                    type="button"
                    className={`chip${on ? ' is-on' : ''}`}
                    onClick={() => toggleLimit(l)}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
            <textarea
              className="input textarea"
              rows={3}
              placeholder="Anything else worth knowing?"
              value={draft.limitations}
              onChange={(e) => patch({ limitations: e.target.value })}
            />
            <p className="disclaimer">
              CORNERWORK is training software, not medical advice. If something hurts, stop and get qualified guidance.
            </p>
          </>
        )}
      </div>

      <footer className="onboard-foot">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => (step === 0 ? skipAll() : setStep((s) => s - 1))}
        >
          {step === 0 ? 'Skip' : 'Back'}
        </button>
        <button type="button" className="btn btn-primary onboard-next" onClick={next}>
          {step === TOTAL - 1 ? 'Start training' : 'Continue'}
        </button>
      </footer>
    </div>
  );
}
