/**
 * The routes for connecting Sentry, PostHog and Vercel from Health (#7072, #7401, src/connections.ts): the dialog's
 * read (#7405, web/pages/health-connect.tsx draws it over Overview), its Test and keep, Test again, and Disconnect.
 * Only the owner connects; anyone else is refused, and reads the status on Health. Every change checks the form's token
 * first, and is written to the audit log with the provider and the key's last four characters only. A React page asks
 * in JSON and is told in place; a form sent without it is redirected with its line.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { audit } from "../audit.js";
import { isPosthogHost, isProvider, NotConnected, type Connections, type Provider } from "../connections.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import { connectHref, CONNECT_PATH, CONNECT_TEST_PATH, DISCONNECT_PATH, HEALTH_PATH, type ConnectAnswer, type ConnectRead } from "../../web/routes.js";
import { connectData } from "./connect-data.js";
import { done, NOTICES } from "./notice.js";
import { messagePage } from "./pages.js";

export interface ConnectHost {
  db: Db;
  connections: Connections;
  now(): Date;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** Whether this GitHub account is the owner, who alone connects a provider. */
  isOwner(githubId: number): boolean;
  /** Told when a provider's key is kept or removed. */
  changed(provider: Provider): void;
  send(response: ServerResponse, status: number, body: string): void;
  json(response: ServerResponse, status: number, body: unknown, headers?: Record<string, string>): void;
  /** True for a React page's write, which asks for JSON. */
  wantsJson(request: IncomingMessage): boolean;
}

const ONLY_OWNER = "Only the owner connects Sentry, PostHog and Vercel.";

export function createConnectRoutes(host: ConnectHost) {
  const { db, connections, now, redirect } = host;

  /** Why it was not done: in place for the React dialog, on a page of its own for a form sent without it. A pasted key is never sent back. */
  const refuse = (request: IncomingMessage, response: ServerResponse, status: number, problem: string) => {
    if (host.wantsJson(request)) host.json(response, status, { problem } satisfies ConnectAnswer);
    else host.send(response, status, messagePage("Not done", problem));
  };

  /** Done, with where the dialog goes next. Accepted with a Location: the same press received again is told it was done (once.ts). */
  const ended = (request: IncomingMessage, response: ServerResponse, location: string, code: "provider_connected" | "provider_disconnected") => {
    if (host.wantsJson(request)) host.json(response, 202, { href: location, notice: NOTICES[code].done } satisfies ConnectAnswer, { Location: location });
    else redirect(response, done(location, code));
  };

  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === `${CONNECT_PATH}.json` && !posting) {
        const named = url.searchParams.get("provider") ?? "";
        // Anyone else reads the status on Health, and the dialog tells them why it is not theirs. A 200: a 403 to a read is
        // the browser's word for signed out (web/api.ts).
        if (!host.isOwner(session.githubId)) host.json(response, 200, { problem: ONLY_OWNER } satisfies ConnectRead);
        else if (!isProvider(named)) host.json(response, 404, { problem: "The console connects Sentry, PostHog and Vercel." } satisfies ConnectAnswer);
        else host.json(response, 200, connectData(named, (await connections.status()).get(named) ?? null, connections.canStore(), now()));
        return true;
      }
      if (!posting || (path !== CONNECT_PATH && path !== CONNECT_TEST_PATH && path !== DISCONNECT_PATH)) return false;
      // A form's provider is read from the form, so its token is checked before anything else is looked at.
      const form = await host.requireCsrf(request, session);
      const provider = form.get("provider") ?? "";
      if (!isProvider(provider)) {
        refuse(request, response, 404, "The console connects Sentry, PostHog and Vercel.");
        return true;
      }
      if (!host.isOwner(session.githubId)) {
        refuse(request, response, 403, ONLY_OWNER);
        return true;
      }

      if (path === CONNECT_PATH) {
        const region = form.get("host") ?? "";
        let hint: string | null = null;
        try {
          const tested = await connections.connect(session, provider, {
            key: form.get("key") ?? "",
            extra: form.get("extra") ?? null,
            host: isPosthogHost(region) ? region : null,
          });
          if (!tested.ok) {
            // Said where the key was pasted; the field is empty for the next try.
            refuse(request, response, 422, tested.reason);
            return true;
          }
          hint = tested.hint ?? null;
        } catch (error) {
          if (!(error instanceof NotConnected)) throw error;
          refuse(request, response, 422, error.message);
          return true;
        }
        await audit(db, "connection_set", session, { provider, hint });
        host.changed(provider);
        ended(request, response, connectHref(provider, 3), "provider_connected");
        return true;
      }
      if (path === CONNECT_TEST_PATH) {
        const tested = await connections.retest(provider);
        // A test can always be pressed again, so its answer keeps no one-time value (a 200, once.ts).
        if (!tested.ok) refuse(request, response, 502, tested.reason);
        else if (host.wantsJson(request)) host.json(response, 200, { notice: "Passed", found: tested.found } satisfies ConnectAnswer);
        else redirect(response, done(connectHref(provider, 3), "provider_connected"));
        return true;
      }
      // Disconnect. Already gone (removed in another tab) ends the same way.
      const stored = (await connections.status()).get(provider);
      if (await connections.remove(provider)) {
        await audit(db, "connection_removed", session, { provider, hint: stored?.hint ?? null });
        host.changed(provider);
      }
      ended(request, response, HEALTH_PATH, "provider_disconnected");
      return true;
    },
  };
}
