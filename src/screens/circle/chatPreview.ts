import type { ConversationSummary } from '../../types.ts';
import { t } from '../../lib/i18n.ts';

/** Up to two initials, for the avatar fallback. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

/**
 * One line under a conversation title. Your own messages read "You: …" so the
 * row is useful without parsing your display name.
 */
export function conversationPreview(conversation: ConversationSummary, myId?: string): string {
  const last = conversation.lastMessage;
  if (!last) return conversation.kind === 'crew' ? t('No messages yet') : t('Say hello');
  const myName = conversation.members.find((member) => member.id === myId)?.name;
  const prefix =
    myName && last.senderName === myName ? 'You: ' : last.senderName ? `${last.senderName}: ` : '';
  return `${prefix}${last.body}`;
}
