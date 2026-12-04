import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 22, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    ...props,
  };
}

export const IconHome = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3.5 10.5 12 3.5l8.5 7" />
    <path d="M5.5 9.5v10h13v-10" />
    <path d="M9.5 19.5v-5.5h5v5.5" />
  </svg>
);

export const IconGlove = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M7 8.5A4.5 4.5 0 0 1 11.5 4h2.2A4.3 4.3 0 0 1 18 8.3v2.2a2 2 0 0 1-2 2h-1.2" />
    <path d="M7 8.5V11a6 6 0 0 0 6 6h.5a4.5 4.5 0 0 0 4.5-4.5V8.3" />
    <path d="M7 8.5v3.2A6.3 6.3 0 0 0 13.3 18H14" />
    <path d="M7 17.5h6.5a2 2 0 0 1 2 2v.5H9a2 2 0 0 1-2-2v-.5Z" />
  </svg>
);

export const IconPin = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M9 3.5h6l-1 5.4 3 3.1v1.5H7v-1.5l3-3.1L9 3.5Z" />
    <path d="M12 13.5V20.5" />
  </svg>
);

export const IconArrowDown = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 4.5v14.5" />
    <path d="m5.5 12.5 6.5 6.5 6.5-6.5" />
  </svg>
);

export const IconArrowUp = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 19.5V5" />
    <path d="m5.5 11.5 6.5-6.5 6.5 6.5" />
  </svg>
);

export const IconCalendar = (p: IconProps) => (
  <svg {...base(p)}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
    <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
    <path d="M8 13h2M14 13h2M8 16.5h2M14 16.5h2" />
  </svg>
);

export const IconChart = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 20h16" />
    <path d="M7 20v-6M12 20V7M17 20v-9" />
  </svg>
);

export const IconUser = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.8 20.2c.7-3.6 3.6-5.7 7.2-5.7s6.5 2.1 7.2 5.7" />
  </svg>
);

export const IconPlay = (p: IconProps) => (
  <svg {...base(p)} fill="currentColor" stroke="none">
    <path d="M8 5.5v13l11-6.5-11-6.5Z" />
  </svg>
);

export const IconPause = (p: IconProps) => (
  <svg {...base(p)} fill="currentColor" stroke="none">
    <rect x="6" y="5" width="4.5" height="14" rx="1" />
    <rect x="13.5" y="5" width="4.5" height="14" rx="1" />
  </svg>
);

export const IconSkip = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M6 5.5v13l10-6.5-10-6.5Z" fill="currentColor" stroke="none" />
    <path d="M18.5 5v14" />
  </svg>
);

export const IconClose = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const IconChevronLeft = (p: IconProps) => (
  <svg {...base({ ...p, className: 'icon-dir' })}>
    <path d="M14.5 5 8 12l6.5 7" />
  </svg>
);

export const IconChevronRight = (p: IconProps) => (
  <svg {...base({ ...p, className: 'icon-dir' })}>
    <path d="M9.5 5 16 12l-6.5 7" />
  </svg>
);

export const IconArrowRight = (p: IconProps) => (
  <svg {...base({ ...p, className: 'icon-dir' })}>
    <path d="M4 12h15M13.5 6.5 20 12l-6.5 5.5" />
  </svg>
);

export const IconSearch = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 4.5 4.5" />
  </svg>
);

export const IconChat = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M20 11.5a7 7 0 0 1-7 7H9l-4.5 3.2V11.5a7 7 0 0 1 7-7H13a7 7 0 0 1 7 7Z" />
    <path d="M8.5 12h7" />
  </svg>
);

export const IconFlame = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 3.5c3 4 5.5 6.1 5.5 9.6a5.5 5.5 0 0 1-11 0c0-1.6.5-3 1.5-4.4.4 1.4 1.1 2.2 2.2 2.7C10.4 9 11.5 6.3 12 3.5Z" />
  </svg>
);

export const IconMic = (p: IconProps) => (
  <svg {...base(p)}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
  </svg>
);

export const IconTimer = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="12" cy="13" r="7.5" />
    <path d="M12 9.5V13l2.5 1.8M9.5 2.5h5M12 2.5v3" />
  </svg>
);

export const IconBag = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M9 6.5h6l1.5 3.5v9.5a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5V10L9 6.5Z" />
    <path d="M9 6.5V4h6v2.5M7.5 12h9M7.5 16h9" />
  </svg>
);

export const IconBolt = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8Z" />
  </svg>
);

export const IconDumbbell = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3 9.5v5M6 7.5v9M18 7.5v9M21 9.5v5M6 12h12" />
  </svg>
);

export const IconBook = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 5.5A2 2 0 0 1 6 3.5h13v15.8H6a2 2 0 0 0-2 2V5.5Z" />
    <path d="M4 19.5a2 2 0 0 1 2-2h13M8 7.5h7M8 11h5" />
  </svg>
);

export const IconCheck = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="m4.5 12.5 5 5L20 6.5" />
  </svg>
);

export const IconPlus = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconMinus = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M5 12h14" />
  </svg>
);

export const IconShuffle = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 6.5h3.5c4.5 0 4.5 11 9 11H20" />
    <path d="M17 3.5l3 3-3 3M4 17.5h3.5c1.5 0 2.6-1.2 3.6-2.9" />
    <path d="M17 14.5l3 3-3 3" />
  </svg>
);

export const IconSound = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4v-5Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
);

export const IconSparkle = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8L12 3.5Z" />
    <path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
  </svg>
);

export const IconTarget = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
  </svg>
);

export const IconCamera = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 8.5h3l1.6-2h6.8l1.6 2h3v10.5H4V8.5Z" />
    <circle cx="12" cy="13.5" r="3.6" />
  </svg>
);

export const IconShield = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 3.2 19 6v6c0 4.2-2.8 7.2-7 8.8-4.2-1.6-7-4.6-7-8.8V6l7-2.8Z" />
    <path d="m9 11.8 2.1 2.2L15.4 9.5" />
  </svg>
);

export const IconTrash = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4.5 6.5h15M9.5 6.5V4.2h5v2.3" />
    <path d="M6.5 6.5 7.6 20h8.8l1.1-13.5" />
    <path d="M10.2 10.5v6M13.8 10.5v6" />
  </svg>
);

export const IconUsers = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="9.5" cy="8.5" r="3.2" />
    <path d="M3.5 20c.6-3.3 3-5.1 6-5.1s5.4 1.8 6 5.1" />
    <path d="M16 5.6a3.2 3.2 0 0 1 0 6.2M17.5 15.2c2.1.5 3.4 2.1 3.8 4.8" />
  </svg>
);

export const IconSend = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 4.5 20 12 4 19.5l2.2-6.1L14 12l-7.8-1.4L4 4.5Z" />
  </svg>
);

export const IconQr = (p: IconProps) => (
  <svg {...base(p)}>
    <rect x="3.5" y="3.5" width="6" height="6" rx="1" />
    <rect x="14.5" y="3.5" width="6" height="6" rx="1" />
    <rect x="3.5" y="14.5" width="6" height="6" rx="1" />
    <path d="M14.5 14.5h2.5v2.5h-2.5zM19 14.5h1.5M14.5 19H19M20.5 17v3.5" />
  </svg>
);

export const IconBell = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4.1 1.4 5.5 1.4 5.5H5.1s1.4-1.4 1.4-5.5Z" />
    <path d="M9.7 18.2a2.5 2.5 0 0 0 4.6 0" />
  </svg>
);

export const IconEdit = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 20h4.2L19.4 8.8a2.1 2.1 0 0 0 0-3l-1.2-1.2a2.1 2.1 0 0 0-3 0L4 15.8V20Z" />
    <path d="m13.8 5.8 4.4 4.4" />
  </svg>
);

export const IconMobility = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="12" cy="5" r="2" />
    <path d="M12 8v6M12 14l-3.5 6M12 14l3.5 6M6 10l6-1.5 6 1.5" />
  </svg>
);
