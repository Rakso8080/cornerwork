# CORNERWORK — Private Social Layer Design

**Date:** 2026-11-29  
**Status:** Proposed — not approved  
**Scope:** 1:1 chat, crews, shared training plans, workout sharing, profile media, privacy/safety, push, identity recovery, version compatibility, weekly pacts, and a lightweight coach role.

## 1. Intent

CORNERWORK currently gives two accepted friends a private progress card. The next step is a private place for a boxing club or gym group to talk, plan sessions, send each other work, and see a little more of the person behind the training — without becoming social media.

The product stays **free, invite-only, and private**:

- No public profiles, discovery, feed, followers, likes, comments, or global leaderboard.
- No ads, paid coach marketplace, or payments.
- Chats, crews, plans, media, and coach views are visible only to accepted friends or members of the same crew.
- Training history stays local. Only the social layer and deliberately shared summaries go to Supabase.
- The tone remains accountability and belonging, not competition.

This is one project with four shippable phases. Each phase should leave the live app usable.

## 2. Goals

- Chat privately with an accepted friend.
- Create a small crew (2–8 people), talk in it, invite/remove members, and leave.
- Send a custom workout into a chat; the recipient can save or start it.
- Plan a training session with a date, time, place, and RSVP.
- Customize a private athlete profile with a bio, experience, goals, banner, and a few short sparring/training clips.
- Control what is shared; pause sharing; block/report; rotate a friend code; delete cloud data.
- Get notifications for requests, messages, plans, and nudges, including when the app is closed where the platform supports it.
- Save a Circle to an optional account and restore it on another device.
- Keep old installed versions from breaking social features with a visible version/update contract.
- Add a weekly shared pact and a one-tap nudge.
- Let an accepted friend act as a coach inside a crew: see shared progress, create plans, and send workouts.

## 3. Non-goals and anti-goals

**Non-goals**

- Public content or people discovery.
- Followers, likes, comments, public posts, or a global feed.
- Random group chat or stranger DMs.
- Arbitrary file attachments or a media library beyond private profile clips.
- End-to-end encryption. Messages are access-controlled in Postgres, not E2EE; the privacy copy must say so plainly.
- Syncing full training history across devices.
- Native iOS/Android apps.
- Automated video moderation or transcoding.
- Paid coach seats, subscriptions, or a coach marketplace.

**Anti-goals — these would mean the design failed**

- A feature that makes a private profile publicly indexable.
- A chat that lets a blocked person continue contacting someone.
- A coach seeing DMs or crews they do not belong to.
- A media upload that can be fetched without an authenticated, authorized session.
- A deploy that silently breaks chat for people on the previous installed version.
- A social feature that turns training into public comparison.

## 4. Current state

- React + Vite PWA on GitHub Pages; all routes use hash routing.
- Training data lives in `localStorage`; active sessions use `sessionStorage`.
- Supabase provides anonymous auth, `cw_profiles`, `cw_friendships`, `cw_notifications`, pair-based RPCs, RLS, and Realtime for request notifications.
- `Circle` currently handles own card, add-by-code/link, incoming/outgoing requests, accepted friend cards, profile modal, and legacy snapshot cards.
- There are no conversations, messages, crews, plans, media tables, storage bucket, push worker, account recovery, or version contract.
- Custom workouts are local objects with `name`, `note`, and ordered `blocks` (`label`, `seconds`); they can already be converted to a runnable `SessionPlan`.

## 5. Product model

| Concept | Meaning |
| --- | --- |
| Friend | An accepted two-person relationship. Friends can DM, see shared profile fields, send workouts, create a pact, and nudge. |
| Crew | A private group of 2–8 accepted friends. Has a group chat, shared plans, optional coach role, and shared pact. |
| Coach | A crew member with role `coach`. Must already be an accepted friend of the owner. Sees only that crew's shared progress and plans; can send workouts and create plans. No payments. |
| Direct chat | One conversation per accepted friendship. Created when a request is accepted; deleted when either person unfriends or blocks the other. |
| Message | Text, workout card, plan card, clip reference, or system line. No arbitrary HTML. |
| Plan | A proposed training session with title, time, place, notes, and RSVPs. |
| Pact | A shared weekly target for a direct chat or crew. Progress is shown neutrally; it is not a ranking. |
| Clip | A short private video or photo on a profile, visible to accepted friends and shared crew members. |
| Saved Circle | Optional email/password or magic-link recovery for the Supabase identity. Training data remains local. |

## 6. Approaches considered

### A. Supabase-native, four phases — **chosen**

Extend the existing Supabase project with conversations, messages, crews, plans, media storage, and push. Use the same anonymous identity, RLS, and Realtime. Build in four phases so each release works.

**Why:** one identity, one privacy boundary, no second vendor, and the current friend graph migrates naturally. The cost is more UI/schema work and operating our own storage/push pieces.

### B. Dedicated chat SDK (Stream/Sendbird/etc.)

Faster access to rich chat features, typing indicators, and moderation tooling. But it creates a second account system, a second copy of private messages, a vendor cost, and a split privacy story. Rejected for a free, private app.

### C. One large release

Build every feature before deploying. Rejected: chat, media, push, identity recovery, and coach permissions would all land at once with no usable intermediate build and a much larger regression surface.

## 7. Information architecture

### Circle hub

Circle becomes a private hub with three tabs:

```text
CIRCLE
[ Friends ] [ Chats •3 ] [ Crews •1 ]

Friends   own card + invite/QR + requests + pacts + friend cards
Chats     direct and crew conversations, unread counts, last message
Crews     crew cards, create crew, plans, members, coach view
```

The topbar bell remains the global unread/request indicator. Tapping a message notification opens the relevant conversation; tapping a request opens Friends.

### Screens

- `#/circle` — hub, default Friends tab.
- `#/chat/:id` — conversation with header, message history, composer, attach workout/plan.
- `#/crew/:id` — crew detail: members, plans, pact, coach view, invite/leave.
- `#/athlete/:id` — private friend profile: bio, shared stats, clips, message/nudge/send workout, block/report.
- `#/profile` — own profile editing, privacy, media, account recovery, notification preferences.
- `#/circle/save` — optional save/restore account flow, or a modal from Circle.
- A global update banner when the installed client is behind the minimum compatible version.

### Composer

```text
[ + ] Message…                         [send]
 +  Workout     Choose one of my saved workouts
 +  Plan        Create a training plan in this chat
 +  Clip        Share one of my private profile clips
```

No GIFs, arbitrary files, voice notes, or public link previews in v1.

## 8. Data model

All tables live in `public`, use the `cw_` prefix, have RLS enabled, and are accessed through security-definer RPCs unless a read policy is explicitly needed for Realtime. No service-role key reaches the client.

### 8.1 Extend `cw_profiles`

Add:

- `bio text` (max 240)
- `experience text` (Beginner / Intermediate / Advanced)
- `goals text[]` (bounded, max 4)
- `favorite_style text` (max 40)
- `banner text` (a small set of approved theme keys, not arbitrary CSS)
- `share_gym boolean default true`
- `share_location boolean default true`
- `share_weight boolean default true`
- `share_avatar boolean default true`
- `share_media boolean default true`
- `share_paused boolean default false`
- `app_version text`
- `last_seen_at timestamptz`

`cw_sync_profile` accepts the new fields with server-side length limits. `cw_get_circle` returns the owner's full profile to themselves, but applies privacy switches and block checks before returning another person's card. Paused sharing returns name, avatar if allowed, and an "activity paused" state, not training numbers.

Friend codes are returned only to their owner. Neither friend cards, crew member lists, nor athlete profiles expose another person's code.

### 8.2 Blocks and reports

```text
cw_blocks(blocker uuid, blocked uuid, created_at, primary key(blocker, blocked))
cw_reports(id, reporter, target, reason, details, context jsonb, status, created_at)
```

- `cw_block_user(target)` removes the friendship, deletes the direct conversation, and prevents new requests/messages/nudges/plans between the pair.
- `cw_unblock_user(target)` restores the ability to request again, but does not recreate a friendship.
- `cw_report_user(target, reason, details, context)` stores a report; the UI immediately offers Block. Reports are reviewable by the app owner in Supabase; no automated enforcement in v1.
- `cw_rotate_friend_code()` generates a new unique six-character code.

### 8.3 Conversations and crews

```text
cw_conversations(
  id uuid primary key,
  kind text check (kind in ('direct','crew')),
  direct_key text unique,          -- least(uuid):greatest(uuid) for direct
  title text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz
)

cw_conversation_members(
  conversation_id uuid references cw_conversations,
  user_id uuid references auth.users,
  role text check (role in ('owner','coach','member')),
  status text check (status in ('invited','active','left','declined')),
  invited_by uuid,
  invited_at timestamptz,
  joined_at timestamptz,
  last_read_at timestamptz,
  muted boolean default false,
  left_at timestamptz,
  primary key (conversation_id, user_id)
)

cw_crews(
  conversation_id uuid primary key references cw_conversations,
  name text,
  description text,
  gym text,
  created_at timestamptz
)
```

Rules:

- A direct conversation is created lazily when a friendship becomes accepted, with a unique `direct_key`.
- Existing accepted friendships are backfilled with direct conversations during the migration. The backfill is idempotent and must run before the new client is deployed.
- A crew is created explicitly by a member; the creator is `owner`; only accepted friends can be added; maximum 8 members including the owner.
- A crew invitation must be accepted before the invited person can read messages or see the member list. Invited people count toward the 8-person cap until they accept, decline, or are removed.
- Only the owner can invite/remove members and change roles. A coach cannot add people. A coach role also requires acceptance; the owner cannot silently grant it.
- If the owner leaves, ownership passes to the earliest remaining member. If no members remain, the crew is deleted.
- A coach must be an accepted friend of the owner before being assigned the role.
- Blocking someone removes the friendship and deletes the direct conversation and its messages for both people. If they share an active crew, the blocker is removed from that crew with an explicit confirmation; the blocked person stays. This keeps the safety action immediate and avoids exposing either person to more group contact. The crew owner can invite the blocker back later only after the block is lifted.
- Voluntary unfriending also deletes the direct conversation and its messages. A later re-friend starts a fresh chat; old messages do not reappear.

### 8.4 Messages

```text
cw_messages(
  id uuid primary key,
  conversation_id uuid references cw_conversations,
  sender_id uuid,
  kind text check (kind in ('text','workout','plan','clip','system')),
  body text,
  payload jsonb,
  created_at timestamptz,
  deleted_at timestamptz
)
```

- Text body max 2,000 characters.
- `payload` is validated by shape and size (max 20 KB). No arbitrary HTML.
- `workout` payload: `{name, note, blocks:[{label, seconds}]}` with at most 50 blocks and bounded labels/times.
- `plan` payload: `{planId}`.
- `clip` payload: `{mediaId}`; the server verifies the sender owns the media and the conversation members may view it.
- `system` messages are created by RPCs for crew events (member joined, plan created). The server owns their body.
- A sender can soft-delete their own message; the UI shows "Message removed".
- `cw_send_message` verifies membership, block state, kind, and rate limit (30 messages/minute/user). It updates `cw_conversations.updated_at` and inserts notifications for other members.
- Message notifications are throttled to at most one unread notification per conversation per 10 minutes, so a rapid chat does not flood the bell or push. Plans, nudges, and crew invites are not throttled.
- A muted conversation creates no message notification or push, but still contributes to the unread count inside Circle.
- A newly invited member sees messages from their `joined_at` onward, not the crew's full history before they joined. This is enforced in the read RPC and the SELECT policy, not just the UI.
- Realtime publishes `cw_messages` inserts and `cw_conversations` updates. RLS SELECT policy allows active conversation members; the client still checks the open conversation.

Read model RPCs:

- `cw_get_conversations()` — list with last message preview, unread count, members, crew name, and muted state.
- `cw_get_conversation(p_id, p_before)` — conversation metadata, members, and a page of 50 messages.
- `cw_mark_conversation_read(p_id)`, `cw_delete_message(message_id)`.
- `cw_create_crew(name, description, gym, member_ids)`.
- `cw_invite_crew_member(conversation_id, user_id, role)`, `cw_accept_crew_invite(conversation_id)`, `cw_decline_crew_invite(conversation_id)`, `cw_remove_crew_member`, `cw_leave_crew`, `cw_set_member_role`.
- `cw_create_crew` creates the crew with the owner active and the selected friends invited; it does not put anyone in the message history until they accept.

### 8.5 Training plans

```text
cw_training_plans(
  id uuid primary key,
  conversation_id uuid,
  created_by uuid,
  title text,
  details text,
  location text,
  starts_at timestamptz,
  duration_min integer,
  cancelled_at timestamptz,
  created_at timestamptz
)

cw_training_rsvps(
  plan_id uuid,
  user_id uuid,
  status text check (status in ('going','maybe','out')),
  updated_at timestamptz,
  primary key (plan_id, user_id)
)
```

- Any active member can create a plan in a direct chat or crew.
- The creator, crew owner, or coach can cancel.
- Creating a plan inserts a `plan` message with a system summary.
- RSVP is a single tap; the plan card shows counts and names, not a ranking.
- Past plans become read-only and can be added to the local calendar by the user.

### 8.6 Profile media

```text
cw_media(
  id uuid primary key,
  owner_id uuid,
  kind text check (kind in ('video','photo')),
  storage_path text,
  caption text,
  duration_sec integer,
  width integer,
  height integer,
  created_at timestamptz,
  position integer
)
```

- Private Supabase Storage bucket: `cw-media`.
- Path: `<owner_id>/<media_id>.<ext>`. No public URL is stored.
- Bucket-level limits: `file_size_limit` 8 MB; allowed MIME types limited to MP4/WebM/QuickTime for video and JPEG/PNG/WebP for photos. The client also checks duration before upload; a malicious client cannot bypass the bucket size/MIME limits, but duration is a client-side check in v1.
- Limits: max 2 videos and max 3 photos per profile; video max 15 seconds and 8 MB; photo max 4 MB. These caps keep the free Supabase tier usable; media is the first thing to monitor. Client checks duration/size; server checks MIME and object metadata where possible.
- Client shows a local preview and uploads only on save. Deleting a media row also removes the object.
- Playback uses short-lived signed URLs. The Storage SELECT policy uses `cw_can_view_profile(auth.uid(), owner_id)`; the owner can always read; accepted friends and members of a shared crew can read if `share_media` is true.
- The profile card shows a clip strip. The private athlete screen plays clips in a modal or inline player.
- A clip message is a reference to a profile clip. If the owner deletes the clip, pauses media sharing, or blocks the viewer, the message shows "Clip unavailable" and no signed URL is issued.
- Report/block applies to media context; a blocked person cannot fetch a signed URL.
- No video is public, shareable outside the app, or indexed.

### 8.7 Pacts and nudges

```text
cw_pacts(
  id uuid primary key,
  conversation_id uuid,
  week_start date,
  target_sessions integer,
  target_minutes integer,
  created_by uuid,
  created_at timestamptz,
  unique(conversation_id, week_start)
)

cw_nudges(
  id uuid primary key,
  conversation_id uuid,
  from_user uuid,
  to_user uuid,
  created_at timestamptz
)
```

- A pact belongs to a direct chat or crew. One active pact per conversation per week.
- Progress uses the members' current `weekMinutes` and `weekDays`; the UI says "this week" and does not keep historical rankings.
- A nudge is one tap, limited to one per sender/recipient per day. It creates a gentle notification and does not reveal a read receipt.
- Nudges cannot be sent across a block.

### 8.8 Notifications and push

Extend `cw_notifications`:

- `conversation_id uuid`
- type values: `friend_request`, `friend_accepted`, `crew_invite`, `coach_invite`, `message`, `plan`, `nudge`, `pact`
- Existing request behavior stays.

```text
cw_push_subscriptions(
  id uuid primary key,
  user_id uuid,
  endpoint text unique,
  p256dh text,
  auth text,
  user_agent text,
  created_at timestamptz,
  last_seen timestamptz
)

cw_notification_prefs(
  user_id uuid primary key,
  requests boolean default true,
  messages boolean default true,
  plans boolean default true,
  pacts boolean default true,
  quiet_start time,
  quiet_end time,
  timezone text
)
```

- The client saves a subscription through an RPC after permission is granted.
- A Supabase Edge Function (`cw-push`) sends Web Push using VAPID keys. It is triggered by new notification rows. The private VAPID key stays in Supabase secrets; only the public key is in the app.
- The service worker handles `push` and `notificationclick`; clicking opens the correct chat/plan.
- iOS requires an installed Home Screen web app and user permission; the app must keep the in-app badge as the fallback.
- If push deployment is unavailable, the app continues to work with in-app badges and foreground alerts; that limitation is shown in settings.

### 8.9 Identity recovery

- Default remains anonymous, device-first onboarding.
- In Profile → **Save this Circle**, the user can optionally add an email and password (or request a magic link) to the current Supabase user. This upgrades the anonymous identity rather than creating a new one.
- A **Restore Circle** entry point handles an existing saved account on a new device; it signs into the same Supabase user and reloads friends, chats, crews, and plans.
- The app auto-creates an anonymous session on first load. Restoring must explicitly sign out/replace that local anonymous session before signing into the saved account; the orphaned anonymous card is not merged. The confirmation screen says this before the switch.
- Training history, settings, and active program remain local. Recovery restores the social layer only. The UI must say this before the user saves.
- Export/import of local training data is added alongside recovery so a new phone can move history manually.

### 8.10 Deleting cloud data

- `cw_delete_circle_data()` removes the caller's profile, friendships, blocks they created, crew memberships, direct conversations, messages, pacts, nudges, push subscriptions, and notification preferences.
- The client first deletes its own media objects through Storage, then calls the RPC. If storage deletion fails, the UI reports the failure and leaves the media rows so the user can retry; it never claims deletion succeeded when objects remain.
- The anonymous Supabase auth user is not deleted by the data-only action because that would invalidate the active session; clearing site data removes the local session. The UI explains this distinction.
- A separate **Delete my account** action calls an authenticated Edge Function (`cw-delete-account`) that deletes media objects, social rows, and the Supabase auth user with the server-side service role. The client never holds that key. The user is signed out and returned to onboarding. This is the only path that removes the auth identity.
- Crew owners must transfer or leave ownership before deletion; the RPC handles the transfer or deletes an empty crew.

### 8.11 Version contract

- `APP_VERSION` comes from `package.json` and is included in profile sync and a small `cw_compatibility()` RPC.
- `cw_compatibility()` returns `{schema: 2, minClient: "x.y.z"}`.
- The client compares semantically. If behind:
  - show a persistent "Update CORNERWORK" banner;
  - expose an **Update now** action that calls the service worker `registration.update()` and reloads when a new worker activates;
  - on friend/crew cards, show "This person needs to update" rather than silently failing chat.
- The service worker bumps its cache name on every release. It does not delete local training data.
- Server RPCs remain additive for at least one previous client version where possible. A new client can always read old messages; an old client shows "Update to use chat" instead of an empty screen.

### 8.12 RPC surface

The exact SQL signatures are the builder's call, but the API needs these operations:

- Profile/friendship: `cw_sync_profile`, `cw_get_circle`, `cw_send_friend_request`, `cw_respond_friend_request`, `cw_remove_friend`, `cw_mark_notifications_read`, `cw_rotate_friend_code`.
- Safety: `cw_block_user`, `cw_unblock_user`, `cw_report_user`, `cw_delete_circle_data`.
- Conversations: `cw_get_conversations`, `cw_get_conversation`, `cw_send_message`, `cw_delete_message`, `cw_mark_conversation_read`.
- Crews: `cw_create_crew`, `cw_get_crew`, `cw_invite_crew_member`, `cw_accept_crew_invite`, `cw_decline_crew_invite`, `cw_remove_crew_member`, `cw_leave_crew`, `cw_set_member_role`.
- Plans: `cw_create_plan`, `cw_get_plans`, `cw_rsvp_plan`, `cw_cancel_plan`.
- Media: `cw_get_profile_media`, `cw_save_media_metadata`, `cw_delete_media_metadata`.
- Return loop: `cw_set_pact`, `cw_get_pact`, `cw_send_nudge`, `cw_get_notification_prefs`, `cw_set_notification_prefs`, `cw_save_push_subscription`, `cw_delete_push_subscription`.
- Compatibility: `cw_compatibility`.

## 9. Permissions and privacy

- `cw_can_view_profile(viewer, owner)` is true for self, accepted friends, or members of a shared active crew.
- `cw_is_conversation_member(conversation, user)` is true only for active members.
- `cw_is_blocked(a, b)` is true in either direction.
- RLS on conversations, members, messages, plans, media, pacts, nudges, and push subscriptions.
- Direct table writes are denied; security-definer RPCs enforce validation and blocks.
- Storage bucket is private; no public object access; signed URLs expire after one hour.
- Profile privacy switches are applied server-side in the projection, not just hidden in the UI.
- Blocking removes the blocked person's ability to request, message, nudge, or see new shared activity. The blocker is removed from any shared crew after confirmation; the blocked person stays. The crew owner can re-invite the blocker only after the block is lifted.
- Reports are stored with reporter, target, reason, details, and context. The owner can review them in Supabase. The UI does not promise automated review.
- No E2EE. The privacy screen states: "Messages are private to your Circle and protected by access rules, but they are not end-to-end encrypted."
- Rate limits: friend requests 20/hour; messages 30/minute; nudges 1/recipient/day; crews max 8; media caps; message max 2,000 chars.
- No arbitrary links are auto-embedded in messages. Text is rendered as text; URL previews are not fetched server-side.

## 10. Safety and moderation boundaries

- No public discovery or stranger DMs; a direct chat requires an accepted friendship.
- Invite codes are rotatable; QR links contain only the code and app URL.
- Block is immediate and local to the blocker; report is stored for review.
- A coach is an accepted friend invited into a crew; a coach cannot read direct chats, other crews, or private data outside the shared crew.
- Media is private to accepted friends/crew members, capped, and deletable. No public share links.
- The UI warns before uploading a video that it will be visible to accepted friends and shared crew members.
- No automatic content classification in v1; reports and block are the safety path.

## 11. Phases and acceptance criteria

### Phase 1 — Private messaging and crews

- Schema for conversations, members, crews, messages, blocks, reports, version.
- Direct chat created on friendship accept.
- Existing accepted friendships backfilled into direct conversations.
- Crew create/invite/leave/remove, max 8.
- Crew invitations must be accepted; invited members cannot read history before joining.
- Text chat with Realtime, unread counts, read markers.
- Composer text only; plan/workout/clip cards come later.
- Block, report, rate limits, rotate code.
- QR invite for friend code.
- QR display is always available from the own card; scanning uses `BarcodeDetector` where supported, with the existing paste-a-code/link field as the fallback.
- Circle hub tabs Friends / Chats / Crews.
- Acceptance: two identities exchange messages; a third friend joins a crew; an unread badge appears; blocked users cannot request or message; QR opens the add flow; old friend flow still works.

### Phase 2 — Training together and profile identity

- Send a custom workout into a chat; recipient can save it locally or start it.
- Create a plan with date/time/place; RSVP; cancel; add to local calendar.
- Profile bio/experience/goals/banner/privacy switches.
- Private clip upload/delete/playback, max 2 videos + 3 photos.
- Athlete profile screen with clips and shared stats.
- Acceptance: workout received and started on another identity; plan created and RSVPed; video uploaded, visible to a friend, invisible to a non-friend, deleted cleanly; privacy switch hides a field.

### Phase 3 — Notifications, recovery, and return

- Web Push subscription, service worker, Edge Function, notification preferences.
- Optional save/restore Circle with email/password or magic link.
- Local data import/export alongside recovery.
- Delete cloud data and optional delete-account action, with clear separation between local training data and the social account.
- Weekly pact and one-tap nudge.
- Visible version/update prompt and compatibility messaging.
- Acceptance: a request and a message produce a push on a supported installed PWA; a saved Circle restores friends/chats on a second browser; pact progress is accurate; an old client sees the update message rather than a broken chat.

### Phase 4 — Coach role and polish

- Coach role in a crew, accepted by the coach; coach can see shared stats, create plans, send workouts.
- Crew coach view and member progress; no DM access.
- Report review workflow for the owner (Supabase-side or a small protected admin screen).
- Media/report cleanup, privacy copy, empty states, accessibility, and performance pass.
- Acceptance: coach sees only the crew's shared data; a member can remove the coach; a report is stored; all private routes deny a non-member.

## 12. Risks and constraints

- **Supabase free tier**: storage, MAU, Realtime connections, Edge Function limits. Enforce caps and compress media; monitor usage.
- **Video privacy**: no E2EE, no public URLs, signed URLs, RLS; metadata can still exist in uploaded files. Warn users and prefer short clips.
- **Push on iOS**: requires installed PWA and permission; in-app badge is the fallback. Web Push VAPID/Edge Function deployment needs a Supabase secret; document the setup.
- **Anonymous identity**: recovery must upgrade the existing user, not create a second one. Test both confirmation-on and confirmation-off behavior.
- **Old installed clients**: additive RPCs and an explicit version contract. A client that lacks chat must show an update state, not a blank screen.
- **Moderation**: private media/chat can still be abused. Block/report is the v1 safety path; the owner must review reports. Do not promise automated moderation.
- **Build size**: chat/media code should be route-lazy-loaded; keep the initial PWA bundle under control.
- **GitHub Pages**: remains static; the Supabase project is the only backend. No server process on Pages.
- **No E2EE**: disclose clearly; do not imply otherwise.

## 13. Decisions made in this design

- Supabase-native, four phases; no chat vendor.
- Crew max 8; coach is a role, not a paid product.
- Direct chats are created on friendship accept.
- Text, workout, plan, clip, and system message kinds only.
- Private media bucket with signed URLs; 2 videos + 3 photos per profile; 15s/8MB video cap.
- Block is immediate; report is stored for owner review; no automated moderation.
- Email/password or magic-link recovery is optional; local training data is separate.
- No public feed, discovery, followers, likes, comments, leaderboard, or payments.
- Messages are access-controlled, not E2EE.
- In-app badges and foreground alerts are the fallback if Web Push cannot be deployed.

## 14. What is left to the builder

- Exact copy and visual treatment for chat, crews, media, and safety screens, following the existing CORNERWORK design language.
- The concrete SQL/RPC signatures and migration order.
- The Web Push Edge Function and VAPID setup details, with a documented fallback.
- The exact Supabase Auth flow for upgrading an anonymous user and restoring on a second device, tested against the live project.
- Whether the first release exposes Chats and Crews as tabs or as a single activity stream with filters; the design assumes tabs.
- Whether a report queue needs a small owner-only screen in Phase 4 or can remain a Supabase table; the design assumes the latter until volume justifies a screen.
