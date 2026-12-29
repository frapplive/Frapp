"use client";

import { Suspense, useContext, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { isNameOnlyVisit, NAME_ONLY_PARAM } from "@repo/hooks";
import { yourFrame } from "@repo/hooks/start-house";
import { useOwnRoom, useWelcomeFlow } from "@repo/hooks/use-welcome-flow";
import { START_WORDS } from "@repo/validation";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { CHAT_PATH } from "../../shell/pages";
import { useOwnEmail } from "../gate/own-email";
import { useHeldPhoto } from "../held-photo";
import { useLeaving } from "../leaving";
import { NameStep } from "../name-step";
import { Stage } from "../stage";
import { FinishStep } from "./finish-step";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * `/welcome`: what is left to do for a member who hasn't finished joining, in
 * their own chapter's room (`useWelcomeFlow`), the web's twin of the phone's
 * `frapp/start/invite/welcome-flow.tsx`. The web has only their name to ask
 * for, where it was never given. The gate brings them here, and with
 * `?only=name` a member who has long finished joining (#8209).
 */
export function WelcomePage() {
  return (
    <Suspense>
      <Welcome />
    </Suspense>
  );
}

function Welcome() {
  const router = useRouter();
  const nameOnly = isNameOnlyVisit(useSearchParams().get(NAME_ONLY_PARAM));
  const track = useContext(AnalyticsContext);
  const photo = useHeldPhoto();
  const room = useOwnRoom();
  const leaving = useLeaving(useOwnEmail());
  const { step, named, doing, give } = useWelcomeFlow({
    nameOnly,
    photo,
    track: (event, properties) => track?.(event, properties),
  });
  const goIn = () => router.replace(CHAT_PATH);
  const done = nameOnly && step === "named";
  useEffect(() => {
    if (done) router.replace(CHAT_PATH);
  }, [done, router]);

  if (step === "name") {
    return (
      <NameStep
        named={named}
        photo={photo}
        room={(you) => room(you)}
        action={START_WORDS.continue}
        doing={doing}
        onAction={give}
        menu={leaving.menu}
        layers={leaving.dialog}
      />
    );
  }
  const you = named.known
    ? yourFrame({ ...named.name, photo: photo.print ?? named.photo })
    : null;
  if (step === "named" && !nameOnly) {
    return <FinishStep view={room(you, { isIn: true })} onIn={goIn} />;
  }
  return (
    <Stage step="reading" label={START_WORDS.brand} view={room(you)}>
      {null}
    </Stage>
  );
}
