import type { ComponentProps, ReactNode } from "react";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";

/**
 * Your Points or Hours, a page inside the Profile tab (Paul, 2026-12-14,
 * "Two numbers that open pages"): a number under your name opens it, and
 * its back arrow returns to your profile without leaving the tab. The tab's
 * own top stays without one, as every tab's does.
 */
export function RecordPage({
  title,
  onBack,
  main,
  children,
}: {
  title: string;
  onBack: () => void;
  /** What the page's own button in the bar does: Log hours. */
  main?: NonNullable<ComponentProps<typeof Screen>["bar"]>["main"];
  children: ReactNode;
}) {
  return (
    <Screen
      bar={{ backTo: WORDS.title, onBack, main }}
      refreshable
      header={<Header title={title} />}
    >
      {children}
    </Screen>
  );
}
