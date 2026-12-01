import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionPlan } from '../types.ts';

export interface EngineApi {
  index: number;
  remainingMs: number;
  elapsedMs: number;
  paused: boolean;
  done: boolean;
  totalMs: number;
  block: SessionPlan['blocks'][number];
  totalBlocks: number;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  restart: () => void;
}

interface EngineState {
  index: number;
  remainingMs: number;
  elapsedMs: number;
  paused: boolean;
  done: boolean;
}

export interface ResumePoint {
  index: number;
  remainingMs: number;
  elapsedMs: number;
  paused: boolean;
}

function initial(plan: SessionPlan, resumeAt?: ResumePoint | null): EngineState {
  const base: EngineState = {
    index: 0,
    remainingMs: (plan.blocks[0]?.seconds ?? 0) * 1000,
    elapsedMs: 0,
    paused: false,
    done: false,
  };
  if (!resumeAt) return base;
  const index = Math.min(Math.max(0, Math.floor(resumeAt.index)), Math.max(0, plan.blocks.length - 1));
  const seconds = plan.blocks[index]?.seconds ?? 0;
  const remainingMs = Math.min(Math.max(0, resumeAt.remainingMs), seconds * 1000);
  return {
    index,
    remainingMs: remainingMs > 0 ? remainingMs : seconds * 1000,
    elapsedMs: Math.max(0, resumeAt.elapsedMs),
    paused: Boolean(resumeAt.paused),
    done: false,
  };
}

/**
 * Delta-based countdown. Every tick measures wall-clock time since the previous
 * tick, so a throttled or backgrounded tab catches up the moment it returns
 * instead of drifting.
 */
export function useSessionEngine(plan: SessionPlan, resumeAt?: ResumePoint | null): EngineApi {
  const [state, setState] = useState<EngineState>(() => initial(plan, resumeAt));
  const lastTick = useRef(Date.now());
  const blocks = plan.blocks;
  const totalMs = blocks.reduce((sum, b) => sum + b.seconds * 1000, 0);

  useEffect(() => {
    if (state.paused || state.done) return;
    lastTick.current = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTick.current;
      lastTick.current = now;
      if (delta <= 0) return;
      setState((s) => {
        if (s.paused || s.done) return s;
        let index = s.index;
        let remaining = s.remainingMs - delta;
        let elapsed = s.elapsedMs + delta;
        while (remaining <= 0) {
          const next = index + 1;
          if (next >= blocks.length) {
            return { index, remainingMs: 0, elapsedMs: elapsed, paused: false, done: true };
          }
          index = next;
          remaining += blocks[index].seconds * 1000;
        }
        return { index, remainingMs: remaining, elapsedMs: elapsed, paused: false, done: false };
      });
    }, 200);
    return () => window.clearInterval(id);
  }, [state.paused, state.done, blocks]);

  const pause = useCallback(() => {
    setState((s) => (s.done ? s : { ...s, paused: true }));
  }, []);

  const resume = useCallback(() => {
    lastTick.current = Date.now();
    setState((s) => (s.done ? s : { ...s, paused: false }));
  }, []);

  const skip = useCallback(() => {
    setState((s) => {
      if (s.done) return s;
      const next = s.index + 1;
      if (next >= blocks.length) {
        return { ...s, remainingMs: 0, done: true, paused: false };
      }
      return { ...s, index: next, remainingMs: blocks[next].seconds * 1000, paused: s.paused };
    });
  }, [blocks]);

  const restart = useCallback(() => {
    lastTick.current = Date.now();
    setState(initial(plan));
  }, [plan]);

  useEffect(() => {
    // When the tab comes back, re-anchor the tick so the next delta is correct.
    const onVisible = () => {
      if (document.visibilityState === 'visible') lastTick.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const block = blocks[Math.min(state.index, blocks.length - 1)];

  return {
    ...state,
    totalMs,
    block,
    totalBlocks: blocks.length,
    pause,
    resume,
    skip,
    restart,
  };
}
