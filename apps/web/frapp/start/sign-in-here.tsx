"use client";

import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { SignInSteps, useWebSignIn } from "./sign-in-steps";
import { Says } from "./words";

/**
 * Signing in on a page an emailed link opens, at Frapp's house and with what
 * the page is over the ways in. Such a page asks for the sign-in itself,
 * since a trip to `/sign-in` would lose what its link carries.
 */
export function SignInHere({
  title,
  line,
  path,
  onStart,
  onSignedIn,
}: {
  title: string;
  line: string;
  /** The page's own address, which Apple and Google come back to. */
  path: string;
  /** A way in was picked: whatever has to outlive leaving the page. */
  onStart?: () => void;
  onSignedIn: () => void;
}) {
  const flow = useWebSignIn({
    screen: path,
    returnTo: path,
    onStart,
    onSignedIn,
  });
  return (
    <SignInSteps
      flow={flow}
      house={FRAPP_HOUSE}
      label={title}
      first={<Says title={title} line={line} />}
    />
  );
}
