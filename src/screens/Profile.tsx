import { useEffect, useRef, useState } from 'react';
import type {
  Accent,
  AcheArea,
  AppState,
  Equipment,
  Level,
  NotificationPrefs,
  Profile as ProfileType,
  Stance,
} from '../types';
import { EQUIPMENT_LABELS } from '../data/strength';
import { programById } from '../data/programs';
import { parseBackup, readLocalBackup, useStore } from '../lib/store';
import { ACHE_AREAS, activeAches } from '../lib/aches';
import { useSocial } from '../lib/social';
import { computeStats } from '../lib/stats';
import { useInstallPrompt } from '../lib/install';
import { coachAudio } from '../lib/audio';
import { fileToAvatar } from '../lib/image';
import { Chip, Modal, PageHead, Segmented, SectionHead, Stepper, Switch } from '../components/ui';
import { IconArrowRight, IconCamera, IconCheck, IconEdit, IconSound, IconSparkle, IconTimer, IconTrash, IconUsers } from '../components/Icons';
import { AI_DEFAULT_BASE, AI_DEFAULT_MODEL, clearAiSettings, getAiSettings, saveAiSettings, testAi } from '../lib/ai';

const ACCENTS: { id: Accent; label: string }[] = [
  { id: 'corner', label: 'Corner red' },
  { id: 'ember', label: 'Ember' },
  { id: 'steel', label: 'Steel' },
  { id: 'sage', label: 'Sage' },
];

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
  'machines',
  'cable',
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
  const {
    state,
    update,
    saveProfile,
    saveAthlete,
    setSettings,
    stopProgram,
    exportData,
    reset,
    restoreState,
    restoreLocalBackup,
  } = useStore();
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
  const [restorePreview, setRestorePreview] = useState<AppState | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoreNotice, setRestoreNotice] = useState('');
  const [draftAche, setDraftAche] = useState<AcheArea | null>(null);
  const [localBackup, setLocalBackup] = useState(() => readLocalBackup());
  const [confirmSnapshot, setConfirmSnapshot] = useState(false);
  const aches = activeAches(state.aches);
  const [aiBase, setAiBase] = useState(() => getAiSettings()?.baseUrl ?? AI_DEFAULT_BASE);
  const [aiModel, setAiModel] = useState(() => getAiSettings()?.model ?? AI_DEFAULT_MODEL);
  const [aiKey, setAiKey] = useState(() => getAiSettings()?.key ?? '');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [installCopied, setInstallCopied] = useState(false);
  const installTimer = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);
  const stats = computeStats(state);
  const program = state.program ? programById(state.program.id) : undefined;
  const { canInstall, installed, ios, iosSafari, install } = useInstallPrompt();
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.profile);

  useEffect(
    () => () => {
      if (installTimer.current) window.clearTimeout(installTimer.current);
    },
    [],
  );

  const copyInstallLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setInstallCopied(true);
      if (installTimer.current) window.clearTimeout(installTimer.current);
      installTimer.current = window.setTimeout(() => setInstallCopied(false), 2600);
    } catch {
      setInstallCopied(false);
    }
  };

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

  const saveAiKey = () => {
    if (!aiKey.trim()) {
      setAiMessage({ tone: 'error', text: 'Paste a key first.' });
      return;
    }
    saveAiSettings({ baseUrl: aiBase, model: aiModel, key: aiKey });
    setAiMessage({ tone: 'ok', text: 'Saved on this device.' });
  };

  const testAiKey = async () => {
    if (!aiKey.trim()) {
      setAiMessage({ tone: 'error', text: 'Paste a key first.' });
      return;
    }
    setAiBusy(true);
    setAiMessage(null);
    try {
      const result = await testAi({ baseUrl: aiBase, model: aiModel, key: aiKey });
      setAiMessage({ tone: 'ok', text: result });
    } catch (err) {
      setAiMessage({ tone: 'error', text: err instanceof Error ? err.message : 'The AI request failed.' });
    } finally {
      setAiBusy(false);
    }
  };

  const forgetAiKey = () => {
    clearAiSettings();
    setAiKey('');
    setAiMessage({ tone: 'ok', text: 'Key removed from this device.' });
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

  const pickBackup = async (file: File | undefined) => {
    if (!file) return;
    setRestoreError('');
    setRestoreNotice('');
    try {
      const result = parseBackup(await file.text());
      if (!result.ok) {
        setRestorePreview(null);
        setRestoreError(result.error);
        return;
      }
      setRestorePreview(result.state);
    } catch {
      setRestorePreview(null);
      setRestoreError('That file could not be read.');
    }
  };

  const confirmRestore = () => {
    if (!restorePreview) return;
    restoreState(restorePreview);
    setRestorePreview(null);
    setRestoreNotice(
      `Backup restored: ${restorePreview.sessions.length} sessions, ${restorePreview.customWorkouts.length} custom workouts.`,
    );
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
        <p className="tiny muted athlete-share-note">
          This card, your level and shared totals are what friends see. Sessions and notes stay on your device.
        </p>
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
              <>
                {!iosSafari && (
                  <p className="small install-warning">
                    On iPhone and iPad, only Safari can add CORNERWORK to the Home Screen. Open this page in Safari
                    first.
                  </p>
                )}
                <ol className="install-steps">
                  {!iosSafari && <li>Copy this link and open it in Safari.</li>}
                  <li>
                    Tap the <strong>Share</strong> button — the square with an arrow pointing up.
                  </li>
                  <li>
                    Scroll down and choose <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong>Add</strong>. CORNERWORK appears on your Home Screen and opens full-screen.
                  </li>
                </ol>
                <p className="tiny muted mt-12">
                  Use a normal Safari tab — private browsing cannot install web apps.
                </p>
                {!iosSafari && (
                  <button type="button" className="btn btn-ghost mt-12" onClick={() => void copyInstallLink()}>
                    {installCopied ? 'Link copied' : 'Copy this link'}
                  </button>
                )}
              </>
            ) : (
              <ol className="install-steps">
                <li>Open this page in Chrome, Edge or Samsung Internet.</li>
                <li>Open the browser menu (⋮) — or the install icon in the address bar on desktop.</li>
                <li>
                  Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
              </ol>
            )}
            <p className="tiny muted mt-12">
              The first visit saves the app on your phone. After that, open it from the Home Screen and train without
              internet — your training data stays on the device.
            </p>
          </>
        )}
      </section>

      <section className="card" id="circle-account">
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
        ) : social.session ? (
          <p className="small muted">Loading your alert settings…</p>
        ) : (
          <>
            <p className="small muted">
              Sign in to your Circle to choose which alerts reach you. Preferences follow the account, not the phone.
            </p>
            <button
              type="button"
              className="text-link mt-12"
              onClick={() =>
                document.getElementById('circle-account')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              Go to sign in →
            </button>
          </>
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
        <div className="field">
          <span className="eyebrow">Accent colour</span>
          <div className="chip-wrap">
            {ACCENTS.map((accent) => (
              <Chip
                key={accent.id}
                active={(state.settings.accent ?? 'corner') === accent.id}
                onClick={() => setSettings({ accent: accent.id })}
              >
                {accent.label}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">Changes buttons, rings and highlights across the app.</p>
        </div>
        <div className="field">
          <span className="eyebrow">Start screen</span>
          <Segmented
            options={['home', 'train'] as const}
            value={state.settings.startScreen ?? 'home'}
            onChange={(v) => setSettings({ startScreen: v })}
          />
          <p className="tiny muted">Where the app opens when you launch it without a link.</p>
        </div>
        <div className="field">
          <span className="eyebrow">Chat look</span>
          <Segmented
            options={['bubbles', 'compact', 'flat'] as const}
            value={state.settings.chatStyle ?? 'bubbles'}
            onChange={(v) => setSettings({ chatStyle: v })}
          />
          <p className="tiny muted">Bubbles for two-sided chats, compact for small screens, flat for long reads.</p>
        </div>
        <div className="field">
          <span className="eyebrow">Chat text size</span>
          <Segmented
            options={['small', 'normal', 'large'] as const}
            value={state.settings.chatTextSize ?? 'normal'}
            onChange={(v) => setSettings({ chatTextSize: v })}
          />
          <p className="tiny muted">Only message text changes; the rest of the app stays as it is.</p>
        </div>
        <Switch
          label="Reduce motion"
          hint="Turns off transitions, the confetti and the other animated flourishes"
          checked={(state.settings.motion ?? 'full') === 'reduced'}
          onChange={(v) => setSettings({ motion: v ? 'reduced' : 'full' })}
        />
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
        <div className="field">
          <span className="eyebrow">Weight unit</span>
          <Segmented
            options={['kg', 'lb'] as const}
            value={state.settings.weightUnit}
            onChange={(v) => setSettings({ weightUnit: v })}
          />
          <p className="tiny muted">Used when you log sets and when you read your records.</p>
        </div>
        <div className="field">
          <span className="eyebrow">Sound check</span>
          <button type="button" className="btn btn-ghost" onClick={() => coachAudio.audition()}>
            <IconSound size={15} /> Play test bell
          </button>
          <p className="tiny muted">
            On iPhone, check the Ring/Silent switch and the volume buttons if this is silent. iOS 16.4 and newer
            plays bells through the media session, so they can ring in Silent Mode.
          </p>
        </div>
        <p className="tiny muted">
          Voice uses your device&apos;s speech engine. Nothing is sent anywhere. Sound is never required to train.
        </p>
      </section>

      <section className="card">
        <SectionHead title="Body" />
        <p className="small muted">
          Flag a niggle and Strength keeps that area out of the plan for a week. Nothing leaves this device.
        </p>
        <div className="chip-wrap mt-12">
          {ACHE_AREAS.map((area) => (
            <Chip key={area} active={draftAche === area} onClick={() => setDraftAche(area)}>
              {area}
            </Chip>
          ))}
        </div>
        <div className="combo-actions mt-12">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!draftAche}
            onClick={() => {
              if (!draftAche) return;
              const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
              update({
                aches: [
                  ...(state.aches ?? []),
                  {
                    id: crypto.randomUUID(),
                    area: draftAche,
                    level: 3,
                    until,
                    createdAt: new Date().toISOString(),
                  },
                ],
              });
              setDraftAche(null);
            }}
          >
            Log for 7 days
          </button>
        </div>
        {aches.length > 0 ? (
          <div className="logged-sets mt-12">
            {aches.map((ache) => (
              <div className="logged-set-row" key={ache.id}>
                <span className="small">{ache.area}</span>
                <span className="tiny muted">until {ache.until}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Clear ${ache.area}`}
                  onClick={() => update({ aches: (state.aches ?? []).filter((item) => item.id !== ache.id) })}
                >
                  <IconTrash size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="tiny muted mt-12">Nothing flagged right now.</p>
        )}
      </section>

      <section className="card">
        <SectionHead title="AI plan writer" />
        <p className="small muted">
          Use <strong className="text">Paste a workout</strong> in Train to turn text from a coach, a notes app or an AI
          answer into blocks on this timer. The key below is stored only in this browser — it is not part of your
          exported data and is sent nowhere except the address you enter.
        </p>
        <label className="field mt-12">
          <span className="eyebrow">API key</span>
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste the key from your AI provider"
            value={aiKey}
            onChange={(event) => {
              setAiKey(event.target.value);
              setAiMessage(null);
            }}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="eyebrow">Base URL</span>
            <input
              className="input"
              spellCheck={false}
              value={aiBase}
              onChange={(event) => {
                setAiBase(event.target.value);
                setAiMessage(null);
              }}
            />
          </label>
          <label className="field">
            <span className="eyebrow">Model</span>
            <input
              className="input"
              spellCheck={false}
              value={aiModel}
              onChange={(event) => {
                setAiModel(event.target.value);
                setAiMessage(null);
              }}
            />
          </label>
        </div>
        {aiMessage && (
          <p className={aiMessage.tone === 'ok' ? 'notice' : 'form-error'} role="status">
            {aiMessage.text}
          </p>
        )}
        <div className="combo-actions">
          <button type="button" className="btn btn-primary" onClick={saveAiKey} disabled={!aiKey.trim()}>
            <IconSparkle size={15} /> Save key
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void testAiKey()}
            disabled={aiBusy || !aiKey.trim()}
          >
            {aiBusy ? 'Testing…' : 'Test connection'}
          </button>
          <button type="button" className="text-link" onClick={forgetAiKey}>
            Forget key
          </button>
        </div>
        <p className="tiny muted mt-12">
          Defaults to Z.ai, which speaks the same request shape as OpenAI. Any compatible provider works. If the
          provider blocks requests from a browser, Test connection says so plainly — reading pasted text still works
          without a key.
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
          <button type="button" className="btn btn-ghost" onClick={() => backupRef.current?.click()}>
            Restore from file
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!localBackup}
            onClick={() => {
              if (!confirmSnapshot) {
                setConfirmSnapshot(true);
                return;
              }
              const restored = restoreLocalBackup();
              setConfirmSnapshot(false);
              setLocalBackup(readLocalBackup());
              setRestoreNotice(restored ? 'Restored the last automatic snapshot.' : 'No snapshot to restore.');
            }}
          >
            {confirmSnapshot ? 'Replace with snapshot · tap again' : 'Restore last snapshot'}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            Delete everything
          </button>
        </div>
        <input
          ref={backupRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void pickBackup(file);
          }}
        />
        <p className="tiny muted mt-12">
          {localBackup
            ? `Automatic snapshot: ${new Date(localBackup.savedAt).toLocaleString()} · ${localBackup.state.sessions.length} sessions`
            : 'Automatic snapshot: none yet. One is written as you train.'}
        </p>
        {restoreError && (
          <p className="form-error mt-12" role="status">
            {restoreError}
          </p>
        )}
        {restoreNotice && (
          <p className="notice mt-12" role="status">
            {restoreNotice}
          </p>
        )}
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
        <div className="athlete-preview">
          <span className="eyebrow">Preview · how friends see you</span>
          <div className="athlete-preview-top">
            {athleteDraft.avatar ? (
              <img className="avatar avatar-img avatar-lg" src={athleteDraft.avatar} alt="" width={78} height={78} />
            ) : (
              <span className="avatar avatar-lg">{initials(draft.name || 'You') || '?'}</span>
            )}
            <div className="list-main">
              <p className="display athlete-name">{(draft.name || 'Unnamed athlete').trim()}</p>
              <p className="tiny muted">
                {[athleteDraft.gym, athleteDraft.location].filter(Boolean).join(' · ') || 'Gym · City'}
              </p>
              <div className="chip-wrap">
                <span className="chip chip-static is-accent">{athleteDraft.stance}</span>
                {athleteDraft.weightClass && <span className="chip chip-static">{athleteDraft.weightClass}</span>}
              </div>
            </div>
          </div>
          {athleteDraft.tagline && <p className="athlete-tagline">“{athleteDraft.tagline}”</p>}
        </div>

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
          The photo is cropped square and resized on this device. It appears on your Circle card for accepted
          friends only.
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

      <Modal
        open={restorePreview !== null}
        onClose={() => setRestorePreview(null)}
        title="Restore this backup?"
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setRestorePreview(null)}>
              Keep current data
            </button>
            <button type="button" className="btn btn-primary" onClick={confirmRestore}>
              Restore backup
            </button>
          </div>
        }
      >
        {restorePreview && (
          <>
            <p className="small">
              The file holds <strong className="text">{restorePreview.sessions.length} sessions</strong>,{' '}
              <strong className="text">{restorePreview.customWorkouts.length} custom workouts</strong> and{' '}
              <strong className="text">{restorePreview.checkins.length} check-ins</strong>
              {restorePreview.profile.name ? ` for ${restorePreview.profile.name}` : ''}.
            </p>
            <p className="small muted">
              Restoring replaces everything currently in this browser: {state.sessions.length} sessions and{' '}
              {state.customWorkouts.length} custom workouts. Export first if you want to keep what is here. This cannot
              be undone.
            </p>
          </>
        )}
      </Modal>
    </div>
  );
}
