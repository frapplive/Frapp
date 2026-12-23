import Link from "next/link";
import { ProsePage } from "../../components/site/prose-page";
import { RecordedLink } from "../../components/site/recorded-link";
import { ROUTES } from "../../lib/site";

/** A paragraph, or one that opens with a bold label saying what it covers. */
type LegalParagraph = string | { lead: string; text: string };

type LegalSection = {
  heading: string;
  paragraphs: LegalParagraph[];
};

type LegalDocumentProps = {
  title: string;
  lastUpdated: string;
  sections: LegalSection[];
};

/** The paragraph's own words, with our address and the Privacy Policy as links. */
function linked(paragraph: string) {
  return paragraph.split(/(team@frapp\.live|Privacy Policy)/).map((part, i) => {
    if (part === "team@frapp.live")
      return (
        <RecordedLink
          key={i}
          href={`mailto:${part}`}
          cta="email-us"
          surface="page"
        >
          {part}
        </RecordedLink>
      );
    if (part === "Privacy Policy")
      return (
        <Link key={i} href={ROUTES.privacy}>
          {part}
        </Link>
      );
    return part;
  });
}

/*
 * The legal prose layout, in the site's shell. The words are each page's own
 * and are pinned by `scripts/ci/__tests__/legal-policy-version.test.mjs`; this
 * file only lays them out.
 */
export function LegalDocument({
  title,
  lastUpdated,
  sections,
}: LegalDocumentProps) {
  return (
    <ProsePage title={title} lead={`Last updated: ${lastUpdated}`}>
      {sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.paragraphs.map((paragraph, i) => (
            <p key={`${section.heading}-${i}`}>
              {typeof paragraph === "string" ? (
                linked(paragraph)
              ) : (
                <>
                  <strong>{paragraph.lead}</strong> {linked(paragraph.text)}
                </>
              )}
            </p>
          ))}
        </section>
      ))}
    </ProsePage>
  );
}
