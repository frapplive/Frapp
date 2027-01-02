"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FORM_RESPONSES_WORDS } from "@repo/chat-core/form-responses";
import { FORM_PAGE_WORDS } from "@repo/chat-core/forms";
import { normalizeRow } from "@repo/chat-core/types";
import { useFrappClient } from "@repo/hooks";
import { useFormPageRow } from "@repo/hooks/form-page";
import { useHeldMessage } from "@repo/hooks/held-message";
import { threadParentRead, threadRepliesRead } from "@repo/hooks/thread-reads";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useSearchParams } from "@repo/ui/web/page-move";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { getRealtimeClient } from "@/lib/realtime/supabase-realtime";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { FormResponsesPane } from "./form-pages";
import { rememberedFormRow } from "./form-rows";

const PARAMS = WEB_ADDRESS_PARAMS.chat;

/**
 * Everyone's answers to a form, for who posted it (#3926 step 4): a page of
 * their own in the middle, with the conversation at its side. The form is the
 * message the address names, in its conversation or in the thread the address
 * names too.
 */
export function FormResponsesRecord() {
  const params = useSearchParams();
  const channelId = params.get(PARAMS.channel) ?? "";
  const messageId = params.get(PARAMS.responses) ?? "";
  const threadId = params.get(PARAMS.thread);
  const replyIn = threadId !== messageId ? threadId : null;

  const api = useFrappClient();
  const queryClient = useQueryClient();
  const live = useHeldMessage(channelId, messageId, replyIn);
  const handed = rememberedFormRow(messageId);
  // Opened from a link, with neither: the message is read first.
  const missing = !live && !handed;
  const supabase = getRealtimeClient();
  const first = useQuery({
    ...threadParentRead(api, channelId, messageId, supabase),
    enabled: missing && replyIn === null,
  });
  const replies = useQuery({
    ...threadRepliesRead(queryClient, api, channelId, replyIn ?? "", supabase),
    enabled: missing && replyIn !== null,
  });
  const read = replyIn === null ? first : replies;
  const root = first.data?.root;
  const row = useMemo(() => (root ? normalizeRow(root) : null), [root]);
  const page = useFormPageRow(live, handed ?? row);

  if (page.message && page.payload) {
    return (
      <FormResponsesPane
        key={page.message.id}
        messageId={page.message.id}
        payload={page.payload}
      />
    );
  }
  return (
    <Pane aria-label={FORM_PAGE_WORDS.responses}>
      <PaneHeader compact title={FORM_PAGE_WORDS.responses} />
      <PaneBody>
        {missing && read.isPending ? (
          <SkeletonRecord label={FORM_RESPONSES_WORDS.loading} />
        ) : missing && read.isError ? (
          <ErrorCard
            title={FORM_RESPONSES_WORDS.loadFailed}
            error={read.error}
            retrying={read.isFetching}
            onRetry={() => void read.refetch()}
          />
        ) : (
          <EmptyLine line={FORM_PAGE_WORDS.gone} />
        )}
      </PaneBody>
    </Pane>
  );
}
