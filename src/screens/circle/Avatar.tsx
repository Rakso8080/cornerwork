import { initials } from './chatPreview.ts';

/** A Circle avatar: the shared image when there is one, initials otherwise. */
export default function Avatar({
  name,
  avatar,
  size = 48,
}: {
  name: string;
  avatar?: string;
  size?: number;
}) {
  if (avatar) return <img className="avatar avatar-img" src={avatar} alt="" width={size} height={size} />;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name) || '?'}
    </span>
  );
}
