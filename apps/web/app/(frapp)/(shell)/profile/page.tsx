import type { Metadata } from "next";
import { Suspense } from "react";
import { DirectoryPage } from "@/frapp/directory/directory-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/profile";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Your Profile in the new Frapp (Stage 3, #6454 step 3D5): the Directory
 * with your own page open beside it (R9bBeside). Served at `/profile` to an
 * account previewing the new app. The page reads its address, so it waits
 * inside a Suspense boundary.
 */
export default function NewFrappProfilePage() {
  return (
    <Suspense>
      <DirectoryPage own />
    </Suspense>
  );
}
