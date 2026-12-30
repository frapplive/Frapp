import { useState } from "react";
import {
  useRequestsPage,
  type useRequestsRow,
} from "@repo/hooks/message-requests";
import { BETWEEN_WORDS, CONTROL_WORDS } from "@repo/validation";
import { ConversationRow } from "@repo/ui/phone/conversation-row";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Face } from "@repo/ui/phone/face";
import { FaceStack } from "@repo/ui/phone/face-stack";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { requestPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { useBackTo } from "./back-to";

/** The way there, over Messages while any waits: who sent the newest, and how many. */
export function RequestsRow({
  row: { title, count, spoken, faces },
  onOpen,
}: {
  row: NonNullable<ReturnType<typeof useRequestsRow>>;
  onOpen: () => void;
}) {
  return (
    <Group>
      <Row
        track="Requests"
        lead={
          <FaceStack ringed>
            {faces.map(({ id, name, face }) => (
              <Face key={id} name={name} {...face} />
            ))}
          </FaceStack>
        }
        title={title}
        value={count}
        label={spoken}
        onOpen={onOpen}
      />
    </Group>
  );
}

/**
 * Every request waiting for the member, pushed over Messages from its Requests
 * row: a press opens one, and the bar's search finds one by who sent it. A row
 * has no menu, since none of what a conversation's does can be done to it.
 */
export function RequestsScreen() {
  const [search, setSearch] = useState("");
  const { loading, failed, empty, rows } = useRequestsPage(search);
  const backTo = useBackTo();
  const nav = useShellNav();

  let body;
  if (failed) {
    body = <ErrorCard {...failed} onRetry={failed.retry} />;
  } else if (loading) {
    body = (
      <Skeleton label={BETWEEN_WORDS.requestsLoading}>
        <Group>
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" width="long" />
        </Group>
      </Skeleton>
    );
  } else if (empty) {
    body = <EmptyLine line={empty} />;
  } else {
    body = (
      <Group>
        {rows.map(({ id, ...row }) => (
          <ConversationRow
            key={id}
            {...row}
            status={null}
            track="Request row"
            onPress={() => nav(requestPath(id))}
          />
        ))}
      </Group>
    );
  }

  return (
    <Screen
      bar={{
        backTo,
        search: {
          value: search,
          onChange: setSearch,
          placeholder: CONTROL_WORDS.search,
        },
      }}
      refreshable
      header={<Header title={BETWEEN_WORDS.requests} />}
    >
      {body}
    </Screen>
  );
}
