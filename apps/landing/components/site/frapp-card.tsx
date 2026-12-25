"use client";

import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { Crest } from "./crest";

/**
 * A Frapp Intelligence card: gold glass, and what Frapp did. Its buttons
 * answer the way the app's do (Add becomes Added), and change nothing else.
 */
export function FrappCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="fi">
      <div className="fh">
        <Crest />
        <span>{title}</span>
      </div>
      {children}
    </div>
  );
}

/**
 * A demo button that flips to its done word once pressed. Both words sit in
 * the same cell, the idle one hidden, so the button is as wide as the longer
 * word from the start and nothing beside it moves when it flips.
 */
export function FlipButton({
  label,
  done,
  onFlip,
}: {
  label: string;
  done: string;
  onFlip?: () => void;
}) {
  const [on, setOn] = useState(false);
  return (
    <button
      type="button"
      className={on ? "pb yes" : "pb"}
      aria-disabled={on ? true : undefined}
      onClick={() => {
        if (on) return;
        captureLandingCta("try-card", "scene");
        setOn(true);
        onFlip?.();
      }}
    >
      <span className={on ? "pw off" : "pw"}>{label}</span>
      <span className={on ? "pw" : "pw off"}>{done}</span>
    </button>
  );
}
