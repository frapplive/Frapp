"use client";

import type { ReactNode } from "react";
import { COUNCIL_RECRUITMENT_WORDS as WORDS } from "@repo/hooks/council-recruitment";
import { isCouncilRecruitmentOff } from "@repo/hooks/use-council-recruitment";
import type { useCouncilRecruitmentSeason } from "@repo/hooks/use-council-recruitment-page";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import type { ShellAccess } from "@repo/validation";

/**
 * Why a council's Recruitment can't be shown, for the page and for everything
 * that opens from it. `null` while it can, or may yet.
 */
export function councilRecruitmentTrouble(
  access: ShellAccess,
  {
    known,
    allowed,
    data,
    list,
  }: Pick<
    ReturnType<typeof useCouncilRecruitmentSeason>,
    "known" | "allowed" | "data" | "list"
  >,
): ReactNode {
  if (known && !allowed) {
    return (
      <EmptyLine
        line={access.recruitmentModel === "none" ? WORDS.off : WORDS.noAccess}
      />
    );
  }
  if (data || !list.isError) return null;
  return isCouncilRecruitmentOff(list.error) ? (
    <EmptyLine line={WORDS.off} />
  ) : (
    <ErrorCard
      title={WORDS.cantLoad}
      error={list.error}
      retrying={list.isFetching}
      onRetry={() => void list.refetch()}
    />
  );
}
