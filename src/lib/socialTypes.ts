import type { Session } from '@supabase/supabase-js';
import type { PresenceShare } from './presenceSync.ts';
import type {
  ChatMessage,
  CircleNotification,
  CircleProfile,
  CircleRequest,
  ClassKind,
  ClassRsvp,
  ConversationData,
  ConversationSummary,
  CrewEvent,
  CrewInvite,
  CrewPlan,
  CrewPoll,
  CrewRecap,
  FriendClassPlan,
  GymPresence,
  MessageSearchHit,
  NotificationPrefs,
  OwnerInbox,
  PendingMessage,
  PlanTally,
  WeeklyPact,
} from '../types.ts';

export interface AlertResult {
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

/** Everything the Circle screens can call. Implemented once in `social.tsx`. */
export interface SocialValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  me: CircleProfile | null;
  friends: CircleProfile[];
  incoming: CircleRequest[];
  outgoing: CircleRequest[];
  notifications: CircleNotification[];
  unread: number;
  conversations: ConversationSummary[];
  crewInvites: CrewInvite[];
  conversationsLoading: boolean;
  /** Members currently in a shared private chat, by user id. */
  online: Record<string, boolean>;
  isOnline: (userId?: string | null) => boolean;
  /** Names typing in a conversation right now. */
  typingIn: (conversationId: string) => string[];
  notifyTyping: (conversationId: string) => void;
  /** Messages waiting for a connection, oldest first. */
  pending: PendingMessage[];
  flushOutbox: () => Promise<void>;
  loadPact: (conversationId: string) => Promise<WeeklyPact | null>;
  setPact: (conversationId: string, targetDays: number, note?: string) => Promise<{ ok: boolean; message: string }>;
  clearPact: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  sendNudge: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  loadPlanTally: (conversationId: string) => Promise<PlanTally | null>;
  setPlanDone: (conversationId: string, done: boolean) => Promise<{ ok: boolean; message: string }>;
  searchMessages: (query: string) => Promise<MessageSearchHit[]>;
  loadFriendClassPlans: () => Promise<FriendClassPlan[]>;
  setClassPlan: (plan: {
    key: string;
    title: string;
    kind: ClassKind;
    startsAt: string;
    location?: string;
    status: ClassRsvp;
    attended: boolean;
    reminderMin?: number;
  }) => Promise<{ ok: boolean; message: string }>;
  clearClassPlan: (key: string) => Promise<{ ok: boolean; message: string }>;
  loadOwnerReports: () => Promise<OwnerInbox>;
  claimOwner: () => Promise<{ ok: boolean; message: string }>;
  deleteCircleData: () => Promise<{ ok: boolean; message: string }>;
  updateCrewEvent: (
    eventId: string,
    title: string,
    startsAt: string,
    location?: string,
  ) => Promise<{ ok: boolean; message: string }>;
  cancelCrewEvent: (eventId: string) => Promise<{ ok: boolean; message: string }>;
  replyCheckin: (eventId: string, userId: string, note: string) => Promise<{ ok: boolean; message: string }>;
  loadPoll: (conversationId: string) => Promise<CrewPoll | null>;
  createPoll: (
    conversationId: string,
    question: string,
    options: { label: string; startsAt?: string }[],
  ) => Promise<{ ok: boolean; message: string }>;
  votePoll: (optionId: string) => Promise<{ ok: boolean; message: string }>;
  closePoll: (pollId: string) => Promise<{ ok: boolean; message: string }>;
  uploadSessionPhoto: (
    conversationId: string,
    file: File,
  ) => Promise<{ ok: boolean; message: string; path?: string }>;
  sessionPhotoUrl: (path: string) => Promise<{ url?: string; error?: string }>;
  gymPresence: GymPresence[];
  gymFor: (userId?: string | null) => GymPresence | null;
  /** How the calendar → Circle status publish is doing, so a failure is visible. */
  presenceShare: PresenceShare;
  retryPresenceShare: () => void;
  chatError: string;
  /** Says the class-sharing functions are missing on the server, so the UI can show it once. */
  classPlanIssue: string;
  error: string;
  refresh: () => Promise<void>;
  loadConversation: (id: string, before?: string | null) => Promise<ConversationData | null>;
  openDirect: (peerId: string) => Promise<{ ok: boolean; message: string; conversationId?: string }>;
  sendMessage: (
    conversationId: string,
    body: string,
    kind?: 'text' | 'workout' | 'plan' | 'voice',
    payload?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string; queued?: boolean }>;
  sendVoiceNote: (
    conversationId: string,
    blob: Blob,
    durationSeconds: number,
  ) => Promise<{ ok: boolean; message: string }>;
  voiceUrl: (path: string) => Promise<{ url?: string; error?: string }>;
  markConversationRead: (conversationId: string) => Promise<void>;
  loadCrewEvents: (conversationId: string) => Promise<CrewEvent[]>;
  createCrewEvent: (
    conversationId: string,
    title: string,
    startsAt: string,
    location?: string,
    repeatWeeks?: number,
  ) => Promise<{ ok: boolean; message: string }>;
  setCrewRsvp: (eventId: string, status: 'in' | 'maybe' | 'out') => Promise<{ ok: boolean; message: string }>;
  setEventCheckin: (
    eventId: string,
    went: boolean,
    note?: string,
    photoPath?: string,
  ) => Promise<{ ok: boolean; message: string }>;
  editMessage: (messageId: string, body: string) => Promise<{ ok: boolean; message: string }>;
  loadMessageEdits: (conversationId: string) => Promise<Record<string, string>>;
  loadPreviousCrewPlan: (
    conversationId: string,
  ) => Promise<{ title: string; payload: Record<string, unknown> } | null>;
  loadNotificationPrefs: () => Promise<NotificationPrefs>;
  saveNotificationPrefs: (prefs: NotificationPrefs) => Promise<{ ok: boolean; message: string }>;
  resetPassword: (email: string) => Promise<{ ok: boolean; message: string }>;
  changePassword: (password: string) => Promise<{ ok: boolean; message: string }>;
  passwordRecovery: boolean;
  loadCrewPlan: (conversationId: string) => Promise<CrewPlan | null>;
  setCrewPlan: (
    conversationId: string,
    title: string,
    payload: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string }>;
  clearCrewPlan: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  loadCrewRecap: (conversationId: string) => Promise<CrewRecap | null>;
  loadPresence: () => Promise<GymPresence[]>;
  setPresence: (
    gym: string,
    minutes: number,
    options?: {
      label?: string;
      kind?: 'manual' | 'class' | 'gym';
      source?: 'manual' | 'calendar';
      until?: string;
    },
  ) => Promise<{ ok: boolean; message: string }>;
  clearPresence: () => Promise<{ ok: boolean; message: string }>;
  getCrewCode: (conversationId: string) => Promise<{ ok: boolean; message: string; code?: string; expiresAt?: string }>;
  rotateCrewCode: (conversationId: string) => Promise<{ ok: boolean; message: string; code?: string; expiresAt?: string }>;
  revokeCrewCode: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  joinCrewCode: (code: string) => Promise<{ ok: boolean; message: string; conversationId?: string }>;
  createCrew: (input: {
    name: string;
    description?: string;
    gym?: string;
    memberIds: string[];
  }) => Promise<{ ok: boolean; message: string; conversationId?: string }>;
  acceptCrewInvite: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  declineCrewInvite: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  inviteCrewMember: (conversationId: string, userId: string, role?: 'member' | 'coach') => Promise<{ ok: boolean; message: string }>;
  removeCrewMember: (conversationId: string, userId: string) => Promise<{ ok: boolean; message: string }>;
  leaveCrew: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  setCrewRole: (conversationId: string, userId: string, role: 'member' | 'coach') => Promise<{ ok: boolean; message: string }>;
  blockUser: (userId: string) => Promise<{ ok: boolean; message: string }>;
  reportUser: (
    userId: string,
    reason: string,
    details?: string,
    context?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string }>;
  rotateCode: () => Promise<{ ok: boolean; message: string; code?: string }>;
  addFriend: (input: string) => Promise<{ ok: boolean; message: string }>;
  respond: (friendshipId: string, accept: boolean) => Promise<{ ok: boolean; message: string }>;
  removeFriend: (friendshipId: string) => Promise<{ ok: boolean; message: string }>;
  markRead: () => Promise<void>;
  enableAlerts: () => Promise<AlertResult>;
  setConversationMuted: (conversationId: string, muted: boolean) => Promise<{ ok: boolean; message: string }>;
  accountEmail?: string;
  accountPendingEmail?: string;
  saveAccount: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  signInAccount: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  resendConfirmation: (email: string) => Promise<{ ok: boolean; message: string }>;
}
