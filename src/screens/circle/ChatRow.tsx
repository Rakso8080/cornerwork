import { localeFor, t } from '../../lib/i18n.ts';
import type { ConversationSummary } from '../../types.ts';
import { IconBell, IconPin, IconTimer } from '../../components/Icons.tsx';
import { relativeDate } from '../../lib/format.ts';
import { conversationPreview, initials } from './chatPreview.ts';

interface ChatRowProps {
  conversation: ConversationSummary;
  myId?: string;
  online: boolean;
  lastSeen: string;
  pinned: boolean;
  snoozed: boolean;
  snoozeUntil?: string;
  muteBusy: boolean;
  onOpen: () => void;
  onToggleMute: () => void;
  onToggleSnooze: () => void;
}

/**
 * The row itself is a div with a button role, because the mute and snooze
 * buttons live beside it and a button cannot contain other buttons.
 */
export default function ChatRow({
  conversation,
  myId,
  online,
  lastSeen,
  pinned,
  snoozed,
  snoozeUntil,
  muteBusy,
  onOpen,
  onToggleMute,
  onToggleSnooze,
}: ChatRowProps) {
  const peer = conversation.members.find((member) => member.id !== myId) ?? conversation.members[0];
  return (
    <div className="conversation-row-wrap">
      <div
        className="conversation-row"
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen();
          }
        }}
      >
        <span className="conversation-avatar">
          {peer?.avatar ? <img src={peer.avatar} alt="" /> : initials(conversation.title) || '?'}
          {online && <span className="online-dot is-on conversation-online" role="img" aria-label={t('Online')} />}
        </span>
        <span className="list-main">
          <span className="conversation-title-row">
            <span className="mini-title">{conversation.title}</span>
            {pinned && (
              <span className="conversation-markers" title={t('Pinned')}>
                <IconPin size={12} />
              </span>
            )}
            {(conversation.muted || snoozed) && (
              <span className="conversation-markers is-muted" title={snoozed ? t('Quiet until the snooze ends') : t('Muted')}>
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
        className={`icon-btn conversation-mute${snoozed ? ' is-active' : ''}`}
        aria-label={
          snoozed
            ? `End the quiet snooze for ${conversation.title}`
            : conversation.muted
              ? `Turn alerts back on for ${conversation.title}`
              : `Mute ${conversation.title}`
        }
        aria-pressed={conversation.muted}
        title={conversation.muted ? 'Alerts muted' : 'Mute alerts'}
        disabled={muteBusy}
        onClick={onToggleMute}
      >
        <IconBell size={16} />
      </button>
      <button
        type="button"
        className={`icon-btn conversation-mute${snoozed ? ' is-active' : ''}`}
        aria-label={
          snoozed
            ? `End the eight hour snooze for ${conversation.title}`
            : `Mute ${conversation.title} for eight hours`
        }
        aria-pressed={snoozed}
        title={
          snoozed && snoozeUntil
            ? `Quiet until ${new Date(snoozeUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
            : t('Quiet for 8 hours')
        }
        disabled={muteBusy}
        onClick={onToggleSnooze}
      >
        <IconTimer size={16} />
      </button>
    </div>
  );
}
