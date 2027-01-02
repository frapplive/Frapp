"use client";

import {
  RESOURCES_WORDS,
  backworkViewer,
  resourcesViews,
  useBackworkLibrary,
  type LibraryRow,
} from "@repo/hooks";
import { useBackworkFileLink } from "@repo/hooks/file-link";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { useShellLook } from "@repo/hooks/shell-look";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { useSearchParams } from "@repo/ui/web/page-move";
import { usePaidWriteHold } from "../../chat/chapter-modules";
import { useLeaveUnopened } from "../../shell/opening-form";
import { useAddress } from "../../shell/use-address";
import { useShellAccess } from "../../shell/use-shell-access";
import { useFileFrom } from "../file-from";
import { FilePreview } from "../file-preview";
import { FileSkeleton } from "../file-view";
import { FilePane } from "../resource-file";
import { BackworkFailed } from "./backwork-failed";
import { useBackworkMenu } from "./backwork-menu";

/**
 * A Backwork file opened, at `/documents?view=backwork&document=<id>`, over
 * the class or the page it was pressed on: the viewer a file of Resources
 * opens in, with the file's own Backwork menu, where Download is.
 */
export function BackworkFileRecord() {
  const id = useSearchParams().get(WEB_ADDRESS_PARAMS.documents.document);
  const checked = useGateOpen();
  const has = resourcesViews(useShellLook().access).includes("backwork");
  useLeaveUnopened(checked && !has);
  return checked && has && id ? (
    <BackworkFile id={id} />
  ) : (
    <FilePane title={RESOURCES_WORDS.backwork}>
      <FileSkeleton />
    </FilePane>
  );
}

function BackworkFile({ id }: { id: string }) {
  const { finish } = useAddress();
  const { access } = useShellAccess();
  const { hold } = usePaidWriteHold();
  const library = useBackworkLibrary(true);
  const menu = useBackworkMenu(
    library,
    backworkViewer(access.permissions),
    hold,
    () => finish(),
  );
  const row = library.rows?.find(({ resource }) => resource.id === id);

  let body;
  if (row) {
    body = <BackworkPreview row={row} onDownload={() => menu.download(row)} />;
  } else if (library.rows) {
    body = (
      <div className="fr:px-pane-pad">
        <EmptyLine line={RESOURCES_WORDS.noSuchFile} flush />
      </div>
    );
  } else if (library.failed) {
    body = (
      <div className="fr:px-pane-pad fr:pt-4">
        <BackworkFailed library={library} />
      </div>
    );
  } else {
    body = <FileSkeleton />;
  }
  return (
    <FilePane
      title={row?.title ?? RESOURCES_WORDS.backwork}
      more={row ? menu.entries(row) : undefined}
    >
      {body}
      {menu.dialogs}
    </FilePane>
  );
}

function BackworkPreview({
  row,
  onDownload,
}: {
  row: LibraryRow;
  onDownload: () => void;
}) {
  const from = useFileFrom(row.resource.id);
  return (
    <FilePreview
      file={{ title: row.title, storage_path: row.resource.storage_path }}
      link={useBackworkFileLink(row.resource)}
      // A search of Resources finds Backwork too.
      from={from === "documents" ? "backwork" : from}
      onDownload={onDownload}
    />
  );
}
