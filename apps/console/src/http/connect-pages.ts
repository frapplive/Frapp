/**
 * Connecting Sentry, PostHog and Vercel from Health (#7072, #7401, src/connections.ts): a
 * line for each among the console's own on Health › Overview, with Connect, Replace and Disconnect for
 * the owner, and the three-step dialog that opens over Health: make a key,
 * paste it, test it. A pasted key never comes back in a page.
 */

import { NO_SEAL_KEY, POSTHOG_HOSTS, POSTHOG_SCOPES, PROVIDER_NAME, VERCEL_SCOPE, type ConnectionStatus, type KeySource, type Provider } from "../connections.js";
import { SENTRY_ORG, SENTRY_PROJECTS } from "../sentry.js";
import type { Session } from "../sessions.js";
import { agoInline, escapeHtml, post, status } from "./pages.js";
import { refusal, smallDialog, stepList } from "./start-pages.js";
import type { HealthLine, LineAction } from "../../web/routes.js";
import { healthLine } from "./health-lines.js";

export const CONNECT_PATH = "/health/connect";
export const TEST_PATH = "/health/connect/test";
export const DISCONNECT_PATH = "/health/disconnect";

const STEPS = ["Make a key", "Paste it", "Test"] as const;
export type ConnectStep = 1 | 2 | 3;
export const isConnectStep = (value: number): value is ConnectStep => value === 1 || value === 2 || value === 3;
export const connectHref = (provider: Provider, step?: ConnectStep) => `${CONNECT_PATH}?${new URLSearchParams({ provider, ...(step ? { step: String(step) } : {}) }).toString()}`;
export const disconnectHref = (provider: Provider) => `${DISCONNECT_PATH}?${new URLSearchParams({ provider }).toString()}`;

/** Where each provider's key is made, what to name it, and what it needs. */
const MAKE: Record<Provider, { where: string; href: string; press: string; name?: string; scopesLabel: string; scopes: readonly string[]; then: string }> = {
  sentry: {
    where: `${SENTRY_ORG}.sentry.io`,
    href: `https://${SENTRY_ORG}.sentry.io/settings/developer-settings/new-internal/`,
    press: "Create a new internal integration",
    scopesLabel: "Permissions to give it, read only",
    scopes: ["Issue & Event: Read", "Project: Read", "Organization: Read"],
    then: "For deliveries within seconds, also turn on the issue webhook with the address https://console.frapp.live/hooks/sentry and copy the Client Secret. Without it the console reads Sentry every minute.",
  },
  posthog: {
    where: "PostHog, Personal API keys",
    href: "https://us.posthog.com/settings/user-api-keys",
    press: "Create personal API key",
    scopesLabel: "Permissions to give it, read only",
    scopes: POSTHOG_SCOPES,
    then: "On the EU cloud, make it at eu.posthog.com instead. Copy the key: PostHog shows it once.",
  },
  vercel: {
    where: "Vercel, Account Settings, Tokens",
    href: "https://vercel.com/account/settings/tokens",
    press: "Create Token",
    name: "Frapp console speed",
    scopesLabel: "Scope to give it",
    scopes: [VERCEL_SCOPE],
    then: "Set an expiry, and copy the token: Vercel shows it once. A Vercel token can't be made read only: it can do in the Frapp team what your account can. The console sends it only to Vercel's observability query, to read web speed.",
  },
};

/** The test call's words, for the step that says what comes next. */
const NEXT: Record<Provider, string> = {
  sentry: `New errors from ${Object.keys(SENTRY_PROJECTS).join(", ")} show on Health within a minute.`,
  posthog: "",
  vercel: "Health's Speed data reads web speed with it within a minute.",
};

const KEPT = `<span class="fx sm fa">Kept sealed, sent only to the provider, never shown again</span>`;
const dialog = (id: string, title: string, inner: string) => smallDialog(id, title, inner, "/health");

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
  const done = (at: ConnectStep) => (stored ? stored.readable === true || at < 3 : at < step);
  const progress = stepList(STEPS, step, (at) => done(at as ConnectStep), (at) => link(at as ConnectStep));
  const back = step > 1 ? `<a class="btn gh" href="${link((step - 1) as ConnectStep)}">Back</a>` : "";
  const fact = (label: string, value: string, more = "") => `<dt>${label}</dt><dd><span>${value}</span>${more ? `<span class="fa">${more}</span>` : ""}</dd>`;
  const hidden = `<input type="hidden" name="provider" value="${provider}">`;

  let inner: string;
  if (step === 1) {
    inner =
      `<div class="dbd"><h3>Make a key in ${escapeHtml(name)}</h3><dl class="kv">` +
      fact("Open", `<a href="${escapeHtml(make.href)}" target="_blank" rel="noreferrer">${escapeHtml(make.where)}</a>`, "opens in a new tab") +
      fact("Press", escapeHtml(make.press)) +
      (make.name ? fact("Name it", escapeHtml(make.name)) : "") +
      `</dl><div class="fg"><div class="lb">${escapeHtml(make.scopesLabel)}</div><div class="chips">${make.scopes.map((scope) => `<span class="chip">${escapeHtml(scope)}</span>`).join("")}</div></div>` +
      `<p class="note">${escapeHtml(make.then)}</p>` +
      `</div><div class="ft"><span class="fx"></span><a class="btn" href="${link(2)}">Next</a></div>`;
  } else if (step === 2) {
    const label = provider === "posthog" ? "Personal API key" : "Token";
    const placeholder = { sentry: "64 letters and digits, or sntrys_…", posthog: "phx_…", vercel: "The token Vercel showed once" }[provider];
    const fields =
      `<div class="fd"><label class="lbl" for="key">${label}</label>` +
      `<span class="fld"><input id="key" name="key" type="password" required maxlength="420" autocomplete="off" spellcheck="false" placeholder="${placeholder}" autofocus data-ask></span>` +
      (stored ? `<p class="note">The key ending …${escapeHtml(stored.hint)} is replaced only once this one passes its test.</p>` : "") +
      `</div>` +
      (provider === "sentry"
        ? `<div class="fd"><label class="lbl" for="extra">Client secret <span class="fa">optional</span></label>` +
          `<span class="fld"><input id="extra" name="extra" type="password" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Only with the webhook on"></span>` +
          `<p class="note">Checks Sentry's webhook deliveries. Leave it empty to read Sentry every minute instead.</p></div>`
        : provider === "posthog"
          ? `<div class="fd"><label class="lbl" for="host">Region</label>` +
            `<span class="fld"><select id="host" name="host">${POSTHOG_HOSTS.map((host) => `<option value="${host}"${stored?.host === host ? " selected" : ""}>${host.startsWith("us") ? "US cloud" : "EU cloud"} (${host})</option>`).join("")}</select></span></div>`
          : "");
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
      : stored?.readable
        ? `<div class="grp"><div class="r d">${status("ok", "Passed")}<span class="lb">${escapeHtml(name)}</span><span class="mu sm va">${escapeHtml(data.found ?? `Key …${stored.hint}`)}, tested ${escapeHtml(agoInline(stored.testedAt, data.now))}</span></div></div>`
        : stored?.readable === null
          ? `<p class="say">${status("wt", "Waiting")}<span>A key is kept, and is opened once the console is connected to GitHub.</span></p>`
          : stored
          ? `<p class="say" role="alert">${status("bad", "Unreadable")}<span>The stored key can no longer be read. Paste it again in step 2.</span></p>`
          : `<p class="say">${status("idle", "Not connected")}<span>No key is kept yet. Paste one in step 2.</span></p>`;
    const again = stored?.readable ? post(session, TEST_PATH, `${hidden}<button class="btn gh" type="submit">Test again</button>`, " data-once") : "";
    inner =
      `<div class="dbd"><h3>Test it</h3>${result}` +
      (NEXT[provider] && stored?.readable ? `<p class="note">${escapeHtml(NEXT[provider])}</p>` : "") +
      `</div><div class="ft"><span class="fx"></span>${back}${again}<a class="btn" href="/health">Done</a></div>`;
  }
  return dialog("connect", `Connect ${name}`, progress + inner);
}

/** Removing a kept key: says what stops, and one press. */
export function disconnectDialog(session: Session, provider: Provider, stored: ConnectionStatus): string {
  const name = PROVIDER_NAME[provider];
  // Infisical is not read while a key is kept here, so whether it holds a token is not known until this one is gone.
  const after = {
    sentry: "Within a minute the console reads Sentry with the token stored in Infisical, if there is one, and otherwise stops reading new errors.",
    posthog: "Nothing in the console reads PostHog yet, so nothing else stops.",
    vercel: "Within a minute the console reads web speed with VERCEL_READ_TOKEN from Infisical, if one is stored, and otherwise web speed stops reading.",
  }[provider];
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

/** An owner-only press on a line; nothing for anyone else. */
const press = (owner: boolean, href: string, label: string): LineAction[] => (owner ? [{ label, href, outside: false }] : []);

/** The owner's press to connect a provider from its first step; nothing for anyone else. */
export function connectAction(provider: Provider, owner: boolean, label = `Connect ${PROVIDER_NAME[provider]}`): LineAction[] {
  return press(owner, connectHref(provider, 1), label);
}

/** Where each reader's key came from now (main.ts): kept on Health, Infisical's fallback, or nowhere. */
export interface KeySources {
  sentry: KeySource;
  vercel: KeySource;
}

/** What a reader does with Infisical's value while a kept key can't be read, said on its line. */
const MEANWHILE: Partial<Record<Provider, string>> = {
  sentry: " Reading Sentry with the token in Infisical meanwhile.",
  vercel: " Reading web speed with VERCEL_READ_TOKEN from Infisical meanwhile.",
};

/**
 * Health's lines for the keys (#7072, #7401): Sentry's key, PostHog and
 * Vercel's key. The owner gets Connect, or Replace and Disconnect; everyone
 * else reads the status.
 */
export function connectionLines(stored: ReadonlyMap<Provider, ConnectionStatus>, sources: KeySources, owner: boolean, now: Date): HealthLine[] {
  const one = (provider: Provider, label: string, source: KeySource): HealthLine => {
    const kept = stored.get(provider);
    if (kept) {
      const facts = `Key …${kept.hint}, by ${kept.setBy}, tested ${agoInline(kept.testedAt, now)}`;
      const actions = [...press(owner, connectHref(provider, 2), "Replace"), ...press(owner, disconnectHref(provider), "Disconnect")];
      if (kept.readable === null) return healthLine("wt", "Waiting", label, `Kept (key …${kept.hint}), opened once the console is connected to GitHub`);
      // An unreadable key leaves the reader on Infisical's value when there is one: said, so the line does not read as reading nothing.
      const meanwhile = source === "infisical" ? (MEANWHILE[provider] ?? "") : "";
      return kept.readable
        ? healthLine("ok", "Connected", label, `Connected in the console: ${facts}`, { actions })
        : healthLine("bad", "Unreadable", label, `The kept key can no longer be read. Store it again.${meanwhile}`, { actions });
    }
    if (source === "infisical") return healthLine("ok", "Connected", label, "From Infisical", { actions: press(owner, connectHref(provider), "Connect here") });
    return healthLine("idle", "Not connected", label, "Not connected", { actions: press(owner, connectHref(provider), "Connect") });
  };
  return [one("sentry", "Sentry key", sources.sentry), one("posthog", "PostHog", null), one("vercel", "Vercel key", sources.vercel)];
}
