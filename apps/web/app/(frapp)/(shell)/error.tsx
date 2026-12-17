"use client";

import { FrappError } from "@/frapp/root/frapp-error";

/** A new-tree page that throws: the new look, inside the shell (#6447). */
export default function NewFrappPageError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <FrappError {...props} inShell />;
}
