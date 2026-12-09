"use client";

import Link from "next/link";
import { WAITLIST_EMAIL_MAX_LENGTH } from "@repo/validation";
import { useId, useRef, useState } from "react";
import {
  captureLandingCta,
  captureWaitlistJoined,
} from "../../lib/posthog/client";
import type { LandingCtaSurface } from "../../lib/posthog/events";
import { ROUTES } from "../../lib/site";
import {
  JOIN_ERRORS,
  joinWaitlist,
  storeWaitlistToken,
  type JoinResult,
} from "../../lib/waitlist";

type State =
  | { step: "idle" }
  | { step: "sending" }
  | { step: "done"; stored: boolean }
  | { step: "error"; reason: Exclude<JoinResult, { ok: true }>["reason"] };

/**
 * One email field and "Join the waitlist" (Paul, 2026-12-02: chapters only,
 * one field, school and chapter come after). The button stays grey until
 * something is typed. Once the API has the email, the field turns into
 * "You are on the list." with the way on to the details step.
 */
export function WaitlistForm({
  surface,
  full = false,
  onJoined,
}: {
  surface: LandingCtaSurface;
  /** Stretch to the width it is given (the phone layout and narrow columns). */
  full?: boolean;
  /**
   * For the Joined page, which already is the next step: it takes the new
   * sign-up in place instead of this form's "You are on the list." line.
   */
  onJoined?: (token: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>({ step: "idle" });
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const empty = email.trim() === "";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.step === "sending") return;
    if (empty) {
      input.current?.focus();
      return;
    }
    setState({ step: "sending" });
    const result = await joinWaitlist(email);
    if (result.ok) {
      const stored = storeWaitlistToken(result.token);
      captureWaitlistJoined(surface);
      if (onJoined && stored) {
        onJoined(result.token);
        return;
      }
      setState({ step: "done", stored });
      return;
    }
    setState({ step: "error", reason: result.reason });
    input.current?.focus();
  }

  const className = full ? "wl full" : "wl";

  if (state.step === "done") {
    return (
      <div className={className} role="status">
        <span className="wb">
          <span className="ok" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="13"
              height="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          You are on the list.
          {state.stored ? (
            <Link
              className="act"
              href={ROUTES.joined}
              onClick={() => captureLandingCta("add-chapter", surface)}
            >
              Add your chapter
            </Link>
          ) : null}
        </span>
      </div>
    );
  }

  const error = state.step === "error" ? JOIN_ERRORS[state.reason] : null;
  return (
    <form className={className} onSubmit={submit} noValidate>
      <span className="wa">
        <input
          ref={input}
          type="email"
          name="email"
          placeholder="Your email"
          aria-label="Your email"
          autoComplete="email"
          inputMode="email"
          maxLength={WAITLIST_EMAIL_MAX_LENGTH}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (state.step === "error") setState({ step: "idle" });
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <button
          className="act"
          type="submit"
          aria-disabled={empty || state.step === "sending" ? true : undefined}
        >
          Join the waitlist
        </button>
      </span>
      {error ? (
        <p className="err" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
