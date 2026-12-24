import { captureUiEvent } from "@repo/observability/identified-posthog";
import type { LinkReading } from "./system-link";

/** A web link the system opened the app with, waiting to be recorded. */
export interface OpenedLink {
  page: string;
  opened: LinkReading;
  /** Whether the link started the app. */
  cold: boolean;
}

/**
 * The web links that opened the app and aren't recorded yet
 * (`app-link-opened`, #6050).
 *
 * The router reads a link before the first screen draws, and nothing may be
 * recorded until the chapter's analytics answer is in, which takes a sign-in
 * and a read. So a link waits here, and `AnalyticsProvider` settles it once
 * that answer is known. In memory only: a link opened by an app that is killed
 * before then goes unrecorded.
 */
let waiting: readonly OpenedLink[] = [];
const listeners = new Set<() => void>();

/** At most this many wait: someone signed out can open link after link. */
const MOST_WAITING = 20;

/** Keep a link the system opened the app with until it may be recorded. */
export function noteLinkOpened(link: OpenedLink): void {
  waiting = [...waiting, link].slice(-MOST_WAITING);
  for (const listener of listeners) listener();
}

export function subscribeOpenedLinks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The links waiting: a new list each time one is added or they are settled. */
export function openedLinksWaiting(): readonly OpenedLink[] {
  return waiting;
}

/**
 * Record every link waiting, or drop them when the chapter is opted out, so a
 * later switch to a chapter that isn't can't send what this one refused.
 */
export function settleOpenedLinks(optedOut: boolean): void {
  if (waiting.length === 0) return;
  const links = waiting;
  waiting = [];
  if (optedOut) return;
  for (const { page, opened, cold } of links) {
    captureUiEvent("app-link-opened", { page, opened, cold });
  }
}
