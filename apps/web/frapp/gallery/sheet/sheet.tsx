"use client";

import type { ReactNode } from "react";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { BackworkUploadSheet } from "./backwork-upload";
import { CouncilHomeSheet, StartCouncilSheet } from "./council";
import { DiscordChannelsSheet, DiscordImportSheet } from "./discord-import";
import { AlbumSheet, PhotosSheet } from "./photos";
import { GetTheAppSheet, ShellExtrasSheet } from "./shell-extras";
import { ErrorSheet, LoadingSheet, NotFoundSheet } from "./system";
import { WhatsNewSheet } from "./whats-new";

/**
 * Stage 3H's batch sheet (#7423, step 0 of #6458): the screens no board
 * draws, each composed from the new kit with made-up content, for Paul's
 * one look before any is built. Opened at `/gallery?sheet=<screen>`; the
 * captures in `spec/ui/reference/app/` are taken from here. Nothing on the
 * sheet is wired to data: it is a proposal, deleted when its screens are
 * built (#6458's steps 1 to 9).
 */
export const SHEET_SCREENS: readonly {
  key: string;
  title: string;
  draw: () => ReactNode;
}[] = [
  { key: "photos", title: "Photos", draw: () => <PhotosSheet /> },
  { key: "album", title: "Photos: an album", draw: () => <AlbumSheet /> },
  { key: "council", title: "Council home", draw: () => <CouncilHomeSheet /> },
  { key: "start-council", title: "Start a council", draw: () => <StartCouncilSheet /> },
  { key: "whats-new", title: "What's new", draw: () => <WhatsNewSheet /> },
  { key: "error", title: "Error", draw: () => <ErrorSheet /> },
  { key: "not-found", title: "Not found", draw: () => <NotFoundSheet /> },
  { key: "loading", title: "Loading", draw: () => <LoadingSheet /> },
  { key: "backwork-upload", title: "Backwork: upload", draw: () => <BackworkUploadSheet /> },
  { key: "discord-import", title: "Discord import", draw: () => <DiscordImportSheet /> },
  { key: "discord-channels", title: "Discord import: channels", draw: () => <DiscordChannelsSheet /> },
  { key: "shell-extras", title: "Desktop app bar and role preview", draw: () => <ShellExtrasSheet /> },
  { key: "get-the-app", title: "Get the app, in a phone's browser", draw: () => <GetTheAppSheet /> },
];

/** Every screen of the sheet, one row each: the gallery's section and the sheet's index. */
export function SheetIndex() {
  return (
    <Group>
      {SHEET_SCREENS.map((item) => (
        <Row key={item.key} title={item.title} href={`/gallery?sheet=${item.key}`} />
      ))}
    </Group>
  );
}

/** One screen of the sheet, or the list of them when the key names none. */
export function Sheet({ screen }: { screen: string }) {
  const found = SHEET_SCREENS.find((item) => item.key === screen);
  if (found) return <>{found.draw()}</>;
  return (
    <Pane aria-label="3H sheet">
      <PaneHeader title="3H sheet" />
      <PaneBody>
        <SectionHeader title="Screens with no board" count={SHEET_SCREENS.length} />
        <SheetIndex />
      </PaneBody>
    </Pane>
  );
}
