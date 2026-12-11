"use client";

import { FrappError } from "@/frapp/root/frapp-error";

/** A new-tree page outside the shell that throws: the new look, with no shell. */
export default function NewFrappStandalonePageError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <FrappError {...props} inShell={false} />;
}
