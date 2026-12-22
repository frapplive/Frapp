import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  settingsPageBySlug,
  settingsPageItem,
  settingsPageView,
} from "@repo/hooks/settings-pages";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/chapter/[page]";

type Props = {
  params: Promise<{ page: string }>;
  searchParams: Promise<{
    view?: string | string[];
    item?: string | string[];
  }>;
};

// The window's name: the naming walk reads static titles only
// (`scripts/ci/__tests__/frapp-naming.test.mjs`), and the open page's name is
// the window's own heading.
export const metadata: Metadata = { title: shellPage(PATH).title };

/** One of Chapter's pages in the Settings window (3F, #6456): `/settings/chapter/<page>`. */
export default async function NewFrappChapterSettingsPage({
  params,
  searchParams,
}: Props) {
  const { page } = await params;
  if (!settingsPageBySlug("chapter", page)) notFound();
  // `?view=`: a page the page opens of its own, where a search for it lands
  // (Chat's report queue, 3F7); `?item=`: the tier, role or group it opens
  // (3F4–3F6).
  const { view, item } = await searchParams;
  return (
    <SettingsWindow
      area="chapter"
      slug={page}
      view={settingsPageView(view)}
      item={settingsPageItem(item, view)}
    />
  );
}
