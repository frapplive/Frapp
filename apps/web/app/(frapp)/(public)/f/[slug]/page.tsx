"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { InterestFormPage } from "@/frapp/recruitment/public/interest-form-page";

/**
 * A chapter's interest form in the new look (3G9, #7422), served at
 * `/f/<slug>`. `?src=` carries the QR
 * code's source label. It opens signed out
 * (`lib/auth/open-pages.ts`).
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
