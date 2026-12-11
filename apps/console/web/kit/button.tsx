import type { ReactNode } from "react";

import { Link } from "../link.js";

interface ButtonProps {
  /** What pressing it does, or where it lands: "Sign out", "Open the queue". Never "OK" or "Go". */
  children: ReactNode;
  onPress?: () => void;
  /** The quieter, outlined look, for the second thing to do. */
  quiet?: boolean;
  type?: "button" | "submit";
  disabled?: boolean;
  /** Its name for a screen reader when the same words are on many rows: the words, then which row. */
  label?: string;
  /** Its own press is on its way (kit/press.tsx): it keeps its words, looks quieter, and ignores another press. Nothing else waits. */
  pending?: boolean;
}

/** A button that does something on this page. Its label names what. */
export function Button({ children, onPress, quiet = false, type = "button", disabled = false, label, pending = false }: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn${quiet ? " gh" : ""}${pending ? " pend" : ""}`}
      onClick={(event) => {
        if (pending) event.preventDefault();
        else onPress?.();
      }}
      disabled={disabled}
      aria-busy={pending || undefined}
      aria-label={label}
    >
      {children}
    </button>
  );
}

/** A button that goes somewhere. Its label names where, and it carries the new-tab symbol when that is off the console (link.tsx). */
export function LinkButton({ to, children, quiet = false, state }: { to: string; children: ReactNode; quiet?: boolean; state?: unknown }) {
  return (
    <Link to={to} className={`btn${quiet ? " gh" : ""}`} state={state}>
      {children}
    </Link>
  );
}
