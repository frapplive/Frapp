"use client";

import {
  WAITLIST_ORGANIZATION_MAX_LENGTH,
  WAITLIST_SCHOOL_MAX_LENGTH,
} from "@repo/validation";
import { useId, useState, useSyncExternalStore } from "react";
import { readWaitlistToken, saveWaitlistDetails } from "../../lib/waitlist";
import { ShareButton } from "../site/share-button";
import { WaitlistForm } from "../site/waitlist-form";

type Save = "idle" | "saving" | "saved" | "expired" | "failed";

const SAVE_ERRORS: Record<"expired" | "failed", string> = {
  expired:
    "This browser no longer holds your sign-up. Join again to add your chapter.",
  failed: "That didn't save. Try again.",
};

function Check({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * The page after "Join the waitlist". The sign-up's token lives only in this
 * browser (`lib/waitlist.ts`), so a visitor who lands here without one (a
 * shared link, another browser, storage off) gets the email field instead of
 * a details form that could never save.
 */
/** Another tab joining or clearing storage updates this one. */
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function JoinedSteps() {
  // `undefined` on the server, so the server render and hydration agree.
  const stored = useSyncExternalStore(
    subscribe,
    readWaitlistToken,
    () => undefined,
  );
  // A sign-up made on this page (no storage event fires in the same tab).
  const [fresh, setToken] = useState<string | null>(null);
  const token = fresh ?? stored;

  if (token === undefined)
    return <div className="joined-wait" aria-hidden="true" />;
  if (token === null) return <NotJoined onJoined={setToken} />;
  // Keyed so a fresh sign-up (after an expired one) starts a clean form.
  return <Joined key={token} token={token} onJoined={setToken} />;
}

function NotJoined({ onJoined }: { onJoined: (token: string) => void }) {
  return (
    <section className="wrap joined-head" aria-labelledby="joined-title">
      <h1 className="d" id="joined-title">
        Join the waitlist.
      </h1>
      <p>We will email you when your chapter can start.</p>
      <div className="joined-form">
        <WaitlistForm surface="joined" full onJoined={onJoined} />
      </div>
    </section>
  );
}

function Joined({
  token,
  onJoined,
}: {
  token: string;
  onJoined: (token: string) => void;
}) {
  const [school, setSchool] = useState("");
  const [organization, setOrganization] = useState("");
  const [save, setSave] = useState<Save>("idle");
  const errorId = useId();
  const empty = school.trim() === "" && organization.trim() === "";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (empty || save === "saving") return;
    setSave("saving");
    setSave(await saveWaitlistDetails(token, { school, organization }));
  }

  function edit(set: (value: string) => void) {
    return (event: React.ChangeEvent<HTMLInputElement>) => {
      set(event.target.value);
      if (save !== "saving") setSave("idle");
    };
  }

  const error =
    save === "expired" || save === "failed" ? SAVE_ERRORS[save] : null;
  return (
    <>
      <section className="wrap joined-head" aria-labelledby="joined-title">
        <span className="bigok">
          <Check size={24} />
        </span>
        <h1 className="d" id="joined-title">
          You are on the list.
        </h1>
        <p>We will email you when your chapter can start.</p>
      </section>

      <section className="wrap joined-cards">
        <div className="glass jf">
          <h2 className="d" id="joined-chapter">
            Add your chapter.
          </h2>
          {/*
           * The rejoin form below sits outside this one: a form inside a form
           * would send its submit through this one's handler too.
           */}
          <form
            className="jf-fields"
            onSubmit={submit}
            noValidate
            aria-labelledby="joined-chapter"
          >
            <label className="fld">
              <span>School</span>
              <input
                type="text"
                name="school"
                placeholder="Your school"
                autoComplete="organization"
                maxLength={WAITLIST_SCHOOL_MAX_LENGTH}
                value={school}
                onChange={edit(setSchool)}
              />
            </label>
            <label className="fld">
              <span>Chapter or organization</span>
              <input
                type="text"
                name="organization"
                placeholder="Its name"
                autoComplete="off"
                maxLength={WAITLIST_ORGANIZATION_MAX_LENGTH}
                value={organization}
                onChange={edit(setOrganization)}
              />
            </label>
            <button
              className="act"
              type="submit"
              aria-disabled={empty || save === "saving" ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            >
              {save === "saved" ? (
                <>
                  <Check size={15} />
                  Saved
                </>
              ) : (
                "Save"
              )}
            </button>
            {error ? (
              <p className="err" id={errorId} role="alert">
                {error}
              </p>
            ) : null}
          </form>
          {save === "expired" ? (
            <div className="joined-form">
              <WaitlistForm surface="joined" full onJoined={onJoined} />
            </div>
          ) : null}
        </div>
        <div className="glass">
          <h2 className="d">Bring your exec board.</h2>
          <p>Send Frapp to the people who run your chapter.</p>
          <ShareButton surface="joined" />
        </div>
      </section>
    </>
  );
}
