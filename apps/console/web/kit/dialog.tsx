import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { Icon } from "./icon.js";

/**
 * A dialog over a page (#7405): Starting agents' setup, Replace and Remove, and Health's key dialogs. Esc, ✕ and the
 * page's own Cancel each close it, back to the page under it; with something `unsaved` typed, each asks first. The title names what it acts on, so it wraps where it
 * does not fit and is never cut short. The page under it takes no click while it is open.
 */
export function Dialog({ title, onClose, unsaved = null, children }: { title: string; onClose: () => void; unsaved?: string | null; children: ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);
  const [ready, setReady] = useState(false);
  // Capture the trigger before child autoFocus runs during commit so focus returns to it on close.
  const [prior] = useState<HTMLElement | null>(() => (typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  // Something typed that is kept nowhere (a token Claude shows once) asks before the dialog closes, and the browser asks before the page is left.
  const leave = (): boolean => {
    if (unsaved && !window.confirm(unsaved)) return false;
    onClose();
    return true;
  };
  // Esc, cancel, and native close use the newest `leave` without reopening the modal on every render.
  const closeRef = useRef(leave);
  useEffect(() => {
    closeRef.current = leave;
  });
  useEffect(() => {
    if (!unsaved) return;
    const asking = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", asking);
    return () => window.removeEventListener("beforeunload", asking);
  }, [unsaved]);
  useLayoutEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.focus();
    setReady(true);
    let unmounting = false;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeRef.current();
    };
    const onCancel = (event: Event) => {
      if (!event.cancelable) return;
      event.preventDefault();
      closeRef.current();
    };
    const onNativeClose = () => {
      if (unmounting) return;
      if (!closeRef.current() && dialog.isConnected && !dialog.open) {
        dialog.showModal();
        if (!dialog.contains(document.activeElement)) dialog.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onNativeClose);
    return () => {
      unmounting = true;
      document.removeEventListener("keydown", onKeyDown);
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onNativeClose);
      if (dialog.open) dialog.close();
      if (prior && prior !== document.body && prior.isConnected) {
        prior.focus();
      } else {
        const fallback = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("h1") ?? document.querySelector<HTMLElement>("main");
        if (fallback) {
          if (!fallback.hasAttribute("tabindex")) fallback.tabIndex = -1;
          fallback.focus();
        }
      }
    };
  }, [prior]);
  const isBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    const dialog = box.current;
    if (!dialog || event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (rect.width === 0 && rect.height === 0) || event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  const onBackdropPointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    backdropDown.current = isBackdrop(event);
  };
  const onBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    const fromBackdrop = backdropDown.current;
    backdropDown.current = false;
    if (fromBackdrop && isBackdrop(event)) leave();
  };
  return (
    <dialog className="dlg" aria-labelledby={id} ref={box} tabIndex={-1} onPointerDown={onBackdropPointerDown} onClick={onBackdropClick}>
      <div className="dlh">
        <h2 id={id}>{title}</h2>
        <button type="button" className="ib" aria-label="Close" title="Close" onClick={leave}>
          <Icon name="close" />
        </button>
      </div>
      {ready ? children : null}
    </dialog>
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
