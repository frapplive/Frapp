/**
 * The console's one script, served from its own address and nowhere else.
 * It adds what a page cannot do by itself: the Find menu over any page, its
 * keys, closing an open menu on a click elsewhere, sending a form that
 * writes only once, a copy button, and the related issues under a new issue's title. Every
 * page works without it (Find is also a page, `/find`, menus are `details`,
 * and the server itself files no second copy of an issue just filed, or
 * still being filed).
 *
 * Results are put into the page as text, never as markup.
 */
export const SCRIPT = `(() => {
  "use strict";
  // A form that writes is sent once: a second press while GitHub answers would file a second issue.
  document.addEventListener("submit", (event) => {
    const form = event.target instanceof HTMLFormElement && event.target.hasAttribute("data-once") ? event.target : null;
    if (!form) return;
    if (form.dataset.sent) return event.preventDefault();
    form.dataset.sent = "1";
    // What is being sent no longer needs keeping; a refusal comes back from the server with it.
    if (form.querySelector("input[data-related]")) {
      try {
        window.sessionStorage.removeItem("new-issue");
      } catch (error) {
        // Nothing was kept.
      }
    }
    for (const button of form.querySelectorAll("button[type=submit]")) button.classList.add("off");
  });
  // A copy button puts its text on the clipboard and says so for a moment, in its own title.
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[data-copy]") : null;
    if (!button || !navigator.clipboard) return;
    const said = button.getAttribute("title");
    navigator.clipboard.writeText(button.getAttribute("data-copy")).then(() => {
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
          const response = await fetch("/work/related.json?title=" + encodeURIComponent(text), { headers: { Accept: "application/json" }, credentials: "same-origin" });
          if (response.ok) results = (await response.json()).results || [];
        } catch (error) {
          results = [];
        }
        if (mine === turn) show(results);
      }, 250);
    });
  }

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
