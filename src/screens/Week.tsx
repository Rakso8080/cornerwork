import { useMemo, useState } from 'react';
import type { CalendarEvent, CalendarEventType, Level, WeekGoal } from '../types';
import { useStore } from '../lib/store';
import { buildWeekSession, defaultTrainingDays, generateWeekPlan, goalFromProfile, todayWeekday, WEEKDAY_LABELS, WEEK_GOALS, weekTotals } from '../lib/week';
import { launch } from '../lib/start';
import { addDays, dayKey, startOfWeek, uid } from '../lib/format';
import { Chip, Modal, PageHead, SectionHead } from '../components/ui';
import { IconArrowRight, IconCalendar, IconCheck, IconPlay, IconPlus, IconTimer, IconTrash } from '../components/Icons';

const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];
const LENGTHS = [20, 30, 45, 60];

const TYPE_LABEL: Record<Exclude<CalendarEventType, 'other'> | 'other', string> = {
  boxing: 'Boxing',
  gym: 'Gym',
  class: 'Class',
  cardio: 'Cardio',
  other: 'Other',
};

const EVENT_TYPES: { value: CalendarEventType; label: string; hint: string }[] = [
  { value: 'class', label: 'Boxing class', hint: 'Coach-led session' },
  { value: 'gym', label: 'Gym', hint: 'Strength or conditioning' },
  { value: 'boxing', label: 'Boxing', hint: 'Bag, pads or sparring' },
  { value: 'cardio', label: 'Run / cardio', hint: 'Roadwork or intervals' },
  { value: 'other', label: 'Other', hint: 'Anything else' },
];

interface EventDraft {
  date: string;
  title: string;
  type: CalendarEventType;
  start: string;
  duration: number;
  note: string;
}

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

function eventTitle(event: CalendarEvent): string {
  return event.title || TYPE_LABEL[event.type];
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
  const { state, saveWeekPlan, clearWeekPlan, addCalendarEvent, removeCalendarEvent } = useStore();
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
                              .map((event) => `${eventTitle(event)}${event.start ? ` ${timeLabel(event.start)}` : ''}`)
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
          selectedDate={dayKey()}
          eventsByDate={eventsByDate}
          onAdd={(event) => addCalendarEvent(event)}
          onRemove={(id) => removeCalendarEvent(id)}
          onUpcoming={() => setTab('plan')}
        />
      )}
    </div>
  );
}

function CalendarPanel({
  selectedDate: initialSelected,
  eventsByDate,
  onAdd,
  onRemove,
  onUpcoming,
}: {
  selectedDate: string;
  eventsByDate: Map<string, CalendarEvent[]>;
  onAdd: (event: CalendarEvent) => void;
  onRemove: (id: string) => void;
  onUpcoming: () => void;
}) {
  const now = new Date();
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selected, setSelected] = useState(initialSelected);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<EventDraft>(() => ({
    date: initialSelected,
    title: '',
    type: 'class',
    start: '18:00',
    duration: 60,
    note: '',
  }));

  const gridStart = startOfWeek(new Date(month.getFullYear(), month.getMonth(), 1));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const selectedEvents = [...(eventsByDate.get(selected) ?? [])].sort((a, b) =>
    (a.start ?? '00:00').localeCompare(b.start ?? '00:00'),
  );
  const todayKey = dayKey();
  const upcoming = useMemo(() => {
    const start = dayKey();
    return Array.from(eventsByDate.entries())
      .filter(([date, events]) => date >= start && events.length)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([date, events]) => events.map((event) => ({ date, event })))
      .slice(0, 6);
  }, [eventsByDate]);

  const openAdd = () => {
    setDraft({
      date: selected,
      title: '',
      type: 'class',
      start: '18:00',
      duration: 60,
      note: '',
    });
    setOpen(true);
  };

  const save = () => {
    if (!draft.date) return;
    const label = EVENT_TYPES.find((t) => t.value === draft.type)?.label ?? 'Training';
    const title = draft.title.trim() || label;
    onAdd({
      id: uid('event'),
      date: draft.date,
      title,
      type: draft.type,
      start: draft.start || undefined,
      duration: Number(draft.duration) || undefined,
      note: draft.note.trim() || undefined,
    });
    setSelected(draft.date);
    const savedDate = dateFromKey(draft.date);
    setMonth(new Date(savedDate.getFullYear(), savedDate.getMonth(), 1));
    setOpen(false);
  };

  return (
    <>
      <section className="card calendar-card">
        <div className="calendar-head">
          <button
            type="button"
            className="calendar-nav"
            aria-label="Previous month"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            ‹
          </button>
          <div>
            <span className="eyebrow">Training calendar</span>
            <h3 className="display calendar-month">
              {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </h3>
          </div>
          <button
            type="button"
            className="calendar-nav"
            aria-label="Next month"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            ›
          </button>
        </div>

        <div className="calendar-weekdays" aria-hidden>
          {WEEKDAY_LABELS.map((label) => (
            <span key={label}>{label.slice(0, 1)}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {cells.map((cell) => {
            const key = dayKey(cell);
            const events = eventsByDate.get(key) ?? [];
            const outside = cell.getMonth() !== month.getMonth();
            return (
              <button
                key={key}
                type="button"
                className={`calendar-cell${outside ? ' is-out' : ''}${key === selected ? ' is-selected' : ''}${key === todayKey ? ' is-today' : ''}`}
                onClick={() => setSelected(key)}
                aria-label={`${cell.toDateString()}${events.length ? `, ${events.length} events` : ''}`}
              >
                <span>{cell.getDate()}</span>
                <span className="calendar-dots" aria-hidden>
                  {events.slice(0, 3).map((event) => (
                    <span key={event.id} className={`calendar-dot is-${event.type}`} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="calendar-actions">
          <button
            type="button"
            className="text-link"
            onClick={() => {
              const current = new Date();
              setMonth(new Date(current.getFullYear(), current.getMonth(), 1));
              setSelected(dayKey(current));
            }}
          >
            Today
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
            <IconPlus size={14} /> Add event
          </button>
        </div>
      </section>

      <section className="card calendar-day-card">
        <div className="calendar-day-head">
          <div>
            <span className="eyebrow">{dateFromKey(selected).toLocaleDateString(undefined, { weekday: 'long' })}</span>
            <h3 className="display calendar-day-title">
              {dateFromKey(selected).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}
            </h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={openAdd}>
            <IconPlus size={14} /> Add
          </button>
        </div>

        {selectedEvents.length ? (
          <div className="calendar-events">
            {selectedEvents.map((event) => (
              <div key={event.id} className={`calendar-event is-${event.type}`}>
                <span className="calendar-event-time">{timeLabel(event.start)}</span>
                <span className="calendar-event-main">
                  <span className="mini-title">{eventTitle(event)}</span>
                  <span className="tiny muted block">
                    {TYPE_LABEL[event.type]}
                    {event.duration ? ` · ${event.duration} min` : ''}
                    {event.note ? ` · ${event.note}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  className="icon-btn calendar-event-remove"
                  aria-label={`Remove ${eventTitle(event)}`}
                  onClick={() => onRemove(event.id)}
                >
                  <IconTrash size={15} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="small muted calendar-empty">
            Nothing on this day. Add a class, a gym session, roadwork or anything else that shapes your week.
          </p>
        )}
      </section>

      {upcoming.length > 0 && (
        <section className="card">
          <SectionHead title="Coming up" />
          <div className="stack">
            {upcoming.map(({ date, event }) => (
              <button
                key={event.id}
                type="button"
                className="list-card calendar-upcoming"
                onClick={() => {
                  setSelected(date);
                  setMonth(new Date(dateFromKey(date).getFullYear(), dateFromKey(date).getMonth(), 1));
                }}
              >
                <span className="calendar-upcoming-date">
                  <span className="display">{dateFromKey(date).getDate()}</span>
                  <span className="tiny muted">{dateFromKey(date).toLocaleDateString(undefined, { month: 'short' })}</span>
                </span>
                <span className="list-main">
                  <span className="mini-title">{eventTitle(event)}</span>
                  <span className="tiny muted block">
                    {timeLabel(event.start)}
                    {event.duration ? ` · ${event.duration} min` : ''}
                  </span>
                </span>
                <IconArrowRight size={15} />
              </button>
            ))}
          </div>
        </section>
      )}

      <button type="button" className="card week-calendar-link" onClick={onUpcoming}>
        <span className="week-calendar-link-icon">
          <IconCalendar size={18} />
        </span>
        <span className="list-main">
          <span className="mini-title">Back to the week plan</span>
          <span className="tiny muted block">Match your training days around the classes that are already fixed.</span>
        </span>
        <IconArrowRight size={16} />
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add to calendar"
        footer={
          <button type="button" className="btn btn-primary btn-block" onClick={save}>
            Save event
          </button>
        }
      >
        <div className="calendar-form">
          <span className="field-label">What is it?</span>
          <div className="chip-wrap">
            {EVENT_TYPES.map((option) => (
              <Chip key={option.value} active={draft.type === option.value} onClick={() => setDraft({ ...draft, type: option.value })}>
                {option.label}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">{EVENT_TYPES.find((option) => option.value === draft.type)?.hint}</p>
          <label className="field">
            <span className="eyebrow">Title</span>
            <input
              className="input"
              value={draft.title}
              placeholder={EVENT_TYPES.find((t) => t.value === draft.type)?.label}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <div className="calendar-form-row">
            <label className="field">
              <span className="eyebrow">Date</span>
              <input
                className="input"
                type="date"
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="eyebrow">Start</span>
              <input
                className="input"
                type="time"
                value={draft.start}
                onChange={(e) => setDraft({ ...draft, start: e.target.value })}
              />
            </label>
          </div>
          <div className="calendar-form-row">
            <label className="field">
              <span className="eyebrow">Minutes</span>
              <input
                className="input"
                type="number"
                min={0}
                max={300}
                value={draft.duration}
                onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span className="eyebrow">Note</span>
              <input
                className="input"
                value={draft.note}
                placeholder="Coach, gym, location…"
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              />
            </label>
          </div>
          <p className="tiny muted">
            Calendar entries stay on this device. They are for your planning only — they are not workouts until you
            start one.
          </p>
        </div>
      </Modal>
    </>
  );
}
