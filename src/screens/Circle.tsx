import { useEffect, useMemo, useState } from 'react';
import type { CircleNotification, CircleProfile, CircleRequest, Rival } from '../types';
import { useStore } from '../lib/store';
import { circleInviteLink, socialConfigured, useSocial } from '../lib/social';
import { decodeSnapshot } from '../lib/share';
import { relativeDate, uid } from '../lib/format';
import { Modal, PageHead, SectionHead } from '../components/ui';
import {
  IconArrowRight,
  IconBell,
  IconCheck,
  IconGlove,
  IconPlus,
  IconTrash,
  IconUsers,
} from '../components/Icons';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

function Avatar({ name, avatar, size = 48 }: { name: string; avatar?: string; size?: number }) {
  if (avatar) {
    return <img className="avatar avatar-img" src={avatar} alt="" width={size} height={size} />;
  }
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name) || '?'}
    </span>
  );
}

function heatCells(minutes: number[]) {
  return Array.from({ length: 30 }, (_, index) => minutes[index] ?? 0);
}

function Heat({ minutes }: { minutes: number[] }) {
  return (
    <div className="consistency-grid circle-heat" aria-label="Training over the last 30 days">
      {heatCells(minutes).map((value, index) => (
        <span
          key={index}
          className={`heat-cell${value > 0 ? ' is-on' : ''}${value >= 40 ? ' is-hard' : ''}`}
          title={`${value} min`}
        />
      ))}
    </div>
  );
}

function subtitle(profile: CircleProfile) {
  return [profile.gym, profile.levelName].filter(Boolean).join(' · ') || `Level ${profile.level}`;
}

function notificationText(notification: CircleNotification) {
  if (notification.type === 'friend_accepted') return `${notification.actorName} accepted your request.`;
  return `${notification.actorName || 'Someone'} sent you a Circle request.`;
}

export default function Circle({
  navigate,
  back,
  initialCode,
}: {
  navigate: (path: string) => void;
  back: () => void;
  initialCode?: string;
}) {
  const { state, addRival, removeRival } = useStore();
  const social = useSocial();
  const [codeInput, setCodeInput] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [selected, setSelected] = useState<CircleProfile | null>(null);
  const [busyRequest, setBusyRequest] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [legacyIncoming] = useState(() =>
    initialCode && initialCode.startsWith('CW1.') ? decodeSnapshot(initialCode) : null,
  );
  const [showLegacy, setShowLegacy] = useState(false);

  useEffect(() => {
    if (initialCode && !initialCode.startsWith('CW1.')) setCodeInput(initialCode);
  }, [initialCode]);

  useEffect(() => {
    if (social.unread > 0) void social.markRead();
  }, [social.markRead, social.unread]);

  const me = social.me;
  const ownStats = useMemo(
    () => [
      { label: 'min this week', value: me?.weekMinutes ?? 0 },
      { label: 'day streak', value: me?.streak ?? 0 },
      { label: 'sessions', value: me?.sessions ?? 0 },
      { label: 'rounds', value: me?.totalRounds ?? 0 },
    ],
    [me],
  );

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage({ tone: 'ok', text: `${label} copied.` });
    } catch {
      setMessage({
        tone: 'error',
        text: 'Copying was blocked. Select the code and copy it manually.',
      });
    }
  };

  const shareInvite = async () => {
    if (!me?.friendCode) return;
    const url = circleInviteLink(me.friendCode);
    const text = `Add me on CORNERWORK. My Circle code is ${me.friendCode}.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'CORNERWORK Circle', text, url });
        return;
      } catch {
        /* cancelled — fall through to copying */
      }
    }
    await copy(url, 'Invite link');
  };

  const sendRequest = async () => {
    if (!codeInput.trim()) return;
    const result = await social.addFriend(codeInput);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setCodeInput('');
  };

  const answer = async (request: CircleRequest, accept: boolean) => {
    setBusyRequest(request.friendshipId);
    const result = await social.respond(request.friendshipId, accept);
    setBusyRequest(null);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  const enableAlerts = async () => {
    const permission = await social.enableAlerts();
    setAlerts(permission);
    if (permission === 'unsupported') {
      setMessage({ tone: 'error', text: 'This browser does not support device alerts. The in-app badge still works.' });
    } else if (permission === 'granted') {
      setMessage({ tone: 'ok', text: 'Request alerts are on while CORNERWORK is open.' });
    } else if (permission === 'denied') {
      setMessage({ tone: 'error', text: 'Alerts are blocked in your browser settings.' });
    }
  };

  const removeLegacy = (rival: Rival) => {
    removeRival(rival.id);
  };

  const saveLegacy = () => {
    if (!legacyIncoming) return;
    const entry: Rival = {
      id: uid('rival'),
      name: legacyIncoming.name,
      gym: legacyIncoming.gym,
      snapshot: legacyIncoming,
      addedAt: new Date().toISOString(),
    };
    addRival(entry);
    setMessage({ tone: 'ok', text: `${legacyIncoming.name}'s old snapshot was saved.` });
  };

  if (!socialConfigured) {
    return (
      <div className="screen">
        <PageHead
          eyebrow="Circle"
          title="Your people."
          sub="A shared Circle so friend requests arrive on both phones."
          onBack={back}
        />
        <section className="card circle-empty">
          <span className="empty-icon">
            <IconUsers size={26} />
          </span>
          <p className="display">Cloud Circle is not connected.</p>
          <p className="small muted">
            This build needs a Supabase project. Add <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code>, run <code>supabase/social.sql</code>, then rebuild.
          </p>
          <p className="tiny muted">
            The old one-way cards still work below, but they cannot notify you when someone adds you.
          </p>
        </section>
        {state.rivals.length > 0 && <LegacyCards rivals={state.rivals} onRemove={removeLegacy} />}
      </div>
    );
  }

  return (
    <div className="screen">
      <PageHead
        eyebrow="Circle"
        title="Your people."
        sub="See each other's training, not each other's rankings. Requests only become visible when you both accept."
        onBack={back}
      />

      {social.loading && (
        <section className="card circle-loading" aria-live="polite">
          <span className="camera-spinner" aria-hidden />
          <p className="small muted">Setting up your Circle card…</p>
        </section>
      )}

      {social.error && (
        <section className="card circle-error">
          <span className="eyebrow accent-text">Circle needs attention</span>
          <p className="small">{social.error}</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => void social.refresh()}>
            Try again
          </button>
        </section>
      )}

      {!social.loading && !me && !social.error && (
        <section className="card circle-error">
          <span className="eyebrow accent-text">Circle is not ready</span>
          <p className="small">Refresh to start your Circle card.</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => void social.refresh()}>
            Try again
          </button>
        </section>
      )}

      {me && (
        <section className="card my-card">
          <div className="my-card-top">
            <div className="circle-person">
              <Avatar name={me.name} avatar={me.avatar} size={62} />
              <div>
                <span className="eyebrow">Your Circle card</span>
                <p className="display circle-name">{me.name}</p>
                <p className="tiny muted">
                  {[me.stance, me.weightClass, me.gym].filter(Boolean).join(' · ') || 'Add your gym and stance in Profile'}
                </p>
              </div>
            </div>
            <span className="level-badge">LVL {me.level}</span>
          </div>

          <div className="my-card-stats circle-stats-4">
            {ownStats.map((stat) => (
              <div key={stat.label}>
                <span className="display">{stat.value}</span>
                <span className="tiny muted">{stat.label}</span>
              </div>
            ))}
          </div>

          <div className="circle-actions">
            <button type="button" className="btn btn-primary" onClick={() => void shareInvite()}>
              <IconArrowRight size={15} /> Share invite
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void copy(me.friendCode ?? '', 'Code')}>
              Copy code
            </button>
          </div>
          <div className="circle-code-line">
            <span className="eyebrow">Your code</span>
            <strong className="circle-code display">{me.friendCode}</strong>
            <span className="tiny muted">Anyone with this code can ask to join. You still choose whether to accept.</span>
          </div>
        </section>
      )}

      {me && (
        <section className="card">
          <SectionHead title="Add a friend" />
          <p className="small muted">
            Ask your friend for their six-character code, or open the invite link they send. One request, then you both
            see the same cards.
          </p>
          <label className="field">
            <span className="eyebrow">Friend code or invite link</span>
            <input
              className="input circle-code-input"
              value={codeInput}
              maxLength={160}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="e.g. 7KQ4M2"
              onChange={(event) => {
                setCodeInput(event.target.value);
                setMessage(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void sendRequest();
              }}
            />
          </label>
          {message && (
            <p className={message.tone === 'ok' ? 'notice' : 'form-error'} role="status">
              {message.text}
            </p>
          )}
          <div className="circle-add-actions">
            <button type="button" className="btn btn-primary" onClick={() => void sendRequest()} disabled={!codeInput.trim()}>
              <IconPlus size={15} /> Send request
            </button>
            {social.outgoing.length > 0 && (
              <span className="tiny muted">
                Waiting on {social.outgoing.map((request) => request.profile.name).join(', ')}
              </span>
            )}
          </div>
          {alerts !== 'granted' && (
            <button type="button" className="text-link circle-alert-link" onClick={() => void enableAlerts()}>
              <IconBell size={14} /> {alerts === 'unsupported' ? 'In-app alerts only' : 'Turn on request alerts'}
            </button>
          )}
        </section>
      )}

      {social.incoming.length > 0 && (
        <section className="card">
          <SectionHead title={`Requests · ${social.incoming.length}`} />
          <p className="small muted">Someone wants to see your progress. Accept only people you know.</p>
          <div className="circle-requests">
            {social.incoming.map((request) => (
              <div className="circle-request" key={request.friendshipId}>
                <Avatar name={request.profile.name} avatar={request.profile.avatar} size={42} />
                <span className="list-main">
                  <span className="mini-title">{request.profile.name}</span>
                  <span className="tiny muted block">
                    {request.profile.gym || request.profile.levelName} · asked {relativeDate(request.createdAt)}
                  </span>
                </span>
                <span className="circle-request-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyRequest === request.friendshipId}
                    onClick={() => void answer(request, true)}
                  >
                    <IconCheck size={13} /> Accept
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    disabled={busyRequest === request.friendshipId}
                    onClick={() => void answer(request, false)}
                  >
                    Decline
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionHead title={`Your circle${social.friends.length ? ` · ${social.friends.length}` : ''}`} />
        {social.friends.length ? (
          <div className="circle-friend-grid">
            {social.friends.map((friend) => (
              <button key={friend.id} type="button" className="card friend-card" onClick={() => setSelected(friend)}>
                <span className="friend-card-top">
                  <Avatar name={friend.name} avatar={friend.avatar} size={44} />
                  <span className="list-main">
                    <span className="mini-title">{friend.name}</span>
                    <span className="tiny muted block">{subtitle(friend)}</span>
                  </span>
                  <IconArrowRight size={16} />
                </span>
                <span className="friend-stats">
                  <span>
                    <span className="display">{friend.weekMinutes}</span>
                    <span className="tiny muted">min this week</span>
                  </span>
                  <span>
                    <span className="display">{friend.streak}</span>
                    <span className="tiny muted">day streak</span>
                  </span>
                  <span>
                    <span className="display">{friend.sessions}</span>
                    <span className="tiny muted">sessions</span>
                  </span>
                </span>
                <Heat minutes={friend.last30} />
                <span className="friend-updated">Updated {relativeDate(friend.updatedAt)}</span>
              </button>
            ))}
          </div>
        ) : (
          <section className="card circle-empty">
            <span className="empty-icon">
              <IconGlove size={26} />
            </span>
            <p className="display">Your corner is quiet.</p>
            <p className="small muted">
              Share your code with a training partner. When they ask to join, you will get a request here — not a
              one-way snapshot.
            </p>
          </section>
        )}
      </section>

      {social.notifications.length > 0 && (
        <section className="card">
          <SectionHead title="Recent Circle activity" />
          <div className="circle-activity">
            {social.notifications.slice(0, 4).map((notification) => (
              <div className="circle-activity-row" key={notification.id}>
                <span className="circle-activity-dot" aria-hidden />
                <span className="list-main">
                  <span className="small">{notificationText(notification)}</span>
                  <span className="tiny muted block">{relativeDate(notification.createdAt)}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {me && (
        <section className="card">
          <SectionHead title="How your Circle works" />
          <ul className="circle-points">
            <li>
              <IconCheck size={15} /> Friends must accept before cards are visible.
            </li>
            <li>
              <IconUsers size={15} /> Only training totals, streak and the last 30 days are shared.
            </li>
            <li>
              <IconBell size={15} /> Requests show a badge and can alert you while the app is open.
            </li>
            <li>
              <IconCheck size={15} /> No feed, no rankings, no public profile.
            </li>
          </ul>
          <p className="tiny muted">
            Still on a one-way card from the old Circle? Add your friend&apos;s code above for live updates.
          </p>
        </section>
      )}

      {legacyIncoming && (
        <section className="card circle-incoming">
          <span className="eyebrow accent-text">Old shared card</span>
          <p className="small">
            This link contains a one-way snapshot from {legacyIncoming.name}. It will not receive updates or notify
            either of you.
          </p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={saveLegacy}>
            Save the old snapshot
          </button>
        </section>
      )}

      {state.rivals.length > 0 && (
        <section className="card circle-legacy">
          <button type="button" className="circle-legacy-toggle" onClick={() => setShowLegacy((value) => !value)}>
            <span>
              <span className="mini-title">Older saved cards · {state.rivals.length}</span>
              <span className="tiny muted block">One-way snapshots from the old Circle</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          {showLegacy && (
            <div className="rival-list">
              {state.rivals.map((rival) => (
                <div key={rival.id} className="rival-row">
                  <Avatar name={rival.name} size={34} />
                  <span className="list-main">
                    <span className="mini-title">{rival.name}</span>
                    <span className="tiny muted block">
                      From {relativeDate(rival.snapshot.at)} · {rival.snapshot.weekMinutes} min that week
                    </span>
                  </span>
                  <button type="button" className="text-link" onClick={() => removeLegacy(rival)}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card">
        <SectionHead title="Keep it simple" />
        <p className="small muted">
          The Circle is for accountability, not competition. See that your friend trained, send a request, and get back
          to your own work.
        </p>
        <button type="button" className="text-link" onClick={() => navigate('progress')}>
          See my full progress <IconArrowRight size={14} />
        </button>
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name ?? 'Circle card'}
        footer={
          selected ? (
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  if (!selected.friendshipId) return;
                  const result = await social.removeFriend(selected.friendshipId);
                  setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
                  if (result.ok) setSelected(null);
                }}
              >
                <IconTrash size={14} /> Remove
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          ) : null
        }
      >
        {selected && <FriendDetail friend={selected} />}
      </Modal>
    </div>
  );
}

function FriendDetail({ friend }: { friend: CircleProfile }) {
  return (
    <div className="friend-detail">
      <div className="friend-detail-head">
        <Avatar name={friend.name} avatar={friend.avatar} size={68} />
        <div>
          <p className="display circle-name">{friend.name}</p>
          <p className="tiny muted">
            {[friend.stance, friend.weightClass].filter(Boolean).join(' · ') ||
              `Level ${friend.level} · ${friend.levelName}`}
          </p>
          {friend.gym && <p className="tiny muted">{friend.gym}</p>}
        </div>
      </div>
      {friend.tagline && <p className="footwork-cue">{friend.tagline}</p>}
      <div className="friend-detail-stats">
        <div>
          <span className="display">{friend.weekMinutes}</span>
          <span className="tiny muted">min this week</span>
        </div>
        <div>
          <span className="display">{friend.streak}</span>
          <span className="tiny muted">day streak</span>
        </div>
        <div>
          <span className="display">{friend.sessions}</span>
          <span className="tiny muted">sessions</span>
        </div>
        <div>
          <span className="display">{friend.totalRounds}</span>
          <span className="tiny muted">rounds</span>
        </div>
      </div>
      <div className="friend-detail-totals">
        <span>
          <span className="display">{friend.totalMinutes}</span>
          <span className="tiny muted">total minutes</span>
        </span>
        <span>
          <span className="display">{friend.xp}</span>
          <span className="tiny muted">XP</span>
        </span>
        <span>
          <span className="display">{friend.longestStreak}</span>
          <span className="tiny muted">best streak</span>
        </span>
      </div>
      <span className="eyebrow">Last 30 days</span>
      <Heat minutes={friend.last30} />
      <p className="tiny muted">Updated {relativeDate(friend.updatedAt)}. Only shared totals are visible.</p>
    </div>
  );
}

function LegacyCards({ rivals, onRemove }: { rivals: Rival[]; onRemove: (rival: Rival) => void }) {
  return (
    <section className="card">
      <SectionHead title={`Older saved cards · ${rivals.length}`} />
      <p className="small muted">
        These are the old one-way snapshots. They stay on this device and cannot send a request or receive updates.
      </p>
      <div className="rival-list">
        {rivals.map((rival) => (
          <div key={rival.id} className="rival-row">
            <Avatar name={rival.name} size={34} />
            <span className="list-main">
              <span className="mini-title">{rival.name}</span>
              <span className="tiny muted block">
                From {relativeDate(rival.snapshot.at)} · {rival.snapshot.weekMinutes} min that week
              </span>
            </span>
            <button type="button" className="text-link" onClick={() => onRemove(rival)}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
