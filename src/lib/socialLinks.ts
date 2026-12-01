/** Pulls a six-character friend code out of a code, a link or a pasted message. */
export function extractFriendCode(input: string): string | null {
  const value = input.trim().toUpperCase();
  if (/^[A-Z2-9]{6}$/.test(value)) return value;
  const link = value.match(/#\/CIRCLE\/([A-Z2-9]{6})/);
  if (link) return link[1];
  const tail = value.match(/(?:^|[^A-Z2-9])([A-Z2-9]{6})(?:[^A-Z2-9]|$)/);
  return tail ? tail[1] : null;
}

/** A shareable invite link that opens the Circle tab with the code filled in. */
export function circleInviteLink(code: string): string {
  let path = window.location.pathname.replace(/index\.html?$/i, '');
  if (!path.endsWith('/')) path += '/';
  return `${window.location.origin}${path}#/circle/${code}`;
}
