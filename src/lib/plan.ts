import type { SessionPlan } from '../types.ts';

const KEY = 'cornerwork.plan';
let active: SessionPlan | null = null;

export function setActivePlan(plan: SessionPlan) {
  active = plan;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(plan));
  } catch {
    /* ignore */
  }
}

export function getActivePlan(): SessionPlan | null {
  if (active) return active;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    active = JSON.parse(raw) as SessionPlan;
    return active;
  } catch {
    return null;
  }
}

export function clearActivePlan() {
  active = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
