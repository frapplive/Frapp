import type { Metadata } from "next";
import { Suspense } from "react";
import { DirectoryPage } from "@/frapp/directory/directory-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/members";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * The Directory in the new Frapp (Stage 3, #6454 steps 3D2 to 3D4): the
 * chapter's actives, alumni and invites, with a member open beside them.
 * Served at `/members` to an account previewing the new app. The page reads
 * its address, so it waits inside a Suspense boundary.
 */
export default function NewFrappMembersPage() {
  return (
    <Suspense>
      <DirectoryPage />
    </Suspense>
  );
}
