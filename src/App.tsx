import { lazy, Suspense, useEffect } from 'react';
import Layout from './components/Layout';
import { useRoute } from './lib/router';
import { coachAudio } from './lib/audio';
import { useStore } from './lib/store';
import { getActivePlan } from './lib/plan';
import Onboarding from './screens/Onboarding';
import Home from './screens/Home';
import Train from './screens/Train';
import BoxingSetup from './screens/BoxingSetup';
import Combos from './screens/Combos';
import Strength from './screens/Strength';
import Conditioning from './screens/Conditioning';
import Techniques from './screens/Techniques';
import TechniqueDetail from './screens/TechniqueDetail';
import Programs from './screens/Programs';
import ProgramDetail from './screens/ProgramDetail';
import Progress from './screens/Progress';
import Profile from './screens/Profile';
import Session from './screens/Session';
import Circle, { isCircleTab } from './screens/Circle';
import Chat from './screens/Chat';
import Crew from './screens/Crew';
import CustomWorkouts from './screens/CustomWorkouts';
import ImportPlan from './screens/ImportPlan';
import Find from './screens/Find';
import Basics from './screens/Basics';
import Footwork from './screens/Footwork';
import Week from './screens/Week';

// The pose runtime is heavy and only needed when the camera is opened.
const CameraCoach = lazy(() => import('./screens/CameraCoach'));

export default function App() {
  const { state } = useStore();
  const { location, navigate, back } = useRoute();

  useEffect(() => {
    coachAudio.configure(state.settings);
  }, [state.settings]);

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
      <Suspense fallback={<div className="boot-screen"><span className="camera-spinner" aria-hidden /><p className="small muted">Loading camera coach…</p></div>}>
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
      case 'circle': {
        // #/circle/chats | #/circle/crews select a tab; anything else in that
        // slot is a friend or crew code from an invite link.
        const tab = isCircleTab(location.param) ? location.param : 'friends';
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
        return <Chat key={location.param} id={location.param ?? ''} navigate={navigate} back={back} />;
      case 'crew':
        return <Crew key={location.param} id={location.param ?? ''} navigate={navigate} back={back} />;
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
      {screen}
    </Layout>
  );
}
