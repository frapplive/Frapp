import { ASKS_CLAUDE } from "../hub.js";
import { TOKEN } from "./hub-pages.js";
import { NOTICE_PARAMS } from "./notice.js";
/**
 * The console's one script, served from its own address and nowhere else.
 * It adds what a page cannot do by itself: the Find menu over any page, its
 * keys, closing an open menu on a click elsewhere, every press showing it
 * is working until the next page draws and sending a form only once, a copy button, a button held off until a name is typed, the related issues under a new issue's title, the
 * call log's rows that open and arrive as calls are made, and every other
 * page fetching itself again when what it shows changes. Every
 * server page works without it (menus are `details`; Find's own page, `/find`, is a React page since #7176 and needs its bundle,
 * and the server itself files no second copy of an issue just filed, or
 * still being filed).
 *
 * Results are put into the page as text, never as markup. The exceptions
 * are the call log and a page fetching itself again: a row, what it opens
 * to and a page's pane are the server's own pages' markup, fetched from the
 * console's own address and parsed without running anything.
 */
/**
 * The Hub's channel (#6948): kept apart as raw text so its patterns need no
 * second escaping, and run inside the one script so the live refresh below
 * can leave the composer alone (`inComposer`, `chatSwap`).
 */
const CHAT = `  const CHAT_TOKEN = ${JSON.stringify(TOKEN.source)};
  const CHAT_ASKS = ${JSON.stringify(ASKS_CLAUDE.source)};
` + String.raw`
  // ── The Hub's channel (#6948): the composer, sending without a reload, the @ and # lists, and the log's scroll. ──
  // Every page without a channel skips all of it; the channel's form still posts without the script.
  const chat = document.querySelector("[data-chat]");
  const chatLog = chat ? chat.querySelector("[data-chat-log]") : null;
  const composer = chat ? chat.querySelector("form[data-chat-composer]") : null;
  const field = composer ? composer.querySelector("textarea[name=text]") : null;
  // The log scrolls inside the pane on a wide screen; on a phone the page itself scrolls and the composer is pinned (styles.ts).
  function chatScroller() {
    if (!chatLog) return null;
    const style = window.getComputedStyle(chatLog);
    return style.overflowY === "auto" || style.overflowY === "scroll" ? chatLog : document.scrollingElement || document.documentElement;
  }
  function chatAtBottom() {
    const scroller = chatScroller();
    if (!scroller) return false;
    const height = scroller === chatLog ? scroller.clientHeight : window.innerHeight;
    return scroller.scrollHeight - scroller.scrollTop - height < 48;
  }
  function chatToBottom() {
    const scroller = chatScroller();
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }
  // A follow-up (part 2 of #7024): while the reader's next message would follow Claude's answer to them, the server says for how
  // many seconds more (data-follow-left on the composer), and the composer shows its Claude mark and "Reply to Claude". The window
  // is kept on this browser's own clock, and every live swap says it again, so a message from someone else shuts it at once.
  const chatTo = composer ? composer.querySelector("[data-chat-to]") : null;
  let followUntil = 0;
  // Follow-ups still being sent: the window reads as shut meanwhile, and a swap drawn before one was kept cannot open it again.
  let followSending = 0;
  function followSet(left) {
    followUntil = left ? Date.now() + Number(left) * 1000 : 0;
    followMark();
  }
  function followOpen() {
    return !followSending && Date.now() < followUntil;
  }
  // The mark shows while the typed text asks @Claude or the window is open: then the message will be answered.
  function followMark() {
    if (!field) return;
    const open = followOpen();
    if (chatTo) chatTo.hidden = !(open || new RegExp(CHAT_ASKS, "i").test(field.value));
    const resting = field.dataset.placeholder || field.placeholder;
    const wanted = open ? "Reply to Claude" : resting;
    if (field.placeholder !== wanted) field.placeholder = wanted;
  }
  if (composer) {
    followSet(composer.dataset.followLeft);
    if (field) field.addEventListener("input", followMark);
    window.setInterval(followMark, 1000);
  }
  // A field in the composer never holds the page's live refresh back: the log is swapped around it (chatSwap).
  function inComposer(node) {
    return !!(composer && node && composer.contains(node));
  }
  // The live refresh's part for a channel: the log and the line by the composer are swapped, the composer is left as it is,
  // a message still being sent stays at the end, and the view follows only a reader who was at the bottom.
  function chatSwap(next) {
    const nextLog = next.querySelector("[data-chat-log]");
    if (!chatLog || !nextLog) return false;
    const follow = chatAtBottom();
    const scroller = chatScroller();
    const top = scroller ? scroller.scrollTop : 0;
    const local = [...chatLog.querySelectorAll("[data-local]")].filter((node) => !(node.dataset.id && nextLog.querySelector("#m" + node.dataset.id)));
    // A Details or Show more the reader opened stays open (#7024): each is known by the message it is in and its kind.
    const foldKey = (fold) => {
      const holder = fold.closest("[id]");
      return (holder ? holder.id : "") + " " + fold.className;
    };
    const opened = new Set([...chatLog.querySelectorAll("details[open]")].map(foldKey));
    for (const fold of nextLog.querySelectorAll("details")) if (opened.has(foldKey(fold))) fold.open = true;
    chatLog.replaceChildren(...nextLog.childNodes, ...local);
    const why = chat.querySelector("[data-chat-why]");
    const nextWhy = next.querySelector("[data-chat-why]");
    if (why && nextWhy && !why.isEqualNode(nextWhy)) why.replaceChildren(...nextWhy.childNodes);
    const nextComposer = next.querySelector("form[data-chat-composer]");
    if (composer && nextComposer && !followSending) followSet(nextComposer.dataset.followLeft);
    if (follow) chatToBottom();
    else if (scroller) scroller.scrollTop = top;
    return true;
  }
  // An answer's clock (hub-pages.ts elapsed) counts on, once a second, on every line that has one (#7024). The server says how many
  // seconds it had been (data-ago); that is turned into a time on this browser's own clock the first time it is seen, so a device
  // clock set wrong does not change the count.
  function chatClocks() {
    for (const clock of document.querySelectorAll(".clk[data-ago]")) {
      clock.dataset.since = String(Date.now() - Number(clock.dataset.ago) * 1000);
      delete clock.dataset.ago;
    }
    for (const clock of document.querySelectorAll(".clk[data-since]")) {
      const seconds = Math.max(0, Math.floor((Date.now() - Number(clock.dataset.since)) / 1000));
      clock.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    }
  }
  if (chatLog) window.setInterval(chatClocks, 1000);
  // The line under a message that asks Claude, drawn the moment it is sent: the server's own copy, swapped in once the start
  // is recorded, says which account answers (hub-pages.ts answerLine), as Remote and Manus say they are working at once.
  function askingLine() {
    const row = document.createElement("div");
    row.className = "hb-st";
    row.setAttribute("role", "status");
    row.dataset.asking = "";
    const mark = document.createElement("span");
    mark.className = "s run";
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", "Asking Claude");
    mark.title = "Asking Claude";
    const said = document.createElement("span");
    const clock = document.createElement("span");
    clock.className = "clk";
    clock.dataset.since = String(Date.now());
    clock.textContent = "0:00";
    said.append("Asking Claude \u00b7 ", clock);
    row.append(mark, said);
    return row;
  }
  if (chat && chatLog && composer && field) {
    const people = (composer.dataset.people || "").split(" ").filter(Boolean);
    const known = new Set(people.map((login) => login.toLowerCase()));
    const menu = composer.querySelector(".cmp-menu");
    const box = composer.querySelector(".cmp-box");
    const MOST_HEIGHT = 140;
    // What is typed is drawn again behind the field, so a mention or a #number shows as one while it is typed.
    const marks = document.createElement("div");
    marks.className = "cmp-hl";
    marks.setAttribute("aria-hidden", "true");
    box.insertBefore(marks, field);
    box.classList.add("hl");
    // The server's own pattern (hub-pages.ts TOKEN), put in when the script is built, so typing and the sent message agree.
    const TOKEN = new RegExp(CHAT_TOKEN, "g");
    // Found in what was typed and put in as text nodes, as the server draws a sent message (hub-pages.ts): nothing typed becomes markup.
    const draw = () => {
      const text = field.value;
      const parts = [];
      let at = 0;
      for (const match of text.matchAll(TOKEN)) {
        const start = match.index + match[1].length;
        const token = match[2];
        const name = token.slice(1).toLowerCase();
        parts.push(document.createTextNode(text.slice(at, start)));
        if (token[0] === "#" || name === "claude" || known.has(name)) {
          const mark = document.createElement("mark");
          mark.className = "mn";
          mark.textContent = token;
          parts.push(mark);
        } else parts.push(document.createTextNode(token));
        at = start + token.length;
      }
      // A last line break is drawn as one, so the marks keep up with the field's own last empty line.
      parts.push(document.createTextNode(text.slice(at) + "\n"));
      marks.replaceChildren(...parts);
      marks.scrollTop = field.scrollTop;
    };
    const grow = () => {
      field.style.height = "auto";
      field.style.height = Math.min(field.scrollHeight, MOST_HEIGHT) + "px";
      field.style.overflowY = field.scrollHeight > MOST_HEIGHT ? "auto" : "hidden";
      draw();
    };
    field.addEventListener("scroll", () => {
      marks.scrollTop = field.scrollTop;
    });

    // Opened at the newest message, or at the one the address names.
    const named = window.location.hash && /^#m\d+$/.test(window.location.hash) ? document.getElementById(window.location.hash.slice(1)) : null;
    if (named) named.scrollIntoView({ block: "center" });
    else chatToBottom();
    grow();

    // The @ and # lists: @ offers Claude, then the people who may sign in; # offers issues and pull requests from the console's copy.
    let options = [];
    let chosen = 0;
    let asking = 0;
    let wait = 0;
    let token = null;
    const close = () => {
      menu.hidden = true;
      menu.replaceChildren();
      options = [];
      token = null;
      field.removeAttribute("aria-activedescendant");
    };
    const choose = (index) => {
      chosen = (index + options.length) % options.length;
      [...menu.children].forEach((row, turn) => {
        row.classList.toggle("on", turn === chosen);
        row.setAttribute("aria-selected", turn === chosen ? "true" : "false");
      });
      if (menu.children[chosen]) field.setAttribute("aria-activedescendant", menu.children[chosen].id);
    };
    const show = (list) => {
      options = list;
      menu.replaceChildren();
      if (!list.length) return close();
      list.forEach((one, turn) => {
        const row = document.createElement("div");
        row.className = "cmp-opt";
        row.id = "cmp-opt-" + turn;
        row.setAttribute("role", "option");
        if (one.symbol) {
          const mark = document.createElement("span");
          mark.className = "s " + one.symbol;
          mark.setAttribute("role", "img");
          mark.setAttribute("aria-label", one.word || "");
          row.append(mark);
        }
        const lead = document.createElement("span");
        lead.className = one.number ? "mono" : "tt";
        lead.textContent = one.lead;
        row.append(lead);
        if (one.about) {
          const about = document.createElement("span");
          about.className = "el mu";
          about.textContent = one.about;
          row.append(about);
        }
        row.addEventListener("mousedown", (event) => {
          event.preventDefault();
          pick(turn);
        });
        menu.append(row);
      });
      menu.hidden = false;
      choose(0);
    };
    const pick = (index) => {
      const one = options[index];
      if (!one || !token) return close();
      const before = field.value.slice(0, token.start);
      const after = field.value.slice(field.selectionEnd);
      const put = one.insert + " ";
      field.value = before + put + after.replace(/^\s/, "");
      const at = before.length + put.length;
      field.setSelectionRange(at, at);
      close();
      grow();
    };
    const look = () => {
      const caret = field.selectionEnd;
      const typed = /(^|\s)([@#])([^\s@#]{0,40})$/.exec(field.value.slice(0, caret));
      window.clearTimeout(wait);
      if (!typed) return close();
      const kind = typed[2];
      const words = typed[3];
      token = { start: caret - words.length - 1, kind };
      if (kind === "@") {
        const want = words.toLowerCase();
        const list = [{ lead: "@Claude", about: "Starts an agent in your Claude account", insert: "@Claude" }]
          .concat(people.map((login) => ({ lead: "@" + login, about: "", insert: "@" + login })))
          .filter((one) => one.lead.slice(1).toLowerCase().startsWith(want));
        return show(list.slice(0, 8));
      }
      if (!words) return close();
      const mine = ++asking;
      // Debounced like Find, and read from the console's own copy of GitHub (/find.json), never GitHub itself.
      wait = window.setTimeout(async () => {
        let results = [];
        try {
          const response = await fetch("/find.json?q=" + encodeURIComponent(words) + "&kind=all", { headers: { Accept: "application/json" }, credentials: "same-origin" });
          if (response.ok) results = (await response.json()).results || [];
        } catch (error) {
          results = [];
        }
        if (mine !== asking || !token || token.kind !== "#") return;
        show(
          results.slice(0, 8).map((one) => ({
            lead: "#" + one.number,
            number: true,
            about: one.title,
            symbol: /^[a-z]+$/.test(one.symbol || "") ? one.symbol : "",
            word: one.word,
            insert: "#" + one.number,
          })),
        );
      }, 140);
    };

    // Sending: the message is drawn at once, quiet until the server keeps it, and a failed one stays with Retry and Delete.
    let turn = 0;
    const me = document.querySelector("nav.sd .me .tt");
    const myFace = document.querySelector("nav.sd .me .av");
    const failed = (item, words, text, once) => {
      const asking = item.querySelector("[data-asking]");
      if (asking) asking.remove();
      item.classList.remove("pend");
      item.classList.add("fail");
      const row = document.createElement("div");
      row.className = "hb-st hb-fail";
      row.setAttribute("role", "alert");
      const mark = document.createElement("span");
      mark.className = "s bad";
      mark.setAttribute("role", "img");
      mark.setAttribute("aria-label", "Not sent");
      const said = document.createElement("span");
      said.textContent = "Not sent: " + words;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "lk";
      retry.textContent = "Retry";
      retry.addEventListener("click", () => {
        if (field.value === text) field.value = "";
        item.remove();
        send(text, once);
        grow();
      });
      const drop = document.createElement("button");
      drop.type = "button";
      drop.className = "lk";
      drop.textContent = "Delete";
      drop.addEventListener("click", () => item.remove());
      row.append(mark, said, retry, drop);
      item.append(row);
      // What was typed goes back in the box when the box is empty, so it can be changed and sent again.
      if (!field.value) {
        field.value = text;
        grow();
      }
    };
    // Each message carries its own one-time value (once.ts, freshValue below): the composer's form is never drawn again
    // between messages, and Retry sends the same value, so a message whose first send did arrive is not kept twice.
    const send = async (text, once) => {
      const value = once || freshValue();
      const cid = "c" + ++turn;
      const item = document.createElement("div");
      item.className = "hg pend";
      item.dataset.local = cid;
      const face = myFace ? myFace.cloneNode(true) : document.createElement("span");
      const body = document.createElement("div");
      body.className = "bx";
      const by = document.createElement("div");
      by.className = "by";
      const name = document.createElement("span");
      name.className = "tt";
      name.textContent = me ? me.textContent : "";
      by.append(name);
      const line = document.createElement("div");
      line.className = "ml";
      const words = document.createElement("p");
      words.className = "hb-tx";
      words.textContent = text;
      line.append(words);
      body.append(by, line);
      // A follow-up is answered as an @Claude is, so it says so at once too. Once it is kept the window shuts until Claude answers
      // again; a send that is refused or lost leaves it as it was, since the server would still answer the next one.
      const following = followOpen();
      if (new RegExp(CHAT_ASKS, "i").test(text) || following) body.append(askingLine());
      if (following) followSending += 1;
      followMark();
      item.append(face, body);
      const none = chatLog.querySelector(".hb-none");
      if (none) none.remove();
      chatLog.append(item);
      chatToBottom();
      const form = new URLSearchParams(new FormData(composer));
      form.set("text", text);
      form.set("once", value);
      try {
        const response = await fetch(composer.action, { method: "POST", body: form, headers: { Accept: "application/json" }, credentials: "same-origin" });
        // Signed out: the words stay, with Retry, so nothing typed is lost to a reload.
        if (response.status === 401 || response.redirected) return failed(item, "You are signed out. Sign in again in another tab, then press Retry.", text, value);
        const answer = await response.json().catch(() => ({}));
        if (!response.ok) return failed(item, answer.problem || "The console could not keep it. Try again.", text, value);
        item.classList.remove("pend");
        item.dataset.id = String(answer.id);
        if (following) followUntil = 0;
      } catch (error) {
        failed(item, "No connection. Check the network and try again.", text, value);
      } finally {
        if (following) followSending -= 1;
        followMark();
      }
    };
    const submit = () => {
      const text = field.value.trim();
      if (!text) return;
      field.value = "";
      close();
      grow();
      send(text);
    };
    composer.addEventListener("submit", (event) => {
      if (typeof window.fetch !== "function") return;
      event.preventDefault();
      submit();
    });
    // Enter sends, as in Slack and the new chat; Shift+Enter breaks the line; Ctrl+Enter and Cmd+Enter send too.
    // A key while a word is being composed (an input method) is the composition's.
    field.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (!menu.hidden && options.length) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          return choose(chosen + (event.key === "ArrowDown" ? 1 : -1));
        }
        if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
          event.preventDefault();
          return pick(chosen);
        }
        if (event.key === "Escape") {
          event.preventDefault();
          return close();
        }
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    });
    field.addEventListener("input", () => {
      grow();
      look();
    });
    field.addEventListener("click", look);
    field.addEventListener("blur", () => window.setTimeout(close, 100));
    // On a phone the keyboard covers the bottom of the window: the composer rides above it.
    if (window.visualViewport) {
      const lift = () => {
        const hidden = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
        chat.style.setProperty("--kb", hidden + "px");
      };
      window.visualViewport.addEventListener("resize", lift);
      window.visualViewport.addEventListener("scroll", lift);
    }
  }
  // A box that is more than one line (a comment, a message to an agent, a lesson): Ctrl+Enter or Cmd+Enter sends it, and Enter breaks a line.
  document.addEventListener("keydown", (event) => {
    const box = event.target instanceof HTMLTextAreaElement && event.target.hasAttribute("data-send-keys") ? event.target : null;
    if (!box || !box.form || event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
    event.preventDefault();
    sendForm(box.form);
  });

`;

export const SCRIPT = `(() => {
  "use strict";
${CHAT}  // ── Every press shows it is working, and is sent once (#7022). ──
  // From the press until the next page draws, the pressed control is greyed and marked busy (press-styles.ts), and a thin
  // line moves at the top of the pane once the wait passes LINE_AFTER, so a fast page does not flash it.
  const LINE_AFTER = 120;
  const SLOW_AFTER = 8000;
  const GIVE_BACK_AFTER = 30000;
  const BUSY = "bsy";
  let lineWait = 0;
  let slowWait = 0;
  let giveWait = 0;
  // A form's controls a press sends it with.
  function submitters(form) {
    return [...form.querySelectorAll("button[type=submit], button:not([type]), input[type=submit]")];
  }
  // A press opening another tab or window leaves this page as it is.
  function elsewhere(target) {
    return !!target && target.toLowerCase() !== "_self";
  }
  // A typed token makes the page ask before it is left (input[data-ask], below). A press anywhere else may then be answered
  // with Stay, which no event reports, so it is not marked: nothing is left greyed on a page that never went.
  function mayStay(form) {
    const ask = document.querySelector("input[data-ask]");
    return !!ask && !!ask.value && ask.form !== form;
  }
  function bar() {
    let line = document.querySelector("body > .ld");
    if (!line) {
      line = document.createElement("div");
      line.className = "ld";
      line.setAttribute("aria-hidden", "true");
      line.appendChild(document.createElement("i"));
      document.body.appendChild(line);
    }
    return line;
  }
  // Everything given back: on a page come back to with Back (pageshow), and after GIVE_BACK_AFTER with no answer.
  function idle() {
    window.clearTimeout(lineWait);
    window.clearTimeout(slowWait);
    window.clearTimeout(giveWait);
    const line = document.querySelector("body > .ld");
    if (line) line.classList.remove("on");
    for (const node of document.querySelectorAll("." + BUSY)) {
      node.classList.remove(BUSY);
      node.removeAttribute("aria-busy");
      if (node.hasAttribute("data-was-title")) {
        const was = node.getAttribute("data-was-title");
        if (was) node.setAttribute("title", was);
        else node.removeAttribute("title");
        node.removeAttribute("data-was-title");
      }
    }
    for (const form of document.querySelectorAll("form[data-sent]")) delete form.dataset.sent;
  }
  // The pressed control, and every other control of its form, until the next page draws.
  function going(control, form) {
    for (const said of document.querySelectorAll(".nans")) said.remove();
    const marked = new Set([control, ...(form ? submitters(form) : [])].filter(Boolean));
    for (const node of marked) {
      node.classList.add(BUSY);
      node.setAttribute("aria-busy", "true");
    }
    window.clearTimeout(lineWait);
    window.clearTimeout(slowWait);
    window.clearTimeout(giveWait);
    lineWait = window.setTimeout(() => bar().classList.add("on"), LINE_AFTER);
    slowWait = window.setTimeout(() => {
      if (!control || !control.classList.contains(BUSY) || control.hasAttribute("data-was-title")) return;
      control.setAttribute("data-was-title", control.getAttribute("title") || "");
      control.setAttribute("title", "Still working");
    }, SLOW_AFTER);
    giveWait = window.setTimeout(() => {
      // A write marked data-once stays sent: given back, a second press could repeat it while the first is still being done.
      const held = !!form && form.hasAttribute("data-once");
      if (held) {
        const line = document.querySelector("body > .ld");
        if (line) line.classList.remove("on");
      } else idle();
      if (!control || !control.isConnected) return;
      const said = document.createElement("span");
      said.className = "nans";
      said.setAttribute("role", "status");
      said.textContent = held ? "No answer yet. Reload to see whether it went through." : "No answer. Try again.";
      control.after(said);
    }, GIVE_BACK_AFTER);
  }
  // A form the script sends itself goes the way a press does, so it is marked and sent once too.
  function sendForm(form) {
    if (typeof form.requestSubmit === "function") return form.requestSubmit();
    if (form.dataset.sent) return;
    form.dataset.sent = "1";
    going(submitters(form)[0], form);
    form.submit();
  }
  // A form already sent takes no second send: caught first, before any other handler, so two taps in one frame send once.
  document.addEventListener("submit", (event) => {
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    if (!form || !form.dataset.sent) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  // Every form, once nothing else has taken its send over (the Hub's composer sends by itself and draws its own message).
  document.addEventListener("submit", (event) => {
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    if (!form || event.defaultPrevented || elsewhere(form.getAttribute("target")) || mayStay(form)) return;
    form.dataset.sent = "1";
    // What is being sent no longer needs keeping; a refusal comes back from the server with it.
    if (form.hasAttribute("data-once") && form.querySelector("input[data-related]")) {
      try {
        window.sessionStorage.removeItem("new-issue");
      } catch (error) {
        // Nothing was kept.
      }
    }
    going(event.submitter || submitters(form)[0], form);
  });
  // A link already pressed takes no second press, so a link that writes through a confirm step is not followed twice.
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]." + BUSY) : null;
    if (!link) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  // A card whose press was refused says why on itself (card-pages.ts). It may be far down the page, so it is brought into
  // view (#7187): the refusal is never somewhere the person is not looking.
  const refusedCard = document.querySelector(".cd [role=alert]");
  const refusedOn = refusedCard ? refusedCard.closest(".cd") : null;
  if (refusedOn && typeof refusedOn.scrollIntoView === "function") refusedOn.scrollIntoView({ block: "center" });
  // How the last write ended (notice.ts): the line the server drew. Its code leaves the address at once, so a reload or a
  // shared link does not say it again. A done line leaves by itself after a few seconds, later while it is pointed at or
  // focused; a refused one stays until it is closed.
  const NOTICE_GOES_AFTER = 6000;
  const notice = document.querySelector(".ntc[data-notice]");
  if (notice) {
    try {
      const url = new URL(window.location.href);
      let changed = false;
      for (const name of ${JSON.stringify(NOTICE_PARAMS)}) {
        if (url.searchParams.has(name)) {
          url.searchParams.delete(name);
          changed = true;
        }
      }
      if (changed) window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch (error) {
      // The address stays as it is.
    }
    const away = () => {
      notice.classList.add("gone");
      window.setTimeout(() => notice.remove(), 220);
    };
    const close = notice.querySelector("[data-notice-close]");
    if (close) close.addEventListener("click", () => notice.remove());
    if (notice.getAttribute("data-notice") === "go") {
      const later = () => {
        if (notice.matches(":hover") || notice.contains(document.activeElement)) window.setTimeout(later, 2000);
        else away();
      };
      window.setTimeout(later, NOTICE_GOES_AFTER);
    }
  }
  // Come back with Back: the page is shown as it was left, so nothing stays greyed.
  // Its forms' one-time values (once.ts) were spent, if they were sent, so each takes a fresh one: a new press from the
  // page come back to is a new write, not a repeat of the one already made.
  function freshValue() {
    const bytes = new Uint8Array(18);
    window.crypto.getRandomValues(bytes);
    return btoa(String.fromCharCode(...bytes)).replace(/[+]/g, "-").replace(/[/]/g, "_").replace(/=+$/, "");
  }
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    idle();
    for (const field of document.querySelectorAll("form input[name=once]")) field.value = freshValue();
  });
  // A copy button puts its text on the clipboard and says so for a moment, in its own title.
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[data-copy],button[data-copy-from]") : null;
    if (!button || !navigator.clipboard) return;
    const said = button.getAttribute("title");
    // Its own text, or the text of the element it names.
    const from = button.hasAttribute("data-copy") ? null : document.getElementById(button.getAttribute("data-copy-from"));
    navigator.clipboard.writeText(from ? from.textContent : button.getAttribute("data-copy") || "").then(() => {
      button.classList.add("done");
      button.setAttribute("title", "Copied");
      button.setAttribute("aria-label", "Copied");
      window.setTimeout(() => {
        button.classList.remove("done");
        button.setAttribute("title", said);
        button.setAttribute("aria-label", said);
      }, 1600);
    }, () => {});
  });
  // A dialog that is a page of its own closes on Escape by going where its close button goes.
  const leave = document.querySelector("a[data-esc]");
  if (leave) {
    document.addEventListener("keydown", (event) => {
      const find = document.getElementById("find");
      if (event.key === "Escape" && !(find && find.open)) window.location.assign(leave.href);
    });
  }
  // A typed token is kept nowhere and Claude shows it once, so leaving with one typed asks first (the browser's own question).
  const unkept = document.querySelector("input[data-ask]");
  if (unkept && unkept.form) {
    let sending = false;
    unkept.form.addEventListener("submit", () => {
      sending = true;
    });
    window.addEventListener("beforeunload", (event) => {
      if (!sending && unkept.value) event.preventDefault();
    });
  }
  // A field that must match a name before its form is sent (removing a start address): the button stays off until it does.
  // The server checks the same thing, so this only saves a press that would be refused.
  const match = document.querySelector("input[data-match]");
  const guarded = match && match.form ? match.form.querySelector("button[type=submit]") : null;
  if (match && guarded) {
    const check = () => {
      const same = match.value.trim() === match.getAttribute("data-match");
      guarded.disabled = !same;
      guarded.classList.toggle("off", !same);
    };
    match.addEventListener("input", check);
    check();
  }
  // New issue: the open issues whose titles look like the one being typed.
  const title = document.querySelector("input[data-related]");
  const related = document.getElementById("related");
  if (title && related) {
    // A half-written issue is kept in this tab, so closing the form loses nothing and there is nothing to ask.
    const text = title.form.querySelector("textarea[name=text]");
    // The backlog expects a priority, so Create waits for one. The server refuses the pair too.
    const where = title.form.querySelector("select[name=where]");
    const priority = title.form.querySelector("select[name=priority]");
    const create = title.form.querySelector("button[type=submit]");
    const ready = () => {
      const waits = where.value === "backlog" && !priority.value;
      create.disabled = waits;
      create.classList.toggle("off", waits);
      create.title = waits ? "Give it a priority first" : "";
    };
    where.addEventListener("change", ready);
    priority.addEventListener("change", ready);
    ready();
    const kept = (() => {
      try {
        return JSON.parse(window.sessionStorage.getItem("new-issue") || "null");
      } catch (error) {
        return null;
      }
    })();
    if (kept && !title.value && !text.value) {
      title.value = typeof kept.title === "string" ? kept.title : "";
      text.value = typeof kept.text === "string" ? kept.text : "";
    }
    const keep = () => {
      try {
        if (title.value || text.value) window.sessionStorage.setItem("new-issue", JSON.stringify({ title: title.value, text: text.value }));
        else window.sessionStorage.removeItem("new-issue");
      } catch (error) {
        // A browser that keeps nothing: the form still works.
      }
    };
    title.addEventListener("input", keep);
    text.addEventListener("input", keep);
    const holder = related.querySelector(".stack2");
    let wait = 0;
    let turn = 0;
    const show = (results) => {
      holder.replaceChildren();
      for (const item of results) {
        const a = document.createElement("a");
        a.className = "el";
        a.href = item.href;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "#" + item.number + " " + item.title;
        holder.append(a);
      }
      related.hidden = holder.childElementCount === 0;
    };
    title.addEventListener("input", () => {
      window.clearTimeout(wait);
      const text = title.value.trim();
      const mine = ++turn;
      if (text.length < 4) return show([]);
      wait = window.setTimeout(async () => {
        let results = [];
        try {
          const response = await fetch("/issues/related.json?title=" + encodeURIComponent(text), { headers: { Accept: "application/json" }, credentials: "same-origin" });
          if (response.ok) results = (await response.json()).results || [];
        } catch (error) {
          results = [];
        }
        if (mine === turn) show(results);
      }, 250);
    });
  }

  // The server's own markup, as nodes. Nothing in it runs.
  const nodesOf = (html) => [...new DOMParser().parseFromString(html, "text/html").body.childNodes];
  // A call in the log opens in place; what was recorded about it is fetched the first time.
  document.addEventListener("toggle", (event) => {
    const row = event.target instanceof HTMLDetailsElement && event.target.hasAttribute("data-call") ? event.target : null;
    if (!row || !row.open || row.dataset.got) return;
    row.dataset.got = "1";
    fetch("/settings/gateway/calls/" + row.dataset.call + "?part=1", { headers: { Accept: "text/html" }, credentials: "same-origin" })
      .then((response) => {
        // Signed out, or the session ended: the page says so on the next load.
        if (response.redirected || response.status === 401 || response.status === 403) return window.location.reload();
        if (!response.ok) throw new Error("not read");
        return response.text().then((html) => row.querySelector(".cd").replaceChildren(...nodesOf(html)));
      })
      .catch(() => {
        // The link to the call's own page is still there, and the next opening asks again.
        delete row.dataset.got;
      });
  }, true);
  // A stream from the console (live.ts). A browser comes back by itself from a dropped connection; from a refusal
  // (the console full, or restarting) it does not, so that is tried again here, further apart each time and
  // never given up: after five it says "Not live" and carries on trying once a minute. \`address\` is asked each
  // time, so a stream can come back from where it had reached. \`state\` hears Live, Reconnecting and Not live.
  const liveSource = (address, events, state) => {
    let source = null;
    let failures = 0;
    let again = 0;
    const stop = () => {
      window.clearTimeout(again);
      if (source) source.close();
      source = null;
    };
    const begin = () => {
      stop();
      const mine = (source = new EventSource(address()));
      mine.addEventListener("open", () => {
        failures = 0;
        state("Live", true);
      });
      mine.addEventListener("error", () => {
        if (source !== mine) return;
        if (mine.readyState === 2) {
          failures += 1;
          again = window.setTimeout(begin, Math.min(5000 * failures, 60000));
          if (failures > 5) return state("Not live", false);
        }
        state("Reconnecting", false);
      });
      for (const name of Object.keys(events)) mine.addEventListener(name, events[name]);
    };
    // Started by hand (a first start, a resume, a wake), the tries are counted afresh.
    const start = () => {
      failures = 0;
      begin();
    };
    return { start, stop, live: () => source !== null && source.readyState === 1 };
  };
  // The log is live: a call made while the page is open is put at its top, and today's counts go up.
  const live = document.querySelector("[data-live]");
  if (live && typeof window.EventSource === "function") {
    const list = live.querySelector("[data-live-list]");
    const state = live.querySelector("[data-live-state]");
    const pause = live.querySelector("[data-live-pause]");
    const ROWS_MOST = 500;
    let last = Number(live.dataset.liveLast) || 0;
    // A call can be sent twice (caught up on, and published as the stream opened); it is counted and drawn once.
    const seen = new Set();
    let paused = false;
    const say = (word, on) => {
      state.hidden = false;
      state.classList.toggle("on", on);
      state.lastElementChild.textContent = word;
    };
    const add = (node) => {
      // A count shown as "10,000+" has stopped counting.
      if (!node || /[^0-9,]/.test(node.textContent)) return;
      node.textContent = (Number(node.textContent.replace(/,/g, "")) + 1).toLocaleString("en-US");
    };
    const stream = liveSource(() => live.dataset.live + (live.dataset.live.includes("?") ? "&" : "?") + "after=" + last, {
      // More was missed than is sent one by one.
      reload: () => window.location.reload(),
      call: (event) => {
        const call = JSON.parse(event.data);
        if (!(call.id > 0) || seen.has(call.id) || document.getElementById("call-" + call.id)) return;
        seen.add(call.id);
        if (seen.size > 2000) seen.delete(seen.values().next().value);
        if (call.id > last) last = call.id;
        if (call.tool) {
          add(document.querySelector('[data-tally="calls"]'));
          add(document.querySelector('[data-tally-tool="' + call.tool.replace(/[^a-z_]/g, "") + '"]'));
        }
        if (call.refused) add(document.querySelector('[data-tally="refused"]'));
        if (!call.html) return;
        const empty = list.querySelector("[data-live-empty]");
        if (empty) empty.remove();
        list.prepend(...nodesOf(call.html));
        add(live.querySelector("[data-live-count]"));
        // The page holds a bounded number of rows; an open one is left where it is.
        const rows = list.querySelectorAll("details.cl");
        for (let at = rows.length - 1; at >= ROWS_MOST && !rows[at].open; at -= 1) rows[at].remove();
      },
    }, (word, on) => {
      if (!paused) say(word, on);
    });
    pause.hidden = false;
    pause.addEventListener("click", () => {
      paused = !paused;
      pause.textContent = paused ? "Resume" : "Pause";
      if (paused) {
        stream.stop();
        say("Paused", false);
      } else {
        stream.start();
      }
    });
    stream.start();
  }

  // The sidebar's agents scroll with no bar (styles.ts): a fade at the list's foot says more is below, and only then.
  const fade = () => {
    const list = document.querySelector("nav.sd .sbl");
    if (list) list.classList.toggle("more", list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  };
  document.addEventListener("scroll", (event) => {
    if (event.target instanceof Element && event.target.matches("nav.sd .sbl")) fade();
  }, true);
  const sideNav = document.querySelector("nav.sd");
  if (sideNav && typeof window.ResizeObserver === "function") new ResizeObserver(fade).observe(sideNav);
  fade();

  // Every other page is live too: when something it shows changes (changes.ts), it fetches itself again and
  // swaps its pane for the new one, keeping which sections are open, where the person had scrolled, where the
  // keys are, and what they are typing. A page under a dialog, and one that answered a form, carry no areas and
  // stay as they are.
  const pane = document.querySelector("main.pane[data-live-areas]");
  if (pane && !live && typeof window.EventSource === "function") {
    const shown = pane.querySelector("[data-page-live]");
    const FOCUSABLE = "a[href], button, summary, input, select, textarea, [tabindex]";
    let wait = 0;
    let loading = false;
    let more = false;
    let held = null;
    // The page could not be fetched as itself (signed out, or gone) while the person was busy: it loads whole once they are not.
    let gone = false;
    // Something the person is in the middle of: a menu or dialog open, a field in the pane in use or typed in, a form sent and not yet
    // answered, or a press still on its way to the next page.
    const busy = () => {
      if (document.querySelector("dialog[open], details.menu[open], [aria-busy=true]") || pane.querySelector("form[data-sent]")) return true;
      const at = document.activeElement;
      if (at && pane.contains(at) && !inComposer(at) && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) && at.type !== "submit") return true;
      for (const field of pane.querySelectorAll("textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit])")) {
        if (field.value !== field.defaultValue && !inComposer(field)) return true;
      }
      return false;
    };
    // A section is known by its id, or else by its class and its summary's words; the same twice is told apart by its turn.
    const sections = (root) => {
      const seen = new Map();
      return [...root.querySelectorAll("details:not(.menu)")].map((node) => {
        const summary = node.querySelector("summary");
        const base = node.id || node.className + "|" + (summary ? summary.textContent.trim() : "");
        const turn = (seen.get(base) || 0) + 1;
        seen.set(base, turn);
        return { key: base + "#" + turn, node };
      });
    };
    const swap = (next) => {
      const nextPane = next.querySelector("main.pane");
      if (!nextPane) return;
      // Open and closed both: a section open by default that the person closed stays closed.
      const open = new Map(sections(pane).map((one) => [one.key, one.node.open]));
      const scroller = pane.querySelector(".col");
      const top = scroller ? scroller.scrollTop : 0;
      const at = document.activeElement && pane.contains(document.activeElement) ? document.activeElement : null;
      const focusId = at ? at.id : "";
      const focusTurn = at ? [...pane.querySelectorAll(FOCUSABLE)].indexOf(at) : -1;
      let changed = false;
      for (const part of [".hd", ".col"]) {
        const now = pane.querySelector(":scope > " + part);
        const then = nextPane.querySelector(":scope > " + part);
        if (!now || !then) continue;
        // A channel's log is swapped around its composer, which keeps what is being typed (chatSwap above).
        if (part === ".col" && chatSwap(then)) {
          changed = true;
          continue;
        }
        // The live state is this page's own, not the fetched one's: a copy to compare, then the real one.
        const mark = then.querySelector("[data-page-live]");
        if (mark && shown) mark.replaceWith(shown.cloneNode(true));
        for (const one of sections(then)) if (open.has(one.key)) one.node.open = open.get(one.key);
        if (now.isEqualNode(then)) continue;
        const copy = then.querySelector("[data-page-live]");
        if (copy && shown) copy.replaceWith(shown);
        now.replaceChildren(...then.childNodes);
        changed = true;
      }
      // The sidebar's counts and agents (pages.ts) are swapped whole, apart from the pane, unless the keys are in it.
      const side = document.querySelector("nav.sd [data-sidebar]");
      const nextSide = next.querySelector("nav.sd [data-sidebar]");
      // The fade is this page's own: the fetched list takes it before the two are compared, or they never match.
      const shownList = side ? side.querySelector(".sbl") : null;
      const fetchedList = nextSide ? nextSide.querySelector(".sbl") : null;
      if (shownList && fetchedList) fetchedList.classList.toggle("more", shownList.classList.contains("more"));
      if (side && nextSide && !side.contains(document.activeElement) && !side.isEqualNode(nextSide)) {
        // On a phone the places are a row scrolled sideways: it stays where the person left it.
        // The agents list stays where it was scrolled to, as well.
        const row = side.querySelector(".sbp");
        const left = row ? row.scrollLeft : 0;
        const list = side.querySelector(".sbl");
        const down = list ? list.scrollTop : 0;
        side.replaceWith(nextSide);
        const nextRow = nextSide.querySelector(".sbp");
        if (nextRow) nextRow.scrollLeft = left;
        const nextList = nextSide.querySelector(".sbl");
        if (nextList) nextList.scrollTop = down;
        fade();
      }
      if (!changed) return;
      const after = pane.querySelector(".col");
      if (after) after.scrollTop = top;
      if (at && !pane.contains(at)) {
        const node = (focusId && document.getElementById(focusId)) || (focusTurn >= 0 ? pane.querySelectorAll(FOCUSABLE)[focusTurn] : null);
        if (node) node.focus({ preventScroll: true });
      }
      document.title = next.title || document.title;
    };
    const settle = () => {
      if (busy()) return;
      // A draft in the Hub's composer is not lost to a whole load: it waits until the box is empty or sent.
      if (gone) return field && field.value ? undefined : window.location.reload();
      if (!held) return;
      const next = held;
      held = null;
      swap(next);
      lapses();
    };
    let missed = false;
    const load = async () => {
      if (loading) {
        more = true;
        return;
      }
      loading = true;
      try {
        // Out of view, the page says so: the Hub then does not count what it draws as read (#7076), and the page reads
        // itself again once it is back in view.
        const hidden = document.visibilityState !== "visible";
        if (hidden) missed = true;
        const response = await fetch(window.location.href, { headers: { Accept: "text/html", "X-Console-Live": "1", ...(hidden ? { "X-Console-Hidden": "1" } : {}) }, credentials: "same-origin", cache: "no-store" });
        // A blip on the console's side: the next change, or the stream coming back, asks again.
        if (response.status >= 500) return;
        // Signed out, or the page has gone: a whole load shows which, once nothing the person is doing would be lost.
        if (response.redirected || !response.ok) {
          gone = true;
          return settle();
        }
        held = new DOMParser().parseFromString(await response.text(), "text/html");
        settle();
      } catch (error) {
        // The connection dropped; the stream coming back refreshes again.
      } finally {
        loading = false;
        if (more) {
          more = false;
          refresh();
        }
      }
    };
    // A burst of changes is one fetch.
    const refresh = () => {
      window.clearTimeout(wait);
      wait = window.setTimeout(load, 250);
    };
    // A running symbol is true only until a time (pages.ts, status with until): an agent that goes quiet announces nothing,
    // so the page fetches itself again when the soonest one lapses, and the spinner it drew stops.
    let lapse = 0;
    const lapses = () => {
      window.clearTimeout(lapse);
      const times = [...document.querySelectorAll("[data-until]")].map((node) => Number(node.dataset.until)).filter((at) => at > 0);
      if (!times.length) return;
      lapse = window.setTimeout(refresh, Math.min(2147483000, Math.max(1000, Math.min(...times) - Date.now() + 1000)));
    };
    lapses();
    // What was held for the person is put in once they are done with it.
    for (const name of ["focusout", "input", "toggle", "close", "click", "keyup"]) document.addEventListener(name, () => window.setTimeout(settle, 0), true);
    // Quiet while live. The stream is ended every few minutes and comes straight back, so a drop is said only once
    // it has lasted: "Reconnecting" after a few seconds, "Not live" after half a minute or once the browser is refused.
    let quiet = [];
    const say = (word) => {
      if (!shown) return;
      shown.hidden = !word;
      shown.lastElementChild.textContent = word;
    };
    const stream = liveSource(() => "/live?areas=" + encodeURIComponent(pane.dataset.liveAreas), { changed: refresh }, (word, on) => {
      if (on) {
        quiet.forEach((timer) => window.clearTimeout(timer));
        quiet = [];
        say("");
        // Nothing is replayed, so what changed since the page was drawn, or while the stream was down, is read now.
        return refresh();
      }
      if (word === "Not live") return say("Not live");
      if (quiet.length) return;
      quiet = [window.setTimeout(() => say("Reconnecting\u2026"), 3000), window.setTimeout(() => say("Not live"), 30000)];
    });
    stream.start();
    // Back from a sleep, another tab, or the network: a stream that is not live is started again, and a page away
    // for a while reads itself once. A quick look at another tab costs nothing.
    let hiddenAt = 0;
    const wake = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt = Date.now();
        return;
      }
      if (!stream.live()) stream.start();
      else if (missed || (hiddenAt && Date.now() - hiddenAt > 30000)) refresh();
      missed = false;
      hiddenAt = 0;
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
  }

  // A link that leaves the page (#7022): marked working until the next page draws. A press another listener already took over is left
  // alone, and so is the Find menu's opener (its listener comes after this one). A new tab, a download, another site and a place on
  // this same page leave this page as it is.
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || link.hasAttribute("download") || link.hasAttribute("data-find") || elsewhere(link.getAttribute("target")) || mayStay(null)) return;
    const href = link.getAttribute("href") || "";
    if (href.startsWith("#")) return;
    const to = new URL(link.href, document.baseURI);
    const here = new URL(document.URL);
    if (to.origin !== here.origin || (to.hash && to.pathname === here.pathname && to.search === here.search)) return;
    going(link, null);
  });

  const dialog = document.getElementById("find");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const input = dialog.querySelector("input[name=q]");
  const list = dialog.querySelector("#find-list");
  const kinds = [...dialog.querySelectorAll("[data-kind]")];
  const pages = [...document.querySelectorAll("nav.sd a.rw, nav.sd .me a.mi")].map((a) => ({ title: (a.querySelector(".el") || a).textContent.trim(), href: a.getAttribute("href") }));
  let kind = "all";
  let asked = 0;
  let timer = 0;
  let found = [];

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const rows = () => [...list.querySelectorAll("a.mi")];
  const choose = (index) => {
    const all = rows();
    all.forEach((row, at) => {
      row.id = "find-row-" + at;
      row.classList.toggle("on", at === index);
      row.setAttribute("aria-selected", at === index ? "true" : "false");
    });
    // The field keeps the focus, and says which row the keys are on.
    if (all[index]) {
      input.setAttribute("aria-activedescendant", all[index].id);
      all[index].scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  };
  const chosen = () => rows().findIndex((row) => row.classList.contains("on"));

  const group = (title) => {
    const heading = el("div", "sec", title);
    heading.setAttribute("role", "presentation");
    list.append(heading);
  };
  const row = (href, parts) => {
    const a = el("a", "mi t");
    a.href = href;
    a.setAttribute("role", "option");
    a.append(...parts);
    list.append(a);
  };
  const draw = () => {
    const text = input.value.trim().toLowerCase();
    list.replaceChildren();
    if (found.length) {
      group("Jump to");
      for (const item of found) {
        const symbol = el("span", "s " + item.symbol);
        symbol.setAttribute("role", "img");
        symbol.setAttribute("aria-label", item.word);
        symbol.title = item.word;
        const about = el("span", "sm mu el fx");
        about.append(el("span", "mono", "#" + item.number), " \\u00b7 " + item.word);
        row(item.href, [symbol, el("span", "tt el", item.title), about, el("span", "sm fa nw", item.pull ? "Pull request" : "Issue")]);
      }
    } else if (text) {
      list.append(el("div", "none mu", asked ? "Looking\\u2026" : "Nothing matches."));
    }
    const go = pages.filter((page) => !text || page.title.toLowerCase().includes(text));
    if (go.length) {
      group("Go to");
      for (const page of go) row(page.href, [el("span", "tt el", page.title), el("span", "fx"), el("span", "sm fa nw", "Page")]);
    }
    choose(0);
  };

  const look = () => {
    const text = input.value.trim();
    window.clearTimeout(timer);
    if (!text) {
      asked = 0;
      found = [];
      draw();
      return;
    }
    const mine = ++asked;
    timer = window.setTimeout(async () => {
      let results = [];
      try {
        const response = await fetch("/find.json?q=" + encodeURIComponent(text) + "&kind=" + kind, { headers: { Accept: "application/json" }, credentials: "same-origin" });
        // Signed out, or the session ended: the page behind says so on the next load.
        if (response.status === 401) return window.location.reload();
        if (response.ok) results = (await response.json()).results || [];
      } catch (error) {
        results = [];
      }
      if (mine !== asked) return;
      asked = 0;
      found = results;
      draw();
    }, 140);
    draw();
  };

  const setKind = (next) => {
    kind = next;
    for (const button of kinds) {
      const on = button.dataset.kind === kind;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    }
  };
  const open = (next) => {
    for (const menu of document.querySelectorAll("details.menu[open]")) menu.open = false;
    setKind(next || "all");
    if (!dialog.open) dialog.showModal();
    input.select();
    look();
  };

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const opener = target && target.closest("[data-find]");
    if (opener) {
      event.preventDefault();
      open(opener.dataset.find);
      return;
    }
    // A click anywhere outside an open menu closes it.
    for (const menu of document.querySelectorAll("details.menu[open]")) if (!target || !menu.contains(target)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
    if ((event.key === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey)) {
      event.preventDefault();
      open("all");
    } else if (event.key === "Escape" && !dialog.open) {
      for (const menu of document.querySelectorAll("details.menu[open]")) {
        // Whoever was inside the menu is put back on its button, not left nowhere.
        const inside = menu.contains(document.activeElement);
        menu.open = false;
        if (inside) menu.querySelector("summary").focus();
      }
    }
  });

  input.addEventListener("input", look);
  for (const button of kinds) {
    button.addEventListener("click", () => {
      setKind(button.dataset.kind);
      input.focus();
      look();
    });
  }
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  // A click on the dimmed page behind the menu closes it.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    const all = rows();
    if (event.key === "Escape") {
      // A search field would spend the first Escape on emptying itself.
      event.preventDefault();
      dialog.close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (all.length) choose((chosen() + (event.key === "ArrowDown" ? 1 : all.length - 1)) % all.length);
    } else if (event.key === "Enter" && event.target === input) {
      const row = all[chosen()];
      if (row) {
        event.preventDefault();
        window.location.assign(row.href);
      }
    }
  });
  dialog.querySelector("form").addEventListener("submit", (event) => {
    if (rows().length) event.preventDefault();
  });
  list.addEventListener("mousemove", (event) => {
    const row = event.target instanceof Element ? event.target.closest("a.mi") : null;
    if (row && !row.classList.contains("on")) choose(rows().indexOf(row));
  });
})();
`;
