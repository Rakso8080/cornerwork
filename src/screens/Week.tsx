import { useMemo, useState } from 'react';
import type { CalendarEvent, Level, WeekGoal } from '../types';
import { useStore } from '../lib/store';
import { buildWeekSession, defaultTrainingDays, generateWeekPlan, goalFromProfile, todayWeekday, WEEKDAY_LABELS, WEEK_GOALS, weekTotals } from '../lib/week';
import { launch } from '../lib/start';
import { classMinutes, classSessionRecord, calendarEventTitle, xpForClass } from '../lib/classes';
import { computeStats } from '../lib/stats';
import { addDays, dayKey, startOfWeek, uid } from '../lib/format';
import { Chip, PageHead, SectionHead } from '../components/ui';
import { IconArrowRight, IconCalendar, IconCheck, IconPlay, IconTimer } from '../components/Icons';
import CalendarPanel from './CalendarPanel';

const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];
const LENGTHS = [20, 30, 45, 60];

function timeLabel(start?: string): string {
  if (!start) return 'All day';
  const [h, m] = start.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 || 12;
  return `${hour}:${String(m || 0).padStart(2, '0')}${suffix}`;
}

function dateFromKey(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

export default function Week({
  navigate,
  back,
  initialTab,
}: {
  navigate: (path: string) => void;
  back: () => void;
  initialTab?: string;
}) {
  const {
    state,
    saveWeekPlan,
    clearWeekPlan,
    addCalendarEvent,
    updateCalendarEvent,
    removeCalendarEvent,
    saveClassSchedule,
    removeClassSchedule,
    logSession,
  } = useStore();
  const plan = state.weekPlan;
  const [tab, setTab] = useState<'plan' | 'calendar'>(initialTab === 'calendar' ? 'calendar' : 'plan');
  const [editing, setEditing] = useState(!plan);
  const [goal, setGoal] = useState<WeekGoal>(plan?.goal ?? goalFromProfile(state.profile.goal));
  const [level, setLevel] = useState<Level>(plan?.level ?? state.profile.experience);
  const [minutes, setMinutes] = useState(plan?.minutes ?? state.profile.duration);
  const [days, setDays] = useState<number[]>(plan?.days ?? defaultTrainingDays(state.profile.daysPerWeek));
  const [error, setError] = useState('');

  const today = todayWeekday();
  const totals = plan ? weekTotals(plan) : null;
  const weekStart = startOfWeek();
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    state.calendar.forEach((event) => {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    });
    return map;
  }, [state.calendar]);

  /** Checking in turns the class into a real session, so XP, streak and Progress all follow. */
  const attendClass = (event: CalendarEvent): { xp: number; levelUp: string | null } => {
    if (event.attendedAt) return { xp: event.xpEarned ?? 0, levelUp: null };
    const record = classSessionRecord(event, state.profile.experience);
    const xp = xpForClass(classMinutes(event));
    const attendedAt = new Date().toISOString();
    const calendar = state.calendar.map((entry) =>
      entry.id === event.id
        ? { ...entry, attendedAt, rsvp: 'going' as const, xpEarned: xp, sessionId: record.id }
        : entry,
    );
    const before = computeStats(state);
    const after = computeStats({ ...state, sessions: [record, ...state.sessions], calendar });
    logSession(record);
    updateCalendarEvent(event.id, { attendedAt, rsvp: 'going', xpEarned: xp, sessionId: record.id });
    return { xp, levelUp: after.level.index > before.level.index ? after.level.name : null };
  };

  const toggleDay = (day: number) => {
    setDays((current) =>
      current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort((a, b) => a - b),
    );
    setError('');
  };

  const generate = () => {
    if (!days.length) {
      setError('Choose at least one training day.');
      return;
    }
    const next = generateWeekPlan({
      goal,
      level,
      minutes,
      days,
      equipment: state.profile.equipment,
    });
    saveWeekPlan(next);
    setEditing(false);
    setError('');
  };

  return (
    <div className="screen">
      <PageHead
        eyebrow="Week"
        title="Your week, on paper."
        sub="Choose the days you can actually train and the time you have. The app builds the week and leaves the rest days alone."
        onBack={back}
      />

      <div className="week-tabs" role="tablist" aria-label="Week planner and calendar">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'plan'}
          className={`week-tab${tab === 'plan' ? ' is-on' : ''}`}
          onClick={() => setTab('plan')}
        >
          <IconCalendar size={15} /> Week plan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'calendar'}
          className={`week-tab${tab === 'calendar' ? ' is-on' : ''}`}
          onClick={() => setTab('calendar')}
        >
          <IconTimer size={15} /> Calendar
        </button>
      </div>

      {tab === 'plan' ? (
        <>
          {editing || !plan ? (
            <section className="card week-setup">
              <div className="row-between">
                <span className="eyebrow">Build your week</span>
                {plan && (
                  <button type="button" className="text-link" onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                )}
              </div>

              <span className="field-label">What is the week for?</span>
              <div className="chip-wrap">
                {WEEK_GOALS.map((option) => (
                  <Chip key={option} active={goal === option} onClick={() => setGoal(option)}>
                    {option}
                  </Chip>
                ))}
              </div>

              <span className="field-label">Training days</span>
              <div className="week-day-grid">
                {WEEKDAY_LABELS.map((label, index) => {
                  const on = days.includes(index);
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`week-day-chip${on ? ' is-on' : ''}${index === today ? ' is-today' : ''}`}
                      onClick={() => toggleDay(index)}
                      aria-pressed={on}
                    >
                      {label}
                      {on && <IconCheck size={12} />}
                    </button>
                  );
                })}
              </div>

              <span className="field-label">Time per session</span>
              <div className="chip-wrap">
                {LENGTHS.map((value) => (
                  <Chip key={value} active={minutes === value} onClick={() => setMinutes(value)}>
                    {value} min
                  </Chip>
                ))}
              </div>

              <span className="field-label">Level</span>
              <div className="chip-wrap">
                {LEVELS.map((option) => (
                  <Chip key={option} active={level === option} onClick={() => setLevel(option)}>
                    {option}
                  </Chip>
                ))}
              </div>

              {error && <p className="form-error">{error}</p>}
              <button type="button" className="btn btn-primary btn-block" onClick={generate}>
                <IconCalendar size={15} /> {plan ? 'Regenerate my week' : 'Generate my week'}
              </button>
              <p className="tiny muted">
                The plan uses your equipment setup. Hard days are separated where possible; if you are wrecked, the
                recovery day wins.
              </p>
            </section>
          ) : (
            <>
              <section className="card week-summary">
                <div className="week-summary-top">
                  <div>
                    <span className="eyebrow accent-text">This week&apos;s plan</span>
                    <h3 className="display week-summary-title">{plan.goal}</h3>
                  </div>
                  <span className="chip chip-static">{plan.level}</span>
                </div>
                <div className="week-summary-stats">
                  <div>
                    <span className="display">{totals?.sessions ?? 0}</span>
                    <span className="tiny muted">sessions</span>
                  </div>
                  <div>
                    <span className="display">{totals?.minutes ?? 0}</span>
                    <span className="tiny muted">minutes</span>
                  </div>
                  <div>
                    <span className="display">{totals?.rest ?? 0}</span>
                    <span className="tiny muted">rest days</span>
                  </div>
                </div>
                <p className="small muted">{plan.note}</p>
                <div className="week-summary-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}>
                    Adjust setup
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={generate}>
                    Shuffle week
                  </button>
                  <button type="button" className="text-link" onClick={clearWeekPlan}>
                    Clear
                  </button>
                </div>
              </section>

              <div className="week-list">
                {plan.schedule.map((day) => {
                  const date = addDays(weekStart, day.weekday);
                  const key = dayKey(date);
                  const events = eventsByDate.get(key) ?? [];
                  const rest = day.type === 'rest';
                  return (
                    <section
                      key={day.weekday}
                      className={`card week-row${rest ? ' is-rest' : ''}${day.weekday === today ? ' is-today' : ''}`}
                    >
                      <div className="week-row-date">
                        <span className="weekday">{WEEKDAY_LABELS[day.weekday]}</span>
                        <span className="display">{date.getDate()}</span>
                        {day.weekday === today && <span className="week-today-tag">TODAY</span>}
                      </div>
                      <div className="week-row-main">
                        <div className="week-row-titleline">
                          <span className="mini-title">{day.title}</span>
                          <span className={`chip chip-static week-type is-${day.type}`}>{day.focus}</span>
                        </div>
                        <p className="tiny muted">{day.detail}</p>
                        {events.length > 0 && (
                          <p className="week-event-note">
                            <IconCalendar size={12} /> Also:{' '}
                            {events
                              .slice(0, 2)
                              .map((event) => `${calendarEventTitle(event)}${event.start ? ` ${timeLabel(event.start)}` : ''}`)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="week-row-action">
                        <span className="week-minutes">{rest ? 'Rest' : `${day.minutes}m`}</span>
                        {!rest && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => launch(buildWeekSession(day, plan, state), navigate)}
                          >
                            <IconPlay size={12} /> Start
                          </button>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>

              <section className="card week-legend">
                <span className="eyebrow">How to use it</span>
                <p className="small muted">
                  Start the session from the day you are on. If life moves the week around, use <strong>Adjust setup</strong>{' '}
                  and regenerate instead of squeezing two hard days together.
                </p>
                <button type="button" className="text-link" onClick={() => setTab('calendar')}>
                  Add classes and gym days to the calendar <IconArrowRight size={14} />
                </button>
              </section>
            </>
          )}
        </>
      ) : (
        <CalendarPanel
          events={state.calendar}
          schedules={state.classSchedules}
          selectedDate={dayKey()}
          onAdd={addCalendarEvent}
          onUpdate={updateCalendarEvent}
          onRemove={removeCalendarEvent}
          onAttend={attendClass}
          onAddSchedule={saveClassSchedule}
          onRemoveSchedule={removeClassSchedule}
          onUpcoming={() => setTab('plan')}
        />
      )}
    </div>
  );
}
