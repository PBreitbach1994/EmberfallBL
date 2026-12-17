// A panel that slides in from the right edge of the table (a bottom sheet on phones).
import { useEffect, type ReactNode } from "react";
import { Icon } from "./icons";

export function Drawer({ title, kicker, onClose, children, footer, wide }: { title: ReactNode; kicker?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
  return (
    <aside className={`drawer ${wide ? "wide" : ""}`} role="dialog" aria-label={typeof title === "string" ? title : undefined}>
      <header className="drawer-head">
        <div>
          {kicker && <div className="drawer-kicker">{kicker}</div>}
          <h2>{title}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </header>
      <div className="drawer-body">{children}</div>
      {footer && <footer className="drawer-foot">{footer}</footer>}
    </aside>
  );
}
