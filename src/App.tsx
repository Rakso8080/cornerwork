import { lazy, Suspense, useEffect, useRef } from 'react';
import Layout from './components/Layout.tsx';
import { useRoute } from './lib/router.ts';
import { coachAudio } from './lib/audio.ts';
import { useStore } from './lib/store.tsx';
import { getActivePlan } from './lib/plan.ts';
import Onboarding from './screens/Onboarding.tsx';
import Home from './screens/Home.tsx';
import Train from './screens/Train.tsx';
import Session from './screens/Session.tsx';
import { t } from './lib/i18n.ts';

// Screens away from the first run are split so the start bundle stays small.
const BoxingSetup = lazy(() => import('./screens/BoxingSetup'));
const Combos = lazy(() => import('./screens/Combos'));
const Strength = lazy(() => import('./screens/Strength'));
const Conditioning = lazy(() => import('./screens/Conditioning'));
const Techniques = lazy(() => import('./screens/Techniques'));
const TechniqueDetail = lazy(() => import('./screens/TechniqueDetail'));
const Programs = lazy(() => import('./screens/Programs'));
const ProgramDetail = lazy(() => import('./screens/ProgramDetail'));
const Progress = lazy(() => import('./screens/Progress'));
const Profile = lazy(() => import('./screens/Profile'));
const Circle = lazy(() => import('./screens/Circle'));
const Chat = lazy(() => import('./screens/Chat'));
const Crew = lazy(() => import('./screens/Crew'));
const CustomWorkouts = lazy(() => import('./screens/CustomWorkouts'));
const ImportPlan = lazy(() => import('./screens/ImportPlan'));
const Find = lazy(() => import('./screens/Find'));
const Basics = lazy(() => import('./screens/Basics'));
const Footwork = lazy(() => import('./screens/Footwork'));
const Week = lazy(() => import('./screens/Week'));
const Meals = lazy(() => import('./screens/Meals'));

// The pose runtime is heavy and only needed when the camera is opened.
const CameraCoach = lazy(() => import('./screens/CameraCoach'));

const CIRCLE_TABS = ['friends', 'chats', 'crews'];
function isCircleTab(value: string | undefined): boolean {
  return Boolean(value && CIRCLE_TABS.includes(value));
}

const screenFallback = (
  <div className="boot-screen">
    <span className="camera-spinner" aria-hidden />
    <p className="small muted">{t("Loading…")}</p>
  </div>
);

export default function App() {
  const { state } = useStore();
  const { location, navigate, back } = useRoute();

  useEffect(() => {
    coachAudio.configure(state.settings);
  }, [state.settings]);

  // Opens on the screen the user chose, but only for a fresh start with no link.
  const startApplied = useRef(false);
  useEffect(() => {
    if (startApplied.current) return;
    startApplied.current = true;
    // Home is already the fallback; any other start screen is its own route.
    const start = state.settings.startScreen ?? 'home';
    if (!window.location.hash && start !== 'home') navigate(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!state.onboarded) document.documentElement.dataset.theme = 'dark';
  }, [state.onboarded]);

  useEffect(() => {
    if (state.onboarded && location.name === 'session' && !getActivePlan()) {
      navigate('home');
    }
  }, [state.onboarded, location.name, navigate]);

  if (!state.onboarded) return <Onboarding />;

  if (location.name === 'session') {
    return <Session navigate={navigate} />;
  }

  if (location.name === 'camera') {
    return (
      <Suspense fallback={<div className="boot-screen"><span className="camera-spinner" aria-hidden /><p className="small muted">{t("Loading camera coach…")}</p></div>}>
        <CameraCoach navigate={navigate} back={back} initialDrill={location.param} />
      </Suspense>
    );
  }

  const screen = (() => {
    switch (location.name) {
      case 'train':
        return <Train navigate={navigate} />;
      case 'boxing':
        return <BoxingSetup mode={location.param} navigate={navigate} back={back} />;
      case 'combos':
        return <Combos navigate={navigate} back={back} />;
      case 'basics':
        return <Basics navigate={navigate} back={back} />;
      case 'footwork':
        return <Footwork navigate={navigate} back={back} />;
      case 'week':
        return <Week navigate={navigate} back={back} initialTab={location.param} />;
      case 'strength':
        return <Strength navigate={navigate} back={back} initialCategory={location.param} />;
      case 'conditioning':
        return <Conditioning navigate={navigate} back={back} />;
      case 'techniques':
        return <Techniques navigate={navigate} back={back} />;
      case 'technique':
        return <TechniqueDetail id={location.param ?? ''} navigate={navigate} back={back} />;
      case 'programs':
        return <Programs navigate={navigate} />;
      case 'program':
        return <ProgramDetail id={location.param ?? ''} navigate={navigate} back={back} />;
      case 'progress':
        return <Progress navigate={navigate} initialTab={location.param} />;
      case 'find':
        return <Find navigate={navigate} back={back} />;
      case 'profile':
        return <Profile navigate={navigate} />;
      case 'meals':
        return <Meals navigate={navigate} />;
      case 'circle': {
        // #/circle/chats | #/circle/crews select a tab; anything else in that
        // slot is a friend or crew code from an invite link.
        const param = location.param;
        const tab = param === 'friends' || param === 'chats' || param === 'crews' ? param : 'friends';
        return (
          <Circle
            navigate={navigate}
            tab={tab}
            onTab={(next) => navigate(`circle/${next}`)}
            initialCode={isCircleTab(location.param) ? undefined : location.param}
          />
        );
      }
      case 'chat':
        // A bare #/chat from an old share link belongs on the chat list; asking
        // the server for an empty conversation id only produces a UUID error.
        if (!location.param) {
          return <Circle navigate={navigate} tab="chats" onTab={(next) => navigate(`circle/${next}`)} />;
        }
        return <Chat key={location.param} id={location.param} navigate={navigate} back={back} />;
      case 'crew':
        if (!location.param) {
          return <Circle navigate={navigate} tab="crews" onTab={(next) => navigate(`circle/${next}`)} />;
        }
        return <Crew key={location.param} id={location.param} navigate={navigate} back={back} />;
      case 'custom':
        return <CustomWorkouts navigate={navigate} back={back} initialId={location.param} />;
      case 'import':
        return <ImportPlan navigate={navigate} back={back} />;
      case 'home':
      default:
        return <Home navigate={navigate} />;
    }
  })();

  return (
    <Layout location={location} navigate={navigate}>
      <Suspense fallback={screenFallback}>{screen}</Suspense>
    </Layout>
  );
}
