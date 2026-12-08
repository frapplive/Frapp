import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { settingsPageBySlug } from "@repo/hooks/settings-pages";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/chapter/[page]";

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = settingsPageBySlug("chapter", (await params).page);
  return { title: page?.title ?? shellPage(PATH).title };
}

/** One of Chapter's pages in the Settings window (3F, #6456): `/settings/chapter/<page>`. */
export default async function NewFrappChapterSettingsPage({ params }: Props) {
  const { page } = await params;
  if (!settingsPageBySlug("chapter", page)) notFound();
  return <SettingsWindow area="chapter" slug={page} />;
}
