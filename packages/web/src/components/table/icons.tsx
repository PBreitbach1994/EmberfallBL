// Small line icons for the table's rail. Drawn in currentColor so they follow the theme.
import type { ReactNode } from "react";

const S = ({ children, size = 22 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const ICONS: Record<string, (p: { size?: number }) => JSX.Element> = {
  world: (p) => <S {...p}><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></S>,
  town: (p) => <S {...p}><path d="M3 21h18M5 21V11l4-3 4 3v10M13 21v-7l4-3 3 2v8" /><path d="M8 21v-4h2v4" /></S>,
  party: (p) => <S {...p}><circle cx="8" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M13.5 20c.3-2.4 1.8-4 3.5-4 2 0 3.5 1.6 3.5 4" /></S>,
  journal: (p) => <S {...p}><path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z" /><path d="M5 17a3 3 0 013-3h11M9 8h6M9 11h4" /></S>,
  shop: (p) => <S {...p}><path d="M12 3c2 3 4 4.5 4 7.5a4 4 0 01-8 0C8 7.5 10 6 12 3z" /><path d="M10 20h4M12 14.5V20" /></S>,
  campaign: (p) => <S {...p}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></S>,
  workshop: (p) => <S {...p}><path d="M14 4l6 6-9 9H5v-6z" /><path d="M12 6l6 6" /></S>,
  admin: (p) => <S {...p}><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></S>,
  back: (p) => <S {...p}><path d="M15 5l-7 7 7 7" /></S>,
  close: (p) => <S {...p}><path d="M6 6l12 12M18 6L6 18" /></S>,
  plus: (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>,
  minus: (p) => <S {...p}><path d="M5 12h14" /></S>,
  center: (p) => <S {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></S>,
  sword: (p) => <S {...p}><path d="M14 4h6v6L9 21l-3-3z" /><path d="M5 14l5 5M3 21l3-3" /></S>,
  scroll: (p) => <S {...p}><path d="M7 4h10a2 2 0 012 2v11a3 3 0 01-3 3H7" /><path d="M7 4a2 2 0 00-2 2v1h4M7 4a2 2 0 012 2v12a2 2 0 11-4 0" /></S>,
};

export function Icon({ name, size }: { name: keyof typeof ICONS | string; size?: number }) {
  const C = ICONS[name];
  return C ? <C size={size} /> : null;
}
