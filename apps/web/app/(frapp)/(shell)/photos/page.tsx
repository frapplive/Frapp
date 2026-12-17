import type { Metadata } from "next";
import { Suspense } from "react";
import { PhotosPage } from "@/frapp/photos/photos-page";
import { shellPage } from "@/frapp/shell/pages";

export const metadata: Metadata = { title: shellPage("/photos").title };

/**
 * Photos in the new Frapp (3H, #7694), served at `/photos` to an account
 * previewing the new app. The page reads its address (`?album=`,
 * `&panel=add`), so it waits inside a Suspense boundary.
 */
export default function NewFrappPhotosPage() {
  return (
    <Suspense>
      <PhotosPage />
    </Suspense>
  );
}
