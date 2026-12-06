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
 * the pane (of the window, on a phone, where the sidebar sits above the
 * pane) once a load has taken longer than 120 ms. A pressed button (`.btn`,
 * `.ib`, a `.chip`, a card's `.opt`, `.cmp-go`) also draws the console's
 * moving symbol (`.s.run`'s ring and turn) centred over its label (#7027),
 * as an absolutely placed `::after`, so its box keeps its exact size.
 *
 * Ended is the notice line (notice.ts, `NOTICE_STYLES` below).
 */

/**
 * The kinds of control a person presses that have no `:hover` rule of their
 * own, as each selector with any `:not()` left out. press-styles.spec.ts holds
 * each of these, and every selector in the stylesheet with a `:hover` rule,
 * to an `:active` rule: a new kind with a hover cannot ship without a pressed
 * state, and one without a hover must be added here by hand.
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
  "button.chip.on",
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
.btn:not(.off):not(:disabled):active,a.btn:not(.off):active{background:#cfced3;color:#0b0a0d;transform:scale(.98)}
.btn.gh:not(.off):not(:disabled):active,a.btn.gh:not(.off):active{background:rgba(255,255,255,.14);color:#f5f5f5;transform:scale(.98)}
.ib:active{background:rgba(255,255,255,.16);color:#f5f5f5;transform:scale(.94)}
.mi:active{background:rgba(255,255,255,.14);color:inherit}
a.chip:active,button.chip:active,summary.chip:active{background:rgba(255,255,255,.1);color:#f5f5f5;border-color:rgba(255,255,255,.5);transform:scale(.98)}
a.chip.on:active,button.chip.on:active{background:rgba(221,184,68,.26);color:#f3dc92;border-color:var(--acc)}
select.chip.pk:active{background:var(--held)}
.sbr:active,a.sbr:active{background:rgba(255,255,255,.1);color:inherit}
.sbh:active{color:#fff}
.ref:active{color:#f3dc92}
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
a:active,.ref:active,.tlr .mt a:active,.cd .mt a:active,.ag a.tt:active{color:#fff1c4}

.bsy{pointer-events:none}
.bsy,a.bsy,a.r.bsy,a.tb.bsy,a.tlr.bsy,.mi.bsy,.so.bsy,.sbr.bsy,.rw.bsy,.seg a.bsy,.stp a.bsy,.sbh.bsy,a.fld.bsy,.bsy :is(.tt,.mt,.el,svg){color:var(--mut2)}
.btn.bsy{background:#cfced3;color:rgba(11,10,13,.42)}
.btn.gh.bsy{background:rgba(255,255,255,.14);color:var(--mut2)}
.ib.bsy,.chip.bsy,button.opt.bsy,.pil.bsy{color:var(--mut2)}
.cmp-go.bsy{background:#c9a53a;color:rgba(11,10,13,.42)}
a.r.bsy,a.tb.bsy,a.tlr.bsy,.so.bsy,.mi.bsy{background:${ROW_DOWN}}
.sbr.bsy,.rw.bsy,.seg a.bsy,a.fld.bsy{background:rgba(255,255,255,.1)}
.btn.bsy,.ib.bsy,.chip.bsy,button.opt.bsy,.cmp-go.bsy{position:relative}
.btn.bsy::after,.ib.bsy::after,.chip.bsy::after,button.opt.bsy::after,.cmp-go.bsy::after{content:"";position:absolute;top:50%;left:50%;width:14px;height:14px;margin:-7px 0 0 -7px;box-sizing:border-box;border-radius:50%;border:2px solid var(--acc);border-right-color:transparent;animation:s-run 1.2s linear infinite;pointer-events:none}
.btn.bsy:not(.gh)::after,.cmp-go.bsy::after{border-color:#0b0a0d;border-right-color:transparent}
.chip.bsy::after{width:12px;height:12px;margin:-6px 0 0 -6px}
.ib.bsy>svg,.cmp-go.bsy>svg{opacity:0}
@media (prefers-reduced-motion:reduce){.btn.bsy::after,.ib.bsy::after,.chip.bsy::after,button.opt.bsy::after,.cmp-go.bsy::after{animation:none}}
.nans{margin-left:8px;font-size:12.5px;font-weight:600;color:var(--warn);white-space:nowrap}
.ld{position:fixed;top:12px;left:312px;right:32px;height:2px;border-radius:2px;overflow:hidden;z-index:60;opacity:0;pointer-events:none}
.ld.on{opacity:1}
.ld i{display:block;width:30%;height:100%;border-radius:2px;background:var(--acc);transform:translateX(-100%);animation:ld-go 1.1s ease-in-out infinite}
@keyframes ld-go{from{transform:translateX(-100%)}to{transform:translateX(340%)}}
@keyframes ld-pulse{0%,100%{opacity:.25}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.ld i{width:100%;transform:none;animation:ld-pulse 1.4s ease-in-out infinite}}
@media (max-width:820px){.ld{top:0;left:0;right:0;border-radius:0}}
`;

/**
 * The line that says how a write ended (notice.ts): one row floating over the
 * bottom left of the pane on a desktop, and above the bottom edge on a phone,
 * so it never pushes the page down.
 */
export const NOTICE_STYLES = `
.ntc{position:fixed;left:308px;bottom:24px;z-index:50;display:flex;align-items:center;gap:10px;max-width:min(520px,calc(100vw - 340px));min-height:44px;padding:6px 6px 6px 14px;border-radius:14px;background:var(--float);border:1px solid var(--line2);box-shadow:0 10px 30px rgba(0,0,0,.5);font-size:13.5px;line-height:1.4;color:#f5f5f5;animation:ntc-in .18s ease-out}
.ntc.bad{border-color:rgba(255,156,156,.42)}
.ntc .fx{min-width:0;overflow-wrap:anywhere}
.ntc a{color:var(--acc);font-weight:600}
.ntc .ib{width:32px;height:32px}
.ntc .ib svg{width:16px;height:16px}
.ntc.gone{opacity:0;transform:translateY(6px);transition:opacity .2s,transform .2s}
@keyframes ntc-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.ntc{animation:none}.ntc.gone{transition:none}}
@media (max-width:820px){.ntc{left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:none}}
`;
