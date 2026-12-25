import type { Metadata } from "next";
import { ChapterNight } from "../../components/building/chapter-night";
import words from "../../components/building/words.module.css";
import { ContractDesk } from "../../components/documents/contract-desk";
import { CorkBoard } from "../../components/documents/cork-board";
import { FileRoom } from "../../components/documents/file-room";
import { KeysRoom } from "../../components/documents/keys-room";
import { MinutesRoom } from "../../components/documents/minutes-room";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Chapter documents · Frapp",
  description:
    "Documents for fraternity and sorority chapters. Keep every file in one place, pick who can open each folder, and ask what a file says.",
  path: ROUTES.documents,
});

/**
 * The Documents page (`spec/ui/landing/README.md` § Tasks, Documents and Ask):
 * a chapter's files, from the cabinets they're kept in to the desk somebody
 * reads one at. Everybody in it is made up.
 */
export default function DocumentsPage() {
  return (
    <SiteShell
      boards={false}
      ending={
        <ChapterNight title="Start with your bylaws" path={ROUTES.documents} />
      }
    >
      <div className={words.words}>
        <FileRoom startUrl={landingAuthUrls().startUrl} />
        <KeysRoom />
        <MinutesRoom />
        <CorkBoard />
        <ContractDesk />
      </div>
    </SiteShell>
  );
}
