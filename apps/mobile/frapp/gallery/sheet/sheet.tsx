import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Header } from "../../ui/header";
import { Group, Row } from "../../ui/row";
import { Screen } from "../../ui/screen";
import { SHELL_PATHS } from "../../shell/places";
import { AlbumSheet, ChapterPageSheet, PhotosSheet } from "./photos";
import { ArrangeChannelsSheet, NotificationSettingsSheet } from "./settings";
import { ErrorSheet, LoadingSheet, NotFoundSheet, WhatsNewSheet } from "./system";

/**
 * Stage 3H's batch sheet on the phone (#7423, step 0 of #6458): the
 * screens no board draws, composed from the new kit with made-up content,
 * for Paul's one look before any is built. Opened at
 * `/x/gallery?sheet=<screen>`; web's half is
 * `apps/web/frapp/gallery/sheet/sheet.tsx`. Nothing here reads data, and
 * it goes when its screens are built.
 */
export const SHEET_SCREENS: readonly { key: string; title: string; draw: () => ReactNode }[] = [
  { key: "chapter", title: "The chapter's page, with Photos", draw: () => <ChapterPageSheet /> },
  { key: "photos", title: "Photos", draw: () => <PhotosSheet /> },
  { key: "album", title: "Photos: an album", draw: () => <AlbumSheet /> },
  { key: "whats-new", title: "What's new", draw: () => <WhatsNewSheet /> },
  { key: "error", title: "Error", draw: () => <ErrorSheet /> },
  { key: "not-found", title: "Not found", draw: () => <NotFoundSheet /> },
  { key: "loading", title: "Loading", draw: () => <LoadingSheet /> },
  { key: "arrange-channels", title: "Arrange channels", draw: () => <ArrangeChannelsSheet /> },
  { key: "notifications", title: "Settings: Notifications", draw: () => <NotificationSettingsSheet /> },
];

/** One screen of the sheet, or the list of them when the key names none. */
export function Sheet({ screen }: { screen: string }) {
  const router = useRouter();
  const found = SHEET_SCREENS.find((item) => item.key === screen);
  if (found) return <>{found.draw()}</>;
  return (
    <Screen header={<Header lead="back" backTo="Gallery" onLead={() => router.back()} title="3H sheet" />}>
      <Group>
        {SHEET_SCREENS.map((item) => (
          <Row
            key={item.key}
            size="base"
            title={item.title}
            onOpen={() => router.push({ pathname: SHELL_PATHS.gallery, params: { sheet: item.key } })}
          />
        ))}
      </Group>
    </Screen>
  );
}
