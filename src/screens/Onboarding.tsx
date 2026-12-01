import { useMemo, useState } from 'react';
import { Wordmark } from '../components/Layout.tsx';
import type { Equipment, Lang, Level, Profile } from '../types.ts';
import { DEFAULT_PROFILE, useStore } from '../lib/store.tsx';
import { parseTimetableReport } from '../lib/timetable.ts';
import { looksLikeIcs, parseIcsSchedules } from '../lib/ics.ts';
import { uid } from '../lib/format.ts';
import { LANG_OPTIONS, t, tr, useT } from '../lib/i18n.ts';

const GOALS = [
  'Get fit through boxing',
  'Lose fat',
  'Build muscle',
  'Improve boxing technique',
  'Improve conditioning',
  'General fitness',
];

const LEVELS: { value: Level; hint: string }[] = [
  { value: 'Beginner', hint: t('New, or back after a long break') },
  { value: 'Intermediate', hint: t('Training consistently for a while') },
  { value: 'Advanced', hint: t('Experienced, competing or close to it') },
];

const EQUIPMENT: { value: Equipment; label: string }[] = [
  { value: 'none', label: t('Nothing') },
  { value: 'dumbbells', label: t('Dumbbells') },
  { value: 'barbell', label: t('Barbell') },
  { value: 'pullup-bar', label: t('Pull-up bar') },
  { value: 'kettlebell', label: t('Kettlebell') },
  { value: 'medicine-ball', label: t('Medicine ball') },
  { value: 'bands', label: t('Bands') },
  { value: 'machines', label: t('Machines') },
  { value: 'cable', label: t('Cable station') },
  { value: 'full-gym', label: t('Full gym') },
];

const STYLES = ['Boxing technique', 'Shadowboxing', 'Heavy bag', 'Conditioning', 'Strength', 'Mobility'];
const LIMITS = ['None', 'Knees', 'Lower back', 'Shoulders', 'Wrists', 'Asthma'];

const TOTAL = 9;

/** Small language switch, so the first screen can be read in the right language. */
function LanguagePicker() {
  const { state, setSettings } = useStore();
  const lang = state.settings.language ?? 'en';
  return (
    <span className="row-gap">
      {LANG_OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          className={`chip${lang === value ? ' is-on' : ''}`}
          onClick={() => setSettings({ language: value })}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

export default function Onboarding() {
  const { completeOnboarding, saveClassSchedule } = useStore();
  useT();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Profile>({ ...DEFAULT_PROFILE, equipment: ['none'] });
  const [timetable, setTimetable] = useState('');
  const timetableReport = useMemo(
    () => (looksLikeIcs(timetable) ? parseIcsSchedules(timetable) : parseTimetableReport(timetable)),
    [timetable],
  );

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
    const createdAt = new Date().toISOString();
    timetableReport.drafts.forEach((entry) => {
      saveClassSchedule({
        id: uid('schedule'),
        title: entry.title,
        type: entry.type,
        weekdays: entry.weekdays,
        start: entry.start,
        duration: entry.duration ?? 60,
        location: entry.location,
        reminderMin: 60,
        shared: true,
        endsOn: entry.endsOn,
        createdAt,
      });
    });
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
        <span className="row-gap">
          <LanguagePicker />
          <button type="button" className="text-link" onClick={skipAll}>
            {t('Skip setup')}
          </button>
        </span>
      </header>

      <div className="onboard-progress" aria-hidden>
        {Array.from({ length: TOTAL }).map((_, i) => (
          <span key={i} className={`onboard-dot${i <= step ? ' is-on' : ''}`} />
        ))}
      </div>

      <div className="onboard-body" key={step}>
        {step === 0 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 1, topic: tr('Goal') })}</span>
            <h1 className="display onboard-title">{t('What are you here for?')}</h1>
            <p className="onboard-sub">{t('This shapes your daily recommendation. You can change it later.')}</p>
            <div className="option-list">
              {GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`option${draft.goal === g ? ' is-on' : ''}`}
                  onClick={() => patch({ goal: g })}
                >
                  <span>{tr(g)}</span>
                  <span className="option-check" aria-hidden />
                </button>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 2, topic: tr('Experience') })}</span>
            <h1 className="display onboard-title">{t('How much boxing have you done?')}</h1>
            <div className="option-list">
              {LEVELS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  className={`option option-tall${draft.experience === l.value ? ' is-on' : ''}`}
                  onClick={() => patch({ experience: l.value })}
                >
                  <span>
                    <strong>{tr(l.value)}</strong>
                    <span className="tiny muted block">{tr(l.hint)}</span>
                  </span>
                  <span className="option-check" aria-hidden />
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 3, topic: tr('Fitness') })}</span>
            <h1 className="display onboard-title">{t('How is your general fitness?')}</h1>
            <p className="onboard-sub">
              {t('Be honest — it only changes where you start, not where you can get to.')}
            </p>
            <div className="option-list">
              {LEVELS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  className={`option option-tall${draft.fitness === l.value ? ' is-on' : ''}`}
                  onClick={() => patch({ fitness: l.value })}
                >
                  <span>
                    <strong>{tr(l.value)}</strong>
                    <span className="tiny muted block">{tr(l.hint)}</span>
                  </span>
                  <span className="option-check" aria-hidden />
                </button>
              ))}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 4, topic: tr('Frequency') })}</span>
            <h1 className="display onboard-title">{t('How many days a week can you train?')}</h1>
            <p className="onboard-sub">{t('Pick a number you can actually hit. Consistency beats volume.')}</p>
            <div className="choice-grid">
              {[2, 3, 4, 5, 6].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`choice${draft.daysPerWeek === d ? ' is-on' : ''}`}
                  onClick={() => patch({ daysPerWeek: d })}
                >
                  <span className="choice-value display">{d}</span>
                  <span className="tiny muted">{t('days')}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 5, topic: tr('Time') })}</span>
            <h1 className="display onboard-title">{t('How long do you want to train?')}</h1>
            <p className="onboard-sub">{t('Sessions are built around this. You can always go longer.')}</p>
            <div className="choice-grid">
              {[15, 20, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`choice${draft.duration === m ? ' is-on' : ''}`}
                  onClick={() => patch({ duration: m })}
                >
                  <span className="choice-value display">{m}</span>
                  <span className="tiny muted">{t('minutes')}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 6, topic: tr('Equipment') })}</span>
            <h1 className="display onboard-title">{t('What do you have access to?')}</h1>
            <p className="onboard-sub">{t('Select everything you can train with. Bodyweight is always included.')}</p>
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
                    {tr(e.label)}
                  </button>
                );
              })}
            </div>
            <div className="onboard-note card">
              <span className="eyebrow">{t('Heavy bag')}</span>
              <p className="small">{t('Do you have a heavy bag you can use?')}</p>
              <div className="row-gap">
                <button
                  type="button"
                  className={`chip${draft.hasBag ? ' is-on' : ''}`}
                  onClick={() => patch({ hasBag: true, equipment: draft.equipment.filter((e) => e !== 'none').concat(draft.equipment.includes('boxing-bag') ? [] : ['boxing-bag']) })}
                >
                  {t('Yes')}
                </button>
                <button
                  type="button"
                  className={`chip${!draft.hasBag ? ' is-on' : ''}`}
                  onClick={() => patch({ hasBag: false, equipment: draft.equipment.filter((e) => e !== 'boxing-bag') })}
                >
                  {t('No')}
                </button>
              </div>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 7, topic: tr('Style') })}</span>
            <h1 className="display onboard-title">{t('What training do you enjoy?')}</h1>
            <p className="onboard-sub">{t('Pick as many as you like.')}</p>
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
                    {tr(s)}
                  </button>
                );
              })}
            </div>
            <div className="onboard-note">
              <span className="eyebrow">{t('Your name (optional)')}</span>
              <input
                className="input"
                value={draft.name}
                maxLength={20}
                placeholder={t('What should the corner call you?')}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </div>
          </>
        )}

        {step === 7 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 8, topic: tr('Limitations') })}</span>
            <h1 className="display onboard-title">{t('Anything I should account for?')}</h1>
            <p className="onboard-sub">
              {t('Injuries, joints that complain, or anything that changes what you can do. This stays on your device.')}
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
                    {tr(l)}
                  </button>
                );
              })}
            </div>
            <textarea
              className="input textarea"
              rows={3}
              placeholder={t('Anything else worth knowing?')}
              value={draft.limitations}
              onChange={(e) => patch({ limitations: e.target.value })}
            />
            <p className="disclaimer">
              {t('CORNERWORK is training software, not medical advice. If something hurts, stop and get qualified guidance.')}
            </p>
          </>
        )}
        {step === 8 && (
          <>
            <span className="eyebrow">{t('Step {step} · {topic}', { step: 9, topic: tr('Timetable (optional)') })}</span>
            <h1 className="display onboard-title">{t('Train around your classes?')}</h1>
            <p className="onboard-sub">
              {t('Paste the gym’s weekly timetable and the calendar fills itself in. Skip it and add classes any time from Week → Calendar.')}
            </p>
            <textarea
              className="input textarea"
              rows={7}
              value={timetable}
              placeholder={'Monday & Wednesday\n18:00 Boxing class - The Ring\nSaturday 10:00 Gym 60 min'}
              onChange={(event) => setTimetable(event.target.value)}
            />
            {timetable.trim() && (
              <p className={timetableReport.skipped.length ? 'form-warning' : 'tiny muted'} role="status">
                {timetableReport.drafts.length
                  ? t('{count} weekly habits ready.', { count: timetableReport.drafts.length })
                  : t('No timed lines yet. Add a day and a time.')}
              </p>
            )}
            <p className="tiny muted">
              {t('A calendar file works too: paste the text of an .ics attachment from your gym.')}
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
          {step === 0 ? t('Skip') : t('Back')}
        </button>
        <button type="button" className="btn btn-primary onboard-next" onClick={next}>
          {step === TOTAL - 1 ? t('Start training') : t('Continue')}
        </button>
      </footer>
    </div>
  );
}
