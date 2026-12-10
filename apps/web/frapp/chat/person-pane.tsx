"use client";

import { useDirectory } from "@repo/hooks";
import { MemberPane } from "../directory/member-pane";
import { ProfilePane } from "../profile/profile-pane";
import { useChapterModules } from "./chapter-modules";

/**
 * A member's profile beside a conversation (#3726, #7590): what a press on
 * a sender's name or face, or on an `@` chip, opens, the way Slack opens a
 * member's profile in its right-hand pane and today's chat opens its member
 * card. It is the Directory's own member pane (your own Profile for you),
 * so it reads, and offers, exactly what the Directory does.
 */
export function PersonPane({
  userId,
  viewerId,
  onClose,
  back,
}: {
  userId: string;
  viewerId: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const modules = useChapterModules();
  const ready = modules.status === "ready";
  const dir = useDirectory({
    list: "actives",
    sort: null,
    pointsOn: ready && modules.isEnabled("points"),
    serviceOn: ready && modules.isEnabled("hours"),
  });
  return userId === viewerId ? (
    <ProfilePane dir={dir} onClose={onClose} back={back} />
  ) : (
    <MemberPane
      key={userId}
      userId={userId}
      dir={dir}
      gone={false}
      onClose={onClose}
      back={back}
    />
  );
}
