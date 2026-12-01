import { useMemo, useState } from 'react';
import { COMBINATIONS, FOCUS_TAGS, PUNCHES, describeNotation, randomCombination, type Combination, type Focus } from '../data/combinations.ts';
import type { Level } from '../types.ts';
import { useStore } from '../lib/store.tsx';
import { makeBoxingPlan, makeComboPlan } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import { Chip, Modal, PageHead, SectionHead, Segmented } from '../components/ui.tsx';
import { IconArrowRight, IconBook, IconPlay, IconShuffle } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';

const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];

export default function Combos({ navigate, back }: { navigate: (path: string) => void; back: () => void }) {
  const { state } = useStore();
  const [level, setLevel] = useState<Level>(state.profile.experience);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [combo, setCombo] = useState<Combination>(() => randomCombination(state.profile.experience, null));
  const [open, setOpen] = useState<Combination | null>(null);

  const order: Record<Level, number> = { Beginner: 0, Intermediate: 1, Advanced: 2 };
  const filtered = useMemo(
    () =>
      COMBINATIONS.filter(
        (c) => order[c.level] <= order[level] && (!focus || c.focus.includes(focus)),
      ),
    [level, focus, order],
  );

  const shuffle = () => setCombo(randomCombination(level, focus));

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Combination trainer')}
        title={t('Throw in numbers.')}
        sub={t('1 jab · 2 cross · 3 lead hook · 4 rear hook · 5 lead uppercut · 6 rear uppercut.')}
        onBack={back}
      />

      <button type="button" className="card generate-card basics-banner" onClick={() => navigate('basics')}>
        <span className="train-icon">
          <IconBook size={20} />
        </span>
        <span className="list-main">
          <span className="mini-title">{t('New to the numbers?')}</span>
          <span className="tiny muted block">
            {t('1–6, how to read a combination, and the defence names — two minutes.')}
          </span>
        </span>
        <IconArrowRight size={18} />
      </button>

      <div className="card">
        <div className="row-between">
          <span className="eyebrow">{t("Level")}</span>
          <span className="tiny muted">{filtered.length} combinations</span>
        </div>
        <div className="mt-12">
          <Segmented options={LEVELS} value={level} onChange={setLevel} />
        </div>
        <div className="chip-wrap mt-16">
          {FOCUS_TAGS.map((f) => (
            <Chip key={f} active={focus === f} onClick={() => setFocus(focus === f ? null : f)}>
              {tr(f)}
            </Chip>
          ))}
        </div>
      </div>

      <section className="combo-hero">
        <span className="eyebrow accent-text">{t('Random combination')}</span>
        <p className="combo-notation display">{combo.notation.replace(/-/g, '–')}</p>
        <p className="combo-names">{describeNotation(combo.notation)}</p>
        <p className="small muted combo-desc">{combo.instructions}</p>
        <div className="chip-wrap">
          <span className="chip chip-static">{tr(combo.level)}</span>
          {combo.focus.map((f) => (
            <span key={f} className="chip chip-static">
              {tr(f)}
            </span>
          ))}
        </div>
        <div className="combo-actions">
          <button type="button" className="btn btn-primary" onClick={() => launch(makeComboPlan(combo, level, 3), navigate)}>
            <IconPlay size={15} /> {t('Drill these rounds')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={shuffle}>
            <IconShuffle size={16} /> {t('New')}
          </button>
        </div>
        <button type="button" className="text-link" onClick={() => setOpen(combo)}>
          {t("How to throw it →")}
        </button>
      </section>

      <button
        type="button"
        className="card generate-card"
        onClick={() => launch(makeBoxingPlan({
          rounds: 3,
          workSec: 120,
          restSec: 45,
          level,
          focus,
          title: t('Random combination rounds'),
          type: 'combinations',
          summary: t('Three rounds of generated combinations with defence and movement cues.'),
        }), navigate)}
      >
        <span className="train-icon">
          <IconShuffle size={20} />
        </span>
        <span className="list-main">
          <span className="mini-title">{t('Generate a combination round')}</span>
          <span className="tiny muted block">
            {t('Three rounds of fresh cues — never the same session twice.')}
          </span>
        </span>
        <IconArrowRight size={18} />
      </button>

      <section className="card">
        <SectionHead title={t('The numbers')} />
        <div className="notation-grid">
          {Object.entries(PUNCHES).map(([num, p]) => (
            <div key={num} className="notation-item">
              <span className="notation-num display">{num}</span>
              <span>
                <span className="mini-title">{tr(p.name)}</span>
                <span className="tiny muted block">{p.hand} hand</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHead
          title={t('Library')}
          action={t('Random round')}
          onAction={() =>
            launch(makeBoxingPlan({
              rounds: 3,
              workSec: 150,
              restSec: 45,
              level,
              focus,
              title: t('Combination rounds'),
              type: 'combinations',
              summary: t('Generated combinations with defensive exits.'),
            }), navigate)
          }
        />
        <div className="stack">
          {filtered.map((c) => (
            <button key={c.id} type="button" className="list-card combo-list-item" onClick={() => setOpen(c)}>
              <span className="combo-mini display">{c.notation.replace(/-/g, '–')}</span>
              <span className="list-main">
                <span className="tiny muted block">{describeNotation(c.notation)}</span>
                <span className="chip-wrap mt-6">
                  <span className="chip chip-static">{tr(c.level)}</span>
                  {c.focus.slice(0, 2).map((f) => (
                    <span key={f} className="chip chip-static">
                      {tr(f)}
                    </span>
                  ))}
                </span>
              </span>
              <IconArrowRight size={16} />
            </button>
          ))}
          {!filtered.length && <p className="muted small">{t('No combinations at this filter yet. Widen the focus.')}</p>}
        </div>
      </section>

      <Modal
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        title={open ? open.notation.replace(/-/g, '–') : ''}
        footer={
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              if (!open) return;
              const plan = makeComboPlan(open, level, 3);
              setOpen(null);
              launch(plan, navigate);
            }}
          >
            <IconPlay size={15} /> Drill 3 rounds
          </button>
        }
      >
        {open && (
          <div className="stack">
            <p className="small muted">{describeNotation(open.notation)}</p>
            <div>
              <span className="eyebrow">{t('How')}</span>
              <p className="small">{open.instructions}</p>
            </div>
            <div>
              <span className="eyebrow">{t('Movement')}</span>
              <p className="small">{open.movement}</p>
            </div>
            <div className="chip-wrap">
              <span className="chip chip-static">{tr(open.level)}</span>
              {open.focus.map((f) => (
                <span key={f} className="chip chip-static">
                  {tr(f)}
                </span>
              ))}
            </div>
            <p className="disclaimer">{t("Throw every punch with the hand coming straight back to the guard. If the combination falls apart at speed, slow it down until it is clean.")}</p>
          </div>
        )}
      </Modal>

    </div>
  );
}
