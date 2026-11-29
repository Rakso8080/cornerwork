import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage, ConversationData, ConversationMember } from '../types';
import { useSocial } from '../lib/social';
import { IconArrowRight, IconBell, IconSend, IconUsers } from '../components/Icons';
import { BackButton } from '../components/ui';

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
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function receiptLabel(message: ChatMessage, members: ConversationMember[], myId?: string) {
  if (!myId || message.senderId !== myId || message.deletedAt) return '';
  const others = members.filter((member) => member.id !== myId && member.status === 'active');
  if (!others.length) return '';
  const readBy = others.filter(
    (member) => member.lastReadAt && new Date(member.lastReadAt).getTime() >= new Date(message.createdAt).getTime(),
  ).length;
  if (readBy === 0) return 'Sent';
  if (readBy === others.length) return others.length === 1 ? 'Seen' : 'Seen by everyone';
  return `Seen by ${readBy}`;
}

function MessageBubble({
  message,
  mine,
  showSender,
  receipt,
}: {
  message: ChatMessage;
  mine: boolean;
  showSender: boolean;
  receipt?: string;
}) {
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
        <span className="chat-text">{message.deletedAt ? 'Message removed' : message.body}</span>
        <span className="chat-time">
          {timeLabel(message.createdAt)}
          {message.deletedAt ? ' · removed' : ''}
        </span>
        {receipt && <span className="chat-receipt">{receipt}</span>}
      </div>
    </div>
  );
}

export default function Chat({ id, navigate, back }: { id: string; navigate: (path: string) => void; back: () => void }) {
  const social = useSocial();
  const [data, setData] = useState<ConversationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [muteBusy, setMuteBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef('');
  const myId = social.session?.user.id;

  const load = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const next = await social.loadConversation(id);
      if (!next) {
        setError('This conversation is not available.');
        setData(null);
      } else {
        setData(next);
        setError('');
        if (next.conversation.myStatus === 'active') {
          void social.markConversationRead(id);
        }
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The chat could not be loaded.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    setError('');
    setBody('');
    setSendError('');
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
  }, [id]);

  const messages = data?.messages ?? [];
  const lastId = messages[messages.length - 1]?.id ?? '';
  useEffect(() => {
    if (!lastId || lastId === lastMessageRef.current) return;
    lastMessageRef.current = lastId;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [lastId]);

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

  const title = data?.conversation.title ?? 'Chat';
  const isCrew = data?.conversation.kind === 'crew';
  const activeMembers = useMemo(
    () => (data?.members ?? []).filter((member) => member.status === 'active'),
    [data?.members],
  );
  const memberCount = activeMembers.length || 1;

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
          <span className="tiny muted">
            {data?.conversation.crew?.gym || (isCrew ? 'Private crew chat' : 'Private chat')}
            {isCrew ? ' · only this crew can see it' : ' · only you two can see it'}
          </span>
        </div>
        {data?.conversation.myStatus === 'active' && (
          <button
            type="button"
            className={`icon-btn${data.conversation.muted ? ' is-muted' : ''}`}
            aria-label={data.conversation.muted ? 'Turn alerts back on' : 'Mute alerts for this chat'}
            aria-pressed={data.conversation.muted}
            title={data.conversation.muted ? 'Alerts muted' : 'Mute alerts'}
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
            aria-label="Crew details"
            onClick={() => navigate(`crew/${id}`)}
          >
            <IconArrowRight size={18} />
          </button>
        )}
      </header>

      {loading && (
        <section className="card circle-loading chat-state">
          <span className="camera-spinner" aria-hidden />
          <p className="small muted">Opening your conversation…</p>
        </section>
      )}

      {(error || social.chatError) && !loading && (
        <section className="card circle-error">
          <span className="eyebrow accent-text">Chat needs attention</span>
          <p className="small">{error || social.chatError}</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => void load(true)}>
            Try again
          </button>
        </section>
      )}

      {!loading && data && data.conversation.myStatus !== 'active' && (
        <section className="card circle-empty">
          <p className="display">Accept the crew invite first.</p>
          <p className="small muted">The chat opens after you join.</p>
          <button type="button" className="btn btn-primary btn-sm mt-12" onClick={() => navigate('circle')}>
            Back to Circle
          </button>
        </section>
      )}

      {!loading && data && data.conversation.myStatus === 'active' && (
        <>
          <div className="chat-scroll" ref={scrollRef} aria-live="polite">
            {messages.length === 0 ? (
              <section className="chat-empty">
                <span className="empty-icon">
                  <IconSend size={22} />
                </span>
                <p className="display">{isCrew ? 'Start the crew chat.' : 'Say hello.'}</p>
                <p className="small muted">
                  {isCrew
                    ? 'A quick check-in, a session time, or a bit of encouragement.'
                    : 'You both accepted the Circle. This chat stays between the two of you.'}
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
                  <div key={message.id}>
                    {showDay && (
                      <div className="chat-day">
                        <span>{dayLabel(message.createdAt)}</span>
                      </div>
                    )}
                    <MessageBubble
                      message={message}
                      mine={message.senderId === myId}
                      showSender={showSender}
                      receipt={receiptLabel(message, activeMembers, myId)}
                    />
                  </div>
                );
              })
            )}
          </div>

          <div className="chat-composer-wrap">
            {sendError && (
              <p className="form-error" role="alert">
                {sendError}
              </p>
            )}
            <div className="chat-composer">
              <textarea
                className="chat-input"
                rows={1}
                maxLength={2000}
                value={body}
                placeholder={`Message ${title}…`}
                onChange={(event) => {
                  setBody(event.target.value);
                  setSendError('');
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
                aria-label="Send message"
                disabled={!body.trim() || sending}
                onClick={() => void send()}
              >
                <IconSend size={19} />
              </button>
            </div>
            <p className="tiny muted chat-privacy">
              Private to this {isCrew ? 'crew' : 'chat'} · no public feed. Messages are not end-to-end encrypted.
            </p>
          </div>
        </>
      )}

      {!loading && !data && !error && !social.chatError && (
        <section className="card circle-empty">
          <p className="display">Conversation not found.</p>
          <p className="small muted">It may have been removed, or you are no longer a member.</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => navigate('circle')}>
            Back to Circle
          </button>
        </section>
      )}

    </div>
  );
}
