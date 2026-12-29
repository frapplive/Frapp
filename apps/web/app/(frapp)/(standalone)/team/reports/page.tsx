import type { Metadata } from "next";
import { TEAM_REPORT_WORDS } from "@repo/validation";
import { TeamReportsPage } from "@/frapp/team/reports-page";

export const metadata: Metadata = { title: TEAM_REPORT_WORDS.title };

/**
 * Where Frapp's team handles what's reported between chapters, from the email
 * about it. Outside the shell, since someone on the team may have no chapter.
 */
export default function NewFrappTeamReportsPage() {
  return <TeamReportsPage />;
}
