import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  AppState,
  Athlete,
  CalendarEvent,
  Checkin,
  CustomWorkout,
  Goals,
  Profile,
  Rival,
  SessionRecord,
  Settings,
  WeekPlan,
} from '../types';

const STORAGE_KEY = 'cornerwork.state.v1';

export const DEFAULT_PROFILE: Profile = {
  name: '',
  goal: 'Get fit through boxing',
  experience: 'Beginner',
  fitness: 'Beginner',
  daysPerWeek: 3,
  duration: 30,
  equipment: ['none'],
  hasBag: false,
  styles: ['Boxing technique'],
  limitations: '',
};

const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  sound: true,
  voice: false,
  haptics: true,
  volume: 0.8,
};

const DEFAULT_GOALS: Goals = {
  weeklyDays: 3,
  weeklyMinutes: 90,
  weeklyRounds: 20,
};

const DEFAULT_ATHLETE: Athlete = {
  stance: 'Orthodox',
  weightClass: '',
  tagline: '',
};

function freshState(): AppState {
  return {
    version: 1,
    onboarded: false,
    profile: { ...DEFAULT_PROFILE },
    settings: { ...DEFAULT_SETTINGS },
    goals: { ...DEFAULT_GOALS },
    sessions: [],
    checkins: [],
    athlete: { ...DEFAULT_ATHLETE },
    rivals: [],
    customWorkouts: [],
    calendar: [],
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...freshState(),
      ...parsed,
      profile: { ...DEFAULT_PROFILE, ...(parsed.profile ?? {}) },
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      goals: { ...DEFAULT_GOALS, ...(parsed.goals ?? {}) },
      athlete: { ...DEFAULT_ATHLETE, ...(parsed.athlete ?? {}) },
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      checkins: Array.isArray(parsed.checkins) ? parsed.checkins : [],
      rivals: Array.isArray(parsed.rivals) ? parsed.rivals : [],
      customWorkouts: Array.isArray(parsed.customWorkouts) ? parsed.customWorkouts : [],
      calendar: Array.isArray(parsed.calendar) ? parsed.calendar : [],
      weekPlan: parsed.weekPlan,
    };
  } catch {
    return freshState();
  }
}

interface StoreValue {
  state: AppState;
  ready: boolean;
  update: (patch: Partial<AppState>) => void;
  saveProfile: (profile: Profile) => void;
  completeOnboarding: (profile: Profile) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setGoals: (patch: Partial<Goals>) => void;
  saveAthlete: (athlete: Athlete) => void;
  addRival: (rival: Rival) => void;
  removeRival: (id: string) => void;
  saveCustomWorkout: (workout: CustomWorkout) => void;
  deleteCustomWorkout: (id: string) => void;
  logSession: (record: SessionRecord) => void;
  startProgram: (id: string) => void;
  stopProgram: () => void;
  addCheckin: (checkin: Checkin) => void;
  addCalendarEvent: (event: CalendarEvent) => void;
  removeCalendarEvent: (id: string) => void;
  saveWeekPlan: (plan: WeekPlan) => void;
  clearWeekPlan: () => void;
  reset: () => void;
  exportData: () => string;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => loadState());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage full or blocked — the app keeps working in memory */
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.settings.theme === 'dark' ? '#08090b' : '#f3f3f1');
  }, [state.settings.theme]);

  const update = useCallback((patch: Partial<AppState>) => {
    setState((s) => ({ ...s, ...patch }));
  }, []);

  const saveProfile = useCallback((profile: Profile) => {
    setState((s) => ({ ...s, profile }));
  }, []);

  const completeOnboarding = useCallback((profile: Profile) => {
    setState((s) => ({
      ...s,
      profile,
      onboarded: true,
      goals: {
        weeklyDays: profile.daysPerWeek,
        weeklyMinutes: profile.daysPerWeek * profile.duration,
        weeklyRounds: profile.daysPerWeek * 6,
      },
    }));
  }, []);

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  }, []);

  const setGoals = useCallback((patch: Partial<Goals>) => {
    setState((s) => ({ ...s, goals: { ...s.goals, ...patch } }));
  }, []);

  const saveAthlete = useCallback((athlete: Athlete) => {
    setState((s) => ({ ...s, athlete }));
  }, []);

  const addRival = useCallback((rival: Rival) => {
    setState((s) => ({
      ...s,
      rivals: [rival, ...s.rivals.filter((r) => r.name.toLowerCase() !== rival.name.toLowerCase())].slice(0, 30),
    }));
  }, []);

  const removeRival = useCallback((id: string) => {
    setState((s) => ({ ...s, rivals: s.rivals.filter((r) => r.id !== id) }));
  }, []);

  const saveCustomWorkout = useCallback((workout: CustomWorkout) => {
    setState((s) => {
      const exists = s.customWorkouts.some((w) => w.id === workout.id);
      const next = { ...workout, updatedAt: new Date().toISOString() };
      return {
        ...s,
        customWorkouts: exists
          ? s.customWorkouts.map((w) => (w.id === workout.id ? next : w))
          : [next, ...s.customWorkouts],
      };
    });
  }, []);

  const deleteCustomWorkout = useCallback((id: string) => {
    setState((s) => ({ ...s, customWorkouts: s.customWorkouts.filter((w) => w.id !== id) }));
  }, []);

  const logSession = useCallback((record: SessionRecord) => {
    setState((s) => ({ ...s, sessions: [record, ...s.sessions].slice(0, 500) }));
  }, []);

  const startProgram = useCallback((id: string) => {
    setState((s) => ({ ...s, program: { id, startedAt: new Date().toISOString() } }));
  }, []);

  const stopProgram = useCallback(() => {
    setState((s) => ({ ...s, program: undefined }));
  }, []);

  const addCheckin = useCallback((checkin: Checkin) => {
    setState((s) => ({
      ...s,
      checkins: [checkin, ...s.checkins.filter((c) => c.date !== checkin.date)].slice(0, 90),
    }));
  }, []);

  const addCalendarEvent = useCallback((event: CalendarEvent) => {
    setState((s) => ({
      ...s,
      calendar: [...s.calendar.filter((e) => e.id !== event.id), event].sort((a, b) =>
        `${a.date} ${a.start ?? '00:00'}`.localeCompare(`${b.date} ${b.start ?? '00:00'}`),
      ),
    }));
  }, []);

  const removeCalendarEvent = useCallback((id: string) => {
    setState((s) => ({ ...s, calendar: s.calendar.filter((e) => e.id !== id) }));
  }, []);

  const saveWeekPlan = useCallback((plan: WeekPlan) => {
    setState((s) => ({ ...s, weekPlan: plan }));
  }, []);

  const clearWeekPlan = useCallback(() => {
    setState((s) => ({ ...s, weekPlan: undefined }));
  }, []);

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem('cornerwork.plan');
    } catch {
      /* ignore */
    }
    setState(freshState());
  }, []);

  const exportData = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const value = useMemo<StoreValue>(
    () => ({
      state,
      ready,
      update,
      saveProfile,
      completeOnboarding,
      setSettings,
      setGoals,
      saveAthlete,
      addRival,
      removeRival,
      saveCustomWorkout,
      deleteCustomWorkout,
      logSession,
      startProgram,
      stopProgram,
      addCheckin,
      addCalendarEvent,
      removeCalendarEvent,
      saveWeekPlan,
      clearWeekPlan,
      reset,
      exportData,
    }),
    [
      state,
      ready,
      update,
      saveProfile,
      completeOnboarding,
      setSettings,
      setGoals,
      saveAthlete,
      addRival,
      removeRival,
      saveCustomWorkout,
      deleteCustomWorkout,
      logSession,
      startProgram,
      stopProgram,
      addCheckin,
      addCalendarEvent,
      removeCalendarEvent,
      saveWeekPlan,
      clearWeekPlan,
      reset,
      exportData,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
