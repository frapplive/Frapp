import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { settingsPageBySlug } from "@repo/hooks/settings-pages";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/[page]";

type Props = { params: Promise<{ page: string }> };

// The window's name: the naming walk reads static titles only
// (`scripts/ci/__tests__/frapp-naming.test.mjs`), and the open page's name is
// the window's own heading.
export const metadata: Metadata = { title: shellPage(PATH).title };

/** One of User's pages in the Settings window (3F, #6456): `/settings/<page>`. */
export default async function NewFrappUserSettingsPage({ params }: Props) {
  const { page } = await params;
  if (!settingsPageBySlug("personal", page)) notFound();
  return <SettingsWindow area="personal" slug={page} />;
}
