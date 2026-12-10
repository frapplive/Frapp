import { useEffect, useId, useRef, type ReactNode } from "react";

import { Icon } from "./icon.js";

/**
 * A dialog over a page (#7405): Starting agents' setup, Replace and Remove, and Health's key dialogs. Esc, ✕ and the
 * page's own Cancel each close it, back to the page under it; with something `unsaved` typed, each asks first. The title names what it acts on, so it wraps where it
 * does not fit and is never cut short. The page under it takes no click while it is open.
 */
export function Dialog({ title, onClose, unsaved = null, children }: { title: string; onClose: () => void; unsaved?: string | null; children: ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  // Something typed that is kept nowhere (a token Claude shows once) asks before the dialog closes, and the browser asks before the page is left.
  const leave = () => {
    if (!unsaved || window.confirm(unsaved)) onClose();
  };
  // Esc closes with the newest `leave`, without listening again on every draw.
  const close = useRef(leave);
  useEffect(() => {
    close.current = leave;
  });
  useEffect(() => {
    if (!unsaved) return;
    const asking = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", asking);
    return () => window.removeEventListener("beforeunload", asking);
  }, [unsaved]);
  useEffect(() => {
    // The dialog takes the focus, unless a field in it asked for it (autoFocus).
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);
  return (
    <>
      <div className="scrim" aria-hidden="true" onClick={leave} />
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby={id} ref={box} tabIndex={-1}>
        <div className="dlh">
          <h2 id={id}>{title}</h2>
          <button type="button" className="ib" aria-label="Close" title="Close" onClick={leave}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

/** A dialog's body, which scrolls when it is taller than the screen. */
export const DialogBody = ({ children }: { children: ReactNode }) => <div className="dbd">{children}</div>;

/** A dialog's foot: what it says (`said`, such as how a key is kept), then its buttons, the main one last. */
export const DialogFoot = ({ said, children }: { said?: string; children: ReactNode }) => (
  <div className="dft">
    {said ? <span className="fx dfs">{said}</span> : <span className="fx" />}
    {children}
  </div>
);

/** Why a press in a dialog was not done, said in place. */
export const Refusal = ({ problem }: { problem: string | null }) =>
  problem ? (
    <p className="dsay bad" role="alert">
      {problem}
    </p>
  ) : null;
