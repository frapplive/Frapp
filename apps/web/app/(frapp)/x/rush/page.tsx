import type { Metadata } from "next";
import { Suspense } from "react";
import { RecruitmentPage } from "@/frapp/recruitment/recruitment-page";
import { shellPage } from "@/frapp/shell/pages";

export const metadata: Metadata = { title: shellPage("/rush").title };

/**
 * Recruitment in the new Frapp (#6457), served at `/rush` to an account
 * previewing the new app. The page reads its address (`?prospect=`), so it
 * waits inside a Suspense boundary.
 */
export default function NewFrappRushPage() {
  return (
    <Suspense>
      <RecruitmentPage />
    </Suspense>
  );
}
