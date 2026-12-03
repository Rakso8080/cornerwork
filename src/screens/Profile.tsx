import { useEffect, useRef, useState } from 'react';
import type {
  Accent,
  AcheArea,
  AppState,
  Equipment,
  HomeCard,
  Level,
  NotificationPrefs,
  Profile as ProfileType,
  Stance,
} from '../types.ts';
import { EQUIPMENT_LABELS } from '../data/strength.ts';
import { programById } from '../data/programs.ts';
import { lastExportAt, noteExport, parseBackup, readLocalBackup, useStore } from '../lib/store.tsx';
import { LANG_OPTIONS, localeFor, t, tr, useT } from '../lib/i18n.ts';
import { buildStamp, remoteBuild } from '../lib/version.ts';
import { ACHE_AREAS, activeAches } from '../lib/aches.ts';
import { useSocial } from '../lib/social.tsx';
import { computeStats } from '../lib/stats.ts';
import { useInstallPrompt } from '../lib/install.ts';
import { coachAudio } from '../lib/audio.ts';
import { fileToAvatar } from '../lib/image.ts';
import { Chip, Modal, PageHead, Segmented, SectionHead, Stepper, Switch } from '../components/ui.tsx';
import { IconArrowRight, IconCamera, IconCheck, IconEdit, IconSound, IconSparkle, IconTimer, IconTrash, IconUsers } from '../components/Icons.tsx';
import { AI_DEFAULT_BASE, AI_DEFAULT_MODEL, aiUsageLeft, clearAiSettings, getAiSettings, saveAiSettings, testAi } from '../lib/ai.ts';
import { DEFAULT_TIMER, HOME_CARDS, normalizeHex } from '../lib/theme.ts';
import {
  deleteCloudBackup,
  loadCloudBackup,
  readCloudStamp,
  saveCloudBackup,
  type CloudStamp,
} from '../lib/cloudBackup.ts';
import { csvFilename, mealsCsv, sessionsCsv, weightsCsv } from '../lib/csv.ts';
import { reminderDayLabels } from '../lib/reminders.ts';

/** One download, used for the CSV exports under "Your data". */
function saveFile(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoking in the same tick can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Profile is long, so a short bar at the top jumps straight to the cards people
 * actually open it for. The ids live on the cards themselves.
 */
const PROFILE_JUMP = [
  { id: 'profile-appearance', label: 'Appearance' },
  { id: 'profile-training', label: 'Training' },
  { id: 'profile-units', label: 'Units and data' },
  { id: 'profile-data', label: 'Your data' },
] as const;

const ACCENTS: { id: Accent; label: string }[] = [
  { id: 'corner', label: t('Corner red') },
  { id: 'ember', label: t('Ember') },
  { id: 'steel', label: t('Steel') },
  { id: 'sage', label: t('Sage') },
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

  /// One Home block on or off, keeping the app's own order.
  const setHomeCard = (card: HomeCard, on: boolean) => {
    const next = HOME_CARDS.filter((item) => (item === card ? on : state.settings.homeCards.includes(item)));
    setSettings({ homeCards: next });
  };
  const [draft, setDraft] = useState<ProfileType>({ ...state.profile });
  // The hex field keeps its own text so half-typed codes never reach the saved settings.
  const [hexDraft, setHexDraft] = useState(state.settings.accentHex ?? '');
  useEffect(() => {
    setHexDraft(state.settings.accentHex ?? '');
  }, [state.settings.accentHex]);
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editing, setEditing] = useState(false);
  const [athleteDraft, setAthleteDraft] = useState({ ...state.athlete });
  const [photoError, setPhotoError] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountMessage, setAccountMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [restorePreview, setRestorePreview] = useState<AppState | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoreNotice, setRestoreNotice] = useState('');
  const [draftAche, setDraftAche] = useState<AcheArea | null>(null);
  const [localBackup, setLocalBackup] = useState(() => readLocalBackup());
  const [cloudStamp, setCloudStamp] = useState<CloudStamp | null>(() => readCloudStamp());
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMessage, setCloudMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  useT();
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'current' | 'new' | 'error'>('idle');
  const checkUpdate = async () => {
    setUpdateState('checking');
    const remote = await remoteBuild();
    if (!remote) setUpdateState('error');
    else setUpdateState(remote === buildStamp ? 'current' : 'new');
  };
  const [exportedAt, setExportedAt] = useState(() => lastExportAt());
  const [confirmSnapshot, setConfirmSnapshot] = useState(false);
  const aches = activeAches(state.aches);
  const [aiBase, setAiBase] = useState(() => getAiSettings()?.baseUrl ?? AI_DEFAULT_BASE);
  const [aiModel, setAiModel] = useState(() => getAiSettings()?.model ?? AI_DEFAULT_MODEL);
  const [aiVision, setAiVision] = useState(() => getAiSettings()?.visionModel ?? '');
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

  const backupNow = async () => {
    setCloudBusy(true);
    setCloudMessage(null);
    try {
      const stamp = await saveCloudBackup(state);
      setCloudStamp(stamp);
      setCloudMessage({ tone: 'ok', text: t('Backup saved.') });
    } catch (error) {
      setCloudMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : t('Backup saved.'),
      });
    } finally {
      setCloudBusy(false);
    }
  };

  const restoreCloud = async () => {
    setCloudBusy(true);
    setCloudMessage(null);
    try {
      const row = await loadCloudBackup();
      if (!row) {
        setCloudMessage({ tone: 'error', text: t('No cloud backup yet.') });
        return;
      }
      // The same validation as a restored file, so a damaged payload cannot
      // replace a working history with something half-parsed.
      const parsed = parseBackup(JSON.stringify(row.state));
      if (!parsed.ok) {
        setCloudMessage({ tone: 'error', text: parsed.error });
        return;
      }
      const confirmed = window.confirm(
        t(
          'Restoring replaces everything currently in this browser: {sessions} sessions and {workouts} custom workouts. Export first if you want to keep what is here. This cannot be undone.',
          { sessions: state.sessions.length, workouts: state.customWorkouts.length },
        ),
      );
      if (!confirmed) return;
      restoreState(parsed.state);
      setCloudMessage({
        tone: 'ok',
        text: t('Backup restored: {count} sessions.', { count: parsed.state.sessions.length }),
      });
    } catch (error) {
      setCloudMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : t('Backup restored.'),
      });
    } finally {
      setCloudBusy(false);
    }
  };

  const removeCloud = async () => {
    if (!window.confirm(t('Delete the cloud backup?'))) return;
    setCloudBusy(true);
    setCloudMessage(null);
    try {
      await deleteCloudBackup();
      setCloudStamp(null);
      setCloudMessage({ tone: 'ok', text: t('Backup deleted.') });
    } catch (error) {
      setCloudMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : t('Backup deleted.'),
      });
    } finally {
      setCloudBusy(false);
    }
  };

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
      setPhotoError(err instanceof Error ? err.message : t('That photo could not be used.'));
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

  const resendConfirmation = async () => {
    const email = social.accountPendingEmail ?? accountEmail;
    if (!email.trim()) return;
    setAccountBusy(true);
    setAccountMessage(null);
    const result = await social.resendConfirmation(email);
    setAccountBusy(false);
    setAccountMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  };

  const saveAiKey = () => {
    if (!aiKey.trim()) {
      setAiMessage({ tone: 'error', text: t('Paste a key first.') });
      return;
    }
    saveAiSettings({ baseUrl: aiBase, model: aiModel, visionModel: aiVision, key: aiKey });
    setAiMessage({ tone: 'ok', text: t('Saved on this device.') });
  };

  const testAiKey = async () => {
    if (!aiKey.trim()) {
      setAiMessage({ tone: 'error', text: t('Paste a key first.') });
      return;
    }
    setAiBusy(true);
    setAiMessage(null);
    try {
      const result = await testAi({ baseUrl: aiBase, model: aiModel, visionModel: aiVision, key: aiKey });
      setAiMessage({ tone: 'ok', text: result });
    } catch (err) {
      setAiMessage({ tone: 'error', text: err instanceof Error ? err.message : t('The AI request failed.') });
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
    noteExport();
    setExportedAt(new Date().toISOString());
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
      setRestoreError(t('That file could not be read.'));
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
        eyebrow={t('Profile')}
        title={t('Your corner.')}
        sub={t('Level {index} · {level} · {count} sessions logged.', { index: stats.level.index, level: stats.level.name, count: stats.count })}
      />

      <nav className="profile-jump" aria-label={t('Jump to a section')}>
        {PROFILE_JUMP.map((item) => (
          <button
            key={item.id}
            type="button"
            className="profile-jump-item"
            onClick={() =>
              document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          >
            {t(item.label)}
          </button>
        ))}
      </nav>

      <section className="athlete-card">
        <span className="athlete-glow" aria-hidden />
        <div className="athlete-top">
          <button type="button" className="avatar-edit" aria-label={t('Change profile photo')} onClick={openEdit}>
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
            <span className="eyebrow">{t("Athlete")}</span>
            <h2 className="display athlete-name">{(state.profile.name || t('Unnamed athlete')).trim()}</h2>
            <p className="tiny muted">
              {[state.athlete.gym, state.athlete.location].filter(Boolean).join(' · ') ||
                t('Add your gym and stance')}
            </p>
            <div className="chip-wrap athlete-chips">
              <span className="chip chip-static is-accent">{state.athlete.stance}</span>
              {state.athlete.weightClass && <span className="chip chip-static">{state.athlete.weightClass}</span>}
              <span className="chip chip-static">
                {t('Level')} {stats.level.index}
              </span>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label={t("Edit athlete card")} onClick={openEdit}>
            <IconEdit size={17} />
          </button>
        </div>

        {state.athlete.tagline && <p className="athlete-tagline">“{state.athlete.tagline}”</p>}

        <div className="athlete-stats">
          <div>
            <span className="display">{stats.streak}</span>
            <span className="tiny muted">{t('day streak')}</span>
          </div>
          <div>
            <span className="display">{stats.weekMinutes}</span>
            <span className="tiny muted">{t('min this week')}</span>
          </div>
          <div>
            <span className="display">{stats.totalRounds}</span>
            <span className="tiny muted">{t('rounds')}</span>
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
            <IconTimer size={15} /> {t('My workouts')}
          </button>
        </div>
        <p className="tiny muted athlete-share-note">
          {t("This card, your level and shared totals are what friends see. Sessions and notes stay on your device.")}
        </p>
      </section>

      <section className="card install-card">
        <SectionHead title={t('Install on your phone')} />
        {installed ? (
          <div className="install-state">
            <IconCheck size={18} />
            <p className="small">
              {t("CORNERWORK is installed. Open it from your home screen — it runs full-screen like any other app.")}
            </p>
          </div>
        ) : (
          <>
            <p className="small muted">{t("Add CORNERWORK to your home screen from this page. It gets its own icon, opens full-screen, and keeps working without a connection once loaded. Your training data stays on your device.")}</p>
            {canInstall ? (
              <button type="button" className="btn btn-primary mt-12" onClick={() => void install()}>
                {t("Install app")}
              </button>
            ) : ios ? (
              <>
                {!iosSafari && (
                  <p className="small install-warning">{t("On iPhone and iPad, only Safari can add CORNERWORK to the Home Screen. Open this page in Safari first.")}</p>
                )}
                <ol className="install-steps">
                  {!iosSafari && <li>{t("Copy this link and open it in Safari.")}</li>}
                  <li>
                    Tap the <strong>{t("Share")}</strong> button — the square with an arrow pointing up.
                  </li>
                  <li>
                    Scroll down and choose <strong>{t("Add to Home Screen")}</strong>.
                  </li>
                  <li>
                    Tap <strong>{t("Add")}</strong>. CORNERWORK appears on your Home Screen and opens full-screen.
                  </li>
                </ol>
                <p className="tiny muted mt-12">
                  {t("Use a normal Safari tab — private browsing cannot install web apps.")}
                </p>
                {!iosSafari && (
                  <button type="button" className="btn btn-ghost mt-12" onClick={() => void copyInstallLink()}>
                    {installCopied ? t('Link copied') : t('Copy this link')}
                  </button>
                )}
              </>
            ) : (
              <ol className="install-steps">
                <li>{t("Open this page in Chrome, Edge or Samsung Internet.")}</li>
                <li>{t("Open the browser menu (⋮) — or the install icon in the address bar on desktop.")}</li>
                <li>
                  {t('Choose')}{' '}
                  <strong>{t('Install app')}</strong> {t('or')} <strong>{t('Add to Home screen')}</strong>.
                </li>
              </ol>
            )}
            <p className="tiny muted mt-12">{t("The first visit saves the app on your phone. After that, open it from the Home Screen and train without internet — your training data stays on the device.")}</p>
          </>
        )}
      </section>

      <section className="card" id="circle-account">
        <SectionHead title={t('Your Circle account')} />
        {social.passwordRecovery && (
          <div className="recovery-box">
            <p className="small">Set a new password for {social.accountEmail ?? 'this account'}.</p>
            <label className="field">
              <span className="eyebrow">{t("New password")}</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder={t("At least 8 characters")}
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
              {accountBusy ? 'Saving…' : t('Set new password')}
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
            <div className="install-state">
              <IconCheck size={18} />
              <p className="small">
                <strong>{t('Signed in on this device')}</strong>. {t('No account needed to train or chat.')}
              </p>
            </div>
            {social.accountPendingEmail && (
              <p className="notice">
                {t('Confirm {email} from your inbox, then sign in on your other phone.', {
                  email: social.accountPendingEmail,
                })}
              </p>
            )}
            {(social.accountPendingEmail || (accountFormOpen && accountEmail.trim())) && (
              <button
                type="button"
                className="text-link"
                disabled={accountBusy}
                onClick={() => void resendConfirmation()}
              >
                {accountBusy ? t('Sending…') : t('Resend email')}
              </button>
            )}
            {accountMessage && (
              <p className={accountMessage.tone === 'ok' ? 'notice' : 'form-error'} role="status">
                {accountMessage.text}
              </p>
            )}
            <button
              type="button"
              className="text-link mt-12"
              aria-expanded={accountFormOpen}
              onClick={() => {
                setAccountFormOpen((open) => !open);
                setAccountMessage(null);
              }}
            >
              {accountFormOpen ? t('Hide account options') : t('Use this Circle on another phone')}
            </button>
            {accountFormOpen && (
              <>
                <p className="tiny muted mt-12">
                  {t('Save an email and password to open the same Circle on another phone. Training history stays on each device.')}
                </p>
                <label className="field">
                  <span className="eyebrow">{t("Email")}</span>
                  <input
                    className="input"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    placeholder={t("you@example.com")}
                    value={accountEmail}
                    onChange={(event) => {
                      setAccountEmail(event.target.value);
                      setAccountMessage(null);
                    }}
                  />
                </label>
                <label className="field">
                  <span className="eyebrow">{t("Password")}</span>
                  <input
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    placeholder={t("At least 8 characters")}
                    value={accountPassword}
                    onChange={(event) => {
                      setAccountPassword(event.target.value);
                      setAccountMessage(null);
                    }}
                  />
                </label>
                <div className="combo-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={accountBusy || !accountEmail.trim() || accountPassword.length < 8}
                    onClick={() => void saveAccount()}
                  >
                    {accountBusy ? 'Saving…' : t('Save this account')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={accountBusy || !accountEmail.trim() || !accountPassword}
                    onClick={() => void signInAccount()}
                  >
                    {t('Sign in')}
                  </button>
                </div>
                <button
                  type="button"
                  className="text-link mt-12"
                  disabled={accountBusy || !accountEmail.trim()}
                  onClick={() => void forgotPassword()}
                >
                  {t('Forgot password?')}
                </button>
                <p className="tiny muted mt-12">{t("Already saved this Circle? Sign in with the same email and password. If your project requires email confirmation, confirm your inbox once before signing in.")}</p>
              </>
            )}
          </>
        )}
      </section>

      <section className="card">
        <SectionHead title={t('Alert settings')} />
        {prefs ? (
          <>
            <label className="crew-toggle">
              <input
                type="checkbox"
                disabled={prefsBusy}
                checked={prefs.messages}
                onChange={(event) => void patchPrefs({ ...prefs, messages: event.target.checked })}
              />
              <span>{t("New messages in my chats")}</span>
            </label>
            <label className="crew-toggle">
              <input
                type="checkbox"
                disabled={prefsBusy}
                checked={prefs.nudges}
                onChange={(event) => void patchPrefs({ ...prefs, nudges: event.target.checked })}
              />
              <span>{t("Nudges and pact updates")}</span>
            </label>
            <label className="crew-toggle">
              <input
                type="checkbox"
                disabled={prefsBusy}
                checked={prefs.reminders}
                onChange={(event) => void patchPrefs({ ...prefs, reminders: event.target.checked })}
              />
              <span>{t("Crew session reminders")}</span>
            </label>
            <p className="eyebrow crew-subhead mt-12">{t("Quiet hours")}</p>
            <div className="prefs-quiet">
              <label className="field">
                <span>{t("From")}</span>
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
                  <option value="">{t("Off")}</option>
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
                  <option value="">{t("Off")}</option>
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option value={hour} key={hour}>{`${String(hour).padStart(2, '0')}:00`}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="tiny muted mt-12">
              {t("During quiet hours alerts are held back entirely; the chat still shows everything when you open it.")}
            </p>
          </>
        ) : social.session ? (
          <p className="small muted">{t("Loading your alert settings…")}</p>
        ) : (
          <>
            <p className="small muted">
              {t("Sign in to your Circle to choose which alerts reach you. Preferences follow the account, not the phone.")}
            </p>
            <button
              type="button"
              className="text-link mt-12"
              onClick={() =>
                document.getElementById('circle-account')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              {t("Go to sign in →")}
            </button>
          </>
        )}
        <div className="divider" />
        <SectionHead title={t('Daily nudge')} />
        <Switch
          checked={state.reminder.enabled}
          onChange={(value) => update({ reminder: { ...state.reminder, enabled: value } })}
          label={t('Daily nudge')}
          hint={t('A reminder on the days you plan to train.')}
        />
        {state.reminder.enabled && (
          <>
            <p className="eyebrow mt-12">{t('Reminder days')}</p>
            <div className="chip-wrap">
              {reminderDayLabels().map((day) => (
                <Chip
                  key={day.index}
                  active={state.reminder.days.includes(day.index)}
                  onClick={() => {
                    const days = state.reminder.days.includes(day.index)
                      ? state.reminder.days.filter((item) => item !== day.index)
                      : [...state.reminder.days, day.index].sort((a, b) => a - b);
                    update({
                      reminder: { ...state.reminder, days: days.length ? days : [day.index] },
                    });
                  }}
                >
                  {day.label}
                </Chip>
              ))}
            </div>
            <label className="field mt-12">
              <span className="eyebrow">{t('Reminder time')}</span>
              <input
                className="input"
                type="time"
                value={state.reminder.time}
                onChange={(event) =>
                  update({
                    reminder: { ...state.reminder, time: event.target.value || state.reminder.time },
                  })
                }
              />
            </label>
          </>
        )}
        <p className="tiny muted mt-12">{t('While CORNERWORK is open. A closed app cannot wake itself.')}</p>
      </section>

      <section className="card">
        <SectionHead title={t('Training profile')} action={t('Edit name & card')} onAction={openEdit} />
        <div className="field">
          <span className="eyebrow">{t("Main goal")}</span>
          <div className="chip-wrap">
            {GOALS.map((g) => (
              <Chip key={g} active={draft.goal === g} onClick={() => patch({ goal: g })}>
                {tr(g)}
              </Chip>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="eyebrow">{t("Boxing experience")}</span>
          <Segmented options={LEVELS} value={draft.experience} onChange={(v) => patch({ experience: v })} />
        </div>

        <div className="field">
          <span className="eyebrow">{t("Fitness level")}</span>
          <Segmented options={LEVELS} value={draft.fitness} onChange={(v) => patch({ fitness: v })} />
        </div>

        <div className="field-row">
          <Stepper label={t("Days / week")} value={draft.daysPerWeek} onChange={(v) => patch({ daysPerWeek: v })} min={1} max={7} />
          <Stepper
            label={t("Session length")}
            value={draft.duration}
            display={`${draft.duration}m`}
            onChange={(v) => patch({ duration: v })}
            min={10}
            max={120}
            step={5}
          />
        </div>

        <div className="field">
          <span className="eyebrow">{t("Equipment")}</span>
          <div className="chip-wrap">
            {EQUIPMENT.map((eq) => (
              <Chip key={eq} active={draft.equipment.includes(eq)} onClick={() => toggleEquipment(eq)}>
                {tr(EQUIPMENT_LABELS[eq])}
              </Chip>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="eyebrow">{t("Limitations or notes")}</span>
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
              <IconCheck size={15} /> {t('Saved')}
            </>
          ) : (
            t('Save profile')
          )}
        </button>
      </section>

      <section className="card">
        <SectionHead title={t('Training plan')} />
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
              <span className="mini-title">{t("No active program")}</span>
              <span className="tiny muted block">{t("Choose a four-week plan to follow.")}</span>
            </span>
            <IconArrowRight size={16} />
          </button>
        )}
      </section>

      <section className="card" id="profile-appearance">
        <SectionHead title={t('Appearance')} />
        <div className="field">
          <span className="eyebrow">{t('Language')}</span>
          <div className="chip-wrap">
            {LANG_OPTIONS.map(({ value, label }) => (
              <Chip
                key={value}
                active={(state.settings.language ?? 'en') === value}
                onClick={() => setSettings({ language: value })}
              >
                {label}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">{t('App language. Dates and times follow it as well.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Theme')}</span>
          <Segmented
            options={['dark', 'light', 'system'] as const}
            value={state.settings.theme}
            onChange={(v) => setSettings({ theme: v })}
          />
          <p className="tiny muted">{t('System follows the phone’s light or dark setting and switches with it.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Accent colour')}</span>
          <div className="chip-wrap">
            {ACCENTS.map((accent) => (
              <Chip
                key={accent.id}
                active={(state.settings.accent ?? 'corner') === accent.id}
                onClick={() => setSettings({ accent: accent.id, accentHex: undefined })}
              >
                {accent.label}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">{t('Changes buttons, rings and highlights across the app.')}</p>
          <div className="colour-row mt-12">
            <input
              type="color"
              className="colour-swatch"
              aria-label={t('Pick your own colour')}
              value={state.settings.accentHex ?? '#ff3b23'}
              onChange={(event) => setSettings({ accentHex: event.target.value })}
            />
            <input
              className="input"
              spellCheck={false}
              aria-label={t('Hex code')}
              aria-invalid={hexDraft !== '' && !normalizeHex(hexDraft)}
              value={hexDraft}
              placeholder={t('#ff3b23')}
              onChange={(event) => {
                setHexDraft(event.target.value);
                // Only a complete code is kept; anything else is simply not applied.
                if (normalizeHex(event.target.value)) setSettings({ accentHex: event.target.value.trim() });
              }}
              onBlur={() => {
                if (!normalizeHex(hexDraft)) setHexDraft(state.settings.accentHex ?? '');
              }}
            />
            {state.settings.accentHex && (
              <button type="button" className="text-link" onClick={() => setSettings({ accentHex: undefined })}>
                {t('Use a preset instead')}
              </button>
            )}
          </div>
          <p className="tiny muted">{t('Type a hex code or pick a colour. A preset clears it again.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Text size')}</span>
          <Segmented
            options={['small', 'normal', 'large'] as const}
            value={state.settings.textScale}
            onChange={(v) => setSettings({ textScale: v })}
          />
          <p className="tiny muted">{t('Changes body text and the small print everywhere; chat has its own setting below.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Density')}</span>
          <Segmented
            options={['comfortable', 'compact'] as const}
            value={state.settings.density}
            onChange={(v) => setSettings({ density: v })}
          />
          <p className="tiny muted">{t('Compact tightens the cards so more fits on one screen. Text stays the same size.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Contrast')}</span>
          <Segmented
            options={['normal', 'high'] as const}
            value={state.settings.contrast}
            onChange={(v) => setSettings({ contrast: v })}
          />
          <p className="tiny muted">{t('High contrast strengthens lines and dim text for bright rooms.')}</p>
        </div>

        <div className="field">
          <span className="eyebrow">{t('Chat look')}</span>
          <Segmented
            options={['bubbles', 'compact', 'flat'] as const}
            value={state.settings.chatStyle ?? 'bubbles'}
            onChange={(v) => setSettings({ chatStyle: v })}
          />
          <p className="tiny muted">{t('Bubbles for two-sided chats, compact for small screens, flat for long reads.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Chat text size')}</span>
          <Segmented
            options={['small', 'normal', 'large'] as const}
            value={state.settings.chatTextSize ?? 'normal'}
            onChange={(v) => setSettings({ chatTextSize: v })}
          />
          <p className="tiny muted">{t('Only message text changes; the rest of the app stays as it is.')}</p>
        </div>
        <Switch
          label={t('Reduce motion')}
          hint={t('Turns off transitions, the confetti and the other animated flourishes')}
          checked={(state.settings.motion ?? 'full') === 'reduced'}
          onChange={(v) => setSettings({ motion: v ? 'reduced' : 'full' })}
        />
      </section>

      <section className="card" id="profile-training">
        <SectionHead title={t('Training')} />
        <div className="field">
          <span className="eyebrow">{t('Start screen')}</span>
          <Segmented
            options={['home', 'train', 'progress', 'meals'] as const}
            value={state.settings.startScreen ?? 'home'}
            onChange={(v) => setSettings({ startScreen: v })}
          />
          <p className="tiny muted">{t('Where the app opens when you launch it without a link.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('On Home')}</span>
          <Switch
            label={t('Food today')}
            hint={t('The calorie ring and a shortcut to the food log')}
            checked={state.settings.homeCards.includes('food')}
            onChange={(v) => setHomeCard('food', v)}
          />
          <Switch
            label={t('Classes and gym')}
            hint={t('The next class, the check-in and “did you make it?”')}
            checked={state.settings.homeCards.includes('classes')}
            onChange={(v) => setHomeCard('classes', v)}
          />
          <Switch
            label={t('Latest message')}
            hint={t('The newest conversation and its last message')}
            checked={state.settings.homeCards.includes('chat')}
            onChange={(v) => setHomeCard('chat', v)}
          />
          <Switch
            label={t('Quick start')}
            hint={t('Shadowboxing, heavy bag, strength and conditioning in one row')}
            checked={state.settings.homeCards.includes('quick')}
            onChange={(v) => setHomeCard('quick', v)}
          />
          <p className="tiny muted">{t('The weekly goal and the recovery check-in always stay.')}</p>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Timer opens with')}</span>
          <Stepper
            label={t('Rounds')}
            value={state.settings.timerDefaults.rounds}
            onChange={(v) => setSettings({ timerDefaults: { ...state.settings.timerDefaults, rounds: v } })}
            min={1}
            max={20}
          />
          <Stepper
            label={t('Work per round')}
            value={state.settings.timerDefaults.workSec}
            display={t('{count} s', { count: state.settings.timerDefaults.workSec })}
            onChange={(v) => setSettings({ timerDefaults: { ...state.settings.timerDefaults, workSec: v } })}
            min={30}
            max={600}
            step={15}
          />
          <Stepper
            label={t('Rest between rounds')}
            value={state.settings.timerDefaults.restSec}
            display={t('{count} s', { count: state.settings.timerDefaults.restSec })}
            onChange={(v) => setSettings({ timerDefaults: { ...state.settings.timerDefaults, restSec: v } })}
            min={0}
            max={300}
            step={15}
          />
          <button
            type="button"
            className="text-link mt-12"
            onClick={() => setSettings({ timerDefaults: { ...DEFAULT_TIMER } })}
          >
            {t('Reset to the classic 3 × 3 min')}
          </button>
        </div>
        <Switch
          label={t('Ten-second warning')}
          hint={t('A short warning bell before each round ends')}
          checked={state.settings.bellWarning}
          onChange={(v) => setSettings({ bellWarning: v })}
        />
        <Switch
          label={t('Sound signals')}
          hint={t('Bell, rest and ten-second warning')}
          checked={state.settings.sound}
          onChange={(v) => setSettings({ sound: v })}
        />
        <Switch
          label={t('Voice coach')}
          hint={t('Announces rounds, combinations and rest')}
          checked={state.settings.voice}
          onChange={(v) => setSettings({ voice: v })}
        />
        <Switch
          label={t('Haptics')}
          hint={t('Vibration on phase changes, where supported')}
          checked={state.settings.haptics}
          onChange={(v) => setSettings({ haptics: v })}
        />
        <label className="field">
          <span className="eyebrow">
            <IconSound size={13} /> {t('Volume · {percent}%', { percent: Math.round(state.settings.volume * 100) })}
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
          <span className="eyebrow">{t("Sound check")}</span>
          <button type="button" className="btn btn-ghost" onClick={() => coachAudio.audition()}>
            <IconSound size={15} /> {t('Play test bell')}
          </button>
          <p className="tiny muted">{t("On iPhone, check the Ring/Silent switch and the volume buttons if this is silent. iOS 16.4 and newer plays bells through the media session, so they can ring in Silent Mode.")}</p>
        </div>
        <p className="tiny muted">{t("Voice uses your device's speech engine. Nothing is sent anywhere. Sound is never required to train.")}</p>
      </section>

      <section className="card" id="profile-units">
        <SectionHead title={t('Units and data')} />
        <div className="field">
          <span className="eyebrow">{t('Weight unit')}</span>
          <Segmented
            options={['kg', 'lb'] as const}
            value={state.settings.weightUnit}
            onChange={(v) => setSettings({ weightUnit: v })}
          />
          <p className="tiny muted">
            {t('Used for logged sets, your records and your body weight. Height follows your phone: centimetres, or feet and inches.')}
          </p>
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('Body')} />
        <p className="small muted">
          {t("Flag a niggle and Strength keeps that area out of the plan for a week. Nothing leaves this device.")}
        </p>
        <div className="chip-wrap mt-12">
          {ACHE_AREAS.map((area) => (
            <Chip key={area} active={draftAche === area} onClick={() => setDraftAche(area)}>
              {tr(area)}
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
            {t("Log for 7 days")}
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
          <p className="tiny muted mt-12">{t("Nothing flagged right now.")}</p>
        )}
      </section>

      <section className="card">
        <SectionHead title={t('AI')} />
        <p className="small muted">
          {t('One key serves two things:')} <strong className="text">{t("Paste a workout")}</strong>{' '}
          {t(
            'in Train turns text from a coach, a notes app or an AI answer into blocks on this timer, and the food log on Food → Describe reads a meal into calories and macros. The key is stored only in this browser — it is not part of your exported data and is sent nowhere except the address you enter.',
          )}
        </p>
        <label className="field mt-12">
          <span className="eyebrow">{t("API key")}</span>
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("Paste the key from your AI provider")}
            value={aiKey}
            onChange={(event) => {
              setAiKey(event.target.value);
              setAiMessage(null);
            }}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="eyebrow">{t("Base URL")}</span>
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
            <span className="eyebrow">{t("Model")}</span>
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
        <label className="field">
          <span className="eyebrow">{t('Vision model (optional)')}</span>
          <input
            className="input"
            spellCheck={false}
            value={aiVision}
            placeholder={t('e.g. glm-4.5v or gemini-2.5-flash')}
            onChange={(event) => {
              setAiVision(event.target.value);
              setAiMessage(null);
            }}
          />
          <span className="tiny muted">
            {t('Only used for photo analysis. Leave it empty to use the model above; it must be able to read images.')}
          </span>
        </label>
        {aiMessage && (
          <p className={aiMessage.tone === 'ok' ? 'notice' : 'form-error'} role="status">
            {aiMessage.text}
          </p>
        )}
        <div className="combo-actions">
          <button type="button" className="btn btn-primary" onClick={saveAiKey} disabled={!aiKey.trim()}>
            <IconSparkle size={15} /> {t('Save key')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void testAiKey()}
            disabled={aiBusy || !aiKey.trim()}
          >
            {aiBusy ? t('Testing…') : t('Test connection')}
          </button>
          <button type="button" className="text-link" onClick={forgetAiKey}>
            {t('Forget key')}
          </button>
        </div>
        <p className="tiny muted">{t('{count} of {cap} AI calls left today. The counter resets after midnight.', { count: aiUsageLeft(), cap: 20 })}</p>
        <p className="tiny muted mt-12">{t("Defaults to Z.ai, which speaks the same request shape as OpenAI. Any compatible provider works. If the provider blocks requests from a browser, Test connection says so plainly — reading pasted text still works without a key.")}</p>
      </section>

      <section className="card" id="profile-data">
        <SectionHead title={t('Your data')} />
        <p className="small muted">{t('Training history, profile and settings live in this browser. No third-party analytics. If you use Circle, only your shared training totals are stored in the cloud for accepted friends to see.')}</p>
        {(() => {
          const days = exportedAt
            ? Math.floor((Date.now() - new Date(exportedAt).getTime()) / 86400000)
            : null;
          if (!state.sessions.length || (days !== null && days < 30)) return null;
          return (
            <p className="notice mt-12" role="status">
              {days === null
                ? t('You have not exported a copy yet.')
                : t('Your last export was {count} days ago.', { count: days })}{' '}
              {t('One file restores everything if this phone is lost.')}
            </p>
          );
        })()}
        <div className="combo-actions">
          <button type="button" className="btn btn-ghost" onClick={download}>
            {t('Export my data')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => backupRef.current?.click()}>
            {t('Restore from file')}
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
              setRestoreNotice(restored ? t('Restored the last automatic snapshot.') : t('No snapshot to restore.'));
            }}
          >
            {confirmSnapshot ? t('Replace with snapshot · tap again') : t('Restore last snapshot')}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            {t('Delete everything')}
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
            ? t('Automatic snapshot: {when} · {count} sessions', {
                when: new Date(localBackup.savedAt).toLocaleString(localeFor(), { dateStyle: 'short', timeStyle: 'medium' }),
                count: localBackup.state.sessions.length,
              })
            : t('Automatic snapshot: none yet. One is written as you train.')}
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

        <div className="divider" />
        <p className="eyebrow">{t('CSV')}</p>
        <div className="combo-actions mt-8">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!state.sessions.length}
            onClick={() => saveFile(csvFilename('sessions'), sessionsCsv(state.sessions), 'text/csv')}
          >
            {t('Sessions CSV')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!state.meals.length}
            onClick={() => saveFile(csvFilename('food'), mealsCsv(state.meals), 'text/csv')}
          >
            {t('Food CSV')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!state.weights.length}
            onClick={() => saveFile(csvFilename('weight'), weightsCsv(state.weights), 'text/csv')}
          >
            {t('Weight CSV')}
          </button>
        </div>
        <p className="tiny muted mt-8">{t('CSV files open in a spreadsheet.')}</p>

        <div className="divider" />
        <SectionHead title={t('Cloud backup')} />
        {social.configured && social.session ? (
          <>
            <div className="combo-actions">
              <button type="button" className="btn btn-ghost" disabled={cloudBusy} onClick={() => void backupNow()}>
                {t('Back up')}
              </button>
              <button type="button" className="btn btn-ghost" disabled={cloudBusy} onClick={() => void restoreCloud()}>
                {t('Restore')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={cloudBusy || !cloudStamp}
                onClick={() => void removeCloud()}
              >
                {t('Delete')}
              </button>
            </div>
            <p className="tiny muted mt-8">
              {cloudStamp
                ? t('Last backup: {when}', {
                    when: new Date(cloudStamp.at).toLocaleString(localeFor(), {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }),
                  })
                : t('No cloud backup yet.')}
            </p>
          </>
        ) : (
          <p className="small muted">{t('Sign in to your Circle to back up your history.')}</p>
        )}
        {cloudMessage && (
          <p className={cloudMessage.tone === 'ok' ? 'notice mt-8' : 'form-error mt-8'} role="status">
            {cloudMessage.text}
          </p>
        )}
      </section>

      <section className="card about-card">
        <SectionHead title={t('About CORNERWORK')} />
        <p className="small muted">
          {t('CORNERWORK is training software: timers, programs, technique descriptions and a record of what you did. The camera can count reps and measure hands-up time, but it cannot judge technique quality. This is not medical advice — if something hurts, stop and get qualified guidance.')}
        </p>
        <p className="tiny muted">
          {t('Version 1.0 · Works offline once loaded ·')} <span className="text">{t('Your corner, everywhere.')}</span>
        </p>
        <div className="row-gap mt-12">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={updateState === 'checking'}
            onClick={() => void checkUpdate()}
          >
            {updateState === 'checking' ? t('Checking…') : t('Check for update')}
          </button>
          <span className="tiny muted">
            {t('Current build')}: {buildStamp.slice(0, 16).replace('T', ' ')}
          </span>
        </div>
        {updateState === 'current' && <p className="tiny accent-text mt-8">{t('You are on the newest build.')}</p>}
        {updateState === 'new' && (
          <p className="notice mt-8" role="status">
            {t('A new build is ready — reload to get it.')}{' '}
            <button type="button" className="text-link" onClick={() => window.location.reload()}>
              {t('Reload')}
            </button>
          </p>
        )}
        {updateState === 'error' && (
          <p className="form-error mt-8" role="status">
            {t('Could not reach the server. Try again in a moment.')}
          </p>
        )}
      </section>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={t("Athlete card")}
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
          <span className="eyebrow">{t("Preview · how friends see you")}</span>
          <div className="athlete-preview-top">
            {athleteDraft.avatar ? (
              <img className="avatar avatar-img avatar-lg" src={athleteDraft.avatar} alt="" width={78} height={78} />
            ) : (
              <span className="avatar avatar-lg">{initials(draft.name || 'You') || '?'}</span>
            )}
            <div className="list-main">
              <p className="display athlete-name">{(draft.name || t('Unnamed athlete')).trim()}</p>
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
            <img className="avatar avatar-img avatar-lg" src={athleteDraft.avatar} alt={t("Your profile")} width={78} height={78} />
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
              <IconCamera size={14} /> {t('Choose photo')}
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
        <p className="tiny muted">{t("The photo is cropped square and resized on this device. It appears on your Circle card for accepted friends only.")}</p>

        <label className="field">
          <span className="eyebrow">{t("Name")}</span>
          <input
            className="input"
            value={draft.name}
            maxLength={24}
            placeholder={t("What should your corner call you?")}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="eyebrow">{t("Gym or crew")}</span>
          <input
            className="input"
            value={athleteDraft.gym ?? ''}
            maxLength={40}
            placeholder={t("Optional")}
            onChange={(e) => setAthleteDraft((a) => ({ ...a, gym: e.target.value }))}
          />
        </label>
        <label className="field">
          <span className="eyebrow">{t("City")}</span>
          <input
            className="input"
            value={athleteDraft.location ?? ''}
            maxLength={40}
            placeholder={t("Optional")}
            onChange={(e) => setAthleteDraft((a) => ({ ...a, location: e.target.value }))}
          />
        </label>
        <div className="field">
          <span className="eyebrow">{t("Stance")}</span>
          <Segmented options={STANCES} value={athleteDraft.stance} onChange={(v) => setAthleteDraft((a) => ({ ...a, stance: v }))} />
        </div>
        <label className="field">
          <span className="eyebrow">{t("Weight class")}</span>
          <input
            className="input"
            value={athleteDraft.weightClass}
            maxLength={30}
            placeholder={t("e.g. 75 kg · Middleweight")}
            onChange={(e) => setAthleteDraft((a) => ({ ...a, weightClass: e.target.value }))}
          />
        </label>
        <label className="field">
          <span className="eyebrow">{t("Line")}</span>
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
        title={t("Delete everything?")}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
              {t("Keep my data")}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                reset();
                setConfirmReset(false);
              }}
            >
              {t("Delete & start over")}
            </button>
          </div>
        }
      >
        <p className="small muted">{t("This removes your profile, training history, goals and settings from this browser. Export first if you want a copy. This cannot be undone.")}</p>
      </Modal>

      <Modal
        open={restorePreview !== null}
        onClose={() => setRestorePreview(null)}
        title={t("Restore this backup?")}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setRestorePreview(null)}>
              {t("Keep current data")}
            </button>
            <button type="button" className="btn btn-primary" onClick={confirmRestore}>
              {t('Restore backup')}
            </button>
          </div>
        }
      >
        {restorePreview && (
          <>
            <p className="small">
              {t(
                'The file holds {sessions} sessions, {workouts} custom workouts and {checkins} check-ins.',
                {
                  sessions: restorePreview.sessions.length,
                  workouts: restorePreview.customWorkouts.length,
                  checkins: restorePreview.checkins.length,
                },
              )}
              {restorePreview.profile.name ? ` ${restorePreview.profile.name}.` : ''}
            </p>
            <p className="small muted">
              {t(
                'Restoring replaces everything currently in this browser: {sessions} sessions and {workouts} custom workouts. Export first if you want to keep what is here. This cannot be undone.',
                { sessions: state.sessions.length, workouts: state.customWorkouts.length },
              )}
            </p>
          </>
        )}
      </Modal>
    </div>
  );
}
