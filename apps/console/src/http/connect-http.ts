/**
 * The routes for connecting Sentry and PostHog from Health (#7072,
 * src/connections.ts): the three-step dialog, its Test and keep, Test again,
 * and Disconnect. Only the owner connects; anyone else is refused, and reads
 * the status on Health. Every change checks the form's token first, and is
 * written to the audit log with the provider and the key's last four
 * characters only.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { audit } from "../audit.js";
import { isPosthogHost, isProvider, NotConnected, type Connections, type Provider } from "../connections.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import { CONNECT_PATH, connectDialog, connectHref, DISCONNECT_PATH, disconnectDialog, isConnectStep, TEST_PATH, type ConnectStep } from "./connect-pages.js";
import { done, refusedFor } from "./notice.js";

export interface ConnectHost {
  db: Db;
  connections: Connections;
  now(): Date;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** Whether this GitHub account is the owner, who alone connects a provider. */
  isOwner(githubId: number): boolean;
  /** Whether Sentry's token is also stored in Infisical, which the console falls back to. */
  fallback(): boolean;
  /** Told when a key is kept or removed. */
  changed(): void;
  /** Health with a dialog over it. */
  showHealth(response: ServerResponse, session: Session, status: number, over: string): Promise<void>;
}

const ONLY_OWNER = "Only the owner connects Sentry and PostHog.";

export function createConnectRoutes(host: ConnectHost) {
  const { db, connections, now, redirect } = host;

  const showDialog = async (response: ServerResponse, session: Session, status: number, provider: Provider, step: ConnectStep, said: { problem?: string; found?: string } = {}) => {
    const stored = (await connections.status()).get(provider) ?? null;
    await host.showHealth(response, session, status, connectDialog(session, { provider, step, stored, canStore: connections.canStore(), now: now(), ...said }));
  };

  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path !== CONNECT_PATH && path !== TEST_PATH && path !== DISCONNECT_PATH) return false;
      const posting = request.method === "POST";
      // A form's provider is read from the form, so its token is checked before anything else is looked at.
      const form = posting ? await host.requireCsrf(request, session) : null;
      const named = (form ? form.get("provider") : url.searchParams.get("provider")) ?? "";
      if (!isProvider(named)) {
        redirect(response, "/health");
        return true;
      }
      const provider = named;
      // Anyone else reads the status on Health, and opens no dialog.
      if (!host.isOwner(session.githubId)) {
        if (!posting) {
          redirect(response, "/health");
          return true;
        }
        await host.showHealth(response, refusedFor(session, ONLY_OWNER), 403, "");
        return true;
      }

      if (!form) {
        if (path === DISCONNECT_PATH) {
          const stored = (await connections.status()).get(provider);
          if (!stored) {
            redirect(response, "/health");
            return true;
          }
          await host.showHealth(response, session, 200, disconnectDialog(session, provider, stored, provider === "sentry" && host.fallback()));
          return true;
        }
        if (path !== CONNECT_PATH) return false;
        const step = Number(url.searchParams.get("step") ?? "");
        // Opened with no step named, it starts where the provider is: at the test once a key is kept.
        const at = isConnectStep(step) ? step : (await connections.status()).has(provider) ? 3 : 1;
        await showDialog(response, session, 200, provider, at);
        return true;
      }

      if (path === CONNECT_PATH) {
        const region = form.get("host") ?? "";
        try {
          const tested = await connections.connect(session, provider, {
            key: form.get("key") ?? "",
            extra: form.get("extra") ?? null,
            host: isPosthogHost(region) ? region : null,
          });
          if (!tested.ok) {
            // Said where the key was pasted; the field comes back empty.
            await showDialog(response, session, 400, provider, 2, { problem: tested.reason });
            return true;
          }
        } catch (error) {
          if (!(error instanceof NotConnected)) throw error;
          await showDialog(response, session, 400, provider, 2, { problem: error.message });
          return true;
        }
        const kept = (await connections.status()).get(provider);
        await audit(db, "connection_set", session, { provider, hint: kept?.hint ?? null });
        host.changed();
        redirect(response, done(connectHref(provider, 3), "provider_connected"));
        return true;
      }
      if (path === TEST_PATH) {
        const tested = await connections.retest(provider);
        await showDialog(response, session, tested.ok ? 200 : 502, provider, 3, tested.ok ? { found: tested.found } : { problem: tested.reason });
        return true;
      }
      // Disconnect. Already gone (removed in another tab) ends the same way.
      const stored = (await connections.status()).get(provider);
      if (await connections.remove(provider)) {
        await audit(db, "connection_removed", session, { provider, hint: stored?.hint ?? null });
        host.changed();
      }
      redirect(response, done("/health", "provider_disconnected"));
      return true;
    },
  };
}
