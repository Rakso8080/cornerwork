import type { SessionPlan } from '../types';
import { coachAudio } from './audio';
import { setActivePlan } from './plan';

export function launch(plan: SessionPlan, navigate: (path: string) => void) {
  setActivePlan(plan);
  coachAudio.unlock();
  navigate('session');
}
