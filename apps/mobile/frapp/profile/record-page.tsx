import type { ReactNode } from "react";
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
  children,
}: {
  title: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={WORDS.title}
          onLead={onBack}
          title={title}
        />
      }
    >
      {children}
    </Screen>
  );
}
