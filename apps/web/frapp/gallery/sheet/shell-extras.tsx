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
 *   any press hides it for good in that browser.
 * - Role preview: a glass bar over every page while an officer views as a
 *   role (Discord's "View server as role", GitHub's "view as"). It has no
 *   close: Exit preview is the only way out, as today.
 * - Get the app: a phone's browser, as a row at the top of the page with
 *   Open the app and a close (Notion's and Slack's mobile web banners).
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

        <SectionHeader title="Get the app, in a phone's browser" />
        <div className="fr:flex fr:w-pane-narrow fr:max-w-full fr:flex-col fr:gap-3">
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
                <span className="fr:flex fr:items-center fr:gap-1">
                  <Button size="small" variant="main">Open the app</Button>
                  <IconButton size="small" label="Close"><X aria-hidden="true" /></IconButton>
                </span>
              }
            />
          </Group>
          <PageUnder />
        </div>
      </PaneBody>
    </Pane>
  );
}
