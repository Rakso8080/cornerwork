import { useMemo, useState } from 'react';
import type { Rival } from '../types';
import { useStore } from '../lib/store';
import { computeStats } from '../lib/stats';
import { compareRows, decodeSnapshot, encodeSnapshot, shareLink, snapshotForState } from '../lib/share';
import { relativeDate, uid } from '../lib/format';
import { Chip, PageHead, SectionHead } from '../components/ui';
import { IconArrowRight, IconCheck, IconFlame, IconGlove, IconPlus, IconTarget } from '../components/Icons';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name) || '?'}
    </span>
  );
}

export default function Circle({
  navigate,
  back,
  initialCode,
}: {
  navigate: (path: string) => void;
  back: () => void;
  initialCode?: string;
}) {
  const { state, addRival, removeRival } = useStore();
  const stats = useMemo(() => computeStats(state), [state]);
  const mine = useMemo(() => snapshotForState(state), [state]);
  const [incoming, setIncoming] = useState(() => (initialCode ? decodeSnapshot(initialCode) : null));
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | ''>('');
  const [selected, setSelected] = useState<string | null>(state.rivals[0]?.id ?? null);
  const [added, setAdded] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState('');

  const rival = state.rivals.find((r) => r.id === selected) ?? state.rivals[0];
  const rows = rival ? compareRows(mine, rival.snapshot) : [];
  const wins = rows.filter((r) => r.mine > r.theirs).length;
  const theirs = rows.filter((r) => r.theirs > r.mine).length;
  const link = shareLink(mine);

  const add = () => {
    const snapshot = decodeSnapshot(code);
    if (!snapshot) {
      setError('That code is not valid. Ask your friend to copy their full card or link again.');
      return;
    }
    commit(snapshot);
    setCode('');
  };

  const commit = (snapshot: NonNullable<ReturnType<typeof decodeSnapshot>>) => {
    const entry: Rival = {
      id: uid('rival'),
      name: snapshot.name,
      gym: snapshot.gym,
      snapshot,
      addedAt: new Date().toISOString(),
    };
    addRival(entry);
    setSelected(entry.id);
    setIncoming(null);
    setError('');
    setAdded(snapshot.name);
  };

  const copy = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setShareNote('');
      window.setTimeout(() => setCopied(''), 2400);
    } catch {
      setShareNote('Copying was blocked by the browser. Select the code and copy it manually.');
    }
  };

  const share = async () => {
    const text = `My CORNERWORK week: ${mine.weekMinutes} min, ${mine.streak}-day streak, level ${mine.level}. Beat it.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'CORNERWORK', text, url: link });
        return;
      } catch {
        /* the athlete cancelled the sheet — fall through to copying */
      }
    }
    await copy(link, 'link');
  };

  return (
    <div className="screen">
      <PageHead
        eyebrow="Circle"
        title="Your people."
        sub="Compare the work with training partners. No feed, no followers, no posting — just totals you can both trust."
        onBack={back}
      />

      {incoming && (
        <section className="card circle-incoming">
          <span className="eyebrow accent-text">Card received</span>
          <div className="circle-person">
            <Avatar name={incoming.name} size={54} />
            <div>
              <p className="display circle-name">{incoming.name}</p>
              <p className="tiny muted">
                {incoming.gym ? `${incoming.gym} · ` : ''}
                Level {incoming.level} · {incoming.sessions} sessions · {incoming.weekMinutes} min this week
              </p>
            </div>
          </div>
          <div className="circle-actions">
            <button type="button" className="btn btn-primary" onClick={() => commit(incoming)}>
              <IconPlus size={15} /> Add to my circle
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setIncoming(null)}>
              Dismiss
            </button>
          </div>
          <p className="tiny muted">
            This card holds totals only: training minutes, rounds, streak and level. It contains no sessions, notes or
            personal details.
          </p>
        </section>
      )}

      {added && (
        <div className="circle-toast" role="status">
          <IconCheck size={16} /> {added} is in your circle.
        </div>
      )}

      <section className="card my-card">
        <div className="my-card-top">
          <div className="circle-person">
            {state.athlete.avatar ? (
              <img className="avatar avatar-img" src={state.athlete.avatar} alt="" width={62} height={62} />
            ) : (
              <Avatar name={state.profile.name || 'You'} size={62} />
            )}
            <div>
              <span className="eyebrow">Your card</span>
              <p className="display circle-name">{(state.profile.name || 'Unnamed athlete').trim()}</p>
              <p className="tiny muted">
                {state.athlete.stance}
                {state.athlete.weightClass ? ` · ${state.athlete.weightClass}` : ''}
                {state.athlete.gym ? ` · ${state.athlete.gym}` : ''}
              </p>
            </div>
          </div>
          <span className="level-badge">LVL {stats.level.index}</span>
        </div>

        <div className="my-card-stats">
          <div>
            <span className="display">{mine.weekMinutes}</span>
            <span className="tiny muted">min this week</span>
          </div>
          <div>
            <span className="display">{mine.streak}</span>
            <span className="tiny muted">day streak</span>
          </div>
          <div>
            <span className="display">{mine.sessions}</span>
            <span className="tiny muted">sessions</span>
          </div>
        </div>

        <div className="circle-actions">
          <button type="button" className="btn btn-primary" onClick={() => void share()}>
            <IconArrowRight size={15} /> Share my card
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void copy(encodeSnapshot(mine), 'code')}>
            {copied === 'code' ? 'Code copied' : 'Copy code'}
          </button>
        </div>
        <p className="tiny muted">
          {shareNote ||
            'Sending a card is a snapshot, not a live feed. There is no account and no server: the link or code is the whole invite. Your friend opens it, adds your card, then sends their own code back.'}
        </p>
      </section>

      <section className="card">
        <SectionHead title="Add a training partner" />
        <p className="small muted">
          Paste the code or link a friend sends you. You can compare last week, streaks, rounds and total time — and keep
          each other honest.
        </p>
        <p className="tiny muted">
          The link works on any static host, including GitHub Pages. There are no live requests or notifications — each
          card is a snapshot from the moment it was shared.
        </p>
        <label className="field">
          <span className="eyebrow">Their code or link</span>
          <textarea
            className="input textarea"
            rows={2}
            placeholder="CW1.… or a cornerwork link"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError('');
            }}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button type="button" className="btn btn-primary" onClick={add} disabled={!code.trim()}>
          Add to circle
        </button>
      </section>

      {state.rivals.length > 0 && rival && (
        <section className="circle-compare">
          <SectionHead title="Head to head" />
          {state.rivals.length > 1 && (
            <div className="chip-wrap">
              {state.rivals.map((r) => (
                <Chip key={r.id} active={r.id === rival.id} onClick={() => setSelected(r.id)}>
                  {r.name}
                </Chip>
              ))}
            </div>
          )}

          <div className="card vs-card">
            <div className="vs-head">
              <div className="vs-side">
                <Avatar name={state.profile.name || 'You'} size={44} />
                <span className="mini-title">You</span>
                <span className="tiny muted">LVL {mine.level}</span>
              </div>
              <span className="vs-mark display">VS</span>
              <div className="vs-side">
                <Avatar name={rival.name} size={44} />
                <span className="mini-title">{rival.name}</span>
                <span className="tiny muted">LVL {rival.snapshot.level}</span>
              </div>
            </div>

            <p className="vs-summary">
              {wins === theirs
                ? 'Level on the numbers. The next session decides it.'
                : wins > theirs
                  ? `You lead on ${wins} of ${rows.length} measures.`
                  : `${rival.name} leads on ${theirs} of ${rows.length} measures.`}
            </p>

            <div className="vs-rows">
              {rows.map((row) => {
                const max = Math.max(row.mine, row.theirs, 1);
                return (
                  <div key={row.key} className="vs-row">
                    <div className="vs-values">
                      <span className={row.mine >= row.theirs ? 'is-ahead' : ''}>
                        {row.mine}
                        {row.unit && <span className="tiny muted"> {row.unit}</span>}
                      </span>
                      <span className="tiny muted">{row.label}</span>
                      <span className={row.theirs >= row.mine ? 'is-ahead' : ''}>
                        {row.theirs}
                        {row.unit && <span className="tiny muted"> {row.unit}</span>}
                      </span>
                    </div>
                    <div className="vs-bars">
                      <span className="vs-bar is-mine" style={{ width: `${Math.max(3, (row.mine / max) * 100)}%` }} />
                      <span className="vs-bar is-theirs" style={{ width: `${Math.max(3, (row.theirs / max) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <span className="eyebrow">Last 30 days</span>
            <div className="consistency">
              <div className="consistency-row">
                <span className="tiny muted">You</span>
                <div className="consistency-grid">
                  {mine.last30.map((m, i) => (
                    <span
                      key={`me-${i}`}
                      className={`heat-cell${m > 0 ? ' is-on' : ''}${m >= 40 ? ' is-hard' : ''}`}
                      title={`${m} min`}
                    />
                  ))}
                </div>
              </div>
              <div className="consistency-row">
                <span className="tiny muted">{rival.name}</span>
                <div className="consistency-grid">
                  {rival.snapshot.last30.map((m, i) => (
                    <span
                      key={`them-${i}`}
                      className={`heat-cell${m > 0 ? ' is-on' : ''}${m >= 40 ? ' is-hard' : ''}`}
                      title={`${m} min`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <p className="tiny muted mt-12">
              {recentLine(mine.last30, rival.snapshot.last30)}
            </p>
          </div>

          <div className="rival-list">
            {state.rivals.map((r) => (
              <div key={r.id} className="rival-row">
                <Avatar name={r.name} size={34} />
                <span className="list-main">
                  <span className="mini-title">{r.name}</span>
                  <span className="tiny muted block">
                    Card from {relativeDate(r.snapshot.at)} · {r.snapshot.weekMinutes} min that week
                  </span>
                </span>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    removeRival(r.id);
                    if (selected === r.id) setSelected(null);
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {!state.rivals.length && (
        <section className="card circle-empty">
          <span className="empty-icon">
            <IconGlove size={26} />
          </span>
          <p className="display">Train with someone.</p>
          <p className="small muted">
            A partner does not need to be in the same gym. Send your card, they send theirs, and both of you see the
            honest numbers.
          </p>
          <ul className="circle-points">
            <li>
              <IconFlame size={15} /> Streaks, not likes.
            </li>
            <li>
              <IconTarget size={15} /> Weekly minutes and rounds.
            </li>
            <li>
              <IconCheck size={15} /> No account, no server.
            </li>
          </ul>
        </section>
      )}

      <section className="card">
        <SectionHead title="How the numbers work" />
        <p className="small muted">
          Only sessions you finished are counted. Camera sessions log the reps you actually completed and the ones you
          skipped, so a skipped set never turns into invisible progress.
        </p>
        <button type="button" className="text-link" onClick={() => navigate('progress')}>
          See my full progress →
        </button>
      </section>
    </div>
  );
}

function recentLine(mine: number[], theirs: number[]): string {
  const mineDays = mine.filter((m) => m > 0).length;
  const theirDays = theirs.filter((m) => m > 0).length;
  if (mineDays === theirDays) return `Both of you trained ${mineDays} of the last 30 days. Dead level.`;
  return mineDays > theirDays
    ? `You trained ${mineDays} days to their ${theirDays}. Keep the gap.`
    : `They trained ${theirDays} days to your ${mineDays}. Close it this week.`;
}
