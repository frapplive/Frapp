/**
 * The few rules of a decision card (card-pages.ts), added to the console's
 * one stylesheet (styles.ts). A card leads with its question, larger than
 * anything else on it; its options are the next thing down, as wide buttons;
 * who asked and the plan's words sit smaller and lower. No colour of its
 * own: the recommended option takes the accent every chosen thing has.
 */
export const CARD_STYLES = `
.cds{display:flex;flex-direction:column;gap:12px;min-width:0}
.cd{display:flex;flex-direction:column;gap:12px;min-width:0;padding:16px;background:var(--card);border:1px solid var(--line);border-radius:14px}
.cq{font-size:19px;font-weight:600;line-height:26px;overflow-wrap:anywhere}
.cd .mt{overflow-wrap:anywhere}
.cd .mt a{font-weight:400;color:inherit;text-decoration:underline;text-underline-offset:2px}
.cd .mt a:hover{color:var(--acc)}
.cop{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}
.opt{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-height:44px;padding:10px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(255,255,255,.04);color:#f5f5f5;text-align:left}
button.opt:hover{border-color:rgba(255,255,255,.4);background:var(--held)}
.opt.rec{border-color:var(--acc-bd);background:var(--acc-bg)}
button.opt.rec:hover{border-color:var(--acc)}
.opt.off{opacity:.45;cursor:default}
.opt .mid{gap:8px;flex-wrap:wrap}
.cel{display:flex;gap:8px;align-items:flex-end}
.cel .ta{min-height:44px}
.cd>details>summary{font-size:13.5px;font-weight:600;color:var(--acc)}
.cd>details[open]>summary{margin-bottom:10px}
.cd>details>.md{padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--pane)}
.cdn>summary{display:flex}
.cdn[open]>summary{margin-bottom:6px}
@media (max-width:820px){
  .cd{padding:14px}
  .cq{font-size:17px;line-height:23px}
  .cop{grid-template-columns:minmax(0,1fr)}
  .cel{flex-direction:column;align-items:stretch}
}
`;
