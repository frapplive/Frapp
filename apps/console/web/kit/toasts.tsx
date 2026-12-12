import { StatusMark } from "./status-mark.js";

/** One press as the tray shows it (kit/press.tsx keeps them). */
export interface Toast {
  id: number;
  key: string;
  label: string;
  /** Sent (it fades), sent but not confirmed (it stays, with no Retry: it may have been done), or not sent. */
  state: "sent" | "unconfirmed" | "failed";
  words: string | null;
  /** False when a refusal's Retry could not help. */
  retry: boolean;
}

const WORD: Record<Toast["state"], string> = { sent: "Sent", unconfirmed: "Sent", failed: "Not sent" };
const SYMBOL = { sent: "ok", unconfirmed: "wt", failed: "bad" } as const;

/**
 * The toast tray, bottom right (#7647): one small line per press. Sent the moment it is pressed (it fades: every press is
 * optimistic, #7787), Not sent with why, Retry and Dismiss once the console confirms it failed, and a neutral Sent line
 * with Dismiss when the console could not confirm how it ended (both stay until dismissed).
 * A log, read out politely, so a screen reader hears how each press ended without losing its place.
 */
export function Toasts({ toasts, onRetry, onDismiss }: { toasts: readonly Toast[]; onRetry: (id: number) => void; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" role="log" aria-live="polite" aria-label="Presses">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.state}`} data-key={toast.key}>
          {/* The line says the same in words, so the mark is not read out twice. */}
          <span aria-hidden="true">
            <StatusMark symbol={SYMBOL[toast.state]} word={WORD[toast.state]} />
          </span>
          <span className="tsb">
            <span className="tst el">
              {WORD[toast.state]}: {toast.label}
            </span>
            {toast.words ? <span className="mt">{toast.words}</span> : null}
          </span>
          {toast.state !== "sent" ? (
            <span className="tsa">
              {toast.retry ? (
                <button type="button" className="btn gh" onClick={() => onRetry(toast.id)} aria-label={`Retry: ${toast.label}`}>
                  Retry
                </button>
              ) : null}
              <button type="button" className="btn gh" onClick={() => onDismiss(toast.id)} aria-label={`Dismiss: ${toast.label}`}>
                Dismiss
              </button>
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
