import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  PHONE_DOWNLOAD_LABEL,
  RESOURCE_MENU_LABELS,
  resourcePlaceOf,
  useResourceFile,
  useResourcesData,
  type ResourceDocumentRow,
} from "@repo/hooks";
import {
  classifyFile,
  driveLink,
  isDriveCopy,
} from "@repo/hooks/document-library";
import { useFileLink } from "@repo/hooks/file-link";
import { useHeldLink } from "@repo/hooks/held-link";
import { previewLabel } from "@repo/hooks/preview-kind";
import { asRoute } from "@/lib/href";
import { documentExtension } from "@/lib/more/document-file";
import { color, size, space, text } from "@repo/theme/phone";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { useFloatingBarRoom } from "@repo/ui/phone/bar-foot";
import { BarTeller, useWayBack } from "@repo/ui/phone/bar-host";
import { Header } from "../ui/header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Symbol } from "@repo/ui/phone/symbol";
import { FILE_NAME_LINES, FileFrame } from "./file-frame";
import { ImageFile } from "./image-file";
import { viewerDraws } from "./open-file";
import { type FileFrom, useLinkRecord } from "@repo/hooks/file-opened";
import { FileSkeleton, PdfFile, canDrawPdf } from "./pdf-file";
import { useResourceMenu } from "./resource-menu";

/**
 * A file opened from Resources on the phone (3C8, #7300; R4Phones2), at
 * `/resource-file?id=<id>`, pushed over Resources by a tap: web's
 * `resources/resource-file.tsx` on a phone. Its top says its name, what it
 * is and the folder it is in, with its one menu beside them. The bar holds
 * Back to that folder, the page being read, and Save or share.
 *
 * A PDF is drawn by pdf.js in our own page in the WebView (`pdf-file.tsx`)
 * and a photo natively (`image-file.tsx`), each from its bytes; neither
 * loads the file as a page (`chapter-docs.md` § Two links). A Word, Excel or
 * PowerPoint file is drawn as its PDF copy is. A file that can't be previewed
 * (a PDF on a build without the WebView is one) says so, and on a Drive copy
 * the bar's main button is Open in Google Drive, with Save or share beside it.
 * A meeting's minutes are no file: they open their meeting.
 */
export function ResourceFileScreen({
  id,
  from,
  onBack,
}: {
  id: string;
  /** Where it was opened, for the record of how that went (`file-opened`). */
  from: FileFrom;
  onBack: () => void;
}) {
  const data = useResourcesData();
  const menu = useResourceMenu(data, null);
  const index = data.index;
  const { doc, waiting, failed } = useResourceFile(id, index, {
    opening: true,
  });
  const minutes = doc?.meeting_id ?? null;
  // Minutes are no file: their address opens them where Resources' rows
  // do, once the minutes read says where that is.
  const minutesRoute =
    minutes && menu.minutesSettled ? menu.minutesRoute(minutes) : null;
  useEffect(() => {
    if (minutesRoute) router.replace(asRoute(minutesRoute));
  }, [minutesRoute]);

  const place = index && doc ? resourcePlaceOf(index, doc) : null;
  const backTo = place?.label ?? RESOURCES_WORDS.resources;

  const file = doc && index && !minutes ? doc : null;
  // For the bar, which offers Google Drive first over a file that isn't drawn.
  const { as } = useLinkToDraw(file);

  const back = useWayBack({ backTo, onBack });
  const [reading, setReading] = useState<Reading>(null);

  let body: ReactNode;
  if (data.failed) {
    body = (
      <View style={styles.failed}>
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
      </View>
    );
  } else if (!index || minutes || waiting) {
    body = <FileSkeleton />;
  } else if (failed) {
    body = (
      <View style={styles.failed}>
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={failed.error}
          retrying={failed.retrying}
          onRetry={failed.retry}
        />
      </View>
    );
  } else if (!doc) {
    body = <EmptyLine line={RESOURCES_WORDS.noSuchFile} />;
  } else {
    // Keyed by the file, so opening another starts its own viewer.
    body = (
      <FilePreview key={doc.id} doc={doc} from={from} onPage={setReading} />
    );
  }

  return (
    <FileFrame
      back={back}
      header={
        <Header
          title={doc?.title ?? RESOURCES_WORDS.resources}
          titleLines={FILE_NAME_LINES}
          line={
            file
              ? RESOURCES_WORDS.fileIn(
                  classifyFile(file).label,
                  backTo,
                  isDriveCopy(file),
                )
              : undefined
          }
          more={file && index ? menu.fileEntries(index, file) : undefined}
        />
      }
    >
      {body}
      <BarTeller
        bar={{
          fact: reading
            ? { title: RESOURCES_WORDS.pageOf(reading.page, reading.pages) }
            : null,
          ...(file ? fileActions(file, menu, as !== "none") : {}),
        }}
      />
      {menu.dialogs}
    </FileFrame>
  );
}

/** The page of a PDF being read, once it is drawn. */
type Reading = { page: number; pages: number } | null;

/**
 * What the bar offers for an open file: Save or share, except that a Drive
 * copy the phone can't draw is opened in Google Drive first.
 */
function fileActions(
  doc: ResourceDocumentRow,
  menu: Pick<ReturnType<typeof useResourceMenu>, "shareFile" | "openPage">,
  drawn: boolean,
): Pick<BarAsks, "main" | "options"> {
  const drive = driveLink(doc);
  const share = {
    label: PHONE_DOWNLOAD_LABEL,
    symbol: "share" as const,
    onPress: () => menu.shareFile(doc),
  };
  if (!drive || drawn) {
    return { main: share };
  }
  return {
    main: {
      label: RESOURCE_MENU_LABELS["open-in-drive"],
      onPress: () => menu.openPage(drive),
    },
    options: [share],
  };
}

/**
 * What this phone draws a file from. The tap's rule, so a file that grew past
 * the cap while open (a new version) or a link straight here never draws what
 * a tap wouldn't. Only a file that is drawn asks for its link.
 */
function useLinkToDraw(doc: ResourceDocumentRow | null) {
  return useFileLink(doc, {
    draws: !!doc && viewerDraws(doc, { drawsPdf: canDrawPdf() }),
  });
}

/** The file itself: drawn, or the card for one the phone doesn't draw. */
function FilePreview({
  doc,
  from,
  onPage,
}: {
  doc: ResourceDocumentRow;
  from: FileFrom;
  onPage: (at: Reading) => void;
}) {
  const link = useLinkToDraw(doc);
  const { url, attempt, retry } = useHeldLink(link, link.url);
  const type = documentExtension(doc);
  const [openedAt] = useState(() => Date.now());
  useLinkRecord(
    url ? "here" : link.stands === "here" && link.url ? "coming" : link.stands,
    { from, type },
  );

  if (link.as === "none") return <NoPreview doc={doc} />;
  if (link.failed && !url) {
    return (
      <View style={styles.failed}>
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={link.error}
          retrying={link.isFetching}
          onRetry={retry}
        />
      </View>
    );
  }
  if (!url) return <FileSkeleton />;
  if (link.as === "image") {
    return (
      <ImageFile
        key={attempt}
        url={url}
        title={doc.title}
        from={from}
        type={type}
        bytes={doc.byte_size ?? null}
        onRetry={retry}
      />
    );
  }
  return (
    <PdfFile
      key={attempt}
      docId={doc.id}
      from={from}
      type={link.copied ? type : undefined}
      since={link.copied && attempt === 0 ? openedAt : undefined}
      url={url}
      freshUrl={link.freshUrl}
      onPage={onPage}
      onRetry={retry}
    />
  );
}

function NoPreview({ doc }: { doc: ResourceDocumentRow }) {
  const room = useFloatingBarRoom();
  return (
    <View style={[styles.card, { paddingBottom: room }]}>
      {driveLink(doc) ? (
        <Symbol name="drive" size="large" tint={color.textFaint} />
      ) : null}
      <Text style={styles.cardTitle}>
        {RESOURCES_WORDS.cantPreview(previewLabel(doc))}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  failed: { paddingTop: size.screenInset },
  card: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  cardTitle: { ...text("body"), color: color.text, textAlign: "center" },
});
