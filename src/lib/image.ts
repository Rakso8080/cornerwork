/**
 * Photos are resized and re-encoded in the browser before they touch state.
 * Training data lives in localStorage, so a 6 MB camera photo would break the
 * export and the quota long before it broke the layout.
 */
export async function fileToAvatar(file: File, size = 240): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 12 * 1024 * 1024) throw new Error('That image is too large. Pick one under 12 MB.');

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('That image could not be read.'));
    reader.readAsDataURL(file);
  });

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image could not be decoded.'));
    img.src = dataUrl;
  });

  const side = Math.min(image.width, image.height);
  const sx = (image.width - side) / 2;
  const sy = (image.height - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.78);
}

/**
 * A meal photo only needs to be readable, not printable: the longest side is
 * capped and the JPEG quality dropped so the request stays small on mobile data
 * and the model still has enough detail to see what is on the plate.
 */
export async function fileToMealPhoto(file: File, maxSide = 896): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 12 * 1024 * 1024) throw new Error('That image is too large. Pick one under 12 MB.');

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('That image could not be read.'));
    reader.readAsDataURL(file);
  });

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image could not be decoded.'));
    img.src = dataUrl;
  });

  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.72);
}

/**
 * Chromium reports a 2×2 placeholder frame until the first real one arrives, so
 * a non-zero size is not the same as a usable picture.
 */
export const MIN_FRAME_SIDE = 64;

/**
 * One frame from the live camera, encoded the same way as a chosen file, so the
 * in-app camera and the file picker feed the analyser identical input.
 */
export function videoFrameToDataUrl(video: HTMLVideoElement, maxSide = 896): string {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (width < MIN_FRAME_SIDE || height < MIN_FRAME_SIDE) {
    throw new Error('The camera is not ready yet. Give it a second and try again.');
  }
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('That image could not be read.');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.72);
}
