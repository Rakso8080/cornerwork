import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lightenPlan, readiness } from '../src/lib/readiness.ts';
import { parseResumeSnapshot } from '../src/lib/resume.ts';
import {
  attendanceInsight,
  classMinutes,
  classSessionRecord,
  classWhenLabel,
  dueClassReminder,
  friendsAt,
  nextClassEvent,
  pendingClassCheckin,
  xpForClass,
} from '../src/lib/classes.ts';
import { mergeScheduleCalendar, scheduleDates } from '../src/lib/schedule.ts';
import { parseTimetable } from '../src/lib/timetable.ts';
import type {
  AppState,
  CalendarEvent,
  Checkin,
  ClassSchedule,
  FriendClassPlan,
  SessionPlan,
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
