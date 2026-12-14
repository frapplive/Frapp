/**
 * Connecting Sentry, PostHog and Vercel from Health (#7072, #7401, src/connections.ts): a line for each among the
 * console's own on Health › Overview, with Connect, Replace and Disconnect for the owner, and the read of the
 * three-step dialog that opens over Overview (web/pages/health-connect.tsx, #7405): make a key, paste it, test it. A
 * kept key never comes back, only its last four.
 */

import { NO_SEAL_KEY, POSTHOG_HOSTS, POSTHOG_SCOPES, PROVIDER_NAME, VERCEL_SCOPE, type ConnectionStatus, type KeySource, type Provider } from "../connections.js";
import { SENTRY_ORG, SENTRY_PROJECTS } from "../sentry.js";
import { connectHref, disconnectHref, type ConnectData, type HealthLine, type LineAction } from "../../web/routes.js";
import { healthLine } from "./health-lines.js";
import { agoInline } from "./pages.js";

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
  posthog: "Speed › API counts members active each hour with it, at the next hour's read, and agents' analytics_query reads with it at once.",
  vercel: "Health's Speed data reads web speed with it within a minute.",
};

/** What Disconnect stops, by provider. Infisical is not read while a key is kept here, so whether it holds a token is not known until this one is gone. */
const AFTER: Record<Provider, string> = {
  sentry: "Within a minute the console reads Sentry with the token stored in Infisical, if there is one, and otherwise stops reading new errors.",
  posthog: "Agents' analytics_query stops at once, and Speed › API stops counting members active from the next hour's read.",
  vercel: "Within a minute the console reads web speed with VERCEL_READ_TOKEN from Infisical, if one is stored, and otherwise web speed stops reading.",
};

/** `GET /health/connect.json?provider=`: what making the key takes, what is kept now, and the fields step 2 asks for. */
export function connectData(provider: Provider, stored: ConnectionStatus | null, canStore: boolean, now: Date): ConnectData {
  const name = PROVIDER_NAME[provider];
  const make = MAKE[provider];
  return {
    provider,
    name,
    make: { where: make.where, href: make.href, press: make.press, name: make.name ?? null, scopesLabel: make.scopesLabel, scopes: make.scopes, then: make.then },
    stored: stored ? { hint: stored.hint, readable: stored.readable, host: stored.host, tested: agoInline(stored.testedAt, now) } : null,
    canStore,
    noKey: NO_SEAL_KEY,
    fields: {
      key: { label: provider === "posthog" ? "Personal API key" : "Token", placeholder: { sentry: "64 letters and digits, or sntrys_…", posthog: "phx_…", vercel: "The token Vercel showed once" }[provider] },
      extra: provider === "sentry" ? { label: "Client secret", placeholder: "Only with the webhook on", note: "Checks Sentry's webhook deliveries. Leave it empty to read Sentry every minute instead." } : null,
      hosts: provider === "posthog" ? POSTHOG_HOSTS.map((host) => ({ value: host, words: `${host.startsWith("us") ? "US cloud" : "EU cloud"} (${host})` })) : null,
    },
    next: NEXT[provider] || null,
    disconnect: stored ? `The key ending …${stored.hint} is removed from the console. ${AFTER[provider]} The key itself stays valid in ${name} until you revoke it there.` : null,
  };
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
