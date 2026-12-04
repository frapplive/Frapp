/**
 * The console's one script, served from its own address and nowhere else.
 * It adds what a page cannot do by itself: the Find menu over any page, its
 * keys, and closing an open menu on a click elsewhere. Every page works
 * without it (Find is also a page, `/find`, and menus are `details`).
 *
 * Results are put into the page as text, never as markup.
 */
export const SCRIPT = `(() => {
  "use strict";
  const dialog = document.getElementById("find");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const input = dialog.querySelector("input[name=q]");
  const list = dialog.querySelector("#find-list");
  const kinds = [...dialog.querySelectorAll("[data-kind]")];
  const pages = [...document.querySelectorAll("nav.sd a.rw")].map((a) => ({ title: a.textContent.trim(), href: a.getAttribute("href") }));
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
