import type { AppState, SessionPlan } from '../types.ts';
import { t } from './i18n.ts';

export interface Readiness {
  tone: 'light' | 'steady' | 'green';
  label: string;
  note: string;
  hasCheckin: boolean;
}

/** Local calendar day, matching how check-ins are keyed. */
function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Turns today's check-in into a plain-language hint for the hero card. */
export function readiness(state: Pick<AppState, 'checkins'>): Readiness {
  const checkin = state.checkins.find((entry) => entry.date === todayKey());
  if (!checkin) {
    return {
      tone: 'steady',
      label: t('No check-in yet'),
      note: t('Log energy, soreness and stress and today’s pick adapts to it.'),
      hasCheckin: false,
    };
  }
  if (checkin.energy <= 2 || checkin.soreness >= 4) {
    return {
      tone: 'light',
      label: t('Lighter day'),
      note: t('Energy {energy}/5 and soreness {soreness}/5. The lighter version drops the last round and keeps the technique work.', { energy: checkin.energy, soreness: checkin.soreness }),
      hasCheckin: true,
    };
  }
  if (checkin.energy === 3 || checkin.soreness === 3) {
    return {
      tone: 'steady',
      label: t('Steady day'),
      note: t('Middle of the road: train the plan, or take the lighter version below.'),
      hasCheckin: true,
    };
  }
  return {
    tone: 'green',
    label: t('Green day'),
    note: t('Energy is up and soreness is low — a good day to push the last round.'),
    hasCheckin: true,
  };
}

/** One block shorter, same warm-up and technique focus. */
export function lightenPlan(plan: SessionPlan): SessionPlan {
  if (plan.rounds <= 1) return plan;
  const blocks = [...plan.blocks];
  let lastWork = -1;
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    if (blocks[index].kind === 'work') {
      lastWork = index;
      break;
    }
  }
  if (lastWork === -1) return plan;
  const trimmed = blocks.filter(
    (block, index) => index !== lastWork && !(index > lastWork && block.kind === 'rest'),
  );
  return {
    ...plan,
    id: `${plan.id}-light`,
    title: `${plan.title} · lighter`,
    rounds: Math.max(1, plan.rounds - 1),
    blocks: trimmed,
  };
}
