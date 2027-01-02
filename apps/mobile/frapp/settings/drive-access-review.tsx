import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { DRIVE_SETTINGS_WORDS } from "@repo/hooks";
import {
  DRIVE_ACCESS_WORDS as WORDS,
  type DriveAccessRow,
  type DriveAccessRows,
} from "@repo/hooks/drive-access";
import {
  useDriveAccessReview,
  type DriveAccessReviewModel,
} from "@repo/hooks/use-drive-access";
import { OFFLINE_WORD } from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { useConnection } from "@/lib/connection/use-connection";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { NothingFound } from "@repo/ui/phone/empty-place";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Face } from "@repo/ui/phone/face";
import { SearchField } from "@repo/ui/phone/field";
import { Group } from "@repo/ui/phone/group";
import { ProgressBar } from "@repo/ui/phone/progress";
import { RoleDot } from "@repo/ui/phone/role-dot";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { Skeleton, SkeletonRow, SkeletonWords } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { settingsPageRoute } from "../shell/places";
import { useBackTo } from "../shell/use-back-to";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";

const tell = tellAs("drive-access-review: line");

/**
 * Who would lose and get access in Google Drive, read before it is turned on
 * (`&view=drive-access`, #6598), pushed from the switch on Google Drive.
 * Web's is `apps/web/frapp/resources/drive-access-review.tsx`.
 */
export function DriveAccessReviewScreen() {
  const { isOffline } = useConnection();
  const review = useDriveAccessReview({
    tell,
    onTurnedOn: useBackTo(
      settingsPageRoute({ id: "resources" }, { view: "drive" }),
    ),
  });
  const { error, progress, rows, turnOn } = review;
  // Nothing says why before the folders are counted, so it only waits.
  const counting = !turnOn.ready && !progress.line;
  return (
    <Screen
      bar={{
        backTo: DRIVE_SETTINGS_WORDS.title,
        main: error
          ? null
          : {
              label: WORDS.turnOn,
              track: "drive-access-review: turn on",
              unmet: isOffline
                ? OFFLINE_WORD
                : turnOn.ready
                  ? null
                  : progress.line,
              pending: turnOn.busy || counting,
              onPress: turnOn.press,
            },
      }}
      header={<Header title={WORDS.review} />}
    >
      {error ? (
        <ErrorCard
          title={WORDS.failed}
          // A failure with no reason to give is the title alone.
          body={error === WORDS.failed ? null : error}
          onRetry={review.retry}
          retrying={review.retrying}
        />
      ) : rows ? (
        <Lists review={review} rows={rows} />
      ) : (
        <Reading progress={progress} />
      )}
    </Screen>
  );
}

/** While the folders are read: how far along, over the lists' shape. */
function Reading({ progress }: Pick<DriveAccessReviewModel, "progress">) {
  return (
    <View style={styles.stack}>
      <AtInset style={styles.progress}>
        <Text style={styles.checking}>{WORDS.checking}</Text>
        <ProgressBar share={progress.share} />
        {progress.line ? (
          <Text style={styles.line}>{progress.line}</Text>
        ) : (
          <SkeletonWords size="meta" width="short" />
        )}
      </AtInset>
      <Skeleton label={WORDS.review}>
        <Group>
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </Group>
      </Skeleton>
    </View>
  );
}

function Lists({
  review: { search, faces },
  rows: { losing, getting, noAccount },
}: {
  review: DriveAccessReviewModel;
  rows: DriveAccessRows;
}) {
  /** The one whose folders are open. */
  const [opened, setOpened] = useState<DriveAccessRow | null>(null);
  const query = search?.query.trim() ?? "";
  const nothing = losing.length + getting.length + noAccount.length === 0;
  const people = (list: readonly DriveAccessRow[]) => (
    <Group>
      {list.map((row) => (
        <Row
          key={row.key}
          track="drive-access-review: folders"
          lead={<Lead row={row} faces={faces} />}
          title={row.title}
          meta={row.line ?? undefined}
          value={row.folders ? row.value : undefined}
          onOpen={row.folders ? () => setOpened(row) : undefined}
        />
      ))}
    </Group>
  );
  return (
    <View style={styles.stack}>
      {search ? (
        <AtInset>
          <SearchField
            value={search.query}
            onChange={search.setQuery}
            placeholder={WORDS.search}
          />
        </AtInset>
      ) : null}
      {query && nothing ? (
        <NothingFound query={query} onClear={() => search?.setQuery("")} />
      ) : null}
      {losing.length > 0 ? (
        <Part title={WORDS.losing} count={losing.length}>
          {people(losing)}
        </Part>
      ) : query ? null : (
        <Part title={WORDS.losing}>
          <EmptyLine line={WORDS.nobodyLoses} />
        </Part>
      )}
      {getting.length > 0 ? (
        <Part title={WORDS.getting}>{people(getting)}</Part>
      ) : query ? null : (
        <Part title={WORDS.getting}>
          <EmptyLine line={WORDS.nobodyGets} />
        </Part>
      )}
      {noAccount.length > 0 ? (
        <Part title={WORDS.noAccount} count={noAccount.length}>
          {people(noAccount)}
        </Part>
      ) : null}
      <Sheet
        track="drive-access-review: folders"
        open={opened !== null}
        onClose={() => setOpened(null)}
        title={opened?.title}
      >
        <Group>
          {opened?.folders?.map((folder) => (
            <Row
              key={folder.id}
              size="base"
              lead={
                <Symbol name="folder" size="small" tint={color.textMuted} />
              }
              title={folder.name}
              value={folder.can ?? undefined}
            />
          ))}
        </Group>
      </Sheet>
    </View>
  );
}

function Part({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <View>
      <SectionHeader title={title} count={count} />
      {children}
    </View>
  );
}

function Lead({
  row: { lead, title },
  faces,
}: {
  row: DriveAccessRow;
  faces: DriveAccessReviewModel["faces"];
}) {
  if (lead.kind === "role") return <RoleDot color={lead.color} />;
  if (lead.kind === "symbol") {
    return (
      <View style={styles.symbol}>
        <Symbol name={lead.symbol} size="small" tint={color.textMuted} />
      </View>
    );
  }
  return (
    <Face
      size="small"
      name={title}
      src={faces.avatarFor(lead.userId)}
      tint={faces.avatarTintFor(lead.userId)}
    />
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[6] },
  progress: { gap: space[2] },
  checking: { ...text("label", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  // As wide as a face, so the names line up.
  symbol: {
    width: size.faceSmall,
    height: size.faceSmall,
    alignItems: "center",
    justifyContent: "center",
  },
});
