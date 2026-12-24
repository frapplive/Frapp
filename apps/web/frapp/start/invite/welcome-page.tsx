"use client";

import { Suspense, useContext, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { isNameOnlyVisit, NAME_ONLY_PARAM } from "@repo/hooks";
import { yourFrame } from "@repo/hooks/start-house";
import {
  useFinishJoining,
  useOwnRoom,
  useWelcomeFlow,
} from "@repo/hooks/use-welcome-flow";
import { START_WORDS } from "@repo/validation";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { CHAT_PATH } from "../../shell/pages";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { Stage } from "../stage";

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
  const finish = useFinishJoining();
  const { step, named, doing, give } = useWelcomeFlow({
    nameOnly,
    photo,
    track: (event, properties) => track?.(event, properties),
  });
  const done = step === "named";
  useEffect(() => {
    if (!done) return;
    let live = true;
    void (nameOnly ? Promise.resolve() : finish()).then(() => {
      if (live) router.replace(CHAT_PATH);
    });
    return () => {
      live = false;
    };
  }, [done, nameOnly, finish, router]);

  if (step === "name") {
    return (
      <NameStep
        named={named}
        photo={photo}
        room={(you) => room(you)}
        action={START_WORDS.continue}
        doing={doing}
        onAction={give}
      />
    );
  }
  const you = named.known
    ? yourFrame({ ...named.name, photo: photo.print ?? named.photo })
    : null;
  return (
    <Stage
      step="reading"
      label={START_WORDS.brand}
      view={room(you, { isIn: done && !nameOnly })}
    >
      {null}
    </Stage>
  );
}
