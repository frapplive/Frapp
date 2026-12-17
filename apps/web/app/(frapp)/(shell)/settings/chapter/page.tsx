import type { Metadata } from "next";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/chapter";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * The Settings window at Chapter (3F, #6456), as the chapter's name opens
 * it: the first Chapter page the viewer has, which for a chair with one
 * area is that area (R12Chair).
 */
export default function NewFrappChapterSettingsPage() {
  return <SettingsWindow area="chapter" />;
}
