"use client";

import { Monitor, Smartphone, X } from "lucide-react";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Glass } from "../../ui/glass";
import { IconButton } from "../../ui/icon-button";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { SkeletonRow } from "../../ui/states";

/**
 * The shell's three notices (proposed, #7423), restyled in the system and
 * keeping today's rules for when each shows and how it goes away:
 *
 * - Get the desktop app: a glass bar over the page in a computer's browser
 *   (Slack's and Notion's desktop prompts), one main button and a close;
 *   any press hides it for good in that browser. To an account that already
 *   has the app it says Open in the desktop app instead, with Download as a
 *   quiet word beside it (Paul, 2026-11-30, #6491).
 * - Role preview: a glass bar over every page while an officer views as a
 *   role (Discord's "View server as role", GitHub's "view as"). It has no
 *   close: Exit preview is the only way out, as today.
 * - Get the app: a phone's browser, as a row at the top of the page with
 *   Get the app as its main button (most who see it don't have the app
 *   yet), Open the app beside it and a close (Notion's and Slack's mobile
 *   web banners). It is its own screen, `GetTheAppSheet`, drawn at a
 *   phone's width.
 *
 * Each is drawn over a page in its loading shape, so the notice is what is
 * being looked at.
 */
function PageUnder() {
  return (
    <Group>
      <SkeletonRow width="long" />
      <SkeletonRow width="medium" />
      <SkeletonRow width="long" />
    </Group>
  );
}

const BAR_CLASS =
  "fr:flex fr:min-h-control-large fr:items-center fr:gap-3 fr:rounded-group fr:px-control-inset fr:py-1.5";

export function ShellExtrasSheet() {
  return (
    <Pane>
      <PaneHeader title="Shell notices" />
      <PaneBody>
        <SectionHeader title="Get the desktop app, in a computer's browser" />
        <Glass className={BAR_CLASS}>
          <Monitor aria-hidden="true" className="fr:size-icon fr:shrink-0 fr:text-text-muted" />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
            See unread messages on your Dock and get notifications with the Frapp desktop app.
          </span>
          <Button size="small" variant="main">Download for Mac</Button>
          <IconButton size="small" label="Close"><X aria-hidden="true" /></IconButton>
        </Glass>
        <Glass className={BAR_CLASS}>
          <Monitor aria-hidden="true" className="fr:size-icon fr:shrink-0 fr:text-text-muted" />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:text-text">
            Keep chat in its own window with the Frapp desktop app.
          </span>
          <Button size="small">Download</Button>
          <Button size="small" variant="main">Open in the desktop app</Button>
          <IconButton size="small" label="Close"><X aria-hidden="true" /></IconButton>
        </Glass>
        <PageUnder />

        <SectionHeader title="Role preview, on every page until it ends" />
        <Glass className={BAR_CLASS}>
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label">
            <span className="fr:font-semibold fr:text-text">Viewing as Recruitment Chair</span>
            <span className="fr:text-text-muted"> · Changes are off until you exit</span>
          </span>
          <Button size="small">Exit preview</Button>
        </Glass>
        <PageUnder />

      </PaneBody>
    </Pane>
  );
}

/** Get the app, at the top of a page in a phone's browser. */
export function GetTheAppSheet() {
  return (
    <Pane>
      <PaneHeader title="Messages" />
      <PaneBody>
        <Group>
          <Row
            lead={
              <Face name="Frapp" shape="thing" size="medium">
                <Smartphone aria-hidden="true" className="fr:size-icon-small" />
              </Face>
            }
            title="Frapp works best in the app"
            meta="Chat, events and notifications on your phone"
            trailing={
              <IconButton size="small" label="Close"><X aria-hidden="true" /></IconButton>
            }
          />
        </Group>
        <div className="fr:flex fr:justify-end fr:gap-2">
          <Button size="small">Open the app</Button>
          <Button size="small" variant="main">Get the app</Button>
        </div>
        <PageUnder />
      </PaneBody>
    </Pane>
  );
}
