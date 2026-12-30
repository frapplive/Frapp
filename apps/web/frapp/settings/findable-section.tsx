import type { Findable } from "@repo/hooks/findable";
import { BETWEEN_WORDS } from "@repo/validation";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Group } from "@repo/ui/web/group";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Footnote } from "./footnote";
import { SwitchRow } from "./switch-row";

/**
 * Settings › Chat's switch that lets people at other chapters find the member
 * (`useFindable`), with what is true of an officer either way under it.
 */
export function FindableSection(findable: Findable) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={BETWEEN_WORDS.otherChapters} />
      {"failed" in findable ? (
        <ErrorCard {...findable.failed} onRetry={findable.failed.retry} />
      ) : (
        <>
          <Group>
            <SwitchRow
              settingId="findable"
              copy={findable.copy}
              setting={findable.setting}
            />
          </Group>
          {findable.note ? <Footnote>{findable.note}</Footnote> : null}
        </>
      )}
    </section>
  );
}
