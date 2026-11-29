import { useEffect, useRef, useState } from 'react';
import type { Equipment, Level, NotificationPrefs, Profile as ProfileType, Stance } from '../types';
import { EQUIPMENT_LABELS } from '../data/strength';
import { programById } from '../data/programs';
import { useStore } from '../lib/store';
import { useSocial } from '../lib/social';
import { computeStats } from '../lib/stats';
import { useInstallPrompt } from '../lib/install';
import { fileToAvatar } from '../lib/image';
import { Chip, Modal, PageHead, Segmented, SectionHead, Stepper, Switch } from '../components/ui';
import { IconArrowRight, IconCamera, IconCheck, IconEdit, IconSound, IconTimer, IconTrash, IconUsers } from '../components/Icons';

const GOALS = [
  'Get fit through boxing',
  'Lose fat',
  'Build muscle',
  'Improve boxing technique',
  'Improve conditioning',
  'General fitness',
];

const EQUIPMENT: Equipment[] = [
  'none',
  'dumbbells',
  'barbell',
  'pullup-bar',
  'kettlebell',
  'medicine-ball',
  'bands',
  'full-gym',
];

const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];

const STANCES: Stance[] = ['Orthodox', 'Southpaw', 'Switch'];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

export default function Profile({ navigate }: { navigate: (path: string) => void }) {
  const { state, saveProfile, saveAthlete, setSettings, stopProgram, exportData, reset } = useStore();
  const social = useSocial();
  const { friends, incoming } = social;
  const [draft, setDraft] = useState<ProfileType>({ ...state.profile });
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editing, setEditing] = useState(false);
  const [athleteDraft, setAthleteDraft] = useState({ ...state.athlete });
  const [photoError, setPhotoError] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountMessage, setAccountMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stats = computeStats(state);
  const program = state.program ? programById(state.program.id) : undefined;
  const { canInstall, installed, ios, install } = useInstallPrompt();
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.profile);

  const openEdit = () => {
    setAthleteDraft({ ...state.athlete });
    setPhotoError('');
    setEditing(true);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const avatar = await fileToAvatar(file);
      setAthleteDraft((a) => ({ ...a, avatar }));
      setPhotoError('');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'That photo could not be used.');
    }
  };

  const saveAthleteDraft = () => {
    saveAthlete(athleteDraft);
    saveProfile({ ...state.profile, name: draft.name });
    setEditing(false);
    setSaved(false);
  };

  const patch = (p: Partial<ProfileType>) => {
    setDraft((d) => ({ ...d, ...p }));
    setSaved(false);
  };

  const toggleEquipment = (eq: Equipment) => {
    if (eq === 'none') {
      patch({ equipment: ['none'] });
      return;
    }
    const next = draft.equipment.includes(eq)
      ? draft.equipment.filter((e) => e !== eq)
      : [...draft.equipment.filter((e) => e !== 'none'), eq];
    patch({ equipment: next.length ? next : ['none'] });
  };

  const save = () => {
    saveProfile(draft);
    setSaved(true);
  };

  const saveAccount = async () => {
    setAccountBusy(true);
    setAccountMessage(null);
    const result = await social.saveAccount(accountEmail, accountPassword);
    setAccountBusy(false);
    setAccountMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setAccountPassword('');
  };

  useEffect(() => {
    if (!social.session) return;
    let cancelled = false;
    void social
      .loadNotificationPrefs()
      .then((next) => {
        if (!cancelled) setPrefs(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [social.session?.user.id]);

  const patchPrefs = async (next: NotificationPrefs) => {
    setPrefs(next);
    setPrefsBusy(true);
    const result = await social.saveNotificationPrefs(next);
    setPrefsBusy(false);
    if (!result.ok) setAccountMessage({ tone: 'error', text: result.message });
  };

  const forgotPassword = async () => {
    setAccountBusy(true);
    setAccountMessage(null);
    const result = await social.resetPassword(accountEmail);
    setAccountBusy(false);
    setAccountMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  const changePassword = async () => {
    setAccountBusy(true);
    setAccountMessage(null);
    const result = await social.changePassword(accountPassword);
    setAccountBusy(false);
    setAccountMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setAccountPassword('');
  };

  const signInAccount = async () => {
    setAccountBusy(true);
    setAccountMessage(null);
    const result = await social.signInAccount(accountEmail, accountPassword);
    setAccountBusy(false);
    setAccountMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
    if (result.ok) setAccountPassword('');
  };

  const download = () => {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cornerwork-data.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="screen">
      <PageHead
        eyebrow="Profile"
        title="Your corner."
        sub={`Level ${stats.level.index} · ${stats.level.name} · ${stats.count} sessions logged.`}
      />

      <section className="athlete-card">
        <span className="athlete-glow" aria-hidden />
        <div className="athlete-top">
          <button type="button" className="avatar-edit" aria-label="Change profile photo" onClick={openEdit}>
            {state.athlete.avatar ? (
              <img className="avatar avatar-img avatar-lg" src={state.athlete.avatar} alt="" width={78} height={78} />
            ) : (
              <span className="avatar avatar-lg">{initials(state.profile.name || 'You') || '?'}</span>
            )}
            <span className="avatar-edit-badge">
              <IconCamera size={13} />
            </span>
          </button>
          <div className="athlete-info">
            <span className="eyebrow">Athlete</span>
            <h2 className="display athlete-name">{(state.profile.name || 'Unnamed athlete').trim()}</h2>
            <p className="tiny muted">
              {[state.athlete.gym, state.athlete.location].filter(Boolean).join(' · ') || 'Add your gym and stance'}
            </p>
            <div className="chip-wrap athlete-chips">
              <span className="chip chip-static is-accent">{state.athlete.stance}</span>
              {state.athlete.weightClass && <span className="chip chip-static">{state.athlete.weightClass}</span>}
              <span className="chip chip-static">Level {stats.level.index}</span>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Edit athlete card" onClick={openEdit}>
            <IconEdit size={17} />
          </button>
        </div>

        {state.athlete.tagline && <p className="athlete-tagline">“{state.athlete.tagline}”</p>}

        <div className="athlete-stats">
          <div>
            <span className="display">{stats.streak}</span>
            <span className="tiny muted">day streak</span>
          </div>
          <div>
            <span className="display">{stats.weekMinutes}</span>
            <span className="tiny muted">min this week</span>
          </div>
          <div>
            <span className="display">{stats.totalRounds}</span>
            <span className="tiny muted">rounds</span>
          </div>
          <div>
            <span className="display">{stats.xp}</span>
            <span className="tiny muted">XP</span>
          </div>
        </div>

        <div className="athlete-actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate('circle')}>
            <IconUsers size={15} /> Circle{friends.length ? ` · ${friends.length}` : ''}
            {incoming.length > 0 && <span className="circle-button-dot" aria-label={`${incoming.length} requests`} />}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('custom')}>
            <IconTimer size={15} /> My workouts
          </button>
        </div>
      </section>

      <section className="card install-card">
        <SectionHead title="Install on your phone" />
        {installed ? (
          <div className="install-state">
            <IconCheck size={18} />
            <p className="small">
              CORNERWORK is installed. Open it from your home screen — it runs full-screen like any other app.
            </p>
          </div>
        ) : (
          <>
            <p className="small muted">
              Add CORNERWORK to your home screen from this page. It gets its own icon, opens full-screen, and keeps
              working without a connection once loaded. Your training data stays on your device.
            </p>
            {canInstall ? (
              <button type="button" className="btn btn-primary mt-12" onClick={() => void install()}>
                Install app
              </button>
            ) : ios ? (
              <ol className="install-steps">
                <li>Open this page in Safari.</li>
                <li>Tap the Share button.</li>
                <li>
                  Choose <strong>Add to Home Screen</strong>, then Add.
                </li>
              </ol>
            ) : (
              <ol className="install-steps">
                <li>Open this page in Chrome, Edge or Samsung Internet.</li>
                <li>Open the browser menu (⋮) — or the install icon in the address bar on desktop.</li>
                <li>
                  Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
              </ol>
            )}
            <p className="tiny muted mt-12">On a phone that is not connected to the internet, open the installed app anyway — the last version is cached.</p>
          </>
        )}
      </section>

      <section className="card">
        <SectionHead title="Your Circle account" />
        {social.passwordRecovery && (
          <div className="recovery-box">
            <p className="small">Set a new password for {social.accountEmail ?? 'this account'}.</p>
            <label className="field">
              <span className="eyebrow">New password</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={accountPassword}
                onChange={(event) => setAccountPassword(event.target.value)}
              />
            </label>
            {accountMessage && (
              <p className={accountMessage.tone === 'ok' ? 'notice' : 'form-error'} role="status">
                {accountMessage.text}
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={accountBusy || accountPassword.length < 8}
              onClick={() => void changePassword()}
            >
              {accountBusy ? 'Saving…' : 'Set new password'}
            </button>
          </div>
        )}
        {social.accountEmail ? (
          <div className="install-state">
            <IconCheck size={18} />
            <p className="small">
              Signed in as <strong>{social.accountEmail}</strong>. Your Circle follows this account on any phone.
            </p>
          </div>
        ) : (
          <>
            <p className="small muted">
              Your Circle currently lives on this device. Save an email and password to use the same Circle on
              another phone. Training history stays on each device.
            </p>
            <label className="field">
              <span className="eyebrow">Email</span>
              <input
                className="input"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={accountEmail}
                onChange={(event) => {
                  setAccountEmail(event.target.value);
                  setAccountMessage(null);
                }}
              />
            </label>
            <label className="field">
              <span className="eyebrow">Password</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                placeholder="At least 8 characters"
                value={accountPassword}
                onChange={(event) => {
                  setAccountPassword(event.target.value);
                  setAccountMessage(null);
                }}
              />
            </label>
            {social.accountPendingEmail && (
              <p className="notice">Confirm {social.accountPendingEmail} from your inbox, then sign in here.</p>
            )}
            {accountMessage && (
              <p className={accountMessage.tone === 'ok' ? 'notice' : 'form-error'} role="status">
                {accountMessage.text}
              </p>
            )}
            <div className="combo-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={accountBusy || !accountEmail.trim() || accountPassword.length < 8}
                onClick={() => void saveAccount()}
              >
                {accountBusy ? 'Saving…' : 'Save this account'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={accountBusy || !accountEmail.trim() || !accountPassword}
                onClick={() => void signInAccount()}
              >
                Sign in
              </button>
            </div>
            <button
              type="button"
              className="text-link mt-12"
              disabled={accountBusy || !accountEmail.trim()}
              onClick={() => void forgotPassword()}
            >
              Forgot password?
            </button>
            <p className="tiny muted mt-12">
              Already saved this Circle? Sign in with the same email and password. If your project requires email
              confirmation, confirm your inbox once before signing in.
            </p>
          </>
        )}
      </section>

      <section className="card">
        <SectionHead title="Alert settings" />
        {prefs ? (
          <>
            <label className="crew-toggle">
              <input
                type="checkbox"
                disabled={prefsBusy}
                checked={prefs.messages}
                onChange={(event) => void patchPrefs({ ...prefs, messages: event.target.checked })}
              />
              <span>New messages in my chats</span>
            </label>
            <label className="crew-toggle">
              <input
                type="checkbox"
                disabled={prefsBusy}
                checked={prefs.nudges}
                onChange={(event) => void patchPrefs({ ...prefs, nudges: event.target.checked })}
              />
              <span>Nudges and pact updates</span>
            </label>
            <label className="crew-toggle">
              <input
                type="checkbox"
                disabled={prefsBusy}
                checked={prefs.reminders}
                onChange={(event) => void patchPrefs({ ...prefs, reminders: event.target.checked })}
              />
              <span>Crew session reminders</span>
            </label>
            <p className="eyebrow crew-subhead mt-12">Quiet hours</p>
            <div className="prefs-quiet">
              <label className="field">
                <span>From</span>
                <select
                  className="input"
                  value={prefs.quietFrom ?? ''}
                  disabled={prefsBusy}
                  onChange={(event) =>
                    void patchPrefs({
                      ...prefs,
                      quietFrom: event.target.value === '' ? null : Number(event.target.value),
                    })
                  }
                >
                  <option value="">Off</option>
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option value={hour} key={hour}>{`${String(hour).padStart(2, '0')}:00`}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>To</span>
                <select
                  className="input"
                  value={prefs.quietTo ?? ''}
                  disabled={prefsBusy}
                  onChange={(event) =>
                    void patchPrefs({
                      ...prefs,
                      quietTo: event.target.value === '' ? null : Number(event.target.value),
                    })
                  }
                >
                  <option value="">Off</option>
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option value={hour} key={hour}>{`${String(hour).padStart(2, '0')}:00`}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="tiny muted mt-12">
              During quiet hours alerts are held back entirely; the chat still shows everything when you open it.
            </p>
          </>
        ) : (
          <p className="small muted">Loading your alert settings…</p>
        )}
      </section>

      <section className="card">
        <SectionHead title="Training profile" action="Edit name & card" onAction={openEdit} />
        <div className="field">
          <span className="eyebrow">Main goal</span>
          <div className="chip-wrap">
            {GOALS.map((g) => (
              <Chip key={g} active={draft.goal === g} onClick={() => patch({ goal: g })}>
                {g}
              </Chip>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="eyebrow">Boxing experience</span>
          <Segmented options={LEVELS} value={draft.experience} onChange={(v) => patch({ experience: v })} />
        </div>

        <div className="field">
          <span className="eyebrow">Fitness level</span>
          <Segmented options={LEVELS} value={draft.fitness} onChange={(v) => patch({ fitness: v })} />
        </div>

        <div className="field-row">
          <Stepper label="Days / week" value={draft.daysPerWeek} onChange={(v) => patch({ daysPerWeek: v })} min={1} max={7} />
          <Stepper
            label="Session length"
            value={draft.duration}
            display={`${draft.duration}m`}
            onChange={(v) => patch({ duration: v })}
            min={10}
            max={120}
            step={5}
          />
        </div>

        <div className="field">
          <span className="eyebrow">Equipment</span>
          <div className="chip-wrap">
            {EQUIPMENT.map((eq) => (
              <Chip key={eq} active={draft.equipment.includes(eq)} onClick={() => toggleEquipment(eq)}>
                {EQUIPMENT_LABELS[eq]}
              </Chip>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="eyebrow">Limitations or notes</span>
          <textarea
            className="input textarea"
            rows={2}
            placeholder="Knees, lower back, shoulders…"
            value={draft.limitations}
            onChange={(e) => patch({ limitations: e.target.value })}
          />
        </label>

        <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty && !saved}>
          {saved && !dirty ? (
            <>
              <IconCheck size={15} /> Saved
            </>
          ) : (
            'Save profile'
          )}
        </button>
      </section>

      <section className="card">
        <SectionHead title="Training plan" />
        {program ? (
          <>
            <p className="small">
              Active: <strong>{program.name}</strong>
            </p>
            <div className="combo-actions">
              <button type="button" className="btn btn-ghost" onClick={() => navigate(`program/${program.id}`)}>
                Open plan
              </button>
              <button type="button" className="text-link" onClick={stopProgram}>
                Leave program
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="list-card" onClick={() => navigate('programs')}>
            <span className="list-main">
              <span className="mini-title">No active program</span>
              <span className="tiny muted block">Choose a four-week plan to follow.</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        )}
      </section>

      <section className="card">
        <SectionHead title="Appearance & sound" />
        <div className="field">
          <span className="eyebrow">Theme</span>
          <Segmented
            options={['dark', 'light'] as const}
            value={state.settings.theme}
            onChange={(v) => setSettings({ theme: v })}
          />
        </div>
        <Switch
          label="Sound signals"
          hint="Bell, rest and ten-second warning"
          checked={state.settings.sound}
          onChange={(v) => setSettings({ sound: v })}
        />
        <Switch
          label="Voice coach"
          hint="Announces rounds, combinations and rest"
          checked={state.settings.voice}
          onChange={(v) => setSettings({ voice: v })}
        />
        <Switch
          label="Haptics"
          hint="Vibration on phase changes, where supported"
          checked={state.settings.haptics}
          onChange={(v) => setSettings({ haptics: v })}
        />
        <label className="field">
          <span className="eyebrow">
            <IconSound size={13} /> Volume · {Math.round(state.settings.volume * 100)}%
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={state.settings.volume}
            onChange={(e) => setSettings({ volume: Number(e.target.value) })}
            className="range"
          />
        </label>
        <p className="tiny muted">
          Voice uses your device&apos;s speech engine. Nothing is sent anywhere. Sound is never required to train.
        </p>
      </section>

      <section className="card">
        <SectionHead title="Your data" />
        <p className="small muted">
          Training history, profile and settings live in this browser. No third-party analytics. If you use Circle,
          only your shared training totals are stored in the cloud for accepted friends to see.
        </p>
        <div className="combo-actions">
          <button type="button" className="btn btn-ghost" onClick={download}>
            Export my data
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            Delete everything
          </button>
        </div>
      </section>

      <section className="card about-card">
        <SectionHead title="About CORNERWORK" />
        <p className="small muted">
          CORNERWORK is training software: timers, programming, technique descriptions and a record of what you did. The
          camera can count reps and measure hands-up time, but it cannot judge technique quality. This is not medical
          advice — if something hurts, stop and get qualified guidance.
        </p>
        <p className="tiny muted">
          Version 1.0 · Works offline once loaded · <span className="text">Your corner, everywhere.</span>
        </p>
      </section>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Athlete card"
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={saveAthleteDraft}>
              Save card
            </button>
          </div>
        }
      >
        <div className="avatar-editor">
          {athleteDraft.avatar ? (
            <img className="avatar avatar-img avatar-lg" src={athleteDraft.avatar} alt="Your profile" width={78} height={78} />
          ) : (
            <span className="avatar avatar-lg">{initials(draft.name || 'You') || '?'}</span>
          )}
          <div className="avatar-editor-actions">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>
              <IconCamera size={14} /> Choose photo
            </button>
            {athleteDraft.avatar && (
              <button
                type="button"
                className="text-link"
                onClick={() => setAthleteDraft((a) => ({ ...a, avatar: undefined }))}
              >
                <IconTrash size={13} /> Remove
              </button>
            )}
          </div>
        </div>
        {photoError && <p className="form-error">{photoError}</p>}
        <p className="tiny muted">
          The photo is cropped square, resized on this device and stored locally. It is never uploaded.
        </p>

        <label className="field">
          <span className="eyebrow">Name</span>
          <input
            className="input"
            value={draft.name}
            maxLength={24}
            placeholder="What should your corner call you?"
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="eyebrow">Gym or crew</span>
          <input
            className="input"
            value={athleteDraft.gym ?? ''}
            maxLength={40}
            placeholder="Optional"
            onChange={(e) => setAthleteDraft((a) => ({ ...a, gym: e.target.value }))}
          />
        </label>
        <label className="field">
          <span className="eyebrow">City</span>
          <input
            className="input"
            value={athleteDraft.location ?? ''}
            maxLength={40}
            placeholder="Optional"
            onChange={(e) => setAthleteDraft((a) => ({ ...a, location: e.target.value }))}
          />
        </label>
        <div className="field">
          <span className="eyebrow">Stance</span>
          <Segmented options={STANCES} value={athleteDraft.stance} onChange={(v) => setAthleteDraft((a) => ({ ...a, stance: v }))} />
        </div>
        <label className="field">
          <span className="eyebrow">Weight class</span>
          <input
            className="input"
            value={athleteDraft.weightClass}
            maxLength={30}
            placeholder="e.g. 75 kg · Middleweight"
            onChange={(e) => setAthleteDraft((a) => ({ ...a, weightClass: e.target.value }))}
          />
        </label>
        <label className="field">
          <span className="eyebrow">Line</span>
          <input
            className="input"
            value={athleteDraft.tagline}
            maxLength={70}
            placeholder="e.g. Sharp hands, quiet feet."
            onChange={(e) => setAthleteDraft((a) => ({ ...a, tagline: e.target.value }))}
          />
        </label>
      </Modal>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Delete everything?"
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
              Keep my data
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                reset();
                setConfirmReset(false);
              }}
            >
              Delete & start over
            </button>
          </div>
        }
      >
        <p className="small muted">
          This removes your profile, training history, goals and settings from this browser. Export first if you want a
          copy. This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
