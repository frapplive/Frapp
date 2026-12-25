import { useCallback, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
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
import { driveLink, fileKind, isDriveCopy } from "@repo/hooks/document-library";
import { previewKind, previewLabel } from "@repo/hooks/preview-kind";
import { asRoute } from "@/lib/href";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Header, TitleMark } from "../ui/header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { Wash } from "../ui/wash";
import { FileFacts } from "./file-facts";
import { ImageFile } from "./image-file";
import { viewerDraws } from "./open-file";
import { FileSkeleton, PdfFile, canDrawPdf } from "./pdf-file";
import { useResourceMenu } from "./resource-menu";
import { FILE_KIND_SYMBOLS } from "./resource-rows";

/**
 * A file opened from Resources on the phone (3C8, #7300; R4Phones2), at
 * `/resource-file?id=<id>`, pushed over Resources by a tap: web's
 * `resources/resource-file.tsx` on a phone. The header holds Back to the
 * file's folder, its name in the glass pill a conversation's is in, and
 * More (the file's one menu). The name opens what Details says: its event or
 * folder, who added it, who can see it (Paul, 2026-12-21).
 *
 * A PDF is drawn by pdf.js in our own page in the WebView (`pdf-file.tsx`)
 * and a photo natively (`image-file.tsx`), each from its bytes; neither
 * loads the file as a page (`chapter-docs.md` § Two links). A file that
 * can't be previewed (a Sheet, a Word file, or a PDF on a build without the
 * WebView) says so, with Open in Google Drive first on a Drive copy and
 * Save or share beside it. A meeting's minutes are no file: they open their
 * meeting.
 */
export function ResourceFileScreen({
  id,
  onBack,
}: {
  id: string;
  onBack: () => void;
}) {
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
  const backTo = place?.label ?? RESOURCES_WORDS.documents;

  let body: ReactNode;
  if (data.failed) {
    body = (
      <View style={styles.inset}>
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
    body = (
      <FilePreview
        key={doc.id}
        doc={doc}
        onShare={() => menu.shareFile(doc)}
      />
    );
  }

  const title = doc?.title ?? RESOURCES_WORDS.documents;
  const entries =
    doc && index && !minutes
      ? menu.fileEntries(index, doc, { opened: true })
      : [];

  const drive = !!doc && isDriveCopy(doc);
  return (
    <FileFrame
      header={
        <Header
          floating
          lead="back"
          backTo={backTo}
          onLead={onBack}
          title={title}
          titleIcon={
            <TitleMark
              symbol={
                drive
                  ? "drive"
                  : doc
                    ? FILE_KIND_SYMBOLS[fileKind(doc)]
                    : "document"
              }
              label={drive ? RESOURCES_WORDS.fromDriveMark : undefined}
            />
          }
          titleLabel={RESOURCES_WORDS.details}
          titlePanel={
            doc && index && !minutes
              ? (close) => (
                  <FileFacts doc={doc} index={index} onLeave={close} />
                )
              : undefined
          }
          more={entries}
        />
      }
    >
      {body}
      {menu.dialogs}
    </FileFrame>
  );
}

/**
 * The ground and the wash, the header inside the safe area, then the file
 * filling the rest. Not `Screen`, whose content is one scroll view: the
 * file scrolls and zooms itself.
 */
function FileFrame({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <Wash />
      <View style={[styles.header, { paddingTop: insets.top + space[1.5] }]}>
        {header}
      </View>
      {children}
    </View>
  );
}

/**
 * The file itself: drawn, or the card for a kind the phone doesn't draw.
 * Only a file that previews asks for its links.
 */
function FilePreview({
  doc,
  onShare,
}: {
  doc: ResourceDocumentRow;
  onShare: () => void;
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
  const retry = useCallback(() => {
    void refetch().then(() => setAttempt((n) => n + 1));
  }, [refetch]);

  if (!draws) return <NoPreview doc={doc} onShare={onShare} />;
  if (query.isError && !url) {
    return (
      <View style={styles.inset}>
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
      <ImageFile key={attempt} url={url} title={doc.title} onRetry={retry} />
    );
  }
  return (
    <PdfFile
      key={attempt}
      docId={doc.id}
      url={url}
      title={doc.title}
      onRetry={retry}
    />
  );
}

function NoPreview({
  doc,
  onShare,
}: {
  doc: ResourceDocumentRow;
  onShare: () => void;
}) {
  const insets = useSafeAreaInsets();
  const drive = driveLink(doc);
  const openDrive = () => {
    if (!drive) return;
    void WebBrowser.openBrowserAsync(drive).catch(() =>
      errorToast({ line: RESOURCES_WORDS.cantOpen }),
    );
  };
  return (
    <View style={[styles.card, { paddingBottom: insets.bottom + space[16] }]}>
      {drive ? <Symbol name="drive" size="large" tint={color.textFaint} /> : null}
      <Text style={styles.cardTitle}>
        {RESOURCES_WORDS.cantPreview(previewLabel(doc))}
      </Text>
      <View style={styles.cardActions}>
        {drive ? (
          <>
            <Button
              variant="main"
              label={RESOURCE_MENU_LABELS["open-in-drive"]}
              onPress={openDrive}
            />
            <Button label={PHONE_DOWNLOAD_LABEL} onPress={onShare} />
          </>
        ) : (
          <Button variant="main" label={PHONE_DOWNLOAD_LABEL} onPress={onShare} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  header: { paddingBottom: space[1.5] },
  inset: { paddingHorizontal: size.screenInset, paddingTop: size.screenInset },
  card: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  cardTitle: { ...text("body"), color: color.text, textAlign: "center" },
  cardActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
    marginTop: space[3],
  },
});
