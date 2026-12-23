"use client";

import { createContext, useContext } from "react";
import { useGateOpen } from "./kept-gate";

/**
 * What a device keeps of the shell between visits, so a return visit draws
 * the member's own app while the access check is still out (#8691): the kept
 * rows as both apps offer them to what draws. Which reads are kept, and how
 * much of each: `kept-shell-parts.ts`. What may be kept, and why the rest
 * isn't: `spec/ui/resilience/caching.md` § Shell cache.
 *
 * Read, never seeded: nothing here goes into the query cache, so nothing that
 * decides (the gate, a redirect, an editor) can act on a kept answer.
 */

export type KeptShellPartName =
  | "roster"
  | "permissions"
  | "chapter"
  | "events"
  | "roles"
  | "alumni"
  | "categories"
  | "arrangement";

/**
 * The row that says the gate opened the app for this member and chapter, the
 * last time it was asked. Written by the gate, never from a read.
 */
export const KEPT_OPEN_PART = "open";

/** The chapter as the shell draws it. Nothing about billing. */
export type KeptChapter = {
  name: string;
  logo_url?: string | null;
  branding?: Record<string, unknown> | null;
  theme_palette?: Record<string, unknown> | null;
  enabled_modules?: Record<string, boolean> | null;
  kind?: unknown;
  /** A council's recruitment model; `null` for a chapter. */
  recruitment_model?: unknown;
};

/** A channel category as the channel list heads its sections. */
export type KeptCategory = { id: string; name: string; display_order: number };

/** The member's own arrangement of the channel list. */
export type KeptArrangement = {
  pinned_channel_ids: string[];
  collapsed_sections: string[];
  unread_only: boolean;
  hide_muted: boolean;
};

/** The kept rows of one member and chapter, for drawing only. */
export interface KeptShell {
  /** The gate opened the app here last time. */
  open: boolean;
  /** The member's own `users.id`, name and photo. */
  me: KeptMe | null;
  permissions: readonly string[] | null;
  chapter: KeptChapter | null;
  events: readonly unknown[] | null;
  roleIds: readonly string[] | null;
  alumniRoleId: string | null;
  categories: readonly KeptCategory[] | null;
  arrangement: KeptArrangement | null;
}

export interface KeptMe {
  id: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

/** The kept rows by part, as each app's storage read them back. */
export function keptShellFrom(
  row: (part: KeptShellPartName | typeof KEPT_OPEN_PART) => unknown,
  me: KeptMe | null,
): KeptShell {
  const list = (value: unknown) =>
    Array.isArray(value) ? (value as unknown[]) : null;
  return {
    open: row(KEPT_OPEN_PART) === true,
    me,
    permissions: list(row("permissions")) as readonly string[] | null,
    chapter: (row("chapter") as KeptChapter | undefined) ?? null,
    events: list(row("events")),
    roleIds: list(row("roles")) as readonly string[] | null,
    alumniRoleId: (row("alumni") as string | null | undefined) ?? null,
    categories: list(row("categories")) as readonly KeptCategory[] | null,
    arrangement: (row("arrangement") as KeptArrangement | undefined) ?? null,
  };
}

const KeptShellContext = createContext<KeptShell | null>(null);

/** Offers a device's kept rows to what draws from them. */
export const KeptShellContextProvider = KeptShellContext.Provider;

/**
 * What this device kept for the signed-in member's chapter, or null. For
 * drawing only, and only while the live read is out: a caller shows it in
 * place of a skeleton and drops it by `useWhileOut`.
 */
export function useKeptShell(): KeptShell | null {
  return useContext(KeptShellContext);
}

/**
 * `kept` while `query` is still out, and nothing once it answered or failed.
 * While the gate still draws the app from its saved copy, a failed read is
 * still out: the gate says the failure and asks again, and the rows stay.
 */
export function useWhileOut<T>(
  query: { data: unknown; isError: boolean },
  kept: T | null | undefined,
): T | undefined {
  const gateOpen = useGateOpen();
  return query.data === undefined && !(query.isError && gateOpen)
    ? (kept ?? undefined)
    : undefined;
}
