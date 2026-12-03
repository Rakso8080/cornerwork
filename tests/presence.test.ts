import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentTrainingStatus, presenceLabelFor } from '../src/lib/classes.ts';
import {
  friendsTrainingNow,
  presenceKey,
  presenceSyncAction,
  publishPresenceStatus,
} from '../src/lib/presenceSync.ts';
import {
  dropOrphanMealPhotos,
  importPhotoBackup,
  mealPhotoToKeep,
  orphanMealPhotos,
  photoBackupJson,
  readPhotoBackup,
} from '../src/lib/photos.ts';
import type { CalendarEvent, CircleProfile, GymPresence, ProgressPhoto } from '../src/types.ts';

function classEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'class-1',
    date: '2026-12-04',
    start: '18:00',
    duration: 60,
    title: 'Boxing class',
    type: 'class',
    location: 'The Ring',
    ...overrides,
  };
}

function manual(until: string): GymPresence {
  return { userId: 'me', gym: 'The gym', until, source: 'manual' };
}

const now = new Date('2026-12-04T18:30:00');

test('a running class publishes with the minutes it has left', () => {
  const action = presenceSyncAction({ calendar: [classEvent()], mine: null, publishedKey: null, now });
  assert.equal(action.type, 'publish');
  if (action.type !== 'publish') return;
  assert.equal(action.minutes, 30);
  assert.equal(action.status.label, 'Boxing class');
  assert.equal(action.key, presenceKey(action.status));
});

test('the same class is not published twice', () => {
  const first = presenceSyncAction({ calendar: [classEvent()], mine: null, publishedKey: null, now });
  assert.equal(first.type, 'publish');
  if (first.type !== 'publish') return;
  assert.equal(
    presenceSyncAction({ calendar: [classEvent()], mine: null, publishedKey: first.key, now }).type,
    'none',
  );
});

test('a live manual check-in wins, an expired one does not', () => {
  const live = manual(new Date('2026-12-04T19:30:00').toISOString());
  assert.equal(
    presenceSyncAction({ calendar: [classEvent()], mine: live, publishedKey: null, now }).type,
    'none',
  );
  const expired = manual(new Date('2026-12-04T18:10:00').toISOString());
  assert.equal(
    presenceSyncAction({ calendar: [classEvent()], mine: expired, publishedKey: null, now }).type,
    'publish',
  );
});

test('only a calendar row is cleared when the class ends', () => {
  const calendarRow: GymPresence = { userId: 'me', gym: '', until: '', source: 'calendar' };
  assert.equal(
    presenceSyncAction({ calendar: [], mine: calendarRow, publishedKey: null, now }).type,
    'clear',
  );
  assert.equal(
    presenceSyncAction({ calendar: [], mine: manual(new Date('2026-12-04T19:30:00').toISOString()), publishedKey: null, now }).type,
    'none',
  );
  assert.equal(presenceSyncAction({ calendar: [], mine: null, publishedKey: null, now }).type, 'none');
});

test('a failed publish shows its message and a retry clears it', async () => {
  const action = presenceSyncAction({ calendar: [classEvent()], mine: null, publishedKey: null, now });
  assert.equal(action.type, 'publish');
  if (action.type !== 'publish') return;
  let calls = 0;
  const publish = async () => {
    calls += 1;
    return { error: calls === 1 ? 'Could not find the function public.cw_set_presence' : null };
  };
  const explain = (raw: string) => (/could not find the function/i.test(raw) ? 'needs the server update' : raw);

  const failed = await publishPresenceStatus(action, publish, explain);
  assert.equal(failed.state.state, 'failed');
  assert.equal(failed.state.message, 'needs the server update');
  assert.equal(failed.key, null);

  const retried = await publishPresenceStatus(action, publish, explain);
  assert.equal(retried.state.state, 'shared');
  assert.equal(retried.state.message, undefined);
  assert.equal(retried.key, action.key);
  assert.equal(calls, 2);
});

test('the Home row keeps only live friends and caps the list', () => {
  const friends = [
    { id: 'a', name: 'Ana' },
    { id: 'b', name: 'Bea' },
    { id: 'c', name: 'Cal' },
  ];
  const rows = friendsTrainingNow(
    friends,
    [
      { userId: 'a', gym: 'The gym', until: '2026-12-04T19:00:00' },
      { userId: 'b', gym: 'The gym', until: '2026-12-04T18:00:00' },
      { userId: 'zz', gym: 'The gym', until: '2026-12-04T19:00:00' },
      { userId: 'c', gym: 'The gym', until: '2026-12-04T18:45:00' },
    ],
    now,
  );
  assert.deepEqual(rows.map((row) => row.friend.name), ['Cal', 'Ana']);
  assert.equal(
    friendsTrainingNow(friends, [{ userId: 'a', gym: '', until: '2026-12-04T18:00:00' }], now).length,
    0,
  );
  assert.equal(
    friendsTrainingNow(friends, [{ userId: 'a', gym: '', until: '2026-12-04T19:00:00' }], now, 1).length,
    1,
  );
});

function profile(overrides: Partial<CircleProfile> = {}): CircleProfile {
  return {
    id: 'f1',
    name: 'Maya',
    level: 7,
    levelName: 'Contender',
    xp: 4200,
    streak: 5,
    longestStreak: 9,
    sessions: 120,
    totalMinutes: 5200,
    totalRounds: 900,
    weekMinutes: 150,
    weekDays: 3,
    last30: [30, 45, 0, 60],
    updatedAt: '2026-12-04T10:00:00.000Z',
    ...overrides,
  };
}

test('a typed friend and presence snapshot fills the Home row', () => {
  const friend = profile({ id: 'f1', name: 'Maya' });
  const presence: GymPresence[] = [
    {
      userId: friend.id,
      gym: 'The Ring',
      until: '2026-12-04T19:00:00',
      label: 'Boxing class',
      kind: 'class',
      source: 'calendar',
    },
  ];
  const rows = friendsTrainingNow([friend], presence, now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].friend.id, friend.id);
  assert.equal(rows[0].friend.name, 'Maya');
  assert.equal(rows[0].entry.label, 'Boxing class');
  assert.equal(rows[0].entry.until, '2026-12-04T19:00:00');
  assert.equal(rows[0].entry.source, 'calendar');
});

function photo(id: string, date: string): ProgressPhoto {
  return { id, date, dataUrl: 'data:image/jpeg;base64,AAAA' };
}

test('a photo backup round-trips into an identical set', async () => {
  const original = [photo('p1', '2026-11-01'), photo('p2', '2026-12-01')];
  assert.deepEqual(readPhotoBackup(photoBackupJson(original)), original);

  const written: ProgressPhoto[] = [];
  const result = await importPhotoBackup(photoBackupJson(original), async (entry) => {
    written.push(entry);
  });
  assert.deepEqual(result, { ok: true, count: 2 });
  assert.deepEqual(written, original);
});

test('a foreign or half-broken photo file writes nothing', async () => {
  const written: ProgressPhoto[] = [];
  const write = async (entry: ProgressPhoto) => {
    written.push(entry);
  };
  const mixed = JSON.stringify({
    app: 'cornerwork',
    kind: 'photos',
    version: 1,
    exportedAt: '2026-12-04T18:00:00.000Z',
    photos: [photo('p1', '2026-11-01'), { id: 'bad', date: 'not-a-date', dataUrl: 'data:image/jpeg;base64,AA' }],
  });

  assert.deepEqual(readPhotoBackup(mixed), []);
  assert.deepEqual(await importPhotoBackup(mixed, write), { ok: false, count: 0, reason: 'invalid' });
  assert.deepEqual(await importPhotoBackup('{"hello":"world"}', write), { ok: false, count: 0, reason: 'invalid' });
  assert.deepEqual(await importPhotoBackup('not json at all', write), { ok: false, count: 0, reason: 'invalid' });
  const empty = JSON.stringify({ app: 'cornerwork', kind: 'photos', version: 1, exportedAt: 'x', photos: [] });
  assert.deepEqual(await importPhotoBackup(empty, write), { ok: false, count: 0, reason: 'empty' });
  assert.equal(written.length, 0);
});

const image = 'data:image/jpeg;base64,AAAA';

test('a saved photo is kept only when the athlete asks, the numbers always are', async () => {
  // Default: the estimate is saved, the photo is dropped.
  assert.equal(mealPhotoToKeep(false, image, 'meal-1'), null);
  assert.equal(mealPhotoToKeep(false, image, 'meal-1', '2026-12-04T18:00:00.000Z'), null);
  // Nothing to keep without a photo, a meal to attach it to, or a real image.
  assert.equal(mealPhotoToKeep(true, null, 'meal-1'), null);
  assert.equal(mealPhotoToKeep(true, image, null), null);
  assert.equal(mealPhotoToKeep(true, 'https://example.com/lunch.jpg', 'meal-1'), null);
  assert.deepEqual(mealPhotoToKeep(true, image, 'meal-1', '2026-12-04T18:00:00.000Z'), {
    mealId: 'meal-1',
    dataUrl: image,
    at: '2026-12-04T18:00:00.000Z',
  });
});

test('a kept photo whose meal is gone is deleted, not left behind', async () => {
  const photos = [
    { mealId: 'meal-1', dataUrl: image, at: '2026-12-04T18:00:00.000Z' },
    { mealId: 'meal-2', dataUrl: image, at: '2026-12-04T18:05:00.000Z' },
  ];
  assert.deepEqual(orphanMealPhotos(photos, ['meal-1']), ['meal-2']);
  assert.deepEqual(orphanMealPhotos(photos, ['meal-1', 'meal-2']), []);

  const removed: string[] = [];
  const count = await dropOrphanMealPhotos(photos, ['meal-1'], async (mealId) => {
    removed.push(mealId);
  });
  assert.equal(count, 1);
  assert.deepEqual(removed, ['meal-2']);
});

test('an unbooked class and gym share only their type, never text or place', async () => {
  const secrets = ['Physio', 'Oak', 'MRI', 'locker', '4402', 'Bring'];
  const cases: { event: CalendarEvent; label: string }[] = [
    {
      event: classEvent({ title: 'Physio, 12 Oak St', note: 'Bring the MRI report', location: '12 Oak St' }),
      label: 'Boxing class',
    },
    {
      event: classEvent({
        id: 'gym-x',
        type: 'gym',
        title: 'Gym at 42 Oak St',
        note: 'locker 12, door code 4402',
        location: '42 Oak St',
      }),
      label: 'Gym session',
    },
  ];
  for (const item of cases) {
    const status = currentTrainingStatus([item.event], now);
    assert.ok(status);
    assert.equal(status.label, item.label);
    assert.equal(status.place, '');
    for (const value of Object.values(status)) {
      for (const secret of secrets) assert.equal(String(value).includes(secret), false, `${secret} leaked`);
    }

    // The exact RPC field set the effect sends, built from the same status.
    const action = presenceSyncAction({ calendar: [item.event], mine: null, publishedKey: null, now });
    assert.equal(action.type, 'publish');
    if (action.type !== 'publish') continue;
    let sent: Record<string, unknown> | null = null;
    await publishPresenceStatus(
      action,
      async (current) => {
        sent = {
          p_gym: current.place || null,
          p_minutes: action.minutes,
          p_label: current.label,
          p_kind: current.kind,
          p_source: 'calendar',
          p_until: current.endsAt,
        };
        return { error: null };
      },
      (raw) => raw,
    );
    const payload = JSON.stringify(sent);
    for (const secret of secrets) assert.equal(payload.includes(secret), false, `${secret} leaked to the server`);
    assert.equal((sent as unknown as { p_gym: unknown }).p_gym, null);
  }
});

test('a free-form entry shares its type, never the title or note', () => {
  assert.equal(presenceLabelFor(classEvent({ title: 'Physio, 12 Oak St' })), 'Boxing class');
  assert.equal(presenceLabelFor(classEvent({ title: 'Physio, 12 Oak St', coach: 'Sam' })), 'Physio, 12 Oak St');
  assert.equal(presenceLabelFor(classEvent({ type: 'gym', title: 'Gym at 42 Oak St' })), 'Gym session');
  assert.equal(presenceLabelFor(classEvent({ title: 'Physio', scheduleId: 'sched-1' })), 'Physio');

  // The whole status that goes to the server, not just the label helper.
  const privateEntry = classEvent({ title: 'Physio, 12 Oak St', note: 'Bring the MRI report' });
  const status = currentTrainingStatus([privateEntry], now);
  assert.ok(status);
  const payload = JSON.stringify(status);
  assert.equal(status.label, 'Boxing class');
  assert.equal(payload.includes('Physio'), false);
  assert.equal(payload.includes('Oak'), false);
  assert.equal(payload.includes('MRI'), false);
});
