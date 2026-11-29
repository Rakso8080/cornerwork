import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

/**
 * The wasm runtime and the pose model are fetched from their pinned public
 * sources the first time the camera is opened. They are deliberately not
 * bundled: the wasm binary alone is larger than a whole deploy asset, and most
 * sessions never use the camera.
 *
 * Instances are never cached: a closed landmarker cannot be reused, and every
 * camera session gets its own. Only the wasm fileset (the expensive load) is
 * shared.
 */
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export type PoseDelegate = 'GPU' | 'CPU';

let visionFiles: Promise<Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>> | null = null;

function fileset() {
  if (!visionFiles) {
    visionFiles = FilesetResolver.forVisionTasks(WASM_URL).catch((error) => {
      visionFiles = null;
      throw error;
    });
  }
  return visionFiles;
}

async function build(delegate: PoseDelegate): Promise<PoseLandmarker> {
  const vision = await fileset();
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

export async function loadPoseLandmarker(delegate: PoseDelegate = 'GPU'): Promise<PoseLandmarker> {
  if (delegate === 'CPU') return build('CPU');
  try {
    return await build('GPU');
  } catch {
    // Some browsers and GPUs refuse the WebGL delegate outright.
    return build('CPU');
  }
}

export const POSE_CONNECTIONS: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 31],
  [28, 32],
  [0, 11],
  [0, 12],
];
