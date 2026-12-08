import type { Metadata } from "next";
import { Suspense } from "react";
import { ResourcesPage } from "@/frapp/resources/resources-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/documents";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Resources in the new Frapp (Stage 3C, #6453: 3C2 to 3C5), served at
 * `/documents` to an account previewing the new app. The page reads its
 * address (`?folder=`), so it waits inside a Suspense boundary.
 */
export default function NewFrappDocumentsPage() {
  return (
    <Suspense>
      <ResourcesPage />
    </Suspense>
  );
}
