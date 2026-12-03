import { t, tr, localeFor } from '../lib/i18n.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChatMessage,
  ConversationData,
  ConversationMember,
  CustomWorkout,
  MessageSearchHit,
  VoiceNoteMeta,
  WeeklyPact,
} from '../types.ts';
import { useSocial } from '../lib/social.tsx';
import { useStore } from '../lib/store.tsx';
import { programById } from '../data/programs.ts';
import {
  blockRest,
  blockRounds,
  customPlan,
  customWorkoutType,
  workoutFromPayload,
  workoutSeconds,
  workoutSharePayload,
} from '../lib/custom.ts';
import { launch } from '../lib/start.ts';
import { coachAudio } from '../lib/audio.ts';
import { lastSeenLabel } from '../lib/format.ts';
import { presenceStatusLabel } from '../lib/socialMaps.ts';
import {
  IconArrowDown,
  IconArrowRight,
  IconBell,
  IconMic,
  IconPin,
  IconSearch,
  IconSend,
  IconTimer,
  IconUsers,
} from '../components/Icons.tsx';
import { BackButton, Chip, HighlightedText, Modal } from '../components/ui.tsx';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

function timeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(localeFor(), { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return t('Today');
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(localeFor(), { weekday: 'short', month: 'short', day: 'numeric' });
}

function receiptLabel(message: ChatMessage, members: ConversationMember[], myId?: string) {
  if (!myId || message.senderId !== myId || message.deletedAt) return '';
  const others = members.filter((member) => member.id !== myId && member.status === 'active');
  if (!others.length) return '';
  const readBy = others.filter(
    (member) => member.lastReadAt && new Date(member.lastReadAt).getTime() >= new Date(message.createdAt).getTime(),
  ).length;
  if (readBy === 0) return 'Sent';
  if (readBy === others.length) return others.length === 1 ? t('Seen') : t('Seen by everyone');
  return `Seen by ${readBy}`;
}

function durationLabel(seconds: number) {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function VoiceBubble({ payload }: { payload: Record<string, unknown> }) {
  const social = useSocial();
  const voice = (payload.voice ?? {}) as VoiceNoteMeta;
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(
    () => () => {
      audioRef.current?.pause();
    },
    [],
  );

  if (voice.expired || !voice.path) {
    return (
      <span className="voice-note is-expired">
        <IconMic size={16} />
        <span>{voice.expired ? t('Voice note expired after 30 days') : t('Voice note unavailable')}</span>
      </span>
    );
  }

  const open = async () => {
    if (loading) return;
    if (url) {
      void audioRef.current?.play().catch(() => undefined);
      return;
    }
    setLoading(true);
    setError('');
    const result = await social.voiceUrl(voice.path!);
    setLoading(false);
    if (!result.url) {
      setError(result.error ?? t('This voice note could not be opened.'));
      return;
    }
    setUrl(result.url);
  };

  return (
    <span className="voice-note">
      {!url ? (
        <button
          type="button"
          className="voice-play"
          aria-label={t('Play voice note')}
          disabled={loading}
          onClick={() => void open()}
        >
          <span className="voice-play-icon">▶</span>
          <span>{loading ? t('Opening…') : t('Play voice note')}</span>
        </button>
      ) : (
        <audio ref={audioRef} className="voice-audio" controls src={url} preload="metadata" />
      )}
      <span className="voice-meta">
        {t('{duration} · private audio · clears after 30 days', {
          duration: durationLabel(Number(voice.duration) || 0),
        })}
      </span>
      {error && <span className="voice-error">{error}</span>}
    </span>
  );
}

function MessageBubble({
  message,
  mine,
  showSender,
  receipt,
  onOpenWorkouts,
  onStartWorkout,
  onEdit,
  onReport,
}: {
  message: ChatMessage;
  mine: boolean;
  showSender: boolean;
  receipt?: string;
  onOpenWorkouts: () => void;
  onStartWorkout: (workout: CustomWorkout) => void;
  onEdit?: () => void;
  onReport?: () => void;
}) {
  const { saveCustomWorkout } = useStore();
  const [savedWorkout, setSavedWorkout] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const sharedWorkout =
    message.kind === 'workout' ? workoutFromPayload(message.payload.workout) : null;

  if (message.kind === 'system') {
    return (
      <div className="chat-system">
        <span>{message.body}</span>
      </div>
    );
  }
  return (
    <div className={`chat-line${mine ? ' is-mine' : ''}`}>
      {!mine && showSender && (
        <span className="chat-sender-avatar" aria-hidden>
          {message.senderAvatar ? (
            <img src={message.senderAvatar} alt="" />
          ) : (
            initials(message.senderName) || '?'
          )}
        </span>
      )}
      <div className={`chat-bubble${mine ? ' is-mine' : ''}${message.deletedAt ? ' is-deleted' : ''}`}>
        {!mine && showSender && <span className="chat-sender-name">{message.senderName}</span>}
        {message.deletedAt ? (
          <span className="chat-text">{t('Message removed')}</span>
        ) : message.kind === 'voice' ? (
          <VoiceBubble payload={message.payload} />
        ) : message.kind === 'workout' || message.kind === 'plan' ? (
          <span className="chat-share-card">
            <span className="eyebrow">{message.kind === 'plan' ? t('Training plan') : t('Workout')}</span>
            <span className="mini-title">{String(message.payload.title ?? message.body)}</span>
            {typeof message.payload.summary === 'string' && (
              <span className="tiny muted">{message.payload.summary}</span>
            )}
            {sharedWorkout && (
              <button
                type="button"
                className="text-link"
                onClick={() => setPreviewOpen(true)}
              >
                View workout
              </button>
            )}
            {savedWorkout && (
              <button type="button" className="text-link" onClick={onOpenWorkouts}>
                {t("Open my workouts")}
              </button>
            )}
            {sharedWorkout && (
              <Modal
                open={previewOpen}
                onClose={() => setPreviewOpen(false)}
                title={sharedWorkout.name}
                footer={
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setPreviewOpen(false)}
                    >
                      {t("Close")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setPreviewOpen(false);
                        onStartWorkout(sharedWorkout);
                      }}
                    >
                      Start now
                    </button>
                  </div>
                }
              >
                <div className="goal-rows">
                  <div className="goal-row">
                    <span className="tiny muted">{t('Length')}</span>
                    <span className="small">{durationLabel(workoutSeconds(sharedWorkout))}</span>
                  </div>
                  <div className="goal-row">
                    <span className="tiny muted">{t('Exercises')}</span>
                    <span className="small">{sharedWorkout.blocks.length}</span>
                  </div>
                </div>
                <div className="logged-sets mt-12">
                  {sharedWorkout.blocks.map((block) => (
                    <div className="logged-set-row" key={block.id}>
                      <span className="small">{block.label}</span>
                      <span className="tiny muted">
                        {blockRounds(block)} × {durationLabel(block.seconds)}
                        {block.reps ? ` · ${block.reps} reps` : ' · timed'}
                        {blockRest(block) ? ` · ${blockRest(block)}s rest` : ''}
                      </span>
                    </div>
                  ))}
                </div>
                {sharedWorkout.note && <p className="tiny muted mt-12">{sharedWorkout.note}</p>}
                {!mine && <p className="tiny muted mt-12">{t('Starting it here does not save it — save first if you want it in My workouts.')}</p>}
                {!mine && (
                  <div className="circle-actions mt-12">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savedWorkout}
                      onClick={() => {
                        saveCustomWorkout(sharedWorkout);
                        setSavedWorkout(true);
                      }}
                    >
                      {savedWorkout ? t('Saved to my workouts') : t('Save to my workouts')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        if (!savedWorkout) saveCustomWorkout(sharedWorkout);
                        setSavedWorkout(true);
                        setPreviewOpen(false);
                        onStartWorkout(sharedWorkout);
                      }}
                    >
                      {t("Save & start")}
                    </button>
                  </div>
                )}
              </Modal>
            )}
          </span>
        ) : (
          <span className="chat-text">{message.body}</span>
        )}
        <span className="chat-time">
          {timeLabel(message.createdAt)}
          {message.editedAt ? ' · edited' : ''}
          {message.deletedAt ? ' · removed' : ''}
        </span>
        {receipt && <span className="chat-receipt">{receipt}</span>}
        {!message.deletedAt && (onEdit || onReport) && (
          <span className="chat-message-actions">
            {onEdit && (
              <button type="button" className="text-link" onClick={onEdit}>
                Edit
              </button>
            )}
            {onReport && (
              <button type="button" className="text-link danger-text" onClick={onReport}>
                {t('Report')}
              </button>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

const QUICK_REPLIES = ['On my way', 'Good session!', 'Same time tomorrow?'] as const;

const REPORT_LABELS: Record<string, string> = {
  harassment: 'Harassment',
  spam: 'Spam',
  inappropriate: 'Inappropriate content',
  other: 'Other',
};

export default function Chat({ id, navigate, back }: { id: string; navigate: (path: string) => void; back: () => void }) {
  const social = useSocial();
  const { state, update } = useStore();
  const [data, setData] = useState<ConversationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [body, setBody] = useState(() => {
    try {
      return localStorage.getItem(`cw.draft.${id}`) ?? '';
    } catch {
      return '';
    }
  });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [muteBusy, setMuteBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<MessageSearchHit[]>([]);
  const [searchingHits, setSearchingHits] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  const [atBottom, setAtBottom] = useState(true);
  const [unreadAnchorId, setUnreadAnchorId] = useState('');
  const [pactOpen, setPactOpen] = useState(false);
  const [pact, setPact] = useState<WeeklyPact | null>(null);
  const [pactDays, setPactDays] = useState(3);
  const [pactNote, setPactNote] = useState('');
  const [pactBusy, setPactBusy] = useState(false);
  const [pactError, setPactError] = useState('');
  const [activityMessage, setActivityMessage] = useState('');
  const [activityBusy, setActivityBusy] = useState(false);
  const [editTarget, setEditTarget] = useState<ChatMessage | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [reportTarget, setReportTarget] = useState<ChatMessage | null>(null);
  const [reportReason, setReportReason] = useState('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingSecondsRef = useRef(0);
  const cancelRecordingRef = useRef(false);
  const myId = social.session?.user.id;

  const load = async (showLoading = false) => {
    // The session restores asynchronously on a fresh load; wait for it instead of
    // reporting the chat as missing.
    if (!social.session) return;
    if (showLoading) setLoading(true);
    try {
      const next = await social.loadConversation(id);
      if (!next) {
        setError(t('This conversation is not available.'));
        setData(null);
      } else {
        setData((current) => {
          if (!current || current.conversation.id !== next.conversation.id) return next;
          const oldest = next.messages[0]?.createdAt;
          if (!oldest) return next;
          const boundary = new Date(oldest).getTime();
          const older = current.messages.filter((message) => new Date(message.createdAt).getTime() < boundary);
          if (!older.length) return next;
          const seen = new Set(next.messages.map((message) => message.id));
          return {
            ...next,
            messages: [...older.filter((message) => !seen.has(message.id)), ...next.messages],
          };
        });
        setHasOlder((current) => current && next.messages.length >= 50);
        setError('');
        if (showLoading) {
          void social.loadMessageEdits(id).then((edits) => {
            if (!Object.keys(edits).length) return;
            setData((current) =>
              current
                ? {
                    ...current,
                    messages: current.messages.map((message) =>
                      edits[message.id] ? { ...message, editedAt: edits[message.id] } : message,
                    ),
                  }
                : current,
            );
          });
        }
        if (next.conversation.myStatus === 'active') {
          void social.markConversationRead(id);
        }
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('The chat could not be loaded.'));
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    setError('');
    setSendError('');
    setHasOlder(true);
    setUnreadAnchorId('');
    setPact(null);
    setActivityMessage('');
    void load(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 4000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, social.session?.user.id]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!searchOpen || trimmed.length < 2) {
      setSearchHits([]);
      setSearchingHits(false);
      setSearchError('');
      return;
    }
    if (!social.session) {
      setSearchHits([]);
      setSearchingHits(false);
      setSearchError(t('Message search is unavailable while you are signed out.'));
      return;
    }
    let cancelled = false;
    setSearchingHits(true);
    const timer = window.setTimeout(() => {
      void social
        .searchMessages(trimmed)
        .then((hits) => {
          if (cancelled) return;
          setSearchHits(hits);
          setSearchError('');
        })
        .catch((searchFailure) => {
          if (cancelled) return;
          const raw = searchFailure instanceof Error ? searchFailure.message : '';
          setSearchHits([]);
          setSearchError(raw && raw !== '[object Object]' ? raw : t('Search is unavailable right now.'));
        })
        .finally(() => {
          if (!cancelled) setSearchingHits(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, searchQuery]);

  // Keep an unsent draft per conversation so leaving the screen does not lose it.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (body.trim()) localStorage.setItem(`cw.draft.${id}`, body);
        else localStorage.removeItem(`cw.draft.${id}`);
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [body, id]);

  const messages = data?.messages ?? [];
  const lastId = messages[messages.length - 1]?.id ?? '';
  useEffect(() => {
    if (!lastId || lastId === lastMessageRef.current) return;
    lastMessageRef.current = lastId;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [lastId]);

  // First message the other side sent after this device last read the chat.
  const firstUnreadId = useMemo(() => {
    if (!data) return '';
    const readAt = data.members.find((member) => member.id === myId)?.lastReadAt;
    return (
      data.messages.find((message) => message.senderId !== myId && (!readAt || message.createdAt > readAt))?.id ?? ''
    );
  }, [data, myId]);

  // The divider has to survive the read marker being written: after the next
  // poll the member's lastReadAt is "now", but this visit should still show
  // where the new messages began.
  useEffect(() => {
    if (!firstUnreadId || unreadAnchorId) return;
    setUnreadAnchorId(firstUnreadId);
  }, [firstUnreadId, unreadAnchorId]);

  const unreadCount = useMemo(() => {
    if (!unreadAnchorId) return 0;
    const start = messages.findIndex((message) => message.id === unreadAnchorId);
    if (start < 0) return 0;
    return messages.slice(start).filter((message) => message.senderId !== myId).length;
  }, [messages, unreadAnchorId, myId]);

  // Open at the first unread message (or the one a search hit asked for) once.
  const jumpedRef = useRef(false);
  useEffect(() => {
    if (jumpedRef.current || !data || !messages.length) return;
    const fromSearch = sessionStorage.getItem('cw.jump');
    const targetId = fromSearch || unreadAnchorId || firstUnreadId;
    if (!targetId) {
      jumpedRef.current = true;
      return;
    }
    const node = document.getElementById(`m-${targetId}`);
    if (!node) {
      // A search hit older than the loaded page: drop the key so it cannot
      // leak into another chat, and let the list sit at the newest message.
      if (fromSearch) sessionStorage.removeItem('cw.jump');
      return;
    }
    jumpedRef.current = true;
    node.scrollIntoView({ block: 'center', behavior: 'auto' });
    if (fromSearch) {
      sessionStorage.removeItem('cw.jump');
      node.classList.add('chat-mid-flash');
      window.setTimeout(() => node.classList.remove('chat-mid-flash'), 1600);
    }
  }, [data, messages.length, firstUnreadId, unreadAnchorId]);

  const onScroll = () => {
    const node = scrollRef.current;
    if (!node) return;
    setAtBottom(node.scrollHeight - node.scrollTop - node.clientHeight < 60);
  };

  const jumpToLatest = () => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
    setAtBottom(true);
    // Smooth scrolling is cancelled when the tab is backgrounded; snap if it did not land.
    window.setTimeout(() => {
      const current = scrollRef.current;
      if (current && current.scrollHeight - current.scrollTop - current.clientHeight > 8) {
        current.scrollTop = current.scrollHeight;
      }
    }, 500);
  };

  const flashMessage = (messageId: string) => {
    const node = document.getElementById(`m-${messageId}`);
    if (!node) {
      setActivityMessage(t('That message is older than the loaded history. Load older messages to see it.'));
      return;
    }
    node.scrollIntoView({ block: 'center', behavior: 'auto' });
    node.classList.add('chat-mid-flash');
    window.setTimeout(() => node.classList.remove('chat-mid-flash'), 1600);
  };

  const send = async () => {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    const result = await social.sendMessage(id, text);
    setSending(false);
    if (!result.ok) {
      setSendError(result.message);
      return;
    }
    setBody('');
    try {
      localStorage.removeItem(`cw.draft.${id}`);
    } catch {
      /* drafts are best effort */
    }
    if (result.queued) {
      setActivityMessage(result.message);
      return;
    }
    await load();
  };

  const loadOlder = async () => {
    const first = messages[0];
    if (!first || olderLoading) return;
    setOlderLoading(true);
    try {
      const older = await social.loadConversation(id, first.createdAt);
      const olderMessages = older?.messages ?? [];
      if (!olderMessages.length) {
        setHasOlder(false);
      } else {
        setData((current) => {
          if (!current) return current;
          const seen = new Set(current.messages.map((message) => message.id));
          return {
            ...current,
            messages: [...olderMessages.filter((message) => !seen.has(message.id)), ...current.messages],
          };
        });
        if (olderMessages.length < 50) setHasOlder(false);
      }
    } catch {
      setHasOlder(false);
    } finally {
      setOlderLoading(false);
    }
  };

  const openPact = async () => {
    setPactError('');
    setActivityMessage('');
    setPactOpen(true);
    try {
      const next = await social.loadPact(id);
      setPact(next);
      if (next) {
        setPactDays(next.targetDays);
        setPactNote(next.note ?? '');
      }
    } catch {
      setPactError(t('The weekly pact could not be loaded. Run supabase/circle-next.sql if you have not yet.'));
    }
  };

  const savePact = async () => {
    if (pactBusy) return;
    setPactBusy(true);
    setPactError('');
    const result = await social.setPact(id, pactDays, pactNote);
    setPactBusy(false);
    if (!result.ok) {
      setPactError(result.message);
      return;
    }
    setActivityMessage(result.message);
    try {
      setPact(await social.loadPact(id));
    } catch {
      /* keep the saved form values */
    }
  };

  const dropPact = async () => {
    if (pactBusy) return;
    setPactBusy(true);
    const result = await social.clearPact(id);
    setPactBusy(false);
    if (!result.ok) {
      setPactError(result.message);
      return;
    }
    setPact(null);
    setActivityMessage(result.message);
  };

  const nudge = async (message = '') => {
    if (activityBusy) return;
    setActivityBusy(true);
    setPactError('');
    const result = await social.sendNudge(id);
    setActivityBusy(false);
    setActivityMessage(result.ok ? (message || result.message) : result.message);
  };

  const saveEdit = async () => {
    if (!editTarget || editBusy) return;
    setEditBusy(true);
    setEditError('');
    const result = await social.editMessage(editTarget.id, editBody);
    setEditBusy(false);
    if (!result.ok) {
      setEditError(result.message);
      return;
    }
    const editedAt = new Date().toISOString();
    setData((current) =>
      current
        ? {
            ...current,
            messages: current.messages.map((message) =>
              message.id === editTarget.id ? { ...message, body: editBody.trim(), editedAt } : message,
            ),
          }
        : current,
    );
    setEditTarget(null);
  };

  const sendReport = async () => {
    if (!reportTarget || reportBusy) return;
    setReportBusy(true);
    setReportError('');
    const result = await social.reportUser(reportTarget.senderId, reportReason, reportDetails, {
      messageId: reportTarget.id,
      conversationId: id,
    });
    setReportBusy(false);
    if (!result.ok) {
      setReportError(result.message);
      return;
    }
    setReportTarget(null);
    setActivityMessage(result.message);
  };

  const trainNow = async () => {
    if (activityBusy) return;
    setActivityBusy(true);
    setActivityMessage('');
    const result = await social.sendMessage(id, 'Train now? I am heading in.', 'text');
    if (!result.ok) {
      setActivityBusy(false);
      setActivityMessage(result.message);
      return;
    }
    await social.sendNudge(id);
    setActivityBusy(false);
    setActivityMessage(t('Invite sent. It reaches them as a chat message and a nudge.'));
    if (!result.queued) await load();
  };

  const recentSessions = useMemo(
    () => [...state.sessions].sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()).slice(0, 3),
    [state.sessions],
  );
  const activeProgram = state.program ? programById(state.program.id) : undefined;

  const startSharedWorkout = (workout: CustomWorkout) => {
    launch(customPlan(workout, customWorkoutType(workout)), navigate);
  };

  const releaseRecordingStream = () => {
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    // iOS needs the record-capable session for the microphone, then playback
    // again so timer bells stay audible after the voice note is sent.
    coachAudio.setSession('playback');
  };

  const sendVoiceBlob = async (blob: Blob, duration: number) => {
    setVoiceBusy(true);
    setSendError('');
    const result = await social.sendVoiceNote(id, blob, duration);
    setVoiceBusy(false);
    if (!result.ok) {
      setSendError(result.message);
      return;
    }
    await load();
  };

  const stopRecording = (cancel = false) => {
    cancelRecordingRef.current = cancel;
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      releaseRecordingStream();
      setRecording(false);
    }
  };

  const startRecording = async () => {
    if (recording || voiceBusy) return;
    setSendError('');
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setSendError(t('Voice notes are not supported in this browser.'));
      return;
    }
    try {
      coachAudio.setSession('play-and-record');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordingChunksRef.current = [];
      cancelRecordingRef.current = false;
      recordingSecondsRef.current = 0;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordingChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const duration = Math.max(1, recordingSecondsRef.current);
        const cancelled = cancelRecordingRef.current;
        recordingChunksRef.current = [];
        releaseRecordingStream();
        recorderRef.current = null;
        setRecording(false);
        setRecordSeconds(0);
        if (!cancelled && blob.size > 0) void sendVoiceBlob(blob, duration);
      };
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordSeconds(recordingSecondsRef.current);
        if (recordingSecondsRef.current >= 120) stopRecording(false);
      }, 1000);
    } catch (recordError) {
      releaseRecordingStream();
      setRecording(false);
      setSendError(
        recordError instanceof Error && /permission|denied/i.test(recordError.message)
          ? t('Microphone permission was blocked. Allow it in your browser settings and try again.')
          : t('The microphone could not start. Try again.'),
      );
    }
  };

  useEffect(
    () => () => {
      cancelRecordingRef.current = true;
      if (recordingTimerRef.current !== null) window.clearInterval(recordingTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const share = async (kind: 'workout' | 'plan', body: string, payload: Record<string, unknown>) => {
    if (shareBusy) return;
    setShareBusy(true);
    setSendError('');
    const result = await social.sendMessage(id, body, kind, payload);
    setShareBusy(false);
    if (!result.ok) {
      setSendError(result.message);
      return;
    }
    setShareOpen(false);
    await load();
  };

  const toggleMute = async () => {
    if (!data || muteBusy) return;
    const nextMuted = !data.conversation.muted;
    setMuteBusy(true);
    const result = await social.setConversationMuted(id, nextMuted);
    setMuteBusy(false);
    if (!result.ok) {
      setSendError(result.message);
      return;
    }
    setData((current) =>
      current ? { ...current, conversation: { ...current.conversation, muted: nextMuted } } : current,
    );
  };

  const pinned = state.pinnedChats.includes(id);
  const togglePin = () => {
    update({
      pinnedChats: pinned
        ? state.pinnedChats.filter((chatId) => chatId !== id)
        : [...state.pinnedChats, id],
    });
  };

  const title = data?.conversation.title ?? t('Chat');
  const isCrew = data?.conversation.kind === 'crew';
  const activeMembers = useMemo(
    () => (data?.members ?? []).filter((member) => member.status === 'active'),
    [data?.members],
  );
  const memberCount = activeMembers.length || 1;
  const peerOnline = !isCrew && social.isOnline(data?.conversation.peerId);
  const peerLastSeen =
    !isCrew && !peerOnline ? lastSeenLabel(activeMembers.find((member) => member.id !== myId)?.lastReadAt) : '';
  const crewOnline = isCrew
    ? activeMembers.filter((member) => member.id !== myId && social.isOnline(member.id)).length
    : 0;
  const showOnline = !isCrew || crewOnline > 0;
  const statusLine = isCrew
    ? `${crewOnline} online · `
    : peerOnline
      ? t('Online · ')
      : peerLastSeen
        ? `${peerLastSeen} · `
        : t('Offline · ');
  const typingNames = social.typingIn(id);
  const typingLabel =
    typingNames.length === 0
      ? ''
      : typingNames.length === 1
        ? `${typingNames[0]} is typing…`
        : `${typingNames.length} people are typing…`;
  const peerGym = isCrew ? null : social.gymFor(data?.conversation.peerId);
  const canTrainNow = isCrew ? crewOnline > 0 : peerOnline || Boolean(peerGym);
  const pendingHere = social.pending.filter((item) => item.conversationId === id);

  return (
    <div className="screen chat-screen">
      <header className="chat-head">
        <BackButton onClick={back} />
        <div className="chat-head-main">
          <div className="chat-head-title-row">
            <h1 className="display">{title}</h1>
            {isCrew && (
              <span className="chat-member-count">
                <IconUsers size={13} /> {memberCount}
              </span>
            )}
          </div>
          <span className="tiny muted chat-status">
            {showOnline && (
              <span className={`online-dot${isCrew || peerOnline ? ' is-on' : ''}`} aria-hidden />
            )}
            <span>
              {typingLabel || statusLine}
              {peerGym ? `${presenceStatusLabel(peerGym)} · ` : ''}
              {data?.conversation.crew?.gym || (isCrew ? t('Private crew chat') : t('Private chat'))}
              {isCrew ? t(' · only this crew can see it') : t(' · only you two can see it')}
            </span>
          </span>
        </div>
        {data?.conversation.myStatus === 'active' && (
          <button
            type="button"
            className={`icon-btn${pinned ? ' is-active' : ''}`}
            aria-label={pinned ? t('Unpin this chat') : t('Pin this chat')}
            aria-pressed={pinned}
            title={pinned ? t('Unpin chat') : t('Pin chat')}
            onClick={togglePin}
          >
            <IconPin size={18} />
          </button>
        )}
        {!isCrew && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Search messages')}
            aria-expanded={searchOpen}
            title={t('Search messages')}
            onClick={() => {
              setSearchError('');
              setSearchOpen((open) => !open);
            }}
          >
            <IconSearch size={18} />
          </button>
        )}
        {data?.conversation.myStatus === 'active' && (
          <button
            type="button"
            className={`icon-btn${data.conversation.muted ? ' is-muted' : ''}`}
            aria-label={data.conversation.muted ? t('Turn alerts back on') : t('Mute alerts for this chat')}
            aria-pressed={data.conversation.muted}
            title={data.conversation.muted ? t('Alerts muted') : t('Mute alerts')}
            disabled={muteBusy}
            onClick={() => void toggleMute()}
          >
            <IconBell size={18} />
          </button>
        )}
        {isCrew && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Crew details')}
            onClick={() => navigate(`crew/${id}`)}
          >
            <IconArrowRight size={18} />
          </button>
        )}
      </header>

      {searchOpen && (
        <section className="card chat-search-panel">
          <label className="field chat-search">
            <span>{t('Search messages')}</span>
            <input
              className="input"
              type="search"
              value={searchQuery}
              maxLength={60}
              placeholder={t('Search your messages')}
              aria-label={t('Search your messages')}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </label>
          {searchError && <p className="form-error">{searchError}</p>}
          {searchError && (
            <p className="tiny muted">{t('Search runs across your private conversations.')}</p>
          )}
          {!searchError && searchQuery.trim().length >= 2 && (
            <div className="chat-search-results">
              {searchingHits && <p className="tiny muted">{t('Searching…')}</p>}
              {!searchingHits && !searchHits.length && <p className="tiny muted">{t('No messages match that.')}</p>}
              {searchHits.map((hit) => (
                <button
                  type="button"
                  className="conversation-row"
                  key={hit.id}
                  onClick={() => {
                    setSearchOpen(false);
                    if (hit.conversationId !== id) {
                      sessionStorage.setItem('cw.jump', hit.id);
                      navigate(`chat/${hit.conversationId}`);
                      return;
                    }
                    setActivityMessage('');
                    flashMessage(hit.id);
                  }}
                >
                  <span className="list-main">
                    <span className="mini-title">{hit.senderName}</span>
                    <span className="tiny muted block conversation-preview">
                      <HighlightedText text={hit.body} query={searchQuery} />
                    </span>
                  </span>
                  <span className="tiny muted conversation-time">{dayLabel(hit.createdAt)}</span>
                </button>
              ))}
            </div>
          )}
          {!searchError && searchQuery.trim().length < 2 && (
            <p className="tiny muted">{t('Two letters starts the search. It covers your private chats; crews are not included.')}</p>
          )}
        </section>
      )}

      {data?.cachedAt && (
        <p className="notice chat-cached" role="status">
          Showing saved messages from{' '}
          {new Date(data.cachedAt).toLocaleString(localeFor(), { hour: 'numeric', minute: '2-digit' })}. Anything you send is
          queued until you reconnect.
        </p>
      )}

      {loading && (
        <section className="card circle-loading chat-state">
          <span className="camera-spinner" aria-hidden />
          <p className="small muted">{t('Opening your conversation…')}</p>
        </section>
      )}

      {(error || social.chatError) && !loading && (
        <section className="card circle-error">
          <span className="eyebrow accent-text">{t('Chat needs attention')}</span>
          <p className="small">{error || social.chatError}</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => void load(true)}>
            {t('Try again')}
          </button>
        </section>
      )}

      {!loading && data && data.conversation.myStatus !== 'active' && (
        <section className="card circle-empty">
          <p className="display">{t('Accept the crew invite first.')}</p>
          <p className="small muted">{t('The chat opens after you join.')}</p>
          <button type="button" className="btn btn-primary btn-sm mt-12" onClick={() => navigate('circle/chats')}>
            {t("Back to Circle")}
          </button>
        </section>
      )}

      {!loading && data && data.conversation.myStatus === 'active' && (
        <>
          <div className="chat-scroll" ref={scrollRef} aria-live="polite" onScroll={onScroll}>
            {messages.length > 0 && hasOlder && (
              <button
                type="button"
                className="text-link chat-older"
                disabled={olderLoading}
                onClick={() => void loadOlder()}
              >
                {olderLoading ? t('Loading older messages…') : t('Load older messages')}
              </button>
            )}
            {messages.length === 0 ? (
              <section className="chat-empty">
                <span className="empty-icon">
                  <IconSend size={22} />
                </span>
                <p className="display">{isCrew ? t('Start the crew chat.') : t('Say hello.')}</p>
                <p className="small muted">
                  {isCrew
                    ? t('A quick check-in, a session time, or a bit of encouragement.')
                    : t('You both accepted the Circle. This chat stays between the two of you.')}
                </p>
              </section>
            ) : (
              messages.map((message, index) => {
                const previous = messages[index - 1];
                const showDay =
                  !previous || new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
                const showSender =
                  isCrew &&
                  (!previous ||
                    previous.senderId !== message.senderId ||
                    new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() > 5 * 60 * 1000);
                return (
                  <div key={message.id} id={`m-${message.id}`}>
                    {showDay && (
                      <div className="chat-day">
                        <span>{dayLabel(message.createdAt)}</span>
                      </div>
                    )}
                    {message.id === (unreadAnchorId || firstUnreadId) && (
                      <div className="chat-unread">
                        <span>{t('New messages')}</span>
                      </div>
                    )}
                    <MessageBubble
                      message={message}
                      mine={message.senderId === myId}
                      showSender={showSender}
                      receipt={receiptLabel(message, activeMembers, myId)}
                      onOpenWorkouts={() => navigate('custom')}
                      onStartWorkout={startSharedWorkout}
                      onEdit={
                        message.kind === 'text' && message.senderId === myId && !message.deletedAt
                          ? () => {
                              setEditTarget(message);
                              setEditBody(message.body);
                              setEditError('');
                            }
                          : undefined
                      }
                      onReport={
                        message.kind !== 'system' && message.senderId !== myId
                          ? () => {
                              setReportTarget(message);
                              setReportReason('harassment');
                              setReportDetails('');
                              setReportError('');
                            }
                          : undefined
                      }
                    />
                  </div>
                );
              })
            )}
            {pendingHere.map((item) => {
              const seconds = Math.max(1, Math.round(Number(item.payload.duration ?? 1)));
              return (
                <div className="chat-line is-mine" key={item.id}>
                  <div className="chat-bubble is-mine is-pending">
                    <span className="chat-text">
                      {item.kind === 'voice'
                        ? `Voice note · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
                        : item.body}
                    </span>
                    <span className="chat-time">{t('Waiting to send')}</span>
                  </div>
                </div>
              );
            })}
            {messages.length > 0 && !atBottom && (
              <button
                type="button"
                className="chat-jump"
                aria-label={unreadCount ? `Jump to the latest message, ${unreadCount} new` : t('Jump to the latest message')}
                onClick={jumpToLatest}
              >
                <IconArrowDown size={14} /> Latest{unreadCount ? ` · ${unreadCount} new` : ''}
              </button>
            )}
          </div>

          <div className="chat-composer-wrap">
            <div className="chat-quick-links">
              <button
                type="button"
                className="text-link chat-share-trigger"
                onClick={() => {
                  setSendError('');
                  setShareOpen(true);
                }}
              >
                <IconTimer size={13} /> {t('Share a workout or plan')}
              </button>
              <button type="button" className="text-link" onClick={() => void openPact()}>
                {pact ? `Pact · ${pact.targetDays} days` : t('Weekly pact')}
              </button>
              <button type="button" className="text-link" disabled={activityBusy} onClick={() => void nudge()}>
                {t('Nudge')}
              </button>
            </div>
            <div className="chat-quick-links chat-quick-replies">
              {QUICK_REPLIES.map((text) => (
                <button
                  type="button"
                  key={text}
                  className="text-link"
                  onClick={() => setBody((current) => (current.trim() ? `${current.trim()} ${tr(text)}` : tr(text)))}
                >
                  {tr(text)}
                </button>
              ))}
              {canTrainNow && (
                <button type="button" className="text-link accent-text" disabled={activityBusy} onClick={() => void trainNow()}>
                  Train now
                </button>
              )}
            </div>
            {activityMessage && <p className="tiny muted chat-activity">{activityMessage}</p>}
            {pendingHere.length > 0 && (
              <p className="tiny muted chat-activity">
                {pendingHere.length === 1 ? t('One message is') : `${pendingHere.length} messages are`} waiting for a connection.{' '}
                <button type="button" className="text-link" onClick={() => void social.flushOutbox()}>
                  Retry now
                </button>
              </p>
            )}
            {sendError && (
              <p className="form-error" role="alert">
                {sendError}
              </p>
            )}
            {voiceBusy && <p className="tiny muted chat-voice-status">{t('Sending voice note…')}</p>}
            {recording ? (
              <div className="chat-composer voice-recording" role="group" aria-label={t('Voice note recording')}>
                <span className="voice-recording-dot" aria-hidden />
                <span className="voice-recording-time">{durationLabel(recordSeconds)} / 2:00</span>
                <button type="button" className="text-link" onClick={() => stopRecording(true)}>
                  {t('Cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={voiceBusy || recordSeconds < 1}
                  onClick={() => stopRecording(false)}
                >
                  Send voice
                </button>
              </div>
            ) : (
              <div className="chat-composer">
                <button
                  type="button"
                  className="chat-mic"
                  aria-label={t('Record a voice note')}
                  title={t('Record a voice note')}
                  disabled={sending || voiceBusy}
                  onClick={() => void startRecording()}
                >
                  <IconMic size={18} />
                </button>
                <textarea
                  className="chat-input"
                  rows={1}
                  maxLength={2000}
                  value={body}
                  placeholder={`Message ${title}…`}
                  onChange={(event) => {
                    setBody(event.target.value);
                    setSendError('');
                    if (event.target.value.trim()) social.notifyTyping(id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                <button
                  type="button"
                  className="chat-send"
                  aria-label={t('Send message')}
                  disabled={!body.trim() || sending}
                  onClick={() => void send()}
                >
                  <IconSend size={19} />
                </button>
              </div>
            )}
            <p className="tiny muted chat-privacy">
              {t(
                'Private to this {scope} · no public feed. Messages are not end-to-end encrypted. Voice audio clears after 30 days.',
                { scope: isCrew ? t('crew') : t('chat') },
              )}
            </p>
          </div>
        </>
      )}

      {!loading && !data && !error && !social.chatError && (
        <section className="card circle-empty">
          <p className="display">{t('Conversation not found.')}</p>
          <p className="small muted">{t('It may have been removed, or you are no longer a member.')}</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => navigate('circle/chats')}>
            {t("Back to Circle")}
          </button>
        </section>
            )}

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={t('Edit message')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditTarget(null)}>
              {t('Cancel')}
            </button>
            <button type="button" className="btn btn-primary" disabled={editBusy} onClick={() => void saveEdit()}>
              {editBusy ? t('Saving…') : t('Save edit')}
            </button>
          </div>
        }
      >
        <label className="field">
          <span>{t('Message')}</span>
          <textarea
            className="input"
            rows={3}
            maxLength={2000}
            value={editBody}
            onChange={(event) => setEditBody(event.target.value)}
          />
        </label>
        {editError && <p className="form-error">{editError}</p>}
        <p className="tiny muted">{t('Edits are marked and stay available for 24 hours.')}</p>
      </Modal>

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title={t('Report this message')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setReportTarget(null)}>
              {t('Cancel')}
            </button>
            <button type="button" className="btn btn-danger" disabled={reportBusy} onClick={() => void sendReport()}>
              {reportBusy ? t('Sending…') : t('Send report')}
            </button>
          </div>
        }
      >
        <p className="small muted">
          {t("The report includes this message so the reviewer can see exactly what was sent. Nothing becomes public.")}
        </p>
        <div className="chip-wrap mt-12">
          {['harassment', 'spam', 'inappropriate', 'other'].map((reason) => (
            <Chip key={reason} active={reportReason === reason} onClick={() => setReportReason(reason)}>
              {tr(REPORT_LABELS[reason])}
            </Chip>
          ))}
        </div>
        <label className="field mt-12">
          <span>{t('What happened (optional)')}</span>
          <input maxLength={300} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} />
        </label>
        {reportError && <p className="form-error">{reportError}</p>}
      </Modal>

      <Modal open={pactOpen} onClose={() => setPactOpen(false)} title={t('Weekly pact')}>
        <p className="small muted">{t("A shared target for this week. Progress is a neutral count of how many people already trained the target number of days. No rankings.")}</p>
        {pact ? (
          <div className="pact-summary">
            <p className="display pact-progress">
              {pact.onTrack} of {pact.members}
            </p>
            <p className="tiny muted">{t('on track with {days} days · set by {name}', { days: pact.targetDays, name: pact.createdByName })}</p>
            {pact.note && <p className="small">{pact.note}</p>}
          </div>
        ) : (
          <p className="tiny muted">{t('No pact set for this week yet.')}</p>
        )}
        <p className="eyebrow crew-subhead mt-12">{t('Target days')}</p>
        <div className="chip-wrap">
          {[2, 3, 4, 5, 6].map((days) => (
            <Chip key={days} active={pactDays === days} onClick={() => setPactDays(days)}>
              {days} days
            </Chip>
          ))}
        </div>
        <label className="field mt-12">
          <span>{t('Optional line')}</span>
          <input
            value={pactNote}
            maxLength={80}
            placeholder={t('Four sessions, no excuses.')}
            onChange={(event) => setPactNote(event.target.value)}
          />
        </label>
        {pactError && <p className="form-error">{pactError}</p>}
        <div className="circle-actions mt-12">
          <button type="button" className="btn btn-primary btn-sm" disabled={pactBusy} onClick={() => void savePact()}>
            {pact ? t('Update pact') : t('Set pact')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={activityBusy} onClick={() => void nudge(t('Nudge sent.'))}>
            {t('Nudge')}
          </button>
          {pact && (
            <button type="button" className="text-link danger-text" disabled={pactBusy} onClick={() => void dropPact()}>
              Clear
            </button>
          )}
        </div>
      </Modal>

      <Modal open={shareOpen} onClose={() => setShareOpen(false)} title={t('Share training')}>
                        <p className="small muted">{t('Your friend sees the card, not your private notes or full training history.')}</p>
        {state.customWorkouts.length > 0 && (
          <>
            <p className="eyebrow crew-subhead">{t('My custom workouts')}</p>
            <div className="share-options">
              {state.customWorkouts.map((workout) => (
                <button
                  type="button"
                  className="list-card"
                  key={workout.id}
                  disabled={shareBusy}
                  onClick={() =>
                    void share('workout', workout.name, {
                      title: workout.name,
                      summary: `${workout.blocks.length} exercises · ${Math.max(1, Math.round(workoutSeconds(workout) / 60))} min`,
                      workout: workoutSharePayload(workout),
                    })
                  }
                >
                  <span className="list-main">
                    <span className="mini-title">{workout.name}</span>
                    <span className="tiny muted block">
                      {t('{count} exercises · {minutes} min', {
                        count: workout.blocks.length,
                        minutes: Math.max(1, Math.round(workoutSeconds(workout) / 60)),
                      })}
                    </span>
                  </span>
                  <IconSend size={15} />
                </button>
              ))}
            </div>
          </>
        )}
        {recentSessions.length === 0 && !activeProgram && (
          <p className="small muted mt-12">{t('Log a workout or start a plan first, then share it here.')}</p>
        )}
        {recentSessions.length > 0 && (
          <>
            <p className="eyebrow crew-subhead">{t('Recent workouts')}</p>
            <div className="share-options">
              {recentSessions.map((session) => (
                <button
                  type="button"
                  className="list-card"
                  key={session.id}
                  disabled={shareBusy}
                  onClick={() =>
                    void share('workout', session.title, {
                      title: session.title,
                      summary: `${session.rounds} rounds · ${Math.max(1, Math.round(session.durationSec / 60))} min · ${session.type}`,
                      rounds: session.rounds,
                      minutes: Math.max(1, Math.round(session.durationSec / 60)),
                    })
                  }
                >
                  <span className="list-main">
                    <span className="mini-title">{session.title}</span>
                    <span className="tiny muted block">
                      {new Date(session.endedAt).toLocaleDateString(localeFor(), { month: 'short', day: 'numeric' })} ·{' '}
                      {session.rounds} rounds
                    </span>
                  </span>
                  <IconSend size={15} />
                </button>
              ))}
            </div>
          </>
        )}
        {activeProgram && (
          <>
            <p className="eyebrow crew-subhead">{t('Active plan')}</p>
            <button
              type="button"
              className="list-card"
              disabled={shareBusy}
              onClick={() =>
                void share('plan', activeProgram.name, {
                  title: activeProgram.name,
                  summary: `${activeProgram.weeks} weeks · ${activeProgram.focus.join(' · ')}`,
                  programId: activeProgram.id,
                })
              }
            >
              <span className="list-main">
                <span className="mini-title">{activeProgram.name}</span>
                <span className="tiny muted block">{activeProgram.tagline}</span>
              </span>
              <IconSend size={15} />
            </button>
          </>
        )}
      </Modal>
    </div>
  );
}
