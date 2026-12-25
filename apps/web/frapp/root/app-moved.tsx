"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  APP_MOVED_DEVICES,
  APP_MOVED_WORDS,
  PRODUCTION_APP_ORIGIN,
  phonePlatform,
  type AppMovedDevice,
  type AppMovedDeviceKey,
} from "@repo/validation";
import { desktopPlatform } from "@/lib/desktop/get-the-desktop-app";
import { frappApiBaseUrl } from "../api-base";
import { GateFrame } from "../gate/gate-frame";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";
import { useStarted } from "./use-started";

/** How often an open page asks again, beside every return to the tab. */
const MOVED_RECHECK_MS = 5 * 60_000;

/**
 * Whether a `GET /v1/client-policy` answer says this deployment moved
 * (#7334). Only a literal `true` counts: anything else, an older API
 * included, leaves the app open.
 */
export function readMoved(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as Record<string, unknown>).moved === true
  );
}

/**
 * Whether this web's API says the chapter moved to production. Asked on
 * every origin but production's, which can never be moved
 * (`movedToProduction` in the API), so the real app makes no extra request.
 *
 * Like the phone's check it fails open, and keeps a block it already has:
 * only an answer sets it, and a failed request changes nothing. It needs no
 * provider and no session, so it covers sign-in and the public pages too.
 */
function useAppMoved(): boolean {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (window.location.origin === PRODUCTION_APP_ORIGIN) return;
    const api = frappApiBaseUrl();
    let live = true;
    const ask = () => {
      fetch(`${api}/v1/client-policy`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: unknown) => {
          if (live && data !== null) setMoved(readMoved(data));
        })
        .catch(() => {});
    };
    ask();
    const onVisible = () => {
      if (document.visibilityState === "visible") ask();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(ask, MOVED_RECHECK_MS);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
  return moved;
}

/**
 * The staging web and desktop once the chapter moved to production (#7334):
 * the notice stands in place of every page, signed in or not, with the
 * same page on production as its one action and, under the words, how to
 * get the real app on each device, the one it is open on unfolded. The
 * phone shows the same words and devices over Frapp Staging
 * (`apps/mobile/components/client-policy-gate.tsx`).
 */
export function AppMoved({ children }: { children: ReactNode }) {
  const moved = useAppMoved();
  return moved ? <AppMovedNotice /> : <>{children}</>;
}

/**
 * The same page on production: a link a member or prospect was sent before
 * the move (a withdraw link, an invite, a form's QR code) keeps its path and
 * token, which the move copied, so it still works there.
 */
export function productionAddress(location: {
  pathname: string;
  search: string;
}): string {
  return `${PRODUCTION_APP_ORIGIN}${location.pathname}${location.search}`;
}

const noSubscribe = () => () => {};

/**
 * The device this browser runs on, as the notice names it, or null where it
 * names none (Linux, a tablet, the server and through hydration). The
 * desktop app's own window reads as its computer, which is what it is.
 */
export function movedDeviceOf(
  userAgent: string,
  maxTouchPoints: number,
): AppMovedDeviceKey | null {
  const phone = phonePlatform(userAgent);
  if (phone !== null) return phone;
  const computer = desktopPlatform(userAgent, maxTouchPoints);
  return computer === "windows" || computer === "mac" ? computer : null;
}

function useMovedDevice(): AppMovedDeviceKey | null {
  return useSyncExternalStore(
    noSubscribe,
    () => movedDeviceOf(navigator.userAgent, navigator.maxTouchPoints),
    () => null,
  );
}

/** The web's rows: every device but the web, which the main button opens. */
const WEB_MOVED_DEVICES = APP_MOVED_DEVICES.filter(
  (device) => device.key !== "web",
);

function AppMovedNotice() {
  useStarted();
  const here = useMovedDevice();
  return (
    <GateFrame label={APP_MOVED_WORDS.title}>
      <header className="fr:flex fr:flex-col fr:gap-2">
        <h1 className="fr:text-heading fr:font-semibold">
          {APP_MOVED_WORDS.title}
        </h1>
        <p className="fr:text-body fr:text-text-muted">
          {APP_MOVED_WORDS.line}
        </p>
      </header>
      <div className="fr:flex fr:shrink-0 fr:flex-col fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised">
        {WEB_MOVED_DEVICES.map((device) => (
          // Keyed by the device found too, so the row for this device
          // opens once it is known after hydration.
          <MovedDeviceRow
            key={`${device.key}:${here ?? ""}`}
            device={device}
            here={device.key === here}
          />
        ))}
      </div>
      <div className="fr:flex fr:items-center fr:justify-end">
        <Button asChild variant="main">
          <a href={productionAddress(window.location)}>
            {APP_MOVED_WORDS.openWeb}
          </a>
        </Button>
      </div>
    </GateFrame>
  );
}

/**
 * One device: its name as a fold, then its numbered steps, each step that
 * a link does carrying it as a small button. The device the notice is open
 * on starts unfolded and says so.
 */
function MovedDeviceRow({
  device,
  here,
}: {
  device: AppMovedDevice;
  here: boolean;
}) {
  const [open, setOpen] = useState(here);
  const Chevron = open ? S.expand : S.open;
  const stepsId = `moved-steps-${device.key}`;
  return (
    <section className="fr:border-t fr:border-line fr:first:border-t-0">
      <h2 className="fr:m-0 fr:text-body">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={stepsId}
          onClick={() => setOpen(!open)}
          className={cn(
            "fr:flex fr:min-h-row fr:w-full fr:cursor-pointer fr:items-center fr:gap-2 fr:border-0 fr:bg-transparent fr:px-control-inset fr:py-2 fr:text-left fr:font-semibold fr:text-text fr:hover:bg-fill-hover",
            FOCUS_CLASS,
          )}
        >
          <span className="fr:flex-1">{device.name}</span>
          {here ? (
            <span className="fr:text-label fr:font-medium fr:text-text-muted">
              {APP_MOVED_WORDS.thisDevice}
            </span>
          ) : null}
          <Chevron
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-muted"
          />
        </button>
      </h2>
      {open ? (
        <div
          id={stepsId}
          className="fr:flex fr:flex-col fr:gap-2 fr:px-control-inset fr:pb-4"
        >
          {device.hint ? (
            <p className="fr:text-label fr:text-text-muted">{device.hint}</p>
          ) : null}
          <ol className="fr:m-0 fr:flex fr:list-decimal fr:flex-col fr:gap-3 fr:pl-5 fr:text-body">
            {device.steps.map((step) => (
              <li key={step.text} className="fr:pl-1">
                <p>{step.text}</p>
                {step.action ? (
                  <Button asChild size="small" className="fr:mt-2">
                    <a
                      href={step.action.href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {step.action.label}
                    </a>
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
