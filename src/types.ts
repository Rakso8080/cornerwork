export type Level = 'Beginner' | 'Intermediate' | 'Advanced';

export type SessionType =
  | 'boxing'
  | 'shadowboxing'
  | 'combinations'
  | 'conditioning'
  | 'strength'
  | 'recovery'
  | 'sparring';

export type Equipment =
  | 'none'
  | 'dumbbells'
  | 'barbell'
  | 'pullup-bar'
  | 'boxing-bag'
  | 'jump-rope'
  | 'kettlebell'
  | 'medicine-ball'
  | 'bands'
  | 'bench'
  | 'machines'
  | 'cable'
  | 'full-gym';

export interface Cue {
  /** Big text on the player, e.g. "1–2–3" */
  text: string;
  /** Small supporting line, e.g. "Jab · Cross · Lead hook" */
  detail?: string;
  /** Spoken version, e.g. "one, two, three" */
  speech?: string;
}

export type BlockKind = 'prepare' | 'work' | 'rest';

export interface PlanBlock {
  kind: BlockKind;
  seconds: number;
  /** Main label: "Round 1", "Rest", "Get ready" */
  label: string;
  /** Secondary label: exercise name or round focus */
  sub?: string;
  cues?: Cue[];
  /** How often the cue changes, in seconds */
  cueEvery?: number;
  round?: number;
  totalRounds?: number;
  exerciseId?: string;
  /** Prescribed reps for set-based strength work, e.g. "8–10" or "AMRAP". */
  reps?: string;
}

export interface SessionPlan {
  id: string;
  title: string;
  type: SessionType;
  level: Level;
  focus: string;
  rounds: number;
  workSec: number;
  restSec: number;
  blocks: PlanBlock[];
  summary: string;
  coachNote?: string;
  programId?: string;
  programDay?: number;
  equipment?: Equipment[];
}

/** One set the athlete logged from a strength block. */
export interface LoggedSet {
  exerciseId?: string;
  name: string;
  setIndex: number;
  weight?: number;
  unit: 'kg' | 'lb';
  reps?: number;
  seconds?: number;
  skipped?: boolean;
}

export interface SessionRecord {
  id: string;
  planId: string;
  title: string;
  type: SessionType;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  rounds: number;
  workSec: number;
  exercises: string[];
  /** Weight and reps per set, when the athlete logged them. Absent on older sessions. */
  sets?: LoggedSet[];
  /**
   * The load the session was trained with, in kg, entered before the first
   * bell. Absent when the athlete skipped it or the session predates it.
   */
  workWeightKg?: number;
  level: Level;
  focus?: string;
  notes?: string;
  /** Sparring partner, for sessions logged from the sparring log. */
  partner?: string;
  /** Optional 1–10 effort rating the athlete gave the session. */
  rpe?: number;
  programId?: string;
  programDay?: number;
  /** Reps counted by the camera, when the session used it. */
  reps?: number;
  /** Reps or sets the athlete skipped in a camera drill. */
  skipped?: number;
  /** Punches counted by the camera in a shadowboxing drill. */
  punches?: number;
  source?: 'timer' | 'camera' | 'custom' | 'manual';
}

export type Stance = 'Orthodox' | 'Southpaw' | 'Switch';

/** The public-facing part of a profile — what a training partner sees. */
export interface Athlete {
  avatar?: string;
  gym?: string;
  location?: string;
  stance: Stance;
  weightClass: string;
  tagline: string;
}

/** An aggregate stat snapshot shared as a code or link. Never includes sessions or notes. */
export interface RivalSnapshot {
  name: string;
  gym?: string;
  level: number;
  levelName: string;
  xp: number;
  streak: number;
  longestStreak: number;
  sessions: number;
  totalMinutes: number;
  totalRounds: number;
  weekMinutes: number;
  weekDays: number;
  /** Minutes for each of the last 30 days, oldest first. */
  last30: number[];
  at: string;
}

export interface Rival {
  id: string;
  name: string;
  gym?: string;
  snapshot: RivalSnapshot;
  addedAt: string;
}

/** A live Circle card, shared only after both people accept a request. */
export interface CircleProfile {
  id: string;
  friendshipId?: string;
  name: string;
  gym?: string;
  location?: string;
  stance?: string;
  weightClass?: string;
  tagline?: string;
  avatar?: string;
  level: number;
  levelName: string;
  xp: number;
  streak: number;
  longestStreak: number;
  sessions: number;
  totalMinutes: number;
  totalRounds: number;
  weekMinutes: number;
  weekDays: number;
  last30: number[];
  updatedAt: string;
  friendCode?: string;
  /** False when the profile row carries no published training summary (older schema). */
  statsShared?: boolean;
}

export interface CircleRequest {
  friendshipId: string;
  profile: CircleProfile;
  createdAt: string;
}

export interface CircleNotification {
  id: string;
  type:
    | 'friend_request'
    | 'friend_accepted'
    | 'crew_invite'
    | 'coach_invite'
    | 'message'
    | 'plan'
    | 'nudge'
    | 'pact'
    | 'crew_reminder'
    | 'class_rsvp'
    | 'class_reminder'
    | 'digest';
  actorId?: string;
  actorName: string;
  friendshipId?: string;
  conversationId?: string;
  read: boolean;
  createdAt: string;
}

export interface CircleData {
  me: CircleProfile | null;
  friends: CircleProfile[];
  incoming: CircleRequest[];
  outgoing: CircleRequest[];
  notifications: CircleNotification[];
  unread: number;
}

export type ConversationKind = 'direct' | 'crew';
export type ConversationRole = 'owner' | 'coach' | 'member';
export type ConversationStatus = 'active' | 'invited' | 'left' | 'declined';

export interface ConversationMember {
  id: string;
  name: string;
  avatar?: string;
  role: ConversationRole;
  status: ConversationStatus;
  /** Last time this member opened the conversation. */
  lastReadAt?: string;
}

export interface ConversationLastMessage {
  id: string;
  kind: 'text' | 'workout' | 'plan' | 'clip' | 'voice' | 'system';
  body: string;
  senderName?: string;
  createdAt: string;
}

export interface CrewInfo {
  name: string;
  description?: string;
  gym?: string;
}

export interface ConversationSummary {
  id: string;
  kind: ConversationKind;
  title: string;
  peerId?: string;
  updatedAt: string;
  unread: number;
  muted: boolean;
  role: ConversationRole;
  crew?: CrewInfo;
  members: ConversationMember[];
  lastMessage?: ConversationLastMessage;
}

export interface GymPresence {
  userId: string;
  gym: string;
  until: string;
  /** "Boxing class" and similar; absent on rows written by older clients. */
  label?: string;
  kind?: 'manual' | ClassKind;
  source?: 'manual' | 'calendar';
}

export interface CrewPlan {
  status?: string;
  weekStart: string;
  title: string;
  payload: Record<string, unknown>;
  createdBy: string;
  createdByName: string;
  updatedAt: string;
}

export interface CrewRecap {
  weekStart: string;
  sessions: number;
  going: number;
  messages: number;
  members: number;
  nextSession?: { title: string; startsAt: string };
}

export interface CrewEvent {
  id: string;
  title: string;
  startsAt: string;
  location?: string;
  createdBy: string;
  createdByName: string;
  going: number;
  maybe: number;
  out: number;
  mine?: 'in' | 'maybe' | 'out';
  seriesId?: string;
  repeatWeekly?: boolean;
  went?: number;
  skipped?: number;
  myCheck?: boolean | null;
  inNames?: string[];
  notes?: { userId?: string; name: string; note?: string; reply?: string; photoPath?: string }[];
}

export interface CrewPollOption {
  id: string;
  label: string;
  startsAt?: string;
  votes: number;
  mine: boolean;
}

export interface CrewPoll {
  id: string;
  question: string;
  createdBy: string;
  createdByName: string;
  options: CrewPollOption[];
}

export interface CrewInvite {
  conversationId: string;
  crewName: string;
  description?: string;
  gym?: string;
  role: ConversationRole;
  invitedBy: string;
  createdAt: string;
}

export interface VoiceNoteMeta {
  path?: string;
  duration?: number;
  mime?: string;
  size?: number;
  expiresAt?: string;
  expired?: boolean;
}

export interface WeeklyPact {
  weekStart: string;
  targetDays: number;
  note?: string;
  createdByName: string;
  members: number;
  onTrack: number;
}

export interface PlanTally {
  weekStart: string;
  done: number;
  members: number;
  mine: boolean;
  hasPlan: boolean;
}

export interface MessageSearchHit {
  id: string;
  conversationId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface OwnerReport {
  id: string;
  reporterName: string;
  targetName: string;
  reason: string;
  details?: string;
  messageId?: string;
  status: string;
  createdAt: string;
}

export interface OwnerInbox {
  status: 'ok' | 'unclaimed' | 'not_owner' | 'error';
  reports: OwnerReport[];
}

/** A message saved on this device while the connection was down. */
export interface PendingMessage {
  id: string;
  conversationId: string;
  body: string;
  kind: 'text' | 'workout' | 'plan' | 'voice';
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  kind: 'text' | 'workout' | 'plan' | 'clip' | 'voice' | 'system';
  body: string;
  payload: Record<string, unknown>;
  createdAt: string;
  deletedAt?: string;
  editedAt?: string;
}

export interface NotificationPrefs {
  messages: boolean;
  nudges: boolean;
  reminders: boolean;
  quietFrom: number | null;
  quietTo: number | null;
}

export interface ConversationData {
  /** Set when this view came from the device cache because the network failed. */
  cachedAt?: string;
  conversation: {
    id: string;
    kind: ConversationKind;
    title: string;
    peerId?: string;
    myRole: ConversationRole;
    myStatus: ConversationStatus;
    muted: boolean;
    crew?: CrewInfo;
  };
  members: ConversationMember[];
  invites: ConversationMember[];
  messages: ChatMessage[];
}

export interface CustomBlock {
  id: string;
  label: string;
  /** Work time for one round, in seconds. */
  seconds: number;
  /** How many rounds of this exercise. Defaults to 1 for older saved workouts. */
  rounds?: number;
  /** Rest after each round, in seconds. */
  restSec?: number;
  /** Prescribed reps per set, e.g. "8–10". Empty for timed work. */
  reps?: string;
  /** Matched strength-library movement, when the workout came from text. */
  exerciseId?: string;
  hint?: string;
}

export interface CustomWorkout {
  id: string;
  name: string;
  note: string;
  blocks: CustomBlock[];
  createdAt: string;
  updatedAt: string;
}

export type WeekGoal = 'Boxing technique' | 'Fight fitness' | 'Strength & power' | 'All-round';

export type WeekDayType =
  | 'boxing'
  | 'shadowboxing'
  | 'combinations'
  | 'conditioning'
  | 'strength'
  | 'recovery'
  | 'footwork'
  | 'rest';

export interface WeekDayPlan {
  /** 0 = Monday, 6 = Sunday. */
  weekday: number;
  type: WeekDayType;
  title: string;
  detail: string;
  focus: string;
  minutes: number;
  /** Footwork drill id when type is footwork. */
  drill?: string;
}

export interface WeekPlan {
  id: string;
  createdAt: string;
  goal: WeekGoal;
  level: Level;
  minutes: number;
  /** Selected weekdays, Monday-based. */
  days: number[];
  /** Always seven entries, including rest days. */
  schedule: WeekDayPlan[];
  note: string;
}

export type CalendarEventType = 'boxing' | 'gym' | 'class' | 'cardio' | 'other';
/** The two calendar entries that are booked sessions you attend. */
export type ClassKind = 'class' | 'gym';
export type ClassRsvp = 'going' | 'not-going';

export interface CalendarEvent {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  type: CalendarEventType;
  /** HH:MM, optional for an all-day note. */
  start?: string;
  duration?: number;
  note?: string;
  /** Where it happens: the gym, the address, the room. */
  location?: string;
  /** Who runs it, for a coach-led class. */
  coach?: string;
  /** Minutes before the start to remind. Absent means no reminder. */
  reminderMin?: number;
  /** Kept on this device, and shared with accepted friends when you are signed in. */
  rsvp?: ClassRsvp;
  /** Set once you check in after the class; attendance is what earns XP. */
  attendedAt?: string;
  /** XP awarded for this attendance, kept so later edits cannot change it. */
  xpEarned?: number;
  /** The session record created by the check-in, so it can be removed with it. */
  sessionId?: string;
  /** Set when this entry was generated by a weekly schedule. */
  scheduleId?: string;
  /** False when you keep this one to yourself instead of sharing it with friends. */
  shared?: boolean;
  /** Hides the "did you make it?" prompt without logging attendance. */
  checkinDismissed?: boolean;
}

/**
 * A weekly habit like "Boxing every Monday and Wednesday at 18:00". The
 * calendar entries are generated from it, so one edit keeps the whole series
 * in step without filling in the same class every week.
 */
export interface ClassSchedule {
  id: string;
  title: string;
  type: ClassKind;
  /** 1 = Monday … 7 = Sunday. */
  weekdays: number[];
  /** HH:MM */
  start?: string;
  duration?: number;
  location?: string;
  coach?: string;
  note?: string;
  reminderMin?: number;
  shared?: boolean;
  /** Dates you deliberately skipped, so regenerating does not bring them back. */
  skipped?: string[];
  /** Last date the habit runs, inclusive. Absent means it keeps going. */
  endsOn?: string;
  /** On a break: nothing is generated until it is resumed. */
  paused?: boolean;
  createdAt: string;
}

/** A friend's class or gym plan, shared through Circle. */
export interface FriendClassPlan {
  userId: string;
  name: string;
  avatar?: string;
  key: string;
  title: string;
  kind: ClassKind;
  startsAt: string;
  location?: string;
  status: ClassRsvp;
  attended: boolean;
}

export interface Profile {
  name: string;
  goal: string;
  experience: Level;
  fitness: Level;
  daysPerWeek: number;
  duration: number;
  equipment: Equipment[];
  hasBag: boolean;
  styles: string[];
  limitations: string;
}

export type Accent = 'corner' | 'ember' | 'steel' | 'sage';
export type AcheArea = 'shoulder' | 'elbow' | 'wrist' | 'lower back' | 'hip' | 'knee' | 'ankle';

/** A short-lived niggle the athlete logged, used to keep it out of the way. */
export interface Ache {
  id: string;
  area: AcheArea;
  level: number;
  until: string;
  note?: string;
  createdAt: string;
}

export type Lang = 'en' | 'nb' | 'fa';
export type ChatStyle = 'bubbles' | 'compact' | 'flat';
export type ChatTextSize = 'small' | 'normal' | 'large';
export type MotionPref = 'full' | 'reduced';
export type StartScreen = 'home' | 'train' | 'progress' | 'meals';
export type Theme = 'dark' | 'light' | 'system';
export type TextScale = 'small' | 'normal' | 'large';
export type Density = 'comfortable' | 'compact';
export type Contrast = 'normal' | 'high';
/** Optional blocks on Home; the weekly goal and check-in always show. */
export type HomeCard = 'food' | 'classes' | 'chat' | 'quick';

/** The timer opens on these values, so a favourite setup survives a reload. */
export interface TimerDefaults {
  rounds: number;
  workSec: number;
  restSec: number;
}

export interface Settings {
  theme: Theme;
  accent: Accent;
  /** A custom accent, as #rrggbb. Cleared when a preset is chosen. */
  accentHex?: string;
  textScale: TextScale;
  density: Density;
  contrast: Contrast;
  homeCards: HomeCard[];
  timerDefaults: TimerDefaults;
  /** The 10-second warning bell before a round ends. */
  bellWarning: boolean;
  sound: boolean;
  voice: boolean;
  haptics: boolean;
  volume: number;
  weightUnit: 'kg' | 'lb';
  startScreen: StartScreen;
  chatStyle: ChatStyle;
  chatTextSize: ChatTextSize;
  motion: MotionPref;
  language: Lang;
  /** Publish a calendar-derived training status to the Circle while it runs. */
  shareTrainingStatus: boolean;
}

export interface Goals {
  weeklyDays: number;
  weeklyMinutes: number;
  weeklyRounds: number;
  /** Sessions to complete in a calendar month. */
  monthlySessions: number;
  /** Training minutes in a calendar month. */
  monthlyMinutes: number;
  /** Sessions in a calendar year. */
  yearlySessions: number;
  /** Training minutes in a calendar year. */
  yearlyMinutes: number;
}

/** One logged meal or snack. Every number is an estimate, kept as entered. */
export interface MealEntry {
  id: string;
  /** ISO timestamp of when it was eaten. */
  at: string;
  name: string;
  grams?: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  source: 'ai' | 'manual' | 'quick';
}

export type NutritionGoal = 'lose' | 'maintain' | 'gain';
export type NutritionSex = 'female' | 'male';
export type ActivityLevel = 'low' | 'light' | 'moderate' | 'high';

/**
 * What the calorie target is built from. Everything except the three choices is
 * optional: without a weight the app still shows a sane default target and says
 * that it is a default.
 */
export interface NutritionProfile {
  weightKg?: number;
  heightCm?: number;
  age?: number;
  sex?: NutritionSex;
  activity: ActivityLevel;
  goal: NutritionGoal;
  /** kg per week; negative for loss. Guidance only, the target uses fixed steps. */
  rateKgPerWeek: number;
  proteinGPerKg: number;
}

export interface Checkin {
  date: string;
  energy: number;
  soreness: number;
  stress: number;
}

/** One body-weight reading per day; a second reading on the same day wins. */
export interface WeightEntry {
  /** Day key, YYYY-MM-DD. */
  date: string;
  kg: number;
}

/** A meal the athlete logs often, kept for one-tap reuse. */
export interface FavouriteMeal {
  id: string;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  grams?: number;
}

/** One body-measurement reading per day, in centimetres. */
export interface MeasurementEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  chest?: number;
  waist?: number;
  hips?: number;
  arm?: number;
  thigh?: number;
}

/** The on-device training nudge, shown while the app is open. */
export interface TrainingReminder {
  enabled: boolean;
  /** Monday-based weekdays. */
  days: number[];
  /** HH:MM, local time. */
  time: string;
}

export interface AppState {
  version: 1;
  onboarded: boolean;
  profile: Profile;
  settings: Settings;
  goals: Goals;
  sessions: SessionRecord[];
  checkins: Checkin[];
  /** Food log, oldest first. Pruned to the last 400 days on load. */
  meals: MealEntry[];
  nutrition: NutritionProfile;
  program?: { id: string; startedAt: string };
  athlete: Athlete;
  rivals: Rival[];
  customWorkouts: CustomWorkout[];
  weekPlan?: WeekPlan;
  calendar: CalendarEvent[];
  /** Weekly class and gym habits that keep the calendar filled in. */
  classSchedules: ClassSchedule[];
  /** Conversation ids pinned on this device only. */
  pinnedChats: string[];
  /** Niggles logged on this device, each with the date it is worth revisiting. */
  aches: Ache[];
  /** Body weight over time, oldest first, at most one entry per day. */
  weights: WeightEntry[];
  /** Meals saved for one-tap logging. */
  favouriteMeals: FavouriteMeal[];
  /** Body measurements over time, oldest first, at most one entry per day. */
  measurements: MeasurementEntry[];
  /** When (and whether) to nudge on a planned training day. */
  reminder: TrainingReminder;
}

export type RouteName =
  | 'home'
  | 'train'
  | 'programs'
  | 'progress'
  | 'profile'
  | 'boxing'
  | 'combos'
  | 'strength'
  | 'conditioning'
  | 'techniques'
  | 'technique'
  | 'program'
  | 'session'
  | 'summary'
  | 'circle'
  | 'chat'
  | 'crew'
  | 'custom'
  | 'import'
  | 'find'
  | 'week'
  | 'camera'
  | 'meals';
