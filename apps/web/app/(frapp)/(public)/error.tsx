"use client";

import { FrappError } from "@/frapp/root/frapp-error";

/** A public new-tree page that throws: the new look, with no shell. */
export default function NewFrappPublicPageError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <FrappError {...props} inShell={false} />;
}
