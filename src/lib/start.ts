import type { SessionPlan } from '../types.ts';
import { coachAudio } from './audio.ts';
import { setActivePlan } from './plan.ts';

export function launch(plan: SessionPlan, navigate: (path: string) => void) {
  setActivePlan(plan);
  coachAudio.unlock();
  navigate('session');
}
