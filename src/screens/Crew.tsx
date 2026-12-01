import { localeFor, t } from '../lib/i18n.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  ConversationData,
  CrewEvent,
  CrewPlan,
  CrewPoll,
  CrewRecap,
  CustomWorkout,
  PlanTally,
  WeeklyPact,
} from '../types.ts';
import { useSocial } from '../lib/social.tsx';
import { useStore } from '../lib/store.tsx';
import { launch } from '../lib/start.ts';
import { dayKey, uid } from '../lib/format.ts';
import { customPlan, customWorkoutType, workoutFromPayload, workoutSeconds, workoutSharePayload } from '../lib/custom.ts';
import { Chip, Modal, PageHead, SectionHead } from '../components/ui.tsx';
import { downloadEventIcs } from '../lib/ics.ts';
import { IconArrowRight, IconCheck, IconPlay, IconPlus, IconQr, IconShield, IconTrash, IconUsers } from '../components/Icons.tsx';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

function eventWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(localeFor(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function tomorrowEvening() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(18, 0, 0, 0);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function Avatar({ name, avatar, size = 42 }: { name: string; avatar?: string; size?: number }) {
  if (avatar) return <img className="avatar avatar-img" src={avatar} alt="" width={size} height={size} />;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name) || '?'}
    </span>
  );
}

export default function Crew({
  id,
  navigate,
  back,
}: {
  id: string;
  navigate: (path: string) => void;
  back: () => void;
}) {
  const social = useSocial();
  const { state, saveCustomWorkout, addCalendarEvent } = useStore();
  const [data, setData] = useState<ConversationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<'member' | 'coach'>('member');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<CrewEvent[]>([]);
  const [eventOpen, setEventOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventStart, setEventStart] = useState(tomorrowEvening);
  const [eventLocation, setEventLocation] = useState('');
  const [eventBusy, setEventBusy] = useState(false);
  const [eventError, setEventError] = useState('');
  const [eventRepeat, setEventRepeat] = useState(0);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrCode, setQrCode] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState('');
  const [qrError, setQrError] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [plan, setPlan] = useState<CrewPlan | null>(null);
  const [recap, setRecap] = useState<CrewRecap | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState('');
  const [tally, setTally] = useState<PlanTally | null>(null);
  const [pact, setPact] = useState<WeeklyPact | null>(null);
  const [pactDays, setPactDays] = useState(3);
  const [pactNote, setPactNote] = useState('');
  const [pactBusy, setPactBusy] = useState(false);
  const [tallyBusy, setTallyBusy] = useState(false);
  const [poll, setPoll] = useState<CrewPoll | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState(t('When can you train?'));
  const [pollTimes, setPollTimes] = useState<string[]>(['', '', '']);
  const [pollBusy, setPollBusy] = useState(false);
  const [pollError, setPollError] = useState('');
  const [editEvent, setEditEvent] = useState<CrewEvent | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [planDay, setPlanDay] = useState(t('Mon'));
  const [photoEventId, setPhotoEventId] = useState('');
  const photoRef = useRef<HTMLInputElement>(null);

  const load = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const next = await social.loadConversation(id);
      if (!next) {
        setError(t('This crew is not available.'));
        setData(null);
      } else {
        setData(next);
        setError('');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('The crew could not be loaded.'));
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const loadEvents = async () => {
    try {
      setEvents(await social.loadCrewEvents(id));
    } catch {
      setEvents([]);
    }
    try {
      setPoll(await social.loadPoll(id));
    } catch {
      setPoll(null);
    }
  };

  const vote = async (optionId: string) => {
    const result = await social.votePoll(optionId);
    if (!result.ok) {
      setMessage({ tone: 'error', text: result.message });
      return;
    }
    await loadEvents();
  };

  const submitPoll = async () => {
    if (pollBusy) return;
    const options = pollTimes
      .filter(Boolean)
      .slice(0, 3)
      .map((value) => ({
        label: new Date(value).toLocaleString(localeFor(), { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
        startsAt: new Date(value).toISOString(),
      }));
    if (options.length < 2) {
      setPollError(t('Add at least two times.'));
      return;
    }
    setPollBusy(true);
    setPollError('');
    const result = await social.createPoll(id, pollQuestion, options);
    setPollBusy(false);
    if (!result.ok) {
      setPollError(result.message);
      return;
    }
    setPollOpen(false);
    setPollTimes(['', '', '']);
    setMessage({ tone: 'ok', text: result.message });
    await loadEvents();
  };

  const closeCurrentPoll = async () => {
    if (!poll) return;
    const result = await social.closePoll(poll.id);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await loadEvents();
  };

  const openEditEvent = (event: CrewEvent) => {
    const starts = new Date(event.startsAt);
    const local = new Date(starts.getTime() - starts.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setEditEvent(event);
    setEditTitle(event.title);
    setEditStart(local);
    setEditLocation(event.location ?? '');
    setEditError('');
  };

  const saveEventEdit = async () => {
    if (!editEvent || editBusy) return;
    const startsAt = new Date(editStart);
    if (!editTitle.trim() || Number.isNaN(startsAt.getTime())) {
      setEditError(t('Add a title and choose a time.'));
      return;
    }
    setEditBusy(true);
    const result = await social.updateCrewEvent(editEvent.id, editTitle.trim(), startsAt.toISOString(), editLocation.trim());
    setEditBusy(false);
    if (!result.ok) {
      setEditError(result.message);
      return;
    }
    setEditEvent(null);
    setMessage({ tone: 'ok', text: result.message });
    await loadEvents();
  };

  const cancelEvent = async (event: CrewEvent) => {
    if (
      !window.confirm(
        t('Cancel {title}? Reminders stop and the session leaves the board.', { title: event.title }),
      )
    )
      return;
    const result = await social.cancelCrewEvent(event.id);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await loadEvents();
  };

  const attachPhoto = async (file: File | undefined) => {
    if (!file || !photoEventId) return;
    const upload = await social.uploadSessionPhoto(id, file);
    if (!upload.ok || !upload.path) {
      setMessage({ tone: 'error', text: upload.message });
      setPhotoEventId('');
      return;
    }
    const target = events.find((event) => event.id === photoEventId);
    const result = await social.setEventCheckin(photoEventId, target?.myCheck !== false, '', upload.path);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.ok ? t('Photo added to your check-in.') : result.message });
    setPhotoEventId('');
    if (result.ok) await loadEvents();
  };

  const viewPhoto = async (path: string) => {
    const result = await social.sessionPhotoUrl(path);
    if (result.url) window.open(result.url, '_blank', 'noopener');
    else setMessage({ tone: 'error', text: result.error ?? t('That photo could not be opened.') });
  };

  const replyToCheckin = async (eventId: string, userId: string) => {
    const note = window.prompt('Reply to this check-in');
    if (!note?.trim()) return;
    const result = await social.replyCheckin(eventId, userId, note);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await loadEvents();
  };

  const loadPlanRecap = async () => {
    try {
      const [nextPlan, nextRecap] = await Promise.all([social.loadCrewPlan(id), social.loadCrewRecap(id)]);
      setPlan(nextPlan);
      setRecap(nextRecap);
    } catch {
      setPlan(null);
      setRecap(null);
    }
    try {
      setTally(await social.loadPlanTally(id));
    } catch {
      setTally(null);
    }
    try {
      const nextPact = await social.loadPact(id);
      setPact(nextPact);
      setPactNote(nextPact?.note ?? '');
      if (nextPact) setPactDays(nextPact.targetDays);
    } catch {
      setPact(null);
    }
  };

  const checkIn = async (eventId: string, went: boolean) => {
    const note = went ? (window.prompt('Add a short note for the crew (optional)') ?? '') : '';
    const result = await social.setEventCheckin(eventId, went, note);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await loadEvents();
  };

  const copyLastPlan = async () => {
    if (planBusy) return;
    setPlanBusy(true);
    setPlanError('');
    const previous = await social.loadPreviousCrewPlan(id);
    if (!previous) {
      setPlanBusy(false);
      setPlanError(t('There is no earlier week to copy yet.'));
      return;
    }
    const result = await social.setCrewPlan(id, previous.title, previous.payload);
    setPlanBusy(false);
    if (!result.ok) {
      setPlanError(result.message);
      return;
    }
    setPlanOpen(false);
    setMessage({ tone: 'ok', text: t('Copied “{title}” to this week.', { title: previous.title }) });
    await loadPlanRecap();
  };

  const markPlanDone = async (done: boolean) => {
    if (tallyBusy) return;
    setTallyBusy(true);
    const result = await social.setPlanDone(id, done);
    setTallyBusy(false);
    if (!result.ok) {
      setMessage({ tone: 'error', text: result.message });
      return;
    }
    try {
      setTally(await social.loadPlanTally(id));
    } catch {
      /* keep the previous tally */
    }
  };

  const savePact = async () => {
    if (pactBusy) return;
    setPactBusy(true);
    const result = await social.setPact(id, pactDays, pactNote);
    setPactBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (!result.ok) return;
    try {
      setPact(await social.loadPact(id));
    } catch {
      /* keep the saved values */
    }
  };

  const nudgeCrew = async () => {
    if (pactBusy) return;
    setPactBusy(true);
    const result = await social.sendNudge(id);
    setPactBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  useEffect(() => {
    void load(true);
    void loadEvents();
    void loadPlanRecap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const activeMembers = useMemo(
    () => (data?.members ?? []).filter((member) => member.status === 'active'),
    [data?.members],
  );
  const isOwner = data?.conversation.myRole === 'owner';
  const isLeader = isOwner || data?.conversation.myRole === 'coach';
  const isActive = data?.conversation.myStatus === 'active';
  const planWorkout = plan ? workoutFromPayload(plan.payload.workout) : null;
  const planDays = useMemo(() => {
    const raw = plan?.payload.days;
    if (!Array.isArray(raw)) return [] as { day: string; workout: CustomWorkout }[];
    return raw
      .map((entry) => {
        const record = entry as { day?: unknown; workout?: unknown };
        const workout = workoutFromPayload(record.workout);
        return workout ? { day: String(record.day ?? '').slice(0, 3), workout } : null;
      })
      .filter((entry): entry is { day: string; workout: CustomWorkout } => Boolean(entry));
  }, [plan]);
  const memberIds = new Set([...(data?.members ?? []), ...(data?.invites ?? [])].map((member) => member.id));
  const candidates = social.friends.filter((friend) => !memberIds.has(friend.id));

  const act = async (result: Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    const value = await result;
    setBusy(false);
    setMessage({ tone: value.ok ? 'ok' : 'error', text: value.message });
    if (value.ok) await load();
    return value.ok;
  };

  const invite = async () => {
    if (!selectedIds.length) return;
    setBusy(true);
    let failed = '';
    for (const userId of selectedIds) {
      const result = await social.inviteCrewMember(id, userId, inviteRole);
      if (!result.ok) failed = result.message;
    }
    setBusy(false);
    setInviteOpen(false);
    setSelectedIds([]);
    setMessage({
      tone: failed ? 'error' : 'ok',
      text: failed || `${selectedIds.length} invite${selectedIds.length === 1 ? '' : 's'} sent.`,
    });
    await load();
  };

  const openCrewQr = async () => {
    setQrOpen(true);
    setQrError('');
    const result = await social.getCrewCode(id);
    if (result.ok && result.code) {
      setQrCode(result.code);
      setQrExpiresAt(result.expiresAt ?? '');
    } else {
      setQrError(result.message);
    }
  };

  const rotateQr = async () => {
    setQrBusy(true);
    setQrError('');
    const result = await social.rotateCrewCode(id);
    setQrBusy(false);
    if (!result.ok || !result.code) {
      setQrError(result.message);
      return;
    }
    setQrCode(result.code);
    setQrExpiresAt(result.expiresAt ?? '');
    setMessage({ tone: 'ok', text: result.message });
  };

  const revokeQr = async () => {
    if (!window.confirm(t('Revoke this crew QR? Anyone who already has it will no longer be able to join.'))) return;
    setQrBusy(true);
    const result = await social.revokeCrewCode(id);
    setQrBusy(false);
    if (!result.ok) {
      setQrError(result.message);
      return;
    }
    setQrCode('');
    setQrExpiresAt('');
    setQrError(t('This QR was revoked. Generate a new one when you are ready to invite someone.'));
    setMessage({ tone: 'ok', text: result.message });
  };

  const assignPlan = async (workoutId: string) => {
    const workout = state.customWorkouts.find((entry) => entry.id === workoutId);
    if (!workout) return;
    setPlanBusy(true);
    setPlanError('');
    const others = planDays.filter((entry) => entry.day !== planDay);
    const days = [...others, { day: planDay, workout: workoutSharePayload(workout) }];
    const result = await social.setCrewPlan(id, plan?.title ?? t('Crew week'), {
      workout: workoutSharePayload(workout),
      days,
      summary: `${days.length} day${days.length === 1 ? '' : 's'} planned`,
    });
    setPlanBusy(false);
    if (!result.ok) {
      setPlanError(result.message);
      return;
    }
    setPlanOpen(false);
    setMessage({ tone: 'ok', text: result.message });
    await loadPlanRecap();
  };

  const clearPlan = async () => {
    if (!window.confirm(t("Clear this week's plan for the crew?"))) return;
    setPlanBusy(true);
    const result = await social.clearCrewPlan(id);
    setPlanBusy(false);
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) await loadPlanRecap();
  };

  const usePlan = (start: boolean) => {
    if (!planWorkout) return;
    saveCustomWorkout(planWorkout);
    setMessage({ tone: 'ok', text: t('Plan saved to My Workouts.') });
    if (start) launch(customPlan(planWorkout, customWorkoutType(planWorkout)), navigate);
  };

  const useDayPlan = (workout: CustomWorkout, start: boolean) => {
    saveCustomWorkout(workout);
    setMessage({ tone: 'ok', text: t('Plan saved to My Workouts.') });
    if (start) launch(customPlan(workout, customWorkoutType(workout)), navigate);
  };

  const addEvent = async () => {
    const startsAt = new Date(eventStart);
    if (!eventTitle.trim() || Number.isNaN(startsAt.getTime())) {
      setEventError(t('Add a title and choose a time.'));
      return;
    }
    setEventBusy(true);
    setEventError('');
    const result = await social.createCrewEvent(
      id,
      eventTitle.trim(),
      startsAt.toISOString(),
      eventLocation.trim(),
      eventRepeat,
    );
    setEventBusy(false);
    if (!result.ok) {
      setEventError(result.message);
      return;
    }
    setEventOpen(false);
    setEventTitle('');
    setEventLocation('');
    setEventStart(tomorrowEvening());
    setEventRepeat(0);
    setMessage({ tone: 'ok', text: result.message });
    await loadEvents();
    await load();
  };

  const setRsvp = async (eventId: string, status: 'in' | 'maybe' | 'out') => {
    const result = await social.setCrewRsvp(eventId, status);
    if (!result.ok) {
      setMessage({ tone: 'error', text: result.message });
      return;
    }
    await loadEvents();
  };

  const leave = async () => {
    if (
      !window.confirm(
        isOwner ? t('Leave and hand the crew to another member?') : t('Leave this crew?'),
      )
    )
      return;
    const ok = await act(social.leaveCrew(id));
    if (ok) navigate('circle/crews');
  };

  if (loading) {
    return (
      <div className="screen">
        <PageHead eyebrow={t('Crew')} title={t('Loading crew…')} onBack={back} />
        <section className="card circle-loading">
          <span className="camera-spinner" aria-hidden />
        </section>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="screen">
        <PageHead eyebrow={t('Crew')} title={t('Crew unavailable')} onBack={back} />
        <section className="card circle-error">
          <p className="small">{error || 'You are not a member of this crew.'}</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => navigate('circle/crews')}>
            {t("Back to Circle")}
          </button>
        </section>
      </div>
    );
  }

  const crew = data.conversation.crew;

  return (
    <div className="screen">
      <PageHead
        eyebrow={t("Crew")}
        title={data.conversation.title}
        sub={[crew?.description, crew?.gym].filter(Boolean).join(' · ') || t('A private group inside your Circle.')}
        onBack={back}
      />

      {data.conversation.myStatus === 'invited' ? (
        <section className="card crew-invite-card">
          <span className="eyebrow accent-text">{data.conversation.myRole === 'coach' ? t('Coach invite') : t('Crew invite')}</span>
          <p className="display">{t('Join {name}?', { name: data.conversation.title })}</p>
          <p className="small muted">
            {t("You will see the crew chat and the people in it. Nothing is public, and you can leave at any time.")}
          </p>
          <div className="circle-add-actions">
            <button type="button" className="btn btn-primary" onClick={() => void act(social.acceptCrewInvite(id))}>
              <IconCheck size={15} /> {t('Join crew')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void act(social.declineCrewInvite(id))}>
              Decline
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="card crew-hero">
            <div className="crew-hero-top">
              <div>
                <span className="eyebrow">{t('Crew')}</span>
                <p className="display crew-title">{data.conversation.title}</p>
                <p className="tiny muted">
                  {t('{count} members', { count: activeMembers.length })} · {t(data.conversation.myRole === 'owner' ? 'owner' : data.conversation.myRole === 'coach' ? 'coach' : 'member')}
                </p>
              </div>
              <span className="empty-icon">
                <IconUsers size={23} />
              </span>
            </div>
            <div className="circle-actions">
              <button type="button" className="btn btn-primary" onClick={() => navigate(`chat/${id}`)}>
                {t('Open crew chat')} <IconArrowRight size={15} />
              </button>
              {isOwner && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setInviteOpen(true);
                    setMessage(null);
                  }}
                >
                  <IconPlus size={15} /> Invite
                </button>
              )}
              {isOwner && (
                <button type="button" className="btn btn-ghost" onClick={() => void openCrewQr()}>
                  <IconQr size={15} /> Crew QR
                </button>
              )}
            </div>
          </section>

          {message && (
            <p className={message.tone === 'ok' ? 'notice' : 'form-error'} role="status">
              {message.text}
            </p>
          )}

          <section className="card crew-weekly">
            <SectionHead
              title={t("This week's plan")}
              action={isLeader ? (plan ? t('Replace') : t('Set plan')) : undefined}
              onAction={() => {
                setPlanError('');
                setPlanOpen(true);
              }}
            />
            {plan ? (
              <>
                <div className="crew-plan-head">
                  <span className="eyebrow">Coach plan · {plan.createdByName}</span>
                  <p className="display crew-plan-title">{plan.title}</p>
                  {planWorkout && (
                    <p className="tiny muted">
                      {planWorkout.blocks.length} exercises · {Math.max(1, Math.round(workoutSeconds(planWorkout) / 60))}{' '}
                      min · {planWorkout.blocks.map((block) => block.label).slice(0, 3).join(' · ')}
                    </p>
                  )}
                </div>
                {planDays.length > 0 && (
                  <div className="crew-plan-days">
                    {planDays.map((entry) => (
                      <div className="crew-plan-day" key={entry.day}>
                        <span className="eyebrow">{entry.day}</span>
                        <span className="mini-title">{entry.workout.name}</span>
                        <button type="button" className="text-link" onClick={() => useDayPlan(entry.workout, true)}>
                          Start
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {planWorkout && (
                  <div className="circle-actions">
                    <button type="button" className="btn btn-primary" onClick={() => usePlan(true)}>
                      <IconPlay size={15} />{t("Save & start")}</button>
                    <button type="button" className="btn btn-ghost" onClick={() => usePlan(false)}>
                      {t("Save to My Workouts")}
                    </button>
                    {isLeader && (
                      <button type="button" className="text-link danger-text" disabled={planBusy} onClick={() => void clearPlan()}>
                        Clear
                      </button>
                    )}
                  </div>
                )}
                {tally && (
                  <div className="crew-tally">
                    <span className="tiny muted">
                      {t('{done} of {total} did this week\'s plan', { done: tally.done, total: tally.members })}
                    </span>
                    <button
                      type="button"
                      className="text-link"
                      disabled={tallyBusy}
                      onClick={() => void markPlanDone(!tally.mine)}
                    >
                      {tally.mine ? t('Undo my check-in') : t('I did it')}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="small muted">
                {t('No plan set for this week.')}{' '}
                {isLeader ? t('Choose one of your custom workouts.') : t('Your coach can add one.')}
              </p>
            )}
          </section>

          <section className="card crew-pact">
            <SectionHead title={t("Weekly pact")} />
            {pact ? (
              <div className="pact-summary">
                <p className="display pact-progress">
                  {t('{done} of {total}', { done: pact.onTrack, total: pact.members })}
                </p>
                <p className="tiny muted">
                  {t('on track with {days} days · set by {name}', {
                    days: pact.targetDays,
                    name: pact.createdByName,
                  })}
                </p>
                {pact.note && <p className="small">{pact.note}</p>}
              </div>
            ) : (
              <p className="small muted">{t("A shared target for the week. Progress is a neutral count of who trained the target days, never a ranking.")}</p>
            )}
            <p className="eyebrow crew-subhead mt-12">{t("Target days")}</p>
            <div className="chip-wrap">
              {[2, 3, 4, 5, 6].map((days) => (
                <Chip key={days} active={pactDays === days} onClick={() => setPactDays(days)}>
                  {t('{count} days', { count: days })}
                </Chip>
              ))}
            </div>
            <label className="field mt-12">
              <span>{t("Optional line")}</span>
              <input
                value={pactNote}
                maxLength={80}
                placeholder={t("Four sessions before Sunday.")}
                onChange={(event) => setPactNote(event.target.value)}
              />
            </label>
            <div className="circle-actions mt-12">
              <button type="button" className="btn btn-primary btn-sm" disabled={pactBusy} onClick={() => void savePact()}>
                {pact ? t('Update pact') : t('Set pact')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={pactBusy} onClick={() => void nudgeCrew()}>
                {t("Nudge the crew")}
              </button>
            </div>
          </section>

          <section className="card crew-recap">
            <SectionHead title={t('Private weekly recap')} />
            {recap ? (
              <>
                <div className="crew-recap-grid">
                  <span><strong className="display">{recap.sessions}</strong><small>{t('sessions')}</small></span>
                  <span><strong className="display">{recap.going}</strong><small>{t('RSVPs in')}</small></span>
                  <span><strong className="display">{recap.messages}</strong><small>{t('messages')}</small></span>
                  <span><strong className="display">{recap.members}</strong><small>{t('members')}</small></span>
                </div>
                {recap.nextSession && (
                  <p className="tiny muted">Next up: {recap.nextSession.title} · {eventWhen(recap.nextSession.startsAt)}</p>
                )}
                <p className="tiny muted">{t('Aggregates only. No rankings, no public feed.')}</p>
              </>
            ) : (
              <p className="small muted">{t('The recap appears once the crew starts training together.')}</p>
            )}
          </section>

          <section className="card crew-poll">
            <SectionHead
              title={t('When can you train?')}
              action={isActive ? t('New poll') : undefined}
              onAction={() => {
                setPollError('');
                setPollOpen(true);
              }}
            />
            {poll ? (
              <>
                <p className="small">{poll.question}</p>
                <div className="crew-poll-options">
                  {poll.options.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={`crew-poll-option${option.mine ? ' is-on' : ''}`}
                      onClick={() => void vote(option.id)}
                    >
                      <span>{option.label}</span>
                      <span className="tiny muted">{option.votes} in</span>
                    </button>
                  ))}
                </div>
                <p className="tiny muted">{t('Tap a time to vote, tap again to take it back.')}</p>
                {(poll.createdBy === social.session?.user.id || isLeader) && (
                  <button type="button" className="text-link mt-12" onClick={() => void closeCurrentPoll()}>
                    Close poll
                  </button>
                )}
              </>
            ) : (
              <p className="small muted">{t('No open poll. Ask the crew when they can train before adding a session.')}</p>
            )}
          </section>

          <section className="card">
            <SectionHead
              title={t('Training board')}
              action={isActive ? t('Add session') : undefined}
              onAction={() => {
                setEventError('');
                setEventOpen(true);
              }}
            />
            {events.length === 0 ? (
              <p className="small muted">
                {t("No sessions planned. Add a time and the crew can tap in or say maybe.")}
              </p>
            ) : (
              <div className="crew-events">
                {events.map((event) => (
                  <div className="crew-event" key={event.id}>
                    <div className="crew-event-main">
                      <span className="eyebrow">{eventWhen(event.startsAt)}</span>
                      <span className="mini-title">{event.title}</span>
                      <span className="tiny muted block">
                        {[event.repeatWeekly ? t('Weekly') : '', event.location, `${event.createdByName} added`]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {event.inNames && event.inNames.length > 0 && (
                        <span className="tiny muted block">In: {event.inNames.join(', ')}</span>
                      )}
                    </div>
                    <div className="chip-wrap crew-event-rsvp">
                      <Chip active={event.mine === 'in'} onClick={() => void setRsvp(event.id, 'in')}>
                        In · {event.going}
                      </Chip>
                      <Chip active={event.mine === 'maybe'} onClick={() => void setRsvp(event.id, 'maybe')}>
                        Maybe · {event.maybe}
                      </Chip>
                      <Chip active={event.mine === 'out'} onClick={() => void setRsvp(event.id, 'out')}>
                        Out
                      </Chip>
                    </div>
                    <div className="crew-checkin">
                      <span className="tiny muted">
                        {event.went ?? 0} went · {event.skipped ?? 0} missed
                      </span>
                      <span className="crew-checkin-actions">
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => void checkIn(event.id, true)}
                        >
                          {event.myCheck === true ? t('Went ✓') : t('I went')}
                        </button>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => void checkIn(event.id, false)}
                        >
                          {event.myCheck === false ? t('Missed ✓') : t('Missed it')}
                        </button>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => downloadEventIcs(event)}
                        >
                          {t("Add to calendar")}
                        </button>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            const start = new Date(event.startsAt);
                            if (Number.isNaN(start.getTime())) return;
                            addCalendarEvent({
                              id: uid('event'),
                              date: dayKey(start),
                              title: event.title,
                              type: 'class',
                              start: `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`,
                              duration: 90,
                              location: event.location,
                              reminderMin: 60,
                              shared: true,
                            });
                            setMessage({ tone: 'ok', text: t('Added to your calendar. RSVP there to share it with friends.') });
                          }}
                        >
                          My calendar
                        </button>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            setPhotoEventId(event.id);
                            photoRef.current?.click();
                          }}
                        >
                          Photo
                        </button>
                      </span>
                      {event.notes && event.notes.length > 0 && (
                        <div className="crew-notes">
                          {event.notes.map((note, index) => (
                            <p className="tiny muted" key={`${event.id}-note-${index}`}>
                              {note.name}
                              {note.note ? `: ${note.note}` : ''}
                              {note.reply ? ` · Coach: ${note.reply}` : ''}
                              {note.photoPath && (
                                <>
                                  {' · '}
                                  <button type="button" className="text-link" onClick={() => void viewPhoto(note.photoPath ?? '')}>
                                    See photo
                                  </button>
                                </>
                              )}
                              {isLeader && note.userId && (
                                <>
                                  {' · '}
                                  <button
                                    type="button"
                                    className="text-link"
                                    onClick={() => void replyToCheckin(event.id, note.userId ?? '')}
                                  >
                                    Reply
                                  </button>
                                </>
                              )}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                    {isLeader && (
                      <div className="crew-event-admin">
                        <button type="button" className="text-link" onClick={() => openEditEvent(event)}>
                          Edit session
                        </button>
                        <button type="button" className="text-link danger-text" onClick={() => void cancelEvent(event)}>
                          {t('Cancel session')}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <SectionHead title={`${t('Members')} · ${activeMembers.length}`} />
            <div className="crew-member-list">
              {activeMembers.map((member) => (
                <div className="crew-member" key={member.id}>
                  <Avatar name={member.name} avatar={member.avatar} />
                  <span className="list-main">
                    <span className="mini-title">
                      {member.name}
                      {member.id !== social.session?.user.id && social.isOnline(member.id) && (
                        <span className="online-dot is-on member-online" role="img" aria-label={t('Online')} />
                      )}
                    </span>
                    <span className="tiny muted block">
                      {member.role === 'owner' ? t('Owner') : member.role === 'coach' ? t('Coach') : t('Member')}
                      {social.isOnline(member.id) ? ' · online' : ''}
                    </span>
                  </span>
                  {member.id !== social.session?.user.id && isOwner && (
                    <span className="crew-member-actions">
                      <button
                        type="button"
                        className="text-link"
                        disabled={busy}
                        onClick={() =>
                          void act(social.setCrewRole(id, member.id, member.role === 'coach' ? 'member' : 'coach'))
                        }
                      >
                        <IconShield size={13} /> {member.role === 'coach' ? t('Member') : t('Coach')}
                      </button>
                      <button
                        type="button"
                        className="text-link danger-text"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(t('Remove {name} from the crew?', { name: member.name }))) {
                            void act(social.removeCrewMember(id, member.id));
                          }
                        }}
                      >
                        <IconTrash size={13} /> {t('Remove')}
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
            {isOwner && data.invites.length > 0 && (
              <>
                <p className="eyebrow crew-subhead">{t('Waiting to join')}</p>
                <div className="crew-member-list">
                  {data.invites.map((member) => (
                    <div className="crew-member is-pending" key={member.id}>
                      <Avatar name={member.name} avatar={member.avatar} />
                      <span className="list-main">
                        <span className="mini-title">{member.name}</span>
                        <span className="tiny muted block">
                          Waiting to join · {member.role === 'coach' ? 'coach' : 'member'}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="text-link danger-text"
                        disabled={busy}
                        onClick={() => void act(social.removeCrewMember(id, member.id))}
                      >
                        {t('Cancel')}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="card">
            <SectionHead title={t('Crew boundaries')} />
            <ul className="circle-points">
              <li>
                <IconCheck size={15} /> {t('Only crew members see this chat.')}
              </li>
              <li>
                <IconCheck size={15} /> {t('A crew holds up to 8 people.')}
              </li>
              <li>
                <IconCheck size={15} /> {t('Leave at any time; the owner can hand over the crew.')}
              </li>
            </ul>
            <button type="button" className="btn btn-danger mt-12" disabled={busy || !isActive} onClick={() => void leave()}>
              {isOwner ? t('Leave and hand over crew') : t('Leave crew')}
            </button>
          </section>
        </>
      )}

      <Modal
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        title={t("Set this week's plan")}
      >
        <p className="small muted">
          {t("Choose one of your custom workouts. The whole crew sees it until the week ends. This is private to the crew.")}
        </p>
        <button type="button" className="btn btn-ghost btn-sm mt-12" disabled={planBusy} onClick={() => void copyLastPlan()}>
          {t("Start from last week's plan")}
        </button>
        <p className="eyebrow crew-subhead mt-12">{t('Day')}</p>
        <div className="chip-wrap">
          {[t('Mon'), 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
            <Chip key={day} active={planDay === day} onClick={() => setPlanDay(day)}>
              {day}
            </Chip>
          ))}
        </div>
        {state.customWorkouts.length === 0 ? (
          <p className="small muted mt-12">{t('Create a workout in My Workouts first, then come back.')}</p>
        ) : (
          <div className="share-options mt-12">
            {state.customWorkouts.map((workout) => (
              <button
                type="button"
                className="list-card"
                key={workout.id}
                disabled={planBusy}
                onClick={() => void assignPlan(workout.id)}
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
                <IconArrowRight size={15} />
              </button>
            ))}
          </div>
        )}
        {planError && <p className="form-error">{planError}</p>}
      </Modal>

      <Modal
        open={pollOpen}
        onClose={() => setPollOpen(false)}
        title={t('Find a time')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setPollOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="button" className="btn btn-primary" disabled={pollBusy} onClick={() => void submitPoll()}>
              {pollBusy ? t('Opening…') : t('Open poll')}
            </button>
          </div>
        }
      >
        <label className="field">
          <span className="eyebrow">{t('Question')}</span>
          <input className="input" maxLength={80} value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} />
        </label>
        {pollTimes.map((value, index) => (
          <label className="field" key={index}>
            <span className="eyebrow">{['First option', 'Second option', 'Third option'][index]}</span>
            <input
              className="input"
              type="datetime-local"
              value={value}
              onChange={(event) =>
                setPollTimes((current) => current.map((entry, position) => (position === index ? event.target.value : entry)))
              }
            />
          </label>
        ))}
        {pollError && <p className="form-error">{pollError}</p>}
        <p className="tiny muted">{t('Only this crew sees the poll. Opening a new one closes the old one.')}</p>
      </Modal>

      <Modal
        open={Boolean(editEvent)}
        onClose={() => setEditEvent(null)}
        title={t('Edit session')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditEvent(null)}>
              {t('Cancel')}
            </button>
            <button type="button" className="btn btn-primary" disabled={editBusy} onClick={() => void saveEventEdit()}>
              {editBusy ? t('Saving…') : t('Save session')}
            </button>
          </div>
        }
      >
        <label className="field">
          <span className="eyebrow">{t('Session')}</span>
          <input className="input" maxLength={80} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} />
        </label>
        <label className="field">
          <span className="eyebrow">{t('When')}</span>
          <input
            className="input"
            type="datetime-local"
            value={editStart}
            onChange={(event) => setEditStart(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="eyebrow">{t('Where')}</span>
          <input
            className="input"
            maxLength={80}
            value={editLocation}
            onChange={(event) => setEditLocation(event.target.value)}
          />
        </label>
        {editError && <p className="form-error">{editError}</p>}
        <p className="tiny muted">{t('Everyone gets a line in the crew chat when a session changes.')}</p>
      </Modal>

      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void attachPhoto(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title={t('Crew QR')}>
        {qrCode ? (
          <div className="qr-card">
            <div className="qr-code-wrap">
              <QRCodeSVG value={`CWCREW:${qrCode}`} size={214} bgColor="#ffffff" fgColor="#111111" />
            </div>
            <p className="display qr-code-label">{qrCode}</p>
            <p className="small muted">
              A friend scans this inside CORNERWORK and joins this crew directly. This code expires
              {qrExpiresAt
                ? ` ${new Date(qrExpiresAt).toLocaleString(localeFor(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
                : ' soon'}.
            </p>
            <div className="circle-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  void navigator.clipboard.writeText(`CWCREW:${qrCode}`);
                  setMessage({ tone: 'ok', text: t('Crew QR code copied.') });
                }}
              >
                {t("Copy crew code")}
              </button>
              <button type="button" className="btn btn-ghost" disabled={qrBusy} onClick={() => void rotateQr()}>
                {qrBusy ? t('Working…') : t('New 24-hour QR')}
              </button>
              <button type="button" className="btn btn-danger" disabled={qrBusy} onClick={() => void revokeQr()}>
                Revoke
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="small muted">{qrError || 'Loading the crew QR…'}</p>
            <button
              type="button"
              className="btn btn-primary mt-12"
              disabled={qrBusy}
              onClick={() => void rotateQr()}
            >
              {qrBusy ? t('Generating…') : t('Generate a 24-hour QR')}
            </button>
          </>
        )}
      </Modal>

      <Modal
        open={eventOpen}
        onClose={() => setEventOpen(false)}
        title={t('Add a crew session')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEventOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="button" className="btn btn-primary" disabled={eventBusy} onClick={() => void addEvent()}>
              {eventBusy ? t('Adding…') : t('Add to board')}
            </button>
          </div>
        }
      >
        <label className="field">
          <span className="eyebrow">{t('Session')}</span>
          <input
            className="input"
            maxLength={80}
            placeholder={t('e.g. Saturday pads and bags')}
            value={eventTitle}
            onChange={(event) => setEventTitle(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="eyebrow">{t('When')}</span>
          <input
            className="input"
            type="datetime-local"
            value={eventStart}
            onChange={(event) => setEventStart(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="eyebrow">{t('Where')}</span>
          <input
            className="input"
            maxLength={80}
            placeholder={t('Optional')}
            value={eventLocation}
            onChange={(event) => setEventLocation(event.target.value)}
          />
        </label>
        <label className="crew-toggle">
          <input
            type="checkbox"
            checked={eventRepeat > 0}
            onChange={(event) => setEventRepeat(event.target.checked ? 3 : 0)}
          />
          <span>{t('Repeat weekly for 4 weeks')}</span>
        </label>
        {eventError && <p className="form-error">{eventError}</p>}
        <p className="tiny muted">{t('Only this crew sees the board. You are marked in automatically.')}</p>
      </Modal>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t('Invite friends')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setInviteOpen(false)}>
              {t('Cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !selectedIds.length}
              onClick={() => void invite()}
            >
              Send invite
            </button>
          </div>
        }
      >
        <p className="small muted">{t('Only accepted friends can join. They have to accept before they see the chat.')}</p>
        <div className="seg crew-role-seg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={inviteRole === 'member'}
            className={`seg-item${inviteRole === 'member' ? ' is-on' : ''}`}
            onClick={() => setInviteRole('member')}
          >
            Member
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inviteRole === 'coach'}
            className={`seg-item${inviteRole === 'coach' ? ' is-on' : ''}`}
            onClick={() => setInviteRole('coach')}
          >
            Coach
          </button>
        </div>
        {candidates.length === 0 ? (
          <p className="small muted mt-12">{t('Everyone in your Circle is already here or invited.')}</p>
        ) : (
          <div className="crew-candidates">
            {candidates.map((friend) => {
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
                    onChange={() =>
                      setSelectedIds((current) =>
                        current.includes(friend.id)
                          ? current.filter((value) => value !== friend.id)
                          : [...current, friend.id],
                      )
                    }
                  />
                </label>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
