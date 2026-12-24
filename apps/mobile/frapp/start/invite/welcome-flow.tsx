import { useCallback, useEffect } from "react";
import { Redirect, useRouter } from "expo-router";
import { yourFrame } from "@repo/hooks/start-house";
import { useOwnRoom, useWelcomeFlow } from "@repo/hooks/use-welcome-flow";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { usePushPrimer } from "@/lib/notifications/use-push-primer";
import { useLatestTrack } from "@/lib/use-latest-track";
import { HOME_PATH } from "../../shell/places";
import { useHeldPhoto } from "../held-photo";
import { useLeaving } from "../leaving";
import { NameStep } from "../name-step";
import { SIGN_IN_FLOW_PATH } from "../paths";
import { Stage } from "../stage";
import { NotificationsStep } from "./notifications-step";

type WelcomeProps = {
  /** Their name alone, for a member who has long finished joining (#8209). */
  nameOnly?: boolean;
};

/**
 * `/welcome`: what is left to do for a member who hasn't finished joining (they
 * left halfway), in their own chapter's room (`useWelcomeFlow`): their name,
 * where it was never given, and then notifications. The gate brings them here.
 */
export function WelcomeFlow({ nameOnly = false }: WelcomeProps) {
  const { status } = useAuthSession();
  if (status === "unauthenticated") {
    return <Redirect href={SIGN_IN_FLOW_PATH} />;
  }
  return status === "authenticated" ? <Welcome nameOnly={nameOnly} /> : null;
}

function Welcome({ nameOnly }: Required<WelcomeProps>) {
  const router = useRouter();
  const goHome = useCallback(() => router.replace(HOME_PATH), [router]);
  const photo = useHeldPhoto();
  const leaving = useLeaving();
  const primer = usePushPrimer();
  const room = useOwnRoom();
  const track = useLatestTrack();
  const { step, named, doing, give } = useWelcomeFlow({
    nameOnly,
    photo,
    track,
  });
  const done = nameOnly && step === "named";
  useEffect(() => {
    if (done) goHome();
  }, [done, goHome]);

  if (step === "name") {
    return (
      <>
        <NameStep
          named={named}
          photo={photo}
          room={(you) => room(you)}
          action={START_WORDS.continue}
          doing={doing}
          onAction={give}
          menu={leaving.menu}
        />
        {leaving.dialog}
      </>
    );
  }
  const you = named.known
    ? yourFrame({ ...named.name, photo: photo.print ?? named.photo })
    : null;
  if (step === "reading" || nameOnly) {
    return (
      <Stage step="reading" label={START_WORDS.brand} view={room(you)}>
        {null}
      </Stage>
    );
  }
  return (
    <NotificationsStep
      primer={primer}
      view={room(you, { isIn: true })}
      onDone={goHome}
      leavable
    />
  );
}
