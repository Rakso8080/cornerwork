import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  CircleNotification,
  CircleProfile,
  CircleRequest,
  ConversationSummary,
  CrewInvite,
  GymPresence,
  MessageSearchHit,
  OwnerInbox,
  Rival,
} from '../types';
import { useStore } from '../lib/store';
import { circleInviteLink, extractFriendCode, socialConfigured, useSocial, type AlertResult } from '../lib/social';
import { decodeSnapshot } from '../lib/share';
import { lastSeenLabel, relativeDate, uid } from '../lib/format';
import { HighlightedText, Modal, PageHead, SectionHead } from '../components/ui';
import {
  IconArrowRight,
  IconBell,
  IconPin,
  IconCheck,
  IconGlove,
  IconPlus,
  IconQr,
  IconSend,
  IconShield,
  IconTrash,
  IconUsers,
} from '../components/Icons';

export type CircleTab = 'friends' | 'chats' | 'crews';

const CIRCLE_TABS: CircleTab[] = ['friends', 'chats', 'crews'];

export function isCircleTab(value?: string): value is CircleTab {
  return !!value && (CIRCLE_TABS as string[]).includes(value);
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

function Avatar({ name, avatar, size = 48 }: { name: string; avatar?: string; size?: number }) {
  if (avatar) return <img className="avatar avatar-img" src={avatar} alt="" width={size} height={size} />;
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

function crewCodeFromQr(value: string) {
  const match = value.trim().match(/CWCREW:([A-Z0-9]{6,12})/i);
  return match?.[1]?.toUpperCase() ?? null;
}

function notificationText(notification: CircleNotification) {
  switch (notification.type) {
    case 'friend_accepted':
      return `${notification.actorName} accepted your request.`;
    case 'crew_invite':
      return `${notification.actorName || 'Someone'} invited you to a crew.`;
    case 'coach_invite':
      return `${notification.actorName || 'Someone'} invited you to coach a crew.`;
    case 'message':
      return `${notification.actorName || 'Someone'} sent a message.`;
    case 'plan':
      return `${notification.actorName || 'Someone'} shared a training plan.`;
    case 'nudge':
      return `${notification.actorName || 'Someone'} sent a nudge.`;
    case 'pact':
      return 'Your weekly pact is ready.';
    case 'digest':
      return 'Alerts were held during quiet hours. Here is your morning summary.';
    case 'crew_reminder':
      return 'Your crew has a session coming up.';
    case 'class_rsvp':
      return `${notification.actorName || 'A friend'} updated a class or gym plan.`;
    case 'class_reminder':
      return 'A class you are going to starts soon.';
    default:
      return `${notification.actorName || 'Someone'} sent you a Circle request.`;
  }
}

function conversationPreview(conversation: ConversationSummary, myId?: string) {
  const last = conversation.lastMessage;
  if (!last) return conversation.kind === 'crew' ? 'No messages yet' : 'Say hello';
  const myName = conversation.members.find((member) => member.id === myId)?.name;
  const prefix =
    myName && last.senderName === myName ? 'You: ' : last.senderName ? `${last.senderName}: ` : '';
  return `${prefix}${last.body}`;
}

export default function Circle({
  navigate,
  tab,
  onTab,
  initialCode,
}: {
  navigate: (path: string) => void;
  tab: CircleTab;
  onTab: (tab: CircleTab) => void;
  initialCode?: string;
}) {
  const { state, addRival, removeRival } = useStore();
  const social = useSocial();
  const [codeInput, setCodeInput] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [selected, setSelected] = useState<CircleProfile | null>(null);
  const [busyRequest, setBusyRequest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<CircleProfile | null>(null);
  const [reportReason, setReportReason] = useState('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [alerts, setAlerts] = useState<AlertResult>(() => ({
    permission: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
    subscribed: false,
  }));
  const [legacyIncoming] = useState(() =>
    initialCode && initialCode.startsWith('CW1.') ? decodeSnapshot(initialCode) : null,
  );
  const [showLegacy, setShowLegacy] = useState(false);
  const [presence, setPresence] = useState<GymPresence[]>([]);
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [ownerInbox, setOwnerInbox] = useState<OwnerInbox>({ status: 'unclaimed', reports: [] });
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(() => {
    if (tab !== 'friends' || !social.session) return;
    let cancelled = false;
    void social
      .loadOwnerReports()
      .then((inbox) => {
        if (!cancelled) setOwnerInbox(inbox);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, social.session?.user.id]);

  const claimOwner = async () => {
    setOwnerBusy(true);
    const result = await social.claimOwner();
    setOwnerBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setOwnerInbox(await social.loadOwnerReports());
  };

  const wipeCircle = async () => {
    setDeleteBusy(true);
    const result = await social.deleteCircleData();
    setDeleteBusy(false);
    setDeleteOpen(false);
    setDeleteConfirm('');
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  useEffect(() => {
    if (initialCode && !initialCode.startsWith('CW1.')) setCodeInput(initialCode);
  }, [initialCode]);

  useEffect(() => {
    if (social.unread > 0) void social.markRead();
  }, [social.markRead, social.unread]);

  const me = social.me;

  const refreshPresence = async () => {
    try {
      setPresence(await social.loadPresence());
    } catch {
      setPresence([]);
    }
  };

  useEffect(() => {
    if (!me) return;
    void refreshPresence();
    const timer = window.setInterval(() => void refreshPresence(), 60000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id]);

  const checkIn = async (minutes: number) => {
    setPresenceBusy(true);
    const result = await social.setPresence(state.athlete.gym ?? '', minutes);
    setPresenceBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await refreshPresence();
  };

  const checkOut = async () => {
    setPresenceBusy(true);
    const result = await social.clearPresence();
    setPresenceBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await refreshPresence();
  };

  const ownStats = useMemo(
    () => [
      { label: 'min this week', value: me?.weekMinutes ?? 0 },
      { label: 'day streak', value: me?.streak ?? 0 },
      { label: 'sessions', value: me?.sessions ?? 0 },
      { label: 'rounds', value: me?.totalRounds ?? 0 },
    ],
    [me],
  );
  const crewConversations = social.conversations.filter((conversation) => conversation.kind === 'crew');
  const messageUnread = social.conversations.reduce((sum, conversation) => sum + conversation.unread, 0);

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage({ tone: 'ok', text: `${label} copied.` });
    } catch {
      setMessage({ tone: 'error', text: 'Copying was blocked. Select the code and copy it manually.' });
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
    setBusy(true);
    const result = await social.addFriend(codeInput);
    setBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setCodeInput('');
  };

  const answer = async (request: CircleRequest, accept: boolean) => {
    setBusyRequest(request.friendshipId);
    const result = await social.respond(request.friendshipId, accept);
    setBusyRequest(null);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  const openChat = async (peerId: string) => {
    const result = await social.openDirect(peerId);
    if (!result.ok || !result.conversationId) {
      setMessage({ tone: 'error', text: result.message || 'That chat could not be opened.' });
      return;
    }
    navigate(`chat/${result.conversationId}`);
  };

  const blockSelected = async () => {
    if (!selected) return;
    if (!window.confirm(`Block ${selected.name}? Your direct chat and friendship will be removed, and you will leave any crew you share.`)) return;
    setBusy(true);
    const result = await social.blockUser(selected.id);
    setBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setSelected(null);
  };

  const report = async () => {
    if (!reportTarget) return;
    setBusy(true);
    const result = await social.reportUser(reportTarget.id, reportReason, reportDetails);
    setBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) {
      setReportTarget(null);
      setReportDetails('');
    }
  };

  const rotate = async () => {
    if (!window.confirm('Rotate your code? Every old invite link stops working.')) return;
    setBusy(true);
    const result = await social.rotateCode();
    setBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  const enableAlerts = async () => {
    const result = await social.enableAlerts();
    setAlerts(result);
    if (result.permission === 'unsupported') {
      setMessage({ tone: 'error', text: 'This browser does not support device alerts. The in-app badge still works.' });
    } else if (result.permission === 'granted' && result.subscribed) {
      setMessage({ tone: 'ok', text: 'Phone alerts are on, including when CORNERWORK is closed.' });
    } else if (result.permission === 'granted') {
      setMessage({
        tone: 'error',
        text: 'Android and desktop can retry now. On iPhone, add CORNERWORK to your Home Screen first, then tap this again.',
      });
    } else if (result.permission === 'denied') {
      setMessage({ tone: 'error', text: 'Alerts are blocked in your browser settings.' });
    }
  };

  const removeLegacy = (rival: Rival) => removeRival(rival.id);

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
        />
        <section className="card circle-empty">
          <span className="empty-icon">
            <IconUsers size={26} />
          </span>
          <p className="display">Cloud Circle is not connected.</p>
          <p className="small muted">
            This build needs a Supabase project. Add <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code>, run <code>supabase/social.sql</code> and{' '}
            <code>supabase/chat.sql</code>, then rebuild.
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
        sub="Private chats, small crews and shared training. No feed, no discovery, no rankings."
      />

      <div className="seg circle-tabs" role="tablist" aria-label="Circle sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'friends'}
          className={`seg-item${tab === 'friends' ? ' is-on' : ''}`}
          onClick={() => onTab('friends')}
        >
          Friends
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'chats'}
          className={`seg-item${tab === 'chats' ? ' is-on' : ''}`}
          onClick={() => onTab('chats')}
        >
          Chats {messageUnread > 0 ? `· ${messageUnread}` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'crews'}
          className={`seg-item${tab === 'crews' ? ' is-on' : ''}`}
          onClick={() => onTab('crews')}
        >
          Crews {social.crewInvites.length > 0 ? `· ${social.crewInvites.length}` : ''}
        </button>
      </div>

      {message && tab !== 'friends' && (
        <p className={message.tone === 'ok' ? 'notice' : 'form-error'} role="status">
          {message.text}
        </p>
      )}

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

      {tab === 'friends' && me && (
        <PresenceCard
          me={me}
          friends={social.friends}
          presence={presence}
          busy={presenceBusy}
          onCheckIn={(minutes) => void checkIn(minutes)}
          onCheckOut={() => void checkOut()}
        />
      )}

      {tab === 'friends' && me && (
        <FriendsTab
          me={me}
          social={social}
          ownStats={ownStats}
          codeInput={codeInput}
          setCodeInput={setCodeInput}
          message={message}
          setMessage={setMessage}
          sendRequest={sendRequest}
          busystate={busy}
          answer={answer}
          busyRequest={busyRequest}
          onShareInvite={() => void shareInvite()}
          onCopyCode={() => void copy(me.friendCode ?? '', 'Code')}
          onOpenQr={() => setQrOpen(true)}
          onOpenScanner={() => setScannerOpen(true)}
          onRotate={() => void rotate()}
          onSelectFriend={setSelected}
          onOpenChat={(peerId) => void openChat(peerId)}
          alerts={alerts}
          onEnableAlerts={() => void enableAlerts()}
          legacyIncoming={legacyIncoming}
          saveLegacy={saveLegacy}
          rivals={state.rivals}
          showLegacy={showLegacy}
          setShowLegacy={setShowLegacy}
          removeLegacy={removeLegacy}
          onOpenChats={() => onTab('chats')}
        />
      )}

      {tab === 'friends' && social.session && (ownerInbox.status === 'unclaimed' || ownerInbox.status === 'ok') && (
        <section className="card owner-review">
          <SectionHead title="Owner review" />
          {ownerInbox.status === 'unclaimed' && (
            <>
              <p className="small muted">
                Reports stay private. The first device to claim review access sees them; every other account never does.
              </p>
              <button type="button" className="btn btn-ghost btn-sm mt-12" disabled={ownerBusy} onClick={() => void claimOwner()}>
                Make this device the reviewer
              </button>
            </>
          )}
          {ownerInbox.status === 'ok' &&
            (ownerInbox.reports.length ? (
              <div className="owner-report-list">
                {ownerInbox.reports.map((report) => (
                  <div className="owner-report" key={report.id}>
                    <span className="list-main">
                      <span className="mini-title">
                        {report.reporterName} reported {report.targetName}
                      </span>
                      <span className="tiny muted block">
                        {report.reason} · {relativeDate(report.createdAt)}
                      </span>
                      {report.messageId && <span className="tiny muted block">about a specific message</span>}
                      {report.details && <span className="small block">{report.details}</span>}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">No open reports.</p>
            ))}
        </section>
      )}

      {tab === 'friends' && social.session && (
        <section className="card">
          <SectionHead title="Your Circle data" />
          <p className="small muted">
            Delete your Circle card, chats, voice notes and crew membership from Supabase. Training history on this
            device stays where it is, and crews with other members are handed to the longest-standing member.
          </p>
          <button
            type="button"
            className="text-link danger-text mt-12"
            onClick={() => {
              setDeleteConfirm('');
              setDeleteOpen(true);
            }}
          >
            Delete my Circle data
          </button>
        </section>
      )}

      {tab === 'chats' && (
        <ChatsTab
          conversations={social.conversations}
          myId={social.session?.user.id}
          loading={social.conversationsLoading}
          chatError={social.chatError}
          onOpen={(id) => navigate(`chat/${id}`)}
          friends={social.friends}
          onMessageFriend={(peerId) => void openChat(peerId)}
          onOpenCrews={() => onTab('crews')}
        />
      )}

      {tab === 'crews' && (
        <CrewsTab
          crews={crewConversations}
          invites={social.crewInvites}
          loading={social.conversationsLoading}
          chatError={social.chatError}
          friends={social.friends}
          onCreate={() => setCreateOpen(true)}
          onOpen={(id) => navigate(`crew/${id}`)}
          onAccept={async (id) => {
            const result = await social.acceptCrewInvite(id);
            setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
          }}
          onDecline={async (id) => {
            const result = await social.declineCrewInvite(id);
            setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
          }}
        />
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name ?? 'Circle card'}
        footer={
          selected ? (
            <div className="modal-actions friend-modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setReportTarget(selected);
                  setSelected(null);
                }}
              >
                <IconShield size={14} /> Report
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void blockSelected()}>
                <IconTrash size={14} /> Block
              </button>
            </div>
          ) : null
        }
      >
        {selected && (
          <FriendDetail
            friend={selected}
            me={me}
            onMessage={() => {
              setSelected(null);
              void openChat(selected.id);
            }}
          />
        )}
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete Circle data?">
        <p className="small">
          Your Circle card, chats, voice notes and crew membership are removed from Supabase. This cannot be undone.
          Training history on this device stays.
        </p>
        <label className="field mt-12">
          <span>Type DELETE to confirm</span>
          <input value={deleteConfirm} onChange={(event) => setDeleteConfirm(event.target.value)} placeholder="DELETE" />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={deleteBusy || deleteConfirm.trim().toUpperCase() !== 'DELETE'}
            onClick={() => void wipeCircle()}
          >
            {deleteBusy ? 'Deleting…' : 'Delete everything'}
          </button>
        </div>
      </Modal>

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title="Your Circle QR">
        {me?.friendCode ? (
          <div className="qr-card">
            <div className="qr-code-wrap">
              <QRCodeSVG value={circleInviteLink(me.friendCode)} size={214} bgColor="#ffffff" fgColor="#111111" />
            </div>
            <p className="display qr-code-label">{me.friendCode}</p>
            <p className="small muted">They scan this with CORNERWORK, then send a request. You still choose to accept.</p>
            <div className="circle-actions">
              <button type="button" className="btn btn-primary" onClick={() => void copy(circleInviteLink(me.friendCode!), 'Invite link')}>
                Copy invite link
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setQrOpen(false);
                  setScannerOpen(true);
                }}
              >
                <IconQr size={15} /> Scan a code
              </button>
            </div>
          </div>
        ) : (
          <p className="small muted">Your code is still loading.</p>
        )}
      </Modal>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onCode={(value) => {
          const crewCode = crewCodeFromQr(value);
          if (crewCode) {
            setScannerOpen(false);
            void social.joinCrewCode(crewCode).then((result) => {
              setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
              if (result.ok && result.conversationId) navigate(`crew/${result.conversationId}`);
            });
            return;
          }
          const code = extractFriendCode(value);
          setScannerOpen(false);
          if (!code) {
            setMessage({ tone: 'error', text: 'That QR does not contain a CORNERWORK invite.' });
            return;
          }
          setCodeInput(code);
          setMessage({ tone: 'ok', text: `Code ${code} scanned. Tap Send request when ready.` });
        }}
      />

      <CreateCrewModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        friends={social.friends}
        onCreated={(conversationId) => {
          setCreateOpen(false);
          navigate(`crew/${conversationId}`);
        }}
      />

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title={`Report ${reportTarget?.name ?? 'person'}`}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setReportTarget(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void report()}>
              Send report
            </button>
          </div>
        }
      >
        <p className="small muted">
          Reports are private. Blocking is immediate and removes your direct chat with this person.
        </p>
        <label className="field">
          <span className="eyebrow">Reason</span>
          <select className="input" value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
            <option value="harassment">Harassment or threats</option>
            <option value="spam">Spam</option>
            <option value="impersonation">Impersonation</option>
            <option value="inappropriate">Inappropriate content</option>
            <option value="other">Something else</option>
          </select>
        </label>
        <label className="field">
          <span className="eyebrow">What happened?</span>
          <textarea
            className="input"
            rows={3}
            maxLength={1000}
            value={reportDetails}
            placeholder="Optional, but helpful."
            onChange={(event) => setReportDetails(event.target.value)}
          />
        </label>
      </Modal>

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

      {state.rivals.length > 0 && tab === 'friends' && (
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
    </div>
  );
}

function PresenceCard({
  me,
  friends,
  presence,
  busy,
  onCheckIn,
  onCheckOut,
}: {
  me: CircleProfile;
  friends: CircleProfile[];
  presence: GymPresence[];
  busy: boolean;
  onCheckIn: (minutes: number) => void;
  onCheckOut: () => void;
}) {
  const mine = presence.find((entry) => entry.userId === me.id);
  return (
    <section className="card presence-card">
      <SectionHead title="At the gym" />
      <p className="small muted">
        Opt in only when you want company. Accepted friends see this for the next 15–240 minutes; it clears itself.
      </p>
      {mine ? (
        <div className="presence-now">
          <span className="presence-dot" aria-hidden />
          <span>
            You are visible at <strong>{mine.gym}</strong> until{' '}
            {new Date(mine.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
          </span>
          <button type="button" className="text-link danger-text" disabled={busy} onClick={onCheckOut}>
            Turn off
          </button>
        </div>
      ) : (
        <div className="chip-wrap presence-actions">
          {[60, 90, 120].map((minutes) => (
            <button key={minutes} type="button" className="chip" disabled={busy} onClick={() => onCheckIn(minutes)}>
              I&apos;m in for {minutes} min
            </button>
          ))}
        </div>
      )}
      {presence.filter((entry) => entry.userId !== me.id).length > 0 && (
        <div className="presence-list">
          {presence
            .filter((entry) => entry.userId !== me.id)
            .map((entry) => {
              const friend = friends.find((candidate) => candidate.id === entry.userId);
              if (!friend) return null;
              return (
                <div className="presence-row" key={entry.userId}>
                  <Avatar name={friend.name} avatar={friend.avatar} size={32} />
                  <span className="list-main">
                    <span className="mini-title">{friend.name}</span>
                    <span className="tiny muted block">{entry.gym}</span>
                  </span>
                  <span className="tiny muted">
                    until {new Date(entry.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </span>
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}

function FriendsTab({
  me,
  social,
  ownStats,
  codeInput,
  setCodeInput,
  message,
  setMessage,
  sendRequest,
  busystate,
  answer,
  busyRequest,
  onShareInvite,
  onCopyCode,
  onOpenQr,
  onOpenScanner,
  onRotate,
  onSelectFriend,
  onOpenChat,
  alerts,
  onEnableAlerts,
  legacyIncoming,
  saveLegacy,
  rivals,
  showLegacy,
  setShowLegacy,
  removeLegacy,
  onOpenChats,
}: {
  me: CircleProfile;
  social: ReturnType<typeof useSocial>;
  ownStats: { label: string; value: number }[];
  codeInput: string;
  setCodeInput: (value: string) => void;
  message: { tone: 'ok' | 'error'; text: string } | null;
  setMessage: (value: { tone: 'ok' | 'error'; text: string } | null) => void;
  sendRequest: () => Promise<void>;
  busystate: boolean;
  answer: (request: CircleRequest, accept: boolean) => Promise<void>;
  busyRequest: string | null;
  onShareInvite: () => void;
  onCopyCode: () => void;
  onOpenQr: () => void;
  onOpenScanner: () => void;
  onRotate: () => void;
  onSelectFriend: (friend: CircleProfile) => void;
  onOpenChat: (peerId: string) => void;
  alerts: AlertResult;
  onEnableAlerts: () => void;
  legacyIncoming: ReturnType<typeof decodeSnapshot>;
  saveLegacy: () => void;
  rivals: Rival[];
  showLegacy: boolean;
  setShowLegacy: (value: (current: boolean) => boolean) => void;
  removeLegacy: (rival: Rival) => void;
  onOpenChats: () => void;
}) {
  return (
    <>
      <section className="card my-card">
        <div className="my-card-top">
          <div className="circle-person">
            <Avatar name={me.name} avatar={me.avatar} size={62} />
            <div>
              <span className="eyebrow">Your Circle card</span>
              <p className="display circle-name">{me.name}</p>
              <p className="tiny muted">
                {[me.stance, me.weightClass, me.gym].filter(Boolean).join(' · ') ||
                  'Add your gym and stance in Profile'}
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
          <button type="button" className="btn btn-primary" onClick={onShareInvite}>
            <IconArrowRight size={15} /> Share invite
          </button>
          <button type="button" className="btn btn-ghost" onClick={onOpenQr}>
            <IconQr size={15} /> QR
          </button>
          <button type="button" className="btn btn-ghost" onClick={onCopyCode}>
            Copy code
          </button>
        </div>
        <div className="circle-code-line">
          <span className="eyebrow">Your code</span>
          <strong className="circle-code display">{me.friendCode}</strong>
          <span className="tiny muted">
            Anyone with this code can ask to join. You still choose whether to accept.
          </span>
          <button type="button" className="text-link circle-code-rotate" onClick={onRotate}>
            Rotate code
          </button>
        </div>
      </section>

      <section className="card">
        <SectionHead title="Add a friend" />
        <p className="small muted">
          Ask for their six-character code, scan their QR, or open the invite link they send. One request, then you both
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
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void sendRequest()}
            disabled={!codeInput.trim() || busystate}
          >
            <IconPlus size={15} /> Send request
          </button>
          <button type="button" className="btn btn-ghost" onClick={onOpenScanner}>
            <IconQr size={15} /> Scan QR
          </button>
          {social.outgoing.length > 0 && (
            <span className="tiny muted">
              Waiting on {social.outgoing.map((request) => request.profile.name).join(', ')}
            </span>
          )}
        </div>
        {(alerts.permission !== 'granted' || !alerts.subscribed) && (
          <>
            <button type="button" className="text-link circle-alert-link" onClick={onEnableAlerts}>
              <IconBell size={14} />{' '}
              {alerts.permission === 'unsupported'
                ? 'In-app alerts only'
                : alerts.permission === 'granted'
                  ? 'Finish phone alerts'
                  : 'Turn on phone alerts'}
            </button>
            {alerts.permission === 'granted' && !alerts.subscribed && (
              <p className="tiny muted">On iPhone, add CORNERWORK to your Home Screen first, then try again.</p>
            )}
          </>
        )}
      </section>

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
        <SectionHead
          title={`Your circle${social.friends.length ? ` · ${social.friends.length}` : ''}`}
          action={social.friends.length ? 'Chats' : undefined}
          onAction={onOpenChats}
        />
        {social.friends.length ? (
          <div className="circle-friend-grid">
            {social.friends.map((friend) => (
              <div key={friend.id} className="card friend-card friend-card-wrap">
                <button
                  type="button"
                  className="friend-card-main"
                  aria-label={`Open ${friend.name}'s profile and stats`}
                  onClick={() => onSelectFriend(friend)}
                >
                  <span className="friend-card-top">
                    <Avatar name={friend.name} avatar={friend.avatar} size={44} />
                    <span className="list-main">
                      <span className="mini-title">{friend.name}</span>
                      <span className="tiny muted block">
                        {friend.statsShared === false ? friend.gym || 'No gym listed' : subtitle(friend)}
                      </span>
                    </span>
                    <IconArrowRight size={16} />
                  </span>
                  {friend.statsShared === false ? (
                    <p className="tiny muted friend-card-empty">No training totals shared yet.</p>
                  ) : (
                    <>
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
                    </>
                  )}
                  <span className="friend-updated">Updated {relativeDate(friend.updatedAt)}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm friend-chat-btn"
                  onClick={() => onOpenChat(friend.id)}
                >
                  <IconSend size={14} /> Message
                </button>
              </div>
            ))}
          </div>
        ) : (
          <section className="card circle-empty">
            <span className="empty-icon">
              <IconGlove size={26} />
            </span>
            <p className="display">Your corner is quiet.</p>
            <p className="small muted">
              Share your code with a training partner. When they ask to join, you will get a request here — not a one-way
              snapshot.
            </p>
          </section>
        )}
      </section>

      {social.notifications.some((notification) => notification.type === 'friend_request' || notification.type === 'friend_accepted') && (
        <section className="card">
          <SectionHead title="Recent Circle activity" />
          <div className="circle-activity">
            {social.notifications
              .filter((notification) => notification.type === 'friend_request' || notification.type === 'friend_accepted')
              .slice(0, 4)
              .map((notification) => (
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

      <section className="card">
        <SectionHead title="How your Circle works" />
        <ul className="circle-points">
          <li>
            <IconCheck size={15} /> Friends must accept before cards are visible.
          </li>
          <li>
            <IconUsers size={15} /> Chats are only between accepted friends; crews are invite-only.
          </li>
          <li>
            <IconBell size={15} /> Phone alerts can arrive when the app is closed; in-app badges work everywhere.
          </li>
          <li>
            <IconCheck size={15} /> No feed, no rankings, no public profile.
          </li>
        </ul>
        <p className="tiny muted">Still on a one-way card from the old Circle? Add your friend&apos;s code above for live updates.</p>
      </section>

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

      {rivals.length > 0 && (
        <section className="card circle-legacy">
          <button type="button" className="circle-legacy-toggle" onClick={() => setShowLegacy((value) => !value)}>
            <span>
              <span className="mini-title">Older saved cards · {rivals.length}</span>
              <span className="tiny muted block">One-way snapshots from the old Circle</span>
            </span>
            <IconArrowRight size={16} />
          </button>
          {showLegacy && (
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
                  <button type="button" className="text-link" onClick={() => removeLegacy(rival)}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

function ChatsTab({
  conversations,
  myId,
  loading,
  chatError,
  onOpen,
  friends,
  onMessageFriend,
  onOpenCrews,
}: {
  conversations: ConversationSummary[];
  myId?: string;
  loading: boolean;
  chatError: string;
  onOpen: (id: string) => void;
  friends: CircleProfile[];
  onMessageFriend: (peerId: string) => void;
  onOpenCrews: () => void;
}) {
  const social = useSocial();
  const { state } = useStore();
  const pinnedChats = state.pinnedChats ?? [];
  const [muteBusyId, setMuteBusyId] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MessageSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const ordered = useMemo(() => {
    if (!pinnedChats.length) return conversations;
    const rank = (chatId: string) => {
      const index = pinnedChats.indexOf(chatId);
      return index === -1 ? Number.MAX_SAFE_INTEGER : index;
    };
    return [...conversations].sort((a, b) => rank(a.id) - rank(b.id));
  }, [conversations, pinnedChats]);

  const toggleMute = async (conversation: ConversationSummary) => {
    if (muteBusyId) return;
    setMuteBusyId(conversation.id);
    await social.setConversationMuted(conversation.id, !conversation.muted);
    setMuteBusyId('');
  };


  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void social
        .searchMessages(trimmed)
        .then((hits) => {
          if (cancelled) return;
          setResults(hits);
          setSearchError('');
        })
        .catch((error) => {
          if (cancelled) return;
          setResults([]);
          setSearchError(
            error instanceof Error
              ? `${error.message} Run supabase/circle-next.sql if message search is not installed yet.`
              : 'Search is unavailable.',
          );
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <>
      <section className="card">
        <SectionHead title="Private chats" />
        <p className="small muted">
          One conversation per accepted friend. No one else can open it, and nothing is posted publicly.
        </p>
        <label className="field chat-search">
          <span>Search messages</span>
          <input
            className="input"
            value={query}
            maxLength={60}
            placeholder="Search your private chats"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {searchError && <p className="form-error">{searchError}</p>}
        {query.trim().length >= 2 && (
          <div className="chat-search-results">
            {searching && <p className="tiny muted">Searching…</p>}
            {!searching && results.length === 0 && !searchError && (
              <p className="tiny muted">No messages match that.</p>
            )}
            {results.map((hit) => (
              <button
                type="button"
                className="conversation-row"
                key={hit.id}
                onClick={() => {
                  sessionStorage.setItem('cw.jump', hit.id);
                  onOpen(hit.conversationId);
                }}
              >
                <span className="list-main">
                  <span className="mini-title">{hit.senderName}</span>
                                      <span className="tiny muted block conversation-preview">
                      <HighlightedText text={hit.body} query={query} />
                    </span>
                </span>
                <span className="tiny muted conversation-time">{relativeDate(hit.createdAt)}</span>
              </button>
            ))}
          </div>
        )}
        {chatError && <p className="form-error mt-12">{chatError}</p>}
        {loading ? (
          <div className="circle-loading"><span className="camera-spinner" aria-hidden /></div>
        ) : conversations.length === 0 ? (
          <div className="circle-empty compact">
            <span className="empty-icon"><IconSend size={22} /></span>
            <p className="display">No chats yet.</p>
            <p className="small muted">Accept a friend, then open their card and tap Message.</p>
          </div>
        ) : (
          <div className="conversation-list">
            {ordered.map((conversation) => {
              const peer =
                conversation.members.find((member) => member.id !== myId) ?? conversation.members[0];
              const online = conversation.members.some(
                (member) => member.id !== myId && member.status === 'active' && social.isOnline(member.id),
              );
              const lastSeen = online ? '' : lastSeenLabel(peer?.lastReadAt);
              const isPinned = pinnedChats.includes(conversation.id);
              return (
                <div className="conversation-row-wrap" key={conversation.id}>
                  <div
                    className="conversation-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpen(conversation.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onOpen(conversation.id);
                      }
                    }}
                  >
                    <span className="conversation-avatar">
                      {peer?.avatar ? <img src={peer.avatar} alt="" /> : initials(conversation.title) || '?'}
                      {online && (
                        <span className="online-dot is-on conversation-online" role="img" aria-label="Online" />
                      )}
                    </span>
                    <span className="list-main">
                      <span className="conversation-title-row">
                        <span className="mini-title">{conversation.title}</span>
                        {isPinned && (
                          <span className="conversation-markers" title="Pinned">
                            <IconPin size={12} />
                          </span>
                        )}
                        {conversation.muted && (
                          <span className="conversation-markers is-muted" title="Muted">
                            <IconBell size={12} />
                          </span>
                        )}
                        {conversation.unread > 0 && (
                          <span className="notify-dot conversation-dot">
                            {conversation.unread > 9 ? '9+' : conversation.unread}
                          </span>
                        )}
                      </span>
                      <span className="tiny muted block conversation-preview">
                        {conversationPreview(conversation, myId)}
                      </span>
                      {lastSeen && <span className="tiny muted block">{lastSeen}</span>}
                    </span>
                    <span className="tiny muted conversation-time">{relativeDate(conversation.updatedAt)}</span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn conversation-mute"
                    aria-label={
                      conversation.muted
                        ? `Turn alerts back on for ${conversation.title}`
                        : `Mute ${conversation.title}`
                    }
                    aria-pressed={conversation.muted}
                    title={conversation.muted ? 'Alerts muted' : 'Mute alerts'}
                    disabled={muteBusyId === conversation.id}
                    onClick={() => void toggleMute(conversation)}
                  >
                    <IconBell size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {friends.length > 0 && (
        <section className="card">
          <SectionHead title="Start a chat" action="Crews" onAction={onOpenCrews} />
          <div className="chat-friend-chips">
            {friends.map((friend) => (
              <button type="button" className="chat-friend-chip" key={friend.id} onClick={() => onMessageFriend(friend.id)}>
                <Avatar name={friend.name} avatar={friend.avatar} size={30} />
                <span>{friend.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function CrewsTab({
  crews,
  invites,
  loading,
  chatError,
  friends,
  onCreate,
  onOpen,
  onAccept,
  onDecline,
}: {
  crews: ConversationSummary[];
  invites: CrewInvite[];
  loading: boolean;
  chatError: string;
  friends: CircleProfile[];
  onCreate: () => void;
  onOpen: (id: string) => void;
  onAccept: (id: string) => Promise<void>;
  onDecline: (id: string) => Promise<void>;
}) {
  return (
    <>
      {invites.length > 0 && (
        <section className="card">
          <SectionHead title={`Crew invites · ${invites.length}`} />
          <div className="crew-invite-list">
            {invites.map((invite) => (
              <div className="crew-invite-row" key={invite.conversationId}>
                <span className="empty-icon"><IconUsers size={20} /></span>
                <span className="list-main">
                  <span className="mini-title">{invite.crewName}</span>
                  <span className="tiny muted block">
                    {invite.invitedBy} · {invite.role === 'coach' ? 'coach invite' : 'member invite'}
                  </span>
                </span>
                <span className="crew-invite-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void onAccept(invite.conversationId)}>
                    Join
                  </button>
                  <button type="button" className="text-link" onClick={() => void onDecline(invite.conversationId)}>
                    Decline
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <SectionHead title="Small crews" action="New crew" onAction={onCreate} />
        <p className="small muted">
          A crew is 2–8 accepted friends with one group chat. Invite your gym people, plan together, keep it private.
        </p>
        {chatError && <p className="form-error mt-12">{chatError}</p>}
        {loading ? (
          <div className="circle-loading"><span className="camera-spinner" aria-hidden /></div>
        ) : crews.length === 0 ? (
          <div className="circle-empty compact">
            <span className="empty-icon"><IconUsers size={22} /></span>
            <p className="display">No crews yet.</p>
            <p className="small muted">Start one with the people you actually train with.</p>
            <button type="button" className="btn btn-primary btn-sm mt-12" onClick={onCreate} disabled={friends.length === 0}>
              <IconPlus size={14} /> Create crew
            </button>
          </div>
        ) : (
          <div className="crew-card-list">
            {crews.map((crew) => (
              <button type="button" className="crew-card" key={crew.id} onClick={() => onOpen(crew.id)}>
                <span className="crew-card-icon"><IconUsers size={21} /></span>
                <span className="list-main">
                  <span className="mini-title">{crew.title}</span>
                  <span className="tiny muted block">
                    {crew.members.filter((member) => member.status === 'active').length} members
                    {crew.crew?.gym ? ` · ${crew.crew.gym}` : ''}
                  </span>
                  <span className="tiny muted block conversation-preview">{conversationPreview(crew)}</span>
                </span>
                {crew.unread > 0 ? (
                  <span className="notify-dot">{crew.unread > 9 ? '9+' : crew.unread}</span>
                ) : (
                  <IconArrowRight size={16} />
                )}
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function FriendDetail({
  friend,
  me,
  onMessage,
}: {
  friend: CircleProfile;
  me?: CircleProfile | null;
  onMessage: () => void;
}) {
  const firstName = friend.name.split(/\s+/)[0] || friend.name;
  const statsShared = friend.statsShared !== false;
  const detailLine =
    [friend.stance, friend.weightClass].filter(Boolean).join(' · ') ||
    (statsShared ? `Level ${friend.level} · ${friend.levelName}` : '');
  const rows =
    statsShared && me && me.statsShared !== false
      ? [
          { label: 'Minutes this week', mine: `${me.weekMinutes}`, theirs: `${friend.weekMinutes}` },
          { label: 'Days this week', mine: `${me.weekDays}`, theirs: `${friend.weekDays}` },
          { label: 'Day streak', mine: `${me.streak}`, theirs: `${friend.streak}` },
          { label: 'Sessions', mine: `${me.sessions}`, theirs: `${friend.sessions}` },
          { label: 'Level', mine: `${me.level}`, theirs: `${friend.level}` },
        ]
      : [];

  return (
    <div className="friend-detail">
      <div className="friend-detail-head">
        <Avatar name={friend.name} avatar={friend.avatar} size={72} />
        <div className="friend-detail-id">
          <p className="display circle-name">{friend.name}</p>
          {detailLine && <p className="tiny muted">{detailLine}</p>}
          <p className="tiny muted">
            {[friend.gym, friend.location].filter(Boolean).join(' · ') || 'No gym listed'}
          </p>
        </div>
        {statsShared && <span className="level-badge">LVL {friend.level}</span>}
      </div>
      {friend.tagline && <p className="footwork-cue">“{friend.tagline}”</p>}
      <button type="button" className="btn btn-primary friend-message-btn" onClick={onMessage}>
        <IconSend size={15} /> Message {firstName}
      </button>

      {statsShared ? (
        <>
          <div className="friend-detail-stats">
            <div>
              <span className="display">{friend.weekMinutes}</span>
              <span className="tiny muted">min this week</span>
            </div>
            <div>
              <span className="display">{friend.weekDays}</span>
              <span className="tiny muted">{friend.weekDays === 1 ? 'day this week' : 'days this week'}</span>
            </div>
            <div>
              <span className="display">{friend.streak}</span>
              <span className="tiny muted">day streak</span>
            </div>
            <div>
              <span className="display">{friend.sessions}</span>
              <span className="tiny muted">sessions</span>
            </div>
          </div>

          {rows.length > 0 && (
            <div className="friend-compare">
              <span className="eyebrow">You vs {firstName}</span>
              <div className="compare-row compare-head" aria-hidden>
                <span />
                <span>You</span>
                <span>{firstName}</span>
              </div>
              {rows.map((row) => (
                <div className="compare-row" key={row.label}>
                  <span className="tiny muted">{row.label}</span>
                  <span className="compare-value">{row.mine}</span>
                  <span className="compare-value">{row.theirs}</span>
                </div>
              ))}
            </div>
          )}

          <div className="friend-detail-totals">
            <span>
              <span className="display">{friend.totalMinutes}</span>
              <span className="tiny muted">total minutes</span>
            </span>
            <span>
              <span className="display">{friend.totalRounds}</span>
              <span className="tiny muted">total rounds</span>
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
          {friend.sessions === 0 && (
            <p className="small muted">No sessions shared yet — their totals appear here after their next workout.</p>
          )}
          <p className="tiny muted">
            Updated {relativeDate(friend.updatedAt)}. Only these shared totals are visible — their sessions, notes and
            camera data stay on their device.
          </p>
        </>
      ) : (
        <p className="friend-detail-empty small muted">
          No training totals shared yet. {firstName} has not published a synced training summary, so nothing here is
          guessed or filled in with zeroes.
        </p>
      )}
    </div>
  );
}

function QrScannerModal({
  open,
  onClose,
  onCode,
}: {
  open: boolean;
  onClose: () => void;
  onCode: (value: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeRef = useRef(false);
  const onCodeRef = useRef(onCode);
  const [error, setError] = useState('');
  const supported =
    typeof window !== 'undefined' &&
    'BarcodeDetector' in window &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  const stop = () => {
    activeRef.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    if (!open) {
      stop();
      setError('');
      return;
    }
    if (!supported) return;
    let cancelled = false;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        activeRef.current = true;
        const BarcodeDetector = (window as unknown as { BarcodeDetector: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]> } }).BarcodeDetector;
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        const tick = async () => {
          if (!activeRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes.find((code) => code.rawValue)?.rawValue;
            if (value) {
              stop();
              onCodeRef.current(value);
              return;
            }
          } catch {
            /* keep trying while the camera warms up */
          }
          window.requestAnimationFrame(() => void tick());
        };
        void tick();
      } catch (scanError) {
        setError(scanError instanceof Error ? scanError.message : 'Camera access was not available.');
      }
    };
    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, [open, supported]);

  return (
    <Modal open={open} onClose={onClose} title="Scan a Circle QR">
      {!supported ? (
        <p className="small muted">
          This browser cannot scan QR codes. Paste your friend&apos;s code or invite link in the Add a friend field.
        </p>
      ) : (
        <>
          <div className="qr-scanner">
            <video ref={videoRef} muted playsInline aria-label="Camera preview" />
            <span className="qr-scanner-frame" aria-hidden />
          </div>
          <p className="small muted">Point the camera at a CORNERWORK invite. You still choose to send a request.</p>
          {error && <p className="form-error">{error}</p>}
        </>
      )}
    </Modal>
  );
}

function CreateCrewModal({
  open,
  onClose,
  friends,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  friends: CircleProfile[];
  onCreated: (conversationId: string) => void;
}) {
  const social = useSocial();
  const [name, setName] = useState('');
  const [gym, setGym] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setName('');
      setGym('');
      setDescription('');
      setSelectedIds([]);
      setError('');
    }
  }, [open]);

  const create = async () => {
    setBusy(true);
    setError('');
    const result = await social.createCrew({ name, gym, description, memberIds: selectedIds });
    setBusy(false);
    if (!result.ok || !result.conversationId) {
      setError(result.message);
      return;
    }
    onCreated(result.conversationId);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New crew"
      footer={
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !name.trim() || selectedIds.length === 0} onClick={() => void create()}>
            Create crew
          </button>
        </div>
      }
    >
      <label className="field">
        <span className="eyebrow">Crew name</span>
        <input className="input" maxLength={40} value={name} placeholder="e.g. Tuesday sparring" onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="field">
        <span className="eyebrow">Gym (optional)</span>
        <input className="input" maxLength={60} value={gym} placeholder="e.g. Northside Boxing" onChange={(event) => setGym(event.target.value)} />
      </label>
      <label className="field">
        <span className="eyebrow">What is this crew for? (optional)</span>
        <input className="input" maxLength={200} value={description} placeholder="e.g. Tuesday and Thursday rounds" onChange={(event) => setDescription(event.target.value)} />
      </label>
      <p className="eyebrow">Invite friends</p>
      <p className="tiny muted">They must accept before they see the crew chat. Up to 8 people including you.</p>
      <div className="crew-candidates">
        {friends.map((friend) => {
          const checked = selectedIds.includes(friend.id);
          return (
            <label className={`crew-candidate${checked ? ' is-on' : ''}`} key={friend.id}>
              <Avatar name={friend.name} avatar={friend.avatar} size={36} />
              <span className="list-main">
                <span className="mini-title">{friend.name}</span>
                <span className="tiny muted block">{friend.gym || friend.levelName}</span>
              </span>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && selectedIds.length >= 7}
                onChange={() =>
                  setSelectedIds((current) =>
                    current.includes(friend.id) ? current.filter((value) => value !== friend.id) : [...current, friend.id],
                  )
                }
              />
            </label>
          );
        })}
      </div>
      {friends.length === 0 && <p className="small muted">Add an accepted friend first.</p>}
      {error && <p className="form-error">{error}</p>}
    </Modal>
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
