import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  settingsPageBySlug,
  settingsPageView,
} from "@repo/hooks/settings-pages";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/[page]";

type Props = {
  params: Promise<{ page: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
};

// The window's name: the naming walk reads static titles only
// (`scripts/ci/__tests__/frapp-naming.test.mjs`), and the open page's name is
// the window's own heading.
export const metadata: Metadata = { title: shellPage(PATH).title };

/** One of User's pages in the Settings window (3F, #6456): `/settings/<page>`. */
export default async function NewFrappUserSettingsPage({
  params,
  searchParams,
}: Props) {
  const { page } = await params;
  if (!settingsPageBySlug("personal", page)) notFound();
  // `?view=`: a list the page opens of its own, where a search for it lands.
  const { view } = await searchParams;
  return (
    <SettingsWindow area="personal" slug={page} view={settingsPageView(view)} />
  );
}
