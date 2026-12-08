"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { InterestFormPage } from "@/frapp/recruitment/public/interest-form-page";

/**
 * A chapter's interest form in the new look (3G9, #7422), served at
 * `/f/<slug>` to a browser previewing the new app. `?src=` carries the QR
 * code's source label. Signed out: `/f` is not one of `proxy.ts`'s gated
 * prefixes.
 */
function InterestFormRoute() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  return (
    <InterestFormPage slug={params.slug ?? ""} src={searchParams.get("src")} />
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <InterestFormRoute />
    </Suspense>
  );
}
