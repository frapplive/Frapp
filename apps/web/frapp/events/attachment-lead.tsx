import type { ReactNode } from "react";
import type { FileKind } from "@repo/hooks/document-library";
import type { FrappLinkKind } from "@repo/validation";
import { FileLead } from "../resources/resource-rows";
import { Face } from "../ui/face";
import { S } from "../ui/symbol";

/** Each kind's symbol; the phone's `attachment-lead.tsx` draws the same. */
const KIND_ICONS: Record<FrappLinkKind, ReactNode> = {
  link: <S.link aria-hidden="true" />,
  document: <S.document aria-hidden="true" />,
  minutes: <S.minutes aria-hidden="true" />,
  event: <S.event aria-hidden="true" />,
  message: <S.message aria-hidden="true" />,
};

/** What an attachment is, on a tile: a file by its own kind, as Resources. */
export function AttachmentLead({
  kind,
  file,
  size = "base",
}: {
  kind: FrappLinkKind;
  file: FileKind | null;
  /** `small` in a line of controls, where a file is its symbol. */
  size?: "small" | "base";
}) {
  return file && size === "base" ? (
    <FileLead kind={file} />
  ) : (
    <span aria-hidden="true" className="fr:flex fr:shrink-0">
      <Face name={null} shape="thing" size={size}>
        <span className="fr:grid fr:place-items-center fr:[&>svg]:size-icon-small">
          {KIND_ICONS[kind]}
        </span>
      </Face>
    </span>
  );
}
