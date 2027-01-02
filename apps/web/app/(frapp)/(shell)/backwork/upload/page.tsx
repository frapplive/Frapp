import type { Metadata } from "next";
import { Suspense } from "react";
import { BackworkUploadPage } from "@/frapp/resources/backwork/backwork-upload-page";
import { shellPage } from "@/frapp/shell/pages";

// "/backwork/upload" (`BACKWORK_UPLOAD_PATH`), written out: the route walk
// reads this file for the address it is served at.
export const metadata: Metadata = {
  title: shellPage("/backwork/upload").title,
};

export default function NewFrappBackworkUploadPage() {
  return (
    <Suspense>
      <BackworkUploadPage />
    </Suspense>
  );
}
