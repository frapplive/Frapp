import { useCallback, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  PHONE_DOWNLOAD_LABEL,
  RESOURCE_MENU_LABELS,
  resourcePlaceOf,
  selectDownloadUrl,
  useDocument,
  useResourcesData,
  type ResourceDocumentRow,
} from "@repo/hooks";
import {
  classifyFile,
  driveLink,
  isDriveCopy,
} from "@repo/hooks/document-library";
import { previewKind, previewLabel } from "@repo/hooks/preview-kind";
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
import { type WayBack, WayBackPlace } from "@repo/ui/phone/way-back";
import { ImageFile } from "./image-file";
import { viewerDraws } from "./open-file";
import { useLinkRecord } from "./opening-record";
import { FileSkeleton, PdfFile, canDrawPdf } from "./pdf-file";
import { useResourceMenu } from "./resource-menu";
import { dropComingShare } from "./share-one-sheet";
import { Wash } from "@repo/ui/phone/wash";

/**
 * A file opened from Resources on the phone (3C8, #7300; R4Phones2), at
 * `/resource-file?id=<id>`, pushed over Resources by a tap: web's
 * `resources/resource-file.tsx` on a phone. Its top says its name, what it
 * is and the folder it is in, with its one menu beside them. The bar holds
 * Back to that folder, the page being read, and Save or share.
 *
 * A PDF is drawn by pdf.js in our own page in the WebView (`pdf-file.tsx`)
 * and a photo natively (`image-file.tsx`), each from its bytes; neither
 * loads the file as a page (`chapter-docs.md` § Two links). A file that
 * can't be previewed (a Sheet, a Word file, or a PDF on a build without the
 * WebView) says so, and on a Drive copy the bar's main button is Open in
 * Google Drive, with Save or share beside it. A meeting's minutes are no file: they open their
 * meeting.
 */
export function ResourceFileScreen({
  id,
  onBack,
}: {
  id: string;
  onBack: () => void;
}) {
  // An open file drops a sheet still on its way from an earlier tap, wherever
  // that was, so it never lands over this one.
  useEffect(() => dropComingShare(), [id]);
  const data = useResourcesData();
  const menu = useResourceMenu(data, null);
  const index = data.index;
  const doc = index?.documents.find((row) => row.id === id) ?? null;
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
  } else if (!index || minutes) {
    body = <FileSkeleton />;
  } else if (!doc) {
    body = <EmptyLine line={RESOURCES_WORDS.noSuchFile} />;
  } else {
    // Keyed by the file, so opening another starts its own viewer.
    body = <FilePreview key={doc.id} doc={doc} onPage={setReading} />;
  }

  const file = doc && index && !minutes ? doc : null;
  return (
    <FileFrame
      back={back}
      header={
        <Header
          title={doc?.title ?? RESOURCES_WORDS.resources}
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
          ...(file ? fileActions(file, menu) : {}),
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
): Pick<BarAsks, "main" | "options"> {
  const drive = driveLink(doc);
  const share = {
    label: PHONE_DOWNLOAD_LABEL,
    symbol: "share" as const,
    onPress: () => menu.shareFile(doc),
  };
  if (!drive || viewerDraws(doc, { drawsPdf: canDrawPdf() })) {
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
 * The ground and the wash, the header inside the safe area, then the file
 * filling the rest. Not `Screen`, whose content is one scroll view: the
 * file scrolls and zooms itself.
 */
function FileFrame({
  back,
  header,
  children,
}: {
  back: WayBack | null;
  header: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <WayBackPlace back={back}>
        {() => (
          <>
            <Wash />
            <View style={[styles.header, { paddingTop: insets.top }]}>
              {header}
            </View>
            {children}
          </>
        )}
      </WayBackPlace>
    </View>
  );
}

/**
 * The file itself: drawn, or the card for a kind the phone doesn't draw.
 * Only a file that previews asks for its links.
 */
function FilePreview({
  doc,
  onPage,
}: {
  doc: ResourceDocumentRow;
  onPage: (at: Reading) => void;
}) {
  const kind = previewKind(doc);
  // The tap's rule, so a file that grew past the cap while open (a new
  // version) or a link straight here never draws what a tap wouldn't.
  const draws = viewerDraws(doc, { drawsPdf: canDrawPdf() });
  const query = useDocument(doc.id, { enabled: draws });
  const fresh = selectDownloadUrl(query.data);
  // Bumped once a retry's refetch has landed, so the remounted file reads
  // the fresh link rather than the one that failed.
  const [attempt, setAttempt] = useState(0);
  // The link each attempt opened with, held until Try again: `useDocument`
  // mints a new one on refocus, which would otherwise download the whole
  // file again while it is being read.
  const [held, setHeld] = useState<{ attempt: number; url: string } | null>(
    null,
  );
  if (fresh && held?.attempt !== attempt) setHeld({ attempt, url: fresh });
  const url = held?.attempt === attempt ? held.url : fresh;
  const { refetch } = query;
  const freshUrl = useCallback(
    async () => selectDownloadUrl((await refetch()).data) ?? null,
    [refetch],
  );
  const retry = useCallback(() => {
    void refetch().then(() => setAttempt((n) => n + 1));
  }, [refetch]);

  const type = documentExtension(doc);
  useLinkRecord(url || !draws ? "here" : query.isError ? "failed" : "coming", {
    from: "documents",
    type,
  });

  if (!draws) return <NoPreview doc={doc} />;
  if (query.isError && !url) {
    return (
      <View style={styles.failed}>
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={query.error}
          retrying={query.isFetching}
          onRetry={retry}
        />
      </View>
    );
  }
  if (!url) return <FileSkeleton />;
  if (kind === "image") {
    return (
      <ImageFile
        key={attempt}
        url={url}
        title={doc.title}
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
      url={url}
      freshUrl={freshUrl}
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
  screen: { flex: 1, backgroundColor: color.ground },
  header: { paddingBottom: space[1.5] },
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
