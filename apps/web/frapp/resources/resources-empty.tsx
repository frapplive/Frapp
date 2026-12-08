"use client";

import { FileText, Folder, Triangle, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  RESOURCES_WORDS,
  offersDayOne,
  resourcesDayOne,
  type ResourceViewer,
} from "@repo/hooks";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { PLACE_PATHS } from "../shell/pages";
import { todaysPage } from "./resource-paths";

/**
 * Resources on day one (R4Empty for an officer, R4Phones3 for a member).
 * An officer is offered the three ways files arrive, each only to whoever
 * may use it: the chapter's Google Drive folder, files from this computer,
 * and a folder made in Frapp, then where minutes will go. A member is
 * offered nothing: "Nothing to do here yet, so nothing is offered."
 *
 * Each way in opens today's page for now (3C6 builds Upload and New
 * folder here, 3C11 the Drive connection).
 */
export function ResourcesEmpty({ viewer }: { viewer: ResourceViewer }) {
  const router = useRouter();
  const dayOne = resourcesDayOne(viewer);
  const officer = offersDayOne(dayOne);
  const go = (extra?: Record<string, string>) =>
    router.push(todaysPage(PLACE_PATHS.resources, extra));

  return (
    <div
      className={
        officer
          ? "fr:flex fr:shrink-0 fr:flex-col fr:gap-5 fr:pt-6"
          : "fr:flex fr:flex-col fr:items-center fr:gap-2 fr:pt-16 fr:text-center"
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <h2 className="fr:m-0 fr:text-display">
          {RESOURCES_WORDS.noDocuments}
        </h2>
        <p className="fr:m-0 fr:text-label fr:text-text-muted">
          {officer ? RESOURCES_WORDS.dayOneOfficer : RESOURCES_WORDS.dayOneMember}
        </p>
      </div>
      {officer ? (
        <>
          <Group>
            {dayOne.drive ? (
              <Row
                lead={
                  <Face name={RESOURCES_WORDS.drive} shape="thing" size="medium">
                    <Triangle aria-hidden="true" />
                  </Face>
                }
                title={RESOURCES_WORDS.drive}
                meta={RESOURCES_WORDS.driveLine}
                trailing={
                  <Button size="small" onClick={() => go()}>
                    {RESOURCES_WORDS.connect}
                  </Button>
                }
              />
            ) : null}
            {dayOne.upload ? (
              <Row
                lead={
                  <Face name={RESOURCES_WORDS.computer} shape="thing" size="medium">
                    <Upload aria-hidden="true" />
                  </Face>
                }
                title={RESOURCES_WORDS.computer}
                meta={RESOURCES_WORDS.computerLine}
                trailing={
                  <Button size="small" onClick={() => go({ panel: "upload" })}>
                    {RESOURCES_WORDS.upload}
                  </Button>
                }
              />
            ) : null}
            {dayOne.folder ? (
              <Row
                lead={
                  <Face name={RESOURCES_WORDS.frappFolder} shape="thing" size="medium">
                    <Folder aria-hidden="true" />
                  </Face>
                }
                title={RESOURCES_WORDS.frappFolder}
                trailing={
                  <Button size="small" onClick={() => go()}>
                    {RESOURCES_WORDS.newFolder}
                  </Button>
                }
              />
            ) : null}
          </Group>
          <p className="fr:m-0 fr:flex fr:items-center fr:gap-3.5 fr:px-control-inset fr:text-label fr:text-text-muted">
            <Face name={RESOURCES_WORDS.minutesLine} shape="thing" size="medium">
              <FileText aria-hidden="true" />
            </Face>
            {RESOURCES_WORDS.minutesLine}
          </p>
        </>
      ) : null}
    </div>
  );
}
