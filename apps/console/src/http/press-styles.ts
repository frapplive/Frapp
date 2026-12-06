/**
 * Every press shows it was pressed, and that it is working (#7022), added to
 * the console's one stylesheet (styles.ts).
 *
 * Pressed is CSS alone, so it shows in the same frame with the script
 * blocked: one tone past each kind's hover, and a slight shrink on the round
 * and pill shapes. Colour and transform only, so no box changes size.
 *
 * Working is the script's (`script.ts`, `going`): the pressed control takes
 * `.bsy` and `aria-busy` until the next page draws, keeping its pressed tone
 * with its label greyed, and a thin line in the accent moves at the top of
 * the pane once a load has taken longer than 120 ms.
 */

/**
 * Every kind of control a person presses, as its selector with any `:not()`
 * left out. press-styles.spec.ts holds each to an `:active` rule here, so a
 * new kind cannot ship without one: add it here and give it a rule.
 */
export const PRESSABLE = [
  ".btn",
  ".btn.gh",
  ".ib",
  ".mi",
  "a.chip",
  "button.chip",
  "summary.chip",
  "a.chip.on",
  "select.chip.pk",
  ".sbr",
  ".sbh",
  "a.r",
  "a.tb",
  "a.tlr",
  "summary.tlr",
  "summary.tb",
  "summary.r",
  "summary.sec",
  "details>summary",
  ".so",
  ".fin>summary",
  "button.opt",
  "button.opt.rec",
  ".seg a",
  ".pil",
  ".stp a",
  ".rw",
  ".rw.on",
  ".cmp-go",
  "a.fld",
  "a",
] as const;

/** One tone past --held, the hover of a row. */
const ROW_DOWN = "#36353d";

export const PRESS_STYLES = `
.btn:not(.off):not(:disabled):hover{background:#e4e3e6}
.btn.gh:not(.off):not(:disabled):hover{background:rgba(255,255,255,.06)}
.btn:not(.off):not(:disabled):active{background:#cfced3;color:#0b0a0d;transform:scale(.98)}
.btn.gh:not(.off):not(:disabled):active{background:rgba(255,255,255,.14);color:#f5f5f5;transform:scale(.98)}
.ib:active{background:rgba(255,255,255,.16);color:#f5f5f5;transform:scale(.94)}
.mi:active{background:rgba(255,255,255,.14);color:inherit}
a.chip:active,button.chip:active,summary.chip:active{background:rgba(255,255,255,.1);color:#f5f5f5;border-color:rgba(255,255,255,.5);transform:scale(.98)}
a.chip.on:active{background:rgba(221,184,68,.26);color:#f3dc92}
select.chip.pk:active{background:var(--held)}
.sbr:active{background:rgba(255,255,255,.1)}
.sbh:active{color:#f5f5f5;background:rgba(255,255,255,.06);border-radius:8px}
a.r:active,a.tb:active,a.tlr:active,summary.tlr:active,summary.tb:active,summary.r:active,.so:active,.fin>summary:active{background:${ROW_DOWN};color:inherit}
summary.sec:active,details>summary:not([class]):active{color:#f5f5f5}
button.opt:active{background:${ROW_DOWN};border-color:rgba(255,255,255,.5);transform:scale(.99)}
button.opt.rec:active{background:rgba(221,184,68,.26);border-color:var(--acc)}
.seg a:active{background:rgba(255,255,255,.08);color:#f5f5f5}
.pil:active{border-color:var(--acc);background:var(--acc-bg);color:inherit}
.stp a:active{color:#f5f5f5;border-top-color:rgba(255,255,255,.4)}
.rw:active{background:rgba(255,255,255,.08);color:#f5f5f5}
.rw.on:active{background:rgba(221,184,68,.26);color:var(--acc)}
.cmp-go:hover{background:var(--acc)}
.cmp-go:active{background:#c9a53a;transform:scale(.94)}
a.fld:active{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.5);color:#f5f5f5}
a:not([class]):active{color:#fff1c4}

.bsy{pointer-events:none;cursor:progress}
.btn.bsy{background:#cfced3;color:rgba(11,10,13,.42)}
.btn.gh.bsy{background:rgba(255,255,255,.14);color:var(--mut2)}
.ib.bsy,.chip.bsy,button.opt.bsy,.pil.bsy{color:var(--mut2)}
.cmp-go.bsy{background:#c9a53a;color:rgba(11,10,13,.42)}
a.r.bsy,a.tb.bsy,a.tlr.bsy,.so.bsy,.mi.bsy{background:${ROW_DOWN}}
.sbr.bsy,.rw.bsy,.seg a.bsy,a.fld.bsy{background:rgba(255,255,255,.1)}
.nans{margin-left:8px;font-size:12.5px;font-weight:600;color:var(--warn);white-space:nowrap}
.ld{position:fixed;top:12px;left:312px;right:32px;height:2px;border-radius:2px;overflow:hidden;z-index:60;opacity:0;pointer-events:none}
.ld.on{opacity:1}
.ld i{display:block;width:30%;height:100%;border-radius:2px;background:var(--acc);transform:translateX(-100%);animation:ld-go 1.1s ease-in-out infinite}
@keyframes ld-go{from{transform:translateX(-100%)}to{transform:translateX(340%)}}
@keyframes ld-pulse{0%,100%{opacity:.25}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.ld i{width:100%;transform:none;animation:ld-pulse 1.4s ease-in-out infinite}}
@media (max-width:820px){.ld{left:32px}}
`;
