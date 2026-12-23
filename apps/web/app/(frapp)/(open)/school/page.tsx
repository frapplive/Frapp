import type { Metadata } from "next";
import { SCHOOL_PAGE_WORDS } from "@repo/hooks/council-school";
import { CouncilSchoolPage } from "@/frapp/council/school-page";

export const metadata: Metadata = { title: SCHOOL_PAGE_WORDS.title };

/**
 * What a council shares with its school (#8827), from the email a council's
 * officer sends by adding the address. Open to a signed-out browser, since
 * the page asks for the sign-in itself.
 */
export default function NewFrappSchoolPage() {
  return <CouncilSchoolPage />;
}
