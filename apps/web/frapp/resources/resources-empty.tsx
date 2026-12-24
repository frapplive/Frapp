"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  RESOURCES_WORDS,
  offersDayOne,
  resourcesDayOne,
  useGoogleDriveStatus,
  type ResourceViewer,
} from "@repo/hooks";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { S } from "../ui/symbol";
import { ConnectDriveDialog } from "./drive-connect";
import type { useResourceMenu } from "./resource-menu";
import { uploadPath } from "./resource-paths";

/**
 * Resources on day one (R4Empty for an officer, R4Phones3 for a member).
 * An officer is offered the three ways files arrive, each only to whoever
 * may use it: the chapter's Google Drive folder, files from this computer,
 * and a folder made in Frapp, then where minutes will go. A member is
 * offered nothing: "Nothing to do here yet, so nothing is offered."
 *
 * Each way in is built here: Connect asks for the folder's link (3C11,
 * #7303), Upload opens the upload and New folder its dialog (3C6, #7298).
 */
export function ResourcesEmpty({
  viewer,
  menu,
}: {
  viewer: ResourceViewer;
  menu: ReturnType<typeof useResourceMenu>;
}) {
  const router = useRouter();
  const dayOne = resourcesDayOne(viewer);
  const officer = offersDayOne(dayOne);
  const [connecting, setConnecting] = useState(false);
  // Connect only where this server offers Google Drive, as today's Drive
  // panel decides (`driveFolderShown`).
  const drive = useGoogleDriveStatus({ enabled: dayOne.drive });
  const offersDrive = dayOne.drive && drive.data?.available === true;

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
        {officer ? null : (
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {RESOURCES_WORDS.dayOneMember}
          </p>
        )}
      </div>
      {officer ? (
        <>
          <Group>
            {offersDrive ? (
              <Row
                lead={
                  <Face
                    name={RESOURCES_WORDS.drive}
                    shape="thing"
                    size="medium"
                  >
                    <S.drive aria-hidden="true" />
                  </Face>
                }
                title={RESOURCES_WORDS.drive}
                meta={RESOURCES_WORDS.driveLine}
                trailing={
                  <Button size="small" onClick={() => setConnecting(true)}>
                    {RESOURCES_WORDS.connect}
                  </Button>
                }
              />
            ) : null}
            {dayOne.upload ? (
              <Row
                lead={
                  <Face
                    name={RESOURCES_WORDS.computer}
                    shape="thing"
                    size="medium"
                  >
                    <S.upload aria-hidden="true" />
                  </Face>
                }
                title={RESOURCES_WORDS.computer}
                meta={RESOURCES_WORDS.computerLine}
                trailing={
                  <Button
                    size="small"
                    onClick={() => router.push(uploadPath(null))}
                  >
                    {RESOURCES_WORDS.upload}
                  </Button>
                }
              />
            ) : null}
            {dayOne.folder ? (
              <Row
                lead={
                  <Face
                    name={RESOURCES_WORDS.frappFolder}
                    shape="thing"
                    size="medium"
                  >
                    <S.folder aria-hidden="true" />
                  </Face>
                }
                title={RESOURCES_WORDS.frappFolder}
                trailing={
                  <Button size="small" onClick={() => menu.newFolder(null)}>
                    {RESOURCES_WORDS.newFolder}
                  </Button>
                }
              />
            ) : null}
          </Group>
          <p className="fr:m-0 fr:flex fr:items-center fr:gap-3.5 fr:px-control-inset fr:text-label fr:text-text-muted">
            <Face
              name={RESOURCES_WORDS.minutesLine}
              shape="thing"
              size="medium"
            >
              <S.document aria-hidden="true" />
            </Face>
            {RESOURCES_WORDS.minutesLine}
          </p>
        </>
      ) : null}
      <ConnectDriveDialog
        open={connecting}
        onClose={() => setConnecting(false)}
      />
    </div>
  );
}
