import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  BACKWORK_UPLOAD_WORDS as W,
  RESOURCES_WORDS,
  useBackworkDraftPreview,
} from "@repo/hooks";
import {
  hasBackworkPages,
  type BackworkBatch,
} from "@repo/hooks/backwork-batch";
import type { Box } from "@repo/redact/geometry";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { TextField } from "@repo/ui/phone/field";
import { toast } from "@repo/ui/phone/toast";
import { TOAST_UNDO_WORD, officeFileType } from "@repo/validation";
import { useHoldSwipeBack } from "@/lib/back-target";
import { type PhoneDevice, type PhoneFile } from "@/lib/backwork/device";
import { BACKWORK_FILE_PARAM } from "../shell/places";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { BackworkPages } from "./backwork-pages";
import {
  BackworkUploadGate,
  DetailPill,
  UploadLoading,
  removal,
  rowPill,
  useUpload,
  type Upload,
  type UploadRow,
} from "./backwork-upload";
import { FILE_NAME_LINES } from "./file-frame";
import { FileSkeleton } from "./pdf-file";

/**
 * One file of an upload, over the list of them: its pages as wide as the
 * screen, with the names covered on them, and its own details.
 */
export function BackworkUploadFileScreen({ id }: { id: string | null }) {
  return (
    <BackworkUploadGate>
      {(whose) => <OpenFile whose={whose} id={id} />}
    </BackworkUploadGate>
  );
}

const rowsOf = ({ check, groups }: Upload["view"]): UploadRow[] => [
  ...check,
  ...groups.flatMap(({ sections }) => sections.flatMap(({ rows }) => rows)),
];

function OpenFile({
  whose,
  id,
}: {
  whose: Parameters<typeof useUpload>[0];
  id: string | null;
}) {
  const { batch, device, upload } = useUpload(whose);
  const rows = rowsOf(upload.view);
  const at = rows.findIndex(
    ({ item }) => item.id === id || (id !== null && item.draftId === id),
  );
  const row = rows[at];
  // One that was just removed leaves with its screen.
  const [had, setHad] = useState(false);
  if (row && !had) setHad(true);
  if (!row) {
    return (
      <Screen header={<Header title={W.title} />}>
        {upload.drafts.isPending ? (
          <UploadLoading />
        ) : had ? null : (
          <EmptyLine line={W.cantShow} />
        )}
      </Screen>
    );
  }
  return (
    <FileScreen
      // The next file opens at its own top.
      key={row.item.id}
      row={row}
      place={{ at, rows }}
      upload={upload}
      batch={batch}
      device={device}
    />
  );
}

function FileScreen({
  row,
  place: { at, rows },
  upload,
  batch,
  device,
}: {
  row: UploadRow;
  place: { at: number; rows: UploadRow[] };
  upload: Upload;
  batch: BackworkBatch<PhoneFile>;
  device: PhoneDevice;
}) {
  const router = useRouter();
  const { item, title } = row;
  const { height } = useWindowDimensions();
  const [screen, setScreen] = useState(0);
  const [drawing, setDrawing] = useState(false);
  // A name by the edge is covered from the edge.
  useHoldSwipeBack(drawing);

  const show = (to: UploadRow) =>
    router.setParams({ [BACKWORK_FILE_PARAM]: to.item.id });
  const next = () => show(rows[(at + 1) % rows.length]!);
  const looked = () => {
    const { check } = upload.view;
    const from = check.indexOf(row);
    const after = check[from + 1] ?? check.find((other) => other !== row);
    batch.looked(item.id);
    if (after) show(after);
  };
  const setPage = (page: number, boxes: Box[]) => {
    const now = batch.getState().items.find(({ id }) => id === item.id);
    if (now) batch.setBoxes(item.id, { ...now.boxes, [page]: boxes });
  };

  const draws = hasBackworkPages(item.file) && item.coverable;
  const step = { label: W.next, track: "Next backwork file", onPress: next };
  const many = rows.length > 1;
  const details = <Details row={row} upload={upload} batch={batch} />;
  const shown = { device, screen };
  let body: ReactNode;
  if (draws) {
    body = (
      <BackworkPages
        {...shown}
        file={item.file}
        startAt={item.lookAt}
        covering={{
          boxes: item.boxes,
          onChange: setPage,
          onUncovered: (page, before) =>
            toast({
              line: W.uncovered,
              track: "backwork-upload: uncovered",
              action: {
                label: TOAST_UNDO_WORD,
                onAction: () => setPage(page, before),
              },
            }),
          drawing,
          onDrawn: () => setDrawing(false),
        }}
      >
        {details}
      </BackworkPages>
    );
  } else if (hasBackworkPages(item.file)) {
    body = <NoPreview>{details}</NoPreview>;
  } else if (officeFileType({ storage_path: item.file.name })) {
    body = (
      <OfficePages key={item.draftId} {...shown} draftId={item.draftId}>
        {details}
      </OfficePages>
    );
  } else {
    body = (
      <>
        {details}
        <Words file={item.file} device={device} />
      </>
    );
  }
  return (
    <Screen
      bar={
        drawing
          ? { onCancel: () => setDrawing(false) }
          : {
              main: row.page
                ? { label: W.looksRight, symbol: "check", onPress: looked }
                : many
                  ? step
                  : null,
              options: [
                ...(draws
                  ? [
                      {
                        label: W.cover,
                        symbol: "hide" as const,
                        onPress: () => setDrawing(true),
                      },
                    ]
                  : []),
                ...(row.page && many
                  ? [{ ...step, symbol: "open" as const }]
                  : []),
              ],
            }
      }
      onScroll={({ y }) => setScreen(Math.floor(y / height))}
      header={
        <Header
          title={title}
          titleLines={FILE_NAME_LINES}
          line={many ? W.place(at + 1, rows.length) : undefined}
          more={[removal(batch, [item.id], () => router.back())]}
        />
      }
    >
      <View style={styles.page}>{body}</View>
    </Screen>
  );
}

/** What it is called, and what it is. */
function Details({
  row,
  upload,
  batch,
}: {
  row: UploadRow;
  upload: Upload;
  batch: BackworkBatch<PhoneFile>;
}) {
  const { item } = row;
  const pill = rowPill(upload, row);
  return (
    <AtInset>
      <View style={styles.details}>
        <TextField
          accessibilityLabel={W.titleField}
          value={item.fields.title ?? ""}
          returnKeyType="done"
          onChangeText={(title) =>
            void batch.edit([item.id], () => ({ title }))
          }
        />
        <View style={styles.pills}>
          {upload.fileDetails(item, { beside: false }).map((detail) => (
            <DetailPill key={detail} pill={pill(detail)} />
          ))}
        </View>
      </View>
    </AtInset>
  );
}

const NoPreview = ({ children }: { children: ReactNode }) => (
  <>
    <EmptyLine line={W.cantShow} />
    {children}
  </>
);

/** A Word, Excel or PowerPoint file, as the PDF the server makes of it. */
function OfficePages({
  draftId,
  device,
  screen,
  children,
}: {
  /** Null until it is saved: the copy is made from the stored file. */
  draftId: string | null;
  device: PhoneDevice;
  screen: number;
  children: ReactNode;
}) {
  const preview = useBackworkDraftPreview(draftId ?? "", {
    enabled: draftId !== null,
  });
  const { data, refetch } = preview;
  const ready = data?.state === "ready" && !!data.url;
  const [copy] = useState((): PhoneFile => ({
    key: `preview-${draftId}`,
    name: "preview.pdf",
    path: "",
    size: 0,
    contentType: "application/pdf",
    // Asked for as it is opened, so the link is a fresh one.
    from: {
      link: async () => (await refetch({ throwOnError: true })).data?.url ?? "",
    },
  }));
  useEffect(() => () => device.forget(copy), [device, copy]);
  if (ready) {
    return (
      <BackworkPages file={copy} device={device} screen={screen} startAt={null}>
        {children}
      </BackworkPages>
    );
  }
  if (data?.state === "none") return <NoPreview>{children}</NoPreview>;
  const failed = preview.isError || data?.state === "failed";
  return (
    <>
      {failed ? (
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={preview.error}
          retrying={preview.isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
        <FileSkeleton />
      )}
      {children}
    </>
  );
}

/** Only so much of a long one is laid out: it is here to be recognised. */
const MAX_SHOWN_CHARS = 20_000;

/** Notes and other files that are only text. */
function Words({ file, device }: { file: PhoneFile; device: PhoneDevice }) {
  const words = useQuery({
    gcTime: 0,
    retry: false,
    queryKey: ["backwork-upload", "text", file.key],
    queryFn: async () => (await device.text(file)).slice(0, MAX_SHOWN_CHARS),
  });
  if (words.isPending) return <FileSkeleton />;
  if (words.isError) {
    return (
      <ErrorCard
        title={RESOURCES_WORDS.cantShowFile}
        error={words.error}
        retrying={words.isFetching}
        onRetry={() => void words.refetch()}
      />
    );
  }
  return (
    <AtInset>
      <Text style={styles.words} selectable>
        {words.data}
      </Text>
    </AtInset>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[3] },
  details: { gap: space[4] },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  words: {
    ...text("body"),
    color: color.text,
    padding: size.screenInset,
    borderRadius: radius.group,
    backgroundColor: color.raised,
  },
});
