import { localeFor, t, tr } from '../lib/i18n.ts';
import { useEffect, useMemo, useState } from 'react';
import type {
  CalendarEvent,
  CalendarEventType,
  ClassRsvp,
  ClassSchedule,
  FriendClassPlan,
} from '../types.ts';
import { useSocial } from '../lib/social.tsx';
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
  attendanceLabel,
  friendsAt,
  isClassEvent,
  nextClassEvent,
} from '../lib/classes.ts';
import { skipAdvice, timeFromIso, WEEKDAY_NAMES } from '../lib/schedule.ts';
import { parseTimetableReport } from '../lib/timetable.ts';
import { downloadEventIcs, looksLikeIcs, parseIcsSchedules } from '../lib/ics.ts';
import { addDays, dayKey, minutes, startOfWeek, uid } from '../lib/format.ts';
import { Chip, Modal, SectionHead, Switch } from '../components/ui.tsx';
import { IconArrowRight, IconCalendar, IconCheck, IconPlus, IconTrash } from '../components/Icons.tsx';

const REMINDER_CHOICES = [
  { value: 0, label: t('No reminder') },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hour' },
  { value: 120, label: '2 hours' },
];

const IMPORT_PLACEHOLDER = `Monday & Wednesday
18:00 Boxing class - The Ring

Tuesday and Friday
07:00 Gym - Iron House
60 min`;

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
  weekdays: number[];
  shared: boolean;
  endsOn: string;
  paused: boolean;
}

function dateFromKey(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

function friendWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(localeFor(), { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function friendStatusLabel(plan: FriendClassPlan): string {
  if (plan.attended) return 'Went';
  return plan.status === 'not-going' ? t('Not coming') : t('Going');
}

function blankDraft(date: string): EventDraft {
  return {
    date,
    title: '',
    type: 'class',
    start: '18:00',
    duration: 60,
    note: '',
    location: '',
    coach: '',
    reminderMin: 60,
    weekdays: [],
    shared: true,
    endsOn: '',
    paused: false,
  };
}

export default function CalendarPanel({
  events,
  schedules,
  selectedDate: initialSelected,
  onAdd,
  onUpdate,
  onRemove,
  onAttend,
  onAddSchedule,
  onRemoveSchedule,
  onUpcoming,
}: {
  events: CalendarEvent[];
  schedules: ClassSchedule[];
  selectedDate: string;
  onAdd: (event: CalendarEvent) => void;
  onUpdate: (id: string, patch: Partial<CalendarEvent>) => void;
  onRemove: (id: string) => void;
  onAttend: (event: CalendarEvent) => { xp: number; levelUp: string | null };
  onAddSchedule: (schedule: ClassSchedule) => void;
  onRemoveSchedule: (id: string) => void;
  onUpcoming: () => void;
}) {
  const social = useSocial();
  const now = new Date();
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selected, setSelected] = useState(initialSelected);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EventDraft>(() => blankDraft(initialSelected));
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [shareWarning, setShareWarning] = useState('');
  const [friends, setFriends] = useState<FriendClassPlan[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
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
  const importingIcs = looksLikeIcs(importText);
  const importReport = useMemo(
    () => (looksLikeIcs(importText) ? parseIcsSchedules(importText) : parseTimetableReport(importText)),
    [importText],
  );
  const sortedSchedules = useMemo(
    () =>
      [...schedules].sort(
        (a, b) =>
          (a.weekdays[0] ?? 8) - (b.weekdays[0] ?? 8) ||
          (a.start ?? '').localeCompare(b.start ?? '') ||
          a.title.localeCompare(b.title),
      ),
    [schedules],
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

  const openAdd = (date = selected) => {
    setEditingScheduleId(null);
    setDraft(blankDraft(date));
    setNotice(null);
    setEditorOpen(true);
  };

  const openSchedule = (schedule?: ClassSchedule) => {
    setNotice(null);
    if (schedule) {
      const date = dayKey();
      setEditingScheduleId(schedule.id);
      setDraft({
        date,
        title: schedule.title,
        type: schedule.type,
        start: schedule.start ?? '18:00',
        duration: schedule.duration ?? 60,
        note: schedule.note ?? '',
        location: schedule.location ?? '',
        coach: schedule.coach ?? '',
        reminderMin: schedule.reminderMin ?? 60,
        weekdays: [...schedule.weekdays],
        shared: schedule.shared !== false,
        endsOn: schedule.endsOn ?? '',
        paused: schedule.paused === true,
      });
    } else {
      const date = dateFromKey(selected);
      setEditingScheduleId(null);
      setDraft({
        ...blankDraft(dayKey()),
        date: dayKey(date),
        weekdays: [(date.getDay() + 6) % 7 + 1],
      });
    }
    setEditorOpen(true);
  };

  const toggleWeekday = (day: number) => {
    setDraft((current) => ({
      ...current,
      weekdays: current.weekdays.includes(day)
        ? current.weekdays.filter((entry) => entry !== day)
        : [...current.weekdays, day].sort((a, b) => a - b),
    }));
  };

  const save = () => {
    if (!draft.date) return;
    const label = EVENT_TYPE_OPTIONS.find((option) => option.value === draft.type)?.label ?? t('Training');
    const title = draft.title.trim() || label;
    const weekly = isClassEvent({ type: draft.type }) && draft.weekdays.length > 0;
    if (weekly) {
      const existing = editingScheduleId ? schedules.find((entry) => entry.id === editingScheduleId) : undefined;
      onAddSchedule({
        id: existing?.id ?? uid('schedule'),
        title,
        type: classKindOf({ type: draft.type }),
        weekdays: [...draft.weekdays].sort((a, b) => a - b),
        start: draft.start || undefined,
        duration: Number(draft.duration) || 60,
        location: draft.location.trim() || undefined,
        coach: draft.type === 'class' ? draft.coach.trim() || undefined : undefined,
        note: draft.note.trim() || undefined,
        reminderMin: draft.reminderMin || undefined,
        shared: draft.shared,
        skipped: existing?.skipped,
        endsOn: draft.endsOn || undefined,
        paused: draft.paused ? true : undefined,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      });
      setEditorOpen(false);
      setNotice({
        tone: 'ok',
        text: t('{title} repeats every {days}. The calendar is filled in for the next 8 weeks.', {
          title,
          days: draft.weekdays.map((day) => WEEKDAY_NAMES[day - 1]).join(', '),
        }),
      });
      return;
    }
    onAdd({
      id: uid('event'),
      date: draft.date,
      title,
      type: draft.type,
      start: draft.start || undefined,
      duration: Number(draft.duration) || undefined,
      note: draft.note.trim() || undefined,
      location: draft.location.trim() || undefined,
      coach: draft.type === 'class' ? draft.coach.trim() || undefined : undefined,
      reminderMin: draft.reminderMin || undefined,
      shared: draft.shared,
    });
    setSelected(draft.date);
    const savedDate = dateFromKey(draft.date);
    setMonth(new Date(savedDate.getFullYear(), savedDate.getMonth(), 1));
    setEditorOpen(false);
    setNotice({ tone: 'ok', text: t('Added. Tap “I’m going” to tell your friends.') });
  };

  const applyImport = () => {
    const { drafts: parsed, skipped } = importingIcs
      ? parseIcsSchedules(importText)
      : parseTimetableReport(importText);
    if (!parsed.length) {
      setImportError(
        skipped.length
          ? `No classes found. Could not read “${skipped[0].slice(0, 60)}”. Add a day heading and a time, for example “Monday” then “18:00 Boxing class”.`
          : t('No classes found. Add a day heading and a time, for example “Monday” then “18:00 Boxing class”.'),
      );
      return;
    }
    const createdAt = new Date().toISOString();
    parsed.forEach((entry) => {
      onAddSchedule({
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
    setImportOpen(false);
    setImportText('');
    setImportError('');
    setNotice({
      tone: 'ok',
      text: [
        parsed.length === 1
          ? t('1 weekly habit added.')
          : t('{count} weekly habits added.', { count: parsed.length }),
        skipped.length === 0
          ? ''
          : skipped.length === 1
            ? t('1 line could not be read: “{line}”.', { line: skipped[0].slice(0, 60) })
            : t('{count} lines could not be read: “{line}”.', {
                count: skipped.length,
                line: skipped[0].slice(0, 60),
              }),
        t('Edit or remove them under Weekly schedule.'),
      ]
        .filter(Boolean)
        .join(' '),
    });
  };

  const askForNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      setNotifyPermission(await Notification.requestPermission());
    } catch {
      setNotifyPermission(Notification.permission);
    }
  };

  const share = async (event: CalendarEvent, status: ClassRsvp, attended: boolean) => {
    if (!social.configured || !social.session) return;
    if (event.shared === false) {
      if (social.session) void social.clearClassPlan(event.id);
      return;
    }
    const start = eventStartsAt(event) ?? new Date();
    const result = await social.setClassPlan({
      key: event.id,
      title: calendarEventTitle(event),
      kind: classKindOf(event),
      startsAt: start.toISOString(),
      location: event.location,
      status,
      attended,
      reminderMin: event.reminderMin,
    });
    if (!result.ok) {
      setShareWarning(result.message);
      return;
    }
    setShareWarning('');
    void loadFriends();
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

  const joinFriend = (plan: FriendClassPlan) => {
    const date = new Date(plan.startsAt);
    if (Number.isNaN(date.getTime())) return;
    const event: CalendarEvent = {
      id: uid('event'),
      date: dayKey(date),
      title: plan.title,
      type: plan.kind,
      start: timeFromIso(plan.startsAt),
      duration: 60,
      location: plan.location,
      rsvp: 'going',
      reminderMin: 60,
      shared: true,
    };
    onAdd(event);
    setSelected(event.date);
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setNotice({
      tone: 'ok',
      text: t('Added {name}’s {title}. You are marked going.', { name: plan.name, title: plan.title }),
    });
    void share(event, 'going', false);
  };

  return (
    <>
      {next && (
        <section className="card class-next-card">
          <div className="class-next-top">
            <div>
              <span className="eyebrow accent-text">
                {next.type === 'gym' ? t('Next gym session') : t('Next class')}
                {nextStart ? ` · ${countdownLabel(nextStart.getTime() - now.getTime())}` : ''}
              </span>
              <p className="display class-next-title">{calendarEventTitle(next)}</p>
            </div>
            <span className="chip chip-static">{classKindOf(next) === 'gym' ? t('Gym') : t('Class')}</span>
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
                  {t("I'm going")}
                </Chip>
                <Chip active={next.rsvp === 'not-going'} onClick={() => choose(next, 'not-going')}>
                  {t("I'm not coming")}
                </Chip>
              </div>
              {next.reminderMin ? (
                <div className="class-reminder-line">
                  <p className="tiny muted">
                    {t('You get a reminder {count} min before, with the place.', { count: next.reminderMin })}
                  </p>
                  {notifyPermission === 'default' && (
                    <button type="button" className="text-link" onClick={() => void askForNotifications()}>
                      {t("Turn on phone reminders")}
                    </button>
                  )}
                </div>
              ) : (
                <p className="tiny muted mt-8">{t('No reminder set. Open the entry to add one.')}</p>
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
              {t("Open that day")}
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
              {t("Add to phone calendar")}
            </button>
          </div>
        </section>
      )}

      <section className="card class-schedule-card">
        <SectionHead
          title={t('Weekly schedule')}
          action={t('Add weekly')}
          onAction={() => openSchedule()}
        />
        {sortedSchedules.length === 0 ? (
          <p className="small muted">{t("Boxing every Monday, gym every Tuesday — set it once and the calendar fills itself in. You can still add a one-off class from any day.")}</p>
        ) : (
          <div className="class-schedule-list">
            {sortedSchedules.map((schedule) => {
              const advice = skipAdvice(schedule);
              return (
              <div className={`class-schedule-row${schedule.paused ? ' is-paused' : ''}`} key={schedule.id}>
                <span className="class-schedule-days">
                  {schedule.weekdays.map((day) => (
                    <span className="class-day-pill" key={day}>
                      {WEEKDAY_NAMES[day - 1]}
                    </span>
                  ))}
                </span>
                <span className="list-main">
                  <span className="mini-title">{schedule.title}</span>
                  <span className="tiny muted block">
                    {[schedule.start ? classTimeLabel(schedule.start) : t('All day'), schedule.location, schedule.coach]
                      .filter(Boolean)
                      .join(' · ')}
                    {schedule.paused ? ' · paused' : ''}
                    {schedule.shared === false ? ' · private' : ''}
                    {schedule.endsOn
                      ? ` · until ${new Date(`${schedule.endsOn}T12:00:00`).toLocaleDateString(localeFor(), {
                          day: 'numeric',
                          month: 'short',
                        })}`
                      : ''}
                  </span>
                  {advice && (
                    <span className="tiny muted block class-schedule-hint">
                      Skipped {advice.skipped} of the last {advice.total}. Fewer days may stick better.
                    </span>
                  )}
                </span>
                <span className="class-schedule-actions">
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      onAddSchedule({ ...schedule, paused: !schedule.paused });
                      setNotice({
                        tone: 'ok',
                        text: schedule.paused
                          ? `${schedule.title} is running again.`
                          : `${schedule.title} is paused. Past check-ins stay where they are.`,
                      });
                    }}
                  >
                    {schedule.paused ? t('Resume') : t('Pause')}
                  </button>
                  <button type="button" className="text-link" onClick={() => openSchedule(schedule)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('Remove {title} schedule', { title: schedule.title })}
                    onClick={() => {
                      onRemoveSchedule(schedule.id);
                      setNotice({
                        tone: 'ok',
                        text: t('{title} removed from the weekly schedule.', { title: schedule.title }),
                      });
                    }}
                  >
                    <IconTrash size={14} />
                  </button>
                </span>
              </div>
              );
            })}
          </div>
        )}
        <div className="class-schedule-foot">
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setImportError('');
              setImportOpen(true);
            }}
          >
            <IconPlus size={13} /> {t('Import a timetable')}
          </button>
          <span className="tiny muted">{t('Fills the next 8 weeks. Past check-ins stay put.')}</span>
        </div>
      </section>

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
            aria-label={t('Previous month')}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            ‹
          </button>
          <div>
            <span className="eyebrow">{t('Training calendar')}</span>
            <h3 className="display calendar-month">
              {month.toLocaleDateString(localeFor(), { month: 'long', year: 'numeric' })}
            </h3>
          </div>
          <button
            type="button"
            className="calendar-nav"
            aria-label={t('Next month')}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            ›
          </button>
        </div>

        <div className="calendar-weekdays" aria-hidden>
          {WEEKDAY_NAMES.map((label) => (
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
            {t('Today')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openAdd()}>
            <IconPlus size={14} /> {t('Add class or gym')}
          </button>
        </div>
      </section>

      <section className="card calendar-day-card">
        <div className="calendar-day-head">
          <div>
            <span className="eyebrow">{dateFromKey(selected).toLocaleDateString(localeFor(), { weekday: 'long' })}</span>
            <h3 className="display calendar-day-title">
              {dateFromKey(selected).toLocaleDateString(localeFor(), { day: 'numeric', month: 'long' })}
            </h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openAdd()}>
            <IconPlus size={14} /> {t('Add')}
          </button>
        </div>

        {selectedEvents.length ? (
          <div className="calendar-events">
            {selectedEvents.map((event) => {
              const start = eventStartsAt(event);
              const started = !start || start.getTime() <= Date.now();
              const going = friendsAt(event, friends);
              const schedule = event.scheduleId
                ? schedules.find((entry) => entry.id === event.scheduleId)
                : undefined;
              return (
                <div key={event.id} className={`calendar-event is-${event.type}`}>
                  <div className="calendar-event-row">
                    <span className="calendar-event-time">{classTimeLabel(event.start)}</span>
                    <span className="calendar-event-main">
                      <span className="mini-title">
                        {calendarEventTitle(event)}
                        {schedule && <span className="calendar-repeat-tag">{t('weekly')}</span>}
                      </span>
                      <span className="tiny muted block">
                        {[
                          EVENT_TYPE_LABEL[event.type],
                          event.duration ? minutes(event.duration) : '',
                          event.coach ? t('Coach {name}', { name: event.coach }) : '',
                          event.note,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {event.location && (
                        <span className="tiny muted block">{t('At {place}', { place: event.location })}</span>
                      )}
                      {event.reminderMin ? (
                        <span className="tiny muted block">
                          {t('Reminder {count} min before', { count: event.reminderMin })}
                        </span>
                      ) : null}
                      {event.shared === false && <span className="tiny muted block">{t('Private — not shared with friends')}</span>}
                      {going.length > 0 && (
                        <span className="tiny muted block">
                          {going.map((friend) => friend.name).join(', ')} · {t('{count} going', { count: going.length })}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="icon-btn calendar-event-remove"
                      aria-label={`Remove ${calendarEventTitle(event)}`}
                      onClick={() => {
                        onRemove(event.id);
                        if (social.configured && social.session && event.shared !== false) {
                          void social.clearClassPlan(event.id);
                        }
                      }}
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>

                  {isClassEvent(event) && (
                    <div className="calendar-event-actions">
                      <div className="chip-wrap">
                        <Chip active={event.rsvp === 'going'} onClick={() => choose(event, 'going')}>
                          {t("I'm going")}
                        </Chip>
                        <Chip active={event.rsvp === 'not-going'} onClick={() => choose(event, 'not-going')}>
                          {t("I'm not coming")}
                        </Chip>
                      </div>
                      <div className="class-attendance">
                        {event.attendedAt ? (
                          <span className="chip chip-static is-accent">{attendanceLabel(event)}</span>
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
                          {t("Add to calendar")}
                        </button>
                      </div>
                      {social.configured && !social.session && (
                        <p className="tiny muted">{t('Sign in to your Circle to share your answer with friends.')}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="small muted calendar-empty">
            {t("Nothing on this day. Add a boxing class, a gym session, roadwork or anything else that shapes your week.")}
          </p>
        )}
      </section>

      <section className="card">
        <SectionHead
          title={t("Friends' plans")}
          action={social.configured ? t('Refresh') : undefined}
          onAction={() => void loadFriends()}
        />
        {social.classPlanIssue && (
          <p className="notice" role="status">
            {social.classPlanIssue}
          </p>
        )}
        {!social.configured ? (
          <p className="small muted">{t('Connect your Circle to see when your friends are training.')}</p>
        ) : friendsLoading && friendPlans.length === 0 ? (
          <p className="small muted">{t('Checking your Circle…')}</p>
        ) : friendPlans.length === 0 ? (
          <p className="small muted">
            {t("No shared plans yet. When a friend taps “I'm going” on a class or gym session, it shows up here.")}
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
                {plan.status === 'going' && !plan.attended && (
                  <button type="button" className="text-link friend-class-join" onClick={() => joinFriend(plan)}>
                    Join
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="tiny muted">
          {t("Only accepted friends see your answer, and only for the classes and gym sessions you choose to share.")}
        </p>
      </section>

      {upcoming.length > 0 && (
        <section className="card">
          <SectionHead title={t('Coming up')} />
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
                  <span className="tiny muted">{dateFromKey(date).toLocaleDateString(localeFor(), { month: 'short' })}</span>
                </span>
                <span className="list-main">
                  <span className="mini-title">{calendarEventTitle(event)}</span>
                  <span className="tiny muted block">
                    {classTimeLabel(event.start)}
                    {event.duration ? ` · ${minutes(event.duration)}` : ''}
                    {event.location ? ` · ${event.location}` : ''}
                  </span>
                  {isClassEvent(event) && event.rsvp && (
                    <span className="tiny muted block">
                      {event.attendedAt
                        ? attendanceLabel(event)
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
          <span className="mini-title">{t('Back to the week plan')}</span>
          <span className="tiny muted block">{t('Match your training days around the classes that are already fixed.')}</span>
        </span>
        <IconArrowRight size={16} />
      </button>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={draft.weekdays.length ? t('Weekly class or gym') : t('Add to calendar')}
        footer={
          <button type="button" className="btn btn-primary btn-block" onClick={save}>
            {draft.weekdays.length ? t('Save weekly schedule') : t('Save event')}
          </button>
        }
      >
        <div className="calendar-form">
          <span className="field-label">{t('What is it?')}</span>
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
            <span className="eyebrow">{draft.type === 'class' ? t('Class name') : t('Title')}</span>
            <input
              className="input"
              value={draft.title}
              placeholder={EVENT_TYPE_OPTIONS.find((option) => option.value === draft.type)?.label}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </label>

          {isClassEvent({ type: draft.type }) ? (
            <>
              <span className="field-label">{t('Repeat every week on')}</span>
              <div className="chip-wrap class-weekday-picker">
                {WEEKDAY_NAMES.map((label, index) => (
                  <Chip
                    key={label}
                    active={draft.weekdays.includes(index + 1)}
                    onClick={() => toggleWeekday(index + 1)}
                  >
                    {label}
                  </Chip>
                ))}
              </div>
              <p className="tiny muted">
                {draft.weekdays.length
                  ? t('Saved as a weekly habit: every matching day is filled in automatically.')
                  : t('Leave the days empty for a one-off entry.')}
              </p>
              {draft.weekdays.length > 0 && (
                <>
                  <label className="field">
                    <span className="eyebrow">{t('Last day (optional)')}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.endsOn}
                      min={draft.date}
                      onChange={(event) => setDraft({ ...draft, endsOn: event.target.value })}
                    />
                  </label>
                  <p className="tiny muted">
                    {t("Use it for a course or a term. Leave it empty for a habit that keeps going.")}
                  </p>
                  <Switch
                    label={t('Pause this habit')}
                    hint={t('Stops filling the calendar, without deleting anything you already logged')}
                    checked={draft.paused}
                    onChange={(v) => setDraft({ ...draft, paused: v })}
                  />
                </>
              )}
            </>
          ) : null}

          <div className="calendar-form-row">
            <label className="field">
              <span className="eyebrow">{draft.weekdays.length ? t('Starts') : t('Date')}</span>
              <input
                className="input"
                type="date"
                value={draft.date}
                onChange={(event) => setDraft({ ...draft, date: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="eyebrow">{t('Start')}</span>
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
              <span className="eyebrow">{t('Minutes')}</span>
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
              <span className="eyebrow">{t('Where')}</span>
              <input
                className="input"
                maxLength={120}
                placeholder={t('The Ring, 4th floor…')}
                value={draft.location}
                onChange={(event) => setDraft({ ...draft, location: event.target.value })}
              />
            </label>
          </div>
          {draft.type === 'class' && (
            <label className="field">
              <span className="eyebrow">{t('Coach')}</span>
              <input
                className="input"
                maxLength={60}
                placeholder={t('Who is running the class?')}
                value={draft.coach}
                onChange={(event) => setDraft({ ...draft, coach: event.target.value })}
              />
            </label>
          )}
          <label className="field">
            <span className="eyebrow">{t('Note')}</span>
            <input
              className="input"
              maxLength={120}
              placeholder={t('Pads and gloves, bring water…')}
              value={draft.note}
              onChange={(event) => setDraft({ ...draft, note: event.target.value })}
            />
          </label>
          <span className="field-label">{t('Remind me')}</span>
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
          {isClassEvent({ type: draft.type }) && (
            <label className="crew-toggle">
              <input
                type="checkbox"
                checked={draft.shared}
                onChange={(event) => setDraft({ ...draft, shared: event.target.checked })}
              />
              <span>{t('Share my answer with friends')}</span>
            </label>
          )}
          <p className="tiny muted">
            {draft.weekdays.length
              ? t('Changing this later updates the days it generates; check-ins you already logged stay in Progress.')
              : t('A one-off entry. Pick weekdays above if this happens every week.')}
          </p>
        </div>
      </Modal>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={t('Import a timetable')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={applyImport}>
              {t("Add weekly habits")}
            </button>
          </div>
        }
      >
        <p className="small muted">{t("Paste your gym's weekly timetable. A day heading followed by times becomes a weekly habit, so a Monday and Wednesday boxing class only needs typing once.")}</p>
        <p className="tiny muted mt-8">{t("A calendar file works too: open the .ics attachment your gym sent and paste its text here. Weekly repeats, times, places and end dates are read from it.")}</p>
        <label className="field mt-12">
          <span className="eyebrow">{t('Timetable')}</span>
          <textarea
            className="input class-import"
            rows={10}
            value={importText}
            placeholder={IMPORT_PLACEHOLDER}
            onChange={(event) => {
              setImportText(event.target.value);
              setImportError('');
            }}
          />
        </label>
        {importText.trim() && !importError && (
          <p className={importReport.skipped.length ? 'form-warning' : 'tiny muted'} role="status">
            {importReport.drafts.length
              ? `${importReport.drafts.length} habit${importReport.drafts.length === 1 ? '' : 's'} ready${importingIcs ? ' from the calendar file' : ''}.`
              : importingIcs
                ? t('No weekly events found in that calendar file.')
                : t('No timed lines yet.')}
            {importReport.skipped.length > 0 &&
              ` ${importReport.skipped.length} line${importReport.skipped.length === 1 ? '' : 's'} skipped: “${importReport.skipped[0].slice(0, 60)}”`}
          </p>
        )}
        {importError && <p className="form-error">{importError}</p>}
        <p className="tiny muted">
          {t("Times without am/pm are read as 24-hour. “Boxing” becomes a class, “gym” or “strength” becomes a gym session.")}
        </p>
      </Modal>
    </>
  );
}
