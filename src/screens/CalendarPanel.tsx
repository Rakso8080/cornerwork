import { useEffect, useMemo, useState } from 'react';
import type { CalendarEvent, CalendarEventType, ClassRsvp, FriendClassPlan } from '../types';
import { useSocial } from '../lib/social';
import {
  EVENT_TYPE_LABEL,
  EVENT_TYPE_OPTIONS,
  calendarEventTitle,
  classKindOf,
  classReminderBody,
  classTimeLabel,
  classWhenLabel,
  countdownLabel,
  eventStartsAt,
  friendsAt,
  isClassEvent,
  nextClassEvent,
} from '../lib/classes';
import { downloadEventIcs } from '../lib/ics';
import { addDays, dayKey, startOfWeek, uid } from '../lib/format';
import { Chip, Modal, SectionHead } from '../components/ui';
import { IconArrowRight, IconCalendar, IconCheck, IconPlus, IconTrash } from '../components/Icons';

const REMINDER_CHOICES = [
  { value: 0, label: 'No reminder' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hour' },
  { value: 120, label: '2 hours' },
];

const REPEAT_CHOICES = [
  { value: 1, label: 'Once' },
  { value: 4, label: '4 weeks' },
  { value: 8, label: '8 weeks' },
];

interface EventDraft {
  date: string;
  title: string;
  type: CalendarEventType;
  start: string;
  duration: number;
  note: string;
  location: string;
  coach: string;
  reminderMin: number;
  repeatWeeks: number;
}

function dateFromKey(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

function friendWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function friendStatusLabel(plan: FriendClassPlan): string {
  if (plan.attended) return 'Went';
  return plan.status === 'not-going' ? 'Not coming' : 'Going';
}

export default function CalendarPanel({
  events,
  selectedDate: initialSelected,
  onAdd,
  onUpdate,
  onRemove,
  onAttend,
  onUpcoming,
}: {
  events: CalendarEvent[];
  selectedDate: string;
  onAdd: (event: CalendarEvent) => void;
  onUpdate: (id: string, patch: Partial<CalendarEvent>) => void;
  onRemove: (id: string) => void;
  onAttend: (event: CalendarEvent) => { xp: number; levelUp: string | null };
  onUpcoming: () => void;
}) {
  const social = useSocial();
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
    location: '',
    coach: '',
    reminderMin: 60,
    repeatWeeks: 1,
  }));
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [shareWarning, setShareWarning] = useState('');
  const [friends, setFriends] = useState<FriendClassPlan[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [notifyPermission, setNotifyPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach((event) => {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    });
    return map;
  }, [events]);

  const gridStart = useMemo(
    () => new Date(startOfWeek(new Date(month.getFullYear(), month.getMonth(), 1))),
    [month],
  );
  const cells = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart]);
  const selectedEvents = useMemo(
    () =>
      [...(eventsByDate.get(selected) ?? [])].sort((a, b) =>
        (a.start ?? '00:00').localeCompare(b.start ?? '00:00'),
      ),
    [eventsByDate, selected],
  );
  const todayKey = dayKey();
  const next = nextClassEvent(events, now);
  const nextStart = next ? eventStartsAt(next) : null;
  const upcoming = useMemo(() => {
    const start = dayKey();
    return Array.from(eventsByDate.entries())
      .filter(([date, list]) => date >= start && list.length)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([date, list]) => list.map((event) => ({ date, event })))
      .slice(0, 6);
  }, [eventsByDate]);
  const friendPlans = useMemo(
    () =>
      friends
        .filter((plan) => {
          const at = new Date(plan.startsAt).getTime();
          return !Number.isNaN(at) && at > Date.now() - 6 * 3600 * 1000;
        })
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
        .slice(0, 8),
    [friends],
  );

  const loadFriends = async () => {
    setFriendsLoading(true);
    try {
      setFriends(await social.loadFriendClassPlans());
    } catch {
      setFriends([]);
    } finally {
      setFriendsLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setFriendsLoading(true);
    social
      .loadFriendClassPlans()
      .then((plans) => {
        if (!cancelled) setFriends(plans);
      })
      .catch(() => {
        if (!cancelled) setFriends([]);
      })
      .finally(() => {
        if (!cancelled) setFriendsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Friends' plans refresh when the signed-in person changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [social.session?.user.id]);

  const openAdd = () => {
    setDraft({
      date: selected,
      title: '',
      type: 'class',
      start: '18:00',
      duration: 60,
      note: '',
      location: '',
      coach: '',
      reminderMin: 60,
      repeatWeeks: 1,
    });
    setNotice(null);
    setOpen(true);
  };

  const save = () => {
    if (!draft.date) return;
    const label = EVENT_TYPE_OPTIONS.find((option) => option.value === draft.type)?.label ?? 'Training';
    const title = draft.title.trim() || label;
    const weeks = Math.max(1, Math.min(12, draft.repeatWeeks));
    for (let week = 0; week < weeks; week += 1) {
      const date = dayKey(addDays(dateFromKey(draft.date), week * 7));
      onAdd({
        id: uid('event'),
        date,
        title,
        type: draft.type,
        start: draft.start || undefined,
        duration: Number(draft.duration) || undefined,
        note: draft.note.trim() || undefined,
        location: draft.location.trim() || undefined,
        coach: draft.type === 'class' ? draft.coach.trim() || undefined : undefined,
        reminderMin: draft.reminderMin || undefined,
      });
    }
    setSelected(draft.date);
    const savedDate = dateFromKey(draft.date);
    setMonth(new Date(savedDate.getFullYear(), savedDate.getMonth(), 1));
    setOpen(false);
    setNotice({
      tone: 'ok',
      text:
        weeks > 1
          ? `Added ${weeks} weeks of ${title}. Tap “I’m going” to tell your friends.`
          : 'Added. Tap “I’m going” to tell your friends.',
    });
  };

  const share = async (event: CalendarEvent, status: ClassRsvp, attended: boolean) => {
    if (!social.configured || !social.session) return;
    const start = eventStartsAt(event) ?? new Date();
    const result = await social.setClassPlan({
      key: event.id,
      title: calendarEventTitle(event),
      kind: classKindOf(event),
      startsAt: start.toISOString(),
      location: event.location,
      status,
      attended,
    });
    if (!result.ok) {
      setShareWarning(result.message);
      return;
    }
    setShareWarning('');
    void loadFriends();
  };

  const askForNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      setNotifyPermission(await Notification.requestPermission());
    } catch {
      setNotifyPermission(Notification.permission);
    }
  };

  const choose = (event: CalendarEvent, status: ClassRsvp) => {
    onUpdate(event.id, { rsvp: status });
    setNotice(null);
    void share(event, status, Boolean(event.attendedAt));
  };

  const attend = (event: CalendarEvent) => {
    const { xp, levelUp } = onAttend(event);
    setNotice({
      tone: 'ok',
      text: levelUp
        ? `Checked in · +${xp} XP · Level up: ${levelUp}`
        : `Checked in · +${xp} XP. It counts as a session now.`,
    });
    void share(event, 'going', true);
  };

  return (
    <>
      {next && (
        <section className="card class-next-card">
          <div className="class-next-top">
            <div>
              <span className="eyebrow accent-text">
                {next.type === 'gym' ? 'Next gym session' : 'Next class'}
                {nextStart ? ` · ${countdownLabel(nextStart.getTime() - now.getTime())}` : ''}
              </span>
              <p className="display class-next-title">{calendarEventTitle(next)}</p>
            </div>
            <span className="chip chip-static">{classKindOf(next) === 'gym' ? 'Gym' : 'Class'}</span>
          </div>
          <p className="small muted">
            {classWhenLabel(next, now)}
            {next.location ? ` · ${next.location}` : ''}
            {next.coach ? ` · ${next.coach}` : ''}
          </p>
          {isClassEvent(next) && (
            <>
              <div className="chip-wrap mt-12">
                <Chip active={next.rsvp === 'going'} onClick={() => choose(next, 'going')}>
                  I&apos;m going
                </Chip>
                <Chip active={next.rsvp === 'not-going'} onClick={() => choose(next, 'not-going')}>
                  I&apos;m not coming
                </Chip>
              </div>
              {next.reminderMin ? (
                <div className="class-reminder-line">
                  <p className="tiny muted">You get a reminder {next.reminderMin} min before, with the place.</p>
                  {notifyPermission === 'default' && (
                    <button type="button" className="text-link" onClick={() => void askForNotifications()}>
                      Turn on phone reminders
                    </button>
                  )}
                </div>
              ) : (
                <p className="tiny muted mt-8">No reminder set. Open the entry to add one.</p>
              )}
            </>
          )}
          <div className="class-next-actions">
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setSelected(next.date);
                setMonth(new Date(dateFromKey(next.date).getFullYear(), dateFromKey(next.date).getMonth(), 1));
              }}
            >
              Open that day
            </button>
            <button
              type="button"
              className="text-link"
              onClick={() =>
                downloadEventIcs({
                  id: next.id,
                  title: calendarEventTitle(next),
                  startsAt: (eventStartsAt(next) ?? new Date()).toISOString(),
                  location: next.location,
                  durationMin: next.duration,
                  reminderMin: next.reminderMin,
                  description: classReminderBody(next),
                })
              }
            >
              Add to phone calendar
            </button>
          </div>
        </section>
      )}

      {notice && (
        <p className={notice.tone === 'ok' ? 'notice' : 'form-error'} role="status">
          {notice.text}
        </p>
      )}
      {shareWarning && (
        <p className="tiny muted" role="status">
          Saved on this device. {shareWarning}
        </p>
      )}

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
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
            <span key={label}>{label.slice(0, 1)}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {cells.map((cell) => {
            const key = dayKey(cell);
            const list = eventsByDate.get(key) ?? [];
            const outside = cell.getMonth() !== month.getMonth();
            return (
              <button
                key={key}
                type="button"
                className={`calendar-cell${outside ? ' is-out' : ''}${key === selected ? ' is-selected' : ''}${key === todayKey ? ' is-today' : ''}`}
                onClick={() => setSelected(key)}
                aria-label={`${cell.toDateString()}${list.length ? `, ${list.length} events` : ''}`}
              >
                <span>{cell.getDate()}</span>
                <span className="calendar-dots" aria-hidden>
                  {list.slice(0, 3).map((event) => (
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
            <IconPlus size={14} /> Add class or gym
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
            {selectedEvents.map((event) => {
              const start = eventStartsAt(event);
              const started = !start || start.getTime() <= Date.now();
              const going = friendsAt(event, friends);
              return (
                <div key={event.id} className={`calendar-event is-${event.type}`}>
                  <div className="calendar-event-row">
                    <span className="calendar-event-time">{classTimeLabel(event.start)}</span>
                    <span className="calendar-event-main">
                      <span className="mini-title">{calendarEventTitle(event)}</span>
                      <span className="tiny muted block">
                        {[
                          EVENT_TYPE_LABEL[event.type],
                          event.duration ? `${event.duration} min` : '',
                          event.coach ? `Coach ${event.coach}` : '',
                          event.note,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {event.location && <span className="tiny muted block">At {event.location}</span>}
                      {event.reminderMin ? (
                        <span className="tiny muted block">Reminder {event.reminderMin} min before</span>
                      ) : null}
                      {going.length > 0 && (
                        <span className="tiny muted block">{going.map((friend) => friend.name).join(', ')} going</span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="icon-btn calendar-event-remove"
                      aria-label={`Remove ${calendarEventTitle(event)}`}
                      onClick={() => {
                        onRemove(event.id);
                        if (social.configured && social.session) void social.clearClassPlan(event.id);
                      }}
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>

                  {isClassEvent(event) && (
                    <div className="calendar-event-actions">
                      <div className="chip-wrap">
                        <Chip active={event.rsvp === 'going'} onClick={() => choose(event, 'going')}>
                          I&apos;m going
                        </Chip>
                        <Chip active={event.rsvp === 'not-going'} onClick={() => choose(event, 'not-going')}>
                          I&apos;m not coming
                        </Chip>
                      </div>
                      <div className="class-attendance">
                        {event.attendedAt ? (
                          <span className="chip chip-static is-accent">
                            Attended · +{event.xpEarned ?? 0} XP
                          </span>
                        ) : started ? (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => attend(event)}>
                            <IconCheck size={13} /> I was there
                          </button>
                        ) : (
                          <span className="tiny muted">Check-in opens at {classTimeLabel(event.start)}</span>
                        )}
                        <button
                          type="button"
                          className="text-link"
                          onClick={() =>
                            downloadEventIcs({
                              id: event.id,
                              title: calendarEventTitle(event),
                              startsAt: (start ?? new Date()).toISOString(),
                              location: event.location,
                              durationMin: event.duration,
                              reminderMin: event.reminderMin,
                              description: classReminderBody(event),
                            })
                          }
                        >
                          Add to calendar
                        </button>
                      </div>
                      {social.configured && !social.session && (
                        <p className="tiny muted">Sign in to your Circle to share your answer with friends.</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="small muted calendar-empty">
            Nothing on this day. Add a boxing class, a gym session, roadwork or anything else that shapes your week.
          </p>
        )}
      </section>

      <section className="card">
        <SectionHead
          title="Friends' plans"
          action={social.configured ? 'Refresh' : undefined}
          onAction={() => void loadFriends()}
        />
        {!social.configured ? (
          <p className="small muted">Connect your Circle to see when your friends are training.</p>
        ) : friendsLoading && friendPlans.length === 0 ? (
          <p className="small muted">Checking your Circle…</p>
        ) : friendPlans.length === 0 ? (
          <p className="small muted">
            No shared plans yet. When a friend taps “I&apos;m going” on a class or gym session, it shows up here.
          </p>
        ) : (
          <div className="friend-class-list">
            {friendPlans.map((plan) => (
              <div className="friend-class-row" key={`${plan.userId}-${plan.key}`}>
                {plan.avatar ? (
                  <img className="avatar avatar-img" src={plan.avatar} alt="" width={34} height={34} />
                ) : (
                  <span className="avatar friend-class-avatar" aria-hidden>
                    {plan.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="list-main">
                  <span className="mini-title">
                    {plan.name} · {plan.title}
                  </span>
                  <span className="tiny muted block">
                    {friendWhen(plan.startsAt)}
                    {plan.location ? ` · ${plan.location}` : ''}
                    {plan.kind === 'gym' ? ' · Gym' : ' · Class'}
                  </span>
                </span>
                <span className={`chip chip-static${plan.attended ? ' is-accent' : ''}`}>
                  {friendStatusLabel(plan)}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="tiny muted">
          Only accepted friends see your answer, and only for the classes and gym sessions you open in this calendar.
        </p>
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
                  <span className="mini-title">{calendarEventTitle(event)}</span>
                  <span className="tiny muted block">
                    {classTimeLabel(event.start)}
                    {event.duration ? ` · ${event.duration} min` : ''}
                    {event.location ? ` · ${event.location}` : ''}
                  </span>
                  {isClassEvent(event) && event.rsvp && (
                    <span className="tiny muted block">
                      {event.attendedAt
                        ? `Attended · +${event.xpEarned ?? 0} XP`
                        : event.rsvp === 'going'
                          ? "You're going"
                          : "You're not coming"}
                    </span>
                  )}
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
            {EVENT_TYPE_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                active={draft.type === option.value}
                onClick={() => setDraft({ ...draft, type: option.value })}
              >
                {option.label}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">{EVENT_TYPE_OPTIONS.find((option) => option.value === draft.type)?.hint}</p>
          <label className="field">
            <span className="eyebrow">{draft.type === 'class' ? 'Class name' : 'Title'}</span>
            <input
              className="input"
              value={draft.title}
              placeholder={EVENT_TYPE_OPTIONS.find((option) => option.value === draft.type)?.label}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </label>
          <div className="calendar-form-row">
            <label className="field">
              <span className="eyebrow">Date</span>
              <input
                className="input"
                type="date"
                value={draft.date}
                onChange={(event) => setDraft({ ...draft, date: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="eyebrow">Start</span>
              <input
                className="input"
                type="time"
                value={draft.start}
                onChange={(event) => setDraft({ ...draft, start: event.target.value })}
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
                onChange={(event) => setDraft({ ...draft, duration: Number(event.target.value) })}
              />
            </label>
            <label className="field">
              <span className="eyebrow">Where</span>
              <input
                className="input"
                maxLength={120}
                placeholder="The Ring, 4th floor…"
                value={draft.location}
                onChange={(event) => setDraft({ ...draft, location: event.target.value })}
              />
            </label>
          </div>
          {draft.type === 'class' && (
            <label className="field">
              <span className="eyebrow">Coach</span>
              <input
                className="input"
                maxLength={60}
                placeholder="Who is running the class?"
                value={draft.coach}
                onChange={(event) => setDraft({ ...draft, coach: event.target.value })}
              />
            </label>
          )}
          <label className="field">
            <span className="eyebrow">Note</span>
            <input
              className="input"
              maxLength={120}
              placeholder="Pads and gloves, bring water…"
              value={draft.note}
              onChange={(event) => setDraft({ ...draft, note: event.target.value })}
            />
          </label>
          <span className="field-label">Remind me</span>
          <div className="chip-wrap">
            {REMINDER_CHOICES.map((choice) => (
              <Chip
                key={choice.value}
                active={draft.reminderMin === choice.value}
                onClick={() => setDraft({ ...draft, reminderMin: choice.value })}
              >
                {choice.label}
              </Chip>
            ))}
          </div>
          <span className="field-label">Repeat</span>
          <div className="chip-wrap">
            {REPEAT_CHOICES.map((choice) => (
              <Chip
                key={choice.value}
                active={draft.repeatWeeks === choice.value}
                onClick={() => setDraft({ ...draft, repeatWeeks: choice.value })}
              >
                {choice.label}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">
            Classes and gym sessions can be answered with “I&apos;m going” or “I&apos;m not coming”. Your answer is
            shared with accepted friends, and checking in after the class adds it to your sessions and XP.
          </p>
        </div>
      </Modal>
    </>
  );
}
