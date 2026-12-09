import { ProsePage } from "../../components/site/prose-page";

type LegalSection = {
  heading: string;
  paragraphs: string[];
};

type LegalDocumentProps = {
  title: string;
  lastUpdated: string;
  sections: LegalSection[];
};

/*
 * The legal prose layout, in the site's shell. The words are each page's own
 * and are pinned by `scripts/ci/__tests__/legal-policy-version.test.mjs`; this
 * file only lays them out.
 */
export function LegalDocument({ title, lastUpdated, sections }: LegalDocumentProps) {
  return (
    <ProsePage title={title} lead={`Last updated: ${lastUpdated}`}>
      {sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.paragraphs.map((paragraph, i) => (
            <p key={`${section.heading}-${i}`}>{paragraph}</p>
          ))}
        </section>
      ))}
    </ProsePage>
  );
}
