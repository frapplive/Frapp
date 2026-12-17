"use client";

import { FrappError } from "@/frapp/root/frapp-error";

/** A new-tree page served to every browser that throws: the new look, with no shell. */
export default function NewFrappOpenPageError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <FrappError {...props} inShell={false} />;
}
