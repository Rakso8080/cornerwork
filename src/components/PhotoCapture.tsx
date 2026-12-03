import { useEffect, useRef, useState } from 'react';
import { t } from '../lib/i18n.ts';
import { MIN_FRAME_SIDE, videoFrameToDataUrl } from '../lib/image.ts';
import { Modal } from './ui.tsx';
import { IconCamera } from './Icons.tsx';

/**
 * The camera inside the app. A plain file input can open the phone's camera app,
 * but on a laptop and in an installed PWA it often just shows a file picker, so
 * a meal photo is taken here instead: live preview, one shutter, one frame.
 * Nothing is recorded and the stream is stopped the moment the sheet closes.
 */
export default function PhotoCapture({
  open,
  onClose,
  onCapture,
}: {
  open: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [canFlip, setCanFlip] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError('');
    setReady(false);

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t('This browser cannot open the camera. Choose a photo instead.'));
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
          // Wait for a real frame: the placeholder is 2×2 and would otherwise be
          // captured as a blank photo the model cannot read.
          for (let i = 0; i < 60 && !cancelled; i += 1) {
            if (video.videoWidth >= MIN_FRAME_SIDE && video.videoHeight >= MIN_FRAME_SIDE) break;
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          if (video.videoWidth < MIN_FRAME_SIDE || video.videoHeight < MIN_FRAME_SIDE) {
            if (!cancelled) setError(t('The camera is warming up. Give it a second, or choose a photo instead.'));
            return;
          }
        }
        if (!cancelled) setReady(true);
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) setCanFlip(devices.filter((device) => device.kind === 'videoinput').length > 1);
        } catch {
          /* one camera is fine */
        }
      } catch (cameraError) {
        if (cancelled) return;
        const denied = cameraError instanceof Error && /NotAllowed|Permission/i.test(cameraError.name);
        setError(
          denied
            ? t('Camera permission was refused. Allow it in the browser, or choose a photo instead.')
            : t('The camera could not be opened here. Choose a photo instead.'),
        );
      }
    };

    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open, facing]);

  const shoot = () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      onCapture(videoFrameToDataUrl(video));
    } catch (frameError) {
      setError(frameError instanceof Error ? frameError.message : t('That image could not be read.'));
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('Take a photo')}>
      <div className="cam-preview">
        <video ref={videoRef} muted playsInline aria-label={t('Camera preview')} />
      </div>
      {error ? (
        <p className="form-error" role="status">
          {error}
        </p>
      ) : (
        <p className="tiny muted">{t('Point the camera at the plate, then press the shutter.')}</p>
      )}
      <div className="combo-actions">
        <button type="button" className="btn btn-primary" onClick={shoot} disabled={!ready}>
          <IconCamera size={15} /> {t('Take the photo')}
        </button>
        {canFlip && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setFacing((current) => (current === 'environment' ? 'user' : 'environment'))}
          >
            {t('Flip camera')}
          </button>
        )}
      </div>
    </Modal>
  );
}
