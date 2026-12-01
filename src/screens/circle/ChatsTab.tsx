import { t } from '../../lib/i18n.ts';
import { useEffect, useMemo, useState } from 'react';
import type { CircleProfile, ConversationSummary, MessageSearchHit } from '../../types.ts';
import { useSocial } from '../../lib/social.tsx';
import { useStore } from '../../lib/store.tsx';
import { lastSeenLabel, relativeDate } from '../../lib/format.ts';
import { clearMuteSnooze, readMuteSnoozes, snoozeMute } from '../../lib/muteSnooze.ts';
import { HighlightedText, SectionHead } from '../../components/ui.tsx';
import { IconSend } from '../../components/Icons.tsx';
import Avatar from './Avatar.tsx';
import ChatRow from './ChatRow.tsx';

export default function ChatsTab({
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
  const [snoozes, setSnoozes] = useState<Record<string, string>>(() => readMuteSnoozes());
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MessageSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  // The snooze list is device-local; re-read it when the server's chat list
  // changes, so a snooze lifted elsewhere stops showing as muted here.
  useEffect(() => {
    setSnoozes(readMuteSnoozes());
  }, [conversations]);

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

  // A snooze is a normal mute that lifts itself after eight hours.
  const toggleSnooze = async (conversation: ConversationSummary) => {
    if (muteBusyId) return;
    const snoozed =
      Boolean(snoozes[conversation.id]) && new Date(snoozes[conversation.id]).getTime() > Date.now();
    setMuteBusyId(conversation.id);
    if (snoozed) {
      clearMuteSnooze(conversation.id);
      await social.setConversationMuted(conversation.id, false);
    } else {
      snoozeMute(conversation.id);
      await social.setConversationMuted(conversation.id, true);
    }
    setSnoozes(readMuteSnoozes());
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
              : t('Search is unavailable.'),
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
        <SectionHead title={t('Private chats')} />
        <p className="small muted">
          {t('One conversation per accepted friend. No one else can open it, and nothing is posted publicly.')}
        </p>
        <label className="field chat-search">
          <span>{t('Search messages')}</span>
          <input
            className="input"
            value={query}
            maxLength={60}
            placeholder={t('Search your private chats')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {searchError && <p className="form-error">{searchError}</p>}
        {query.trim().length >= 2 && (
          <div className="chat-search-results">
            {searching && <p className="tiny muted">{t('Searching…')}</p>}
            {!searching && results.length === 0 && !searchError && (
              <p className="tiny muted">{t('No messages match that.')}</p>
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
          <div className="circle-loading">
            <span className="camera-spinner" aria-hidden />
          </div>
        ) : conversations.length === 0 ? (
          <div className="circle-empty compact">
            <span className="empty-icon">
              <IconSend size={22} />
            </span>
            <p className="display">{t('No chats yet.')}</p>
            <p className="small muted">{t('Accept a friend, then open their card and tap Message.')}</p>
          </div>
        ) : (
          <div className="conversation-list">
            {ordered.map((conversation) => {
              const peer =
                conversation.members.find((member) => member.id !== myId) ?? conversation.members[0];
              const online = conversation.members.some(
                (member) => member.id !== myId && member.status === 'active' && social.isOnline(member.id),
              );
              const snoozeUntil = snoozes[conversation.id];
              const snoozed =
                Boolean(snoozeUntil) && new Date(snoozeUntil).getTime() > Date.now();
              return (
                <ChatRow
                  key={conversation.id}
                  conversation={conversation}
                  myId={myId}
                  online={online}
                  lastSeen={online ? '' : lastSeenLabel(peer?.lastReadAt)}
                  pinned={pinnedChats.includes(conversation.id)}
                  snoozed={snoozed}
                  snoozeUntil={snoozeUntil}
                  muteBusy={muteBusyId === conversation.id}
                  onOpen={() => onOpen(conversation.id)}
                  onToggleMute={() => void toggleMute(conversation)}
                  onToggleSnooze={() => void toggleSnooze(conversation)}
                />
              );
            })}
          </div>
        )}
      </section>

      {friends.length > 0 && (
        <section className="card">
          <SectionHead title={t('Start a chat')} action={t('Crews')} onAction={onOpenCrews} />
          <div className="chat-friend-chips">
            {friends.map((friend) => (
              <button
                type="button"
                className="chat-friend-chip"
                key={friend.id}
                onClick={() => onMessageFriend(friend.id)}
              >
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
