import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lightenPlan, readiness } from '../src/lib/readiness.ts';
import { parseResumeSnapshot } from '../src/lib/resume.ts';
import { xpFor } from '../src/lib/format.ts';
import { computeStats } from '../src/lib/stats.ts';
import {
  attendanceInsight,
  classMinutes,
  classSessionRecord,
  classWhenLabel,
  currentTrainingStatus,
  dueClassReminder,
  friendsAt,
  nextClassEvent,
  overlappingClass,
  pendingClassCheckin,
  xpForClass,
} from '../src/lib/classes.ts';
import { mergeScheduleCalendar, scheduleDates, skipAdvice } from '../src/lib/schedule.ts';
import { parseTimetable } from '../src/lib/timetable.ts';
import { parseIcsSchedules } from '../src/lib/ics.ts';
import type {
  AppState,
  CalendarEvent,
  Checkin,
  ClassSchedule,
  FriendClassPlan,
  SessionPlan,
  SessionRecord,
} from '../src/types.ts';

function plan(rounds: number): SessionPlan {
  const blocks = [{ kind: 'prepare' as const, seconds: 10, label: 'Get ready' }];
  for (let round = 1; round <= rounds; round += 1) {
    blocks.push({ kind: 'work' as const, seconds: 180, label: `Round ${round}`, round });
    if (round < rounds) blocks.push({ kind: 'rest' as const, seconds: 60, label: 'Rest' });
  }
  return {
    id: 'plan-1',
    title: 'Six rounds',
    type: 'boxing',
    level: 'Beginner',
    focus: 'Bag work',
    rounds,
    workSec: 180,
    restSec: 60,
    blocks,
    summary: 'Bag work',
  };
}

function checkin(energy: number, soreness: number): Checkin {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { date, energy, soreness, stress: 2 };
}

test('readiness asks for a check-in when there is none', () => {
  const result = readiness({ checkins: [] } as Pick<AppState, 'checkins'>);
  assert.equal(result.tone, 'steady');
  assert.match(result.label, /check-in/i);
});

test('readiness goes light on low energy', () => {
  const result = readiness({ checkins: [checkin(1, 1)] } as Pick<AppState, 'checkins'>);
  assert.equal(result.tone, 'light');
});

test('readiness goes light on high soreness', () => {
  const result = readiness({ checkins: [checkin(5, 5)] } as Pick<AppState, 'checkins'>);
  assert.equal(result.tone, 'light');
});

test('readiness is green with good energy and little soreness', () => {
  const result = readiness({ checkins: [checkin(5, 1)] } as Pick<AppState, 'checkins'>);
  assert.equal(result.tone, 'green');
});

test('lightenPlan drops one round and its rest', () => {
  const original = plan(6);
  const lighter = lightenPlan(original);
  const workBlocks = lighter.blocks.filter((block) => block.kind === 'work');
  assert.equal(lighter.rounds, 5);
  assert.equal(workBlocks.length, 5);
  assert.match(lighter.title, /lighter/);
  assert.notEqual(lighter.id, original.id);
});

test('lightenPlan leaves a one-round plan alone', () => {
  const single = plan(1);
  assert.equal(lightenPlan(single), single);
});

test('a stored resume snapshot is validated against the plan and age', () => {
  const now = Date.now();
  const raw = JSON.stringify({
    planId: 'plan-1',
    index: 3,
    remainingMs: 42000,
    elapsedMs: 900000,
    loggedSets: [[2, { name: 'Bench press', setIndex: 1, unit: 'kg', reps: 8 }]],
    savedAt: new Date(now - 60_000).toISOString(),
  });
  const parsed = parseResumeSnapshot(raw, 'plan-1', now);
  assert.ok(parsed);
  assert.equal(parsed.index, 3);
  assert.equal(parsed.remainingMs, 42000);
  assert.equal(parsed.loggedSets.length, 1);
  assert.equal(parseResumeSnapshot(raw, 'another-plan', now), null);
  assert.equal(parseResumeSnapshot(raw, 'plan-1', now + 13 * 60 * 60 * 1000), null);
});

test('an empty or broken snapshot is ignored', () => {
  assert.equal(parseResumeSnapshot(null, 'plan-1'), null);
  assert.equal(parseResumeSnapshot('not json', 'plan-1'), null);
  const empty = JSON.stringify({
    planId: 'plan-1',
    index: 0,
    remainingMs: 0,
    elapsedMs: 0,
    loggedSets: [],
    savedAt: new Date().toISOString(),
  });
  assert.equal(parseResumeSnapshot(empty, 'plan-1'), null);
});

function classEvent(patch: Partial<CalendarEvent> = {}): CalendarEvent {
  return { id: 'class-1', date: '2026-12-04', title: 'Boxing class', type: 'class', start: '18:00', duration: 60, ...patch };
}

test('attending a class earns XP and logs a real session', () => {
  const event = classEvent({ location: 'The Ring', coach: 'Mia' });
  assert.equal(classMinutes(event), 60);
  assert.equal(xpForClass(60), 110);
  const record = classSessionRecord(event, 'Beginner');
  assert.equal(record.type, 'boxing');
  assert.equal(record.durationSec, 3600);
  assert.equal(record.startedAt, new Date('2026-12-04T18:00:00').toISOString());
  assert.match(record.exercises[0], /Mia/);
  const gym = classSessionRecord(classEvent({ type: 'gym', duration: 45 }), 'Beginner');
  assert.equal(gym.type, 'strength');
  assert.equal(gym.durationSec, 2700);
});

test('the next class skips the ones you said no to and ones already attended', () => {
  const now = new Date('2026-12-04T12:00:00');
  const going = classEvent({ id: 'a', date: '2026-12-04', start: '18:00', rsvp: 'going' });
  const notGoing = classEvent({ id: 'b', date: '2026-12-05', start: '18:00', rsvp: 'not-going' });
  const attended = classEvent({ id: 'c', date: '2026-12-03', start: '18:00', attendedAt: '2026-12-03T19:00:00Z' });
  assert.equal(nextClassEvent([notGoing, attended, going], now)?.id, 'a');
});

test('a class reminder fires inside its window only', () => {
  const event = classEvent({ reminderMin: 60 });
  assert.equal(dueClassReminder([event], new Date('2026-12-04T17:30:00'))?.id, 'class-1');
  assert.equal(dueClassReminder([event], new Date('2026-12-04T16:30:00')), null);
  assert.equal(dueClassReminder([event], new Date('2026-12-04T18:05:00')), null);
  assert.equal(dueClassReminder([{ ...event, rsvp: 'not-going' }], new Date('2026-12-04T17:30:00')), null);
});

test('a running class becomes a training status', () => {
  const event = classEvent({ location: 'The Ring' });
  const now = new Date('2026-12-04T18:30:00');
  const status = currentTrainingStatus([event], now);
  assert.ok(status);
  assert.equal(status.eventId, 'class-1');
  assert.equal(status.label, 'Boxing class');
  // No coach and no schedule, so the place stays private.
  assert.equal(status.place, '');
  assert.equal(status.kind, 'class');
  const booked = currentTrainingStatus([classEvent({ coach: 'Mia', location: 'The Ring' })], now);
  assert.equal(booked?.label, 'Boxing class');
  assert.equal(booked?.place, 'The Ring');
  assert.equal(status.endsAt, new Date('2026-12-04T19:00:00').toISOString());
  // The start is included, the end is not.
  assert.equal(currentTrainingStatus([event], new Date('2026-12-04T18:00:00'))?.eventId, 'class-1');
  assert.equal(currentTrainingStatus([event], new Date('2026-12-04T19:00:00')), null);
  assert.equal(currentTrainingStatus([event], new Date('2026-12-04T17:59:00')), null);
});

test('a training status skips all-day, private, declined and non-class entries', () => {
  const now = new Date('2026-12-04T18:30:00');
  assert.equal(currentTrainingStatus([classEvent({ start: undefined })], now), null);
  assert.equal(currentTrainingStatus([classEvent({ shared: false })], now), null);
  assert.equal(currentTrainingStatus([classEvent({ rsvp: 'not-going' })], now), null);
  assert.equal(currentTrainingStatus([classEvent({ type: 'cardio' })], now), null);
});

test('the earliest running session wins when two overlap', () => {
  const now = new Date('2026-12-04T18:30:00');
  const gym = classEvent({ id: 'gym-1', title: 'Gym session', type: 'gym', start: '18:00' });
  const earlier = classEvent({ id: 'class-2', start: '17:30', duration: 90 });
  const status = currentTrainingStatus([gym, earlier], now);
  assert.equal(status?.eventId, 'class-2');
  assert.equal(status?.kind, 'class');
  assert.equal(status?.endsAt, new Date('2026-12-04T19:00:00').toISOString());
});

test('friends at the same session are matched by start and kind', () => {
  const start = new Date(2026, 11, 4, 18, 0);
  const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const event: CalendarEvent = {
    id: 'class-1',
    date,
    start: '18:00',
    title: 'Boxing class',
    type: 'class',
  };
  const friend: FriendClassPlan = {
    userId: 'u1',
    name: 'Maya',
    key: 'k',
    title: 'Boxing class',
    kind: 'class',
    startsAt: new Date(start.getTime() + 5 * 60000).toISOString(),
    status: 'going',
    attended: false,
  };
  assert.equal(friendsAt(event, [friend]).length, 1);
  assert.equal(friendsAt(event, [{ ...friend, status: 'not-going' }]).length, 0);
  assert.equal(friendsAt(event, [{ ...friend, kind: 'gym' }]).length, 0);
});

test('class labels read as today and tomorrow', () => {
  assert.match(classWhenLabel(classEvent({ date: '2026-12-04' }), new Date('2026-12-04T09:00:00')), /Today/);
  assert.match(classWhenLabel(classEvent({ date: '2026-12-05' }), new Date('2026-12-04T09:00:00')), /Tomorrow/);
});

function weeklySchedule(patch: Partial<ClassSchedule> = {}): ClassSchedule {
  return {
    id: 'schedule-1',
    title: 'Boxing class',
    type: 'class',
    weekdays: [1, 3],
    start: '18:00',
    duration: 60,
    reminderMin: 60,
    shared: true,
    createdAt: '2026-11-01T10:00:00.000Z',
    ...patch,
  };
}

test('a Monday and Wednesday habit fills only those days', () => {
  const dates = scheduleDates(weeklySchedule(), new Date(2026, 10, 30), 14);
  assert.deepEqual(dates, ['2026-11-30', '2026-12-02', '2026-12-07', '2026-12-09']);
});

test('generating the calendar from a weekly habit is idempotent', () => {
  const from = new Date(2026, 10, 30);
  const once = mergeScheduleCalendar([weeklySchedule()], [], from);
  assert.equal(once.length, 16);
  const twice = mergeScheduleCalendar([weeklySchedule()], once, from);
  assert.equal(twice.length, 16);
  assert.equal(twice, once);
  const skipped = mergeScheduleCalendar([weeklySchedule({ skipped: ['2026-12-02'] })], [], from);
  assert.equal(skipped.length, 15);
  assert.equal(skipped.some((event) => event.date === '2026-12-02'), false);
});

test('a pasted timetable becomes weekly habits', () => {
  const parsed = parseTimetable(
    'Monday & Wednesday\n18:00 Boxing class - The Ring\n\nTuesday and Friday\n07:00 Gym - Iron House 60 min',
  );
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0].weekdays, [1, 3]);
  assert.equal(parsed[0].start, '18:00');
  assert.equal(parsed[0].title, 'Boxing class');
  assert.equal(parsed[0].location, 'The Ring');
  assert.equal(parsed[1].type, 'gym');
  assert.equal(parsed[1].duration, 60);
  assert.equal(parsed[1].location, 'Iron House');
});

test('a class that just ended asks for a check-in once', () => {
  const now = new Date('2026-12-04T19:30:00');
  const event = classEvent({ date: '2026-12-04', start: '18:00', rsvp: 'going' });
  assert.equal(pendingClassCheckin([event], now)?.id, 'class-1');
  assert.equal(pendingClassCheckin([{ ...event, rsvp: 'not-going' }], now), null);
  assert.equal(pendingClassCheckin([{ ...event, attendedAt: '2026-12-04T19:00:00Z' }], now), null);
  assert.equal(pendingClassCheckin([{ ...event, checkinDismissed: true }], now), null);
  assert.equal(pendingClassCheckin([event], new Date('2026-12-06T19:30:00')), null);
});

test('attendance insight reports shows, rate and the weekly streak', () => {
  const now = new Date('2026-12-04T20:00:00');
  const events = [
    classEvent({
      id: 'a',
      date: '2026-12-02',
      rsvp: 'going',
      attendedAt: '2026-12-02T19:00:00Z',
      location: 'The Ring',
      coach: 'Mia',
    }),
    classEvent({ id: 'b', date: '2026-11-25', rsvp: 'going', attendedAt: '2026-11-25T19:00:00Z' }),
    classEvent({ id: 'c', date: '2026-12-03', rsvp: 'going' }),
  ];
  const insight = attendanceInsight(events, now);
  assert.equal(insight.attended, 2);
  assert.equal(insight.showRate, 67);
  assert.equal(insight.streakWeeks, 2);
  assert.equal(insight.topPlace, 'The Ring');
  assert.equal(insight.topCoach, 'Mia');
});

test('a weekly habit can pause or end on a date', () => {
  assert.deepEqual(scheduleDates(weeklySchedule({ endsOn: '2026-12-07' }), new Date(2026, 10, 30), 14), [
    '2026-11-30',
    '2026-12-02',
    '2026-12-07',
  ]);
  assert.deepEqual(scheduleDates(weeklySchedule({ paused: true }), new Date(2026, 10, 30), 14), []);
  assert.equal(mergeScheduleCalendar([weeklySchedule({ paused: true })], [], new Date(2026, 10, 30)).length, 0);
});

test('a habit skipped more than kept gets a gentler suggestion', () => {
  const hint = skipAdvice(
    weeklySchedule({
      skipped: ['2026-11-16', '2026-11-18', '2026-11-23', '2026-11-25'],
    }),
    new Date(2026, 11, 4),
  );
  assert.deepEqual(hint, { skipped: 4, total: 8 });
  assert.equal(skipAdvice(weeklySchedule({ skipped: ['2026-12-02'] }), new Date(2026, 11, 4)), null);
  assert.equal(skipAdvice(weeklySchedule(), new Date(2026, 11, 4)), null);
});

test('a logged session that overlaps a class marks it attended', () => {
  const event = classEvent({ date: '2026-12-04', start: '18:00', duration: 60 });
  const session = {
    startedAt: new Date('2026-12-04T18:05:00').toISOString(),
    endedAt: new Date('2026-12-04T18:55:00').toISOString(),
    durationSec: 3000,
  };
  assert.equal(overlappingClass(session, [event])?.id, 'class-1');
  assert.equal(
    overlappingClass(
      {
        startedAt: new Date('2026-12-04T17:40:00').toISOString(),
        endedAt: new Date('2026-12-04T18:05:00').toISOString(),
        durationSec: 1500,
      },
      [event],
    ),
    null,
  );
  assert.equal(
    overlappingClass(
      {
        startedAt: new Date('2026-12-04T19:30:00').toISOString(),
        endedAt: new Date('2026-12-04T20:10:00').toISOString(),
        durationSec: 2400,
      },
      [event],
    ),
    null,
  );
  assert.equal(overlappingClass(session, [{ ...event, rsvp: 'not-going' }]), null);
  assert.equal(overlappingClass(session, [{ ...event, attendedAt: '2026-12-04T19:00:00Z' }]), null);
});

test('a calendar file becomes weekly habits with times and an end date', () => {
  const report = parseIcsSchedules(
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Boxing class',
      'DTSTART;TZID=Europe/Oslo:20261202T180000',
      'DTEND;TZID=Europe/Oslo:20261202T193000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261216T235959Z',
      'LOCATION:The Ring',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Gym',
      'DTSTART:20261203T070000',
      'DURATION:PT45M',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n'),
  );
  assert.equal(report.drafts.length, 2);
  assert.deepEqual(report.drafts[0].weekdays, [1, 3]);
  assert.equal(report.drafts[0].start, '18:00');
  assert.equal(report.drafts[0].duration, 90);
  assert.equal(report.drafts[0].location, 'The Ring');
  assert.equal(report.drafts[0].endsOn, '2026-12-16');
  assert.equal(report.drafts[0].type, 'class');
  assert.equal(report.drafts[1].type, 'gym');
  assert.deepEqual(report.drafts[1].weekdays, [4]);
  assert.equal(report.drafts[1].duration, 45);
});

test('a longer, harder session earns more XP per minute', () => {
  assert.equal(xpFor(30, 0, 1), 65);
  assert.equal(xpFor(60, 0, 1), 110);
  assert.equal(xpFor(90, 0, 1), 200);
  assert.equal(xpFor(150, 0, 1), 425);
  // Three half-hours are still worth less than one 90-minute class.
  assert.ok(xpFor(90, 0, 1) > xpFor(30, 0, 1) * 3);
  assert.ok(xpFor(90, 0, 1) / 90 > xpFor(30, 0, 1) / 30);
  // Rounds and the session itself add on top of time.
  assert.ok(xpFor(60, 10, 1) > xpFor(60, 0, 1));
  assert.equal(xpForClass(90), 200);
});

test('stats add XP per session so a long session keeps its higher rate', () => {
  const record = (id: string, minutes: number) => ({
    id,
    planId: 'plan',
    title: 'Session',
    type: 'boxing' as const,
    startedAt: '2026-11-20T18:00:00.000Z',
    endedAt: '2026-11-20T19:00:00.000Z',
    durationSec: minutes * 60,
    rounds: 0,
    exercises: [],
  });
  const twoHoursInTwo = { sessions: [record('a', 60), record('b', 60)], calendar: [] } as unknown as AppState;
  const twoHoursAtOnce = { sessions: [record('c', 120)], calendar: [] } as unknown as AppState;
  assert.equal(computeStats(twoHoursInTwo).xp, xpFor(60, 0, 1) * 2);
  assert.ok(computeStats(twoHoursAtOnce).xp > computeStats(twoHoursInTwo).xp);
});

// The dictionary is keyed by the English source text, so every phrase a screen
// asks for is present by construction. These guards catch the rest: empty
// strings, and a Norwegian value that drops or renames a {placeholder}.
test('every Norwegian phrase is filled in and keeps its placeholders', async () => {
  const { NB } = await import('../src/lib/i18n-nb.ts');
  const table = NB as Record<string, string>;
  const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const [key, value] of Object.entries(table)) {
    assert.ok(value.trim().length > 0, `empty Norwegian for "${key}"`);
    assert.equal(holes(value), holes(key), `placeholder mismatch for "${key}"`);
  }
});

test('calorie estimate scales with minutes and weight and stays a rough figure', async () => {
  const { estimateKcal, REFERENCE_WEIGHT_KG } = await import('../src/lib/calories.ts');
  assert.equal(estimateKcal(0, 'boxing'), 0);
  assert.equal(estimateKcal(60, 'boxing'), Math.round(9.5 * REFERENCE_WEIGHT_KG));
  assert.equal(estimateKcal(30, 'boxing'), Math.round((9.5 * REFERENCE_WEIGHT_KG) / 2));
  assert.ok(estimateKcal(60, 'boxing', 100) > estimateKcal(60, 'boxing', 75));
  assert.ok(estimateKcal(60, 'recovery') < estimateKcal(60, 'conditioning'));
});

test('the monthly summary buckets sessions by calendar month and estimates calories', async () => {
  const { computeStats } = await import('../src/lib/stats.ts');
  const now = new Date();
  const inMonth = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth() + offset, 5, 18, 0, 0).toISOString();
  const session = (id: string, offset: number, minutes: number) => ({
    id,
    planId: 'plan',
    title: 'Session',
    type: 'boxing' as const,
    startedAt: inMonth(offset),
    endedAt: inMonth(offset),
    durationSec: minutes * 60,
    rounds: 4,
    exercises: [],
  });

  const empty = computeStats({ sessions: [], calendar: [] } as unknown as AppState);
  assert.equal(empty.monthly.length, 6);
  assert.equal(empty.thisMonth.sessions, 0);
  assert.equal(empty.thisMonth.kcal, 0);

  const stats = computeStats({
    sessions: [session('a', 0, 30), session('b', 0, 15), session('c', -1, 60)],
    calendar: [],
  } as unknown as AppState);
  assert.equal(stats.thisMonth.sessions, 2);
  assert.equal(stats.thisMonth.minutes, 45);
  assert.equal(stats.thisMonth.rounds, 8);
  assert.equal(stats.thisMonth.days, 1);
  assert.equal(stats.lastMonth.sessions, 1);
  assert.equal(stats.lastMonth.minutes, 60);
  assert.ok(stats.thisMonth.kcal > 0);
  assert.ok(stats.lastMonth.kcal > stats.thisMonth.kcal);
});

test('the calorie target follows Mifflin-St Jeor and the goal step', async () => {
  const { basalMetabolicRate, targetsFor } = await import('../src/lib/nutrition.ts');
  const base = {
    weightKg: 80,
    heightCm: 180,
    age: 30,
    sex: 'male' as const,
    activity: 'moderate' as const,
    goal: 'maintain' as const,
    rateKgPerWeek: 0,
    proteinGPerKg: 1.8,
  };
  const bmr = basalMetabolicRate(base, 80);
  assert.equal(bmr, 10 * 80 + 6.25 * 180 - 5 * 30 + 5);

  const maintain = targetsFor(base);
  assert.equal(maintain.maintenance, Math.round(bmr * 1.55));
  assert.equal(maintain.kcal, maintain.maintenance);
  assert.equal(maintain.protein, Math.round(80 * 1.8));
  assert.equal(maintain.estimated, false);

  assert.equal(targetsFor({ ...base, goal: 'lose' }).kcal, Math.max(1200, maintain.maintenance - 400));
  assert.equal(targetsFor({ ...base, goal: 'gain' }).kcal, maintain.maintenance + 300);
  assert.ok(targetsFor({ ...base, sex: 'female' }).maintenance < maintain.maintenance);

  // A very light athlete is never sent below the floor.
  const tiny = targetsFor({ ...base, weightKg: 45, heightCm: 150, age: 60, goal: 'lose' });
  assert.ok(tiny.kcal >= 1200);
  assert.equal(targetsFor({ ...base, weightKg: undefined }).estimated, true);
});

test('day totals, week average and an empty log stay free of NaN', async () => {
  const { dayTotals, totalsOf, weekNutrition } = await import('../src/lib/nutrition.ts');
  const { dayKey } = await import('../src/lib/format.ts');
  const now = new Date();
  const at = (daysAgo: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12, 0, 0).toISOString();
  const meal = (id: string, daysAgo: number, kcal: number, protein: number) => ({
    id,
    at: at(daysAgo),
    name: 'Test meal',
    kcal,
    protein,
    carbs: 0,
    fat: 0,
    source: 'manual' as const,
  });

  const meals = [meal('a', 0, 500, 30), meal('b', 0, 300, 10), meal('c', 3, 700, 40)];
  const today = dayTotals(meals, dayKey());
  assert.deepEqual([today.kcal, today.protein, today.count], [800, 40, 2]);
  assert.deepEqual(totalsOf([]), { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 });

  const week = weekNutrition(meals);
  assert.equal(week.daysLogged, 2);
  assert.equal(week.averageKcal, 750);
  assert.equal(week.averageProtein, 40);
  assert.equal(weekNutrition([]).averageKcal, 0);
});

test('AI meal answers are clamped and junk items dropped', async () => {
  const { sanitizeMealItems } = await import('../src/lib/nutrition.ts');
  const items = sanitizeMealItems([
    { name: 'Toast with cheese', kcal: 320, protein: 16, carbs: 30, fat: 14 },
    { name: 'Absurd portion', kcal: 90000, protein: -5, carbs: 5000, fat: 100000, grams: 99999 },
    { name: '', kcal: 200 },
    { name: 'Not a number', kcal: 'lots' },
    null,
    'nope',
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].kcal, 320);
  assert.equal(items[1].kcal, 3000);
  assert.equal(items[1].protein, 0);
  assert.equal(items[1].carbs, 400);
  assert.equal(items[1].fat, 400);
  assert.equal(items[1].grams, 2000);
  assert.deepEqual(sanitizeMealItems('nonsense'), []);
});

test('settings survive old saves, junk values and a half-typed colour', async () => {
  const { normalizeHex, resolveTheme, sanitizeHomeCards, sanitizeTimer, shiftAccent } = await import(
    '../src/lib/theme.ts'
  );
  assert.equal(normalizeHex('#FF3B23'), '#ff3b23');
  assert.equal(normalizeHex('f00'), '#ff0000');
  assert.equal(normalizeHex(' #0A0 '), '#00aa00');
  assert.equal(normalizeHex('#ff3b2'), null);
  assert.equal(normalizeHex('red'), null);
  assert.equal(normalizeHex(undefined), null);

  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');

  // A dark theme lifts the colour, a light theme deepens it.
  assert.notEqual(shiftAccent('#ff3b23', 'dark'), '#ff3b23');
  assert.notEqual(shiftAccent('#ff3b23', 'light'), '#ff3b23');

  // Only known Home blocks, always in the app's own order.
  assert.deepEqual(sanitizeHomeCards(['chat', 'bogus', 'food']), ['food', 'chat']);
  assert.deepEqual(sanitizeHomeCards('nope'), ['quick', 'food', 'classes', 'chat']);
  assert.deepEqual(sanitizeHomeCards([]), []);

  assert.deepEqual(sanitizeTimer({ rounds: 99, workSec: 5, restSec: -30 }), { rounds: 20, workSec: 30, restSec: 0 });
  assert.deepEqual(sanitizeTimer({ rounds: 5, workSec: 120, restSec: 30 }), { rounds: 5, workSec: 120, restSec: 30 });
  assert.deepEqual(sanitizeTimer({ rounds: 'x' }), { rounds: 3, workSec: 180, restSec: 60 });
});

test('weight and height convert without drifting', async () => {
  const { cmToFtIn, ftInToCm, kgToLb, lbToKg, weightFromUnit, weightInUnit } = await import(
    '../src/lib/nutrition.ts'
  );
  assert.equal(Math.round(kgToLb(75)), 165);
  assert.equal(Math.round(lbToKg(165)), 75);
  assert.equal(weightInUnit(75, 'kg'), 75);
  assert.equal(weightInUnit(75, 'lb'), 165);
  assert.equal(weightFromUnit(165, 'lb'), 74.8);
  assert.equal(weightFromUnit(82, 'kg'), 82);

  assert.deepEqual(cmToFtIn(178), { ft: 5, inch: 10 });
  assert.equal(ftInToCm(5, 10), 178);
  assert.equal(ftInToCm(cmToFtIn(183).ft, cmToFtIn(183).inch), 183);
});

test('a colour-scheme change repaints the app without a reload', async () => {
  const { applyAppearance, watchColorScheme } = await import('../src/lib/theme.ts');

  const props = new Map<string, string>();
  const root = {
    dataset: {} as Record<string, string | undefined>,
    style: {
      setProperty: (name: string, value: string) => props.set(name, value),
      removeProperty: (name: string) => props.delete(name),
    },
  };
  const meta = {
    content: '',
    setAttribute(_name: string, value: string) {
      meta.content = value;
    },
  };
  const settings = {
    theme: 'system' as const,
    accent: 'corner',
    accentHex: '#7B4DFF',
    textScale: 'large' as const,
    density: 'compact' as const,
    contrast: 'high' as const,
  };

  // A stand-in for MediaQueryList: matches flips, then the change event fires.
  let dark = true;
  class FakeMedia extends EventTarget {
    get matches() {
      return dark;
    }
  }
  const media = new FakeMedia();
  const doc = new EventTarget();

  const paint = () => applyAppearance(root, settings, media.matches, meta);
  let repaints = 0;
  const stop = watchColorScheme(media, doc, () => {
    repaints += 1;
    paint();
  });

  paint();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(meta.content, '#08090b');
  assert.equal(root.dataset.accent, 'custom');
  assert.equal(props.get('--accent-custom'), '#7b4dff');
  assert.equal(root.dataset.text, 'large');
  assert.equal(root.dataset.density, 'compact');
  assert.equal(root.dataset.contrast, 'high');
  const darkHot = props.get('--accent-custom-hot');

  // The OS flips to light: the listener repaints, nothing is reloaded.
  dark = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(repaints, 1);
  assert.equal(root.dataset.theme, 'light');
  assert.equal(meta.content, '#f3f3f1');
  assert.notEqual(props.get('--accent-custom-hot'), darkHot);

  // A flip that happened while the app was backgrounded is caught on return.
  dark = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(repaints, 2);
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(meta.content, '#08090b');

  // Once the setting leaves "system", the watcher is gone.
  stop();
  dark = false;
  media.dispatchEvent(new Event('change'));
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(root.dataset.theme, 'dark');

  // A preset clears the custom colour instead of leaving it behind.
  applyAppearance(root, { ...settings, accentHex: undefined }, true, meta);
  assert.equal(root.dataset.accent, 'corner');
  assert.equal(props.has('--accent-custom'), false);
  assert.equal(props.has('--accent-custom-hot'), false);
});

test('next load steps up only when every set cleared eight reps', async () => {
  const { platesPerSide, restSecondsFor, roundToStep, suggestNextLoad, warmupSets } = await import(
    '../src/lib/training.ts'
  );
  const session = (id: string, at: string, sets: { weight: number; reps: number; unit?: 'kg' | 'lb' }[]) =>
    ({
      id,
      title: 'Strength',
      type: 'strength',
      startedAt: at,
      durationSec: 1800,
      planId: 'p',
      xp: 0,
      sets: sets.map((set, index) => ({
        exerciseId: 'goblet-squat',
        name: 'Goblet squat',
        setIndex: index + 1,
        unit: set.unit ?? 'kg',
        weight: set.weight,
        reps: set.reps,
      })),
    }) as never;

  const easy = suggestNextLoad(
    [session('a', '2026-11-01T10:00:00.000Z', [{ weight: 60, reps: 8 }, { weight: 60, reps: 9 }])],
    'goblet-squat',
  );
  assert.deepEqual(easy && { weight: easy.weight, reason: easy.reason, unit: easy.unit }, {
    weight: 62.5,
    reason: 'progress',
    unit: 'kg',
  });

  const hard = suggestNextLoad(
    [session('b', '2026-11-01T10:00:00.000Z', [{ weight: 60, reps: 8 }, { weight: 60, reps: 5 }])],
    'goblet-squat',
  );
  assert.equal(hard?.reason, 'hold');
  assert.equal(hard?.weight, 60);

  // The newest session wins, and a skipped set is ignored.
  const mixed = suggestNextLoad(
    [
      session('old', '2026-10-01T10:00:00.000Z', [{ weight: 40, reps: 12 }]),
      session('new', '2026-11-01T10:00:00.000Z', [{ weight: 70, reps: 8 }]),
    ],
    'goblet-squat',
  );
  assert.equal(mixed?.from, 70);
  assert.equal(suggestNextLoad([], 'goblet-squat'), null);
  assert.equal(suggestNextLoad([session('c', '2026-11-01T10:00:00.000Z', [{ weight: 0, reps: 8 }])], 'goblet-squat'), null);

  assert.equal(roundToStep(61.2, 'kg'), 60);
  assert.equal(roundToStep(62.4, 'kg'), 62.5);
  assert.equal(roundToStep(103, 'lb'), 105);

  const plates = platesPerSide(100, 'kg');
  assert.equal(plates.bar, 20);
  assert.deepEqual(plates.perSide, [25, 15]);
  assert.equal(plates.left, 0);
  const odd = platesPerSide(101.5, 'kg');
  assert.ok(odd.left > 0);
  assert.equal(platesPerSide(45, 'lb').bar, 45);

  assert.deepEqual(warmupSets(100, 'kg'), [40, 60, 80]);
  assert.deepEqual(warmupSets(22.5, 'kg'), []);
  assert.equal(restSecondsFor('barbell-bench-press'), 120);
  assert.equal(restSecondsFor('bicep-curl'), 75);
  assert.equal(restSecondsFor(), 90);
});

test('body weight keeps one reading per day and reports the trend', async () => {
  const { latestWeight, sanitizeWeights, upsertWeight, weightChange, weightSeries } = await import(
    '../src/lib/weights.ts'
  );
  let list = upsertWeight([], '2026-11-01', 82.44);
  assert.deepEqual(list, [{ date: '2026-11-01', kg: 82.4 }]);
  list = upsertWeight(list, '2026-11-01', 81.9);
  assert.equal(list.length, 1);
  assert.equal(list[0].kg, 81.9);
  list = upsertWeight(list, '2026-10-30', 83);
  assert.deepEqual(list.map((entry) => entry.date), ['2026-10-30', '2026-11-01']);
  assert.equal(upsertWeight(list, '2026-11-02', 5).length, 2);
  assert.equal(upsertWeight(list, 'not-a-date', 80).length, 2);

  assert.deepEqual(
    sanitizeWeights([
      { date: '2026-11-01', kg: 80 },
      { date: '2026-11-01', kg: 79 },
      { date: 'x', kg: 80 },
      { date: '2026-11-03', kg: 'heavy' },
      null,
    ]),
    [{ date: '2026-11-01', kg: 79 }],
  );
  assert.deepEqual(sanitizeWeights('nope'), []);
  assert.equal(latestWeight(list)?.date, '2026-11-01');

  const recent = weightSeries(
    [
      { date: '2020-01-01', kg: 90 },
      { date: '2026-11-01', kg: 80 },
    ],
    90,
  );
  assert.deepEqual(recent.map((entry) => entry.date), ['2026-11-01']);
  assert.equal(weightSeries([{ date: '2026-11-01', kg: 80 }], 5).length, 0);
  assert.equal(weightChange([{ date: '2026-11-20', kg: 85 }, { date: '2026-12-01', kg: 81 }], 28), -4);
  // With only one reading inside the window it measures from the very first one.
  assert.equal(weightChange([{ date: '2026-11-20', kg: 85 }, { date: '2026-12-01', kg: 81 }], 5), -4);
  assert.equal(weightChange([{ date: '2026-12-01', kg: 81 }], 28), null);
  assert.equal(weightChange([], 28), null);
});

test('the AI ceiling rolls over at midnight', async () => {
  const { AI_DAILY_CAP, aiCallsLeft, consumeAiCall, rollUsage, todayKey } = await import('../src/lib/quota.ts');
  // The day is taken from the clock: a hardcoded date stops being "today"
  // after that date and would read as a rollover instead of the same day.
  const today = todayKey();
  assert.deepEqual(rollUsage({ day: '2026-01-01', count: 7 }, today), { day: today, count: 0 });
  assert.deepEqual(rollUsage(null, today), { day: today, count: 0 });
  assert.equal(aiCallsLeft(null), AI_DAILY_CAP);
  let usage = consumeAiCall({ day: today, count: 19 }, AI_DAILY_CAP);
  assert.equal(aiCallsLeft(usage), 0);
  usage = consumeAiCall(usage, AI_DAILY_CAP);
  assert.equal(usage.count, AI_DAILY_CAP);
});

test('a barcode answer becomes a meal-sized portion', async () => {
  const { isValidBarcode, mealFromOpenFoodFacts } = await import('../src/lib/food.ts');
  assert.equal(isValidBarcode('7038010000850'), true);
  assert.equal(isValidBarcode('123'), false);

  const food = mealFromOpenFoodFacts(
    {
      status: 1,
      product: {
        product_name: 'Skyr jordbær',
        serving_quantity: '150',
        nutriments: {
          'energy-kcal_100g': '63',
          proteins_100g: '11',
          carbohydrates_100g: '4',
          fat_100g: '0.2',
        },
      },
    },
    '7038010000850',
  );
  assert.deepEqual(food, {
    code: '7038010000850',
    name: 'Skyr jordbær',
    grams: 150,
    kcal: 95,
    protein: 16.5,
    carbs: 6,
    fat: 0.3,
  });

  assert.equal(mealFromOpenFoodFacts({ status: 0 }), null);
  assert.equal(mealFromOpenFoodFacts({ product: { product_name: 'X' } }), null);
  assert.equal(mealFromOpenFoodFacts(null), null);
});

test('saved meals round-trip through a favourite', async () => {
  const { favouriteFromMeal, mealFromFavourite, sanitizeFavourites } = await import('../src/lib/nutrition.ts');
  const meal = {
    id: 'm1',
    at: '2026-12-01T08:00:00.000Z',
    name: 'Cheese sandwich',
    grams: 120,
    kcal: 320,
    protein: 16,
    carbs: 30,
    fat: 14,
    source: 'manual' as const,
  };
  const favourite = favouriteFromMeal(meal);
  assert.equal(favourite.name, 'Cheese sandwich');
  assert.equal(favourite.kcal, 320);
  const back = mealFromFavourite(favourite, 'm2', '2026-12-02T08:00:00.000Z');
  assert.equal(back.kcal, 320);
  assert.equal(back.grams, 120);
  assert.equal(back.source, 'quick');
  assert.equal(back.id, 'm2');

  assert.deepEqual(sanitizeFavourites([{ name: '  ', kcal: 200 }, { name: 'Toast', kcal: 0 }]), []);
  const kept = sanitizeFavourites([
    { name: 'Toast', kcal: 200, protein: 6, carbs: 24, fat: 8 },
    { name: 'Toast', kcal: 200, protein: 6, carbs: 24, fat: 8 },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].name, 'Toast');
});

test('Persian covers every phrase and keeps the placeholders', async () => {
  const { FA } = await import('../src/lib/i18n-fa.ts');
  const { NB } = await import('../src/lib/i18n-nb.ts');
  const table = FA as Record<string, string>;
  const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',');
  const missing = Object.keys(NB).filter((key) => !(key in table));
  assert.deepEqual(missing, [], `missing Persian for ${missing.slice(0, 5).join(', ')}`);
  for (const [key, value] of Object.entries(table)) {
    assert.ok(value.trim().length > 0, `empty Persian for "${key}"`);
    assert.equal(holes(value), holes(key), `placeholder mismatch for "${key}"`);
  }
  // No stray keys: types catch them, but a typo in the table would still be dead weight.
  const unknown = Object.keys(table).filter((key) => !(key in NB));
  assert.deepEqual(unknown, []);
});

test('the language can be switched to Persian and back', async () => {
  const { dirFor, isRtl, setLang, t, tr, localeFor, speechLang } = await import('../src/lib/i18n.ts');
  setLang('fa');
  assert.equal(isRtl(), true);
  assert.equal(dirFor(), 'rtl');
  assert.equal(localeFor(), 'fa-IR');
  assert.equal(speechLang(), 'fa-IR');
  assert.equal(t('Home'), 'خانه');
  assert.equal(t('Level {index} · {name}', { index: 2, name: 'قدرت' }), 'سطح 2 · قدرت');
  // A runtime string that is not in the table still comes back unchanged.
  assert.equal(tr('Goblet squat'), 'Goblet squat');
  setLang('nb');
  assert.equal(dirFor(), 'ltr');
  assert.equal(t('Home'), 'Hjem');
  setLang('en');
  assert.equal(t('Home'), 'Home');
});

test('Persian text is understood by the local plan reader', async () => {
  const { normalizePlanText, parsePlanText } = await import('../src/lib/parse-plan.ts');
  assert.equal(
    normalizePlanText('اسکات ۴ ست ۱۲ تکرار استراحت ۹۰ ثانیه'),
    'اسکات 4 sets 12 reps rest 90 s',
  );
  const workouts = parsePlanText('روز اول\nاسکات ۴ ست ۱۲ تکرار استراحت ۹۰ ثانیه\nپرس سینه ۳×۸ استراحت ۲ دقیقه');
  assert.equal(workouts.length, 1);
  assert.equal(workouts[0].name, 'روز اول');
  const [squat, bench] = workouts[0].blocks;
  assert.equal(squat.label, 'اسکات');
  assert.equal(squat.sets, 4);
  assert.equal(squat.reps, '12');
  assert.equal(squat.restSec, 90);
  assert.equal(bench.label, 'پرس سینه');
  assert.equal(bench.sets, 3);
  assert.equal(bench.reps, '8');
  assert.equal(bench.restSec, 120);
});

test('the Persian request actually reaches the coach and the plan writer', async () => {
  const { languageInstruction, planRequest } = await import('../src/lib/ai.ts');
  const persian = languageInstruction('fa');
  assert.match(persian, /Persian \(Farsi\)/);
  assert.match(persian, /right to left/);
  assert.notEqual(persian, languageInstruction('en'));
  assert.notEqual(persian, languageInstruction('nb'));

  const messages = planRequest('سه راند کیسه، هر راند سه دقیقه', {
    level: 'Beginner',
    equipment: ['none'],
    goal: 'Boxing technique',
    limitations: '',
    minutes: 30,
  }, 'fa');
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /Persian \(Farsi\)/);
  assert.match(messages[0].content, /right to left/);
  // The athlete's own words are passed through untouched, not transliterated.
  assert.match(messages[1].content, /سه راند کیسه، هر راند سه دقیقه/);

  const english = planRequest('three bag rounds', {
    level: 'Beginner',
    equipment: ['none'],
    goal: 'Boxing technique',
    limitations: '',
    minutes: 30,
  }, 'en');
  assert.doesNotMatch(english[0].content, /Answer in Persian/);
});

test('AI errors are shown in the selected language', async () => {
  const { setLang, t } = await import('../src/lib/i18n.ts');
  setLang('fa');
  assert.equal(t('The AI request failed.'), 'درخواست هوش مصنوعی شکست خورد.');
  assert.equal(t('{count} min', { count: 45 }), '45 دقیقه');
  setLang('nb');
  assert.equal(t('The AI request failed.'), 'AI-forespørselen feilet.');
  assert.equal(t('{count} min', { count: 45 }), '45 min');
  setLang('en');
});

test('Persian input matches regardless of Arabic letter forms and digits', async () => {
  const { foldText, matchesText } = await import('../src/lib/search.ts');
  // Arabic yeh/kaf typed on an Arabic keyboard must find the Persian spelling.
  assert.equal(foldText('کیک'), foldText('كيك'));
  assert.equal(foldText('می‌روم'), foldText('میروم'));
  assert.equal(foldText('تمرین ۳'), 'تمرین 3');
  assert.equal(foldText('آرام'), foldText('ارام'));
  assert.ok(matchesText('Technique library', 'LIBRARY'));
  assert.ok(matchesText('Boxing technique', 'تکنیک') === false);
  assert.ok(matchesText('جَب', 'جب'));
  assert.ok(matchesText(undefined, '') === true);
  assert.ok(matchesText(undefined, 'jab') === false);
});

test('the interface layer holds no hardcoded English labels', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  // Authored training content (punch names, SQL file names in setup notes) and
  // TypeScript generics are allowed to stay English on purpose.
  const allowed = new Set([
    'jab', 'cross', 'lead hook', 'rear hook', 'lead uppercut', 'rear uppercut',
    'Promise', 'supabase/social.sql', 'supabase/chat.sql', 'CORNERWORK', 'CORNER', 'WORK',
  ]);
  const pattern = />\s*([A-Za-z][A-Za-z0-9 .,!?'’&/+%:–—-]{2,})\s*</g;
  const offenders: string[] = [];
  for (const dir of ['src/screens', 'src/components']) {
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.tsx')) continue;
      const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n');
      lines.forEach((line, index) => {
        pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(line))) {
          const label = match[1].trim();
          if (allowed.has(label)) continue;
          offenders.push(`${dir}/${file}:${index + 1} "${label}"`);
        }
      });
    }
  }
  assert.deepEqual(offenders, [], `Wrap these in t():\n${offenders.join('\n')}`);
});

test('returning to the window re-reads the system theme', async () => {
  const { watchColorScheme } = await import('../src/lib/theme.ts');
  let dark = false;
  class FakeMedia extends EventTarget {
    get matches() {
      return dark;
    }
  }
  const media = new FakeMedia();
  const doc = new EventTarget();
  const win = new EventTarget();

  let paints = 0;
  const stop = watchColorScheme(media, doc, () => {
    paints += 1;
  }, [win]);

  // Some platforms flip the theme without a media-query event; focus catches up.
  dark = true;
  win.dispatchEvent(new Event('focus'));
  assert.equal(paints, 1);

  stop();
  win.dispatchEvent(new Event('focus'));
  media.dispatchEvent(new Event('change'));
  assert.equal(paints, 1);
});

function restDayState(patch: Partial<AppState>): AppState {
  return {
    sessions: [],
    calendar: [],
    checkins: [],
    meals: [],
    weights: [],
    measurements: [],
    ...patch,
  } as unknown as AppState;
}

function sessionOn(date: Date, extra: Partial<import('../src/types.ts').SessionRecord> = {}) {
  const day = new Date(date);
  day.setHours(12, 0, 0, 0);
  return {
    id: `s-${day.getTime()}`,
    planId: 'manual',
    title: 'Session',
    type: 'boxing' as const,
    startedAt: day.toISOString(),
    endedAt: new Date(day.getTime() + 30 * 60_000).toISOString(),
    durationSec: 1800,
    rounds: 3,
    exercises: [],
    level: 'Beginner' as const,
    ...extra,
  };
}

test('a planned rest day keeps the streak alive without adding to it', () => {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const gap = new Date(today);
  gap.setDate(gap.getDate() - 1);
  const earlier = new Date(today);
  earlier.setDate(earlier.getDate() - 2);
  const restWeekday = (gap.getDay() + 6) % 7;
  const weekPlan = {
    id: 'week-1',
    createdAt: new Date(today.getTime() - 10 * 86_400_000).toISOString(),
    goal: 'All-round' as const,
    level: 'Beginner' as const,
    minutes: 30,
    days: [],
    schedule: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      type: weekday === restWeekday ? ('rest' as const) : ('boxing' as const),
      title: 'Day',
      detail: '',
      focus: '',
      minutes: 30,
    })),
    note: '',
  };
  const sessions = [sessionOn(today), sessionOn(earlier)];
  const withoutPlan = computeStats(restDayState({ sessions }));
  const withPlan = computeStats(restDayState({ sessions, weekPlan }));
  assert.equal(withoutPlan.streak, 1);
  assert.equal(withPlan.streak, 2);
  assert.equal(withPlan.longestStreak, 2);
});

test('a hand-logged session counts and keeps the sparring partner', async () => {
  const { manualSessionRecord } = await import('../src/lib/manualSession.ts');
  const record = manualSessionRecord(
    { type: 'sparring', date: '2026-12-01', minutes: 40, rounds: 6, partner: '  Maya  ', notes: ' worked the jab ' },
    'Intermediate',
  );
  assert.ok(record);
  assert.equal(record.type, 'sparring');
  assert.equal(record.durationSec, 2400);
  assert.equal(record.partner, 'Maya');
  assert.equal(record.rounds, 6);
  assert.equal(record.source, 'manual');
  assert.equal(manualSessionRecord({ type: 'boxing', date: '2026-12-01', minutes: 0, rounds: 0 }, 'Beginner'), null);
});

test('CSV export quotes commas and quotes and starts with a header', async () => {
  const { csvCell, sessionsCsv } = await import('../src/lib/csv.ts');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  const csv = sessionsCsv([
    sessionOn(new Date('2026-12-01T12:00:00'), { partner: 'Maya, "the wall"', notes: 'good' }),
  ]);
  const [head, row] = csv.split('\n');
  assert.match(head, /^date,time,title,type,minutes,rounds/);
  assert.ok(row.includes('"Maya, ""the wall"""'));
});

test('measurements merge by day and report change over time', async () => {
  const { latestMeasurement, measurementChange, sanitizeMeasurements, upsertMeasurement } = await import(
    '../src/lib/measurements.ts'
  );
  let list = upsertMeasurement([], '2026-11-01', { waist: 82, chest: 102 });
  list = upsertMeasurement(list, '2026-11-29', { waist: 80 });
  assert.equal(list.length, 2);
  assert.equal(latestMeasurement(list)?.waist, 80);
  assert.equal(measurementChange(list, 'waist'), -2);
  assert.equal(upsertMeasurement(list, '2026-11-29', { waist: null }).length, 1);
  assert.equal(sanitizeMeasurements([{ id: 'x', date: '2026-11-01', waist: 999 }]).length, 0);
});

test('the daily nudge fires only in its window on chosen days', async () => {
  const { reminderDue, sanitizeReminder } = await import('../src/lib/reminders.ts');
  const monday = new Date('2026-11-30T18:10:00');
  const reminder = { enabled: true, days: [0], time: '18:00' };
  assert.equal(reminderDue(reminder, monday), true);
  assert.equal(reminderDue({ ...reminder, enabled: false }, monday), false);
  assert.equal(reminderDue({ ...reminder, days: [1] }, monday), false);
  assert.equal(reminderDue(reminder, new Date('2026-11-30T19:00:00')), false);
  assert.deepEqual(sanitizeReminder({ enabled: 'yes', days: [9, 2], time: '25:00' }), {
    enabled: false,
    days: [2],
    time: '18:00',
  });
});

test('the nudge is silent once a session is logged or the window has passed', async () => {
  const { shouldRemind } = await import('../src/lib/reminders.ts');
  const reminder = { enabled: true, days: [0], time: '18:00' };
  const due = new Date('2026-11-30T18:10:00');
  assert.equal(shouldRemind(reminder, [], due), true);
  assert.equal(
    shouldRemind(reminder, [{ startedAt: new Date('2026-11-30T08:00:00').toISOString() }], due),
    false,
  );
  assert.equal(shouldRemind(reminder, [], new Date('2026-11-30T18:45:00')), false);
  assert.equal(shouldRemind({ ...reminder, days: [1] }, [], due), false);
});

test('CSV keeps a newline, comma and quote inside one quoted cell', async () => {
  const { sessionsCsv } = await import('../src/lib/csv.ts');
  const csv = sessionsCsv([
    sessionOn(new Date('2026-12-01T12:00:00'), { notes: 'Line one, "quoted"\nline two' }),
  ]);
  assert.ok(csv.includes('"Line one, ""quoted""\nline two"'));
  // The record still round-trips as one logical row when parsed as RFC 4180.
  const rows: string[][] = [];
  let cell = '';
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"' && csv[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  row.push(cell);
  rows.push(row);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][10], 'Line one, "quoted"\nline two');
});

test('a Circle sign-in that needs email confirmation says what to do', async () => {
  const { friendlyError } = await import('../src/lib/socialMaps.ts');
  const message = friendlyError({ message: 'Email not confirmed' });
  assert.match(message, /confirm your email first/i);
  assert.match(message, /Resend email/);
  assert.match(friendlyError({ message: 'email_not_confirmed' }), /confirm your email first/i);
  assert.equal(friendlyError({ message: 'Something else broke' }), 'Something else broke');
});

test('monthly and yearly ranges cover the right days and step back', async () => {
  const { periodRange, previousPeriod } = await import('../src/lib/periods.ts');
  const month = periodRange('month', new Date(2026, 11, 15));
  assert.equal(month.start, '2026-12-01');
  assert.equal(month.end, '2027-01-01');
  const year = periodRange('year', new Date(2026, 11, 15));
  assert.equal(year.start, '2026-01-01');
  assert.equal(year.end, '2027-01-01');
  assert.equal(previousPeriod(month).start, '2026-11-01');
  assert.equal(previousPeriod(year).start, '2025-01-01');
});

test('a monthly or yearly recap totals, compares and reads body change', async () => {
  const { bodyChangeWithin, goalPercent, periodGoal, periodRange, periodRecap, periodRecapText, periodTotals } =
    await import('../src/lib/periods.ts');
  const at = (day: string) => new Date(`${day}T18:00:00`).toISOString();
  const session = (id: string, day: string, minutes: number, rounds = 0) => ({
    id,
    planId: 'plan',
    title: 'Session',
    type: 'boxing' as const,
    startedAt: at(day),
    endedAt: at(day),
    durationSec: minutes * 60,
    rounds,
    exercises: [],
  });
  const sessions = [
    session('a', '2026-12-02', 30, 3),
    session('b', '2026-12-15', 60, 6),
    session('c', '2026-11-10', 45),
    session('d', '2025-12-02', 20),
  ];
  const month = periodRange('month', new Date(2026, 11, 15));
  const totals = periodTotals(sessions as never, month);
  assert.deepEqual(
    { sessions: totals.sessions, minutes: totals.minutes, rounds: totals.rounds, days: totals.days },
    { sessions: 2, minutes: 90, rounds: 9, days: 2 },
  );
  assert.ok(totals.kcal > 0);
  assert.equal(periodTotals(sessions as never, periodRange('year', new Date(2026, 5, 1))).sessions, 3);

  const weights = [
    { date: '2026-12-03', kg: 80 },
    { date: '2026-12-20', kg: 78.8 },
    { date: '2026-11-01', kg: 85 },
  ];
  const measurements = [
    { id: 'm1', date: '2026-12-01', waist: 82 },
    { id: 'm2', date: '2026-12-28', waist: 80 },
  ];
  const recap = periodRecap('month', new Date(2026, 11, 15), sessions as never, weights, measurements);
  assert.equal(recap.previousTotals.sessions, 1);
  assert.equal(recap.sessionsChange, 100);
  // 90 minutes now against 45 in the previous month.
  assert.equal(recap.minutesChange, 100);
  assert.equal(recap.body.weightKg, -1.2);
  assert.equal(recap.body.waistCm, -2);
  // One reading is a start, not a trend.
  assert.equal(bodyChangeWithin(month, [{ date: '2026-12-03', kg: 80 }], []).weightKg, null);
  assert.equal(bodyChangeWithin(month, [], []).waistCm, null);

  const goals = {
    weeklyDays: 3,
    weeklyMinutes: 90,
    weeklyRounds: 20,
    monthlySessions: 12,
    monthlyMinutes: 360,
    yearlySessions: 144,
    yearlyMinutes: 4320,
  };
  assert.deepEqual(periodGoal('year', goals), { sessions: 144, minutes: 4320 });
  assert.deepEqual(periodGoal('month', goals), { sessions: 12, minutes: 360 });
  assert.equal(goalPercent(6, 12), 50);
  assert.equal(goalPercent(30, 12), 100);
  assert.equal(goalPercent(0, 0), 0);

  const text = periodRecapText(recap, periodGoal('month', goals), 'kg');
  assert.ok(text.includes(recap.range.label));
  assert.match(text, /2/);
  assert.match(text, /90/);
  assert.match(text, /Weight change: -1.2 kg/);
  // The copied body change follows the athlete's weight unit.
  assert.match(periodRecapText(recap, periodGoal('month', goals), 'lb'), /Weight change: -3 lb/);

  // A period with nothing in it, and nothing before it, has no delta at all.
  const empty = periodRecap('month', new Date(2026, 1, 10), [], [], []);
  assert.deepEqual(empty.totals, { sessions: 0, minutes: 0, rounds: 0, days: 0, kcal: 0 });
  assert.equal(empty.sessionsChange, null);
  assert.equal(empty.minutesChange, null);
  assert.equal(empty.body.weightKg, null);
  assert.equal(empty.body.waistCm, null);
});

test('the working weight is offered, recorded, recapped and repeatable', async () => {
  const { lastWorkingWeight, periodWorkingWeight } = await import('../src/lib/workload.ts');
  const { lastRepeatable, repeatPlan } = await import('../src/lib/repeat.ts');
  const { periodGoal, periodPace, periodRange, periodRecap, periodRecapText } = await import(
    '../src/lib/periods.ts'
  );
  const { weekDots } = await import('../src/lib/stats.ts');

  const at = (day: string) => new Date(`${day}T18:00:00`).toISOString();
  const session = (
    id: string,
    day: string,
    type: SessionRecord['type'],
    rounds: number,
    workSec = 180,
    workWeightKg?: number,
  ): SessionRecord => ({
    id,
    planId: 'plan',
    title: id,
    type,
    startedAt: at(day),
    endedAt: at(day),
    durationSec: rounds * (workSec + 60),
    rounds,
    workSec,
    exercises: [],
    level: 'Beginner',
    ...(workWeightKg ? { workWeightKg } : {}),
  });

  const sessions: SessionRecord[] = [
    session('bag-dec-20', '2026-12-20', 'boxing', 5, 180, 24),
    session('bag-dec-05', '2026-12-05', 'boxing', 3, 180, 20),
    session('engine-dec-25', '2026-12-25', 'conditioning', 8, 120, 30),
    session('iron-dec-10', '2026-12-10', 'strength', 0),
    session('bag-nov-28', '2026-11-28', 'boxing', 3, 180, 18),
  ];

  // The same type wins over a newer session of another type, so strength days
  // never inherit the bag weight.
  assert.equal(lastWorkingWeight(sessions, 'boxing')?.kg, 24);
  assert.equal(lastWorkingWeight(sessions, 'boxing')?.title, 'bag-dec-20');
  assert.equal(lastWorkingWeight(sessions)?.kg, 30);
  assert.equal(lastWorkingWeight([], 'boxing'), null);

  assert.deepEqual(periodWorkingWeight(sessions, { start: '2026-12-01', end: '2027-01-01' }), {
    sessions: 3,
    avgKg: 24.7,
    maxKg: 30,
  });
  assert.deepEqual(periodWorkingWeight(sessions, { start: '2026-12-25', end: '2026-12-26' }), {
    sessions: 1,
    avgKg: 30,
    maxKg: 30,
  });
  assert.deepEqual(periodWorkingWeight(sessions, { start: '2024-01-01', end: '2024-02-01' }), {
    sessions: 0,
    avgKg: null,
    maxKg: null,
  });

  const goals = {
    weeklyDays: 3,
    weeklyMinutes: 90,
    weeklyRounds: 20,
    monthlySessions: 12,
    monthlyMinutes: 360,
    yearlySessions: 144,
    yearlyMinutes: 4320,
  };
  const month = periodRange('month', new Date(2026, 11, 15));
  const recap = periodRecap('month', new Date(2026, 11, 15), sessions, [], []);
  assert.equal(recap.load.sessions, 3);
  assert.match(
    periodRecapText(recap, periodGoal('month', goals), 'kg'),
    /Working weight: 24\.7 kg average · 30 kg best/,
  );
  assert.match(
    periodRecapText(recap, periodGoal('month', goals), 'lb'),
    /Working weight: 54 lb average · 66 lb best/,
  );

  // Halfway through December the goal expects six of twelve sessions.
  assert.deepEqual(periodPace(month, 6, 12, new Date(2026, 11, 16)), { done: 6, expected: 6, ahead: true });
  assert.equal(periodPace(month, 2, 12, new Date(2026, 11, 16))?.ahead, false);
  assert.equal(periodPace(month, 0, 0), null);

  const repeat = repeatPlan(sessions[0]);
  assert.ok(repeat);
  assert.equal(repeat.rounds, 5);
  assert.equal(repeat.blocks.filter((block) => block.kind === 'work').length, 5);
  assert.equal(repeat.blocks.reduce((total, block) => total + block.seconds, 0), 8 + 5 * 180 + 4 * 60);
  assert.equal(repeatPlan(sessions[3]), null);
  assert.equal(lastRepeatable(sessions)?.id, 'engine-dec-25');

  const week = weekDots(sessions, new Date(2026, 11, 7));
  assert.equal(week.length, 7);
  assert.equal(week[0].date, '2026-12-07');
  assert.equal(week[0].trained, false);
  assert.equal(week[3].date, '2026-12-10');
  assert.equal(week[3].trained, true);

  const now = Date.now();
  const resumed = parseResumeSnapshot(
    JSON.stringify({
      planId: 'p',
      index: 2,
      remainingMs: 1000,
      elapsedMs: 5000,
      loggedSets: [],
      workWeightKg: 24,
      savedAt: new Date(now).toISOString(),
    }),
    'p',
    now,
  );
  assert.equal(resumed?.workWeightKg, 24);
});
