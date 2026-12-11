import { StatusMark } from "./status-mark.js";

/** One press as the tray shows it (kit/press.tsx keeps them). */
export interface Toast {
  id: number;
  key: string;
  label: string;
  state: "sending" | "sent" | "failed";
  words: string | null;
  /** False when a refusal's Retry could not help. */
  retry: boolean;
}

/**
 * The toast tray, bottom right (#7647): one small line per press. Sending while it is on its way, Sent when it is done
 * (it fades), Not sent with why, Retry and Dismiss when it was refused or ran out of time (it stays until dismissed).
 * A log, read out politely, so a screen reader hears how each press ended without losing its place.
 */
export function Toasts({ toasts, onRetry, onDismiss }: { toasts: readonly Toast[]; onRetry: (id: number) => void; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" role="log" aria-live="polite" aria-label="Presses">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.state}`} data-key={toast.key}>
          {/* The line says the same in words, so the mark is not read out twice. */}
          <span aria-hidden="true">
            <StatusMark symbol={toast.state === "sending" ? "run" : toast.state === "sent" ? "ok" : "bad"} word={toast.state === "sending" ? "Sending" : toast.state === "sent" ? "Sent" : "Not sent"} />
          </span>
          <span className="tsb">
            <span className="tst el">
              {toast.state === "sending" ? "Sending" : toast.state === "sent" ? "Sent" : "Not sent"}: {toast.label}
            </span>
            {toast.words ? <span className="mt">{toast.words}</span> : null}
          </span>
          {toast.state === "failed" ? (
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
