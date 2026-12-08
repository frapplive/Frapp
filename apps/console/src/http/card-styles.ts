/**
 * The few rules of a decision card as the server draws it on an agent's page
 * (card-pages.ts `cardSection`), added to the console's one stylesheet
 * (styles.ts). The React Inbox has its own (web/styles/inbox.css). A card leads with its question, larger than
 * anything else on it; its options are the next thing down, as wide buttons;
 * who asked and the plan's words sit smaller and lower. No colour of its
 * own: the recommended option takes the accent every chosen thing has.
 * A card that says what it changes (#7054) adds its facts, before → after
 * rows and size tiles, in the same lines and greys.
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
.ck{color:var(--mut2)}
.ckk{display:grid;place-items:center;width:22px;height:22px;border-radius:6px;border:1px solid var(--line2);flex:none}
.ckk svg,.cbm svg,.ca svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.cf{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 16px;margin:0;font-size:13.5px}
.cf>div{display:contents}
.cf dt{color:var(--mut2)}
.cf dd{margin:0;min-width:0;display:flex;gap:6px;align-items:baseline}
.cf a{color:inherit}
.cc{display:flex;flex-direction:column;margin:0;padding:0;list-style:none;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.cr{display:grid;grid-template-columns:minmax(0,160px) minmax(0,1fr) 18px minmax(0,1fr);align-items:center;gap:10px;min-height:40px;padding:8px 12px;font-size:13.5px}
.cr+.cr{border-top:1px solid var(--line)}
.cw{color:var(--mut)}
.cs{display:flex;align-items:center;gap:8px;min-width:0}
.ca{display:grid;place-items:center;color:var(--mut2)}
.cy{display:flex;flex-direction:column;gap:4px;margin:0;padding:0 0 0 18px;font-size:13.5px}
.czs{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,170px));gap:8px}
.cz{display:flex;flex-direction:column;gap:2px;min-width:0;padding:10px 12px;border-radius:12px;border:1px solid var(--line)}
.cz .v{font-size:17px;line-height:22px;font-weight:600;font-variant-numeric:tabular-nums;color:#f5f5f5;overflow-wrap:anywhere}
.cz .w{font-size:12px;color:var(--mut2)}
.cz .mtr{margin-top:6px}
.cdf .opt .mt{max-width:100%}
.cbm{display:inline-grid;place-items:center;color:var(--acc)}
.cl{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 18px}
.cl>details[open]{flex-basis:100%}
.cl>details>summary,.cxl{font-size:13.5px;font-weight:600;color:var(--acc)}
.cl>details[open]>summary{margin-bottom:10px}
.cl>details>.md{padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--pane)}
@media (max-width:820px){
  .cd{padding:14px}
  .cq{font-size:17px;line-height:23px}
  .cop{grid-template-columns:minmax(0,1fr)}
  .cel{flex-direction:column;align-items:stretch}
  .cr{grid-template-columns:minmax(0,1fr) 18px minmax(0,1fr);row-gap:4px}
  .cw{grid-column:1/-1}
  .cs .el{white-space:normal;overflow-wrap:anywhere}
  .czs{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}
}
`;
