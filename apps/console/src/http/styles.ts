import { CARD_STYLES } from "./card-styles.js";
import { CHART_STYLES } from "./charts.js";
import { UPTIME_STYLES } from "./uptime-pages.js";
import { METRICS_STYLES } from "./metrics-pages.js";
import { USAGE_STYLES } from "./usage-pages.js";
import { PLAYBOOK_STYLES } from "./playbook-styles.js";
import { NOTICE_STYLES, PRESS_STYLES } from "./press-styles.js";

/**
 * The whole stylesheet: the console's own look, picked on the concept canvas
 * on 2026-12-02 (Frapp's dark ground and wash, glass for the sidebar only,
 * solid panes, a white main button, gold as the accent, a code face for ids).
 * The canvas drew a fixed 1440 by 900 window; here the same parts flow to the
 * browser's size. No page carries a `style` attribute, because the content
 * security policy allows styles from this file alone; where the canvas set a
 * position inline (a roadmap bar), a page names one of the whole-percent
 * classes made at the end of this file.
 */
const BASE = `
@font-face{font-family:Figtree;src:url(/assets/figtree.woff2) format("woff2");font-weight:300 900;font-display:swap}
:root{color-scheme:dark;--float:#211f27;--acc:#e7c86b;--acc-bg:rgba(221,184,68,.15);--acc-bd:rgba(221,184,68,.42);--acc-solid:#ddb844;--mut:rgba(255,255,255,.66);--mut2:rgba(255,255,255,.54);--line:rgba(255,255,255,.09);--line2:rgba(255,255,255,.16);--pane:#141317;--card:#1c1b21;--held:#2b2a31;--bad:#ff9c9c;--ok:#7fdc97;--warn:#f2c063;--mono:ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;background:#0b0a0d;color:#f5f5f5;font-family:Figtree,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased}
h1,h2,h3,h4,h5,h6,p,dl,dd,dt,form{margin:0}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
a{color:var(--acc);text-decoration:none;font-weight:600}
a:hover{color:#f3dc92}
button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid rgba(255,255,255,.7);outline-offset:2px}
summary{cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
svg{flex:none;width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.mid{display:flex;align-items:center}
.fx{flex:1;min-width:0}
.mono{font-family:var(--mono);font-size:12.5px;letter-spacing:-.01em}
.mu{color:var(--mut)}.fa{color:var(--mut2)}.wh{color:#f5f5f5}
.nw{white-space:nowrap}
.el{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.num{font-variant-numeric:tabular-nums}

.wash{position:fixed;left:0;right:0;top:0;height:520px;z-index:-1;overflow:hidden;background:linear-gradient(120deg,#1c3a45,#2a2f52 56%,#4a3a1c);-webkit-mask-image:linear-gradient(#000 10%,transparent);mask-image:linear-gradient(#000 10%,transparent)}
.wash i{position:absolute;border-radius:50%;filter:blur(70px)}
.wash i:nth-child(1){width:760px;height:760px;left:-240px;top:-460px;background:#1f6f73;opacity:.85}
.wash i:nth-child(2){width:520px;height:520px;left:540px;top:-380px;background:#3f3f96;opacity:.55}
.wash i:nth-child(3){width:560px;height:560px;right:-200px;top:-380px;background:#8a6a1e;opacity:.6}
.wash.all{height:100%;-webkit-mask-image:linear-gradient(#000 20%,rgba(0,0,0,.28));mask-image:linear-gradient(#000 20%,rgba(0,0,0,.28))}
.glass{background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,0) 46%),rgba(21,20,25,.56);-webkit-backdrop-filter:blur(26px);backdrop-filter:blur(26px);border:1px solid rgba(255,255,255,.10)}

.sd{position:fixed;left:12px;top:12px;bottom:12px;width:268px;border-radius:20px;display:flex;flex-direction:column;padding:10px}
.sd .top{height:48px;padding:0 4px 0 8px;gap:10px;font-size:15px;font-weight:700;color:#f5f5f5;flex:none}
.sd .acts{padding:8px 4px 10px;flex:none}
.sd .acts .fld{flex:1;min-width:0}
.fld{display:flex;align-items:center;gap:8px;height:36px;padding:0 12px;border-radius:12px;border:1px solid var(--line2);background:rgba(255,255,255,.04);color:var(--mut2);font-size:14px;font-weight:400}
a.fld:hover{color:#f5f5f5;border-color:rgba(255,255,255,.3)}
.fld:focus-within{border-color:rgba(255,255,255,.5);color:#f5f5f5}
.fld input{flex:1;min-width:0;background:none;border:0;outline:0}
.fld input::placeholder,.cmdin input::placeholder{color:var(--mut2)}
.fld.big{height:46px;padding:0 16px;gap:12px;font-size:15px;border-radius:14px}
.kbd{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:6px;border:1px solid var(--line2);background:rgba(255,255,255,.05);font-family:var(--mono);font-size:11.5px;font-weight:400;color:var(--mut);flex:none}
.mk{width:30px;height:30px;border-radius:10px;background:var(--acc-solid);color:#0b0a0d;display:grid;place-items:center;flex:none}
.mk svg{stroke-width:2.4}
.rw{display:flex;align-items:center;gap:12px;height:40px;flex:none;padding:0 12px;border-radius:12px;font-size:15px;font-weight:600;color:rgba(255,255,255,.74)}
.rw:hover{color:#f5f5f5}
.rw svg{width:20px;height:20px}
.rw.on{background:var(--acc-bg);color:var(--acc)}
.me{gap:10px;padding:8px 4px 2px 8px;border-top:1px solid rgba(255,255,255,.1);flex:none}
.nv{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.sbp{display:flex;flex-direction:column;flex:none}
.rw .ct{margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:rgba(255,255,255,.1);font-size:12px;font-weight:600;display:grid;place-items:center;color:rgba(255,255,255,.82)}
.rw.on .ct{background:var(--acc-bg);color:var(--acc)}
.rw .sbd{margin-left:auto}
.rw.phone{display:none}
.sba{display:flex;flex-direction:column;flex:1;min-height:0;margin:10px 0 8px;padding-top:10px;border-top:1px solid rgba(255,255,255,.1)}
/* The agents are the sidebar's one scroller, with no bar: the fade at its foot (script.ts) says when more is below. */
.sbl{display:flex;flex-direction:column;gap:2px;flex:1;min-height:0;overflow-y:auto;scrollbar-width:none}
.sbl::-webkit-scrollbar{display:none}
.sbl.more{-webkit-mask-image:linear-gradient(#000 calc(100% - 28px),transparent);mask-image:linear-gradient(#000 calc(100% - 28px),transparent)}
.sbh{flex:none;display:flex;align-items:center;gap:6px;height:32px;padding:0 12px;font-size:13px;font-weight:600;color:rgba(255,255,255,.62)}
.sbh:hover,.sbh.on{color:#f5f5f5}
.sbh .n{color:rgba(255,255,255,.5);font-weight:500}
.sbr{display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 12px;border-radius:12px;color:rgba(255,255,255,.82);font-weight:500}
a.sbr:hover{background:rgba(255,255,255,.05)}
.sbr[aria-current]{background:var(--acc-bg)}
.sbr .bx{display:flex;flex-direction:column;min-width:0;flex:1}
.sbr .tt{font-size:13.5px;font-weight:600;color:#f5f5f5}
.sbr .mt{font-size:12.5px;color:var(--mut2)}
.sbr.more,.sbr.mu{min-height:32px;font-size:13px}
.sbd{width:8px;height:8px;border-radius:50%;background:var(--acc-solid);flex:none}.sbd.bad{background:var(--bad)}

.ib{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;flex:none;color:rgba(255,255,255,.82);border:0;background:transparent;padding:0}
.ib:hover{background:rgba(255,255,255,.08);color:#f5f5f5}
.ib.cp{width:28px;height:28px}
.ib.cp svg{width:16px;height:16px}
.ib.cp.done{color:var(--ok)}
svg.dots{stroke-width:3}
.seg{display:inline-flex;padding:3px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--line);flex:none;margin-left:14px}
.seg a{display:inline-flex;align-items:center;height:30px;padding:0 14px;border-radius:999px;font-size:13.5px;font-weight:600;color:var(--mut);white-space:nowrap}
.seg a:hover{color:#f5f5f5}
.seg .on{background:var(--held);color:#f5f5f5}

.menu{position:relative;flex:none}
.menu[open]>summary{background:rgba(255,255,255,.1);color:#f5f5f5}
.pop{position:absolute;right:0;top:calc(100% + 6px);min-width:250px;background:var(--float);border:1px solid var(--line2);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.5);padding:6px;z-index:5}
.menu.up .pop{top:auto;bottom:calc(100% + 6px)}
.pop.wide{width:min(460px,calc(100vw - 40px));padding:14px;display:flex;flex-direction:column;gap:14px;max-height:min(72vh,660px);overflow:auto}
.mi{display:flex;align-items:center;gap:10px;height:36px;padding:0 10px;border-radius:10px;font-size:14px;font-weight:400;color:inherit;width:100%;border:0;background:none;text-align:left;white-space:nowrap}
.mi:hover,.mi.on{background:rgba(255,255,255,.08);color:inherit}
.mi svg{width:16px;height:16px;color:var(--mut)}
/* A scroller in floating chrome keeps a bar, thin and quiet: a dialog has no other cue that more is below. */
.pop.wide,.dbd,.cg{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.22) transparent}
.lb{font-size:12.5px;font-weight:600;color:var(--mut);margin-bottom:6px}
.chips{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.chips .chip{display:inline-block;line-height:20px;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.fl{gap:6px;flex-wrap:wrap;font-size:13.5px;margin-bottom:-6px}
.fl>a:not(.chip){margin-left:10px}

.pane{margin:12px 12px 12px 292px;min-height:calc(100vh - 24px);min-height:calc(100dvh - 24px);border-radius:20px;background:var(--pane);border:1px solid var(--line);display:flex;flex-direction:column}
.hd{display:flex;align-items:center;gap:10px;min-height:68px;padding:0 16px 0 28px;flex:none}
.hd h1{font-size:27px;font-weight:300;letter-spacing:-.02em;white-space:nowrap;line-height:36px}
.hd:has(.bk){padding-left:12px}
.hd h1.two{min-width:0;white-space:normal;font-size:21px;font-weight:400;line-height:26px;letter-spacing:-.01em;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.hd .no{font-size:14px;margin-left:6px;flex:none}
.hd .kd{display:inline-flex;align-items:center;gap:6px;flex:none;font-size:13.5px;font-weight:600;color:var(--mut);white-space:nowrap}
.hd .kd svg{width:16px;height:16px}
.hd .kd .mono{color:var(--mut2);font-weight:400}
.col{padding:2px 28px 24px;display:flex;flex-direction:column;gap:18px;flex:1;min-width:0}
.g21{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px;align-items:start}
.stack{display:flex;flex-direction:column;gap:18px;min-width:0}
.st{display:flex;flex-direction:column;gap:6px;min-width:0}
.sec{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;color:var(--mut);min-height:28px;padding:0 4px}
.sec .n{color:var(--mut2);font-weight:400}
.sec a,.sec .tail{margin-left:auto;font-size:13.5px}
.sec .tail{font-weight:400}
.sec .pop a{margin-left:0}
.sec .pop .chip{font-size:12px}
.fg{display:flex;flex-direction:column;gap:6px}
.grp{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.grp.now,.grp.ask{margin-bottom:16px}
.grp.now .r{padding-top:14px;padding-bottom:14px}
.grp.now .tt{font-size:16px;font-weight:700;line-height:1.35}
.grp.pad{padding:12px 14px}
.r{display:flex;align-items:center;gap:12px;padding:6px 14px;min-height:44px;border-top:1px solid var(--line)}
.r:first-child{border-top:0}
.r.t{min-height:52px}
.r.d{min-height:36px;padding:4px 14px}
.bx{flex:1;min-width:0}
.tt{font-size:14px;font-weight:600;line-height:20px}
.mt{font-size:13px;line-height:18px;color:var(--mut)}
.sm{font-size:12.5px}
.tb{display:grid;grid-template-columns:var(--cols);align-items:center;gap:14px;padding:4px 14px;min-height:40px;border-top:1px solid var(--line);font-size:13.5px;white-space:nowrap}
.grp .tb:first-child{border-top:0}
.tb.th{min-height:20px;border:0;padding:0 15px;margin-bottom:-8px;font-size:12px;color:var(--mut2);font-weight:600}
.tb>*{min-width:0}
a.tb,a.r{font-weight:400;color:inherit}
a.tb:hover,a.r:hover{background:var(--held);color:inherit}
.so{width:100%;border:0;background:none;text-align:left;font-weight:400}
.so:hover{background:var(--held)}
.so svg{color:var(--mut)}
.wk{--cols:16px 52px minmax(0,1fr) 150px 120px 86px 110px 96px}
.pl{--cols:16px 52px minmax(0,1fr) 120px 128px 132px 112px 120px 76px}
.why{display:none}
/* A Pull requests row with a "Fix conflicts" or "Fix CI" button (#7052): the row's link spans the grid and the button sits at the end of the
   title's column on a wide screen, under the title on a phone. A button can't sit inside the link. */
.tbx{display:grid;grid-template-columns:var(--cols);column-gap:14px;align-items:center;padding:0 14px;border-top:1px solid var(--line)}
.grp .tbx:first-child{border-top:0}
.tbx>.tb{grid-column:1/-1;grid-row:1;margin:0 -14px;border-top:0}
.tbx>.ra{grid-column:3;grid-row:1;justify-self:end;position:relative}
.tbx .ttl{padding-right:176px}
.bad{color:var(--bad)}.add{color:var(--ok)}.del{color:var(--bad)}
.ttl{display:flex;align-items:center;gap:8px;min-width:0}
.who{display:flex;align-items:center;gap:6px;min-width:0}
.note{font-size:13px;color:var(--mut2);padding:0 4px}

.chip{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;border:1px solid rgba(255,255,255,.18);font-size:12px;font-weight:600;white-space:nowrap;flex:none;color:var(--mut)}
.chip.bad{color:var(--bad);border-color:rgba(255,156,156,.4)}
.chip.on{border-color:var(--acc-bd);background:var(--acc-bg);color:var(--acc)}
a.chip,button.chip{background:none;cursor:pointer}
a.chip:hover,button.chip:hover{color:#f5f5f5;border-color:rgba(255,255,255,.4)}
a.chip.on,button.chip.on{background:var(--acc-bg)}
a.chip.on:hover,button.chip.on:hover{color:#f3dc92;border-color:var(--acc)}
a.chip.on{gap:6px}
.iv .chip{gap:6px}.iv .n{font-weight:400;opacity:.75}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 16px;border-radius:999px;border:1px solid transparent;background:#f5f5f5;color:#0b0a0d;font-size:14px;font-weight:700;white-space:nowrap;flex:none}
.btn.gh{background:transparent;color:#f5f5f5;border-color:rgba(255,255,255,.26)}
.btn.sm{height:32px;padding:0 14px;font-size:13.5px}
a.btn:hover{color:#0b0a0d}a.btn.gh:hover{color:#f5f5f5}
.btn svg{width:15px;height:15px;stroke-width:2.4}
.btn.off{opacity:.45;cursor:default}

.s{width:16px;height:16px;border-radius:50%;flex:none;display:grid;place-items:center}
.s:after{content:"";display:block}
.s.ok{background:var(--ok)}
.s.ok:after{width:4px;height:8px;border:solid #0b0a0d;border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)}
.s.wt{border:2px solid var(--warn)}
.s.wt:after{width:4px;height:5px;border-left:2px solid var(--warn);border-bottom:2px solid var(--warn);transform:translate(1px,-1px)}
.s.bad{background:var(--bad)}
.s.bad:after{width:8px;height:2px;background:#0b0a0d}
.s.run{border:2px solid var(--acc);border-right-color:transparent;transform:rotate(30deg);animation:s-run 1.2s linear infinite}
@keyframes s-run{from{transform:rotate(30deg)}to{transform:rotate(390deg)}}
@media (prefers-reduced-motion:reduce){.s.run{animation:none}}
.s.hand{border:2px solid var(--acc);background:linear-gradient(90deg,var(--acc) 50%,transparent 50%)}
.s.idle{border:2px solid rgba(255,255,255,.4)}
.s.dr{border:2px dashed rgba(255,255,255,.5)}
.s.mg{background:#b9a6ff}
.s.mg:after{width:4px;height:8px;border:solid #0b0a0d;border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)}
.s.off{border:2px solid rgba(255,255,255,.4)}
.s.off:after{width:6px;height:2px;background:rgba(255,255,255,.5)}

.av{width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:11px;font-weight:700}
.av.s2{width:22px;height:22px;font-size:10px}
.av.sq{border-radius:8px}
.av.s2.sq{border-radius:6px}
.c1{background:#3a2a22;color:#f2994a}.c2{background:#3a2330;color:#f47fa4}.c3{background:#1e3526;color:#7fdc97}.c4{background:#1c3340;color:#5cc8f0}.c5{background:#2f2a44;color:#b9a6ff}.c6{background:#3a3320;color:#e9c46a}

.kv{display:grid;grid-template-columns:112px minmax(0,1fr);gap:10px 12px;font-size:13.5px;align-items:start}
.kv dt{color:var(--mut)}
.kv dd{min-width:0;display:flex;flex-wrap:wrap;gap:6px 10px}
.lk2{min-width:0}

.rm{overflow:hidden}
.tlh,.tlr{display:grid;grid-template-columns:minmax(300px,38%) minmax(0,1fr)}
.tlr .mt a{font-weight:400;color:inherit}
.tlr .mt a:hover{color:var(--acc)}
.tlh{font-size:12.5px;color:var(--mut2)}
.tlh .nm{padding:8px 14px}
.wks{display:grid;grid-template-columns:repeat(8,minmax(0,1fr))}
.wks span{padding:8px 4px 8px 8px;border-left:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wks .wh{font-weight:600}
.tlr{min-height:46px;align-items:center;border-top:1px solid var(--line);font-weight:400;color:inherit}
.tlr .nm{padding:0 14px;min-width:0;display:flex;align-items:center;gap:8px}
summary.tlr:hover,a.tlr:hover{background:var(--held);color:inherit}
.cv{width:16px;height:16px;color:var(--mut2);transition:transform .12s}
details[open]>summary .cv{transform:rotate(90deg)}
.tlr.sub{min-height:38px;font-size:13.5px}
.tlr.sub .nm{padding-left:38px}
.trk{position:relative;height:46px;align-self:stretch;background:repeating-linear-gradient(90deg,var(--line) 0 1px,transparent 1px 12.5%)}
.sub .trk{height:auto;min-height:38px}
.bar{position:absolute;top:14px;height:18px;border-radius:6px;background:rgba(255,255,255,.14);overflow:hidden}
.sub .bar{top:13px;height:12px;border-radius:4px}
.bar.cut{border-top-left-radius:0;border-bottom-left-radius:0}
.bar i{display:block;height:100%;background:rgba(255,255,255,.62)}
.today{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--acc-solid)}

.by1{gap:8px;font-size:13px;padding:0 4px;color:var(--mut);min-width:0}
.by1 .wh{font-weight:600}
.md{font-size:14px;line-height:21px;overflow-wrap:anywhere}
.md>*+*{margin-top:10px}
.md h3{font-size:16px;font-weight:600;line-height:22px}
.md h4{font-size:14.5px;font-weight:600}
.md h5,.md h6{font-size:13.5px;font-weight:600;color:var(--mut)}
.md>h3:not(:first-child),.md>h4:not(:first-child){margin-top:18px}
.md ul,.md ol{margin:0;padding-left:22px}
.md li+li,.md li>ul,.md li>ol{margin-top:4px}
.md li.task{list-style:none;margin-left:-22px;display:grid;grid-template-columns:16px minmax(0,1fr);gap:0 8px;align-items:start}
.md li.task>ul,.md li.task>ol{grid-column:2}
.cb{width:16px;height:16px;border-radius:5px;border:1.5px solid rgba(255,255,255,.34);display:inline-grid;place-items:center;flex:none;margin-top:2px}
.cb.on{background:var(--acc-solid);border-color:var(--acc-solid)}
.cb.on:after{content:"";width:4px;height:8px;border:solid #0b0a0d;border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)}
.md code{font-family:var(--mono);font-size:12.5px;padding:1px 5px;border-radius:5px;background:rgba(255,255,255,.07)}
.code{font-family:var(--mono);font-size:12.5px;line-height:20px;background:#0f0e12;border:1px solid var(--line);border-radius:12px;padding:12px 14px;white-space:pre;overflow:auto;color:rgba(255,255,255,.84);margin:0}
.md blockquote{margin:0;padding-left:12px;border-left:2px solid var(--line2);color:var(--mut)}
.md hr{border:0;border-top:1px solid var(--line)}
.md .tw{overflow:auto}
.md table{border-collapse:collapse;font-size:13.5px}
.md th,.md td{border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top}
.md th{color:var(--mut);font-weight:600}
.cm{display:flex;gap:10px;padding:12px 14px;border-top:1px solid var(--line);align-items:flex-start}
.cm:first-child{border-top:0}
.by{display:flex;align-items:baseline;gap:4px 8px;margin-bottom:4px;flex-wrap:wrap}
.hb-tx{margin:0;font-size:14px;line-height:20px;white-space:pre-wrap;overflow-wrap:anywhere}
/* The Hub is its channel (#6948): the log fills the pane and scrolls inside it, the composer is pinned under it. */
.pane:has(.chat){height:calc(100dvh - 24px);min-height:0}
.col:has(>.chat){min-height:0;gap:0;padding-bottom:14px}
.chat{display:flex;flex-direction:column;flex:1;min-height:0}
.chat-log{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;padding:4px 0 10px}
.chat-log>:first-child{margin-top:auto}
.hb-none{margin:auto;font-size:13.5px}
.dd{display:flex;align-items:center;gap:12px;margin:14px 0 4px;font-size:12px;font-weight:600;color:var(--mut2)}
.dd:before,.dd:after{content:"";flex:1;border-top:1px solid var(--line)}
.hg{display:flex;gap:10px;align-items:flex-start;padding:5px 4px}
.hg .by{margin-bottom:0}
.ml{display:flex;align-items:baseline;gap:10px;min-width:0}
.ml .hb-tx{flex:1;min-width:0}
.tm{flex:none;font-size:11.5px;color:var(--mut2);font-variant-numeric:tabular-nums}
.by .tm{margin-left:auto}
.hb-rp{display:flex;gap:8px;align-items:flex-start;margin:4px 0 2px;padding:4px 0 4px 10px;border-left:2px solid var(--line2)}
.hb-rp .by{margin-bottom:0;font-size:13px}
.hb-st{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:2px;font-size:12.5px;color:var(--mut2)}
.hb-fail{color:var(--bad)}
.pend .ml{opacity:.5}
.fail .ml{opacity:.7}
.mn{color:var(--acc);background:var(--acc-bg);border-radius:4px}
.hb-tx .mn{padding:0 2px;font-weight:600}
/* A #number inside a sentence is small, on the text's own line (#7024); one alone on its line is a row with its title. */
.ref{white-space:nowrap;font-weight:600;color:inherit;text-decoration:none}
.ref:hover{color:var(--acc)}
.ref .s{display:inline-grid;width:12px;height:12px;margin:-2px 3px 0 0;vertical-align:middle}
.ref .mono{font-size:13px}
.ref-row{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%;padding:2px 0;font-size:13.5px;color:inherit;text-decoration:none}
.ref-row:hover .mono{color:var(--acc)}
.ref-row .mono{flex:none;font-weight:600}
.ref-row .el{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mut)}
.tx{flex:1;min-width:0}
.more>summary,.hb-dt>summary{cursor:pointer;width:max-content;font-size:12.5px;font-weight:600;color:var(--acc)}
.more[open]>summary{display:none}
.hb-nd{margin-top:8px}
.hb-lb{font-size:12px;font-weight:600;color:var(--mut2)}
.hb-nd ul{margin:2px 0 0;padding-left:18px;font-size:14px;line-height:20px}
.hb-dt{margin-top:8px;font-size:13px;line-height:19px;color:var(--mut)}
.hb-dt>summary{color:var(--mut2)}
.hb-dt>summary:before{content:"";display:inline-block;width:0;height:0;margin-right:6px;vertical-align:1px;border:4px solid transparent;border-left:5px solid currentColor;border-right-width:0}
.hb-dt[open]>summary:before{transform:rotate(90deg)}
.hb-dt[open]>summary{margin-bottom:4px}
.hb-dt .hb-tx{font-size:13px;line-height:19px}
.hb-dt .hb-tx+.hb-tx,.hb-dt ul+.hb-tx,.hb-dt ol+.hb-tx{margin-top:6px}
.hb-dt ul,.hb-dt ol{margin:4px 0;padding-left:18px}
.hb-dt li>.ref-row{font-size:13px}
.hb-dt li:has(>.ref-row:only-child){list-style:none;margin-left:-18px}
.clk{font-variant-numeric:tabular-nums}
.lk{background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--acc);cursor:pointer}
.inl{display:inline}
.hb-nx{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-top:8px}
.nx{display:flex;flex-direction:column;gap:6px;min-width:0;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
.nx-tx{margin:0;font-size:13px;line-height:19px;color:var(--mut);overflow-wrap:anywhere}
.nx-go{display:flex;align-items:center;gap:12px;margin-top:auto;font-size:13px}
.cmp-to{display:flex;align-items:center;gap:6px;width:max-content;margin:0 0 6px 4px;font-size:12.5px;font-weight:600;color:var(--acc)}
.cmp-to[hidden]{display:none}
.hb-why{margin:0 0 6px;padding:0 4px;font-size:12.5px}
.cmp{flex:none;position:relative}
.cmp-box{position:relative;display:flex;align-items:flex-end;gap:8px;padding:6px 6px 6px 12px;border:1px solid var(--line2);border-radius:14px;background:var(--card)}
.cmp-box:focus-within{border-color:var(--acc-bd)}
.cmp-in,.cmp-hl{font:inherit;font-size:14px;line-height:20px;letter-spacing:normal;padding:6px 0;margin:0;border:0;white-space:pre-wrap;overflow-wrap:anywhere}
.cmp-in{flex:1;min-width:0;height:32px;max-height:140px;resize:none;overflow-y:hidden;background:transparent;color:#f5f5f5;outline:none;position:relative;z-index:1}
.cmp-in::placeholder{color:var(--mut2)}
.cmp-hl{position:absolute;left:12px;right:46px;top:6px;bottom:6px;overflow:hidden;color:#f5f5f5;pointer-events:none}
.cmp-box.hl .cmp-in{color:transparent;caret-color:#f5f5f5}
.cmp-hl mark{color:var(--acc);background:var(--acc-bg);border-radius:3px}
.cmp-go{flex:none;display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:10px;background:var(--acc-solid);color:#0b0a0d;cursor:pointer}
.cmp-go svg{width:16px;height:16px;stroke-width:2.4}
.cmp-menu{position:absolute;left:0;right:0;bottom:calc(100% + 6px);max-height:280px;overflow:auto;padding:4px;background:var(--float);border:1px solid var(--line2);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.5);z-index:5}
.cmp-opt{display:flex;align-items:center;gap:8px;min-width:0;height:34px;padding:0 10px;border-radius:8px;font-size:13.5px;cursor:pointer}
.cmp-opt.on{background:var(--held)}
.hb-st>span:nth-child(2){flex:1;min-width:0}
.fin{border-top:1px solid var(--line)}
.fin:first-child{border-top:0}
.fin>summary{border-top:0}
.fin>summary:hover{background:var(--held)}

dialog{color:inherit}
.dlg{background:var(--float);border:1px solid var(--line2);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.6);padding:0;overflow:hidden;color:#f5f5f5}
.dlg[open]{display:flex;flex-direction:column}
.dlg::backdrop{background:rgba(6,5,8,.62)}
.scrim{position:fixed;inset:0;background:rgba(6,5,8,.62);z-index:8}
.dlg.new{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:min(660px,calc(100vw - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);display:flex;flex-direction:column}
.dlg.new>form{display:flex;flex-direction:column;min-height:0}
.dlg .hd{min-height:60px;padding:0 12px 0 22px}
.dlg h2{font-size:17px;font-weight:600;line-height:24px}
.dlg .grp{background:rgba(255,255,255,.03)}
.dbd{padding:0 22px 4px;display:flex;flex-direction:column;gap:14px;overflow:auto;min-height:0}
.ft{display:flex;align-items:center;gap:10px;padding:16px 22px 18px;flex:none}
.ti{font:inherit;font-size:18px;font-weight:600;line-height:26px;padding:2px;background:none;border:0;outline:0;color:#f5f5f5;caret-color:var(--acc);width:100%}
.ta{font:inherit;font-size:14px;line-height:20px;width:100%;min-height:64px;padding:10px 12px;border-radius:12px;border:1px solid var(--line2);background:rgba(255,255,255,.04);color:#f5f5f5;caret-color:var(--acc);outline:0;resize:vertical;display:block}
.ta:focus-visible{border-color:rgba(255,255,255,.5)}
.ti::placeholder,.ta::placeholder{color:var(--mut2)}
.picks{display:flex;flex-wrap:wrap;gap:6px}
select.chip.pk{font:inherit;font-size:12px;font-weight:600;height:26px;max-width:180px;padding:0 8px;background:var(--float);color:#f5f5f5;cursor:pointer;text-overflow:ellipsis}
select.chip.pk:focus-visible{outline:3px solid rgba(255,255,255,.7);outline-offset:2px}
.r[hidden]{display:none}
.r .k{width:104px;flex:none}
.r .lb{flex:none}
.r .va{flex:1;min-width:0;text-align:right;overflow-wrap:anywhere;padding:4px 0}
.r .stack2{display:flex;flex-direction:column;gap:4px;min-width:0}
.cmf{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-top:1px solid var(--line)}
.cmf:first-child{border-top:0}
.grp:has(.menu[open]){overflow:visible}
.menu.pkm .pop{left:0;right:auto;min-width:170px}
.menu.pkm>summary{gap:4px;height:24px;color:#f5f5f5}
.menu.pkm>summary .cv{width:12px;height:12px}
.pop form{display:contents}
.dlg.find{width:min(720px,calc(100vw - 24px));max-height:min(640px,calc(100vh - 124px));max-height:min(640px,calc(100dvh - 124px));margin:92px auto auto}
.cmdin{display:flex;align-items:center;gap:12px;height:58px;padding:0 16px 0 20px;border-bottom:1px solid var(--line);flex:none}
.cmdin>svg{width:20px;height:20px;color:var(--mut)}
.cmdin input{flex:1;min-width:0;background:none;border:0;outline:0;font-size:17px;caret-color:var(--acc)}
.cmdin input::-webkit-search-cancel-button{display:none}
.kinds{gap:6px;padding:10px 18px 4px;flex:none}
.cg{padding:2px 8px 8px;overflow:auto;flex:1;min-height:0}
.cg .sec{padding:0 12px;min-height:32px;font-size:12.5px}
.cg .none{padding:10px 12px}
.mi.t{height:42px;padding:0 12px;gap:12px}
.mi.t .tt{flex:none;max-width:60%}
.cft{display:flex;align-items:center;gap:16px;height:44px;padding:0 18px;border-top:1px solid var(--line);font-size:12.5px;color:var(--mut2);flex:none}
.cft .mid{gap:6px;flex:none}

.door{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;text-align:center}
.door .mk{width:44px;height:44px;border-radius:14px}
.door .mk svg{width:24px;height:24px}
.door h1{font-size:19px;font-weight:600;letter-spacing:-.01em;line-height:24px;margin-top:-4px}
.door .mu{max-width:340px;margin-top:-10px}
.door .btn{gap:9px;height:40px;padding:0 20px;margin-top:10px}
.door .btn svg{width:17px;height:17px}
.say{display:flex;gap:8px;align-items:center;font-size:13.5px;color:var(--mut)}
.cn{display:flex;flex-direction:column;align-items:stretch;gap:8px;width:min(320px,100%);text-align:left}
.cn .lbl,.fd .lbl{font-size:12.5px;font-weight:600;color:var(--mut)}
.cn .two{gap:8px;margin-top:10px}
.cn .two .btn{flex:1;margin-top:0}
.cn .say{margin-top:2px;align-items:flex-start}
.cn .say .s{margin-top:2px}
.cn.wd{width:min(560px,100%)}
.cn.wd .two{justify-content:flex-end}
.cn.wd .two .btn{flex:none}
.sec .pop .mi{color:#f5f5f5}
.md pre.wr,.md pre.wr code{white-space:pre-wrap;overflow-wrap:anywhere}
.md pre.wr code{padding:0;background:none}

.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.tile{padding:12px 16px 14px;border-left:1px solid var(--line);min-width:0}
.tile:first-child{border-left:0}
.big{font-size:26px;font-weight:300;line-height:32px;letter-spacing:-.02em}
.adr{height:28px;padding:0 10px;font-weight:400;color:#f5f5f5;flex:0 1 auto;min-width:0;margin-left:6px;user-select:all}
.gap{gap:8px}
/* A row's trailing actions (#6945): beside the words on a wide screen, on their own line under them on a phone (.ac). */
.ra{display:flex;align-items:center;gap:8px;flex:none}
.fld.sm{height:32px;width:120px;border-radius:10px}
.tl{--cols:minmax(0,1fr) minmax(0,1.2fr) 60px 48px}
.tl .num{text-align:right}
.lg{--cols:176px minmax(0,150px) minmax(0,1fr) 90px minmax(0,1.2fr) 70px}
.ag a.tt{color:inherit}
.ag a.tt:hover{color:var(--acc)}
.lg .x-ms{text-align:right}
.lg .x-sym{display:none}
.cl{border-top:1px solid var(--line)}
.cl:first-child{border-top:0}
.cl>summary{border-top:0}
.cl>summary::-webkit-details-marker{display:none}
.cl>summary:focus-visible{outline:3px solid rgba(255,255,255,.7);outline-offset:-3px}
.cl[open]>summary{background:var(--held)}
.cd{padding:14px 14px 16px;border-top:1px solid var(--line);background:rgba(0,0,0,.2);font-size:13.5px;white-space:normal}
.cdg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:18px;align-items:start}
.cdg .sec{padding:0;min-height:28px}
.pay{display:flex;flex-direction:column;gap:4px;min-width:0}
.code.wrap{white-space:pre-wrap;overflow-wrap:anywhere;max-height:320px}
.wr{white-space:pre-wrap;overflow-wrap:anywhere}
.dlg.su{width:min(600px,calc(100vw - 24px))}
.dlg.new .hd{flex-wrap:nowrap}
.dlg.new .hd h2{padding:10px 0}
.dlg h3{font-size:15px;font-weight:600;line-height:22px}
.stp{list-style:none;display:flex;gap:6px;margin:0;padding:0 22px 18px;flex:none}
.stp li{flex:1;min-width:0}
.stp a{display:flex;align-items:center;gap:7px;padding-top:9px;border-top:2px solid var(--line2);color:var(--mut2);font-size:12.5px;font-weight:600}
.stp a:hover{color:#f5f5f5}
.stp a.dn{border-top-color:var(--ok);color:var(--mut)}
.stp a.on{border-top-color:var(--acc-solid);color:#f5f5f5}
.stp .n{width:16px;height:16px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:10.5px;line-height:1;background:rgba(255,255,255,.1)}
.stp a.on .n{background:var(--acc-solid);color:#0b0a0d}
.fd{display:flex;flex-direction:column;gap:6px}
.fd .lbl{padding:0 4px}
.fd .fld{flex:none}
.su .kv{padding:0 4px}
.su .kv dd .fa{flex:1 1 100%;font-size:12.5px;margin-top:-4px}
.su .pr{max-height:176px}
.ft form{display:flex}
.su form:invalid button[type=submit]{opacity:.45;pointer-events:none}
.nbs{--cols:104px minmax(0,1fr) 16px 70px}
.nb.on{background:var(--held)}
.nb .x-ms{text-align:right}
.lv[hidden],[data-live-pause][hidden]{display:none}
.lv{gap:6px;font-size:12.5px;font-weight:400;color:var(--mut2)}
.lv .dot{width:8px;height:8px;border-radius:50%;background:var(--mut2)}
.lv.on .dot{background:var(--ok)}
.ctr{justify-content:center;padding-top:6px}

@media (max-width:1500px){
  .pl{--cols:16px 52px minmax(0,1fr) 128px 132px 112px 120px 76px}
  .pl .x-on{display:none}
}
@media (max-width:1180px){
  .wk{--cols:16px 52px minmax(0,1fr) 120px 96px}
  .wk .x-epic,.wk .x-pr,.wk .x-ask{display:none}
  .pl{--cols:16px 52px minmax(0,1fr) 128px 132px 76px}
  .pl .x-on,.pl .x-ch,.pl .x-ask{display:none}
  .tlh,.tlr{grid-template-columns:240px minmax(0,1fr)}
  .g21{grid-template-columns:minmax(0,1fr)}
  .lg{--cols:176px minmax(0,130px) minmax(0,1fr) 80px minmax(0,1fr)}
  .lg .x-ms{display:none}
  .cdg{grid-template-columns:minmax(0,1fr)}
  .nbs{--cols:104px minmax(0,1fr) 16px}
}
/* A window too short for the places and the account row: the whole sidebar scrolls again, with no bar. */
@media (max-height:520px) and (min-width:821px){
  .sd{overflow-y:auto;scrollbar-width:none}
  .sd::-webkit-scrollbar{display:none}
  .nv,.sba{flex:none}
  .sbl{overflow:visible}
}
@media (max-width:820px){
  .sd{position:static;width:auto;margin:12px 12px 0;flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px}
  .sd .top{padding:0 8px 0 4px}
  .sd .top span:last-child{display:none}
  .sd .fx{display:none}
  .rw{height:36px;padding:0 10px;font-size:14px}
  .rw svg{display:none}
  .nv{flex:1 1 100%;order:2;min-width:0}
  .sbp{flex-direction:row;gap:4px;overflow-x:auto;scrollbar-width:none}
  .sbp::-webkit-scrollbar{display:none}
  .rw{white-space:nowrap}
  .rw.phone{display:flex}
  .rw .ct{margin-left:6px}.rw .sbd{margin-left:6px}
  .sba{display:none}
  .me{border-top:0;padding:0 0 0 4px;margin-left:auto}
  .me .bx{display:none}
  /* The account row is at the top on a phone, so its menu opens down. */
  .me .menu.up .pop{top:calc(100% + 6px);bottom:auto}
  .pane{margin:12px;min-height:0}
  .hd{padding:0 16px}
  .dlg.new .ft{flex-wrap:wrap;justify-content:flex-end}
  .dlg.new .ft .fx{flex:1 1 100%}
  .stp{padding:0 16px 14px}
  .stp li:has(.on){flex:3}
  .stp a:not(.on) .el{display:none}
  .col{padding:2px 12px 16px}
  .wk,.pl{--cols:16px 52px minmax(0,1fr)}
  .wk .x-on,.wk .x-when,.pl .x-ck,.pl .x-rv,.pl .x-when{display:none}
  .pl .tb:not(.th){padding-top:6px;padding-bottom:6px}
  .pl .ttl{flex-direction:column;align-items:flex-start;gap:0}
  .pl .ttl>*{max-width:100%}
  .pl .why{display:block}
  .tbx>.ra{grid-row:2;justify-self:start;padding-bottom:10px}
  .tbx .ttl{padding-right:0}
  .pl .tt.el{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
  .sd .acts{padding:0;flex:1 1 100%;order:1}
  .sd .acts .fx{display:block}
  .hd{flex-wrap:wrap;padding:10px 12px;row-gap:6px}
  .seg{margin-left:0;order:3;max-width:100%;overflow:auto}
  .tlr{grid-template-columns:minmax(0,1fr)}
  .tlh,.trk{display:none}
  .dlg.find{margin-top:12px;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px)}
  .cft .el{display:none}
  .lg{--cols:minmax(0,140px) 20px minmax(0,1fr) 16px}
  .lg .mono{font-size:12px}
  .lg .x-about,.lg .x-out,.lg .who .el{display:none}
  .lg .th span:nth-child(2){visibility:hidden}
  .ag{align-items:flex-start;padding-top:10px;padding-bottom:10px}
  .ag .ttl{align-items:flex-start}
  .ag .tt.el{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
  .ag .ttl .mono{line-height:20px}
  .ag .mt{margin-top:2px}
  .ag .op,.sr .op{width:32px;padding:0}
  .ag .x-lbl,.ag .x-for,.ag .who .el,.sr .x-lbl{display:none}
  /* A row with actions wraps: the mark and the words keep the first line at full width, and the actions (.ra) take the
     line under them from the words' left edge, wrapping again when they do not fit side by side (#6945). */
  .ac{flex-wrap:wrap;row-gap:4px;padding-bottom:10px}
  .ac .bx{flex:1 1 calc(100% - 40px)}
  .ac .bx+.s,.ac .bx+.ubar+.s{margin-left:auto}
  .ac>.ra{flex:1 1 100%;flex-wrap:wrap;row-gap:6px;margin-left:28px}
  /* On a phone the page itself scrolls, and the Hub's composer is pinned to the bottom, above the home bar and the keyboard. */
  .pane:has(.chat){height:auto}
  .chat-log{overflow:visible}
  .cmp{position:sticky;bottom:var(--kb,0px);z-index:2;background:var(--pane);padding:8px 0 calc(8px + env(safe-area-inset-bottom))}
  .cmp-in,.cmp-hl{font-size:16px}
  .cmp-hl{top:6px;bottom:6px}
  .lg .x-sym{display:block}
  .tl{--cols:minmax(0,1fr) 60px 40px}
  .tl .x-what{display:none}
  .tile{padding:10px 12px 12px}
  .big{font-size:22px;line-height:28px}
  .adr{order:3;margin-left:0}
}
`;

/** `.l37{left:37%}` and `.w37{width:37%}` for every whole percent: where a roadmap bar starts and how long it is. */
const PLACES = Array.from({ length: 101 }, (_, percent) => `.l${percent}{left:${percent}%}.w${percent}{width:${percent}%}`).join("");

export const STYLES = BASE + PLACES + PLAYBOOK_STYLES + CARD_STYLES + USAGE_STYLES + CHART_STYLES + UPTIME_STYLES + METRICS_STYLES + PRESS_STYLES + NOTICE_STYLES + "\n";
