"use client";

// The new tree's stylesheet: this boundary sits above the layout that
// imports it, and today's root boundary would bring today's instead.
import "@/frapp/frapp.css";
import { FrappError } from "@/frapp/root/frapp-error";

/**
 * The new tree's layout throwing (its root, its gates or its shell): the
 * new look, on a window of its own (#6447). Today's `app/error.tsx` would
 * draw today's page, with today's stylesheet, outside every provider.
 */
export default function NewFrappError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <FrappError {...props} inShell={false} />;
}
