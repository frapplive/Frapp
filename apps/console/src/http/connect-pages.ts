/**
 * Connecting Sentry and PostHog from Health (#7072, src/connections.ts): a
 * line for each under This console, with Connect, Replace and Disconnect for
 * the owner, and the three-step dialog that opens over Health: make a key,
 * paste it, test it. A pasted key never comes back in a page.
 */

import { NO_SEAL_KEY, POSTHOG_HOSTS, PROVIDER_NAME, type ConnectionStatus, type Provider } from "../connections.js";
import { SENTRY_ORG, SENTRY_PROJECTS } from "../sentry.js";
import type { Session } from "../sessions.js";
import { agoInline, escapeHtml, icon, post, status } from "./pages.js";

export const CONNECT_PATH = "/health/connect";
export const TEST_PATH = "/health/connect/test";
export const DISCONNECT_PATH = "/health/disconnect";

const STEPS = ["Make a key", "Paste it", "Test"] as const;
export type ConnectStep = 1 | 2 | 3;
export const isConnectStep = (value: number): value is ConnectStep => value === 1 || value === 2 || value === 3;
export const connectHref = (provider: Provider, step?: ConnectStep) => `${CONNECT_PATH}?${new URLSearchParams({ provider, ...(step ? { step: String(step) } : {}) }).toString()}`;
export const disconnectHref = (provider: Provider) => `${DISCONNECT_PATH}?${new URLSearchParams({ provider }).toString()}`;

/** Where each provider's key is made, and what it needs. */
const MAKE: Record<Provider, { where: string; href: string; press: string; scopes: readonly string[]; then: string }> = {
  sentry: {
    where: `${SENTRY_ORG}.sentry.io`,
    href: `https://${SENTRY_ORG}.sentry.io/settings/developer-settings/new-internal/`,
    press: "Create a new internal integration",
    scopes: ["Issue & Event: Read", "Project: Read", "Organization: Read"],
    then: "For deliveries within seconds, also turn on the issue webhook with the address https://console.frapp.live/hooks/sentry and copy the Client Secret. Without it the console reads Sentry every minute.",
  },
  posthog: {
    where: "PostHog, Personal API keys",
    href: "https://us.posthog.com/settings/user-api-keys",
    press: "Create personal API key",
    scopes: ["project:read", "query:read"],
    then: "On the EU cloud, make it at eu.posthog.com instead. Copy the key: PostHog shows it once.",
  },
};

const refusal = (problem: string | undefined) => (problem ? `<p class="say" role="alert">${status("bad", "Not done")}<span>${escapeHtml(problem)}</span></p>` : "");
const KEPT = `<span class="fx sm fa">Kept sealed, sent only to the provider, never shown again</span>`;

/** A small dialog over Health, closed by going back to it. */
const dialog = (id: string, title: string, inner: string) =>
  `<div class="scrim" aria-hidden="true"></div>` +
  `<div class="dlg new su" role="dialog" aria-modal="true" aria-labelledby="${id}">` +
  `<div class="hd"><h2 id="${id}" class="fx">${escapeHtml(title)}</h2>` +
  `<a class="ib" href="/health" aria-label="Close" title="Close" data-esc>${icon("close")}</a></div>` +
  inner +
  `</div>`;

export interface ConnectData {
  provider: Provider;
  step: ConnectStep;
  /** What is stored now, if anything. */
  stored: ConnectionStatus | null;
  canStore: boolean;
  now: Date;
  /** Why the key was not kept. */
  problem?: string;
  /** What the newest test found, when it passed on this page. */
  found?: string;
}

/** Connecting one provider, as its own dialog over Health: one step a screen. */
export function connectDialog(session: Session, data: ConnectData): string {
  const { provider, step, stored } = data;
  const name = PROVIDER_NAME[provider];
  const make = MAKE[provider];
  const link = (at: ConnectStep) => escapeHtml(connectHref(provider, at));
  const done = (at: ConnectStep) => (stored ? stored.readable || at < 3 : at < step);
  const progress =
    `<ol class="stp" aria-label="Steps">` +
    STEPS.map((words, index) => {
      const at = (index + 1) as ConnectStep;
      const mark = done(at) && at !== step ? status("ok", "Done") : `<span class="n" aria-hidden="true">${at}</span>`;
      return `<li><a class="${at === step ? "on" : done(at) ? "dn" : ""}" href="${link(at)}"${at === step ? ' aria-current="step"' : ""}>${mark}<span class="el">${words}</span></a></li>`;
    }).join("") +
    `</ol>`;
  const back = step > 1 ? `<a class="btn gh" href="${link((step - 1) as ConnectStep)}">Back</a>` : "";
  const fact = (label: string, value: string, more = "") => `<dt>${label}</dt><dd><span>${value}</span>${more ? `<span class="fa">${more}</span>` : ""}</dd>`;
  const hidden = `<input type="hidden" name="provider" value="${provider}">`;

  let inner: string;
  if (step === 1) {
    inner =
      `<div class="dbd"><h3>Make a key in ${escapeHtml(name)}</h3><dl class="kv">` +
      fact("Open", `<a href="${escapeHtml(make.href)}" target="_blank" rel="noreferrer">${escapeHtml(make.where)}</a>`, "opens in a new tab") +
      fact("Press", escapeHtml(make.press)) +
      `</dl><div class="fg"><div class="lb">Permissions to give it, read only</div><div class="chips">${make.scopes.map((scope) => `<span class="chip">${escapeHtml(scope)}</span>`).join("")}</div></div>` +
      `<p class="note">${escapeHtml(make.then)}</p>` +
      `</div><div class="ft"><span class="fx"></span><a class="btn" href="${link(2)}">Next</a></div>`;
  } else if (step === 2) {
    const fields =
      `<div class="fd"><label class="lbl" for="key">${provider === "sentry" ? "Token" : "Personal API key"}</label>` +
      `<span class="fld"><input id="key" name="key" type="password" required maxlength="420" autocomplete="off" spellcheck="false" placeholder="${provider === "sentry" ? "64 letters and digits, or sntrys_…" : "phx_…"}" autofocus data-ask></span>` +
      (stored ? `<p class="note">The key ending …${escapeHtml(stored.hint)} is replaced only once this one passes its test.</p>` : "") +
      `</div>` +
      (provider === "sentry"
        ? `<div class="fd"><label class="lbl" for="extra">Client secret <span class="fa">optional</span></label>` +
          `<span class="fld"><input id="extra" name="extra" type="password" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Only with the webhook on"></span>` +
          `<p class="note">Checks Sentry's webhook deliveries. Leave it empty to read Sentry every minute instead.</p></div>`
        : `<div class="fd"><label class="lbl" for="host">Region</label>` +
          `<span class="fld"><select id="host" name="host">${POSTHOG_HOSTS.map((host) => `<option value="${host}"${stored?.host === host ? " selected" : ""}>${host.startsWith("us") ? "US cloud" : "EU cloud"} (${host})</option>`).join("")}</select></span></div>`);
    inner = post(
      session,
      CONNECT_PATH,
      hidden +
        `<div class="dbd"><h3>Paste the key</h3>` +
        (data.canStore ? "" : `<p class="say" role="alert">${status("wt", "Waiting")}<span>${NO_SEAL_KEY}</span></p>`) +
        fields +
        `<p class="note">The next step makes one read call to ${escapeHtml(name)} with it. Nothing is kept unless that call passes.</p>` +
        refusal(data.problem) +
        `</div><div class="ft">${KEPT}${back}` +
        `<button class="btn${data.canStore ? "" : " off"}" type="submit"${data.canStore ? "" : " disabled"}>Test and keep</button></div>`,
      " data-once",
    );
  } else {
    const result = data.problem
      ? refusal(data.problem)
      : stored && stored.readable
        ? `<div class="grp"><div class="r d">${status("ok", "Passed")}<span class="lb">${escapeHtml(name)}</span><span class="mu sm va">${escapeHtml(data.found ?? `Key …${stored.hint}`)}, tested ${escapeHtml(agoInline(stored.testedAt, data.now))}</span></div></div>`
        : stored
          ? `<p class="say" role="alert">${status("bad", "Unreadable")}<span>The stored key can no longer be read. Paste it again in step 2.</span></p>`
          : `<p class="say">${status("idle", "Not connected")}<span>No key is kept yet. Paste one in step 2.</span></p>`;
    const again = stored?.readable ? post(session, TEST_PATH, `${hidden}<button class="btn gh" type="submit">Test again</button>`, " data-once") : "";
    inner =
      `<div class="dbd"><h3>Test it</h3>${result}` +
      (provider === "sentry" && stored?.readable ? `<p class="note">New errors from ${Object.keys(SENTRY_PROJECTS).join(", ")} show on Health within a minute.</p>` : "") +
      `</div><div class="ft"><span class="fx"></span>${back}${again}<a class="btn" href="/health">Done</a></div>`;
  }
  return dialog("connect", `Connect ${name}`, progress + inner);
}

/** Removing a kept key: says what stops, and one press. */
export function disconnectDialog(session: Session, provider: Provider, stored: ConnectionStatus, fallback: boolean): string {
  const name = PROVIDER_NAME[provider];
  const after =
    provider === "sentry"
      ? fallback
        ? "The console goes back to the token stored in Infisical within a minute."
        : "The console stops reading new errors from Sentry within a minute."
      : "Nothing in the console reads PostHog yet, so nothing else stops.";
  return dialog(
    "disconnect",
    `Disconnect ${name}`,
    post(
      session,
      DISCONNECT_PATH,
      `<input type="hidden" name="provider" value="${provider}">` +
        `<div class="dbd"><p>The key ending …${escapeHtml(stored.hint)} is removed from the console. ${escapeHtml(after)} The key itself stays valid in ${escapeHtml(name)} until you revoke it there.</p></div>` +
        `<div class="ft"><span class="fx"></span><a class="btn gh" href="/health">Cancel</a><button class="btn" type="submit">Disconnect ${escapeHtml(name)}</button></div>`,
      " data-once",
    ),
  );
}

const line = (symbol: string, label: string, value: string, actions: string) =>
  `<div class="r d">${symbol}<span class="lb">${label}</span><span class="mu sm va">${value}</span>${actions ? `<span class="ra">${actions}</span>` : ""}</div>`;

/** Where Sentry's key comes from now: kept in the console, Infisical's fallback, or nowhere. */
export type SentrySource = "console" | "infisical" | null;

/**
 * Health's lines for the keys (#7072): Sentry's key and PostHog. The owner
 * gets Connect, or Replace and Disconnect; everyone else reads the status.
 */
export function connectionLines(stored: ReadonlyMap<Provider, ConnectionStatus>, sentrySource: SentrySource, owner: boolean, now: Date): string {
  const button = (href: string, words: string) => (owner ? `<a class="btn gh sm" href="${escapeHtml(href)}">${words}</a>` : "");
  const one = (provider: Provider, label: string, fallback: string | null) => {
    const kept = stored.get(provider);
    if (kept) {
      const facts = `Key …${escapeHtml(kept.hint)}, by ${escapeHtml(kept.setBy)}, tested ${escapeHtml(agoInline(kept.testedAt, now))}`;
      const actions = button(connectHref(provider, 2), "Replace") + button(disconnectHref(provider), "Disconnect");
      return kept.readable
        ? line(status("ok", "Connected"), label, `Connected in the console: ${facts}`, actions)
        : line(status("bad", "Unreadable"), label, "The kept key can no longer be read. Store it again.", actions);
    }
    if (fallback) return line(status("ok", "Connected"), label, fallback, button(connectHref(provider), "Connect here"));
    return line(status("idle", "Not connected"), label, "Not connected", button(connectHref(provider), "Connect"));
  };
  return one("sentry", "Sentry key", sentrySource === "infisical" ? "From Infisical" : null) + one("posthog", "PostHog", null);
}
