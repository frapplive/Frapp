"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MEMBERS_PAGE_WORDS } from "@repo/hooks";
import { useNetwork } from "@/lib/providers/network-provider";
import { cn } from "../ui/cn";
import { Field, TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { LinkButton } from "../ui/section-header";
import { toast } from "../ui/toast";

/**
 * The pieces Members and invites' views share on web (3F6, #7448): the back
 * link above a view, a row's chevron, a list row's name that opens it, and
 * a name field that saves as it is left. The phone's are
 * `apps/mobile/frapp/settings/members-parts.tsx`.
 */

/** "Back" to the list or page a view opened from, as Chat's Blocked members has. */
export function BackLink({
  to,
  onBack,
}: {
  /** Where it goes: "Members and invites", "Member fields". */
  to: string;
  onBack: () => void;
}) {
  return (
    <div className="fr:mb-2">
      <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
        <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
        {to}
      </LinkButton>
    </div>
  );
}

/** A row that opens a page or a list draws this at its trailing edge. */
export const opens = (
  <ChevronRight
    aria-hidden="true"
    className="fr:size-icon-small fr:text-text-faint"
  />
);

/**
 * A reorderable row's name, which opens its thing: the whole name takes the
 * press, as a settings row's does, while the grip beside it drags.
 */
export function OpenName({
  name,
  onOpen,
}: {
  name: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "fr:w-full fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-body fr:text-text fr:hover:underline",
        FOCUS_CLASS,
      )}
    >
      {name}
    </button>
  );
}

/** Says a change can't be made offline, and is true when it can't. */
export function useRefuseOffline(): () => boolean {
  const { isOffline } = useNetwork();
  return () => {
    if (isOffline) toast({ line: MEMBERS_PAGE_WORDS.offline });
    return isOffline;
  };
}

/**
 * A name that saves as it is left (rulebook § 9): Enter or leaving the
 * field saves it, Escape puts the saved name back, and a blank name is
 * never sent. A change saved elsewhere shows while the field isn't being
 * edited.
 */
export function SavedNameField({
  label,
  value,
  maxLength,
  disabled = false,
  onSave,
}: {
  label: string;
  value: string;
  maxLength?: number;
  disabled?: boolean;
  onSave: (next: string) => void;
}) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  const commit = () => {
    const next = text.trim();
    if (!next) {
      setText(value);
      return;
    }
    if (next !== value) onSave(next);
  };
  return (
    <Field label={label}>
      <TextField
        value={text}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            setText(value);
          }
        }}
      />
    </Field>
  );
}

/** A view's muted line under its group. */
export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}
