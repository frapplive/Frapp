import type { Metadata } from "next";
import { CouncilRecruitmentPage } from "@/frapp/council/recruitment-page";
import { shellPage } from "@/frapp/shell/pages";

export const metadata: Metadata = {
  title: shellPage("/recruitment").title,
};

/**
 * A council's Recruitment, its master list (#8788), served at
 * `/recruitment`. A chapter's is at `/rush`; the gate sends a chapter's space
 * home from here (`COUNCIL_ONLY_ROUTES`).
 */
export default function NewFrappCouncilRecruitmentPage() {
  return <CouncilRecruitmentPage />;
}
