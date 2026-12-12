// Oknos front end. Plain ES module, no build step.

const app = document.getElementById("app");
const LANGS = ["en", "tr"];

const state = {
  lang: "en",
  strings: {},
  home: null,
  session: null,   // {session_id, cards, index, total, done}
  card: null,      // per-card UI state
  mock: null,      // a mock-exam section in progress: {section_id, cards, answers, deadline, ...}
};

// ---------- small helpers ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function fill(el, ...children) {
  // replaceChildren with h()'s rule: null, undefined and false are skipped. The DOM itself would print
  // them as text, and a screen's optional part (the Book screen's next-course card on Oknos B2) showed "null".
  el.replaceChildren(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
}

function t(key, vars = {}) {
  const s = state.strings[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

function tr(textObj) {
  // A content translation in the UI language: tr falls back to en (SPEC §4.3).
  if (!textObj) return null;
  return textObj[state.lang] || textObj.en || null;
}

async function api(path, body) {
  const opts = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  // The language goes with every call: in the public demo the visitors share one learner, not one language.
  opts.headers = { ...(opts.headers || {}), "X-Oknos-Lang": state.lang };
  const res = await fetch(path, opts);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function loadStrings(lang) {
  const res = await fetch(`i18n/${lang}.json`);
  state.strings = await res.json();
  state.lang = lang;
  document.documentElement.lang = lang;
  document.title = t("app_name");
}

function showError() {
  fill(app, h("div", { class: "center-note" }, h("p", {}, t("error"))));
}

// Where the current card is drawn: the page, or a block inside a chapter (phase 5c).
const cardRoot = () => state.cardRoot || app;

const packOf = (itemKey) => itemKey.split("/")[0];
const idOf = (itemKey) => itemKey.split("/").slice(1).join("/");

// ---------- Greek speech: made-ahead clips first (phase 10, docs/VOICE.md), then the browser voice ----------

let greekVoice = null;
let voiceClips = 0;  // how many clips this learner has made (from /api/voice)
const canSpeak = () => !!greekVoice || voiceClips > 0;

function showSpeakButtons() {
  document.querySelectorAll(".speak, .play-all").forEach(b => { b.hidden = !canSpeak(); });
}

function pickVoice() {
  if (!("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices();
  greekVoice = voices.find(v => v.lang.toLowerCase().startsWith("el") && v.localService) || null;
  showSpeakButtons();
}
if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.addEventListener("voiceschanged", pickVoice);
}
fetch("/api/voice?brief=1").then(r => r.ok ? r.json() : null).then(st => { voiceClips = st?.files || 0; showSpeakButtons(); }).catch(() => {});

const voiceUrl = (text, role = "f") => `/voice?r=${role === "m" ? "m" : "f"}&t=${encodeURIComponent(text)}`;
let playing = null;  // the clip now playing, so a new one stops it
let speakRun = 0;    // bumps on every new request, so an older "play all" stops

function stopSpeaking() {
  speakRun += 1;
  if (playing) { playing.pause(); playing = null; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

function browserSay(text, rate) {
  if (!greekVoice) return Promise.resolve(false);
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = greekVoice; u.lang = greekVoice.lang; u.rate = rate;
    u.onend = () => resolve(true); u.onerror = () => resolve(false);
    speechSynthesis.speak(u);
  });
}

function clipSay(text, role, rate) {
  // resolves true when the clip has played to the end, false if there is none
  return new Promise(resolve => {
    const a = new Audio(voiceUrl(text, role));
    a.playbackRate = Math.min(1, rate / 0.9);
    a.onended = () => resolve(true);
    a.onerror = () => resolve(false);
    playing = a;
    a.play().catch(() => resolve(false));
  });
}

async function say(text, rate, role, run) {
  if (voiceClips > 0 && await clipSay(text, role, rate)) return true;
  if (run !== speakRun) return false;
  return browserSay(text, rate);
}

function speak(text, rate = 0.9, role = "f") {
  if (!canSpeak() || !text) return false;
  stopSpeaking();
  say(text, rate, role, speakRun);
  if (state.card) state.card.audioPlays += 1;
  return true;
}

const SPEAKER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';

function speakButton(text, small = false, role = "f") {
  const b = h("button", {
    class: small ? "speak small" : "speak",
    type: "button",
    title: t("listen"),
    "aria-label": t("listen"),
    onclick: (e) => { e.stopPropagation(); speak(text, 0.9, role); },
  });
  b.innerHTML = SPEAKER_SVG;
  b.hidden = !canSpeak();
  return b;
}

// ---------- tappable Greek words ----------

const GREEK_WORD = /([Ͱ-Ͽἀ-῿]+(?:['’][Ͱ-Ͽἀ-῿]+)?)/u;

function greekText(text, { tag = "span", cls = "", tappable = true } = {}) {
  // Greek text in which every word can be tapped for its meaning (logged as a lookup).
  const el = h(tag, { class: cls, lang: "el" });
  for (const part of String(text).split(GREEK_WORD)) {
    if (!part) continue;
    if (tappable && GREEK_WORD.test(part) && part.length > 1) {
      el.append(h("span", { class: "w", role: "button", tabindex: "0", "data-w": part }, part));
    } else {
      el.append(document.createTextNode(part));
    }
  }
  return el;
}

let popover = null;

function closePopover() {
  if (popover) { popover.remove(); popover = null; }
}

async function lookupWord(target) {
  closePopover();
  const word = target.dataset.w;
  const c = state.card;
  if (c) c.lookups += 1;
  const box = h("div", { class: "popover", role: "dialog" }, h("p", { class: "muted small" }, t("loading")));
  document.body.append(box);
  popover = box;
  const r = target.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - 300))}px`;
  box.style.top = `${window.scrollY + r.bottom + 6}px`;
  let res;
  try {
    res = await api("/api/lookup", { word, item_key: c?.data.item_key ?? null, ui_lang: state.lang });
  } catch { res = { entries: [] }; }
  if (popover !== box) return;
  const rows = res.entries.length
    ? res.entries.map(e => h("div", { class: "pop-row" },
        h("span", { class: "el", lang: "el" }, e.el), speakButton(e.say || e.el, true),
        h("span", { class: "pop-meaning" }, meaningText(e.meaning, e.meaning_lang))))
    : [h("p", { class: "muted" }, t("lookup_none", { word }))];
  const formOf = res.entries[0]?.form_of || null;  // a verb form, or a form a glossary maps to its word
  if (formOf) rows.unshift(h("p", { class: "muted small form-of" }, t("lookup_form", { word, lemma: formOf })));
  if (res.match === "stem") rows.push(h("p", { class: "muted small" }, t("lookup_similar")));
  if (res.match === "phrase") rows.push(h("p", { class: "muted small" }, t("lookup_phrase")));
  box.replaceChildren(h("div", { class: "pop-head" }, h("strong", { lang: "el" }, word),
    // a single letter or pair (σ, μπ) is read as the card's name and example, not spelled out
    speakButton((word.length <= 2 && res.entries[0]?.say) || word, true)), ...rows);
}

document.addEventListener("click", (e) => {
  const w = e.target.closest?.(".w");
  if (w) { e.preventDefault(); lookupWord(w); return; }
  if (popover && !e.target.closest(".popover")) closePopover();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePopover();
  const w = e.target.closest?.(".w");
  if (w && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); lookupWord(w); }
});

function meaningText(text, lang) {
  // A meaning in the UI language as plain text; one that fell back to the other language says so.
  if (!lang || lang === state.lang) return text;
  return h("span", { class: "other-lang", title: t("meaning_other_lang") }, text, " ", h("span", { class: "lang-tag" }, lang.toUpperCase()));
}

function translatable(greekEl, translation, { rubric = false } = {}) {
  // A Greek line with a "Translate" toggle underneath it. In a mock exam only the rubric can be
  // translated: a translation of the text or the statements would give answers away.
  if (!translation || (state.mock && !rubric)) return [greekEl];
  const line = h("div", { class: "translation", hidden: true }, translation);
  const toggle = h("button", { class: "link-button small", type: "button" }, t("translate"));
  toggle.addEventListener("click", () => {
    line.hidden = !line.hidden;
    toggle.textContent = line.hidden ? t("translate") : t("hide_translation");
  });
  return [greekEl, line, toggle];
}

// ---------- on-screen Greek keyboard ----------

// The standard Greek layout on a Latin keyboard, so a physical keyboard also types Greek.
const LATIN_TO_GREEK = {
  a: "α", b: "β", g: "γ", d: "δ", e: "ε", z: "ζ", h: "η", u: "θ", i: "ι", k: "κ", l: "λ", m: "μ",
  n: "ν", j: "ξ", o: "ο", p: "π", r: "ρ", s: "σ", w: "ς", t: "τ", y: "υ", f: "φ", x: "χ", c: "ψ", v: "ω",
};
const ACCENTED = { "α": "ά", "ε": "έ", "η": "ή", "ι": "ί", "ο": "ό", "υ": "ύ", "ω": "ώ", "ϊ": "ΐ", "ϋ": "ΰ" };
const DIAERESIS = { "ι": "ϊ", "υ": "ϋ", "ί": "ΐ", "ύ": "ΰ" };
const KEY_ROWS = [
  ["ς", "ε", "ρ", "τ", "υ", "θ", "ι", "ο", "π"],
  ["α", "σ", "δ", "φ", "γ", "η", "ξ", "κ", "λ"],
  ["ζ", "χ", "ψ", "ω", "β", "ν", "μ"],
];

function insertAtCursor(input, text) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  input.selectionStart = input.selectionEnd = start + text.length;
  input.dispatchEvent(new Event("input"));
}

function accentLast(input, table) {
  // Put the accent (or diaeresis) on the vowel just before the cursor.
  const pos = input.selectionStart ?? input.value.length;
  for (let i = pos - 1; i >= 0 && i >= pos - 3; i--) {
    const ch = input.value[i];
    if (table[ch]) {
      input.value = input.value.slice(0, i) + table[ch] + input.value.slice(i + 1);
      input.selectionStart = input.selectionEnd = pos;
      input.dispatchEvent(new Event("input"));
      return;
    }
  }
}

function greekInput(onEnter, label, { multiline = false, keyboard = true } = {}) {
  // A typed answer with its own on-screen keyboard. Several inputs that share one keyboard
  // (a table, a sentence with several gaps) pass keyboard: false and use sharedKeyboard().
  const input = multiline
    ? h("textarea", { class: "typed el long", lang: "el", rows: "7", autocomplete: "off", autocapitalize: "sentences",
        spellcheck: "false", "aria-label": label || t("type_answer") })
    : h("input", {
        class: "typed el", lang: "el", type: "text", autocomplete: "off", autocapitalize: "off",
        spellcheck: "false", "aria-label": label || t("type_answer"),
      });
  input.convert = true;
  // Latin letters become Greek as they arrive (keyboard, paste or phone), using the standard
  // Greek layout; ";" before a vowel puts the accent on it, as on a Greek keyboard.
  input.addEventListener("input", () => {
    if (!input.convert) return;
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const convert = (text) => text
      .replace(/[a-zA-Z]/g, ch => {
        const g = LATIN_TO_GREEK[ch.toLowerCase()];
        return g ? (ch === ch.toLowerCase() ? g : g.toUpperCase()) : ch;
      })
      .replace(/;([αεηιουωϊϋ])/g, (_, v) => ACCENTED[v] || v)
      .replace(/:([ιυ])/g, (_, v) => DIAERESIS[v] || v);
    const value = convert(input.value);
    if (value !== input.value) {
      const caret = convert(before).length;
      input.value = value;
      input.selectionStart = input.selectionEnd = caret;
    }
  });
  input.addEventListener("keydown", (e) => {
    if (multiline) return;
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); onEnter(); }
  });
  return { input, board: keyboard ? greekKeyboard(() => input, { multiline }) : null };
}

function greekKeyboard(target, { multiline = false } = {}) {
  // The on-screen Greek keys; target() is the input they type into.
  const key = (label, onclick, cls = "") => h("button", { type: "button", class: `k ${cls}`, tabindex: "-1",
    onmousedown: (e) => e.preventDefault(), onclick: () => {
      const input = target();
      if (!input || input.disabled || input.readOnly) return;
      onclick(input);
      input.focus();
    } }, label);
  return h("div", { class: "keyboard", "aria-hidden": "true" },
    ...KEY_ROWS.map(row => h("div", { class: "krow" }, row.map(ch => key(ch, (input) => insertAtCursor(input, ch))))),
    h("div", { class: "krow" },
      key("´", (input) => accentLast(input, ACCENTED), "wide"),
      key("¨", (input) => accentLast(input, DIAERESIS)),
      key(t("space"), (input) => insertAtCursor(input, " "), "space"),
      key("⌫", (input) => {
        const s = input.selectionStart ?? input.value.length;
        const e = input.selectionEnd ?? s;
        if (e > s) {
          input.value = input.value.slice(0, s) + input.value.slice(e);
          input.selectionStart = input.selectionEnd = s;
          input.dispatchEvent(new Event("input"));
        } else if (s > 0) {
          input.value = input.value.slice(0, s - 1) + input.value.slice(s);
          input.selectionStart = input.selectionEnd = s - 1;
          input.dispatchEvent(new Event("input"));
        }
      }, "wide"),
      multiline ? key("↵", (input) => insertAtCursor(input, "\n"), "wide") : null));
}

function sharedKeyboard(inputs) {
  // One keyboard for several inputs: it types into the one that last had the focus.
  let current = inputs[0] || null;
  for (const input of inputs) input.addEventListener("focus", () => { current = input; });
  return greekKeyboard(() => {
    if (inputs.includes(document.activeElement)) current = document.activeElement;
    return current;
  });
}

// ---------- navigation: one URL per screen, an app bar on every screen (phase 5c) ----------

// Screen name -> renderer. The URL is ?<name> or ?<name>=<arg>; the home screen is the bare path.
const SCREENS = {
  home: () => renderHome(),
  book: (arg) => renderBook(arg),
  stage: (id) => renderStage(id),
  lesson: (id) => renderChapter(id),
  practise: (arg) => renderPractise(arg),  // ?practise: the quick round; ?practise=choose: choose a session
  words: () => renderWords(),
  verbs: (lemma) => renderVerbs(lemma),  // ?verbs=<lemma>: that verb
  exam: () => renderExam(),
  progress: () => renderProgress(),
  writing: () => renderWriting(),
  submission: (id) => renderSubmission(Number(id)),
  mock: (id) => renderMockRun(Number(id)),
  voice: () => go("settings", "voice", { replace: true }),  // the Voice screen is a tab of Settings since 2026-12-02
  settings: (tab) => renderSettings(tab),
  films: (n) => renderFilms(n),
  podcast: (id) => renderPodcast(id),
  coach: () => import("./coach.js").then(m => m.renderCoach(window.oknos)),  // what the coach can do (2026-12-02)
};
const SCREEN_ALIASES = { map: "book", practice: "practise" };  // older links, and the other spelling

function urlFor(name, arg = null) {
  if (name === "home") return location.pathname;
  return `?${name}${arg !== null && arg !== undefined ? `=${encodeURIComponent(arg)}` : ""}`;
}

function parseRoute() {
  for (const [k, v] of new URLSearchParams(location.search)) {
    const name = SCREEN_ALIASES[k] || k;
    if (name in SCREENS && name !== "home") return { name, arg: v || null };
  }
  return { name: "home", arg: null };
}

function go(name, arg = null, { replace = false } = {}) {
  // Open a screen and give it its own entry in the browser history.
  const url = urlFor(name, arg);
  const here = name === "home" ? location.search === "" : location.search === url;
  if (replace) history.replaceState({ name, arg }, "", url);
  else if (!here) history.pushState({ name, arg }, "", url);
  state.route = { name, arg };
  const shown = SCREENS[name](arg);
  Promise.resolve(shown).finally(screenChanged);
  return shown;
}

function rerender() {
  // The same screen again (after a language change, say).
  const r = state.route || parseRoute();
  const shown = SCREENS[r.name](r.arg);
  Promise.resolve(shown).finally(screenChanged);  // the chat sees the screen once it is drawn (also at start-up)
  return shown;
}

window.addEventListener("popstate", () => {
  if (state.mock?.timer) return rerender();  // a timed section: the back button does not leave it
  state.route = parseRoute();
  rerender();
});

function navLink(name, label, arg = null, cls = "") {
  // A real link (it opens in a new tab with a middle click), routed in place on a normal click.
  return h("a", { href: urlFor(name, arg), class: cls, onclick: (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    go(name, arg);
  } }, label);
}

// ---------- the app shell: a sidebar on a wide screen, a tab bar on a phone (2026-12-02) ----------
// The chrome lives outside #app (body > .side, .tabbar, .more-sheet), built again by every appBar().
// A screen that calls appBar() gets it; one that does not (a study session, a mock exam) is drawn
// alone. The chapter reader asks for focus: the sidebar shrinks to its icons and a phone hides the tabs.

const NAV_GROUPS = [
  ["nav_group_study", [["home", "nav_home", "home"], ["book", "nav_book", "book"], ["practise", "nav_practise_short", "cards"],
                       ["podcast", "nav_podcast", "headphones"], ["exam", "nav_exam", "clipboard"], ["coach", "nav_coach", "coach"]]],
  ["nav_group_record", [["words", "nav_words_short", "letters"], ["verbs", "nav_verbs_short", "verb"],
                        ["progress", "nav_progress", "chart"]]],
];
const TAB_ITEMS = ["home", "book", "practise", "podcast"];  // the phone's tab bar; the rest are under "More"
const SETTINGS_ITEM = ["settings", "nav_settings", "gear"];
const navItems = () => NAV_GROUPS.flatMap(([, items]) => items).filter(([name]) => name in SCREENS);
const NARROW = window.matchMedia("(max-width: 1023px)");  // a small laptop or a tablet: the sidebar shows icons
const PHONE = window.matchMedia("(max-width: 760px)");
const shell = { active: null, side: null, tabs: null, sheet: null, scrim: null };

function navIcons() {
  try { return localStorage.getItem("oknos-nav") === "icons"; } catch { return false; }
}

function appBar(active, { focus = false } = {}) {
  // Every screen outside a session: the sidebar (a phone: the tab bar) with this section lit, and the
  // phone's slim top line, which is what this returns (it also tells the shell to show: syncShell).
  mountShell(active);
  return [h("header", { class: "mtop shell-mark", "data-focus": focus ? "1" : null },
    navLink("home", wordmark(), null, "home-link"))];
}

function shellLink([name, key, ic], active, cls) {
  const a = navLink(name, [icon(ic), h("span", { class: "nav-label" }, t(key))], null, `${cls}${name === active ? " on" : ""}`);
  a.title = t(key);
  if (name === active) a.setAttribute("aria-current", "page");
  return a;
}

function mountShell(active) {
  shell.active = active;
  if (!shell.side) {
    shell.side = h("aside", { class: "side" });
    shell.tabs = h("nav", { class: "tabbar" });
    shell.scrim = h("div", { class: "sheet-scrim", hidden: true, onclick: closeMore });
    shell.sheet = h("div", { class: "more-sheet", role: "dialog", "aria-modal": "true", hidden: true });
    document.body.append(shell.side, shell.tabs, shell.scrim, shell.sheet);
    new MutationObserver(syncShell).observe(app, { childList: true });
    NARROW.addEventListener("change", syncShell);
    PHONE.addEventListener("change", () => closeMore());
  }
  const collapse = h("button", { class: "side-collapse", type: "button", "aria-pressed": String(navIcons()),
    title: t(navIcons() ? "nav_expand" : "nav_collapse"), "aria-label": t(navIcons() ? "nav_expand" : "nav_collapse"),
    onclick: () => {
      try { localStorage.setItem("oknos-nav", navIcons() ? "full" : "icons"); } catch { /* this page only */ }
      mountShell(shell.active); syncShell();
    } }, icon("panel"));
  shell.side.setAttribute("aria-label", t("nav_label"));
  shell.side.replaceChildren(
    h("div", { class: "side-top" }, navLink("home", wordmark(), null, "home-link side-brand"), collapse),
    h("nav", { class: "side-nav", "aria-label": t("nav_label") },
      NAV_GROUPS.map(([gk, items]) => h("div", { class: "side-group" }, h("p", { class: "side-head" }, t(gk)),
        items.filter(([name]) => name in SCREENS).map(it => shellLink(it, active, "side-link"))))),
    h("div", { class: "side-foot" }, shellLink(SETTINGS_ITEM, active, "side-link"),
      h("div", { class: "side-tools" }, themeSwitch(), langSwitch())));
  const rest = [...navItems().filter(([name]) => !TAB_ITEMS.includes(name)), SETTINGS_ITEM];
  const inMore = rest.some(([name]) => name === active);
  shell.tabs.setAttribute("aria-label", t("nav_label"));
  shell.tabs.replaceChildren(
    ...navItems().filter(([name]) => TAB_ITEMS.includes(name)).map(it => shellLink(it, active, "tab")),
    h("button", { class: `tab${inMore ? " on" : ""}`, type: "button", "aria-haspopup": "dialog", onclick: openMore },
      icon("dots"), h("span", { class: "nav-label" }, t("nav_more"))));
  shell.sheet.setAttribute("aria-label", t("nav_more"));
  shell.sheet.replaceChildren(
    h("div", { class: "sheet-head" }, h("strong", {}, t("nav_more")),
      h("button", { class: "icon-btn", type: "button", "aria-label": t("nav_close"), title: t("nav_close"), onclick: closeMore }, icon("close"))),
    h("nav", { class: "sheet-links" }, rest.map(it => shellLink(it, active, "sheet-link"))),
    h("div", { class: "sheet-tools" }, themeSwitch(), langSwitch()));
  closeMore();
}

function syncShell() {
  // Show the shell when the screen on #app asked for it (its .shell-mark), and how wide.
  const mark = app.querySelector(":scope > .shell-mark");
  const focus = !!mark?.dataset.focus;
  document.body.classList.toggle("shell", !!mark);
  document.body.classList.toggle("shell-focus", focus);
  document.body.classList.toggle("side-narrow", !!mark && (focus || navIcons() || NARROW.matches));
  if (!mark) closeMore();
}

function onMoreKey(e) {
  if (e.key === "Escape") closeMore();
}

function openMore() {
  if (!shell.sheet) return;
  shell.sheet.hidden = shell.scrim.hidden = false;
  document.body.classList.add("sheet-open");
  document.addEventListener("keydown", onMoreKey);
  shell.sheet.querySelector("a, button")?.focus();
}

function closeMore() {
  if (!shell.sheet || shell.sheet.hidden) return;
  shell.sheet.hidden = shell.scrim.hidden = true;
  document.body.classList.remove("sheet-open");
  document.removeEventListener("keydown", onMoreKey);
}

function crumb(name, label, arg = null) {
  return h("p", { class: "crumb" }, navLink(name, `← ${label}`, arg));
}

// ---------- home ----------

function greeting() {
  const hour = new Date().getHours();
  return hour < 13 ? ["Καλημέρα!", t("greeting_morning")] : ["Καλησπέρα!", t("greeting_evening")];
}

function langSwitch() {
  return h("div", { class: "lang-switch", role: "group", "aria-label": t("language") },
    ...[["en", "English"], ["tr", "Türkçe"]].map(([code, label]) =>
      h("button", {
        type: "button",
        "aria-pressed": String(state.lang === code),
        onclick: () => setLanguage(code),
        "aria-label": label,
      }, h("span", { class: "lang-long" }, label), h("span", { class: "lang-short", "aria-hidden": "true" }, code.toUpperCase()))));
}

async function setLanguage(code) {
  // The language switch and the Settings screen: the app's words, and the profile (not in the demo).
  if (state.lang === code) return;
  await loadStrings(code);
  try { localStorage.setItem("oknos-lang", code); } catch { /* the demo forgets it */ }
  document.querySelector(".demo-strip")?.replaceWith(demoStrip());
  await api("/api/profile", { ui_lang: code }).catch(() => {});
  return rerender();
}

function wordmark() {
  return h("div", { class: "wordmark" },
    h("img", { class: "mark", src: "favicon.svg", alt: "", width: "28", height: "28" }), t("app_name"));
}

// ---------- the brand's drawings: the rope, the ring, the donkey, the icons (docs/brand/README.md) ----------
// The same geometry as scripts/make_brand.py. Colours come from the theme's CSS variables.

function svgEl(markup) {
  const tpl = document.createElement("template");
  tpl.innerHTML = markup.trim();
  return tpl.content.firstChild;
}

let ropeIds = 0;
const fmt = (v) => (Math.round(v * 100) / 100).toString();
const polyline = (pts) => "M" + pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(" L");

function ropeSegments(kind, { width = 600, a = 4.2, n = 22, R = 32, steps = 6 } = {}) {
  // Two strands crossing over and under: along a line, or around a ring (r = R ± a·sin(nθ)).
  const segs = { A: [], B: [] };
  const count = kind === "ring" ? 2 * n : 2 * n + 1;
  for (let k = 0; k < count; k++) {
    for (const [s, sg] of [["A", 1], ["B", -1]]) {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        if (kind === "ring") {
          const t0 = (k - 0.5) * Math.PI / n, t1 = (k + 0.5) * Math.PI / n;
          const th = t0 + (t1 - t0) * i / steps, r = R + sg * a * Math.sin(n * th);
          pts.push([50 + r * Math.sin(th), 50 - r * Math.cos(th)]);
        } else {
          const u0 = Math.max(0, (k - 0.5) / (2 * n)), u1 = Math.min(1, (k + 0.5) / (2 * n));
          const u = u0 + (u1 - u0) * i / steps;
          pts.push([width * u, sg * a * Math.sin(2 * Math.PI * n * u)]);
        }
      }
      segs[s].push([polyline(pts), (k % 2 === 0) === (s === "A")]);
    }
  }
  return { segs, count };
}

function ropeStrands({ segs }, upto, strokeW, gap, box) {
  const id = `rope-${++ropeIds}`;
  const pick = (over) => ["A", "B"].flatMap(s => segs[s].filter(([, o], i) => o === over && i < upto).map(([d]) => d)).join(" ");
  const [x, y, w, hh] = box;
  return `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${hh}">`
    + `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="#fff"/>`
    + `<path d="${pick(true)}" fill="none" stroke="#000" stroke-width="${strokeW + 2 * gap}" stroke-linecap="round"/></mask></defs>`
    + `<g fill="none" style="stroke:var(--accent)" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round">`
    + `<path mask="url(#${id})" d="${pick(false)}"/><path d="${pick(true)}"/></g>`;
}

function ropeBar(done, total, cls = "") {
  // Progress as a plaited rope: plaited as far as you have got, a faint dotted line after (the brand's "session bar").
  const frac = total ? Math.min(1, done / total) : 1;
  const width = 600, rope = ropeSegments("line", { width });
  const upto = frac > 0 ? Math.max(1, Math.round(frac * rope.count)) : 0;
  const end = width * upto / rope.count;
  const rest = upto < rope.count
    ? `<path d="M${fmt(upto ? end + 8 : 0)} 0 H${width}" style="stroke:var(--line)" stroke-width="3.4" stroke-dasharray="1 9" stroke-linecap="round"/>`
    : "";
  const pct = Math.round(frac * 100);
  return svgEl(`<svg class="rope-bar ${cls}" viewBox="-6 -10 ${width + 12} 20" preserveAspectRatio="xMinYMid meet" `
    + `role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">`
    + rest + (upto ? ropeStrands(rope, upto, 4.6, 1.6, [-6, -10, width + 12, 20]) : "") + `</svg>`);
}

function ropeRing(frac, label = "", size = 36) {
  // A stage's ring: it closes as the stage is learned. The label (the lesson's number) sits inside.
  const rope = ropeSegments("ring", { n: 5, a: 5, steps: 8 });
  const upto = Math.round(Math.min(1, Math.max(0, frac)) * rope.count);
  const dotted = `<circle cx="50" cy="50" r="32" fill="none" style="stroke:var(--line)" stroke-width="5" stroke-dasharray="1.5 9" stroke-linecap="round"/>`;
  const text = label === "" ? "" : `<text x="50" y="62" text-anchor="middle" font-size="34" font-weight="700" style="fill:var(--accent)">${label}</text>`;
  return svgEl(`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">`
    + dotted + (upto ? ropeStrands(rope, upto, 8.4, 1.8, [0, 0, 100, 100]) : "") + text + `</svg>`);
}

const DONKEY_EARS = {  // the agent's three moods, shown by the ears
  ready: ["C40 30 40 16 47 6 C53 14 55 28 53 39", "C59 30 68 20 79 15 C79 26 71 37 62 44", true],
  working: ["C40 30 40 16 47 6 C53 14 55 28 53 39", "C61 36 74 30 92 30 C86 38 74 42 62 44", true],
  resting: ["C40 31 44 18 55 10 C58 20 56 30 53 39", "C61 36 74 30 92 30 C86 38 74 42 62 44", false],
};

function donkey(mood = "ready", size = 56) {
  // The mascot: it stands for the agent, so it appears where the agent has done (or will do) something.
  const [e1, e2, open] = DONKEY_EARS[mood];
  const eye = open ? `<circle cx="39" cy="54" r="2.4" stroke="none" style="fill:var(--ink)"/>` : `<path d="M36 55 q3 2.6 6 0"/>`;
  return svgEl(`<svg class="donkey" width="${size}" height="${Math.round(size * 1.2)}" viewBox="2 2 96 116" aria-hidden="true">`
    + `<g fill="none" style="stroke:var(--ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">`
    + `<path d="M66 114 C64 102 60 94 54 90 C46 88 36 90 28 90 C16 90 9 83 9 74 C9 64 15 58 24 57 C33 55 39 48 43 41 ${e1} ${e2} C71 50 80 60 84 74 C87 86 88 100 90 114"/>`
    + `${eye}<path d="M14 72 q2 -1.6 4 0"/><path d="M13 83 q5 2.2 10 0.6"/></g></svg>`);
}

const ICONS = {  // one line style: a 24 grid, 2 px, round ends
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  system: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  voice: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
  headphones: '<path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 15a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2z"/><path d="M3 15a2 2 0 0 0 2 2h1v-5H5a2 2 0 0 0-2 2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  lines: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  shrink: '<path d="M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  send: '<path d="M5 12h13M12 5l7 7-7 7"/>',
  // the shell's sections (2026-12-02)
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  cards: '<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v11"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 12l2 2 4-4"/>',
  letters: '<path d="M3 18 7.5 6 12 18M4.7 14h5.6"/><path d="M15 12.5a3 3 0 1 1 0 4.5"/><path d="M20.5 10v8"/>',
  verb: '<path d="M4 7h11l-3-3M20 17H9l3 3"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  // the Koç screen (2026-12-02): the donkey's ears and head, a file coming up
  coach: '<path d="M8.5 9.5 6.5 3.5 10 8M15.5 9.5l2-6L14 8"/><path d="M7 12.5c0-2.5 2.2-4.5 5-4.5s5 2 5 4.5v3.5a4.5 4.5 0 0 1-4.5 4.5h-1A4.5 4.5 0 0 1 7 16z"/><circle cx="10" cy="13.5" r=".6"/><circle cx="14" cy="13.5" r=".6"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
};

function icon(name) {
  return svgEl(`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" `
    + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);
}

function areaName(area) {
  if (area === "vocab") return t("area_vocab");
  if (area.startsWith("verbs.")) return t("area_verbs", { tense: tenseName(area.slice(6)) });
  if (area.startsWith("skill.")) return t(`skill_${area.slice(6)}`);
  return area;
}

function pct(x) { return Math.round(x * 100); }

function tenseName(tense) {
  // Coach-written items may use tenses the UI has no label for; show the name rather than a key.
  const key = `tense_${tense}`;
  return key in state.strings ? t(key) : String(tense).replace(/_/g, " ");
}

function todayLine(stats) {
  const parts = [];
  if (stats.due.vocab_shown) parts.push(t("due_reviews", { n: stats.due.vocab_shown }));
  if (stats.due.vocab > stats.due.vocab_shown) parts.push(t("due_waiting", { n: stats.due.vocab - stats.due.vocab_shown }));
  const verbs = stats.due.verbs || Math.min(4, stats.verbs_new_available);
  if (verbs) parts.push(t("due_verbs", { n: verbs }));
  if (stats.new_available) parts.push(t("due_new"));
  return parts.join(" · ");
}

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString(state.lang === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function coachTile(coach) {
  // What the agent did: its note (with the donkey), feedback ready, and any scheduled run that failed.
  if (!coach) return null;
  const blocks = [];
  for (const p of coach.run_problems || []) {
    blocks.push(h("p", { class: "warn" }, t(p.problem === "failed" ? "run_failed" : "run_missing",
      { skill: p.skill, date: fmtDate(p.since) })));
  }
  const text = coach.message ? (coach.message[state.lang] || coach.message.en || coach.message.tr) : null;
  blocks.push(h("p", { class: "eyebrow" }, t("home_coach"), coach.message ? h("span", { class: "muted" }, ` · ${fmtDate(coach.message.date)}`) : null));
  blocks.push(h("div", { class: "quote" }, donkey(text ? "ready" : "resting", 52), h("blockquote", {}, text || t("home_coach_none"))));
  const indent = [];
  if (coach.running) {
    indent.push(h("p", { class: "co-home-run" }, h("span", { class: "co-pulse", "aria-hidden": "true" }),
      t("home_coach_running", { what: coach.running.action ? t(`act_${coach.running.action}_title`) : coach.running.skill || "" })));
  } else if (coach.suggest) {
    const sg = coach.suggest;
    indent.push(h("div", { class: "co-home-suggest" }, h("p", {}, t(`home_suggest_${sg.action}`, { n: sg.count || 0 })),
      h("button", { class: "secondary small-btn", type: "button", onclick: () => window.oknos.openAction?.(sg.action, null) },
        t(`act_${sg.action}_btn`))));
  }
  if (coach.feedback_ready?.length) {
    const first = coach.feedback_ready[0];
    indent.push(h("button", { class: "secondary small-btn feedback-ready", type: "button", onclick: () => go("submission", first.id) },
      t(first.kind === "speaking" ? "feedback_ready_speaking" : "feedback_ready_writing")));
  }
  indent.push(h("p", { class: "small muted" }, t("tutor_line")));
  const links = [navLink("coach", [icon("coach"), t("home_coach_all")])];
  if (coach.submissions_total) links.push(navLink("writing", [icon("pen"), t("your_writing")]));
  const today = state.home?.podcast_today;
  if (today) links.push(navLink("podcast", [icon("headphones"), t(today.kind === "weekly" ? "pod_link_week" : "pod_link_today",
    { n: Math.max(1, Math.round((today.seconds || 0) / 60)) })], today.id));
  if (state.home?.podcasts) links.push(navLink("podcast", [icon("headphones"), t("pod_link_home", { n: state.home.podcasts })]));
  links.push(navLink("films", [icon("film"), t("films_link_coach")]));
  indent.push(h("ul", { class: "links" }, links.map(l => h("li", {}, l))));
  blocks.push(h("div", { class: "coach-indent" }, indent));
  return h("section", { class: "home-block coach-block" }, ...blocks);
}

function datesTile(coach) {
  const entries = coach?.dates?.entries || [];
  if (!entries.length) return null;
  const today = state.home.today;
  const rows = entries.map(e => {
    const what = (state.lang === "tr" && e.what_tr) || e.what;
    const reg = e.registration;
    let date, line;
    if (reg?.opens && reg.opens > today) { date = reg.opens; line = t("date_reg_opens_short", { what }); }
    else if (reg?.closes && reg.closes >= today) { date = reg.closes; line = t("date_reg_closes_short", { what }); }
    else { date = e.date; line = what; }
    return h("li", {}, h("span", { class: "date-chip" }, shortDate(date)), h("span", {}, line));
  });
  return h("section", { class: "home-block dates-block" }, h("p", { class: "eyebrow" }, t("home_dates")), h("ul", { class: "dates" }, rows));
}

function shortDate(iso) {
  try { return new Date(iso + "T12:00:00").toLocaleDateString(state.lang === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "short" }); }
  catch { return iso; }
}

function resetScreens() {
  clearInterval(state.mock?.timer);
  state.mock = null;
  state.session = null;
  state.card = null;
  state.cardRoot = null;
  state.inline = null;
  state.round = null;
  state.chapter = null;
  state.pickedLine = null;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  closePopover();
  closeReport();
}

async function renderHome() {
  resetScreens();
  try {
    state.home = await api("/api/home");
  } catch { return showError(); }
  const { stats, minutes } = state.home;
  const [hello, helloT] = greeting();
  const status = stats.today.state;
  const startLabel = status === "resume" ? t("continue_daily", { left: stats.today.left })
    : status === "done" ? t("more5") : t("start_daily", { minutes });
  const first = stats.answers_total === 0;
  const na = state.home.next_action || { kind: "daily" };
  const daily = () => startSession(status === "done" ? "extra" : "daily");

  // One thing to do first (phase 5c): read the current lesson's chapter, or the daily session.
  let primary;
  const second = [];
  if (na.kind === "read") {
    primary = h("button", { class: "start", type: "button", id: "start", onclick: () => go("lesson", na.stage) },
      na.opened ? t("na_continue_read", { name: tr(na.title) }) : t("na_read", { name: tr(na.title), minutes: na.minutes }));
    second.push(h("p", { class: "muted small" }, t("na_read_line")));
    if (na.then === "daily") second.push(h("button", { class: "link-button", type: "button", onclick: daily }, `${t("na_or_daily")}: ${startLabel}`));
  } else {
    primary = h("button", { class: status === "done" ? "start secondary-start" : "start", type: "button", id: "start", onclick: daily }, startLabel);
    second.push(h("p", { class: "counts muted" }, first ? t("home_first") : todayLine(stats)));
  }
  const words = state.home.words;
  const today = stats.today;
  const rope = status === "resume" && today.planned ? h("div", { class: "today-rope" },
    ropeBar(today.planned - today.left, today.planned),
    h("span", { class: "small muted" }, t("home_rope_line", { done: today.planned - today.left, total: today.planned }))) : null;
  const hero = h("section", { class: "hero today-tile" },
    h("p", { class: "eyebrow" }, `${t("home_today")} · ${fmtDate(state.home.today)}`),
    h("h1", { class: "greeting", lang: "el" }, hello),
    h("p", { class: "greeting-tr" }, `${helloT} · ${t("tagline")}`),
    status === "done" && na.kind !== "read" ? h("p", { class: "done-today" }, t("done_today")) : null,
    na.kind !== "read" && words?.new?.length && status !== "done"
      ? [h("p", { class: "eyebrow strip-head" }, t("home_new_words", { n: words.new_count })), wordStrip(words.new)] : null,
    h("div", { class: "today-go" }, primary, ...second), rope);
  // The home (2026-12-02, "Defter"): today's Aegean tile beside the lesson, a row of numbers, then the coach's
  // note beside the exam and the dates. Columns are split by hairlines; the today tile is the one raised panel.
  const lesson = lessonTile(state.home.curriculum, words);
  const coach = coachTile(state.home.coach);
  const side = [examTile(state.home), datesTile(state.home.coach)].filter(Boolean);
  fill(app, 
    ...appBar("home"),
    h("div", { class: "home-a" },
      h("div", { class: `cols${lesson ? "" : " one"}` }, hero, lesson),
      first ? null : statsRow(state.home.progress),
      coach || side.length ? h("div", { class: `cols rule${coach && side.length ? "" : " one"}` },
        coach, side.length ? h("div", { class: "home-side" }, side) : null) : null),
  );
  document.getElementById("start").focus();
}

function statsRow(pg) {
  // A row of three numbers under today, like a newspaper's: the streak, words learned, this week's minutes with
  // the week's days. The row opens the Progress screen.
  if (!pg) return null;
  const s = pg.streak;
  const dots = h("span", { class: "week", "aria-hidden": "true" }, pg.week_days.map(d =>
    h("i", { class: `${d.studied ? "on" : ""}${d.date === state.home.today ? " today" : ""}`, title: shortDate(d.date) })));
  const stat = (n, label, extra = null) => h("span", { class: "stat" }, h("b", {}, n), h("span", {}, label), extra);
  return navLink("progress", [
    stat(String(s.current), t(s.current === 1 ? "hs_streak_one" : "hs_streak")),
    stat(intl(pg.words_learned), t("hs_words")),
    stat(String(pg.week_minutes), t("hs_minutes"), dots),
    h("span", { class: "go" }, t("nav_progress"), icon("arrow"))], null, "stats");
}

// ---------- theme: system, light or dark (phase 5c) ----------

const THEMES = ["system", "light", "dark"];

function currentTheme() {
  try { const v = localStorage.getItem("gc-theme"); return THEMES.includes(v) ? v : "system"; } catch { return "system"; }
}

function applyTheme(theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

function themeSwitch() {
  const b = h("button", { class: "theme-switch", type: "button" });
  const paint = () => {
    const th = currentTheme();
    b.replaceChildren(icon(th === "dark" ? "moon" : th === "light" ? "sun" : "system"));
    b.title = t(`theme_${th}`);
    b.setAttribute("aria-label", t(`theme_${th}`));
  };
  b.addEventListener("click", () => {
    const next = THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length];
    try { localStorage.setItem("gc-theme", next); } catch { /* the choice lasts this page only */ }
    applyTheme(next);
    paint();
  });
  paint();
  return b;
}

// ---------- session ----------

async function startSession(kind, items = [], extra = {}) {
  resetScreens();
  fill(app, h("div", { class: "center-note" }, t("loading")));
  try {
    const s = await api("/api/session", { kind, items, ui_lang: state.lang, has_voice: canSpeak(), ...extra });
    if (!s.cards.length) {
      // Never a dead end (2026-12-12): the next chapter to read, or another choice.
      const back = kind === "choose" ? "practise" : "home";
      fill(app, ...appBar(back), h("section", { class: "empty-state" }, donkey("resting", 72),
        h("p", {}, t(kind === "choose" ? "nothing_choose" : "nothing")),
        h("p", { class: "empty-actions" }, navLink("book", t("pr_go_book"), null, "primary"),
          navLink(back, t(kind === "choose" ? "nothing_back_practise" : "nothing_back_home"), null, "secondary"))));
      return;
    }
    state.session = { ...s, index: 0 };
    renderCard();
  } catch { showError(); }
}

async function startCheck(stageId) {
  fill(app, h("div", { class: "center-note" }, t("loading")));
  try {
    const s = await api(`/api/curriculum/stages/${encodeURIComponent(stageId)}/check`, {});
    state.session = { ...s, index: 0 };
    renderCard();
  } catch { showError(); }
}

function sessionFrame(body, label = null) {
  const s = state.session;
  const card = s.cards[s.index];
  const done = (s.done || 0) + s.index;
  const total = s.total || s.cards.length;
  return [
    h("header", { class: "topbar" },
      h("span", { class: "muted small" }, `${label || t(`segment_${card.segment || "review"}`)} · ${t("progress", { done: done + 1, total })}`),
      h("button", { class: "link-button", type: "button", onclick: finishSession }, t("enough")),
    ),
    h("div", { class: "progress" }, ropeBar(done, total, "session")),
    body,
  ];
}

function voiceWeek(w) {
  // The voice chat's last 7 days, to weigh against the Codex budget (src/oknos/voicechat.py usage_summary).
  if (!w) return null;
  const num = (x) => Number(x).toLocaleString(state.lang === "tr" ? "tr-TR" : "en-GB");
  return h("div", { class: "set-note" },
    h("p", {}, w.sessions ? t("voice_week", { n: w.sessions, min: num(w.minutes), usd: num(w.usd) }) : t("voice_week_none")),
    w.meter && w.meter.five_hours != null ? h("p", { class: "muted small" }, t("voice_week_meter", { a: w.meter.five_hours, b: w.meter.week ?? "?" })) : null);
}
// ---------- what the chat beside the app sees (web/chat.js, src/oknos/chat.py) ----------

function screenChanged() {
  document.body.classList.toggle("in-mock", !!state.mock);
  // A selection belongs to its screen and card: another screen or card drops it.
  const where = `${state.route?.name}|${state.route?.arg}|${state.card?.data?.item_key || state.learning || ""}`;
  if (where !== keptWhere) { keptWhere = where; keepSelection(null); }
  document.dispatchEvent(new Event("oknos:screen"));
}

// Text the learner selects on the page is what "this" means to the chat. Clicking into the chat's box would
// clear the browser's selection, so it is kept (and still drawn as selected) until the learner selects
// something else, clicks elsewhere on the page, or moves to another screen or card.
let keptSelection = null;  // {text, range}
let keptWhere = null;

function keepSelection(kept) {
  keptSelection = kept;
  if (window.Highlight && CSS.highlights) {
    if (kept) CSS.highlights.set("oknos-kept", new Highlight(kept.range));
    else CSS.highlights.delete("oknos-kept");
  }
}

document.addEventListener("selectionchange", () => {
  const sel = window.getSelection?.();
  const chat = document.querySelector(".chat-panel");
  const text = String(sel || "").trim();
  if (text && sel.rangeCount && !chat?.contains(sel.anchorNode)) {
    keepSelection({ text: text.slice(0, 400), range: sel.getRangeAt(0).cloneRange() });
    return;
  }
  if (text || !keptSelection) return;
  // The selection went empty: keep it if the focus moved into the chat, drop it if the learner clicked the page.
  const active = document.activeElement;
  if (chat && (chat.contains(active) || chat.contains(sel?.anchorNode))) return;
  keepSelection(null);
});

function visibleSection() {
  // The chapter section the learner is reading: the last one whose top is above 40% of the window.
  let index = null;
  for (const sec of document.querySelectorAll(".ch-sec")) {
    if (sec.getBoundingClientRect().top < window.innerHeight * 0.4) index = Number(sec.dataset.i);
  }
  return index ?? (document.querySelector(".ch-sec") ? 0 : null);
}

function chatContext() {
  // What a chat message is about, taken when it is sent: the card and the answer given, or the chapter
  // section in view and the line picked. The server adds the item or section in full from the catalog.
  const r = state.route || parseRoute();
  const ctx = { screen: r.name };
  const label = [];
  const key = state.card?.data?.item_key || state.learning;
  if (state.chapter) {
    ctx.stage = state.chapter.stage;
    ctx.section = visibleSection();
    label.push(state.chapter.title);
    if (ctx.section !== null) label.push(t("chat_ctx_section", { n: ctx.section + 1 }));
    if (state.pickedLine) { ctx.line = state.pickedLine; label.push(`“${state.pickedLine.el.slice(0, 40)}”`); }
  } else if (r.name !== "home") {
    label.push(t(`nav_${r.name}`) !== `nav_${r.name}` ? t(`nav_${r.name}`) : r.name);
  }
  if (key) {
    ctx.item_key = key;
    const s = state.session;
    if (s && !state.inline) label.push(t("chat_ctx_card", { n: s.index + 1, total: s.cards.length }));
    else if (state.inline) label.push(t("chat_ctx_check"));
    if (state.learning) label.push(t("chat_ctx_learn"));
    const a = state.lastAnswer;
    if (a && a.item_key === key && state.card?.answered) {
      ctx.answer = a;
      label.push(a.correct ? t("chat_ctx_right") : t("chat_ctx_wrong"));
    }
    const root = state.inline ? state.cardRoot : app.querySelector("article.card");
    if (root) ctx.text = root.innerText.replace(/[ \t]*\n\s*/g, "\n").slice(0, 1500);
  }
  const sel = keptSelection?.text;
  if (sel) {
    ctx.selection = sel;
    label.push(`“${sel.slice(0, 30)}${sel.length > 30 ? "…" : ""}”`);
  }
  if (!label.length) label.push(t("nav_home"));
  ctx.label = label.join(" · ");
  ctx.mock = !!state.mock;
  return ctx;
}

// ---------- reporting a problem (the ⚑ button): a reason, the learner's own words, or both ----------

const REPORT_REASONS = ["wrong", "confusing", "audio", "other"];
let report = null;  // the open form: {box, back}

function closeReport() {
  if (!report) return;
  const { box, back, inline } = report;
  report = null;
  if (inline) box.replaceWith(inline);
  else box.remove();
  if (back?.isConnected) back.focus({ preventScroll: true });
}

function openReport(anchor, target, { reason = null, note = "", into = null, onSent = null } = {}) {
  // target: {item_key} for a card, or {stage, section} for a chapter section. Nothing is saved until Send.
  // into: an element to show the form in place of (the chat's card) instead of a box under the anchor.
  closeReport();
  closePopover();
  let picked = REPORT_REASONS.includes(reason) ? reason : null;
  const chips = REPORT_REASONS.map(r => h("button", { type: "button", class: "rep-chip", "aria-pressed": String(r === picked),
    onclick: () => {
      picked = picked === r ? null : r;
      chips.forEach((c, i) => c.setAttribute("aria-pressed", String(REPORT_REASONS[i] === picked)));
      sync();
      text.focus();
    } }, t(`flag_${r}`)));
  const text = h("textarea", { class: "rep-note", rows: "3", maxlength: "500", placeholder: t("rep_note_ph"), "aria-label": t("rep_note_label") });
  text.value = note || "";
  const msg = h("p", { class: "rep-msg", role: "status" });
  const send = h("button", { type: "submit", class: "primary rep-send" }, t("rep_send"));
  const cancel = h("button", { type: "button", class: "link-button rep-cancel", onclick: closeReport }, t("rep_cancel"));
  const sync = () => { send.disabled = !picked && text.value.trim().length < 3; };
  text.addEventListener("input", sync);
  const box = h("form", { class: `report-box${into ? " inline" : ""}`, role: "dialog", "aria-label": t("rep_title") },
    h("div", { class: "rep-head" }, icon("flag"), h("strong", {}, t("rep_title")),
      h("button", { type: "button", class: "rep-x", "aria-label": t("rep_cancel"), onclick: closeReport }, icon("close"))),
    h("div", { class: "rep-chips", role: "group", "aria-label": t("rep_reason") }, chips),
    text, msg, h("div", { class: "rep-actions" }, cancel, send));
  box.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    send.disabled = true;
    msg.textContent = t("rep_sending");
    const body = { reason: picked || "other", note: text.value.trim() || null };
    try {
      const res = target.item_key
        ? await api("/api/flag", { item_key: target.item_key, ...body })
        : await api(`/api/chapters/${encodeURIComponent(target.stage)}/flag`, { section: target.section, ...body });
      msg.textContent = res.demo ? t("rep_demo") : t("rep_thanks");
      box.classList.add("sent");
      [...box.elements].forEach(el => { el.disabled = true; });
      onSent?.(res);
      setTimeout(() => { if (report?.box === box) closeReport(); }, 1600);
    } catch {
      msg.textContent = t("rep_failed");
      send.disabled = false;
    }
  });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeReport(); } });
  if (into) {
    into.replaceWith(box);
    report = { box, back: anchor, inline: into };
  } else {
    document.body.append(box);
    report = { box, back: anchor };
    if (anchor && window.matchMedia("(min-width: 641px)").matches) {
      const r = anchor.getBoundingClientRect();
      const width = Math.min(340, document.documentElement.clientWidth - 16);
      box.style.left = `${Math.max(8, Math.min(window.scrollX + r.right - width, window.scrollX + document.documentElement.clientWidth - width - 8))}px`;
      box.style.top = `${window.scrollY + r.bottom + 6}px`;
    } else {
      box.classList.add("sheet");
    }
  }
  sync();
  (picked || text.value ? text : chips[0]).focus({ preventScroll: !!into });
  return box;
}

document.addEventListener("mousedown", (e) => {
  if (report && !report.inline && !report.box.contains(e.target) && !report.back?.contains(e.target)) closeReport();
});

function flagButton(itemKey = null) {
  // itemKey: for a card with no state.card behind it (the learn card of a new word)
  const btn = h("button", { class: "flag", type: "button", title: t("flag_title"), "aria-label": t("flag_title"), "aria-haspopup": "dialog" }, icon("flag"));
  const sent = () => { btn.classList.add("sent"); btn.disabled = true; btn.title = t("flag_thanks"); btn.setAttribute("aria-label", t("flag_thanks")); };
  btn.addEventListener("click", () => {
    if (report?.back === btn) return closeReport();
    openReport(btn, { item_key: itemKey || state.card.data.item_key }, { onSent: sent });
  });
  return h("div", { class: "flag-wrap" }, btn);
}

const RENDERERS = {};

function renderLearn(card) {
  // Teach before testing (phase 5c): a word never seen is shown first, ungraded.
  const L = card.learn;
  state.card = null;
  state.learning = card.item_key;
  queueMicrotask(screenChanged);
  const go = h("button", { class: "primary", type: "button", id: "next", onclick: () => {
    state.session.learned.add(card.item_key);
    renderCard();
  } }, t("learn_go"));
  const example = L.example ? h("div", { class: "example" }, speakButton(L.example.el, true),
    h("div", {}, greekText(L.example.el, { tag: "p", cls: "el" }),
      tr(L.example) ? h("p", { class: "translation" }, tr(L.example)) : null)) : null;
  const body = h("article", { class: "card learn-card" },
    h("div", { class: "question" }, h("div", { class: "ask" }, t("learn_title")),
      h("div", { class: "prompt-row" }, greekText(L.el, { tag: "p", cls: "big-greek", tappable: false }), speakButton(L.say || L.el))),
    L.picture ? h("img", { class: "word-picture", src: L.picture, alt: "", width: "200", height: "200" }) : null,
    h("p", { class: "learn-meaning" }, meaningText(L.meaning, L.meaning_lang)),
    example ? h("div", { class: "learn-example" }, h("p", { class: "muted small" }, t("learn_example")), example) : null,
    h("div", { class: "actions" }, go));
  body.prepend(flagButton(card.item_key));  // a wrong meaning, picture or voice can be flagged before the test too
  fill(app, ...sessionFrame(body, t("segment_learn")));
  setTimeout(() => speak(L.say || L.el, 0.85), 200);
  go.focus();
}

function renderCard() {
  closePopover();
  const s = state.session;
  const card = s.cards[s.index];
  s.learned ||= new Set();
  if (card.learn && !state.mock && s.kind !== "check" && !s.learned.has(card.item_key)) return renderLearn(card);
  state.card = { data: card, answered: false, started: performance.now(), audioPlays: 0, lookups: 0, tf: [], picks: {} };
  state.learning = null;
  queueMicrotask(screenChanged);
  const body = (RENDERERS[card.type] || RENDERERS.mcq)(card);
  if (state.mock) {
    fill(app, ...mockFrame(body));
    mockRestore(card, body);
    return;
  }
  body.prepend(flagButton());
  fill(app, ...sessionFrame(body));
  if (s.index === 0 && (state.home?.stats?.answers_total ?? 0) < 10) {
    app.append(h("p", { class: "hint muted small" }, t("keys_hint")));
  }
  const first = app.querySelector("input.typed") || app.querySelector("article.card");
  if (first?.tagName === "ARTICLE") first.setAttribute("tabindex", "-1");
  first?.focus({ preventScroll: true });
}

function gapOrder(gaps) {
  // Gap names in reading order, as the server checks them (checking.gap_order): numbers first.
  return [...gaps].sort((a, b) => {
    const na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
    if (na && nb) return Number(a) - Number(b);
    return na ? -1 : nb ? 1 : a < b ? -1 : a > b ? 1 : 0;
  });
}

function readsAsGreek(text) {
  // An option the Greek voice can read: Greek letters, or only digits and signs (a time, a phone
  // number). A transliteration (ikóna) is not Greek: read by a Greek voice it is noise (flag 21).
  return /[Ͱ-Ͽἀ-῿]/.test(text) || !/[A-Za-zÀ-ɏ]/.test(text);
}

function optionList(options, greek, onPick) {
  const button = (text, i) => h("button", {
    class: greek ? "option el" : "option",
    type: "button",
    lang: greek ? "el" : null,
    "data-index": i,
    onclick: () => onPick(i),
  }, h("span", { class: "key", "aria-hidden": "true" }, String(i + 1)), text);
  // Greek options can be heard before answering (not in a mock exam, as in the real one). The speaker
  // is its own button in its own column beside the option, never inside it: a tap on it only plays,
  // and however long the option is, the grid keeps the two apart.
  if (!greek || state.mock || !canSpeak()) return h("div", { class: "options" }, options.map(button));
  return h("div", { class: "options with-speak" },
    options.map((text, i) => {
      const row = h("div", { class: "opt-row" }, button(text, i));
      row.append(h("button", {
        class: "speak opt-speak", type: "button", "data-index": i,
        title: t("listen_option", { n: i + 1 }), "aria-label": t("listen_option", { n: i + 1 }),
        onclick: (e) => { e.stopPropagation(); sayOption(text, row); },
      }));
      row.lastChild.innerHTML = SPEAKER_SVG;
      return row;
    }));
}

function sayOption(text, row) {
  // Plays one option, and marks its row while it plays (the next one, or any other sound, stops it).
  document.querySelectorAll(".opt-row.playing").forEach(r => r.classList.remove("playing"));
  if (!canSpeak()) return;
  stopSpeaking();
  if (state.card) state.card.audioPlays += 1;
  row.classList.add("playing");
  say(text, 0.9, "f", speakRun).finally(() => row.classList.remove("playing"));
}

function pictureOptions(urls, onPick) {
  // Four pictures to choose from; keys 1–4 work as for words.
  return h("div", { class: "options pictures" },
    urls.map((src, i) => h("button", { class: "option picture-option", type: "button", "data-index": i, onclick: () => onPick(i),
      "aria-label": String(i + 1) },
      h("span", { class: "key", "aria-hidden": "true" }, String(i + 1)), h("img", { src, alt: "", width: "160", height: "160" }))));
}

function rubricLine(rubric, ask) {
  // The rubric (Greek, translatable), then the item's question or situation in the UI language,
  // always visible: the question is never only in the hidden translation. The one exception is an
  // item that asks it in Greek too, at the learner's level (ask.el; the maintainer's wish of
  // 2026-12-02, flag 22): then the question is read in Greek, every word tappable, with the
  // learner's language one tap away under "Translate", as for the rubric (also in a mock: it is the
  // question, not an answer).
  const askText = ask ? tr(ask) : null;
  return [
    rubric?.el ? h("div", { class: "rubric" }, ...translatable(greekText(rubric.el, { cls: "el" }), tr(rubric), { rubric: true })) : null,
    ask?.el ? h("div", { class: "ask ask-el" }, ...translatable(greekText(ask.el, { tag: "p", cls: "el" }), askText, { rubric: true }))
      : askText ? h("p", { class: "ask" }, askText) : null,
  ];
}

function checkRow(onCheck) {
  const btn = h("button", { class: "primary", type: "button", disabled: true, onclick: onCheck }, state.mock ? t("mock_save") : t("check"));
  return [h("div", { class: "actions check-row" }, btn), btn];
}

// Listening: file audio first, then audio the coach pre-generated, then the browser voice.
function listenBlock(card) {
  const st = card.stimulus;
  if (!st || !(st.audio || st.tts)) return null;
  const limit = st.plays || 2;
  // In a mock, items that share one recording (one dialogue, several questions) share its plays.
  const playKey = st.audio ? `${st.audio}|${st.start || 0}` : card.item_key;
  let used = state.mock ? (state.mock.plays[playKey] || 0) : 0;
  let audio = null;
  const status = h("span", { class: "muted small" }, t("plays_left", { n: Math.max(0, limit - used) }));
  const play = h("button", { class: "primary listen", type: "button", disabled: used >= limit }, `▶ ${t("play")}`);
  const sources = [];
  if (st.audio) sources.push(`/packs/${encodeURIComponent(packOf(card.item_key))}/${st.audio.split("/").map(encodeURIComponent).join("/")}`);
  sources.push(`/audio-cache/${encodeURIComponent(packOf(card.item_key))}/${encodeURIComponent(idOf(card.item_key))}`);
  const start = st.start || 0;
  async function getAudio() {
    for (const src of sources) {
      try {
        const r = await fetch(src, { method: "HEAD" });
        if (r.ok) {
          const a = new Audio(src);
          // Only part of the file (one part of an exam recording): stop at `end`.
          if (st.end) a.addEventListener("timeupdate", () => { if (a.currentTime >= st.end) a.pause(); });
          return a;
        }
      } catch { /* try the next */ }
    }
    return null;
  }
  play.addEventListener("click", async () => {
    if (used >= limit && !state.card.answered) return;
    if (audio === null) audio = (await getAudio()) || false;
    if (audio) { audio.currentTime = start; audio.play(); state.card.audioPlays += 1; }
    else if (!speak(st.tts, 0.85)) { status.textContent = t("no_voice"); return; }
    used += 1;
    if (state.mock) state.mock.plays[playKey] = used;
    if (!state.card.answered) {
      status.textContent = t("plays_left", { n: Math.max(0, limit - used) });
      if (used >= limit) play.disabled = true;
    }
  });
  const transcript = st.tts ? h("div", { class: "transcript", hidden: true }, greekText(st.tts, { tag: "p", cls: "el" })) : null;
  state.card.revealTranscript = () => {
    play.disabled = false;
    status.textContent = "";
    if (transcript) transcript.hidden = false;
  };
  return h("div", { class: "listen-block" }, h("div", { class: "listen-row" }, play, status), transcript);
}

function scenePicture(url, alt) {
  // A scene of the story (docs/brand/CHARACTERS.md) above a task or a dialogue.
  return url ? h("figure", { class: "scene" }, h("img", { src: url, alt: alt || "", width: "512", height: "512", loading: "lazy" })) : null;
}

function scenePictures(urls) {
  // One scene, or two side by side labelled α and β (the exams' "describe and compare two photos").
  if (!urls?.length) return null;
  if (urls.length === 1) return scenePicture(urls[0]);
  return h("div", { class: "scene-pair" }, urls.map((u, i) => h("figure", { class: "scene" },
    h("img", { src: u, alt: "", width: "512", height: "512", loading: "lazy" }),
    h("figcaption", { lang: "el" }, ["α", "β"][i]))));
}

function stimulusBlock(card) {
  const pic = scenePictures(card.stimulus?.pictures);
  if (card.stimulus?.text) return [pic, h("div", { class: "notice" }, greekText(card.stimulus.text, { tag: "p" }))];
  return [pic, listenBlock(card)];
}

RENDERERS.vocab = (card) => {
  const dir = card.direction;
  const ask = { el_meaning: t("q_meaning"), meaning_el: t("q_greek"), audio_meaning: t("q_heard"), meaning_el_typed: t("q_type"),
    el_picture: t("q_picture") }[dir];
  let promptEl;
  if (dir === "el_meaning" || dir === "el_picture") promptEl = h("div", { class: "prompt-row" }, greekText(card.prompt, { tag: "p", cls: "big-greek", tappable: false }), speakButton(card.speak));
  else if (dir === "audio_meaning") {
    const b = h("button", { class: "primary listen big", type: "button", onclick: () => speak(card.speak, 0.8) }, `▶ ${t("play")}`);
    setTimeout(() => speak(card.speak, 0.8), 250);
    promptEl = h("div", { class: "prompt-row" }, b);
  } else promptEl = h("div", { class: "prompt-row" }, h("p", { class: "big-meaning" }, card.prompt));
  const question = h("div", { class: "question" }, h("div", { class: "ask" }, ask), promptEl);
  if (dir === "meaning_el_typed") {
    const { input, board } = greekInput(() => send());
    const [row, btn] = checkRow(() => send());
    btn.disabled = false;
    const send = () => { if (input.value.trim()) submit({ text: input.value }, { typed: input }); };
    return h("article", { class: "card" }, question, h("div", { class: "typed-wrap" }, input), board, row, h("div", { class: "slot" }));
  }
  const pick = (i) => submit({ choice: card.options[i] }, { pickedIndex: i });
  if (dir === "el_picture") {
    setTimeout(() => speak(card.speak, 0.85), 250);
    return h("article", { class: "card" }, question, pictureOptions(card.options, pick), h("div", { class: "slot" }));
  }
  if (dir === "meaning_el" && card.picture) question.append(h("img", { class: "word-picture small", src: card.picture, alt: "", width: "120", height: "120" }));
  return h("article", { class: "card" }, question, optionList(card.options, dir === "meaning_el", pick), h("div", { class: "slot" }));
};

RENDERERS.form = (card) => {
  const cue = card.cue || {};
  const cueLine = h("p", { class: "cue" },
    cue.lemma ? h("span", { class: "el cue-lemma", lang: "el" }, cue.lemma) : null,
    cue.tense ? h("span", { class: "chip" }, tenseName(cue.tense)) : null,
    cue.person ? h("span", { class: "chip" }, t(`person_${cue.person}`)) : null);
  const parts = card.text.split(/(\{\w+\})/);
  const inputs = {};
  const typed = [];
  const sentence = h("p", { class: "sentence el", lang: "el" });
  const send = () => {
    if (Object.values(inputs).some(i => !i.value.trim())) return;
    submit({ answers: Object.fromEntries(Object.entries(inputs).map(([g, i]) => [g, i.value])) }, { formInputs: inputs });
  };
  for (const part of parts) {
    const m = part.match(/^\{(\w+)\}$/);
    if (!m) { if (part) sentence.append(greekText(part)); continue; }
    const gap = m[1];
    if (card.options?.[gap]) {
      const slot = h("span", { class: "gap empty", "data-gap": gap }, "…");
      inputs[gap] = { value: "", el: slot };
      sentence.append(slot);
    } else {
      // Every typed gap types with the one keyboard under the sentence.
      const { input } = greekInput(send, t("type_form"), { keyboard: false });
      input.classList.add("inline");
      inputs[gap] = input;
      typed.push(input);
      sentence.append(input);
    }
  }
  const [row, btn] = checkRow(send);
  btn.disabled = false;
  const blocks = [rubricLine(card.rubric, card.ask), cueLine, ...translatable(sentence, tr(card.translation))];
  const gapWithOptions = Object.keys(card.options || {});
  if (gapWithOptions.length && gapWithOptions.length === Object.keys(inputs).length) {
    // The gaps are filled in order: the options of the first empty gap are shown (it is marked), and
    // the card is answered once the last one is filled. (Until 2026-11-30 only the first gap's options
    // were shown and only that gap was sent, so a card with two gaps ended in an error.)
    const holder = h("div", { class: "gap-options" });
    let at = 0;
    const show = () => {
      const gap = gapWithOptions[at];
      for (const [g, x] of Object.entries(inputs)) x.el.classList.toggle("active", g === gap && gapWithOptions.length > 1);
      holder.replaceChildren(optionList(card.options[gap], true, (i) => {
        inputs[gap].value = card.options[gap][i];
        inputs[gap].el.textContent = card.options[gap][i];
        inputs[gap].el.classList.remove("empty", "active");
        at += 1;
        if (at < gapWithOptions.length) return show();
        submit({ answers: Object.fromEntries(gapWithOptions.map(g => [g, inputs[g].value])) },
               { formInputs: inputs, pickedIndex: i });
      }));
    };
    show();
    blocks.push(holder);
  } else {
    blocks.push(typed.length ? sharedKeyboard(typed) : null, row);
  }
  return h("article", { class: "card" }, ...blocks, h("div", { class: "slot" }));
};

RENDERERS.mcq = (card) => {
  const prompt = greekText(card.prompt.el, { tag: "p", cls: "prompt-greek" });
  const question = h("div", { class: "question" }, ...translatable(prompt, tr(card.prompt)));
  const opts = optionList(card.options, card.options.every(readsAsGreek), (i) => submit({ choice: i }, { pickedIndex: i }));
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), stimulusBlock(card), question, opts, h("div", { class: "slot" }));
};

RENDERERS.true_false = (card) => {
  const [row, checkBtn] = checkRow(() => submit({ answers: state.card.tf }));
  const statements = card.statements.map((st, i) => {
    const choose = (value) => {
      if (state.card.answered) return;
      state.card.tf[i] = value;
      line.querySelectorAll(".tf button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.value === String(value))));
      checkBtn.disabled = card.statements.some((_, j) => typeof state.card.tf[j] !== "boolean");
    };
    const btn = (value, greek, key) => h("button", { type: "button", "data-value": String(value), "aria-pressed": "false", onclick: () => choose(value) },
      h("span", { lang: "el" }, greek), h("span", { class: "gloss" }, t(key)));
    const line = h("div", { class: "statement" },
      ...translatable(greekText(st.el, { tag: "p", cls: "el" }), tr(st)),
      h("div", { class: "tf" }, btn(true, "ΣΩΣΤΟ", "true"), btn(false, "ΛΑΘΟΣ", "false")));
    return line;
  });
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), stimulusBlock(card),
    h("div", { class: "statements" }, statements), row, h("div", { class: "slot" }));
};

RENDERERS.odd_word = (card) => {
  // Each line has one word too many: tap it. A word tapped again stays the choice; another word replaces it.
  const picks = state.card.odd = [];
  const [row, checkBtn] = checkRow(() => submit({ answers: card.lines.map((_, i) => picks[i]) }));
  const lines = card.lines.map((pieces, i) => {
    let n = 0;
    const words = pieces.map(pc => {
      if (!pc.w) return pc.t;
      const k = n++;
      return h("button", { type: "button", class: "odd-w", lang: "el", "data-k": k, "aria-pressed": "false",
        onclick: () => {
          if (state.card.answered) return;
          picks[i] = k;
          line.querySelectorAll(".odd-w").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.k) === k)));
          checkBtn.disabled = card.lines.some((_, j) => typeof picks[j] !== "number");
        } }, pc.t);
    });
    const line = h("div", { class: "statement odd-line" }, h("p", { class: "el", lang: "el" }, ...words));
    return line;
  });
  state.card.paintOdd = (answer, parts) => lines.forEach((line, i) => {
    line.querySelectorAll(".odd-w").forEach(b => {
      const k = Number(b.dataset.k);
      if (k === answer[i]) b.classList.add("right");
      else if (k === picks[i] && !parts[i]) b.classList.add("wrong");
    });
    line.append(h("span", { class: `mark ${parts[i] ? "good" : "bad"}`, "aria-hidden": "true" }, parts[i] ? "✓" : "✗"));
  });
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), stimulusBlock(card),
    ...translatable(h("div", { class: "statements" }, lines), tr(card.translation)), row, h("div", { class: "slot" }));
};

RENDERERS.match = (card) => {
  // Tap a left item, then the right item that goes with it. Tap a paired left item to undo.
  const picks = state.card.picks;
  let active = 0;
  const [row, checkBtn] = checkRow(() => submit({ answers: card.left.map((_, i) => picks[i]) }));
  const leftEls = card.left.map((text, i) => h("button", { class: "pick side-left el", type: "button", lang: "el", "data-i": i,
    onclick: () => { if (state.card.answered) return; if (picks[i] !== undefined) delete picks[i]; active = i; paint(); } },
    h("span", { class: "badge" }, String.fromCharCode(65 + i)), h("span", {}, text)));
  const rightEls = card.right.map((text, j) => h("button", { class: "pick side-right el", type: "button", lang: "el", "data-j": j,
    onclick: () => {
      if (state.card.answered) return;
      for (const [k, v] of Object.entries(picks)) if (v === j) delete picks[k];
      picks[active] = j;
      const next = card.left.findIndex((_, i) => picks[i] === undefined);
      active = next === -1 ? active : next;
      paint();
    } }, h("span", { class: "badge" }, ""), h("span", {}, text)));
  function paint() {
    leftEls.forEach((el, i) => el.classList.toggle("active", i === active && !state.card.answered));
    rightEls.forEach((el, j) => {
      const owner = Object.entries(picks).find(([, v]) => v === j);
      el.querySelector(".badge").textContent = owner ? String.fromCharCode(65 + Number(owner[0])) : "";
      el.classList.toggle("paired", !!owner);
    });
    leftEls.forEach((el, i) => el.classList.toggle("paired", picks[i] !== undefined));
    checkBtn.disabled = card.left.some((_, i) => picks[i] === undefined);
  }
  state.card.paintMatch = (answer, parts) => {
    leftEls.forEach((el, i) => {
      el.classList.add(parts[i] ? "right" : "wrong");
      if (!parts[i]) el.append(h("span", { class: "fix" }, `→ ${card.right[answer[i]]}`));
    });
  };
  paint();
  // The server shuffles the right column so that no pair sits on one row (`right_order`); a card made
  // before that is shown rotated by one, since most items are written pair by pair.
  const n = card.right.length;
  const order = Array.isArray(card.right_order) && card.right_order.length === n
    ? card.right_order : card.right.map((_, j) => (j + 1) % n);
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), stimulusBlock(card),
    card.prompt?.el ? greekText(card.prompt.el, { tag: "p", cls: "prompt-greek" }) : null,
    h("div", { class: "match" }, h("div", { class: "col" }, leftEls), h("div", { class: "col" }, order.map(j => rightEls[j]))),
    row, h("div", { class: "slot" }));
};

RENDERERS.gap_bank = (card) => {
  const fill = state.card.picks;
  let active = null;
  const gaps = {};
  const text = h("p", { class: "sentence el", lang: "el" });
  const [row, checkBtn] = checkRow(() => submit({ answers: Object.fromEntries(Object.keys(gaps).map(g => [g, fill[g]])) }));
  for (const part of card.text.split(/(\{\w+\})/)) {
    const m = part.match(/^\{(\w+)\}$/);
    if (!m) { if (part) text.append(greekText(part)); continue; }
    const g = m[1];
    gaps[g] = h("button", { class: "gap empty", type: "button", "data-gap": g, onclick: () => {
      if (state.card.answered) return;
      if (fill[g]) delete fill[g];
      active = g;
      paint();
    } }, `(${g})`);
    text.append(gaps[g]);
  }
  const chips = card.bank.map(word => h("button", { class: "chip-word el", type: "button", lang: "el", onclick: () => {
    if (state.card.answered) return;
    for (const [k, v] of Object.entries(fill)) if (v === word) delete fill[k];
    const target = active && !fill[active] ? active : Object.keys(gaps).find(g => !fill[g]);
    if (!target) return;
    fill[target] = word;
    active = Object.keys(gaps).find(g => !fill[g]) || null;
    paint();
  } }, word));
  function paint() {
    for (const [g, el] of Object.entries(gaps)) {
      el.textContent = fill[g] || `(${g})`;
      el.classList.toggle("empty", !fill[g]);
      el.classList.toggle("active", g === active);
    }
    chips.forEach(c => c.classList.toggle("used", Object.values(fill).includes(c.textContent)));
    checkBtn.disabled = Object.keys(gaps).some(g => !fill[g]);
  }
  state.card.paintGaps = (answer, parts) => {
    Object.keys(gaps).sort((a, b) => Number(a) - Number(b)).forEach((g, i) => {
      gaps[g].classList.add(parts[i] ? "right" : "wrong");
      if (!parts[i]) gaps[g].textContent = `${fill[g]} → ${answer[g]}`;
    });
  };
  active = Object.keys(gaps)[0];
  paint();
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), listenBlock(card),
    ...translatable(text, tr(card.translation)), h("div", { class: "bank" }, chips), row, h("div", { class: "slot" }));
};

RENDERERS.categorise = (card) => {
  const picks = state.card.picks;
  const [row, checkBtn] = checkRow(() => submit({ answers: card.items.map((_, i) => picks[i]) }));
  const rows = card.items.map((text, i) => {
    const buttons = card.categories.map((cat, c) => h("button", { type: "button", class: "cat", lang: "el", "aria-pressed": "false",
      onclick: () => {
        if (state.card.answered) return;
        picks[i] = c;
        buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === c)));
        checkBtn.disabled = card.items.some((_, j) => picks[j] === undefined);
      } }, cat));
    return h("div", { class: "cat-row", "data-i": i }, greekText(text, { tag: "p", cls: "el" }), h("div", { class: "cats" }, buttons));
  });
  state.card.paintCats = (answer, parts) => {
    rows.forEach((r, i) => {
      r.querySelectorAll(".cat").forEach((b, c) => {
        if (c === answer[i]) b.classList.add("right");
        else if (c === picks[i]) b.classList.add("wrong");
      });
    });
  };
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), stimulusBlock(card),
    card.prompt?.el ? greekText(card.prompt.el, { tag: "p", cls: "prompt-greek" }) : null,
    h("div", { class: "cat-list" }, rows), row, h("div", { class: "slot" }));
};

RENDERERS.table_fill = (card) => {
  // A table with typed cells (B1 comparison and note-taking). One Greek keyboard under the
  // table types into whichever cell has (or last had) the focus.
  const inputs = [];
  const send = () => {
    if (inputs.some(i => !i.value.trim())) return;
    submit({ answers: inputs.map(i => i.value) }, { tableInputs: inputs });
  };
  const [row, checkBtn] = checkRow(send);
  const refresh = () => { checkBtn.disabled = inputs.some(i => !i.value.trim()); };
  const head = h("tr", {}, h("th", {}), card.columns.map(c => h("th", { lang: "el" }, greekText(c))));
  const body = card.rows.map((label, i) => h("tr", {},
    h("th", { scope: "row", lang: "el" }, greekText(label)),
    card.columns.map((_, j) => {
      if (!card.cells[i][j]) return h("td", { class: "given el", lang: "el" }, card.given?.[i]?.[j] ?? "");
      const { input } = greekInput(() => {
        const next = inputs[inputs.indexOf(input) + 1];
        if (next) next.focus(); else send();
      }, `${label} · ${card.columns[j]}`, { keyboard: false });
      input.classList.add("cell-input");
      input.addEventListener("input", refresh);
      inputs.push(input);
      return h("td", {}, input);
    })));
  state.card.paintTable = (answer, parts) => {
    inputs.forEach((input, k) => {
      input.classList.add(parts[k] ? "right" : "wrong");
      if (!parts[k]) input.after(h("span", { class: "fix el", lang: "el" }, `→ ${answer[k]}`));
    });
    hint.remove();  // "type in each empty cell" has nothing left to say
  };
  const hint = h("p", { class: "muted small" }, t("table_hint"));
  return h("article", { class: "card" }, rubricLine(card.rubric, card.ask), stimulusBlock(card),
    card.prompt?.el ? greekText(card.prompt.el, { tag: "p", cls: "prompt-greek" }) : null,
    tableWrap(h("table", { class: "fill-table" }, h("thead", {}, head), h("tbody", {}, body))),
    hint, inputs.length ? sharedKeyboard(inputs) : null, row, h("div", { class: "slot" }));
};

function tableWrap(table) {
  // A table that may be wider than a phone scrolls sideways in its box; the edge it can still
  // scroll towards fades out, so a cut-off column reads as "there is more".
  const wrap = h("div", { class: "table-wrap" }, table);
  const fade = () => {
    const rest = wrap.scrollWidth - wrap.clientWidth;
    wrap.classList.toggle("more-right", rest - wrap.scrollLeft > 2);
    wrap.classList.toggle("more-left", rest > 2 && wrap.scrollLeft > 2);
  };
  wrap.addEventListener("scroll", fade, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(fade).observe(wrap);
  return wrap;
}

function countWords(text) {
  return text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
}

function openTaskPrompt(card) {
  const prompt = greekText(card.prompt.el, { tag: "p", cls: "prompt-greek" });
  return [scenePictures(card.stimulus?.pictures), h("div", { class: "question" }, ...translatable(prompt, tr(card.prompt)))];
}

function skipButton() {
  if (state.mock) return null;
  return h("button", { class: "link-button", type: "button", onclick: () => submit({ skipped: true }, { skipped: true }) },
    t("skip_today"));
}

RENDERERS.write = (card) => {
  const [lo, hi] = card.words;
  const { input, board } = greekInput(() => {}, t("write_label"), { multiline: true });
  const counter = h("p", { class: "muted small word-count" }, t("word_count", { n: 0, lo, hi }));
  const save = h("button", { class: "primary", type: "button", disabled: true,
    onclick: () => submit({ text: input.value }, { typed: input }) }, t(state.demo ? "demo_write_send" : "write_save"));
  if (state.mock) {
    // In a mock, the text is saved as a draft while it is written, so an interruption loses nothing.
    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (input.value.trim()) mockSave({ text: input.value }, { quiet: true }); }, 1500);
    });
  }
  input.addEventListener("input", () => {
    const n = countWords(input.value);
    counter.textContent = t("word_count", { n, lo, hi });
    counter.classList.toggle("ok", n >= lo && n <= hi);
    save.disabled = n === 0;
  });
  const convert = h("input", { type: "checkbox", checked: true, onchange: (e) => { input.convert = e.target.checked; } });
  const checklist = card.must_include?.length
    ? h("div", { class: "must" }, h("p", { class: "small" }, t("write_include")),
        h("ul", {}, card.must_include.map(m => h("li", {}, tr(m) || m.el || ""))))
    : null;
  return h("article", { class: "card write" }, rubricLine(card.rubric, card.ask), openTaskPrompt(card), checklist,
    h("div", { class: "typed-wrap" }, input), counter, board,
    h("label", { class: "small muted convert" }, convert, t("write_convert")),
    h("div", { class: "actions check-row" }, save, skipButton()), h("div", { class: "slot" }));
};

RENDERERS.speak = (card) => {
  const note = h("p", { class: "muted small" }, t("speak_hint", { seconds: card.seconds }));
  const player = h("audio", { controls: true, hidden: true });
  const recordBtn = h("button", { class: "primary", type: "button" }, `● ${t("speak_record")}`);
  const useBtn = h("button", { class: "primary", type: "button", hidden: true }, t("speak_use"));
  const aloud = h("button", { class: "secondary", type: "button", onclick: () => submit({ done: true }, {}) }, t("speak_aloud"));
  let recorder = null;
  let chunks = [];
  let blob = null;
  let timer = null;
  const stop = () => { if (recorder && recorder.state === "recording") recorder.stop(); };
  recordBtn.addEventListener("click", async () => {
    if (recorder && recorder.state === "recording") return stop();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      note.textContent = t("speak_no_mic");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      note.textContent = t("speak_no_mic");
      return;
    }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg", "audio/mp4"].find(x => MediaRecorder.isTypeSupported(x));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : {});
    chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      clearTimeout(timer);
      stream.getTracks().forEach(tr => tr.stop());
      blob = new Blob(chunks, { type: (recorder.mimeType || "audio/webm").split(";")[0] });
      player.src = URL.createObjectURL(blob);
      player.hidden = false;
      useBtn.hidden = false;
      recordBtn.textContent = `● ${t("speak_again")}`;
      note.textContent = t("speak_listen_back");
    };
    recorder.start();
    recordBtn.textContent = `■ ${t("speak_stop")}`;
    note.textContent = t("speak_recording");
    timer = setTimeout(stop, card.seconds * 2000);
  });
  useBtn.addEventListener("click", async () => {
    if (!blob) return;
    useBtn.disabled = true;
    try {
      const res = await fetch("/api/recording", { method: "POST", headers: { "Content-Type": blob.type || "audio/webm" }, body: blob });
      if (!res.ok) throw new Error(String(res.status));
      const { recording } = await res.json();
      submit({ recording }, {});
    } catch { useBtn.disabled = false; note.textContent = t("error"); }
  });
  const useful = card.useful?.length
    ? h("div", { class: "useful" }, h("p", { class: "small" }, t("speak_useful")),
        h("ul", {}, card.useful.map(u => h("li", {}, greekText(u, { cls: "el" })))))
    : null;
  if (state.demo) {  // the demo keeps no recordings: say it aloud instead
    recordBtn.hidden = true;
    note.textContent = t("demo_no_record");
  }
  return h("article", { class: "card speak-card" }, rubricLine(card.rubric, card.ask), openTaskPrompt(card), useful, note,
    h("div", { class: "actions" }, recordBtn, useBtn), player,
    h("div", { class: "actions check-row" }, aloud, skipButton()), h("div", { class: "slot" }));
};

function openTaskFeedback(card, result, ui) {
  // Writing and speaking are not marked by the app: the coach marks them later.
  const parts = [];
  if (ui.skipped) {
    parts.push(h("p", {}, t("skipped_line")));
  } else if (card.type === "write") {
    parts.push(h("p", { class: "verdict" }, t(result.demo ? "demo_write_done" : "write_saved")),
      h("p", {}, t(result.demo ? "demo_open_task" : "write_saved_line")));
  } else {
    parts.push(h("p", { class: "verdict" }, t("speak_done")));
    if (result.submission_id) parts.push(h("p", {}, t("speak_saved_line")));
    if (result.demo) parts.push(h("p", { class: "small muted" }, t("demo_open_task")));
    if (card.model?.el) {
      parts.push(h("p", { class: "small" }, t("speak_model")),
        h("div", { class: "example" }, speakButton(card.model.el, true),
          h("div", {}, greekText(card.model.el, { tag: "p", cls: "el" }),
            tr(card.model) ? h("p", { class: "translation" }, tr(card.model)) : null)));
    }
  }
  return parts;
}

async function submit(response, ui = {}) {
  const c = state.card;
  if (state.mock) return mockSave(response, ui);
  if (!c || c.answered) return;
  c.answered = true;
  closePopover();
  cardRoot().querySelectorAll(".option, .tf button, .check-row button, .typed, .keyboard .k, .speak-card .actions button")
    .forEach(b => { b.disabled = true; });
  if (state.round && !state.session.session_id) {
    try { await roundOpen(); } catch {
      c.answered = false;
      renderRoundCard({ focus: false });
      state.round.box.append(h("p", { class: "small bad-text", role: "alert" }, t("pr_round_failed")));
      return;
    }
  }
  let result;
  try {
    result = await api("/api/attempt", {
      session_id: state.session.session_id,
      item_key: c.data.item_key,
      card: c.data,
      response,
      latency_ms: Math.round(performance.now() - c.started),
      audio_plays: c.audioPlays,
      lookups: c.lookups,
    });
  } catch { return showError(); }
  state.lastAnswer = { item_key: c.data.item_key, given: response, correct: result.correct, expected: result.answer };
  if (state.round) state.round.results.push({ card: c.data, correct: result.correct, answer: result.answer, revealed: !!ui.revealed });
  showFeedback(result, ui);
  screenChanged();
}

function showFeedback(result, ui) {
  const card = state.card.data;
  const slot = cardRoot().querySelector(".slot");
  const parts = [];
  if (state.card.revealTranscript) state.card.revealTranscript();
  // Once answered, the on-screen keys have nothing left to type into.
  cardRoot().querySelectorAll(".keyboard").forEach(k => k.remove());
  cardRoot().querySelectorAll(".pr-reveal").forEach(k => k.remove());  // Practise's "Show answer" is spent

  if (card.type === "write" || card.type === "speak") {
    cardRoot().querySelector(".check-row")?.remove();
    const last = state.session.index >= state.session.cards.length - 1;
    const next = nextButton(last);
    slot.replaceChildren(h("div", { class: "feedback neutral", role: "status" }, ...openTaskFeedback(card, result, ui)),
      h("div", { class: "actions" }, next));
    next.focus();
    return;
  }

  if (card.type === "vocab" && card.direction === "meaning_el_typed") {
    ui.typed?.classList.add(result.correct ? "right" : "wrong");
    if (!result.correct) parts.push(h("p", {}, t("answer_is", { answer: result.answer })));
    parts.push(h("div", { class: "example" }, speakButton(result.answer, true), greekText(result.answer, { cls: "el" })));
  } else if (card.type === "vocab" || card.type === "mcq") {
    const buttons = [...cardRoot().querySelectorAll(".option")];
    const rightIndex = card.type === "mcq" ? result.answer : card.options.indexOf(result.answer);
    buttons.forEach((b, i) => {
      if (i === rightIndex) b.classList.add("right");
      else if (i === ui.pickedIndex) b.classList.add("wrong");
    });
    if (!result.correct) {
      const answerText = card.type === "mcq" ? card.options[result.answer]
        : card.direction === "el_picture" ? card.meaning : result.answer;
      parts.push(h("p", {}, t("answer_is", { answer: answerText })));
    }
    if (card.type === "vocab" && card.picture && card.direction !== "el_picture") {
      parts.push(h("img", { class: "word-picture small", src: card.picture, alt: "", width: "120", height: "120" }));
    }
    if (card.type === "vocab" && card.direction !== "el_meaning") {
      parts.push(h("div", { class: "example" }, speakButton(card.speak, true), greekText(card.el || card.speak, { cls: "el" })));
    }
  } else if (card.type === "form") {
    // Each gap by its own result, in the server's gap order (flags 23-24: with one gap right and one
    // wrong, both were drawn wrong).
    const order = gapOrder(Object.keys(ui.formInputs || result.answer || {}));
    order.forEach((g, i) => {
      const input = ui.formInputs?.[g];  // none when the answer was shown ("Show answer")
      if (input) (input.el || input).classList.add(result.parts[i] ? "right" : "wrong");
    });
    cardRoot().querySelectorAll(".option").forEach((b, i) => {
      const text = b.lastChild.textContent;
      if (Object.values(result.answer).includes(text)) b.classList.add("right");
      else if (i === ui.pickedIndex) b.classList.add("wrong");
    });
    // With several gaps, the right forms of the gaps that were wrong.
    const right = (order.length > 1 ? order.filter((g, i) => !result.parts[i]) : order).map(g => result.answer[g]).join(", ");
    parts.push(h("div", { class: "example" }, speakButton(card.text.replace(/\{(\w+)\}/g, (_, g) => result.answer[g]), true),
      greekText(card.text.replace(/\{(\w+)\}/g, (_, g) => result.answer[g]), { tag: "p", cls: "el" })));
    if (!result.correct) parts.push(h("p", {}, t("answer_is", { answer: right })));
    if (order.length > 1) parts.push(h("p", {}, t("parts_score", { right: result.parts.filter(Boolean).length, total: result.parts.length })));
  } else if (card.type === "true_false") {
    cardRoot().querySelectorAll(".statement").forEach((row, i) => {
      const right = result.answer[i];
      row.querySelectorAll(".tf button").forEach(b => {
        const value = b.dataset.value === "true";
        if (value === right) b.classList.add("right");
        else if (value === state.card.tf[i]) b.classList.add("wrong");
      });
      const ok = result.parts[i];
      row.querySelector(".tf").append(h("span", { class: `mark ${ok ? "good" : "bad"}`, "aria-hidden": "true" }, ok ? "✓" : "✗"));
    });
    parts.push(h("p", {}, t("parts_score", { right: result.parts.filter(Boolean).length, total: result.parts.length })));
  } else {
    if (card.type === "match") state.card.paintMatch(result.answer, result.parts);
    if (card.type === "gap_bank") state.card.paintGaps(result.answer, result.parts);
    if (card.type === "categorise") state.card.paintCats(result.answer, result.parts);
    if (card.type === "table_fill") state.card.paintTable(result.answer, result.parts);
    if (card.type === "odd_word") state.card.paintOdd(result.answer, result.parts);
    parts.push(h("p", {}, t("parts_score", { right: result.parts.filter(Boolean).length, total: result.parts.length })));
  }
  cardRoot().querySelector(".check-row")?.remove();

  if (result.accent_note) parts.push(h("p", { class: "accent-note" }, t("accent_note", { word: result.accent_note })));
  if (result.example) {
    parts.push(h("div", { class: "example" },
      speakButton(result.example.el, true),
      h("div", {},
        greekText(result.example.el, { tag: "p", cls: "el" }),
        tr(result.example) ? h("p", { class: "translation" }, tr(result.example)) : null)));
  }
  if (result.translation && tr(result.translation)) parts.push(h("p", { class: "translation" }, tr(result.translation)));
  const explain = tr(result.explain);
  if (explain) parts.push(h("p", { class: "muted" }, explain));
  if (!result.correct && result.next_due) parts.push(h("p", { class: "muted small" }, t("comes_back")));

  const last = state.session.index >= state.session.cards.length - 1;
  const next = nextButton(last);
  slot.replaceChildren(
    h("div", { class: `feedback ${result.correct ? "good" : "bad"}`, role: "status" },
      h("p", { class: "verdict" }, result.correct ? (result.accent_note ? t("right_accent") : t("right")) : ui.revealed ? t("pr_revealed") : t("wrong")), ...parts),
    h("div", { class: "actions" }, next));
  next.focus();
}

function nextButton(last) {
  // In a chapter's "try it" block the button stays inside the chapter; in Practise's quick round, inside the round.
  if (state.round) {
    return h("button", { class: "primary", type: "button", id: "next", onclick: roundNext }, last ? t("pr_see_score") : t("next"));
  }
  if (state.inline) {
    return h("button", { class: "primary", type: "button", id: "next", onclick: inlineNext }, last ? t("ch_check_back") : t("next"));
  }
  return h("button", { class: "primary", type: "button", id: "next", onclick: nextCard }, last ? t("finish") : t("next"));
}

function nextCard() {
  const s = state.session;
  if (!s) return;
  if (s.index >= s.cards.length - 1) return finishSession();
  s.index += 1;
  renderCard();
}

async function finishSession() {
  const s = state.session;
  if (!s) return go("home");
  state.session = null;
  state.card = null;
  closePopover();
  let sum;
  try {
    sum = await api(`/api/session/${s.session_id}/end`, {});
  } catch { return showError(); }
  renderSummary(sum);
}

function renderSummary(sum) {
  const lines = [];
  if (sum.check) {
    lines.push(h("p", { class: sum.check.passed ? "line good-line" : "line" },
      t(sum.check.passed ? "check_passed" : "check_failed", { pct: Math.round(sum.check.score * 100), need: Math.round(sum.check.needed * 100) })));
  }
  if (sum.written) lines.push(h("p", { class: "line" }, t("summary_written")));
  if (!sum.done && !sum.written) {
    lines.push(h("p", { class: "line" }, t("summary_none")));
  } else if (!sum.done) {
    /* only writing or speaking this time */
  } else {
    lines.push(h("p", { class: "line" }, t(sum.done === 1 ? "summary_line_one" : "summary_line",
      { done: sum.done, right: sum.right, minutes: Math.max(1, Math.round(sum.minutes)) })));
    for (const [area, v] of Object.entries(sum.by_area)) {
      lines.push(h("p", { class: "muted" }, t("summary_area", { area: areaName(area), right: v.right, done: v.done })));
    }
    if (sum.right === sum.done) lines.push(h("p", {}, t("summary_perfect")));
  }
  if (sum.left) lines.push(h("p", { class: "muted" }, t("summary_left", { n: sum.left })));
  lines.push(h("p", {}, t("summary_tomorrow", { n: sum.due_tomorrow })));
  const missed = sum.missed?.length
    ? [h("h2", {}, t("summary_missed")),
       h("ul", {}, sum.missed.map(w => h("li", {}, greekText(w.el, { cls: "el" }), speakButton(w.say || w.el, true), h("span", { class: "muted" }, w.meaning))))]
    : [];
  const done = h("button", { class: "primary", type: "button", onclick: () => go("home") }, t("done"));
  const head = lines.shift();
  const total = sum.done + (sum.left || 0);
  const rope = sum.done && total ? h("div", { class: "today-rope" },
    h("span", { class: "small muted" }, t("summary_rope")), ropeBar(sum.done, total),
    h("span", { class: "small muted" }, t("summary_rope_line", { done: sum.done, total }))) : null;
  fill(app, 
    ...appBar(null),
    h("section", { class: "summary done-day" },
      h("div", { class: "done-head" }, donkey("resting", 76), h("div", {}, h("h1", {}, t("summary_title")), head)),
      rope,
      ...lines,
      ...missed,
      h("div", { class: "actions" },
        done,
        h("button", { class: "secondary", type: "button", onclick: () => startSession(sum.left ? "daily" : "extra") },
          sum.left ? t("continue_daily", { left: sum.left }) : t("more5")))));
  done.focus();
}

// ---------- writing and speaking, with the coach's feedback ----------

function wordDiff(before, after) {
  // Word-level longest common subsequence: which words of each text the other one lacks.
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  const key = (w) => w.toLowerCase().replace(/[.,;:!?«»"'()·]/g, "");
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    L[i][j] = key(a[i]) === key(b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const keepA = new Set(), keepB = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (key(a[i]) === key(b[j])) { keepA.add(i); keepB.add(j); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  const render = (tokens, keep, cls) => h("p", { class: "el diff", lang: "el" },
    tokens.map((tok, i) => /^\s+$/.test(tok) ? tok : keep.has(i) ? tok : h("mark", { class: cls }, tok)));
  return [render(a, keepA, "del"), render(b, keepB, "ins")];
}

function topbarBack(onBack) {
  return h("header", { class: "topbar" }, wordmark(),
    h("button", { class: "link-button", type: "button", onclick: onBack }, t("back")));
}

async function renderWriting() {
  closePopover();
  let res;
  try { res = await api("/api/submissions"); } catch { return showError(); }
  const rows = res.submissions.map(s => h("li", {},
    h("button", { class: "sub-row", type: "button", onclick: () => go("submission", s.id) },
      h("span", { class: "muted small" }, `${fmtDate(s.ts)} · ${t(s.kind === "speaking" ? "kind_speaking" : "kind_writing")}`),
      h("span", { class: "el", lang: "el" }, (s.prompt?.el || "").slice(0, 90) + ((s.prompt?.el || "").length > 90 ? "…" : "")),
      h("span", { class: `badge ${s.status}` }, s.status === "marked" ? t("status_marked") : t("status_waiting")))));
  const waiting = res.submissions.filter(s => s.status !== "marked").length;
  const markNow = waiting && !state.demo ? h("p", {}, h("button", { class: "secondary small-btn", type: "button",
    onclick: () => window.oknos.openAction?.("mark", null) }, icon("coach"), t("wr_mark_now", { n: waiting }))) : null;
  fill(app, ...appBar(null),
    h("section", { class: "summary writing" }, h("h1", {}, t("your_writing")), markNow,
      rows.length ? h("ul", { class: "sub-list" }, rows) : h("p", { class: "muted" }, t("no_writing"))));
}

async function renderSubmission(id) {
  closePopover();
  let s;
  try { s = await api(`/api/submissions/${id}`); } catch { return showError(); }
  const fb = s.feedback;
  const blocks = [h("h1", {}, t(s.kind === "speaking" ? "kind_speaking" : "kind_writing")),
    h("p", { class: "muted small" }, fmtDate(s.ts) + (s.word_count ? ` · ${t("words_n", { n: s.word_count })}` : "")),
    s.prompt?.el ? h("div", { class: "rubric" }, ...translatable(greekText(s.prompt.el, { tag: "p", cls: "el" }), tr(s.prompt))) : null];
  if (!fb) blocks.push(h("p", { class: "coach-note" }, t("feedback_waiting")));
  if (fb?.summary) blocks.push(h("div", { class: "coach-note" }, h("p", {}, fb.summary)));
  if (fb?.score && fb.score.points != null) {
    const sc = fb.score;
    blocks.push(h("div", { class: "score" },
      h("p", { class: "score-line" }, t("score_line", { points: sc.points, out_of: sc.out_of ?? "?", exam: sc.exam === "b1-keg" ? "B1" : sc.exam === "b2-keg" ? "B2" : sc.exam === "a2ltr" ? "A2" : (sc.exam || "") })),
      sc.criteria?.length ? h("table", { class: "criteria" }, sc.criteria.map(c => h("tr", {},
        h("td", {}, c.name), h("td", { class: "num" }, c.points != null ? `${c.points}/${c.out_of ?? "?"}` : ""),
        h("td", { class: "muted small" }, c.comment || "")))) : null,
      h("p", { class: "muted small" }, t(sc.unverified ? "score_estimate_unverified" : "score_estimate"))));
  }
  if (s.kind === "writing") {
    if (fb?.corrected) {
      const [orig, corr] = wordDiff(s.text || "", fb.corrected);
      blocks.push(h("div", { class: "side-by-side" },
        h("div", {}, h("h2", {}, t("you_wrote")), orig),
        h("div", {}, h("h2", {}, t("corrected")), corr, speakButton(fb.corrected, true))));
    } else {
      blocks.push(h("h2", {}, t("you_wrote")), h("p", { class: "el diff", lang: "el" }, s.text || ""));
    }
  } else {
    if (s.recording) blocks.push(h("audio", { controls: true, src: s.recording }));
    const heard = fb?.heard ?? s.transcript;
    if (heard != null) blocks.push(h("h2", {}, t("heard")), h("p", { class: "el diff", lang: "el" }, heard || "…"));
    if (fb?.corrected) blocks.push(h("h2", {}, t("better")), h("div", { class: "example" }, speakButton(fb.corrected, true), greekText(fb.corrected, { tag: "p", cls: "el" })));
    if (s.model?.el) blocks.push(h("h2", {}, t("speak_model")), h("div", { class: "example" }, speakButton(s.model.el, true), greekText(s.model.el, { tag: "p", cls: "el" })));
  }
  if (fb?.errors?.length) {
    blocks.push(h("h2", {}, t("errors_title")), h("ol", { class: "errors" }, fb.errors.map(e => h("li", {},
      h("p", {}, h("del", { class: "el", lang: "el" }, e.original), " → ", h("strong", { class: "el", lang: "el" }, e.fix)),
      h("p", { class: "muted" }, e.why)))));
  }
  if (fb?.exercises?.length) {
    blocks.push(h("div", { class: "actions" }, h("button", { class: "secondary", type: "button",
      onclick: () => startSession("practice", fb.exercises) }, t("practise_these", { n: fb.exercises.length }))));
  }
  fill(app, ...appBar(null), crumb("writing", t("your_writing")), h("section", { class: "summary writing" }, ...blocks));
}


// ---------- the course: where you are, what you know, what you choose (phase 5b) ----------

const STATUS_KEYS = { new: "st_new", learning: "st_learning", secure: "st_secure", known: "st_known" };

function stageName(st) {
  return tr(st.title) || st.id;
}

function ringLabel(title, position) {
  // The lesson's number inside its ring, unless the title already carries one ("Ders 1"):
  // a book's own numbering need not match the position, which counts the intro too.
  return /\d/.test(title || "") ? "" : String(position);
}

function progressBar(done, total, cls = "") {
  return ropeBar(done, total, cls);
}

function wordStrip(words) {
  // Words with their pictures (phase 9); a word without one gets a plain Greek tile.
  return h("div", { class: "word-strip" }, words.map(w => h("figure", { class: "nw", title: w.meaning || "" },
    w.picture ? h("img", { src: w.picture, alt: w.meaning || "", width: "120", height: "120" })
              : h("span", { class: "nw-plain" }, w.meaning || ""),
    h("figcaption", { lang: "el" }, w.el))));
}

function lessonTile(cur, words) {
  // The current lesson: its ring and rope, how far it is, its own words, what to do with it.
  if (!cur) return null;
  const st = cur.current;
  const actions = [];
  if (st.chapter) {
    actions.push(h("button", { class: "secondary small-btn", type: "button", onclick: () => go("lesson", st.id) },
      icon("book"), st.chapter.read ? t("ch_reread_short") : t("ch_read_min", { minutes: st.chapter.minutes })));
  }
  if (!st.chapter || st.chapter.read) {
    actions.push(h("button", { class: "secondary small-btn", type: "button",
      onclick: () => startSession("choose", [], { what: "all", stage: st.id, minutes: 10 }) }, t("stage_practise")));
  }
  return h("section", { class: "home-block lesson-tile" },
    h("p", { class: "eyebrow" }, t("home_lesson", { n: cur.stages_done + 1, total: cur.stages_total })),
    h("button", { class: "lesson-head", type: "button", onclick: () => go("stage", st.id) },
      ropeRing(st.core ? st.learned / st.core : 0, ringLabel(stageName(st), cur.stages_done + 1), 64),
      h("span", {}, h("strong", { class: "lesson-name" }, stageName(st)),
        st.theme ? h("span", { class: "muted lesson-theme" }, tr(st.theme)) : null)),
    progressBar(st.learned, st.core),
    h("p", { class: "small muted" }, [st.core ? t("stage_secure", { n: st.learned, total: st.core }) : t("stage_nothing"),
      st.chapter?.read ? ` · ✓ ${t("ch_was_read")}` : ""].join("")),
    words?.lesson?.length ? [h("p", { class: "eyebrow strip-head" }, t("home_in_lesson")), wordStrip(words.lesson)] : null,
    cur.next ? h("p", { class: "small muted" }, t("stage_next", { name: stageName(cur.next) })) : null,
    h("div", { class: "row-btn" }, actions));
}

const LEVEL_NAMES = { A1: "lvl_a1", A2: "lvl_a2", B1: "lvl_b1", B2: "lvl_b2" };

// ---------- the course navigator: every course → its levels → its lessons (2026-12-12, the UI redesign §1) ----------
// One tree shared by the Book and the Podcast screens. Every course and level is a native <details>, kept
// open or shut per browser; a course other than the active one loads when it is opened, read-only
// (GET /api/courses/<id>), and only "Study this course" changes which one drives the daily sessions.
// A lesson is the pair (course, stage): the same stage id may live in two courses (b1-bridge).

const NAV_OPEN_KEY = "oknos-nav-open";

function navOpenStore() {
  try { return JSON.parse(localStorage.getItem(NAV_OPEN_KEY) || "{}") || {}; } catch { return {}; }
}

function navOpenSave(key, open) {
  const all = navOpenStore();
  all[key] = open;
  try { localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(all)); } catch { /* this page only */ }
}

function courseShort(course) {
  // "The Oknos book: Greek from A1 to B1" → "The Oknos book"; the part after the colon is its subtitle.
  const full = tr(course.title) || course.id;
  const i = full.indexOf(":");
  return i > 0 ? full.slice(0, i) : full;
}

function courseLevels(levels) {
  return !levels?.length ? "" : levels.length === 1 ? levels[0] : `${levels[0]}–${levels[levels.length - 1]}`;
}

function levelName(level, single) {
  // A course of one level (Oknos B1) names it as that course's level; the book's last B1 lesson is the bridge.
  const own = single ? `lvl_${level.toLowerCase()}_course` : null;
  return `${level} · ${own && own in state.strings ? t(own) : t(LEVEL_NAMES[level] || "lvl_other")}`;
}

function lessonArg(cid, stage) {
  return `${cid}/${stage}`;
}

function parseLessonArg(arg) {
  // "oknos-b1/b1-03" → {cid, stage}; a bare stage id is a lesson of the active course (older links).
  if (!arg) return null;
  const i = arg.indexOf("/");
  return i > 0 ? { cid: arg.slice(0, i), stage: arg.slice(i + 1) } : { cid: null, stage: arg };
}

function lessonRing(st, i, size = 40) {
  const frac = st.state === "done" ? 1 : st.core && st.state !== "locked" ? st.share : 0;
  return ropeRing(frac, st.state === "done" ? "✓" : ringLabel(stageName(st), i + 1), size);
}

function courseNavigator({ cat, loader, selected, rowLine, levelLine, onSelect, label, rowLead = (c, st, i) => lessonRing(st, i) }) {
  // The tree. `loader(cid)` gives a course's summary (a promise); `rowLine(course, st)` the quiet line
  // under a lesson; `levelLine(course, stages)` the count beside a level; `onSelect(cid, stage, how)`.
  const stored = navOpenStore();
  const bodies = new Map();  // cid -> the <details> of that course
  const nav = h("nav", { class: "cn-tree", "aria-labelledby": "cn-tree-title" });
  const isOpen = (key, fallback) => (key in stored ? !!stored[key] : fallback);
  const remember = (el, key) => el.addEventListener("toggle", () => navOpenSave(key, el.open));

  const fillCourse = async (c, box) => {
    box.replaceChildren(h("p", { class: "small muted cn-wait" }, t("loading")));
    let data;
    try { data = await loader(c.id); } catch {
      box.replaceChildren(h("div", { class: "cn-failed" }, h("p", { class: "small" }, t("cn_load_failed")),
        h("button", { type: "button", class: "secondary small-btn", onclick: () => fillCourse(c, box) }, t("cn_retry"))));
      return;
    }
    const groups = [];
    data.stages.forEach((st, i) => {
      let g = groups.find(x => x.level === st.level);
      if (!g) groups.push(g = { level: st.level, items: [] });
      g.items.push([st, i]);
    });
    const single = groups.length === 1;
    box.replaceChildren(...groups.map(g => {
      const key = `l:${c.id}:${g.level}`;
      const holds = selected && selected.cid === c.id && g.items.some(([s]) => s.id === selected.stage);
      const count = h("span", { class: "small muted cn-level-count" }, levelLine(c, g.items.map(([s]) => s)));
      count.recount = () => { count.textContent = levelLine(c, g.items.map(([s]) => s)); };  // after a change shown in the rows
      const lv = h("details", { class: "cn-level", "data-key": key },
        h("summary", {}, icon("down"), h("span", { class: "cn-level-name" }, levelName(g.level, single)), count),
        h("ol", { class: "cn-lessons" }, g.items.map(([st, i]) => {
          const here = !!selected && selected.cid === c.id && selected.stage === st.id;
          const row = h("button", { type: "button", class: `cn-row ${st.state}`, "data-cid": c.id, "data-stage": st.id,
            "aria-current": here ? "true" : null, onclick: () => onSelect(c.id, st.id, "row") },
            rowLead(c, st, i),
            h("span", { class: "cn-row-text" }, h("span", { class: "cn-row-title" }, stageName(st)),
              h("span", { class: "cn-row-sub" }, rowLine(c, st, data))));
          return h("li", {}, row);
        })));
      lv.open = holds || isOpen(key, false);
      remember(lv, key);
      return lv;
    }));
  };

  const courses = cat.courses.map(c => {
    const key = `c:${c.id}`;
    const box = h("div", { class: "cn-course-body" });
    const sub = [courseLevels(c.levels), c.active ? t("cn_active") : null].filter(Boolean).join(" · ");
    const el = h("details", { class: `cn-course${c.active ? " active" : ""}`, "data-key": key, "data-cid": c.id },
      h("summary", { title: tr(c.title) }, icon("down"),
        h("span", { class: "cn-course-name" }, h("strong", {}, courseShort(c)), h("span", { class: "small muted" }, sub)),
        h("span", { class: "small muted cn-count" }, t("cn_lessons", { n: c.stages }))),
      box);
    let loaded = false;
    const load = () => { if (el.open && !loaded) { loaded = true; fillCourse(c, box); } };
    el.addEventListener("toggle", load);
    el.open = (selected && selected.cid === c.id) || isOpen(key, c.active);
    remember(el, key);
    bodies.set(c.id, el);
    queueMicrotask(load);
    return el;
  });

  const collapse = h("button", { type: "button", class: "link-button cn-collapse", onclick: () => {
    for (const d of nav.querySelectorAll("details")) { d.open = false; navOpenSave(d.dataset.key, false); }
  } }, t("cn_collapse_all"));
  const back = cat.active ? h("button", { type: "button", class: "secondary small-btn cn-back",
    onclick: () => onSelect(cat.active, null, "back") }, icon("target"), t("cn_back_current")) : null;
  nav.append(h("div", { class: "cn-tree-head" }, h("h2", { id: "cn-tree-title", tabindex: "-1" }, label || t("bk_courses")), collapse),
    back, h("div", { class: "cn-courses" }, courses));
  return nav;
}

function navReveal(nav, cid, stage) {
  // Open a lesson's course and level (they load first if need be), mark it, and return its row.
  const course = nav.querySelector(`details.cn-course[data-cid="${CSS.escape(cid)}"]`);
  if (!course) return Promise.resolve(null);
  if (!course.open) course.open = true;
  return new Promise(resolve => {
    let tries = 0;
    const look = () => {
      const row = course.querySelector(`.cn-row[data-stage="${CSS.escape(stage)}"]`);
      if (row || tries++ > 100 || course.querySelector(".cn-failed")) {
        for (const r of nav.querySelectorAll(".cn-row[aria-current]")) r.removeAttribute("aria-current");
        if (row) {
          row.setAttribute("aria-current", "true");
          const lv = row.closest("details.cn-level");
          if (lv && !lv.open) lv.open = true;
        }
        return resolve(row);
      }
      setTimeout(look, 50);
    };
    look();
  });
}

function setScreenArg(name, arg) {
  // The screen's own URL follows what is selected, without a new history entry: Back still leaves the screen.
  history.replaceState({ name, arg }, "", urlFor(name, arg));
  state.route = { name, arg };
}

// ---------- the Book screen ----------

async function switchCourse(id, then = null) {
  // Only profile.curriculum changes: answers are kept per item and chapter reads per course.
  try { await api("/api/settings", { changes: { curriculum: id } }); } catch { return showError(); }
  return go("book", then, { replace: true });
}

async function podIndex() {
  // The chapter episodes by lesson: (course, stage) → the best episode (the learner's explanation language
  // first, then the newest), with the other editions. The server names an episode's course when its
  // script did not and only one course has that stage. Empty on any error.
  let data;
  try { data = await api("/api/podcasts"); } catch { return { lesson: () => null, data: { episodes: [], listens: {} } }; }
  const best = new Map();
  for (const e of data.episodes || []) {  // newest first from the server
    if (e.kind !== "chapter" || !e.stage || !e.curriculum) continue;
    const key = lessonArg(e.curriculum, e.stage);
    const had = best.get(key);
    if (!had) best.set(key, { ep: e, editions: [e] });
    else {
      had.editions.push(e);
      if (had.ep.lang !== data.lang && e.lang === data.lang) had.ep = e;
    }
  }
  podState.episodes = data.episodes || [];
  podState.listens = data.listens || {};
  return { data, lesson: (cid, stage) => best.get(lessonArg(cid, stage)) || null };
}

async function renderBook(arg) {
  // Left (a phone: on top), the lesson picked; right (below), every course → level → lesson.
  closePopover();
  let cat;
  try { cat = await api("/api/courses"); } catch { return showError(); }
  const podsP = podIndex();
  if (!cat.courses.length) return go("home", null, { replace: true });
  const cache = new Map();
  const loader = (cid) => {
    if (!cache.has(cid)) cache.set(cid, api(`/api/courses/${encodeURIComponent(cid)}`).catch(e => { cache.delete(cid); throw e; }));
    return cache.get(cid);
  };
  const byId = new Map(cat.courses.map(c => [c.id, c]));
  let want = parseLessonArg(arg);
  if (want && !want.cid) want.cid = cat.active;
  if (want && !byId.has(want.cid)) want = null;
  const firstId = want?.cid || cat.active || cat.courses[0].id;
  let first, pods;
  try { [first, pods] = await Promise.all([loader(firstId), podsP]); } catch { return showError(); }
  if (!want || !first.stages.some(s => s.id === want.stage)) want = { cid: firstId, stage: first.current.id };

  const panel = h("section", { class: "cn-panel", "aria-live": "polite" });
  const rowLine = (c, st, data) => bookRowLine(st, data.active);
  const levelLine = (c, stages) => t("bk_group_done", { n: stages.filter(s => s.state === "done").length, total: stages.length });
  const select = async (cid, stage, how) => {
    const data = await loader(cid).catch(() => null);
    if (!data) return;
    if (!stage) stage = data.current.id;
    want = { cid, stage };
    setScreenArg("book", lessonArg(cid, stage));
    drawBookPanel(panel, byId.get(cid), data, stage, pods, cat, select);
    const row = await navReveal(nav, cid, stage);
    if (how === "back" && row) row.scrollIntoView({ block: "nearest" });
    // A phone shows the lesson above the list: move there, so the choice is seen (and heard).
    if (PHONE.matches || how === "back") panel.querySelector("h2")?.focus({ preventScroll: !PHONE.matches });
  };
  const nav = courseNavigator({ cat, loader, selected: want, rowLine, levelLine, onSelect: select });
  drawBookPanel(panel, byId.get(want.cid), first, want.stage, pods, cat, select);
  setScreenArg("book", arg ? lessonArg(want.cid, want.stage) : null);

  const allBtn = h("button", { type: "button", class: "secondary cn-all", onclick: () => {
    nav.scrollIntoView({ block: "start" });
    nav.querySelector("#cn-tree-title")?.focus({ preventScroll: true });
  } }, icon("lines"), t("cn_all_courses"));
  fill(app, ...appBar("book"),
    h("section", { class: "bk-head cn-head" },
      h("div", { class: "bk-head-text" }, h("p", { class: "eyebrow" }, t("nav_group_study")), h("h1", {}, t("nav_book")),
        h("p", { class: "bk-films" }, navLink("films", [icon("film"), t("films_link_book")], null, "tile-link"))),
      allBtn),
    h("div", { class: "cn-layout" }, panel, nav));
}

function bookRowLine(st, active) {
  const ch = st.chapter;
  if (st.state === "done") return t("cn_row_done");
  if (st.state === "current") return active ? t("cn_row_current") : t("cn_row_next");
  if (st.state === "optional") return ch && !ch.read ? t("bk_optional_read", { minutes: ch.minutes }) : t("bk_optional");
  if (ch?.read) return t("bk_read_ahead_done");
  if (ch) return t("cn_row_read_min", { minutes: ch.minutes });
  return t("bk_later");
}

function drawBookPanel(panel, course, data, stageId, pods, cat, select) {
  // The lesson picked: its next step first, a short goal, a few pictures and its rope.
  const i = data.stages.findIndex(s => s.id === stageId);
  const st = data.stages[i];
  const ch = st.chapter;
  const active = data.active;
  const cid = data.curriculum;
  const actions = [];
  const notes = [];
  if (active) {
    if (st.state === "locked") {
      if (ch) actions.push(h("button", { class: "secondary", type: "button", onclick: () => go("lesson", st.id) },
        icon("book"), ch.read ? t("ch_reread_short") : t("cn_read_ahead", { minutes: ch.minutes })));
      notes.push(t("cn_opens_later"));
    } else {
      if (ch && !ch.read) actions.push(h("button", { class: "primary", type: "button", onclick: () => go("lesson", st.id) },
        icon("book"), t("ch_read_min", { minutes: ch.minutes })));
      if (!ch || ch.read) {
        actions.push(h("button", { class: "primary", type: "button",
          onclick: () => startSession("choose", [], { what: "all", stage: st.id, minutes: 10 }) }, t("stage_practise"), icon("arrow")));
        if (ch) actions.push(h("button", { class: "secondary", type: "button", onclick: () => go("lesson", st.id) }, icon("book"), t("ch_reread_short")));
      }
    }
  } else {
    if (ch) actions.push(h("button", { class: "secondary", type: "button", onclick: () => go("lesson", lessonArg(cid, st.id)) },
      icon("eye"), t("cn_preview_btn", { minutes: ch.minutes })));
    actions.push(h("button", { class: "primary", type: "button", onclick: () => switchCourse(cid) }, t("cn_study")));
    notes.push(t("cn_study_note"));
  }
  const pics = (data.pictures?.[st.id] || []).slice(0, 3);
  const pod = pods.lesson(cid, st.id);
  const reviewsN = podReviewsFor(cid, st.id).length;
  const listen = pod ? navLink("podcast", [icon("headphones"),
    h("span", { class: "cn-listen-text" }, h("span", { class: "cn-listen-title" }, t("cn_listen")),
      h("span", { class: "small muted" }, [podListenLine(pod.ep), reviewsN ? t(reviewsN === 1 ? "pod_one_review" : "pod_n_reviews", { n: reviewsN }) : null]
        .filter(Boolean).join(" · "))), icon("arrow")], pod.ep.id, "cn-listen") : null;
  const nextCourse = active && data.next_course?.ready ? h("div", { class: "cn-note ready" },
    h("p", {}, t("bk_next_ready"), " ", h("strong", {}, tr(data.next_course.title))),
    h("button", { class: "secondary small-btn", type: "button", onclick: () => select(data.next_course.id, null, "back") },
      t("cn_open_course", { course: courseShort(data.next_course) }))) : null;
  const activeCourse = cat.courses.find(c => c.active);
  fill(panel,
    ...[nextCourse,
      !active ? h("div", { class: "cn-note" }, h("p", { class: "small" },
        activeCourse ? t("cn_viewing", { course: courseShort(activeCourse) }) : t("cn_viewing_none"))) : null,
      h("div", { class: "cn-panel-head" },
        lessonRing(st, i, 60),
        h("div", { class: "cn-panel-names" },
          h("p", { class: "eyebrow accent" }, `${courseShort(course || { title: data.title, id: cid })} · ${stageName(st)}`),
          h("h2", { tabindex: "-1" }, ch ? tr(ch.title) : stageName(st)))),
      st.can_do?.length ? h("p", { class: "cn-goal" }, t("bk_can", { what: st.can_do.slice(0, 2).map(c => tr(c).replace(/[.;]\s*$/, "")).join("; ") }))
        : st.theme ? h("p", { class: "cn-goal" }, tr(st.theme)) : null,
      pics.length ? wordStrip(pics) : null,
      st.core ? h("div", { class: "cn-rope" },
        h("div", { class: "cn-rope-line" }, h("span", { class: "small muted" }, t("stage_secure", { n: st.learned, total: st.core })),
          ch?.read ? h("span", { class: "small cn-read" }, icon("check"), t("ch_was_read")) : null),
        ropeBar(st.learned, st.core)) : null,
      h("div", { class: "tile-actions cn-actions" }, actions),
      ...notes.map(n => h("p", { class: "small muted" }, n)),
      listen,
      active && st.state !== "locked" ? h("p", { class: "small cn-more" }, navLink("stage", t("bk_see_lesson"), st.id, "tile-link")) : null]
      .filter(Boolean));
}


function statusChip(status) {
  return h("span", { class: `chip st-${status}` }, t(STATUS_KEYS[status] || status));
}

async function renderStage(id) {
  closePopover();
  let st;
  try { st = await api(`/api/curriculum/stages/${encodeURIComponent(id)}`); } catch { return showError(); }
  const words = st.words_list.map(w => h("li", { class: "word-row" },
    speakButton(w.say || w.el, true), greekText(w.el, { cls: "el", tappable: false }), h("span", { class: "muted" }, meaningText(w.meaning, w.meaning_lang)), statusChip(w.status)));
  const byLemma = {};
  for (const f of st.forms_list) (byLemma[f.lemma || "?"] ||= []).push(f);
  const forms = Object.entries(byLemma).map(([lemma, fs]) => h("li", {},
    h("span", { class: "el", lang: "el" }, lemma), " ",
    h("span", { class: "muted small" }, `${fs.filter(f => f.status === "secure" || f.status === "known").length}/${fs.length}`)));
  const actions = [];
  if (st.chapter) {
    actions.push(h("button", { class: st.chapter.read ? "secondary" : "primary", type: "button", onclick: () => go("lesson", st.id) },
      st.chapter.read ? t("ch_reread") : t("ch_read_min", { minutes: st.chapter.minutes })));
  }
  if (st.state !== "locked") {
    actions.push(h("button", { class: "primary", type: "button", onclick: () => startSession("choose", [], { what: "all", stage: st.id, minutes: 10 }) }, t("stage_practise")));
  }
  if (st.can_check && st.state !== "done") {
    actions.push(h("button", { class: "secondary", type: "button", onclick: () => startCheck(st.id) }, t("stage_check")));
  }
  fill(app, ...appBar("book"), crumb("book", t("nav_book")),
    h("section", { class: "summary" },
      h("h1", {}, stageName(st)), st.theme ? h("p", { class: "muted" }, tr(st.theme)) : null,
      h("p", {}, h("span", { class: `chip map-${st.state}` }, t(`map_${st.state}`)), " ",
        st.core ? t("stage_secure", { n: st.learned, total: st.core }) : t("stage_nothing")),
      st.core ? progressBar(st.learned, st.core) : null,
      st.core ? h("p", { class: "muted small" }, t("stage_secure_line", { n: st.secure, days: 6 })) : null,
      st.state === "locked" ? h("p", { class: "muted small" }, t("stage_locked_line")) : null,
      st.chapter && !st.chapter.read && st.state !== "locked" ? h("p", { class: "muted small" }, t("stage_read_first")) : null,
      st.can_do?.length ? h("div", { class: "coach-note" }, h("p", { class: "small" }, h("strong", {}, t("stage_can_do"))),
        h("ul", { class: "small" }, st.can_do.map(c => h("li", {}, tr(c))))) : null,
      actions.length ? h("div", { class: "actions" }, actions) : null,
      st.can_check && st.state !== "done" ? h("p", { class: "muted small" }, t("stage_check_line")) : null,
      words.length ? [h("h2", {}, t("stage_words", { n: words.length })), h("ul", { class: "word-list" }, words)] : null,
      forms.length ? [h("h2", {}, t("stage_forms", { n: st.forms_list.length })), h("ul", { class: "lemma-list" }, forms)] : null,
      st.tasks_list.length ? h("p", { class: "muted" }, t("stage_tasks", { n: st.tasks_list.length, seen: st.tasks_list.filter(x => x.seen).length })) : null,
      st.extra_words ? h("p", { class: "muted small" }, t("stage_extra", { n: st.extra_words })) : null));
}

const PR_KINDS = [  // the tiles: the choice, its icon and its tint; words show one of the lesson's pictures
  ["words", "book", "accent"], ["verbs", "pen", "accent"], ["reading", "book", "accent"],
  ["listening", "headphones", "accent"], ["writing", "pen", "bad"], ["speaking", "mic", "good"],
];
const PR_SECONDS = { words: 20, verbs: 30, reading: 90, listening: 90, writing: 360, speaking: 120, all: 30, review: 25 };

async function renderChooser() {
  // Choose a session (?practise=choose): tiles that say how much is waiting, and a summary of the session you are
  // about to start. Since 2026-12-12 the deliberate alternative to Practise's quick round.
  closePopover();
  let cur, counts;
  try {
    [cur, counts] = await Promise.all([api("/api/curriculum").catch(() => ({ curriculum: null })), api("/api/practise")]);
  } catch { return showError(); }
  const pick = { what: "words", stage: "", minutes: 10 };
  const reached = (cur.stages || []).filter(st => st.state !== "locked");
  const pics = cur.pictures || {};
  const wordPic = (pics[cur.current?.id] || Object.values(pics).flat())[0];
  const tiles = h("section", { class: "pr-tiles", "aria-label": t("pr_what") });
  const aside = h("aside", { class: "pr-aside", "aria-label": t("pr_session") });

  const familiar = () => !counts.review.due && !counts.review.mistakes;  // nothing due or missed: seen items instead
  const line = (what) => {
    if (what === "all") return counts.all?.total === 0 ? t("pr_none_yet") : t("pr_all_line");
    if (what === "review") return familiar()
      ? (counts.review.seen ? t("pr_review_familiar", { n: counts.review.seen }) : t("pr_none_yet"))
      : t("pr_review_line", { due: counts.review.due, mistakes: counts.review.mistakes });
    const c = counts[what];
    if (!c || !c.total) return t("pr_none_yet");
    return c.new ? t("pr_count", { due: c.due, new: c.new }) : t("pr_count_due", { due: c.due });
  };
  // How many cards a choice can give at most: a time-based estimate never promises more than this.
  const pool = (what) => what === "review" ? (familiar() ? counts.review.seen || 0 : (counts.review.seen ?? Infinity))
    : what === "all" ? (counts.all?.total ?? Infinity) : counts[what]?.total || 0;
  const empty = (what) => !pool(what);

  function tile(what, iconName, tint, wide = false) {
    const visual = what === "words" && wordPic
      ? h("img", { src: wordPic.picture, alt: "", width: "72", height: "72", class: "pr-pic" })
      : h("span", { class: `pr-icon ${tint}` }, icon(iconName));
    return h("button", { type: "button", class: `pr-tile${wide ? " wide" : ""}`, "aria-pressed": String(pick.what === what), disabled: empty(what),
      onclick: () => { pick.what = what; paint(); } },
      visual, h("span", { class: "pr-tile-text" }, h("strong", {}, t(`pr_${what}`)), h("span", { class: "small muted" }, line(what))));
  }

  function paint() {
    tiles.replaceChildren(
      ...PR_KINDS.map(([w, ic, tint]) => tile(w, ic, tint)),
      tile("all", "target", "accent", true),
      tile("review", "flag", "bad", true));
    const c = pick.what === "review" ? { due: counts.review.due, new: 0 } : pick.what === "all" ? null : counts[pick.what];
    const n = Math.max(1, Math.min(pool(pick.what), Math.round((pick.minutes * 60) / (PR_SECONDS[pick.what] || 30))));
    const chip = (value, label) => h("button", { type: "button", class: "choice", "aria-pressed": String(pick.stage === value),
      onclick: async () => { pick.stage = value; await refresh(); } }, label);
    const recent = reached.slice(-2).reverse();
    const others = reached.filter(st => !recent.includes(st));
    aside.replaceChildren(
      h("h2", {}, `${t(`pr_${pick.what}`)} · ${t("minutes_n", { n: pick.minutes })}`),
      cur.curriculum ? h("div", { class: "pr-field" }, h("p", { class: "eyebrow" }, t("pr_from")),
        h("div", { class: "choice-row" }, chip("", t("pr_so_far")), recent.map(st => chip(st.id, stageName(st)))),
        others.length ? h("select", { class: "stage-select", "aria-label": t("pr_other_stage"), onchange: async (e) => { pick.stage = e.target.value; await refresh(); } },
          h("option", { value: "" }, t("pr_other_stage")), others.map(st => h("option", { value: st.id, selected: pick.stage === st.id }, stageName(st)))) : null) : null,
      h("div", { class: "pr-field" }, h("p", { class: "eyebrow" }, t("pr_length")),
        h("div", { class: "segmented", role: "group", "aria-label": t("pr_length") }, [5, 10, 20].map(m =>
          h("button", { type: "button", "aria-pressed": String(pick.minutes === m), onclick: () => { pick.minutes = m; paint(); } }, t("minutes_n", { n: m }))))),
      h("div", { class: "pr-estimate" },
        h("p", {}, t("pr_about", { n })),
        pick.what === "review" && familiar() ? h("p", { class: "small muted" }, t("pr_familiar_line"))
          : c ? h("ul", { class: "small muted" },
            c.due ? h("li", {}, t("pr_due_first", { n: Math.min(c.due, n) })) : null,
            c.new && c.due < n ? h("li", {}, t("pr_new_then")) : null) : h("p", { class: "small muted" }, t("pr_line"))),
      h("button", { class: "start", type: "button", onclick: () => startSession("choose", [], { what: pick.what, stage: pick.stage || null, minutes: pick.minutes }) }, t("pr_start")));
  }

  async function refresh() {
    try { counts = await api(`/api/practise${pick.stage ? `?stage=${encodeURIComponent(pick.stage)}` : ""}`); } catch { /* keep the old counts */ }
    if (empty(pick.what)) pick.what = firstChoice();
    paint();
  }

  const firstChoice = () => ["words", "verbs", "review", "all", "reading", "listening", "writing", "speaking"].find(w => !empty(w)) || "all";
  pick.what = firstChoice();
  if (empty(pick.what)) {
    // Nothing at all to practise yet: say why and where to go (the chapter that opens the first exercises).
    const st = cur.current;
    fill(app, ...appBar("practise"),
      h("section", { class: "pr-head" }, h("p", { class: "eyebrow" }, t("pr_eyebrow")), h("h1", {}, t("pr_title"))),
      h("section", { class: "empty-state" }, donkey("resting", 72),
        h("p", {}, t(st ? "pr_empty_read" : "nothing")),
        st ? h("p", { class: "empty-actions" },
          st.chapter ? navLink("lesson", [icon("book"), " ", t("pr_read_chapter", { title: stageName(st) })], st.id, "primary") : null,
          navLink("book", t("pr_go_book"), null, "secondary")) : null));
    return;
  }
  paint();
  fill(app, ...appBar("practise"),
    h("section", { class: "pr-head pr-head-row" },
      h("div", {}, h("p", { class: "eyebrow" }, t("pr_eyebrow")), h("h1", {}, t("pr_title")), h("p", { class: "muted" }, t("pr_sub"))),
      navLink("practise", [icon("cards"), t("pr_back_round")], null, "tile-link pr-switch")),
    h("div", { class: "pr-layout" }, tiles, aside));
}

// ---------- Practise: answer before configuring (2026-12-12, the redesign's §2) ----------
// On arrival a quick round of up to five questions, from a read-only shortlist (GET /api/practise/round): no session
// exists until the first answer, which opens it with the cards shown (POST /api/session, kind "round"). Feedback in
// place, then the score and a retry of exactly the misses. "Choose a session" is the deliberate alternative.

async function renderPractise(arg) {
  resetScreens();
  if (arg === "choose") return renderChooser();
  let cur, counts, round;
  try {
    [cur, counts, round] = await Promise.all([
      api("/api/curriculum").catch(() => ({ curriculum: null })),
      api("/api/practise"),
      api(`/api/practise/round?has_voice=${canSpeak() ? "true" : "false"}`)]);
  } catch { return showError(); }
  const box = h("section", { class: "pr-round", "aria-label": t("pr_round_label") });
  fill(app, ...appBar("practise"),
    h("section", { class: "pr-head pr-head-row" },
      h("div", {}, h("p", { class: "eyebrow" }, t("nav_group_study")), h("h1", {}, t("nav_practise_short"))),
      navLink("practise", [icon("cards"), t("pr_choose")], "choose", "tile-link pr-switch")),
    h("div", { class: "pr-layout pr-round-layout" }, box, prMore(cur, counts)));
  startRound(round, box, cur);
}

function prMore(cur, counts) {
  // "More to practise": the kinds that have something, each a short session of its own; empty ones are left out.
  const row = (ic, title, sub, onclick) => h("li", {}, h("button", { type: "button", class: "pr-more-row", onclick },
    icon(ic), h("span", { class: "pr-more-text" }, h("strong", {}, title), h("span", { class: "small muted" }, sub)), icon("arrow")));
  const choose = (what) => () => startSession("choose", [], { what, minutes: 5 });
  const c = counts;
  const rows = [
    c.words?.total ? row("letters", t("pr_words"), c.words.due ? t("pr_count_due", { due: c.words.due }) : t("pr_more_n", { n: c.words.total }), choose("words")) : null,
    c.verbs?.total ? row("verb", t("pr_verbs"), c.verbs.due ? t("pr_count_due", { due: c.verbs.due }) : t("pr_more_n", { n: c.verbs.total }), choose("verbs")) : null,
    c.listening?.total ? row("headphones", t("pr_listening"), t("pr_more_n", { n: c.listening.total }), choose("listening")) : null,
    c.reading?.total ? row("book", t("pr_reading"), t("pr_more_n", { n: c.reading.total }), choose("reading")) : null,
    c.review?.mistakes ? row("history", t("pg_weak"), t("pr_more_mistakes", { n: c.review.mistakes }), choose("review")) : null,
  ].filter(Boolean);
  const st = cur.current;
  return h("aside", { class: "pr-more", "aria-labelledby": "pr-more-title" },
    h("h2", { id: "pr-more-title" }, t("pr_more")),
    h("p", { class: "small muted" }, t("pr_more_line")),
    rows.length ? h("ul", { class: "pr-more-list" }, rows) : h("p", { class: "small muted" }, t("pr_none_yet")),
    h("div", { class: "pr-more-foot" },
      st?.chapter ? navLink("lesson", [icon("book"), stageName(st)], st.id, "tile-link") : navLink("book", [icon("book"), t("pr_go_book")], null, "tile-link")));
}

function startRound(round, box, cur) {
  if (!round.cards.length) {
    // Nothing seen and nothing new open: the chapter that opens the first exercises.
    const st = cur?.current;
    box.replaceChildren(h("div", { class: "empty-state pr-empty" }, donkey("resting", 64),
      h("p", {}, t(st ? "pr_empty_read" : "nothing")),
      h("p", { class: "empty-actions" },
        st?.chapter ? navLink("lesson", [icon("book"), " ", t("pr_read_chapter", { title: stageName(st) })], st.id, "primary") : null,
        navLink("book", t("pr_go_book"), null, "secondary"))));
    return;
  }
  state.session = { session_id: null, kind: "round", cards: round.cards, index: 0, total: round.cards.length, learned: new Set() };
  state.round = { box, reason: round.reason, results: [], cur };
  state.cardRoot = box;
  renderRoundCard();
}

function roundHead() {
  const s = state.session, r = state.round;
  return [h("div", { class: "pr-round-head" },
    h("span", { class: "eyebrow accent" }, t(`pr_reason_${r.reason}`)),
    h("span", { class: "small muted" }, t("pr_n_of", { n: s.index + 1, total: s.cards.length }))),
    ropeBar(s.index, s.cards.length, "pr-round-rope")];
}

function roundRevealResponse(card) {
  // "Show answer": an empty answer, so the attempt counts as needing another try, never as right.
  if (card.type === "form") return { answers: Object.fromEntries([...card.text.matchAll(/\{(\w+)\}/g)].map(m => [m[1], ""])), revealed: true };
  if (card.direction === "meaning_el_typed") return { text: "", revealed: true };
  return { choice: "", revealed: true };
}

function renderRoundCard({ focus = true } = {}) {
  closePopover();
  const s = state.session, r = state.round, card = s.cards[s.index];
  if (card.learn && !s.learned.has(card.item_key)) return roundLearn(card, focus);
  state.card = { data: card, answered: false, started: performance.now(), audioPlays: 0, lookups: 0, tf: [], picks: {} };
  state.learning = null;
  const body = (RENDERERS[card.type] || RENDERERS.mcq)(card);
  body.prepend(flagButton());
  const reveal = h("button", { class: "link-button", type: "button", onclick: () => submit(roundRevealResponse(card), { revealed: true }) }, t("pr_show_answer"));
  r.box.replaceChildren(...roundHead(), body,
    h("div", { class: "pr-round-foot pr-reveal" }, h("span", { class: "small muted" }, roundWhere(card)), reveal));
  queueMicrotask(screenChanged);
  if (!focus) return;
  const first = r.box.querySelector("input.typed") || body;
  if (first === body) body.setAttribute("tabindex", "-1");
  first.focus({ preventScroll: true });
}

function roundWhere(card) {
  // Where a question comes from: the kind, and its lesson when it has one.
  return card.type === "form" ? t("pr_verbs") : t("pr_words");
}

function roundLearn(card, focus) {
  // A word never seen: shown first, ungraded, inside the round (teach before testing).
  const L = card.learn, s = state.session;
  state.card = null;
  state.learning = card.item_key;
  const next = h("button", { class: "primary", type: "button", id: "next", onclick: () => { s.learned.add(card.item_key); renderRoundCard(); } }, t("learn_go"));
  const example = L.example ? h("div", { class: "example" }, speakButton(L.example.el, true),
    h("div", {}, greekText(L.example.el, { tag: "p", cls: "el" }), tr(L.example) ? h("p", { class: "translation" }, tr(L.example)) : null)) : null;
  state.round.box.replaceChildren(...roundHead(), h("article", { class: "card learn-card" },
    h("div", { class: "question" }, h("div", { class: "ask" }, t("learn_title")),
      h("div", { class: "prompt-row" }, greekText(L.el, { tag: "p", cls: "big-greek", tappable: false }), speakButton(L.say || L.el))),
    L.picture || card.picture ? h("img", { class: "word-picture", src: L.picture || card.picture, alt: "", width: "200", height: "200" }) : null,
    h("p", { class: "learn-meaning" }, meaningText(L.meaning, L.meaning_lang)),
    example ? h("div", { class: "learn-example" }, h("p", { class: "muted small" }, t("learn_example")), example) : null,
    h("div", { class: "actions" }, next)));
  queueMicrotask(screenChanged);
  if (focus) next.focus({ preventScroll: true });
}

async function roundOpen() {
  // The first answer opens the session, with the cards shown; a card no longer open is dropped.
  const s = state.session;
  const opened = await api("/api/session", { kind: "round", cards: s.cards, ui_lang: state.lang, has_voice: canSpeak() });
  const current = s.cards[s.index].item_key;
  const kept = new Set(opened.cards.map(c => c.item_key));
  if (!kept.has(current)) throw new Error("this question is no longer open");
  s.cards = s.cards.filter(c => kept.has(c.item_key));
  s.index = s.cards.findIndex(c => c.item_key === current);
  s.session_id = opened.session_id;
}

function roundNext() {
  const s = state.session;
  if (!s || !state.round) return;
  if (s.index < s.cards.length - 1) {
    s.index += 1;
    renderRoundCard();
    return;
  }
  roundEnd();
}

function roundMissedLine(x) {
  // A missed question as the learner will want to see it again: the Greek, what it means, a speaker.
  const c = x.card;
  let el, sub;
  if (c.type === "form") {
    el = c.text.replace(/\{(\w+)\}/g, (_, g) => (x.answer || {})[g] || "…");
    sub = c.cue?.lemma || "";
  } else {
    el = c.el || c.speak;
    sub = c.direction === "el_picture" ? c.meaning : c.direction?.startsWith("meaning_el") ? c.prompt : x.answer;
  }
  return h("li", {}, h("span", { class: "pr-missed-word" }, h("span", { class: "el", lang: "el" }, el), h("span", { class: "small muted" }, sub || "")),
    speakButton(c.type === "form" ? el : (c.speak || el), true));
}

async function roundEnd() {
  const s = state.session, r = state.round;
  state.session = null;
  state.card = null;
  if (s.session_id) api(`/api/session/${s.session_id}/end`, {}).catch(() => {});
  const graded = r.results.filter(x => x.correct !== null);
  const right = graded.filter(x => x.correct).length;
  const missed = r.results.filter(x => x.correct === false);
  const again = h("button", { class: missed.length ? "secondary" : "primary", type: "button", onclick: () => go("practise", null, { replace: true }) }, t("pr_another"));
  const retry = missed.length ? h("button", { class: "primary", type: "button", onclick: async () => {
    let round;
    try { round = await api(`/api/practise/round?keys=${encodeURIComponent(missed.map(x => x.card.item_key).join(","))}&has_voice=${canSpeak()}`); }
    catch { return r.box.append(h("p", { class: "small bad-text", role: "alert" }, t("error"))); }
    startRound(round, r.box, r.cur);
  } }, t("pr_retry", { n: missed.length })) : null;
  r.box.replaceChildren(
    h("div", { class: "pr-round-head" }, h("span", { class: "eyebrow accent" }, t(`pr_reason_${r.reason}`))),
    ropeBar(1, 1, "pr-round-rope"),
    h("div", { class: "pr-result", role: "status" },
      h("p", { class: "pr-score" }, graded.length ? t("pr_score", { right, total: graded.length }) : t("pr_score_none")),
      h("p", { class: "small muted" }, missed.length ? t("pr_missed_line") : t("pr_all_right"))),
    missed.length ? h("ul", { class: "pr-missed" }, missed.map(roundMissedLine)) : null,
    h("div", { class: "pr-end-actions" }, retry, again, navLink("practise", t("pr_choose"), "choose", "tile-link")));
  (retry || again).focus({ preventScroll: true });
}

async function renderWords() {
  // My words (2026-12-12, the redesign's §4): one search, All / Learning / Learned / New, the rest under Filters;
  // a row per word with its speaker; a row opens its details; "Practise 5" takes the first five shown, and
  // "Select words" picks an exact set.
  resetScreens();
  let data;
  try { data = await api("/api/words"); } catch { return showError(); }
  const cur = data.current ?? -1;
  const f = { q: "", tab: "all", stage: "", pics: false, later: false, shown: 60 };
  const selected = new Set();
  let selecting = false, filtersOpen = false;
  const isLearned = (w) => w.status === "secure" || w.status === "known";
  const TABS = { all: () => true, learning: (w) => w.status === "learning", learned: isLearned, new: (w) => w.status === "new" };
  // the current lesson first, learning before new before learned inside a lesson, then the lessons before it
  // (the latest first), then words of no lesson, and the later lessons last (when shown)
  const lessonRank = (o) => o === null || o === undefined ? 5000 : o === cur ? 0 : o < cur ? 1 + (cur - o) : 2000 + o;
  const STATUS_RANK = { learning: 0, new: 1, secure: 2, known: 3 };
  const words = data.words.slice().sort((a, b) => lessonRank(a.stage_order) - lessonRank(b.stage_order)
    || STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.el.localeCompare(b.el, "el"));
  const byKey = new Map(words.map(w => [w.key, w]));
  const stageTitle = (id) => { const st = data.stages.find(x => x.id === id); return st ? tr(st.title) : id; };

  const list = h("ul", { class: "wd-list", "aria-label": t("nav_words") });
  const count = h("p", { class: "small muted wd-count", role: "status" });
  const tabs = h("div", { class: "segmented wd-tabs", role: "group", "aria-label": t("wd_show") });
  const practiseBtn = h("button", { class: "primary", type: "button" });
  const selBar = h("div", { class: "wd-selbar", hidden: true });
  const more = h("button", { class: "secondary wd-more", type: "button", onclick: () => { f.shown += 120; paint(true); } }, t("w_more"));
  const echo = h("div", { class: "wd-echo" });
  const filterBtn = h("button", { class: "secondary wd-filter-btn", type: "button", "aria-expanded": "false", "aria-controls": "wd-filters",
    onclick: () => { filtersOpen = !filtersOpen; paintFilters(); if (filtersOpen) filterPanel.querySelector("select, input")?.focus(); } });
  const filterPanel = h("div", { class: "wd-filter-panel inset", id: "wd-filters", hidden: true });
  const selectBtn = h("button", { class: "tile-link wd-select-btn", type: "button", "aria-pressed": "false",
    onclick: () => { selecting = !selecting; if (!selecting) selected.clear(); paint(); } });

  const scoped = () => {  // every filter but the tab
    const q = foldText(f.q.trim());
    return words.filter(w => (f.later || w.open) && (!f.pics || w.picture) && (!f.stage || w.stage === f.stage)
      && (!q || foldText(w.el).includes(q) || foldText(w.meaning).includes(q)));
  };
  const nFilters = () => (f.stage ? 1 : 0) + (f.pics ? 1 : 0) + (f.later ? 1 : 0);

  function stateLabel(w) {
    if (!w.open) return h("span", { class: "wd-state" }, icon("lock"), t("w_locked"));
    if (isLearned(w)) return h("span", { class: "wd-state st-learned" }, icon("check"), t("vb_st_learned"));
    return h("span", { class: `wd-state st-${w.status}` }, t(w.status === "learning" ? "vb_st_learning" : "vb_st_new"));
  }

  function row(w) {
    const detail = h("div", { class: "wd-detail", hidden: true, id: `wd-d-${w.key.replace(/[^\w-]/g, "_")}` });
    const opener = h("button", { type: "button", class: "wd-open", "aria-expanded": "false", "aria-controls": detail.id,
      onclick: () => toggleDetail(w, opener, detail) },
      h("span", { class: "wd-el", lang: "el" }, w.el),
      h("span", { class: "wd-meaning small muted" }, meaningText(w.meaning, w.meaning_lang)),
      stateLabel(w));
    const box = selecting ? h("input", { type: "checkbox", class: "wd-check", disabled: !w.open, "aria-label": t("wd_select", { word: w.el }),
      onchange: (e) => { if (e.target.checked) selected.add(w.key); else selected.delete(w.key); paintBar(); } }) : null;
    if (box) box.checked = selected.has(w.key);
    const speaker = speakButton(w.say || w.el);
    speaker.classList.add("wd-speak");
    speaker.setAttribute("aria-label", `${t("listen")}: ${w.el}`);
    return h("li", { class: `wd-item${w.open ? "" : " locked"}` },
      h("div", { class: "wd-line" }, box,
        // an empty slot keeps the columns in line on a wide screen; a phone drops it
        w.picture ? h("img", { class: "wd-thumb", src: w.picture, alt: "", width: "44", height: "44", loading: "lazy" }) : h("span", { class: "wd-thumb empty", "aria-hidden": "true" }),
        opener, speaker),
      detail);
  }

  async function toggleDetail(w, opener, detail) {
    const open = opener.getAttribute("aria-expanded") !== "true";
    opener.setAttribute("aria-expanded", String(open));
    detail.hidden = !open;
    if (!open || detail.dataset.loaded) return;
    fill(detail, h("p", { class: "small muted" }, t("loading")));
    let d;
    try { d = await api(`/api/word?key=${encodeURIComponent(w.key)}`); } catch {
      fill(detail, h("p", { class: "small bad-text" }, t("error"), " ",
        h("button", { class: "link-button", type: "button", onclick: () => { delete detail.dataset.loaded; opener.setAttribute("aria-expanded", "false"); toggleDetail(w, opener, detail); } }, t("wd_retry"))));
      return;
    }
    detail.dataset.loaded = "1";
    const other = state.lang === "tr" ? d.en : d.tr;
    const ex = d.example;
    fill(detail, 
      d.picture ? h("img", { class: "wd-detail-pic", src: d.picture, alt: "", width: "120", height: "120" }) : null,
      h("div", { class: "wd-detail-text" },
        h("p", {}, meaningText(d.meaning, d.meaning_lang), other && other !== d.meaning ? h("span", { class: "muted" }, ` · ${other}`) : null),
        ex ? h("div", { class: "example" }, speakButton(ex.el, true),
          h("div", {}, greekText(ex.el, { tag: "p", cls: "el" }), tr(ex) ? h("p", { class: "translation" }, tr(ex)) : null)) : null,
        h("p", { class: "small muted wd-detail-foot" },
          d.stage ? navLink("lesson", [icon("book"), tr(d.stage.title)], d.stage.id, "tile-link") : null,
          w.open ? h("button", { class: "secondary small-btn", type: "button", onclick: () => startSession("practice", [w.key]) }, t("wd_practise_one")) : null)));
  }

  function paintBar() {
    selBar.hidden = !selecting;
    if (!selecting) return;
    const visible = new Set(scoped().filter(TABS[f.tab]).map(w => w.key));
    const hidden = [...selected].filter(k => !visible.has(k));
    fill(selBar, 
      h("span", {}, t("wd_selected", { n: selected.size })),
      hidden.length ? h("button", { class: "link-button", type: "button", onclick: showSelected }, t("wd_hidden_sel", { n: hidden.length })) : null,
      selected.size ? h("button", { class: "link-button", type: "button", onclick: () => { selected.clear(); paint(); } }, t("wd_clear_sel")) : null);
    paintPractise();
  }

  function showSelected() {
    // the selection may sit under other filters: show exactly the selected words
    f.q = ""; f.tab = "all"; f.stage = ""; f.pics = false; f.later = [...selected].some(k => !byKey.get(k)?.open);
    app.querySelector(".wd-search input").value = "";
    paint();
  }

  function paintPractise() {
    const shownOpen = scoped().filter(TABS[f.tab]).filter(w => w.open);
    const keys = selecting ? [...selected] : shownOpen.slice(0, 5).map(w => w.key);
    fill(practiseBtn, selecting ? t("wd_bar", { n: keys.length }) : t("wd_practise_n", { n: keys.length }), icon("arrow"));
    practiseBtn.disabled = !keys.length;
    practiseBtn.hidden = !selecting && !keys.length;
    practiseBtn.onclick = () => startSession("practice", keys);
  }

  function paintFilters() {
    filterBtn.setAttribute("aria-expanded", String(filtersOpen));
    fill(filterBtn, icon("lines"), t("wd_filters"), nFilters() ? h("span", { class: "wd-badge" }, String(nFilters())) : null);
    filterPanel.hidden = !filtersOpen;
    const chip = (label, clear) => h("button", { type: "button", class: "choice wd-chip", "aria-label": t("wd_remove_filter", { f: label }),
      onclick: () => { clear(); paint(); } }, label, h("span", { "aria-hidden": "true" }, " ×"));
    fill(echo, ...(filtersOpen ? [] : [
      f.stage ? chip(stageTitle(f.stage), () => { f.stage = ""; }) : null,
      f.pics ? chip(t("wd_pics"), () => { f.pics = false; }) : null,
      f.later ? chip(t("wd_later"), () => { f.later = false; }) : null].filter(Boolean)));
  }

  function paint(keepFocus = false) {
    syncPanel();
    const inScope = scoped();
    const rows = inScope.filter(TABS[f.tab]);
    fill(tabs, ...Object.keys(TABS).map(k => h("button", { type: "button", "aria-pressed": String(f.tab === k),
      onclick: () => { f.tab = k; f.shown = 60; paint(); tabs.querySelector("[aria-pressed=true]")?.focus(); } },
      t(`wd_tab_${k}`), h("span", { class: "wd-tab-n" }, intl(inScope.filter(TABS[k]).length)))));
    count.textContent = t(rows.length === 1 ? "wd_count_one" : "wd_count", { n: intl(rows.length) });
    const shown = rows.slice(0, f.shown);
    if (rows.length) fill(list, ...shown.map(row));
    else fill(list, h("li", { class: "wd-none" }, h("p", {}, t("wd_none")),
      nFilters() || f.q || f.tab !== "all" ? h("button", { class: "secondary", type: "button", onclick: () => {
        f.q = ""; f.tab = "all"; f.stage = ""; f.pics = false; f.later = false;
        app.querySelector(".wd-search input").value = "";
        paint();
      } }, t("wd_clear_filters")) : null));
    more.hidden = rows.length <= f.shown;
    selectBtn.setAttribute("aria-pressed", String(selecting));
    selectBtn.textContent = selecting ? t("wd_select_done") : t("wd_select_words");
    if (keepFocus) list.children[f.shown - 120]?.querySelector(".wd-open")?.focus({ preventScroll: true });  // the first new row
    paintFilters();
    paintBar();
    paintPractise();
  }

  filterPanel.append(
    data.stages.length ? h("label", { class: "wd-field" }, h("span", { class: "small" }, t("pr_stage")),
      h("select", { class: "stage-select", onchange: (e) => { f.stage = e.target.value; f.shown = 60; paint(); } },
        h("option", { value: "" }, t("w_every_stage")), data.stages.map(st => h("option", { value: st.id }, tr(st.title))))) : null,
    h("label", { class: "wd-toggle" }, h("input", { type: "checkbox", onchange: (e) => { f.pics = e.target.checked; f.shown = 60; paint(); } }), t("wd_pics")),
    h("label", { class: "wd-toggle" }, h("input", { type: "checkbox", onchange: (e) => { f.later = e.target.checked; f.shown = 60; paint(); } }), t("w_upcoming")),
    h("button", { class: "secondary small-btn", type: "button", onclick: () => { filtersOpen = false; paintFilters(); filterBtn.focus(); } }, t("wd_filters_done")));
  filterPanel.addEventListener("keydown", (e) => { if (e.key === "Escape") { filtersOpen = false; paintFilters(); filterBtn.focus(); } });
  // the filter panel's controls follow the state when a chip clears one
  function syncPanel() {
    const sel = filterPanel.querySelector("select");
    if (sel) sel.value = f.stage;
    const [pics, later] = filterPanel.querySelectorAll("input[type=checkbox]");
    if (pics) { pics.checked = f.pics; later.checked = f.later; }
  }
  const search = h("label", { class: "wd-search" }, icon("search"),
    h("input", { type: "search", placeholder: t("wd_search"), "aria-label": t("wd_search"), oninput: (e) => { f.q = e.target.value; f.shown = 60; paint(); } }));
  fill(app, ...appBar("words"),
    h("section", { class: "pr-head pr-head-row" },
      h("div", {}, h("p", { class: "eyebrow" }, t("nav_group_record")), h("h1", {}, t("nav_words"))), selectBtn),
    h("section", { class: "wd-tools", "aria-label": t("wd_find") },
      h("div", { class: "wd-searchrow" }, search, filterBtn), filterPanel, echo, tabs,
      h("div", { class: "wd-countrow" }, count, practiseBtn)),
    selBar, list, more);
  paint();
}

const PERSONS = ["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"];

// Greek and the learner's language folded for searching: no accents, ς = σ, Turkish İ/I lower-cased as Turkish.
const foldText = (x) => String(x || "").toLocaleLowerCase(state.lang === "tr" ? "tr-TR" : "en-GB")
  .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ς/g, "σ");

const VB_STATE = { learned: "vb_st_learned", learning: "vb_st_learning", new: "vb_st_new", reference: "vb_st_reference", locked: "w_locked" };

async function renderVerbs(arg) {
  // My verbs (2026-12-12, the redesign's §5): the verbs on one side, one verb on the other, one tense at a time,
  // a row per person with its state and a speaker; "practise these" sends the forms shown. The forms the book
  // teaches in a table come too (src/oknos/paradigms.py), even without a card of their own ("reference").
  resetScreens();
  let data;
  try { data = await api("/api/verbs"); } catch { return showError(); }
  const verbs = data.verbs, stages = data.stages || [];
  const open = verbs.filter(v => v.open), later = verbs.filter(v => !v.open);
  const byLemma = new Map(verbs.map(v => [v.lemma, v]));
  // the verb to show: the one asked for, else one of the newest lesson reached, the one with most open forms
  const openForms = (v) => v.forms.filter(f => f.open).length;
  let sel = byLemma.get(arg) || [...open].sort((a, b) => b.first_stage - a.first_stage || openForms(b) - openForms(a))[0] || null;
  const cap = (x) => x ? x.charAt(0).toLocaleUpperCase(LOCALE()) + x.slice(1) : x;
  let tense = null;
  const q = { text: "" };
  const list = h("div", { class: "vb-list", role: "list", "aria-label": t("vb_list") });
  const panel = h("section", { class: "vb-panel", "aria-live": "polite" });
  const stageLabel = (idx) => stages[idx] ? stageName(stages[idx]) : null;

  function lemmaButton(v) {
    const n = v.forms.length;
    const sub = [v.meaning, v.open ? t("v_known", { n: v.known, total: n }) : stageLabel(v.first_stage)].filter(Boolean).join(" · ");
    return h("div", { role: "listitem" }, h("button", { type: "button", class: "vb-lemma", "aria-current": v === sel ? "true" : null,
      onclick: () => choose(v) },
      v.open ? ropeRing(n ? v.known / n : 0, "", 36) : h("span", { class: "vb-lock" }, icon("lock")),
      h("span", { class: "vb-lemma-text" }, h("strong", { lang: "el" }, v.lemma), h("span", { class: "small muted" }, sub)),
      icon("arrow")));
  }

  function matches(v) {
    if (!q.text) return true;
    const f = foldText(q.text);
    return foldText(v.lemma).includes(f) || foldText(v.meaning).includes(f)
      || v.forms.some(x => x.open && foldText(x.form).includes(f));
  }

  function paintList() {
    const shown = open.filter(matches), hidden = later.filter(matches);
    fill(list,
      ...shown.map(lemmaButton),
      !shown.length && !hidden.length ? h("p", { class: "small muted" }, t("vb_no_match")) : null,
      hidden.length ? h("details", { class: "vb-later", open: q.text ? true : null },
        h("summary", {}, t("v_group_later", { n: hidden.length })), hidden.map(lemmaButton)) : null);
  }

  function choose(v) {
    sel = v;
    tense = null;
    history.replaceState({ name: "verbs", arg: v.lemma }, "", urlFor("verbs", v.lemma));
    state.route = { name: "verbs", arg: v.lemma };
    paintList();
    paintPanel();
    // on a phone the verb is below the list: take the learner there
    if (PHONE.matches) panel.querySelector("h2")?.focus();
  }

  function practiseKeys(rows) {
    // one open card per person shown (learning ones first, as the server orders them); 3sg and 3pl stay apart
    return [...new Set(rows.map(r => r.keys[0]).filter(Boolean))];
  }

  function paintPanel() {
    if (!sel) return paintNone();
    const v = sel;
    const tenses = v.tenses.filter(tn => v.paradigm[tn]?.length);
    const openTense = (tn) => v.paradigm[tn].some(r => r.open);
    if (!tense || !tenses.includes(tense)) {
      // the form searched for, else the first tense with something open
      const f = q.text ? foldText(q.text) : null;
      tense = (f && tenses.find(tn => v.paradigm[tn].some(r => r.open && foldText(r.form).includes(f))))
        || tenses.find(openTense) || tenses[0];
    }
    const rows = v.paradigm[tense] || [];
    const keys = practiseKeys(rows);
    const firstOpen = rows.map(r => r.opens).filter(Boolean).sort((a, b) => a.index - b.index)[0];
    const lessonOf = stages[v.first_stage];
    const tabs = tenses.length > 1 ? h("div", { class: "segmented vb-tenses", role: "group", "aria-label": t("vb_tense") },
      tenses.map(tn => h("button", { type: "button", "aria-pressed": String(tn === tense), onclick: () => { tense = tn; paintPanel(); panel.querySelector(".vb-tenses [aria-pressed=true]")?.focus(); } },
        openTense(tn) ? null : icon("lock"), cap(tenseName(tn))))) : null;
    const same = rows.filter(r => r.person === "3sg" || r.person === "3pl");
    const sameForm = same.length === 2 && foldText(same[0].form) === foldText(same[1].form) ? same[0].form : null;
    const table = h("table", { class: "vb-table" },
      h("caption", { class: "sr-only" }, `${v.lemma} · ${tenseName(tense)}`),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, t("vb_person")), h("th", { scope: "col" }, cap(tenseName(tense))),
        h("th", { scope: "col", class: "vb-listen-col" }, t("listen")))),
      h("tbody", {}, rows.map(r => {
        const gloss = r.gloss ? tr(r.gloss) : null;
        let listen;
        if (r.open) {
          listen = speakButton(r.say, false);
          listen.classList.add("vb-speak");
          listen.setAttribute("aria-label", t("v_listen_form", { person: r.pronoun, form: r.form }));
          listen.title = listen.getAttribute("aria-label");
        } else listen = h("span", { class: "vb-locked small muted" }, icon("lock"));
        const mark = r.status === "learned" ? icon("check") : null;
        return h("tr", { class: `vb-${r.status}` },
          h("th", { scope: "row" }, h("span", { class: "vb-pronoun", lang: "el" }, r.pronoun),
            gloss ? h("span", { class: "small muted" }, gloss) : null),
          h("td", {}, r.open ? h("span", { class: "vb-form", lang: "el" }, r.form) : h("span", { class: "vb-form muted" }, "—"),
            h("span", { class: `vb-state small st-${r.status}` }, mark, r.open ? t(VB_STATE[r.status]) : r.opens ? t("vb_opens", { lesson: stageName(r.opens) }) : t("w_locked"))),
          h("td", { class: "vb-listen-col" }, listen));
      })));
    const locked = !rows.some(r => r.open);
    const all = v.open && v.tenses.length > 1
      ? h("button", { class: "link-button", type: "button", onclick: () => startSession("choose", [], { what: "verbs", lemma: v.lemma, minutes: 5 }) }, t("vb_all_forms"))
      : null;
    fill(panel,
      h("div", { class: "vb-panel-head" },
        h("div", {}, h("div", { class: "vb-title" }, h("h2", { lang: "el", tabindex: "-1" }, v.lemma), speakButton(v.lemma)),
          h("p", { class: "small muted" }, [v.meaning, lessonOf ? stageName(lessonOf) : null].filter(Boolean).join(" · "))),
        keys.length ? h("button", { class: "primary", type: "button", onclick: () => startSession("practice", keys) },
          t("vb_practise_n", { n: keys.length }), icon("arrow")) : null),
      tabs,
      locked ? h("p", { class: "inset small" }, firstOpen ? t("vb_tense_locked", { lesson: stageName(firstOpen) }) : t("w_locked")) : null,
      tableWrap(table),
      sameForm ? h("p", { class: "small muted vb-note" }, h("span", { lang: "el", class: "el" }, sameForm), " ", t("vb_same_form")) : null,
      rows.some(r => r.status === "reference") ? h("p", { class: "small muted vb-note" }, t("vb_reference_line")) : null,
      all);
  }

  function paintNone() {
    // Before the first verb: say when forms open, and what to do until then.
    const first = later.slice().sort((a, b) => a.first_stage - b.first_stage)[0];
    const st = first ? stages[first.first_stage] : null;
    fill(panel, h("div", { class: "empty-state vb-none" }, donkey("resting", 64),
      h("p", {}, st ? t("vb_none", { lesson: stageName(st), lemma: first.lemma }) : t("vb_none_any")),
      h("p", { class: "empty-actions" },
        st ? navLink("lesson", [icon("book"), " ", stageName(st)], st.id, "primary") : null,
        h("button", { class: "secondary", type: "button", onclick: () => startSession("choose", [], { what: "words", minutes: 5 }) }, t("vb_words_meanwhile")))));
  }

  const search = h("label", { class: "wd-search vb-search" }, icon("search"),
    h("input", { type: "search", placeholder: t("vb_search"), "aria-label": t("vb_search"), oninput: (e) => {
      q.text = e.target.value;
      paintList();
      const first = open.find(matches);
      if (q.text && first && !(sel && matches(sel))) choose(first);
      else if (q.text && sel) paintPanel();
    } }));
  paintList();
  paintPanel();
  requestAnimationFrame(() => {  // the chosen verb in view inside the list (never the page itself)
    const el = list.querySelector('[aria-current="true"]');
    if (!el) return;
    const r = el.getBoundingClientRect(), lr = list.getBoundingClientRect();
    list.scrollTop += r.top - lr.top - 8;
    list.scrollLeft += r.left - lr.left - 8;
  });
  const cur = stages[data.current];
  fill(app, ...appBar("verbs"),
    h("section", { class: "pr-head pr-head-row" },
      h("div", {}, h("p", { class: "eyebrow" }, t("nav_group_record")), h("h1", {}, t("nav_verbs"))),
      cur ? navLink("lesson", [icon("book"), stageName(cur)], cur.id, "tile-link pr-switch") : null),
    h("div", { class: "vb-layout" }, h("div", { class: "vb-side" }, search, list), panel));
}

// ---------- the chapter reader: read first, then practise (phase 5c) ----------

function inlineText(text, tag = "p") {
  // **bold**, *italic*, [[Greek]] (tappable and spoken), one inside another: *θέλω να **έρθετε***.
  // Nothing else is markup. The same parser is src/oknos/chapters.py inline_parts, which `validate` runs.
  const draw = parts => parts.map(([kind, v]) => kind === "b" ? h("strong", {}, draw(v))
    : kind === "i" ? h("em", {}, draw(v))
    : kind === "el" ? greekText(v, { cls: "el inline-el" }) : document.createTextNode(v));
  return h(tag, {}, draw(inlineParts(String(text))));
}

function inlineParts(s, i = 0, closer = null) {
  // [[kind, value]] with kind text, el, b or i; with a closer, [parts, end] or null when it never closes.
  // A mark opens only before a non-space and closes only after one (CommonMark's flanking rule).
  const out = [];
  let text = "";
  const flush = () => { if (text) { out.push(["text", text]); text = ""; } };
  const opens = (j, n) => j + n < s.length && !/\s/.test(s[j + n]);
  const closes = j => j > 0 && !/\s/.test(s[j - 1]);
  while (i < s.length) {
    if (s.startsWith("[[", i)) {
      const j = s.indexOf("]]", i + 2);
      if (j > i + 2) { flush(); out.push(["el", s.slice(i + 2, j)]); i = j + 2; continue; }
    }
    if (s.startsWith("**", i)) {
      if (closer === "**" && closes(i)) { flush(); return [out, i + 2]; }
      const got = opens(i, 2) ? inlineParts(s, i + 2, "**") : null;
      if (got && got[0].length) { flush(); out.push(["b", got[0]]); i = got[1]; continue; }
    }
    if (s[i] === "*") {
      if (closer === "*" && closes(i)) { flush(); return [out, i + 1]; }
      const got = opens(i, 1) ? inlineParts(s, i + 1, "*") : null;
      if (got && got[0].length) { flush(); out.push(["i", got[0]]); i = got[1]; continue; }
    }
    text += s[i];
    i += 1;
  }
  if (closer) return null;
  flush();
  return out;
}

function paragraphs(text) {
  return String(text).split(/\n{2,}|\n/).filter(x => x.trim()).map(x => inlineText(x));
}

async function speakAll(lines) {
  // lines: strings or {text, role}; a dialogue is read line by line, each in its speaker's voice
  if (!canSpeak() || !lines.length) return;
  stopSpeaking();
  const run = speakRun;
  for (const ln of lines) {
    if (run !== speakRun) return;
    const { text, role } = typeof ln === "string" ? { text: ln, role: "f" } : ln;
    await say(text, 0.85, role, run);
  }
}

const CHAPTER_BLOCKS = {
  prose: (b) => h("div", { class: "ch-prose" }, paragraphs(tr(b))),

  dialogue: (b) => {
    const lines = b.lines.map(ln => h("div", { class: "ch-line", onclick: (e) => pickLine(e.currentTarget, ln) },
      h("span", { class: "who", lang: "el" }, ln.who),
      h("div", { class: "said" },
        h("div", { class: "said-el" }, greekText(ln.el, { cls: "el" }), speakButton(ln.el, true, ln.role)),
        h("p", { class: "translation", hidden: true }, tr(ln)))));
    const toggle = h("button", { class: "link-button small", type: "button" }, t("ch_show_tr"));
    toggle.addEventListener("click", () => {
      const show = toggle.textContent === t("ch_show_tr");
      lines.forEach(l => { l.querySelector(".translation").hidden = !show; });
      toggle.textContent = show ? t("ch_hide_tr") : t("ch_show_tr");
    });
    const play = h("button", { class: "secondary small-btn play-all", type: "button", onclick: () => speakAll(b.lines.map(l => ({ text: l.el, role: l.role }))) }, `▶ ${t("ch_play_all")}`);
    play.hidden = !canSpeak();
    return h("div", { class: "ch-dialogue" },
      scenePicture(b.picture, b.picture_alt ? tr(b.picture_alt) : (b.setting ? tr(b.setting).replace(/\[\[|\]\]|\*/g, "") : "")),
      b.setting ? Object.assign(inlineText(tr(b.setting)), { className: "setting" }) : null,
      h("div", { class: "ch-tools" }, play, toggle),
      lines);
  },

  table: (b) => h("figure", { class: "ch-table" },
    b.caption ? h("figcaption", {}, inlineText(tr(b.caption), "span")) : null,
    tableWrap(h("table", {},
      // a cell is Greek (a string) or an explanation in both languages ({tr, en})
      h("thead", {}, h("tr", {}, b.head.map(c => h("th", {}, typeof c === "string" ? greekText(c, { tappable: false }) : inlineText(tr(c), "span"))))),
      // a row headed in Greek has a ▶ (`says`: a letter is read as its alphabet card says it, "άλφα. ταξί")
      h("tbody", {}, b.rows.map((row, i) => h("tr", {}, row.map((c, j) => h(j === 0 ? "th" : "td", j === 0 ? { scope: "row" } : {},
        typeof c === "string" ? greekText(c, { cls: "el" }) : inlineText(tr(c), "span"),
        j === 0 && b.says?.[i] ? speakButton(b.says[i], true) : null))))))),
    b.note ? h("p", { class: "muted small" }, inlineText(tr(b.note), "span")) : null),

  examples: (b) => h("ul", { class: "ch-examples" }, b.items.map(e => h("li", {},
    h("div", { class: "said-el" }, greekText(e.el, { cls: "el" }), speakButton(e.el, true)),
    h("p", { class: "translation" }, tr(e)),
    e.note ? h("p", { class: "muted small" }, inlineText(tr(e.note), "span")) : null))),

  words: (b) => h("ul", { class: "word-list ch-words" }, (b.words || []).map(w => h("li", { class: "word-row" },
    speakButton(w.say || w.el, true), h("span", { class: "el", lang: "el" }, w.el), h("span", { class: "muted" }, meaningText(w.meaning, w.meaning_lang)),
    statusChip(w.status)))),

  tip: (b) => h("aside", { class: `ch-tip ${b.kind}` }, h("p", { class: "tip-label" }, t(`ch_tip_${b.kind}`)), paragraphs(tr(b))),

  check: (b, ctx) => {
    if (ctx.preview) return b.items.length ? h("p", { class: "ch-check muted small" }, t("cn_preview_checks", { n: b.items.length })) : null;
    const box = h("div", { class: "ch-check" });
    const idle = () => box.replaceChildren(
      h("p", { class: "check-title" }, t("ch_check_title", { n: b.items.length })),
      h("button", { class: "primary", type: "button", onclick: () => startInlineChecks(ctx.stage, b.items, box, idle) }, t("ch_check_start")),
      h("p", { class: "muted small" }, t("ch_check_note")));
    if (!b.items.length) return null;
    idle();
    return box;
  },
};

function pickLine(row, ln) {
  // A line the learner tapped is what "this sentence" means to the chat.
  document.querySelectorAll(".ch-line.picked").forEach(r => r.classList.remove("picked"));
  row.classList.add("picked");
  state.pickedLine = { who: ln.who || "", el: ln.el, tr: tr(ln) || "" };
  screenChanged();
}

function sectionFlag(stage, index) {
  const btn = h("button", { class: "flag ch-flag", type: "button", title: t("ch_flag"), "aria-label": t("ch_flag"), "aria-haspopup": "dialog" }, icon("flag"));
  btn.addEventListener("click", () => {
    if (report?.back === btn) return closeReport();
    openReport(btn, { stage, section: index }, { onSent: () => {
      btn.classList.add("sent"); btn.disabled = true; btn.title = t("ch_flag_thanks"); btn.setAttribute("aria-label", t("ch_flag_thanks"));
    } });
  });
  return btn;
}

async function renderChapter(arg) {
  // ?lesson=<stage>: a chapter of the active course, read and recorded. ?lesson=<course>/<stage>: a chapter
  // of any course, previewed read-only (2026-12-12): no read, check, practice or flag is recorded, and its
  // end offers "Study this course" instead of practice. The active course's own address opens the reader.
  resetScreens();
  const want = parseLessonArg(arg) || { cid: null, stage: "" };
  const stageId = want.stage;
  const preview = !!want.cid;
  let ch;
  const podsP = podIndex();
  try {
    ch = await api(preview ? `/api/courses/${encodeURIComponent(want.cid)}/chapters/${encodeURIComponent(stageId)}`
                           : `/api/chapters/${encodeURIComponent(stageId)}`);
  } catch {
    fill(app, ...appBar("book"), h("div", { class: "center-note" }, t("ch_none")));
    return;
  }
  if (preview && ch.active) return go("lesson", stageId, { replace: true });
  const cid = ch.curriculum;
  const here = (id) => (preview ? lessonArg(cid, id) : id);
  state.chapter = { stage: stageId, title: tr(ch.title) };
  const seen = new Set(ch.read?.sections || []);
  const bar = h("span", { style: `width:${Math.round((seen.size / ch.sections.length) * 100)}%` });
  const ctx = { stage: stageId, preview };
  const sections = ch.sections.map((sec, i) => h("section", { class: `ch-sec kind-${sec.kind}`, id: `sec-${i}`, "data-i": i },
    h("div", { class: "ch-sec-head" }, h("h2", {}, sec.title ? tr(sec.title) : t(`ch_kind_${sec.kind}`)), preview ? null : sectionFlag(stageId, i)),
    sec.blocks.map(b => (CHAPTER_BLOCKS[b.type] || (() => null))(b, ctx))));
  const contents = h("details", { class: "ch-contents" }, h("summary", {}, t("ch_contents")),
    h("ol", {}, ch.sections.map((sec, i) => h("li", {}, h("a", { href: `#sec-${i}`, onclick: (e) => {
      e.preventDefault();
      document.getElementById(`sec-${i}`)?.scrollIntoView({ behavior: "smooth" });
    } }, sec.title ? tr(sec.title) : t(`ch_kind_${sec.kind}`))))));
  const markRead = async () => {
    try { await api(`/api/chapters/${encodeURIComponent(stageId)}/progress`, { finished: true }); } catch { /* fine */ }
  };
  // A lesson not reached yet can be read ahead; its practice opens when the learner gets there.
  const ahead = ch.state === "locked";
  const pager = h("nav", { class: "ch-pager", "aria-label": t("nav_book") },
    ch.prev_chapter ? navLink("lesson", `← ${tr(ch.prev_chapter.title)}`, here(ch.prev_chapter.id), "pager-prev") : h("span", {}),
    navLink("book", t("nav_book"), lessonArg(cid, stageId), "pager-index"),
    ch.next_chapter ? navLink("lesson", `${tr(ch.next_chapter.title)} →`, here(ch.next_chapter.id), "pager-next") : h("span", {}));
  const end = preview
    ? h("section", { class: "ch-end" },
        h("p", { class: "muted" }, t("cn_preview_end", { course: tr(ch.course_title) })),
        h("button", { class: "start", type: "button", onclick: () => switchCourse(cid, lessonArg(cid, stageId)) }, t("cn_study")),
        pager)
    : h("section", { class: "ch-end" },
        h("p", { class: "muted" }, t(ahead ? "ch_end_ahead" : "ch_end_line")),
        ahead
          ? h("button", { class: "start", type: "button", onclick: async () => { await markRead(); go(ch.next_chapter ? "lesson" : "book", ch.next_chapter?.id ?? null); } },
              t(ch.next_chapter ? "ch_done_next" : "ch_done_book"))
          : h("button", { class: "start", type: "button", onclick: () => startChapterPractice(stageId) }, t("ch_done_practise")),
        ahead ? null : h("div", { class: "actions" }, h("button", { class: "link-button", type: "button", onclick: async () => {
          await markRead();
          go("home");
        } }, t("ch_later"))),
        pager);
  const pod = (await podsP).lesson(cid, stageId);
  const podLine = pod ? h("p", { class: "ch-pod" }, podListenLink(pod.ep.id)) : null;
  fill(app,
    ...appBar("book", { focus: true }),
    preview ? null : h("div", { class: "reader-progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 }, bar),
    crumb("book", t("nav_book"), lessonArg(cid, stageId)),
    h("article", { class: "reader" },
      preview ? h("p", { class: "cn-note ch-preview" }, icon("eye"), h("span", {}, t("cn_preview_banner", { course: tr(ch.course_title) }))) : null,
      h("p", { class: "kicker" }, `${tr(ch.stage_title)} · ${t("ch_meta", { level: ch.level, minutes: ch.minutes })}`),
      h("h1", { class: "ch-title" }, tr(ch.title)),
      podLine, contents, sections, end));
  window.scrollTo(0, 0);
  if (preview) return;  // a preview records nothing
  // A section counts as seen once most of it has been on screen.
  if ("IntersectionObserver" in window) {
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const i = Number(e.target.dataset.i);
        obs.unobserve(e.target);
        if (seen.has(i)) continue;
        seen.add(i);
        bar.style.width = `${Math.round((seen.size / ch.sections.length) * 100)}%`;
        api(`/api/chapters/${encodeURIComponent(stageId)}/progress`, { section: i }).catch(() => {});
      }
    }, { threshold: 0.35 });
    app.querySelectorAll(".ch-sec").forEach(el => obs.observe(el));
  }
}

async function startChapterPractice(stageId) {
  resetScreens();
  fill(app, h("div", { class: "center-note" }, t("loading")));
  try {
    const s = await api(`/api/chapters/${encodeURIComponent(stageId)}/practice`, { has_voice: canSpeak() });
    if (!s.cards.length) {
      fill(app, ...appBar(null), h("div", { class: "center-note" }, t("nothing")));
      return;
    }
    state.session = { ...s, index: 0 };
    renderCard();
  } catch { showError(); }
}

// "Try it" inside the chapter: the normal card renderers, drawn into the block.

async function startInlineChecks(stageId, items, box, idle) {
  if (state.inline) state.inline.idle();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  let s;
  try { s = await api(`/api/chapters/${encodeURIComponent(stageId)}/checks`, { items }); } catch { return; }
  state.session = { ...s, index: 0 };
  state.inline = { box, idle, right: 0 };
  state.cardRoot = box;
  renderInlineCard();
}

function renderInlineCard() {
  closePopover();
  const s = state.session;
  const card = s.cards[s.index];
  state.card = { data: card, answered: false, started: performance.now(), audioPlays: 0, lookups: 0, tf: [], picks: {} };
  const body = (RENDERERS[card.type] || RENDERERS.mcq)(card);
  body.prepend(h("p", { class: "muted small" }, t("ch_check_n", { n: s.index + 1, total: s.cards.length })));
  state.cardRoot.replaceChildren(body);
}

async function inlineNext() {
  const s = state.session;
  const inline = state.inline;
  if (!s || !inline) return;
  if (s.index < s.cards.length - 1) {
    s.index += 1;
    renderInlineCard();
    inline.box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return;
  }
  state.session = null;
  state.card = null;
  state.cardRoot = null;
  state.inline = null;
  let sum = null;
  try { sum = await api(`/api/session/${s.session_id}/end`, {}); } catch { /* the answers are saved already */ }
  inline.box.replaceChildren(
    sum && sum.done ? h("p", { class: sum.right === sum.done ? "check-title good-line" : "check-title" },
      t("ch_check_result", { right: sum.right, total: sum.done })) : null,
    h("button", { class: "link-button", type: "button", onclick: () => inline.idle() }, t("ch_check_again")));
}

// ---------- exam readiness ----------

const UNIT_KEYS = { history: "unit_history", listening: "unit_listening", reading: "unit_reading", writing: "unit_writing", speaking: "unit_speaking" };
const unitName = (u) => t(UNIT_KEYS[u] || u);
const num = (x) => (x === null || x === undefined ? "–" : (Math.round(x * 10) / 10).toLocaleString(state.lang === "tr" ? "tr-TR" : "en-GB"));
let homeExam = null;

function chosenExam(ids) {
  try { const saved = localStorage.getItem("gc-exam"); if (ids.includes(saved)) return saved; } catch { /* private mode */ }
  const target = state.home?.target_exam;
  return ids.includes(target) ? target : ids.includes("b1-keg") ? "b1-keg" : ids[0];
}

function readinessBar(u) {
  // The scale is the unit's points; the pass line is marked; the estimate is a range, not a dot.
  const pct = (x) => `${Math.max(0, Math.min(100, (x / u.points) * 100))}%`;
  const bar = h("span", { class: `rbar ${u.state}` },
    h("span", { class: "passline", style: `left:${pct(u.pass_line)}`, title: t("pass_line", { n: num(u.pass_line) }) }));
  if (u.state !== "no_evidence") {
    bar.append(h("span", { class: "range", style: `left:${pct(u.low)};width:calc(${pct(u.high)} - ${pct(u.low)})` }),
      h("span", { class: "est", style: `left:${pct(u.estimate)}` }));
  }
  return bar;
}

function stateMark(st, text) {
  // A state in a table's row: a small dot and its words, muted (olive above the line, terracotta below, Aegean close).
  const dot = { above: "good", below: "bad", unclear: "accent" }[st] || "";
  return h("span", { class: "st" }, h("i", { class: `dot ${dot}`, "aria-hidden": "true" }), text);
}

function unitLine(u) {
  if (u.state === "no_evidence") {
    return u.marked_by === "coach" && u.evidence === 0 ? t("r_not_scored")
      : u.reason === "major_task_missing" ? t("r_task_missing")
      : t("r_not_enough", { n: u.evidence, need: u.evidence_needed });
  }
  return t("r_estimate", { est: num(u.estimate), low: num(u.low), high: num(u.high), points: num(u.points), line: num(u.pass_line) });
}

function verdictText(v, short) {
  return verdictParts(v, short).join(" ");
}

function verdictParts(v, short) {
  // The verdict, then which units decide it: below the line, too close, or without evidence.
  const parts = [t(`verdict_${v.state}`, { exam: short })];
  if (v.state === "no_evidence") return parts;
  const list = (units) => (units || []).map(unitName).join(", ");
  if (v.below?.length) parts.push(t("verdict_below", { units: list(v.below) }));
  if (v.unclear?.length) parts.push(t("verdict_close", { units: list(v.unclear) }));
  if (v.no_evidence?.length) parts.push(t("verdict_none", { units: list(v.no_evidence) }));
  return parts;
}

function examTile(home) {
  // A short "would you pass today?": the verdict, one small bar per part, and the way to the exam screen.
  const brief = home.readiness;
  if (!brief) return null;
  const ids = Object.keys(brief);
  homeExam = homeExam && ids.includes(homeExam) ? homeExam : chosenExam(ids);
  const r = brief[homeExam];
  const sw = h("div", { class: "lang-switch exam-switch", role: "group", "aria-label": t("exam") },
    ...ids.map(id => h("button", { type: "button", "aria-pressed": String(id === homeExam), onclick: () => {
      homeExam = id;
      try { localStorage.setItem("gc-exam", id); } catch { /* fine */ }
      rerender();
    } }, brief[id].short)));
  const rows = r.units.map(u => h("div", { class: "unit" },
    h("span", {}, unitName(u.unit)), readinessBar(u),
    h("span", { class: "num" }, u.state === "no_evidence" ? "—" : `${num(u.estimate)}/${num(u.points)}`)));
  const [verdict, ...why] = verdictParts({ state: r.verdict, ...Object.fromEntries(["below", "unclear", "no_evidence"].map(st => [st, r.units.filter(u => u.state === st).map(u => u.unit)])) }, r.short);
  // the Exam screen's next step, in a line (docs/design/EXAM-AND-LEVEL-TESTS.md §7.2)
  const step = home.exam_step;
  const stepLine = step ? h("p", { class: "small exam-step" }, h("span", { class: "muted" }, `${t("ns_eyebrow")}: `),
    stepWords(step, { exams: ids.map(id => ({ id, short: brief[id].short, level: brief[id].level })) }).title) : null;
  return h("section", { class: "home-block exam-block" },
    h("div", { class: "label-row" }, h("p", { class: "eyebrow" }, t("exam_today")), sw),
    h("p", { class: "verdict" }, h("strong", {}, verdict), why.length ? why.join(" ") : null),
    h("div", { class: "units" }, rows), stepLine,
    navLink("exam", [t("home_exam_link"), icon("arrow")], null, "more"));
}

function techniqueBlock(u) {
  const lines = (state.lang === "tr" && u.technique.tr?.length ? u.technique.tr : u.technique.en);
  return h("details", { class: "technique" }, h("summary", {}, `${unitName(u.id)} · ${t("minutes_n", { n: u.minutes })} · ${num(u.points)} ${t("points")}`),
    h("ul", {}, lines.map(l => h("li", {}, l))), u.note ? h("p", { class: "muted small" }, tr(u.note)) : null);
}

function planSection(data) {
  const p = data.plan;
  const blocks = [h("h2", {}, t("plan_title"))];
  if (!p) {
    blocks.push(h("p", { class: "muted" }, t("plan_none")));
  } else {
    blocks.push(h("p", { class: `plan-verdict ${p.verdict.realistic}` }, (state.lang === "tr" && p.verdict.tr) || p.verdict.en));
    if (p.stale) blocks.push(h("p", { class: "warn" }, t("plan_stale", { date: fmtDate(p.made_at) })));
    if (p.short_weeks) blocks.push(h("p", { class: "warn" }, t("plan_behind", { n: p.short_weeks })));
    const cur = p.weeks_so_far.find(w => w.state === "current");
    const show = [...(cur ? [cur] : []), ...p.next_weeks].slice(0, 5);
    blocks.push(h("ol", { class: "plan-weeks" }, show.map(w => h("li", { class: w.state || "next" },
      h("div", { class: "plan-week-head" }, h("strong", {}, t("week_of", { date: fmtDate(w.start) })),
        h("span", { class: "muted small" }, w.state === "current" ? t("plan_done_so_far", { done: Math.round(w.done_minutes), planned: w.minutes }) : t("plan_minutes", { n: w.minutes }))),
      h("p", {}, tr(w.content)),
      w.focus?.length ? h("p", { class: "muted small" }, w.focus.map(f => f === "foundations" ? t("foundations") : unitName(f)).join(" · ")) : null,
      w.checkpoint ? h("p", { class: "small" }, `✓ ${tr(w.checkpoint)}`) : null))));
    const past = p.weeks_so_far.filter(w => w.state !== "current").slice(-4);
    if (past.length) {
      blocks.push(h("p", { class: "muted small" }, t("plan_past"), " ",
        past.map(w => `${fmtDate(w.start)}: ${Math.round(w.done_minutes)}/${w.minutes} min`).join(" · ")));
    }
  }
  const pi = data.plan_inputs;
  const facts = pi.candidates.map(c => h("li", {}, t("candidate_line", {
    exam: data.exams.find(e => e.id === c.exam)?.short || c.exam, date: fmtDate(c.date), weeks: Math.round(c.weeks_left),
    closes: c.registration_closes ? fmtDate(c.registration_closes) : "–", hours: Math.round(c.hours_at_pace),
    need: `${c.hours_needed[0]}–${c.hours_needed[1]}` })));
  for (const id of pi.exams_without_announced_date) {
    facts.push(h("li", {}, t("candidate_none", { exam: data.exams.find(e => e.id === id)?.short || id })));
  }
  blocks.push(h("h3", {}, t("dates_title")), h("ul", { class: "facts" }, facts),
    h("p", { class: "muted small" }, t("pace_line", { pace: pi.pace.minutes_week == null ? "–" : Math.round(pi.pace.minutes_week),
      budget: pi.budget_minutes_week ?? "–", hours: num(pi.pace.hours_total) })));
  return h("section", { class: "panel" }, ...blocks);
}

function mocksSection(data) {
  const blocks = [h("h2", { id: "mocks" }, t("mocks_title"))];
  // the book's level tests are mocks too, but the road above shows them (exams/level-*.json)
  const isLevel = (bp) => String(bp).startsWith("level-");
  const defs = data.mocks.defined.filter(d => !isLevel(d.blueprint));
  const runs = data.mocks.runs.filter(r => !isLevel(r.blueprint));
  if (!defs.length) blocks.push(h("p", { class: "muted" }, t("mocks_none")));
  for (const d of defs) {
    const run = runs.find(r => r.mock_id === d.id && r.status === "running");
    const done = runs.find(r => r.mock_id === d.id && r.status !== "running");
    const exam = data.exams.find(e => e.id === d.blueprint);
    blocks.push(h("div", { class: "mock-row" },
      h("div", {}, h("strong", {}, tr(d.title) || `${exam?.short || d.blueprint} · ${fmtDate(d.created)}`),
        d.official ? h("span", { class: "tag" }, t("mock_official")) : null,
        h("p", { class: "muted small" }, d.sections.map(s => `${unitName(s.unit)} ${s.minutes}′`).join(" · ")),
        d.held_back ? h("p", { class: "muted small" }, t("mock_held_back", { n: d.held_back })) : null,
        d.problems.length ? h("p", { class: "warn small" }, d.problems.join("; ")) : null),
      d.ok && !done ? h("button", { class: run ? "primary" : "secondary", type: "button", onclick: async () => {
        try { const r = await api(`/api/mocks/${encodeURIComponent(d.id)}/start`, {}); renderMockRun(r.run_id); } catch { showError(); }
      } }, run ? t("mock_continue") : t("mock_start")) : null));
  }
  const past = runs.filter(r => r.status !== "running");
  if (past.length) {
    blocks.push(h("h3", {}, t("mock_results")), h("ul", { class: "facts" }, past.map(r => h("li", {},
      h("button", { class: "link-button", type: "button", onclick: () => go("mock", r.run_id) },
        `${data.exams.find(e => e.id === r.blueprint)?.short || r.blueprint} · ${fmtDate(r.started_at)}: ${num(r.total)}/${num(r.total_out_of)}`
        + (r.would_pass === true ? ` · ${t("mock_pass")}` : r.would_pass === false ? ` · ${t("mock_fail")}` : ""))))));
  }
  for (const o of data.mocks.official || []) blocks.push(officialPapers(o));
  return h("section", { class: "panel" }, ...blocks);
}

function officialPapers(o) {
  // The official papers (docs/OFFICIAL-PAPERS.md): what they are and how to switch the module on;
  // once installed, the papers on this computer and a few of their worked examples, from that copy.
  const link = o.url ? h("a", { href: o.url, target: "_blank", rel: "noopener" }, t("op_link")) : null;
  const body = [];
  if (!o.convert) {
    body.push(h("p", { class: "small" }, t("op_b1")), link ? h("p", { class: "small" }, link) : null);
  } else if (!o.installed) {
    body.push(h("p", { class: "small" }, t("op_a2_off", { mb: o.session_mb })),
      h("p", { class: "small" }, h("strong", {}, t("op_how"))), link ? h("p", { class: "small" }, link) : null);
  } else {
    const papers = o.papers.map(p => tr(p.title) || p.id).join(", ") || "–";
    body.push(h("p", { class: "small" }, t("op_a2_on", { papers, questions: o.questions })),
      h("p", { class: "muted small" }, t("op_keep_two")));  // src/oknos/nextstep.py KEEP_OFFICIAL
    if (o.needs_review) body.push(h("p", { class: "muted small" }, t("op_review", { n: o.needs_review })));
    if (o.samples.length) {
      body.push(h("p", { class: "small" }, t("op_samples")),
        h("ul", { class: "op-samples" }, o.samples.map(s => h("li", {},
          h("p", { class: "eyebrow" }, `${unitName(s.unit)} · ${s.paper}`),
          s.rubric?.el ? h("p", { class: "small muted", lang: "el" }, s.rubric.el) : null,
          h("p", { lang: "el" }, s.question),
          h("p", { class: "small" }, t("op_answer", { answer: s.answer }))))),
        h("p", { class: "muted small" }, t("op_local")));
    }
    if (link) body.push(h("p", { class: "small" }, link));
  }
  return h("div", { class: "op-card", "data-exam": o.exam },
    h("h3", {}, `${t("op_title")} · ${o.short}`), ...body);
}

// ---------- the Exam screen: the next step, the road of level tests, would you pass (2026-12-05) ----------
// docs/design/EXAM-AND-LEVEL-TESTS.md: one next step first (src/oknos/nextstep.py chooses it), then the
// book's level tests, then readiness with what would change each row, then mocks and the plan.

const NS_DISMISS = "oknos-ns-dismissed";

function runStep(a) {
  // What a next step's button does; every action is one the app already has.
  if (!a) return;
  if (a.type === "read") return go("lesson", a.stage);
  if (a.type === "daily") return startSession("daily");
  if (a.type === "mock_run") return go("mock", a.run_id);
  if (a.type === "mock_start") {
    return api(`/api/mocks/${encodeURIComponent(a.mock_id)}/start`, {}).then(r => go("mock", r.run_id)).catch(showError);
  }
  if (a.type === "choose") return startSession("choose", [], { what: a.what, minutes: a.minutes });
  if (a.type === "exam_practice") return startSession("exam", [], { exam: a.exam, unit: a.unit, minutes: a.minutes || 12 });
  if (a.type === "coach") return window.oknos.openAction?.(a.action, null);
}

function stepWords(s, data) {
  // The step's title, why and button, in the learner's language, from its kind and numbers.
  const p = s.params || {};
  const unit = p.unit ? unitName(p.unit) : "";
  const exam = data.exams.find(e => e.id === s.exam);
  const short = exam?.short || s.exam;
  const n = (x) => num(x ?? 0);
  switch (s.kind) {
    case "continue": return { title: t("ns_continue", { unit, what: p.level ? t("lv_test", { level: p.level }) : short }), why: t("ns_continue_why"), go: t("ns_continue_go") };
    case "mark": return { title: t("ns_mark"), why: t("ns_mark_why", { n: p.n }), go: t("ns_mark_go") };
    case "mock": return { title: t(p.official ? "ns_mock_official" : "ns_mock"), why: t("ns_mock_why", { weeks: p.weeks, date: fmtDate(p.date) }), go: t("ns_mock_go") };
    case "mock_ask": return { title: t("ns_mock_ask"), why: t("ns_mock_why", { weeks: p.weeks, date: fmtDate(p.date) }), go: t("ns_mock_ask_go") };
    case "level_test": return { title: t("ns_level", { level: p.level, minutes: p.minutes }), why: t("ns_level_why", { level: p.level }), go: t(p.started ? "ns_level_continue" : "ns_level_go") };
    case "level_practise": return { title: t("ns_lpractise", { unit, minutes: 12 }), why: t("ns_lpractise_why", { level: p.level, unit, points: n(p.points), out_of: n(p.out_of), line: n(p.line), days: p.retake_in }), go: t("ns_practise_go", { unit }) };
    case "level_retake": return { title: t("ns_retake", { unit }), why: t("ns_retake_why", { level: p.level, unit, points: n(p.points), out_of: n(p.out_of), line: n(p.line) }), go: t("ns_retake_go", { unit }) };
    case "book": return {
      title: s.action.type === "read" ? t("ns_read", { name: tr(p.title) }) : t("ns_daily"),
      why: t("ns_book_why", { level: p.level, exam_level: p.exam_level, n: p.lessons_to_go }),
      go: s.action.type === "read" ? t("ns_read_go") : t("ns_daily_go") };
    case "evidence": return p.marked_by === "coach"
      ? { title: t("ns_piece", { unit }), why: t("ns_piece_why", { unit, need: p.need }), go: t("ns_practise_go", { unit }) }
      : { title: t("ns_evidence", { unit, n: Math.min(p.need, p.available), level: exam?.level || "" }), why: t("ns_evidence_why", { unit, have: p.have, need: p.need }), go: t("ns_practise_go", { unit }) };
    case "level_form_ask": return { title: t("ns_form_ask", { level: p.level }), why: t(p.unit ? "ns_form_ask_retake" : "ns_form_ask_why", { level: p.level, unit }), go: t("ns_form_ask_go") };
    case "evidence_ask": return { title: t("ns_evidence_ask", { unit }), why: t("ns_evidence_ask_why", { unit, level: exam?.level || "" }), go: t("ns_evidence_ask_go") };
    case "gap": return { title: t("ns_gap", { unit }), why: t("ns_gap_why", { unit, est: n(p.estimate), line: n(p.line), points: n(p.points) }), go: t("ns_practise_go", { unit }) };
    default: return { title: s.action.type === "read" ? t("ns_read", { name: tr(p.title) }) : t("ns_daily"), why: t("ns_keep_why"), go: s.action.type === "read" ? t("ns_read_go") : t("ns_daily_go") };
  }
}

function nextStepCard(data) {
  const s = data.next_step;
  if (!s) return null;
  const words = stepWords(s, data);
  const key = `${data.today}:${s.rule}:${s.kind}:${s.params?.unit || ""}`;
  let hidden = false;
  try { hidden = localStorage.getItem(NS_DISMISS) === key; } catch { /* private mode */ }
  if (hidden) {
    return h("p", { class: "ns-hidden muted small" }, t("ns_hidden"), " ",
      h("button", { class: "link-button", type: "button", onclick: () => { try { localStorage.removeItem(NS_DISMISS); } catch { /* fine */ } rerender(); } }, t("ns_show")));
  }
  const notNow = h("button", { class: "link-button", type: "button", onclick: () => {
    try { localStorage.setItem(NS_DISMISS, key); } catch { /* fine */ }
    rerender();
  } }, t("ns_not_now"));
  const second = s.secondary ? h("button", { class: "secondary small-btn", type: "button", onclick: () => runStep(s.secondary) },
    t("ns_try_early", { level: s.secondary.level })) : null;
  const changes = s.changes?.kind === "unit" ? h("p", { class: "muted small ns-changes" }, t("ns_changes_unit", { unit: unitName(s.changes.id) }))
    : s.changes?.kind === "level" ? h("p", { class: "muted small ns-changes" }, t("ns_changes_level")) : null;
  return h("article", { class: "proposal ns-card", "data-rule": s.rule },
    h("div", { class: "ns-mark", "aria-hidden": "true" }, donkey("ready", 44)),
    h("div", { class: "proposal-text" },
      h("p", { class: "eyebrow" }, t("ns_eyebrow")),
      h("h2", {}, words.title),
      h("p", { class: "muted" }, words.why), changes),
    h("div", { class: "ns-actions" },
      h("button", { class: "primary", type: "button", onclick: () => runStep(s.action) }, words.go),
      second, notNow));
}

const LV_SPAN = { "level-a1": "lv_span_a1", "level-a2": "lv_span_a2", "level-b1": "lv_span_b1", "level-b2": "lv_span_b2" };
// a level test that closes another course's last chapter: the B1 test in the Oknos B1 course
const LV_SPAN_STAGE = { "b1-13": "lv_span_b1_course", "b2-13": "lv_span_b2" };
const lvSpan = (lv) => t(LV_SPAN_STAGE[lv.after_stage] || LV_SPAN[lv.id] || "lv_span_a1");

function partLine(p) {
  // One part of a level test as the road shows it: a dot, its points, and where it stands.
  const dot = { secure: "good", close_above: "accent", close_below: "accent", below: "bad" }[p.state] || "";
  const text = p.points == null
    ? (p.state === "waiting" ? t("lv_waiting") : t("lv_not_taken"))
    : `${num(p.points)}/${num(p.out_of)}` + (p.state === "secure" ? "" : ` · ${t(`lv_${p.state}`)}`);
  return h("li", {}, h("i", { class: `dot ${dot}`, "aria-hidden": "true" }), `${unitName(p.unit)} `, h("span", { class: "muted" }, text));
}

function roadSection(data) {
  const lvls = data.levels || [];
  if (!lvls.length) return null;
  const here = data.position?.level;
  const target = data.next_step?.exam || data.target_exam || "a2ltr";
  const cols = lvls.map(lv => {
    const passed = lv.passed === true;
    const taken = lv.taken_parts > 0;
    const badge = passed ? h("span", { class: "lv-badge good" }, t("lv_passed", { date: fmtDate(lv.first_taken) }))
      : lv.level === here ? h("span", { class: "lv-badge accent" }, t("lv_here"))
      : taken ? h("span", { class: "lv-badge" }, t("lv_parts_taken", { n: lv.taken_parts, of: lv.parts.length }))
      : (lv.level === "B1" && target !== "b1-keg") || (here && lv.level > here) ? h("span", { class: "lv-badge" }, t("lv_later")) : null;
    const forms = lv.forms.filter(f => f.ok).length;
    const body = [h("p", { class: "muted small" }, `${lvSpan(lv)} · ${forms ? t("lv_forms", { n: forms }) : t("lv_no_form")}`)];
    if (taken) body.push(h("ul", { class: "lv-parts small" }, lv.parts.map(partLine)));
    else body.push(h("p", { class: "small" }, t(lv.reached ? "lv_ready" : "lv_about", { level: lv.short, minutes: lv.minutes })));
    if (lv.level === "B1" && target !== "b1-keg") body.push(h("p", { class: "muted small" }, t("lv_b1_only")));
    if (lv.early && taken && !lv.offer_done) body.push(h("p", { class: "muted small" }, t("lv_early")));
    if (lv.offer_done && !state.demo) {
      body.push(h("p", { class: "small" }, t("lv_offer_done", { level: lv.short, span: lvSpan(lv) })),
        h("button", { class: "secondary small-btn", type: "button", onclick: async (ev) => {
          ev.currentTarget.disabled = true;
          try { await api(`/api/levels/${encodeURIComponent(lv.id)}/count-done`, {}); } catch { return showError(); }
          rerender();
        } }, t("lv_count_done")));
    }
    let btn = null;
    if (lv.running_run) btn = h("button", { class: "secondary small-btn", type: "button", onclick: () => go("mock", lv.running_run) }, t("lv_continue"));
    else if (lv.next_form) {
      const label = taken ? t("lv_another_form") : lv.reached ? t("lv_take", { level: lv.short }) : t("lv_try_early");
      btn = h("button", { class: "secondary small-btn", type: "button", onclick: () => runStep({ type: "mock_start", mock_id: lv.next_form }) }, label);
    } else if (lv.forms.length && !state.demo) {  // every form taken: the agent writes another (the level-test skill)
      btn = h("button", { class: "secondary small-btn", type: "button", onclick: () => runStep({ type: "coach", action: "level-test" }) }, t("lv_ask_form"));
    }
    return h("div", { class: "lv-col", "data-level": lv.level },
      h("h3", {}, lv.short, " ", badge), ...body, btn);
  });
  return h("section", { class: "panel ex-road" },
    h("div", { class: "panel-head" }, h("h2", {}, t("lv_title"))),
    h("p", { class: "muted small" }, t("lv_intro")),
    h("div", { class: "lv-cols" }, cols));
}

function whatWouldChange(u, e, step) {
  // The last column of a readiness row: what would give it a number, narrow it or lift it.
  const mine = step && step.exam === e.id && step.changes?.kind === "unit" && step.changes.id === u.unit;
  const practise = (label) => h("button", { class: "link-button", type: "button",
    onclick: () => runStep({ type: "exam_practice", exam: e.id, unit: u.unit }) }, label);
  let text;
  if (u.state === "no_evidence") {
    text = u.marked_by === "coach" ? t("wc_marks", { n: Math.max(1, u.evidence_needed - u.evidence) })
      : t("wc_tries", { n: Math.max(1, u.evidence_needed - u.evidence), level: e.level });
  } else if (u.state === "above") text = t("wc_holding");
  else if (u.state === "below") text = t("wc_below", { n: num(Math.max(0, u.pass_line - u.estimate)) });
  else text = t("wc_unclear");
  // only when there are exam tasks of this unit at the exam's level not yet seen (their first try counts)
  const unseen = e.coverage.tasks.filter(c => c.unit === u.unit).reduce((s, c) => s + c.unseen_at_level, 0);
  const more = u.marked_by !== "app" || u.state === "above" ? null
    : unseen ? practise(t("wc_practise")) : h("span", { class: "muted" }, t("wc_none_left"));
  return h("td", { class: "small" }, mine ? h("strong", {}, `${t("wc_next")}: `) : null, text, " ", more);
}

function readinessTable(e, step) {
  const r = e.readiness;
  const rows = r.units.map(u => h("tr", { class: `exam-unit ${u.state}` },
    h("td", {}, unitName(u.unit)),
    h("td", {}, stateMark(u.state, t(`state_${u.state}`))),
    h("td", { class: "ex-points" }, u.state === "no_evidence"
      ? h("span", { class: "muted small" }, u.marked_by === "coach" ? t("wc_have_marks", { n: u.evidence, need: u.evidence_needed }) : t("wc_have_tries", { n: u.evidence, need: u.evidence_needed }))
      : [readinessBar(u), h("span", { class: "num" }, `${num(u.estimate)} (${num(u.low)}–${num(u.high)})`)]),
    whatWouldChange(u, e, step)));
  return h("table", { class: "tbl ex-table" },
    h("thead", {}, h("tr", {}, h("th", {}, t("wc_part")), h("th", {}, t("wc_now")), h("th", {}, t("wc_points")), h("th", {}, t("wc_change")))),
    h("tbody", {}, rows));
}

async function renderExam() {
  closePopover();
  state.mock = null;
  let data;
  try { data = await api("/api/exam"); } catch { return showError(); }
  const step = data.next_step;
  const pos = data.position;
  const examCards = data.exams.map(e => {
    const r = e.readiness;
    const spec = (id) => e.units.find(x => x.id === id);
    const details = r.units.map(u => {
      const cov = e.coverage.tasks.filter(c => c.unit === u.unit);
      const mockLine = u.mock ? t("r_mock", { date: fmtDate(u.mock.date), points: num(u.mock.points), out_of: num(u.mock.out_of) })
        + (u.mock.closed_by === "time_away" ? ` · ${t("r_mock_away")}` : u.mock.unanswered ? ` · ${t("r_mock_unanswered", { n: u.mock.unanswered })}` : "")
        : t("r_untimed");
      return h("div", { class: `exam-unit ${u.state}` },
        h("p", { class: "small" }, h("strong", {}, unitName(u.unit)), " · ", unitLine(u)),
        h("p", { class: "muted small" }, u.state === "no_evidence" ? "" : t("r_evidence", { n: u.evidence, timed: u.timed, date: u.last ? fmtDate(u.last) : "–" }), " ", mockLine),
        h("details", { class: "coverage" }, h("summary", { class: "small" }, t("coverage_title")),
          h("ul", { class: "small" }, cov.map(c => {
            const task = spec(u.unit).tasks.find(x => x.id === c.id);
            return h("li", {}, `${tr(task.title)}: `, t("coverage_line", { tried: c.tried, available: c.available, unseen: c.unseen_at_level }),
              task.points_verified ? "" : ` (${t("points_unverified")})`);
          }))));
    });
    const beyond = e.coverage.beyond_a2.length
      ? h("details", { class: "coverage" }, h("summary", { class: "small" }, t("beyond_title")),
          h("ul", { class: "small" }, e.coverage.beyond_a2.map(b => h("li", { class: b.tried ? "" : "muted" },
            `${tr(b.title)}: `, b.tried ? t("beyond_tried", { n: b.tried, of: b.available }) : b.available ? t("beyond_unseen", { n: b.available }) : t("beyond_nothing")))))
      : null;
    const below = pos && ({ A1: 0, A2: 1, B1: 2, B2: 3 }[pos.level] ?? 0) < ({ A1: 0, A2: 1, B1: 2, B2: 3 }[e.level] ?? 1);
    return h("section", { class: "panel ex-card", "data-exam": e.id },
      h("div", { class: "panel-head" }, h("h2", {}, t("ex2_pass_title"))),
      h("p", { class: "muted small" }, tr(e.pass_rule.text), " ", t("ex2_first_tries", { level: e.level })),
      readinessTable(e, step),
      h("p", { class: "small ex-verdict-line" }, h("strong", {}, verdictText(r.verdict, e.short)),
        below ? ` ${t("ex2_expected", { level: e.level })}` : ""),
      h("details", { class: "ex-details" }, h("summary", {}, t("ex_details")), ...details, beyond,
        h("details", { class: "coverage" }, h("summary", { class: "small" }, t("technique_title")), e.units.map(techniqueBlock))),
      e.sessions_note ? h("p", { class: "muted small" }, tr(e.sessions_note)) : null,
      h("p", { class: "muted small" }, t("checked_on", { date: fmtDate(e.checked_at) })));
  });
  const ids = data.exams.map(e => e.id);
  let saved = null;
  try { saved = localStorage.getItem("gc-exam"); } catch { /* private mode */ }
  // with no choice of the learner's, the exam the next step aims at (the profile's target)
  homeExam = homeExam && ids.includes(homeExam) ? homeExam : ids.includes(saved) ? saved
    : ids.includes(step?.exam) ? step.exam : chosenExam(ids);
  examCards.forEach(c => { c.hidden = c.dataset.exam !== homeExam; });
  const exSwitch = ids.length > 1 ? h("div", { class: "lang-switch exam-switch", role: "group", "aria-label": t("exam") },
    ...data.exams.map(e => h("button", { type: "button", "aria-pressed": String(e.id === homeExam), onclick: (ev) => {
      homeExam = e.id;
      try { localStorage.setItem("gc-exam", e.id); } catch { /* fine */ }
      examCards.forEach(c => { c.hidden = c.dataset.exam !== homeExam; });
      ev.currentTarget.parentElement.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === ev.currentTarget)));
    } }, e.short))) : null;
  const target = data.exams.find(e => e.id === step?.exam) || data.exams.find(e => e.id === homeExam);
  const sub = [target ? tr(target.title) : null,
    pos ? t("ex2_at", { name: tr(pos.title) }) : null].filter(Boolean).join(" · ");
  fill(app, ...[...appBar("exam"),
    h("section", { class: "ex-head" },
      h("div", {}, h("p", { class: "eyebrow" }, t("nav_exam")), h("h1", {}, t("ex2_title")), h("p", { class: "muted" }, sub)),
      exSwitch),
    nextStepCard(data),
    roadSection(data),
    ...examCards,
    h("div", { class: "ex-two" }, mocksSection(data), planSection(data)),
    state.demo ? null : h("div", { class: "tile-actions ex-coach" },
      h("button", { class: "secondary small-btn", type: "button", onclick: () => window.oknos.openAction?.("plan", null) }, icon("coach"), t("ex_coach_plan")),
      h("button", { class: "secondary small-btn", type: "button", onclick: () => window.oknos.openAction?.("mock", null) }, icon("coach"), t("ex_coach_mock"))),
    h("p", { class: "progress-link" }, navLink("progress", [t("home_progress_link"), icon("arrow")], null, "tile-link")),
    h("p", { class: "muted small" }, t("exam_legal"))].filter(Boolean));  // in the demo the coach row is null
}

// ---------- progress: the learner's record as a dashboard (?progress, GET /api/progress, 2026-12-02) ----------

const LOCALE = () => (state.lang === "tr" ? "tr-TR" : "en-GB");
const intl = (n) => Math.round(n || 0).toLocaleString(LOCALE());
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dayOf = (iso) => new Date(`${iso}T12:00:00`);
const monthShort = (iso) => dayOf(iso).toLocaleDateString(LOCALE(), { month: "short" });
const weekdayShort = (iso) => dayOf(iso).toLocaleDateString(LOCALE(), { weekday: "narrow" });

function pgSvg(w, hgt, inner, label, cls = "") {
  // A chart: drawn in a viewBox, scaled to the panel's width; the label is what a screen reader hears.
  return svgEl(`<svg class="pg-chart ${cls}" viewBox="0 0 ${w} ${hgt}" role="img" aria-label="${esc(label)}">${inner}</svg>`);
}

function pgPanel(title, cls, ...body) {
  return h("section", { class: `pg-panel ${cls}` }, h("h2", {}, title), ...body);
}

function pgEmpty(text) {
  return h("p", { class: "pg-empty muted small" }, text);
}

function pgHeatLevel(d) {
  if (!d.answers) return d.read ? 1 : 0;
  return d.minutes < 5 ? 1 : d.minutes < 12 ? 2 : d.minutes < 25 ? 3 : 4;
}

function pgHeatmap(days, today) {
  // The calendar: a column per week (Monday on top), a square per day, darker for more minutes.
  const cell = 13, gap = 3, step = cell + gap, left = 0, top = 16;
  const weeks = Math.ceil(days.length / 7);
  let marks = "", months = "", lastMonth = "";
  days.forEach((d, i) => {
    const col = Math.floor(i / 7), row = i % 7;
    const x = left + col * step, y = top + row * step;
    const lvl = pgHeatLevel(d);
    const tip = d.answers ? t("pg_day_tip", { date: fmtDate(d.date), minutes: num(d.minutes), answers: d.answers })
      : d.read ? t("pg_day_read", { date: fmtDate(d.date) }) : t("grid_none", { date: fmtDate(d.date) });
    marks += `<rect class="pg-heat l${lvl}${d.date === today ? " today" : ""}${!d.answers && d.read ? " read" : ""}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3"><title>${esc(tip)}</title></rect>`;
    const m = d.date.slice(0, 7);
    if (row === 0 && m !== lastMonth) {
      if (lastMonth || d.date.slice(8) <= "07") months += `<text class="pg-axis" x="${x}" y="10">${esc(monthShort(d.date))}</text>`;
      lastMonth = m;
    }
  });
  return pgSvg(left + weeks * step, top + 7 * step, months + marks, t("pg_calendar"), "pg-heatmap");
}

function pgLegend() {
  return h("div", { class: "pg-legend small muted" }, t("pg_less"),
    ...[0, 1, 2, 3, 4].map(l => svgEl(`<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><rect class="pg-heat l${l}" width="13" height="13" rx="3"/></svg>`)),
    t("pg_more"));
}

function pgBars(values, { labels = [], line = null, fmt: f = intl, max = null, tips = [], cls = "", label = "" } = {}) {
  // Bars with a value above each, an optional dashed line (the plan's minutes), labels under some.
  const W = 600, H = 190, top = 22, bottom = 22, n = values.length, slot = W / n, bw = Math.min(30, slot * 0.6);
  const peak = max ?? Math.max(1, ...values.map(v => v || 0), line || 0);
  const y = (v) => top + (H - top - bottom) * (1 - (v || 0) / peak);
  let out = `<line class="pg-base" x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>`;
  values.forEach((v, i) => {
    const x = i * slot + (slot - bw) / 2;
    const tip = tips[i] ? `<title>${esc(tips[i])}</title>` : "";
    if (v === null || v === undefined) {
      out += `<line class="pg-none" x1="${x}" x2="${x + bw}" y1="${H - bottom - 2}" y2="${H - bottom - 2}">${tip}</line>`;
    } else {
      const top0 = y(v);
      out += `<rect class="pg-bar ${i === n - 1 ? "now" : ""}" x="${fmt(x)}" y="${fmt(top0)}" width="${fmt(bw)}" height="${fmt(Math.max(v ? 2 : 0, H - bottom - top0))}" rx="4">${tip}</rect>`;
      if (v) out += `<text class="pg-val" x="${fmt(x + bw / 2)}" y="${fmt(top0 - 6)}" text-anchor="middle">${esc(f(v))}</text>`;
    }
    if (labels[i]) out += `<text class="pg-axis" x="${fmt(x + bw / 2)}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>`;
  });
  if (line) out += `<line class="pg-goal" x1="0" x2="${W}" y1="${fmt(y(line))}" y2="${fmt(y(line))}"/>`;
  return pgSvg(W, H, out, label, `pg-bars ${cls}`);
}

function pgStat(value, label, sub = null, visual = null, cls = "", foot = null) {
  return h("div", { class: `pg-stat ${cls}` }, visual,
    h("div", {}, h("strong", { class: "pg-num" }, value), h("span", { class: "pg-label" }, label),
      sub ? h("span", { class: "small muted" }, sub) : null, foot));
}

function pgWeeks(p) {
  // Minutes, answers or accuracy, week by week: one chart, three views.
  const box = h("div", { class: "pg-weeks" });
  const views = ["minutes", "answers", "accuracy"];
  let view = "minutes";
  const labels = p.weeks.map((w, i) => (i % 2 === p.weeks.length % 2 ? "" : shortDate(w.start)));
  const tips = p.weeks.map(w => t("pg_week_tip", { date: fmtDate(w.start), minutes: w.minutes, answers: w.answers, days: w.days,
    pct: w.accuracy === null ? "–" : pct(w.accuracy) }));
  const paint = () => {
    const vals = p.weeks.map(w => view === "accuracy" ? (w.accuracy === null ? null : pct(w.accuracy)) : w[view]);
    const chart = pgBars(vals, { labels, tips, line: view === "minutes" ? p.budget_minutes_week : null, max: view === "accuracy" ? 100 : null,
      fmt: view === "accuracy" ? (v) => `${v}%` : intl, label: t(`pg_view_${view}`) });
    const sw = h("div", { class: "lang-switch pg-switch", role: "group", "aria-label": t("pg_weeks") },
      views.map(v => h("button", { type: "button", "aria-pressed": String(v === view), onclick: () => { view = v; paint(); } }, t(`pg_view_${v}`))));
    const note = view === "minutes" && p.budget_minutes_week ? t("pg_goal_line", { n: p.budget_minutes_week })
      : view === "accuracy" ? t("pg_accuracy_line") : t("pg_answers_line");
    box.replaceChildren(sw, chart, h("p", { class: "small muted" }, note));
  };
  paint();
  return box;
}

function pgWordsChart(weeks) {
  // Words met and words answered right at least once, week by week (the database keeps no past intervals).
  const W = 600, H = 170, top = 16, bottom = 22, n = weeks.length;
  const peak = Math.max(1, ...weeks.map(w => w.words_met));
  const x = (i) => 8 + (W - 60) * (n === 1 ? 1 : i / (n - 1));
  const y = (v) => top + (H - top - bottom) * (1 - v / peak);
  const path = (key) => weeks.map((w, i) => `${i ? "L" : "M"}${fmt(x(i))} ${fmt(y(w[key]))}`).join(" ");
  const area = (key) => `${path(key)} L${fmt(x(n - 1))} ${H - bottom} L${fmt(x(0))} ${H - bottom} Z`;
  const last = weeks[n - 1];
  let out = `<line class="pg-base" x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>`
    + `<path class="pg-area met" d="${area("words_met")}"/><path class="pg-line met" d="${path("words_met")}"/>`
    + `<path class="pg-area right" d="${area("words_right")}"/><path class="pg-line right" d="${path("words_right")}"/>`
    + `<circle class="pg-dot met" cx="${fmt(x(n - 1))}" cy="${fmt(y(last.words_met))}" r="4"/>`
    + `<circle class="pg-dot right" cx="${fmt(x(n - 1))}" cy="${fmt(y(last.words_right))}" r="4"/>`
    + `<text class="pg-val" x="${fmt(x(n - 1) + 9)}" y="${fmt(y(last.words_met) + 4)}">${intl(last.words_met)}</text>`
    + (last.words_right !== last.words_met ? `<text class="pg-val right" x="${fmt(x(n - 1) + 9)}" y="${fmt(Math.max(y(last.words_right) + 4, y(last.words_met) + 18))}">${intl(last.words_right)}</text>` : "");
  weeks.forEach((w, i) => { if (i % 3 === (n - 1) % 3) out += `<text class="pg-axis" x="${fmt(x(i))}" y="${H - 6}" text-anchor="middle">${esc(shortDate(w.start))}</text>`; });
  return pgSvg(W, H, out, t("pg_words_chart"), "pg-words-chart");
}

function pgStatusBar(c) {
  // Every word card now: known well, learned, learning, not seen yet.
  const parts = [["known", c.known], ["secure", c.secure], ["learning", c.learning], ["new", c.new]];
  return h("div", { class: "pg-status" },
    h("div", { class: "pg-status-bar", role: "img", "aria-label": parts.map(([k, n]) => `${t(STATUS_KEYS[k])}: ${n}`).join(", ") },
      parts.map(([k, n]) => n ? h("span", { class: `st-${k}`, style: `flex-grow:${n}`, title: `${t(STATUS_KEYS[k])}: ${n}` }) : null)),
    h("ul", { class: "pg-keys small" }, parts.map(([k, n]) => h("li", {}, h("i", { class: `st-${k}` }), `${t(STATUS_KEYS[k])} `, h("strong", {}, intl(n))))));
}

function pgDue(p) {
  const vals = p.due.map(d => d.words + d.other);
  const labels = p.due.map((d, i) => (i === 0 ? t("pg_today") : i % 2 ? "" : weekdayShort(d.date)));
  const tips = p.due.map((d, i) => t("pg_due_tip", { date: fmtDate(d.date), words: d.words, other: d.other }) + (i === 0 && p.overdue ? ` · ${t("pg_overdue", { n: p.overdue })}` : ""));
  return pgBars(vals, { labels, tips, label: t("pg_due"), cls: "pg-due" });
}

function pgCourse(c) {
  // Every lesson of the book as its ring; the current one stands out.
  return h("div", { class: "pg-rings" }, c.stages.map(st => {
    const name = stageName(st);
    // "Lesson 3 · Where do you live?": the number goes in the ring, the rest under it
    const m = name.match(/^\D*?(\d+)\s*[·:.\-–]\s*(.+)$/);
    const b = h("button", { type: "button", class: `pg-ring ${st.state}`, title: `${name} · ${t("stage_secure", { n: st.learned, total: st.core })}`,
      onclick: () => go("stage", st.id) },
      ropeRing(st.core ? st.learned / st.core : st.mastered ? 1 : 0, m ? m[1] : "", 46),
      h("span", { class: "pg-ring-name" }, m ? m[2] : name));
    if (st.state === "current") b.setAttribute("aria-current", "step");
    return b;
  }));
}

function pgAreas(p) {
  const rows = p.areas.filter(a => a.n).map(a => {
    const delta = a.enough && a.before !== null ? pct(a.accuracy) - pct(a.before) : null;
    return h("div", { class: "pg-area-row" },
      h("span", { class: "area-name" }, areaName(a.area)),
      a.enough ? h("span", { class: "area-bar" }, h("span", { style: `width:${a.accuracy * 100}%` })) : h("span", { class: "area-bar thin" }),
      h("span", { class: "small pg-area-num" }, a.enough ? t("pct", { pct: pct(a.accuracy) }) : t("pg_few", { n: a.n })),
      h("span", { class: `small pg-delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`, title: delta === null ? "" : t("pg_delta_tip", { pct: pct(a.before) }) },
        delta === null ? "" : delta === 0 ? "±0" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`));
  });
  return rows;
}

function pgSpark(u) {
  // A unit's estimate at the end of each of the last weeks, against its pass line; a gap where there was too little evidence.
  const W = 160, H = 40, pad = 4, n = u.trend.length;
  const x = (i) => pad + (W - 2 * pad) * (i / Math.max(1, n - 1));
  const y = (v) => pad + (H - 2 * pad) * (1 - Math.max(0, Math.min(1, v / u.points)));
  let d = "", open = false, dots = "";
  u.trend.forEach((p, i) => {
    if (p.estimate === null || p.estimate === undefined) { open = false; return; }
    d += `${open ? "L" : "M"}${fmt(x(i))} ${fmt(y(p.estimate))} `;
    open = true;
    if (i === n - 1) dots += `<circle class="pg-dot right" cx="${fmt(x(i))}" cy="${fmt(y(p.estimate))}" r="3"/>`;
  });
  if (!d) return h("span", { class: "pg-spark pg-no-trend small muted" }, t("pg_no_trend"));
  const line = `<line class="pg-goal" x1="0" x2="${W}" y1="${fmt(y(u.pass_line))}" y2="${fmt(y(u.pass_line))}"/>`;
  return pgSvg(W, H, line + `<path class="pg-line right" d="${d}"/>` + dots, t("pg_trend_label", { unit: unitName(u.unit) }), "pg-spark");
}

function pgReadiness(p) {
  const ids = Object.keys(p.readiness || {});
  if (!ids.length) return null;
  const box = h("div", {});
  const paint = () => {
    homeExam = homeExam && ids.includes(homeExam) ? homeExam : chosenExam(ids);
    const r = p.readiness[homeExam];
    const sw = ids.length > 1 ? h("div", { class: "lang-switch exam-switch", role: "group", "aria-label": t("exam") },
      ids.map(id => h("button", { type: "button", "aria-pressed": String(id === homeExam), onclick: () => {
        homeExam = id;
        try { localStorage.setItem("gc-exam", id); } catch { /* fine */ }
        paint();
      } }, p.readiness[id].short))) : null;
    box.replaceChildren(
      h("div", { class: "tile-top" }, h("p", { class: "weakest" }, verdictText({ state: r.verdict,
        ...Object.fromEntries(["below", "unclear", "no_evidence"].map(st => [st, r.units.filter(u => u.state === st).map(u => u.unit)])) }, r.short)), sw),
      h("div", { class: "pg-units" }, r.units.map(u => h("div", { class: "pg-unit" },
        h("span", { class: "area-name" }, unitName(u.unit)),
        readinessBar(u),
        pgSpark(u),
        stateMark(u.state, t(`state_${u.state}`))))),
      h("p", { class: "small muted" }, t("pg_trend_line")),
      navLink("exam", [t("home_exam_link"), icon("arrow")], null, "tile-link"));
  };
  paint();
  return box;
}

function pgWeak(p) {
  // The items missed most, each to hear or try again; "practise these" sends exactly the open ones shown
  // (2026-12-12), and the current lesson when none of them is open.
  if (!p.weak.length) return [pgEmpty(t("pg_weak_none"))];
  const keys = p.weak.filter(w => w.open !== false).map(w => w.item_key);
  const lesson = p.course?.current;
  return [h("p", { class: "small muted" }, t("pg_weak_window")),
    h("ul", { class: "pg-weak" }, p.weak.map(w => {
      const label = h("span", { class: "pg-weak-word" }, h("span", { class: "pg-weak-el", lang: "el" }, w.el),
        h("span", { class: "muted small" }, w.meaning || ""));
      return h("li", {},
        w.open !== false ? h("button", { type: "button", class: "pg-weak-try", title: t("pg_weak_try"),
          "aria-label": `${t("pg_weak_try")}: ${w.el}`, onclick: () => startSession("practice", [w.item_key]) }, label) : label,
        stateMark(w.last_right ? "unclear" : "below", t("pg_wrong_n", { n: w.wrong, tries: w.tries })),
        speakButton(w.say || w.el, true));
    })),
    keys.length
      ? h("button", { class: "primary small-btn", type: "button", onclick: () => startSession("practice", keys) },
        t("pg_weak_these", { n: keys.length }))
      : lesson ? h("button", { class: "secondary small-btn", type: "button", onclick: () => startSession("choose", [], { what: "all", stage: lesson, minutes: 10 }) },
        t("pg_weak_lesson")) : null];
}

const PG_VIEWS = ["minutes", "answers", "accuracy"];
const isoAdd = (iso, days) => { const d = dayOf(iso); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const dayLong = (iso) => dayOf(iso).toLocaleDateString(LOCALE(), { weekday: "short", day: "numeric", month: "short" });
const dayRange = (a, b) => `${dayOf(a).toLocaleDateString(LOCALE(), { day: "numeric", month: "short" })} – ${dayOf(b).toLocaleDateString(LOCALE(), { day: "numeric", month: "short" })}`;
const rightPct = (d) => (d.checked ? Math.round((100 * d.right) / d.checked) : null);  // right of checked; none checked: no number

function pgArea(a) {
  // One area of the last 30 days: its answers, its share right (only with enough evidence), the 30 days before,
  // and the practice that trains it.
  const route = a.area === "vocab" ? "words" : a.area.startsWith("verbs.") ? "verbs"
    : ({ "skill.reading": "reading", "skill.listening": "listening", "skill.writing": "writing", "skill.speaking": "speaking" }[a.area] || "tasks");
  const detail = h("div", { class: "pg-area-detail small", hidden: true },
    h("p", {}, a.enough ? t("pg_area_detail", { n: a.n, pct: pct(a.accuracy) }) : t("pg_area_few", { n: a.n })),
    a.before !== null ? h("p", { class: "muted" }, t("pg_delta_tip", { pct: pct(a.before) })) : null,
    h("button", { class: "secondary small-btn", type: "button", onclick: () => startSession("choose", [], { what: route, minutes: 5 }) },
      t("pg_area_practise", { area: areaName(a.area) })));
  const delta = a.enough && a.before !== null ? pct(a.accuracy) - pct(a.before) : null;
  const btn = h("button", { type: "button", class: "pg-area-row pg-area-btn", "aria-expanded": "false",
    onclick: () => { const open = detail.hidden; detail.hidden = !open; btn.setAttribute("aria-expanded", String(open)); } },
    h("span", { class: "area-name" }, areaName(a.area)),
    a.enough ? h("span", { class: "area-bar" }, h("span", { style: `width:${a.accuracy * 100}%` })) : h("span", { class: "area-bar thin" }),
    h("span", { class: "small pg-area-num" }, a.enough ? t("pct", { pct: pct(a.accuracy) }) : t("pg_few", { n: a.n })),
    h("span", { class: `small pg-delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}` },
      delta === null ? "" : delta === 0 ? "±0" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`));
  return h("div", { class: "pg-area-item" }, btn, detail);
}

function pgFold(title, sub, ...body) {
  // A folded row of supporting evidence: its title and one line say what it holds, the rest opens.
  return h("details", { class: "pg-fold" },
    h("summary", {}, h("span", { class: "pg-fold-title" }, h("strong", {}, title), sub ? h("span", { class: "small muted" }, sub) : null)),
    h("div", { class: "pg-fold-body" }, ...body));
}

async function renderProgress() {
  // Progress (2026-12-12, the redesign's §6): a week and its days to explore, the mistakes to retry beside them,
  // the current lesson, then the evidence folded into rows. The full calendar and trend are under "Compare weeks".
  resetScreens();
  let p;
  try { p = await api("/api/progress"); } catch { return showError(); }
  const today = p.today;
  const byDate = new Map(p.days.map(d => [d.date, d]));
  const weeks = p.weeks;  // Monday to Sunday, the last one this week
  let wi = weeks.length - 1, view = "minutes", day = today;

  const head = h("div", { class: "segmented pg-weekpick", role: "group", "aria-label": t("pg_week_pick") });
  const strip = h("section", { class: "pg-strip", "aria-live": "polite" });
  const weekBox = h("section", { class: "pg-panel pg-week" });

  function weekDays() {
    const start = weeks[wi].start;
    return [0, 1, 2, 3, 4, 5, 6].map(i => {
      const iso = isoAdd(start, i);
      return { date: iso, future: iso > today, ...(byDate.get(iso) || { answers: 0, minutes: 0, checked: 0, right: 0, read: false }) };
    });
  }

  function paintStrip() {
    const w = weeks[wi], days = weekDays();
    const checked = days.reduce((a, d) => a + d.checked, 0), right = days.reduce((a, d) => a + d.right, 0);
    const minutes = Math.round(days.reduce((a, d) => a + d.minutes, 0));
    const cell = (n, label) => h("div", { class: "pg-strip-cell" }, h("strong", {}, n), h("span", { class: "small muted" }, label));
    fill(strip,
      cell(t("minutes_n", { n: intl(minutes) }), p.budget_minutes_week ? t("pg_of_planned", { n: p.budget_minutes_week }) : t("pg_minutes_label")),
      cell(intl(w.answers), t("pg_answers")),
      cell(checked ? t("pct", { pct: Math.round((100 * right) / checked) }) : "–", t("pg_correct")));
  }

  function paintHead() {
    const pick = (i, label) => h("button", { type: "button", "aria-pressed": String(wi === i), onclick: () => { wi = i; day = null; paint(); } }, label);
    fill(head, weeks.length > 1 ? pick(weeks.length - 2, t("pg_last_week_btn")) : null, pick(weeks.length - 1, t("pg_this_week_btn")));
  }

  function dayLine(d) {
    if (!d) return t("pg_choose_day");
    if (d.future) return t("pg_day_future");
    if (!d.answers) return d.read ? t("pg_day_read_only") : t("pg_day_none");
    const pctRight = rightPct(d);
    return [t("minutes_n", { n: intl(d.minutes) }), d.checked ? t("pg_day_right", { right: d.right, checked: d.checked, pct: pctRight }) : t("pg_day_unchecked")]
      .join(" · ") + (d.read ? ` · ${t("pg_day_also_read")}` : "");
  }

  function paintWeek() {
    const days = weekDays();
    if (day && !days.some(d => d.date === day)) day = null;
    if (!day) day = [...days].reverse().find(d => !d.future && (d.answers || d.read))?.date || null;
    const value = (d) => d.future ? null : view === "accuracy" ? rightPct(d) : view === "answers" ? d.answers : Math.round(d.minutes);
    const peak = view === "accuracy" ? 100 : Math.max(1, ...days.map(d => value(d) || 0));
    const fmtV = (v) => v === null ? "–" : view === "accuracy" ? t("pct", { pct: v }) : intl(v);
    const bars = h("div", { class: "pg-days", role: "group", "aria-label": t("pg_choose_day") }, days.map(d => {
      const v = value(d);
      const label = `${dayLong(d.date)}: ${d.future ? t("pg_day_future") : dayLine(d)}`;
      return h("button", { type: "button", class: `pg-day${d.date === today ? " today" : ""}${d.future ? " future" : ""}`, "aria-pressed": String(d.date === day),
        "aria-label": label, disabled: d.future, onclick: () => { day = d.date; paintWeek(); weekBox.querySelector(".pg-day[aria-pressed=true]")?.focus(); } },
        h("span", { class: "pg-day-val", "aria-hidden": "true" }, d.future ? "" : view === "accuracy" && v === null && d.answers ? "–" : v === null ? (d.read ? "·" : "–") : fmtV(v)),
        h("span", { class: "pg-day-bar", "aria-hidden": "true" }, h("i", { style: `height:${v ? Math.max(4, (100 * v) / peak) : 0}%` })),
        h("span", { class: "pg-day-name", "aria-hidden": "true" }, dayOf(d.date).toLocaleDateString(LOCALE(), { weekday: "short" })),
        h("span", { class: "pg-day-num small muted", "aria-hidden": "true" }, String(Number(d.date.slice(8)))));
    }));
    const chosen = days.find(d => d.date === day);
    const views = h("div", { class: "segmented pg-views", role: "group", "aria-label": t("pg_weeks") },
      PG_VIEWS.map(v => h("button", { type: "button", "aria-pressed": String(v === view), onclick: () => { view = v; paintWeek(); weekBox.querySelector(".pg-views [aria-pressed=true]")?.focus(); } },
        t(`pg_view_${v}`))));
    fill(weekBox,
      h("div", { class: "pg-week-head" }, h("h2", {}, dayRange(days[0].date, days[6].date)), views),
      bars,
      h("div", { class: "pg-day-detail inset", role: "status" },
        chosen ? h("strong", {}, dayLong(chosen.date)) : null, h("span", { class: "small muted" }, dayLine(chosen))),
      compare);
  }

  // Compare weeks: the six-month calendar, the twelve weeks as a chart whose bars choose a week, and the same as a list
  const compare = h("details", { class: "pg-compare" }, h("summary", {}, t("pg_compare")),
    h("div", { class: "pg-compare-body" },
      pgHeatmap(p.days, today), h("div", { class: "pg-cal-foot" }, h("p", { class: "small muted" }, t("pg_cal_line")), pgLegend()),
      p.first ? pgEmpty(t("pg_weeks_empty")) : pgWeeks(p),
      h("table", { class: "pg-weeklist small" },
        h("caption", { class: "sr-only" }, t("pg_weeks")),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, t("pg_week_col")), h("th", { scope: "col" }, t("pg_view_minutes")),
          h("th", { scope: "col" }, t("pg_view_answers")), h("th", { scope: "col" }, t("pg_correct")))),
        h("tbody", {}, weeks.map((w, i) => h("tr", {},
          h("th", { scope: "row" }, h("button", { type: "button", class: "link-button", onclick: () => { wi = i; day = null; paint(); weekBox.scrollIntoView({ block: "nearest" }); } },
            dayRange(w.start, isoAdd(w.start, 6)))),
          h("td", {}, intl(w.minutes)), h("td", {}, intl(w.answers)), h("td", {}, w.accuracy === null ? "–" : t("pct", { pct: pct(w.accuracy) })))).reverse()))));

  function paint() { paintHead(); paintStrip(); paintWeek(); }

  // the current lesson and its next step
  const curSt = p.course?.stages.find(st => st.id === p.course.current);
  const book = curSt ? h("section", { class: "pg-book" },
    h("div", { class: "pg-book-head" }, h("h2", {}, t("pg_in_book")), navLink("book", [t("pg_all_lessons"), icon("arrow")], null, "tile-link")),
    h("div", { class: "pg-book-row" },
      ropeRing(curSt.core ? curSt.learned / curSt.core : 0, (stageName(curSt).match(/\d+/) || [""])[0], 46),
      h("div", { class: "pg-book-text" }, h("strong", {}, stageName(curSt)),
        h("span", { class: "small muted" }, [curSt.chapter_read ? t("pg_chapter_read") : t("pg_chapter_unread"),
          t("stage_secure", { n: curSt.learned, total: curSt.core })].join(" · "))),
      curSt.chapter_read
        ? h("button", { class: "secondary", type: "button", onclick: () => startChapterPractice(curSt.id) }, t("nav_practise_short"))
        : navLink("lesson", t("pg_read"), curSt.id, "secondary"))) : null;

  // the evidence, folded
  const dueToday = p.due[0].words + p.due[0].other, dueWeek = p.due.slice(0, 7).reduce((a, d) => a + d.words + d.other, 0);
  const areas = p.areas.filter(a => a.n);
  const ready = pgReadiness(p);
  const s = p.streak;
  const folds = [
    pgFold(t("pg_due"), dueWeek ? t("pg_due_short", { n: dueToday, week: dueWeek }) : t("pg_due_none_short"),
      dueWeek ? [pgDue(p), h("p", { class: "small muted" }, t("pg_due_line", { n: dueToday, week: dueWeek })),
        dueToday ? h("button", { class: "secondary small-btn", type: "button", onclick: () => startSession("choose", [], { what: "review", minutes: 10 }) }, t("pg_review_now")) : null]
        : pgEmpty(t("pg_due_empty"))),
    pgFold(t("pg_words_verbs"), t("pg_words_short", { learning: intl(p.words.learning), learned: intl(p.words.learned) }),
      pgStatusBar(p.words),
      h("p", { class: "small muted" }, t("pg_learned_scope", { n: intl(p.words.learned), total: intl(p.words.total) })),
      p.weeks.some(w => w.words_met) ? [pgWordsChart(p.weeks), h("div", { class: "pg-keys small" },
        h("span", {}, h("i", { class: "met" }), t("pg_words_met")), h("span", {}, h("i", { class: "right" }), t("pg_words_right")))] : null,
      p.verbs.total ? h("p", { class: "small muted" }, t("pg_verbs_line", { learned: intl(p.verbs.learned), total: intl(p.verbs.total), known: intl(p.verbs.known) })) : null,
      h("p", { class: "pg-links" }, navLink("words", [t("pg_open_words"), icon("arrow")], null, "tile-link"), navLink("verbs", [t("pg_open_verbs"), icon("arrow")], null, "tile-link"))),
    pgFold(t("pg_areas"), t("pg_last_30"),
      areas.length ? h("div", { class: "pg-area-list" }, areas.map(pgArea)) : pgEmpty(t("pg_areas_empty")),
      p.stats?.retention?.n >= 10 ? h("p", { class: "muted small" }, t("retention_line", { pct: pct(p.stats.retention.rate), n: p.stats.retention.n })) : null,
      p.stats?.lookups_30 ? h("p", { class: "muted small" }, t("lookups_line", { n: p.stats.lookups_30 })) : null),
    ready ? pgFold(t("pg_readiness"), null, ready) : null,
    pgFold(t("pg_all_time"), t("pg_all_time_short", { days: intl(p.totals.days), answers: intl(p.totals.answers) }),
      h("div", { class: "pg-stats" },
        pgStat(t("pg_days_n", { n: s.current }), t("pg_streak"), s.best ? t("pg_best", { n: s.best }) : t("pg_streak_none")),
        pgStat(intl(p.totals.answers), t("pg_answers"), p.totals.accuracy === null ? t("pg_no_answers") : t("pg_right_pct", { pct: pct(p.totals.accuracy) })),
        pgStat(intl(p.totals.days), t("pg_days"), p.since ? t("pg_since", { date: fmtDate(p.since) }) : t("pg_not_yet"))),
      p.course ? [h("p", { class: "small muted" }, t("pg_course_line", { done: p.course.stages_done, total: p.course.stages_total,
        read: p.course.chapters_read, chapters: p.course.chapters_total })), pgCourse(p.course)] : null),
  ];

  paint();
  fill(app, ...appBar("progress"),
    h("section", { class: "pr-head pr-head-row pg-head2" },
      h("div", {}, h("p", { class: "eyebrow" }, t("nav_group_record")), h("h1", {}, t("nav_progress"))), head),
    p.first ? h("p", { class: "muted pg-first" }, t("pg_sub_first")) : null,
    strip,
    h("div", { class: "pg-top" }, weekBox,
      h("section", { class: "pg-missed", "aria-labelledby": "pg-missed-title" }, h("h2", { id: "pg-missed-title" }, t("pg_weak")), ...pgWeak(p))),
    book,
    h("div", { class: "pg-folds" }, folds));
}

// ---------- mock exams ----------

function answersButton(sectionId) {
  // A closed section's questions with the right answer and why: feedback is what makes a test teach
  // (docs/design/EXAM-AND-LEVEL-TESTS.md §3.1). Never shown while the section is open.
  const btn = h("button", { class: "secondary small-btn", type: "button", "aria-expanded": "false" }, t("mock_answers"));
  btn.onclick = async () => {
    const li = btn.closest("li");
    const open = li.querySelector(".mock-review");
    if (open) { open.remove(); btn.setAttribute("aria-expanded", "false"); return; }
    let data;
    try { data = await api(`/api/mock-sections/${sectionId}/review`); } catch { return showError(); }
    const blocks = data.items.map(it => h("div", { class: "mr-item" },
      it.rubric ? h("p", { class: "muted small" }, tr(it.rubric)) : null,
      h("ul", { class: "mr-qs" }, it.questions.map(q => h("li", {},
        h("i", { class: `dot ${q.right === true ? "good" : q.right === false ? "bad" : ""}`, "aria-hidden": "true" }),
        h("span", { class: "sr-only" }, q.right === true ? t("mock_right") : q.right === false ? t("mock_wrong") : t("mock_unanswered")),
        h("span", { lang: "el" }, q.q), " → ", h("strong", { lang: "el" }, q.answer)))),
      it.explain ? h("p", { class: "small" }, tr(it.explain)) : null));
    li.append(h("div", { class: "mock-review" }, ...blocks));
    btn.setAttribute("aria-expanded", "true");
  };
  return btn;
}

async function renderMockRun(runId) {
  closePopover();
  state.mock = null;
  let run;
  try { run = await api(`/api/mock-runs/${runId}`); } catch { return showError(); }
  let exam = null;
  try { exam = (await api("/api/exam")).exams.find(e => e.id === run.blueprint); } catch { /* names only */ }
  const open = run.sections.find(s => s.state === "open");
  const rows = run.sections.map(s => {
    const res = s.result;
    let status;
    if (s.state === "not_started") status = t("mock_not_started", { minutes: s.minutes });
    else if (s.state === "open") status = t("mock_open");
    else if (res?.points != null) status = t("mock_points_line", { points: num(res.points), out_of: num(res.out_of), line: num(s.pass_line) });
    else if (res?.status === "waiting_for_coach") status = t("mock_waiting");
    else status = t("mock_not_scored");
    const notes = [];
    if (s.closed_by === "time") notes.push(t("mock_closed_time"));
    if (s.closed_by === "time_away") notes.push(t("mock_closed_away"));
    if (res?.unanswered) notes.push(t("r_mock_unanswered", { n: res.unanswered }));
    if (res?.not_recorded) notes.push(t("mock_not_recorded", { n: res.not_recorded }));
    const can = run.status === "running" && (s.state === "open" || (s.state === "not_started" && !open));
    const li = h("li", { class: `mock-sec ${s.state}` },
      h("div", {}, h("strong", {}, unitName(s.unit)), h("p", { class: "small" }, status),
        notes.length ? h("p", { class: "muted small" }, notes.join(" · ")) : null),
      can ? h("button", { class: "primary", type: "button", onclick: () => s.state === "open" ? openMockSection(s.section_id) : mockIntro(run, s, exam) },
        s.state === "open" ? t("mock_continue") : t("mock_start_section"))
      : s.state === "closed" && res?.points != null ? answersButton(s.section_id) : null);
    return li;
  });
  const total = run.would_pass === null
    ? t(run.verdict_note === "unscored_parts_decide" ? "mock_total_undecided" : "mock_total_partial",
        { points: num(run.total), out_of: num(run.total_out_of) })
    : t(run.would_pass ? "mock_total_pass" : "mock_total_fail", { points: num(run.total), out_of: num(run.total_out_of) });
  fill(app, ...appBar("exam"), crumb("exam", t("nav_exam")),
    h("section", { class: "summary" }, h("h1", {}, tr(run.title) || `${exam?.short || run.blueprint} · ${t("mock")}`),
      h("p", { class: "muted" }, t(run.status === "running" ? "mock_run_line" : "mock_run_done")),
      h("ol", { class: "mock-sections" }, rows),
      h("p", { class: "line" }, total),
      run.status === "running" ? h("p", {}, h("button", { class: "link-button small", type: "button", onclick: async () => {
        if (!confirm(t("mock_abandon_confirm"))) return;
        await api(`/api/mock-runs/${run.run_id}/abandon`, {}).catch(() => {});
        renderMockRun(run.run_id);
      } }, t("mock_abandon"))) : null));
}

function mockIntro(run, s, exam) {
  // Before the clock starts: how long, what the tasks are, and the technique for this section.
  const unit = exam?.units.find(u => u.id === s.unit);
  const lines = unit ? ((state.lang === "tr" && unit.technique.tr?.length) ? unit.technique.tr : unit.technique.en) : [];
  const start = h("button", { class: "start", type: "button", onclick: async () => {
    start.disabled = true;
    try {
      const view = await api(`/api/mock-runs/${run.run_id}/sections/${encodeURIComponent(s.unit)}`, {});
      enterMockSection(view);
    } catch { showError(); }
  } }, t("mock_begin", { minutes: s.minutes }));
  fill(app, topbarBack(() => renderMockRun(run.run_id)),
    h("section", { class: "summary" }, h("h1", {}, unitName(s.unit)),
      h("p", { class: "line" }, t("mock_intro", { minutes: s.minutes, items: s.items, points: num(s.points) })),
      // an older official paper may split the unit's points its own way (the section's task_points)
      unit ? h("ul", {}, unit.tasks.filter(tk => !s.task_points || tk.id in s.task_points).map(tk =>
        h("li", {}, `${tr(tk.title)} · ${num(s.task_points ? s.task_points[tk.id] : tk.points)} ${t("points")}`))) : null,
      lines.length ? h("div", { class: "coach-note" }, h("p", { class: "small" }, h("strong", {}, t("technique_title"))),
        h("ul", { class: "small" }, lines.map(l => h("li", {}, l)))) : null,
      h("p", { class: "muted small" }, t("mock_rules")),
      start));
}

async function openMockSection(sectionId) {
  let view;
  try { view = await api(`/api/mock-sections/${sectionId}`); } catch { return showError(); }
  enterMockSection(view);
}

function enterMockSection(view) {
  if (view.closed) return mockSectionResult(view);
  clearInterval(state.mock?.timer);
  state.mock = { ...view, index: 0, plays: {}, deadline: performance.now() + view.remaining_seconds * 1000 / 1, timer: null };
  // The server's clock decides; this countdown only shows it (and hands the section in at 0).
  state.mock.timer = setInterval(tickMock, 500);
  state.session = { session_id: view.session_id, cards: view.cards, index: 0, total: view.cards.length, done: 0 };
  renderCard();
}

function fmtClock(sec) {
  const s = Math.ceil(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function tickMock() {
  if (!state.mock) return;
  // With a speeded-up clock (development), real seconds count for `speed` exam seconds.
  const left = Math.max(0, (state.mock.deadline - performance.now()) / 1000);
  const el = document.getElementById("mock-clock");
  if (el) {
    el.textContent = fmtClock(left * (state.mock.speed || 1));
    el.classList.toggle("low", left * (state.mock.speed || 1) < 300);
  }
  if (left <= 0) closeMockSection("time");
}

function mockFrame(body) {
  const m = state.mock;
  const nav = h("div", { class: "mock-nav", role: "navigation", "aria-label": t("mock_questions") },
    m.cards.map((c, i) => h("button", { type: "button", class: `qn${i === m.index ? " current" : ""}${m.answers[c.item_key] ? " done" : ""}`,
      "aria-label": t("mock_question_n", { n: i + 1 }), onclick: () => gotoMock(i) }, String(i + 1))));
  const clock = h("span", { id: "mock-clock", class: "mock-clock", role: "timer", "aria-live": "off" },
    fmtClock(Math.max(0, (m.deadline - performance.now()) / 1000) * (m.speed || 1)));
  const last = m.index >= m.cards.length - 1;
  const foot = h("div", { class: "actions mock-foot" },
    m.index > 0 ? h("button", { class: "secondary", type: "button", onclick: () => gotoMock(m.index - 1) }, t("mock_prev")) : null,
    !last ? h("button", { class: "secondary", type: "button", onclick: () => gotoMock(m.index + 1) }, t("mock_next")) : null,
    h("button", { class: "primary", type: "button", onclick: () => {
      const missing = m.cards.filter(c => !m.answers[c.item_key]).length;
      if (confirm(missing ? t("mock_hand_in_missing", { n: missing }) : t("mock_hand_in_confirm"))) closeMockSection("learner");
    } }, t("mock_hand_in")));
  return [
    h("header", { class: "topbar" }, h("span", { class: "muted small" }, `${unitName(m.unit)} · ${t("progress", { done: m.index + 1, total: m.cards.length })}`), clock),
    nav, body, foot,
  ];
}

function gotoMock(i) {
  state.mock.index = i;
  state.session.index = i;
  renderCard();
}

function mockRestore(card, body) {
  // A saved answer is not shown again as clicks; a line says it is saved, and answering again replaces it.
  const saved = state.mock.answers[card.item_key];
  const slot = body.querySelector(".slot");
  if (!saved) return;
  if (card.type === "write" && saved.text) {
    const input = body.querySelector("textarea");
    if (input) { input.convert = false; input.value = saved.text; input.dispatchEvent(new Event("input")); input.convert = true; }
  }
  if (Number.isInteger(saved.choice)) body.querySelector(`.option[data-index="${saved.choice}"]`)?.classList.add("chosen");
  if (slot) slot.replaceChildren(h("p", { class: "saved-note small" }, t("mock_saved_already")));
}

async function mockSave(response, ui = {}) {
  const m = state.mock;
  const card = state.card.data;
  try {
    await api(`/api/mock-sections/${m.section_id}/answer`, { item_key: card.item_key, response });
  } catch {
    // 409: time ran out on the server. Show what happened instead of an error.
    return openMockSection(m.section_id);
  }
  m.answers[card.item_key] = response;
  document.querySelectorAll(".mock-nav .qn")[m.index]?.classList.add("done");
  if (ui.quiet) return;
  const slot = app.querySelector(".slot");
  const last = m.index >= m.cards.length - 1;
  if (slot) {
    // replaceChildren would write a null as the text "null" (on the last card)
    slot.replaceChildren(...[h("p", { class: "saved-note small" }, t("mock_saved")),
      !last ? h("div", { class: "actions" }, h("button", { class: "primary", type: "button", id: "next", onclick: () => gotoMock(m.index + 1) }, t("mock_next"))) : null].filter(Boolean));
    document.getElementById("next")?.focus();
  }
  if (card.type === "mcq" || card.type === "vocab") {
    app.querySelectorAll(".option").forEach((b, i) => b.classList.toggle("chosen", i === ui.pickedIndex));
  }
}

async function closeMockSection(by) {
  const m = state.mock;
  if (!m || m.closing) return;
  m.closing = true;
  clearInterval(m.timer);
  // A writing draft still being typed is saved first.
  const ta = app.querySelector(".card.write textarea");
  if (ta && ta.value.trim()) await mockSave({ text: ta.value }, { quiet: true }).catch(() => {});
  let view;
  try { view = await api(`/api/mock-sections/${m.section_id}/close`, { by }); } catch { return showError(); }
  mockSectionResult(view);
}

function mockSectionResult(view) {
  clearInterval(state.mock?.timer);
  state.mock = null;
  state.session = null;
  state.card = null;
  const r = view.result || {};
  const lines = [];
  if (view.closed_by === "time") lines.push(h("p", {}, t("mock_closed_time")));
  if (view.closed_by === "time_away") lines.push(h("p", { class: "warn" }, t("mock_closed_away")));
  if (r.points != null) lines.push(h("p", { class: "line" }, t("mock_points", { points: num(r.points), out_of: num(r.out_of) })));
  else if (r.submissions?.length) lines.push(h("p", { class: "line" }, t("mock_waiting")));
  for (const [id, tk] of Object.entries(r.tasks || {})) {
    lines.push(h("p", { class: "muted small" }, `${id.split(".").pop()}: ${num(tk.points)}/${num(tk.out_of)}`));
  }
  if (r.unanswered) lines.push(h("p", { class: "muted" }, t("r_mock_unanswered", { n: r.unanswered })));
  if (r.not_recorded) lines.push(h("p", { class: "muted" }, t("mock_not_recorded", { n: r.not_recorded })));
  const back = h("button", { class: "primary", type: "button", onclick: () => renderMockRun(view.run_id) }, t("mock_back_to_run"));
  fill(app, h("header", { class: "topbar" }, wordmark()),
    h("section", { class: "summary" }, h("h1", {}, `${unitName(view.unit)}: ${t("mock_section_done")}`), ...lines,
      h("p", { class: "muted small" }, t("mock_review_hint")), h("div", { class: "actions" }, back)));
  back.focus();
}

// ---------- keyboard shortcuts ----------

document.addEventListener("keydown", (e) => {
  if (!state.card || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.matches?.("input, textarea")) return;
  if (e.shiftKey && /^Digit[1-9]$/.test(e.code)) {  // Shift+1–4: hear that option, before or after answering
    const s = cardRoot().querySelector(`.opt-speak[data-index="${Number(e.code.slice(5)) - 1}"]`);
    if (s) { e.preventDefault(); s.click(); }
  } else if (!state.card.answered && /^[1-9]$/.test(e.key)) {
    const b = cardRoot().querySelector(`.option[data-index="${Number(e.key) - 1}"]`);
    if (b && !b.disabled) { e.preventDefault(); b.click(); }
  } else if (state.card.answered && e.key === "Enter") {
    const next = document.getElementById("next");
    if (next && document.activeElement !== next) { e.preventDefault(); next.click(); }
  }
});

// ---------- podcast lessons (learner/podcasts/, served by src/oknos/podcast.py; docs/PODCASTS.md) ----------
// The Podcast screen is the Book's course navigator with the lesson's episode in its panel (2026-12-12, the
// UI redesign §3): each lesson's episode by (course, stage), the learner's explanation language first; what
// was listened to, kept on this computer's database (POST /api/podcasts/<id>/listen), so the phone and the
// computer agree; the personal reviews under the lessons they cover and by date. Listening is never an answer.

const POD_RATES = [0.8, 1, 1.25];
const podState = { listens: {}, episodes: [] };  // the last /api/podcasts: what was heard, and every episode

function podTime(s) {
  s = Math.max(0, Math.round(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function podTitle(ep) {
  return tr(ep.title) || ep.id;
}

function podStore(key, value) {
  // Where the learner stopped and the speed, on this device: the place to fall back on without the server.
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(`oknos-pod-${key}`) || "null");
    localStorage.setItem(`oknos-pod-${key}`, JSON.stringify(value));
  } catch { /* private mode: it starts from the beginning */ }
  return null;
}

function podListenLink(id, cls = "tile-link") {
  return navLink("podcast", [icon("headphones"), t("pod_listen")], id, cls);
}

function podHeard(ep) {
  // {status: listened | in_progress | unplayed, position, earlier}
  return podState.listens[ep.id] || { status: "unplayed", position: 0 };
}

function podStatusText(ep) {
  const l = podHeard(ep);
  return l.status === "listened" && l.earlier ? t("pod_st_earlier") : t(`pod_st_${l.status}`);
}

function podListenLine(ep) {
  return [t("pod_minutes", { n: Math.max(1, Math.round((ep.seconds || 0) / 60)) }), podStatusText(ep)].join(" · ");
}

function podStatusIcon(ep) {
  const s = ep ? podHeard(ep).status : "none";
  const el = icon(s === "listened" ? "check" : "headphones");
  el.classList.add("pod-st-icon", `pod-st-${s}`);
  if (ep) el.dataset.podIcon = ep.id;
  return el;
}

function podRefresh(id) {
  // A listen saved: every status shown for this episode follows (the tree's row, the panel, the reviews).
  const ep = podState.episodes.find(e => e.id === id);
  if (!ep) return;
  for (const el of document.querySelectorAll(`[data-pod-status="${CSS.escape(id)}"]`)) {
    el.textContent = podStatusText(ep);
    el.className = el.className.replace(/\bpod-st-\w+/g, "").trim() + ` pod-st-${podHeard(ep).status}`;
  }
  for (const el of document.querySelectorAll(`[data-pod-icon="${CSS.escape(id)}"]`)) el.replaceWith(podStatusIcon(ep));
  for (const el of document.querySelectorAll(`[data-pod-mark="${CSS.escape(id)}"]`)) el.dispatchEvent(new Event("pod-refresh"));
  for (const el of document.querySelectorAll(".cn-level-count")) el.recount?.();
  podSyncButtons();
}

async function podSaveListen(ep, event, position = null, extra = {}) {
  try {
    const row = await api(`/api/podcasts/${encodeURIComponent(ep.id)}/listen`, { event, position, rendered: ep.rendered, ...extra });
    podState.listens[ep.id] = row;
    podRefresh(ep.id);
    return row;
  } catch { return null; /* offline: the place is still kept on this device */ }
}

function podStatusSpan(ep, cls = "") {
  const s = h("span", { class: `pod-status ${cls} pod-st-${podHeard(ep).status}`, "data-pod-status": ep.id }, podStatusText(ep));
  return s;
}

// ---------- the one podcast player: a dock fixed to the bottom of the window ----------
// Every episode plays in the dock, on every screen, its own panel included: the panel's Play, skips, speed,
// parts and text drive the dock's <audio>, so the player never scrolls out of view and nothing is handed over
// when the screen changes (2026-12-06). The dock stays until it is closed. It keeps the place (every 15 s of
// play, on pause, on leaving) in the database and on the device, and an episode played to its end is listened.

const podDock = { el: null, audio: null, title: null, ep: null, startAt: null };
const podDetails = new Map();  // episode id -> its episode.json (parts, lines), fetched once

function podAudioFor(id) {
  return [...document.querySelectorAll("audio[data-pod]")].find(a => a.dataset.pod === id) || null;
}

function podPlayLabel(id) {
  const ep = podState.episodes.find(e => e.id === id);
  const l = ep ? podHeard(ep) : null;
  return t(l?.status === "listened" ? "pod_play_again" : l?.status === "in_progress" ? "pod_resume" : "pod_play");
}

function podSyncButtons() {
  for (const b of document.querySelectorAll(".pod-play[data-pod]")) {
    const a = podAudioFor(b.dataset.pod);
    const on = !!a && !a.paused;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.replaceChildren(icon(on ? "pause" : "play"), on ? t("pod_pause") : podPlayLabel(b.dataset.pod));
  }
}

function podFollowText(audio) {
  // Mark the part and the line being spoken in an open text of this episode, and keep the line in view.
  for (const list of document.querySelectorAll(".pod-parts[data-pod]")) {
    if (list.dataset.pod !== audio.dataset.pod) continue;
    let cur = null;
    for (const li of list.querySelectorAll("li[data-t]")) if (Number(li.dataset.t) <= audio.currentTime + 0.2) cur = li;
    for (const li of list.querySelectorAll("li[data-t]")) li.classList.toggle("now", li === cur);
  }
  for (const panel of document.querySelectorAll(".pod-text[data-pod]")) {
    if (panel.dataset.pod !== audio.dataset.pod || !panel.closest("details")?.open) continue;
    const rows = panel.querySelectorAll("li[data-t]");
    let cur = null;
    for (const li of rows) if (Number(li.dataset.t) <= audio.currentTime + 0.1) cur = li;
    if (cur && !cur.classList.contains("now")) {
      for (const li of rows) li.classList.toggle("now", li === cur);
      if (!audio.paused) panel.scrollTo({ top: Math.max(0, cur.offsetTop - panel.clientHeight / 3), behavior: "smooth" });
    }
  }
  for (const el of document.querySelectorAll(`[data-pod-pos="${CSS.escape(audio.dataset.pod)}"]`)) {
    if (audio.duration) el.textContent = t("pod_at", { at: podTime(audio.currentTime), total: podTime(audio.duration) });
  }
}

for (const type of ["play", "pause", "ended", "timeupdate"]) {
  // Media events do not bubble, but the capture phase on the document sees them all.
  document.addEventListener(type, (e) => {
    const a = e.target;
    if (!(a instanceof HTMLAudioElement) || !a.dataset.pod) return;
    if (type === "play") for (const other of document.querySelectorAll("audio")) if (other !== a) other.pause();
    if (type === "timeupdate") podFollowText(a);
    else podSyncButtons();
  }, true);
}

function podPlayedTheEnd(audio) {
  // Seeking to the end is not listening: the last 15 seconds must have been played.
  const end = audio.duration;
  if (!end) return false;
  for (let i = 0; i < audio.played.length; i++) {
    if (audio.played.start(i) <= Math.max(0, end - 15) && audio.played.end(i) >= end - 1) return true;
  }
  return false;
}

function podDockClose() {
  if (!podDock.el) return;
  if (podDock.ep && podDock.audio.currentTime > 0) {
    podStore(podDock.ep.id, { t: podDock.audio.currentTime, rendered: podDock.ep.rendered });
    podSaveListen(podDock.ep, "progress", podDock.audio.currentTime);
  }
  podDock.audio.pause();
  podDock.audio.removeAttribute("src");
  podDock.audio.removeAttribute("data-pod");
  podDock.startAt = null;
  podDock.audio.load();
  podDock.el.hidden = true;
  podDock.ep = null;
  document.body.classList.remove("pod-docked");
  podSyncButtons();
}

function podDockLoad(ep) {
  if (!podDock.el) {
    const audio = h("audio", { controls: "", preload: "metadata" });
    let lastSave = 0;
    const save = (toServer = true) => {
      const ep = podDock.ep;
      if (!ep || audio.currentTime < 1) return;
      podStore(ep.id, { t: audio.currentTime, rendered: ep.rendered });
      if (toServer) podSaveListen(ep, "progress", audio.currentTime);
    };
    audio.addEventListener("loadedmetadata", () => {
      const ep = podDock.ep;
      const rate = Number(podStore("rate")) || 1;
      audio.playbackRate = POD_RATES.includes(rate) ? rate : 1;
      // Start where the panel asked, else where the learner stopped (the database first, then this device).
      const heard = ep && podState.listens[ep.id];
      const local = ep && podStore(ep.id);
      const at = heard && heard.status !== "listened" && heard.position > 5 ? heard.position
        : local && local.rendered === ep?.rendered && local.t > 5 && !(heard?.status === "listened") ? local.t : 0;
      if (podDock.startAt !== null) { audio.currentTime = podDock.startAt; podDock.startAt = null; }
      else if (audio.currentTime < 1 && at > 5 && at < audio.duration - 10) audio.currentTime = at;
    });
    audio.addEventListener("timeupdate", () => {
      if (Math.abs(audio.currentTime - lastSave) > 15) { lastSave = audio.currentTime; save(); }
    });
    audio.addEventListener("pause", () => { if (!audio.ended) save(); });
    audio.addEventListener("ended", () => {
      const ep = podDock.ep;
      if (!ep) return;
      podStore(ep.id, { t: 0, rendered: ep.rendered });
      if (podPlayedTheEnd(audio)) podSaveListen(ep, "ended");
      else podSaveListen(ep, "progress", audio.currentTime);
    });
    // Leaving the page (a phone locks, a tab closes): the place goes to the server once more.
    window.addEventListener("pagehide", () => {
      const ep = podDock.ep;
      if (!ep || audio.currentTime < 1 || audio.ended) return;
      podStore(ep.id, { t: audio.currentTime, rendered: ep.rendered });
      try {
        navigator.sendBeacon(`/api/podcasts/${encodeURIComponent(ep.id)}/listen`, new Blob([JSON.stringify(
          { event: "progress", position: audio.currentTime, rendered: ep.rendered })], { type: "application/json" }));
      } catch { /* the device keeps it */ }
    });
    podDock.title = h("div", { class: "pod-dock-title" });
    podDock.el = h("div", { class: "pod-dock", role: "region", "aria-label": t("pod_title") },
      h("div", { class: "pod-dock-in" }, podDock.title,
        h("button", { type: "button", class: "pod-dock-close", "aria-label": t("pod_close"), title: t("pod_close"), onclick: podDockClose },
          icon("close")),
        audio));
    podDock.audio = audio;
    document.body.append(podDock.el);
    if ("mediaSession" in navigator) {
      // The phone's lock screen: its skip buttons move the dock.
      try {
        navigator.mediaSession.setActionHandler("seekbackward", () => { audio.currentTime = Math.max(0, audio.currentTime - 10); });
        navigator.mediaSession.setActionHandler("seekforward", () => { audio.currentTime += 10; });
      } catch { /* not every browser has these */ }
    }
  }
  if (podDock.ep?.id !== ep.id) {
    podDock.audio.pause();
    podDock.ep = ep;
    podDock.audio.dataset.pod = ep.id;
    podDock.audio.src = `/podcasts/${encodeURIComponent(ep.id)}.mp3`;
    podDock.title.replaceChildren(icon("headphones"), navLink("podcast", podTitle(ep), ep.id));
    if ("mediaSession" in navigator && "MediaMetadata" in window) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: podTitle(ep), artist: "Oknos", album: t("pod_title") });
    }
  }
  podDock.el.hidden = false;
  document.body.classList.add("pod-docked");
  return podDock.audio;
}

function podPlay(ep, at = null) {
  // Play or pause this episode in the dock (loading it there if another one is in it); with `at`, play
  // from that second. Nothing plays until the learner asks.
  const a = podDockLoad(ep);
  if (at !== null) {
    at = Math.max(0, at);
    if (a.readyState >= 1) a.currentTime = at;
    else podDock.startAt = at;  // the dock's loadedmetadata puts it there
    a.play().catch(() => {});
  } else if (a.paused) a.play().catch(() => {});
  else a.pause();
}

function podSkip(ep, secs) {
  // Ten seconds back or on, in this episode (it starts playing if it was not).
  const a = podAudioFor(ep.id);
  if (!a || a.readyState < 1) return podPlay(ep);  // not loaded yet: start where the learner stopped
  podPlay(ep, a.currentTime + secs);
}

function podLineItems(lines, jump) {
  return (lines || []).map(l => {
    const row = h("li", { class: `pod-line lang-${l.lang}` },
      h("button", { type: "button", class: "pod-time link-button", onclick: () => jump(l.t), "aria-label": t("pod_play_from", { time: podTime(l.t) }) }, podTime(l.t)),
      h("span", { lang: l.lang }, l.who ? h("span", { class: "pod-who" }, `${l.who}: `) : null, l.say,
        l.speed ? h("span", { class: "small muted" }, ` (${t("pod_slow")})`) : null));
    row.dataset.t = l.t;
    return row;
  });
}

async function podDetail(ep) {
  if (!podDetails.has(ep.id)) podDetails.set(ep.id, api(`/api/podcasts/${encodeURIComponent(ep.id)}`).catch(e => { podDetails.delete(ep.id); throw e; }));
  return podDetails.get(ep.id);
}

function podLazy(ep, label, fill_) {
  // A disclosure whose content (the parts, the text) is fetched the first time it opens.
  const body = h("div", {});
  const box = h("details", { class: "pod-more" }, h("summary", {}, icon("down"), label), body);
  box.addEventListener("toggle", async () => {
    if (!box.open || body.dataset.loaded) return;
    body.replaceChildren(h("p", { class: "small muted" }, t("loading")));
    try { fill_(body, await podDetail(ep)); body.dataset.loaded = "1"; } catch {
      body.replaceChildren(h("p", { class: "small warn" }, t("pod_text_error")));
    }
    const a = podAudioFor(ep.id);
    if (a) podFollowText(a);
  });
  return box;
}

function podEpisodePanel(ep, { eyebrow, bookArg = null, editions = [], covers = null, note = null }) {
  // The episode: its state, Play / Resume, skips, speed, Mark listened, its parts and text; where it belongs.
  let rate = Number(podStore("rate")) || 1;
  if (!POD_RATES.includes(rate)) rate = 1;
  const jump = (secs) => podPlay(ep, secs);
  const play = h("button", { type: "button", class: "primary pod-play", "data-pod": ep.id, "aria-pressed": "false",
    onclick: () => podPlay(ep) }, icon("play"), podPlayLabel(ep.id));
  const rates = h("div", { class: "pod-rates", role: "group", "aria-label": t("pod_speed") },
    POD_RATES.map(r => h("button", { type: "button", class: `chip-btn${r === rate ? " on" : ""}`, "aria-pressed": String(r === rate),
      onclick: (e) => {
        rate = r;
        if (podDock.audio) podDock.audio.playbackRate = r;
        podStore("rate", r);
        for (const b of e.currentTarget.parentNode.children) {
          const on = b === e.currentTarget;
          b.classList.toggle("on", on);
          b.setAttribute("aria-pressed", String(on));
        }
      } }, `${String(r).replace(".", state.lang === "tr" ? "," : ".")}×`)));
  // Mark listened / Mark unplayed, with an Undo for the second (it forgets a completion).
  const said = h("p", { class: "small muted pod-said", role: "status" });
  const mark = h("button", { type: "button", class: "secondary pod-mark", "data-pod-mark": ep.id });
  const paintMark = () => {
    const done = podHeard(ep).status === "listened";
    mark.replaceChildren(icon(done ? "close" : "check"), t(done ? "pod_mark_unplayed" : "pod_mark_listened"));
  };
  mark.addEventListener("pod-refresh", paintMark);
  mark.addEventListener("click", async () => {
    const before = { ...podHeard(ep) };
    if (before.status === "listened") {
      if (!await podSaveListen(ep, "unplayed")) return said.replaceChildren(t("pod_save_failed"));
      const undo = h("button", { type: "button", class: "link-button", onclick: async () => {
        const ok = await podSaveListen(ep, "restore", before.position || 0, { listened_at: before.listened_at });
        said.replaceChildren(t(ok ? "pod_restored" : "pod_save_failed"));
      } }, t("pod_undo"));
      said.replaceChildren(t("pod_marked_unplayed"), " ", undo);
    } else {
      said.replaceChildren(t(await podSaveListen(ep, "listened") ? "pod_marked_listened" : "pod_save_failed"));
    }
  });
  paintMark();
  const heard = podHeard(ep);
  const pos = h("p", { class: "small muted", "data-pod-pos": ep.id },
    heard.status === "in_progress" && heard.position ? t("pod_at", { at: podTime(heard.position), total: podTime(ep.seconds) }) : "");

  const parts = podLazy(ep, t("pod_parts"), (body, meta) => {
    body.replaceChildren(h("ol", { class: "pod-parts", "data-pod": ep.id }, (meta.parts || []).map(p => {
      const li = h("li", {}, h("button", { type: "button", class: "pod-part", onclick: () => jump(p.t) },
        h("span", { class: "pod-time" }, podTime(p.t)), h("span", {}, p.title)));
      li.dataset.t = p.t;
      return li;
    })));
  });
  const text = podLazy(ep, t("pod_show_text"), (body, meta) => {
    body.replaceChildren(h("div", { class: "pod-text", "data-pod": ep.id }, h("ol", {}, podLineItems(meta.lines, jump))));
  });
  const others = editions.filter(e => e.id !== ep.id);
  return [
    h("div", { class: "pod-panel-top" }, h("p", { class: "eyebrow accent" }, eyebrow), podStatusSpan(ep, "small")),
    h("h2", { tabindex: "-1" }, podTitle(ep)),
    h("p", { class: "small muted" }, [t("pod_minutes", { n: Math.max(1, Math.round((ep.seconds || 0) / 60)) }), t(`pod_lang_${ep.lang}`)].join(" · ")),
    ep.stale ? h("p", { class: "small warn" }, t("pod_stale")) : null,
    podHeard(ep).earlier ? h("p", { class: "small muted" }, t("pod_new_version")) : null,
    pos,
    h("div", { class: "pod-controls" },
      h("div", { class: "pod-skips" }, play,
        h("button", { type: "button", class: "secondary", "aria-label": t("pod_back10_label"), onclick: () => podSkip(ep, -10) }, t("pod_back10")),
        h("button", { type: "button", class: "secondary", "aria-label": t("pod_fwd10_label"), onclick: () => podSkip(ep, 10) }, t("pod_fwd10"))),
      rates),
    h("div", { class: "pod-marks" }, mark, said),
    note,
    covers,
    parts, text,
    others.length ? h("details", { class: "pod-more" }, h("summary", {}, icon("down"), t("pod_editions", { n: others.length })),
      h("ul", { class: "pod-editions" }, others.map(e => h("li", {},
        navLink("podcast", `${podTitle(e)} · ${t(`pod_lang_${e.lang}`)}`, e.id, "tile-link"))))) : null,
    h("div", { class: "pod-links" },
      bookArg ? navLink("book", [icon("book"), t("pod_open_book"), icon("arrow")], bookArg, "tile-link") : null,
      h("a", { class: "tile-link", href: `/podcasts/${encodeURIComponent(ep.id)}.mp3`, download: `${ep.id}.mp3` }, t("pod_download"))),
  ];
}

function podReviewsFor(cid, stage) {
  // The personal reviews (daily and weekly) that cover this lesson, newest first.
  return podState.episodes.filter(e => e.kind !== "chapter"
    && (e.covers || []).some(c => c.curriculum_id === cid && c.stage_id === stage));
}

function podPersonalName(ep) {
  return `${t(`pod_review_${ep.kind}`)} · ${fmtDate(ep.date || ep.rendered?.slice(0, 10))}`;
}

function podCoverLinks(ep, names) {
  // A review's lessons, each opening that lesson's panel.
  const covers = ep.covers || [];
  if (!covers.length) return null;
  return h("p", { class: "pod-covers small" }, covers.map(c => navLink("podcast",
    names(c.curriculum_id, c.stage_id) || c.stage_id, lessonArg(c.curriculum_id, c.stage_id), "tile-link")));
}

function podReviewRow(ep, names, onPick) {
  return h("li", { class: "pod-review" },
    h("div", { class: "pod-review-top" }, h("span", { class: "small muted" }, podPersonalName(ep)), podStatusSpan(ep, "small")),
    h("button", { type: "button", class: "pod-review-title", onclick: () => onPick(ep) }, podTitle(ep)),
    h("div", { class: "pod-review-foot" }, podCoverLinks(ep, names),
      h("button", { type: "button", class: "secondary small-btn pod-play", "data-pod": ep.id, "aria-pressed": "false",
        onclick: () => podPlay(ep) }, icon("play"), podPlayLabel(ep.id))));
}

async function renderPodcast(arg) {
  // ?podcast: the current lesson's episode; ?podcast=<course>/<stage>: a lesson's; ?podcast=<episode id>:
  // that episode (a personal review, or a lesson's in another language). The tree is the Book's.
  resetScreens();
  let cat, pi;
  try {
    [cat, pi] = await Promise.all([api("/api/courses").catch(() => ({ active: null, courses: [] })), podIndex()]);
  } catch { return showError(); }
  const all = pi.data.episodes || [];
  podState.episodes = all;
  podState.listens = pi.data.listens || {};
  if (!all.length) {
    return fill(app, ...appBar("podcast"), crumb("home", t("nav_home")),
      h("section", { class: "empty-state" }, donkey("resting", 72), h("p", {}, t("pod_none")),
        h("p", { class: "small muted" }, t("pod_none_how")), h("p", {}, navLink("home", t("nothing_back_home"), null, "secondary"))));
  }
  // A place kept on this device before the database kept it seeds "in progress" (a zero proves nothing).
  for (const e of all) {
    const local = podStore(e.id);
    if (!podState.listens[e.id] && local && local.rendered === e.rendered && local.t > 5) podSaveListen(e, "progress", local.t);
  }
  const cache = new Map();
  const loader = (cid) => {
    if (!cache.has(cid)) cache.set(cid, api(`/api/courses/${encodeURIComponent(cid)}`).catch(e => { cache.delete(cid); throw e; }));
    return cache.get(cid);
  };
  const byId = new Map(cat.courses.map(c => [c.id, c]));
  const stageTitles = new Map();  // "course/stage" -> its name, as each course loads
  const names = (cid, sid) => stageTitles.get(lessonArg(cid, sid))
    || (byId.has(cid) ? `${courseShort(byId.get(cid))} · ${sid}` : sid);
  const remember = (data) => { for (const s of data.stages) stageTitles.set(lessonArg(data.curriculum, s.id), stageName(s)); return data; };

  // What to show: a lesson (course, stage, maybe one edition), or one personal episode.
  let want = null;
  let picked = null;
  const fromEpisode = (e) => (e.kind === "chapter" && e.curriculum && byId.has(e.curriculum) && e.stage
    ? { cid: e.curriculum, stage: e.stage, ep: e.id } : null);
  const named = arg && !arg.includes("/") ? all.find(e => e.id === arg) : null;
  if (arg && arg.includes("/")) want = parseLessonArg(arg);
  else if (named) { want = fromEpisode(named); if (!want) picked = named; }
  else if (podDock.ep) want = fromEpisode(podDock.ep);
  if (!want && !picked) want = { cid: cat.active || cat.courses[0]?.id, stage: null };
  if (want && !byId.has(want.cid)) want = cat.active ? { cid: cat.active, stage: null } : null;
  let first = null;
  if (want) {
    try { first = remember(await loader(want.cid)); } catch { return showError(); }
    if (!want.stage || !first.stages.some(s => s.id === want.stage)) want.stage = first.current.id;
  }
  // the course of every personal review's lessons: loaded quietly, so their links read as lesson names
  const coverCourses = new Set(all.flatMap(e => (e.covers || []).map(c => c.curriculum_id)).filter(c => byId.has(c)));
  const namesReady = Promise.all([...coverCourses].map(c => loader(c).then(remember).catch(() => null)));

  const panel = h("section", { class: "cn-panel pod-panel", "aria-live": "polite" });
  const reviews = h("section", { class: "pod-reviews" });
  const byDate = h("section", { class: "pod-bydate", hidden: true });
  const left = h("div", { class: "cn-main" }, panel, reviews, byDate);

  const pickEpisode = (e) => {
    want = null;
    picked = e;
    setScreenArg("podcast", e.id);
    for (const r of nav.querySelectorAll(".cn-row[aria-current]")) r.removeAttribute("aria-current");
    drawPersonal(e);
    panel.querySelector("h2")?.focus({ preventScroll: false });
  };
  const drawPersonal = (e) => {
    fill(panel, ...podEpisodePanel(e, { eyebrow: podPersonalName(e),
      covers: (e.covers || []).length ? h("div", { class: "pod-covers-block" }, h("p", { class: "small muted" }, t("pod_covers")), podCoverLinks(e, names)) : null })
      .filter(Boolean));
    drawReviews(null);
    // a review was asked for: the others are beside it, by date
    byDate.hidden = false;
    dateBtn.setAttribute("aria-expanded", "true");
    drawByDate();
  };
  const drawLesson = (data, stageId, epId = null) => {
    const course = byId.get(data.curriculum);
    const st = data.stages.find(s => s.id === stageId);
    const pod = pi.lesson(data.curriculum, stageId);
    const ep = pod ? (pod.editions.find(e => e.id === epId) || pod.ep) : null;
    const eyebrow = `${courseShort(course || { title: data.title, id: data.curriculum })} · ${stageName(st)}`;
    const bookArg = lessonArg(data.curriculum, stageId);
    if (ep) fill(panel, ...podEpisodePanel(ep, { eyebrow, bookArg, editions: pod.editions }).filter(Boolean));
    else {
      fill(panel,
        h("p", { class: "eyebrow accent" }, eyebrow),
        h("h2", { tabindex: "-1" }, st.chapter ? tr(st.chapter.title) : stageName(st)),
        h("p", { class: "muted" }, t("pod_no_episode")),
        h("div", { class: "pod-links" }, navLink("book", [icon("book"), t("pod_open_book"), icon("arrow")], bookArg, "tile-link")));
    }
    drawReviews({ cid: data.curriculum, stage: stageId });
  };
  const drawReviews = (lesson) => {
    const list = lesson ? podReviewsFor(lesson.cid, lesson.stage) : [];
    fill(reviews,
      h("div", { class: "pod-sec-head" }, h("h2", { id: "pod-reviews-title" }, t("pod_personal")), dateBtn),
      lesson ? h("p", { class: "small muted" }, t(list.length ? "pod_reviews_lede" : "pod_reviews_none")) : null,
      list.length ? h("ul", { class: "pod-review-list" }, list.map(e => podReviewRow(e, names, pickEpisode))) : null);
    podSyncButtons();
  };
  const dateBtn = h("button", { type: "button", class: "secondary small-btn", "aria-expanded": "false", "aria-controls": "pod-bydate",
    onclick: () => {
      byDate.hidden = !byDate.hidden;
      dateBtn.setAttribute("aria-expanded", String(!byDate.hidden));
      if (!byDate.hidden) { drawByDate(); byDate.querySelector("h2")?.focus({ preventScroll: false }); }
    } }, icon("calendar"), t("pod_by_date"));
  byDate.id = "pod-bydate";
  const drawByDate = () => {
    const personal = all.filter(e => e.kind !== "chapter")
      .sort((a, b) => (b.date || b.rendered || "").localeCompare(a.date || a.rendered || ""));
    const known = new Set(cat.courses.map(c => c.id));
    const orphans = all.filter(e => e.kind === "chapter" && !(e.curriculum && known.has(e.curriculum) && e.stage));
    fill(byDate,
      h("h2", { id: "pod-bydate-title", tabindex: "-1" }, t("pod_by_date_title")),
      personal.length ? h("ul", { class: "pod-review-list" }, personal.map(e => podReviewRow(e, names, pickEpisode)))
        : h("p", { class: "small muted" }, t("pod_personal_none")),
      orphans.length ? [h("h3", { class: "pod-sub" }, t("pod_other")),
        h("ul", { class: "pod-review-list" }, orphans.map(e => podReviewRow(e, names, pickEpisode)))] : null);
    podSyncButtons();
  };

  const select = async (cid, stage, how) => {
    const data = await loader(cid).then(remember).catch(() => null);
    if (!data) return;
    if (!stage) stage = data.current.id;
    want = { cid, stage };
    picked = null;
    setScreenArg("podcast", lessonArg(cid, stage));
    drawLesson(data, stage);
    const row = await navReveal(nav, cid, stage);
    if (how === "back" && row) row.scrollIntoView({ block: "nearest" });
    if (PHONE.matches || how === "back") panel.querySelector("h2")?.focus({ preventScroll: !PHONE.matches });
  };
  const rowLine = (c, st) => {
    const pod = pi.lesson(c.id, st.id);
    const n = podReviewsFor(c.id, st.id).length;
    return [pod ? podStatusSpan(pod.ep) : h("span", {}, t("pod_no_episode_short")),
      n ? ` · ${t(n === 1 ? "pod_one_review" : "pod_n_reviews", { n })}` : ""];
  };
  const rowLead = (c, st) => podStatusIcon(pi.lesson(c.id, st.id)?.ep || null);
  const levelLine = (c, stages) => {
    const eps = stages.map(s => pi.lesson(c.id, s.id)).filter(Boolean);
    return eps.length ? t("pod_listened_of", { n: eps.filter(p => podHeard(p.ep).status === "listened").length, total: eps.length })
      : t("pod_no_episodes");
  };
  const nav = courseNavigator({ cat, loader: (cid) => loader(cid).then(remember), selected: want, rowLine, rowLead, levelLine, onSelect: select });
  if (want) drawLesson(first, want.stage, want.ep);
  else drawPersonal(picked);
  setScreenArg("podcast", arg ?? null);

  const allBtn = h("button", { type: "button", class: "secondary cn-all", onclick: () => {
    nav.scrollIntoView({ block: "start" });
    nav.querySelector("#cn-tree-title")?.focus({ preventScroll: true });
  } }, icon("lines"), t("cn_all_courses"));
  fill(app, ...appBar("podcast"),
    h("section", { class: "bk-head cn-head" },
      h("div", { class: "bk-head-text" }, h("p", { class: "eyebrow" }, t("nav_group_study")), h("h1", {}, t("pod_title"))),
      allBtn),
    h("div", { class: "cn-layout pod-layout" }, left, nav));
  podSyncButtons();
  namesReady.then(() => {
    // the review links read as lesson names once their courses are in
    for (const a of app.querySelectorAll(".pod-covers a")) {
      const p = parseLessonArg(new URLSearchParams(a.search).get("podcast"));
      if (p?.cid) a.textContent = names(p.cid, p.stage);
    }
  });
}

// ---------- the films of the Oknos myth (docs/brand/animations/, served at /films/ by src/oknos/films.py) ----------

const FILM_TITLES_EL = ["Ὄκνος & το γαϊδούρι", "Ὄκνος & η γυναίκα του", "Το όνειρο"];

function filmFrame(film, embed, voice, onEnded = null) {
  // The film's own page in a frame: it plays by itself and tells us its height and when it has ended.
  const q = new URLSearchParams({ embed, lang: state.lang, voice: voice || "none" });
  const th = currentTheme();
  if (th !== "system") q.set("theme", th);
  const frame = h("iframe", { class: "film-frame", src: `/films/${film.id}.html?${q}`, title: t(`film_${film.n}`), allow: "autoplay" });
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== location.origin || e.data?.oknos !== "film") {
      if (!frame.isConnected && frame.dataset.loaded) window.removeEventListener("message", onMessage);
      return;
    }
    frame.dataset.loaded = "1";
    if (e.data.event === "size" && e.data.height > 0) frame.style.height = `${e.data.height}px`;
    if (e.data.event === "ended" && onEnded) onEnded();
  };
  window.addEventListener("message", onMessage);
  return frame;
}

function filmCard(film, current, pos, count) {
  const inner = [
    h("img", { class: "film-poster", src: film.poster, alt: "", loading: "lazy", width: "1200", height: "800" }),
    h("span", { class: "film-card-text" },
      h("span", { class: "eyebrow" }, icon("film"), `${pos} / ${count}`),
      h("strong", { lang: "el" }, FILM_TITLES_EL[film.n - 1]),
      h("span", { class: "small muted" }, t(`film_${film.n}`)),
      h("span", { class: "small film-card-line" }, t(`film_${film.n}_line`)))];
  if (!film.available) return h("article", { class: "film-card missing" }, ...inner);
  const a = navLink("films", inner, film.n, `film-card${current ? " here" : ""}`);
  if (current) a.setAttribute("aria-current", "page");
  return a;
}

async function renderFilms(arg) {
  // ?films: the films (film 2 is archived, not shown); ?films=<n>: one of them playing, the others below.
  resetScreens();
  let data;
  try { data = await api("/api/films"); } catch { return showError(); }
  const all = data.films || [];
  if (!all.some(f => f.available)) {
    return fill(app, ...appBar(null), h("section", { class: "empty-state" }, donkey("resting", 72),
      h("p", {}, t("films_missing")), h("p", {}, navLink("home", t("nothing_back_home"), null, "secondary"))));
  }
  const film = all.find(f => f.n === Number(arg) && f.available) || null;
  const head = h("section", { class: "bk-head films-head" },
    h("div", { class: "bk-head-text" }, h("p", { class: "eyebrow" }, t("films_eyebrow")),
      h("h1", { lang: film ? "el" : null }, film ? FILM_TITLES_EL[film.n - 1] : t("films_title")),
      h("p", { class: "muted" }, film ? `${t(`film_${film.n}`)} · ${t(`film_${film.n}_line`)}` : t("films_lede"))));
  const player = film ? h("section", { class: "film-player" }, filmFrame(film, "page", data.voice),
    data.voice ? h("p", { class: "small muted film-tip" }, t("films_tip_sound")) : null) : null;
  fill(app, ...[...appBar(null), crumb(film ? "films" : "home", film ? t("films_title") : t("nav_home")),
    head, player,
    film ? h("h2", { class: "films-more" }, t("films_all")) : null,
    h("div", { class: "film-grid" }, all.map((f, i) => filmCard(f, film && f.n === film.n, i + 1, all.length)))].filter(Boolean));
}

async function showWelcome() {
  // Film 1, once, the first time a new learner opens the app. Skip (or Escape) closes it at any time;
  // ending or skipping it is remembered (profile.json: welcome_film_seen). With reduced motion it waits for a tap.
  let data;
  try { data = await api("/api/films"); } catch { return; }
  const film = data.films?.[0];
  if (!film?.available || document.querySelector(".welcome")) return;
  let ended = false, told = false;
  const remember = (how) => {
    if (told) return;
    told = true;
    try { localStorage.setItem("oknos-welcome-seen", "1"); } catch { /* shown again next time */ }
    api("/api/films/welcome", { how }).catch(() => {});
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const close = () => {
    remember(ended ? "ended" : "skipped");
    document.removeEventListener("keydown", onKey);
    dlg.remove();
    document.getElementById("start")?.focus();
  };
  const skip = h("button", { class: "secondary welcome-skip", type: "button", onclick: close }, t("welcome_skip"));
  const body = h("div", { class: "welcome-film" });
  const play = () => body.replaceChildren(filmFrame(film, "welcome", data.voice, () => {
    ended = true;
    remember("ended");
    skip.textContent = t("welcome_start");
    skip.className = "primary welcome-skip";
    skip.focus();
  }));
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    body.replaceChildren(h("button", { class: "welcome-poster", type: "button", onclick: play },
      h("img", { src: film.poster, alt: "" }), h("span", { class: "welcome-play" }, icon("film"), t("welcome_watch"))));
  } else play();
  const dlg = h("div", { class: "welcome", role: "dialog", "aria-modal": "true", "aria-labelledby": "welcome-title" },
    h("div", { class: "welcome-box" },
      h("div", { class: "welcome-head" },
        h("div", {}, h("h2", { id: "welcome-title" }, t("welcome_title")), h("p", { class: "small muted" }, t("welcome_line"))),
        skip),
      body));
  document.body.append(dlg);
  document.addEventListener("keydown", onKey);
  skip.focus();
}

// ---------- boot ----------

function demoStrip() {
  // Only in the public demo (OKNOS_DEMO): what this is, and where to get your own.
  return h("div", { class: "demo-strip", role: "note" },
    h("span", {}, t("demo_strip")), " ",
    h("a", { href: "https://github.com/soulipaco/oknos", target: "_blank", rel: "noopener" }, t("demo_get")));
}

(async function boot() {
  applyTheme(currentTheme());
  let lang = navigator.language?.toLowerCase().startsWith("tr") ? "tr" : "en";
  let homeAtBoot = null;
  try {
    const home = await api("/api/home");
    homeAtBoot = home;
    if (LANGS.includes(home.ui_lang)) lang = home.ui_lang;
    state.demo = !!home.demo;
  } catch { /* renderHome reports it */ }
  if (state.demo) {
    // The public demo: this browser's own language, and a line saying what this is.
    try { const kept = localStorage.getItem("oknos-lang"); if (LANGS.includes(kept)) lang = kept; } catch { /* none kept */ }
  }
  state.lang = lang;
  await loadStrings(lang);
  if (state.demo) document.body.prepend(demoStrip());
  // The chat beside the app: a small button at the bottom right (not in the demo, not in a mock exam).
  window.oknos = { state, t, tr, h, icon, donkey, go, greekText, openReport, chatContext, api, app, appBar, ropeBar,
                   fmtDate, navLink, showError, rerender, closePopover,
                   openAction: (id, input, opts) => import("./coach.js").then(m => m.confirmAction(window.oknos, id, input, opts)) };
  import("./chat.js").then(m => m.mountChat(window.oknos)).catch(() => { /* the app works without it */ });
  // The coach's runs: follow one that is going, say when it is done (web/coach.js). Not in the demo.
  if (!state.demo) import("./coach.js").then(m => m.mountCoach(window.oknos)).catch(() => { /* the app works without it */ });
  // ?practice=pack/item,pack/item opens a practice session of those items (used by the coach).
  const params = new URLSearchParams(location.search);
  const practice = params.get("practice");
  if (practice) return startSession("practice", practice.split(",").filter(Boolean));
  // Every other screen has its own address: ?book, ?lesson=<stage>, ?stage=<id>, ?practise,
  // ?words, ?verbs, ?exam, ?writing, ?submission=<id>, ?mock=<run id> (the coach links to them).
  const r = parseRoute();
  let seen = false;
  try { seen = state.demo && localStorage.getItem("oknos-welcome-seen") === "1"; } catch { /* not seen */ }
  const welcome = params.has("welcome") || (r.name === "home" && homeAtBoot?.welcome_film && !seen);
  history.replaceState(r, "", location.search ? urlFor(r.name, r.arg) : location.pathname);
  state.route = r;
  await rerender();
  // The first time a new learner opens the app: film 1, once, skippable (?welcome shows it again).
  if (welcome) showWelcome();
})();


// ---------- the voice: which provider reads the Greek (phase 10, docs/VOICE.md) ----------

const VOICE_INFO = {  // what each one costs, from the listening test of 2026-11-22
  azure: {
    pros: { en: "Microsoft's neural voices, Athina and Nestoras: the most natural in our test. Official, with your own Azure key; the free tier (500,000 characters a month) covers the whole book.",
            tr: "Microsoft'un nöral sesleri Athina ve Nestoras: testimizde en doğal sesler. Kendi Azure anahtarınla, resmî yoldan; ücretsiz katman (ayda 500.000 karakter) bütün kitaba yeter." },
    cons: { en: "Needs an Azure account and a Speech resource. The free tier makes 20 clips a minute, so the free Microsoft route below fills in the rest with the same voices.",
            tr: "Azure hesabı ve bir Speech kaynağı gerekir. Ücretsiz katman dakikada 20 klip yapar; kalanını aşağıdaki ücretsiz Microsoft yolu aynı seslerle tamamlar." },
    setup: { en: ["Sign in at azure.microsoft.com/free with a Microsoft account (a card for verification, no charge).", "Create a resource: Speech, region West Europe, pricing tier Free F0.", "Keys and Endpoint: copy KEY 1 and the region.", "Paste the key and the region in Settings → Keys."],
             tr: ["azure.microsoft.com/free adresinde Microsoft hesabınla giriş yap (kart sadece doğrulama için, ücret yok).", "Bir kaynak oluştur: Speech, bölge West Europe, fiyat katmanı Free F0.", "Keys and Endpoint: KEY 1'i ve bölgeyi kopyala.", "Anahtarı ve bölgeyi Ayarlar → Anahtarlar'a yapıştır."] },
  },
  edge: {
    pros: { en: "The same Athina and Nestoras, free, no account.", tr: "Aynı Athina ve Nestoras, bedava, hesap gerekmez." },
    cons: { en: "Unofficial (the Edge browser's read-aloud service): Microsoft can slow it or close it, and the clips are for this computer only, never to share. Clips already made keep working.",
            tr: "Resmî değil (Edge tarayıcısının sesli okuma servisi): Microsoft yavaşlatabilir ya da kapatabilir; klipler yalnızca bu bilgisayar içindir, paylaşılmaz. Yapılmış klipler çalışmaya devam eder." },
    setup: { en: ["Say yes to it once (your agent asks; it is kept as edge_tts_ok in your profile).", "The agent makes the clips with: uv run oknos voice build"],
             tr: ["Bir kez evet de (ajanın sorar; profilinde edge_tts_ok olarak kalır).", "Klipleri ajan yapar: uv run oknos voice build"] },
  },
  google: {
    pros: { en: "Google's newest voices (Chirp 3 HD Kore and Orus), close behind Microsoft in our test. Your own key; 1 million characters free a month, and the whole book is about a tenth of that. The clips are yours.",
            tr: "Google'ın en yeni sesleri (Chirp 3 HD Kore ve Orus), testimizde Microsoft'un hemen ardından. Kendi anahtarınla; ayda 1 milyon karakter bedava, bütün kitap bunun onda biri. Klipler senin." },
    cons: { en: "Needs a Google Cloud project with billing turned on (the free trial covers it; no charge inside the free quota).",
            tr: "Faturalandırması açık bir Google Cloud projesi gerekir (ücretsiz deneme bunu karşılar; ücretsiz kota içinde ücret yok)." },
    setup: { en: ["console.cloud.google.com: start the free trial and create a project.", "Enable the Cloud Text-to-Speech API.", "Credentials → Create credentials → API key, restricted to Cloud Text-to-Speech API.", "Paste the key in Settings → Keys."],
             tr: ["console.cloud.google.com: ücretsiz denemeyi başlat ve bir proje oluştur.", "Cloud Text-to-Speech API'yi etkinleştir.", "Credentials → Create credentials → API key; yalnızca Cloud Text-to-Speech API ile sınırla.", "Anahtarı Ayarlar → Anahtarlar'a yapıştır."] },
  },
  gemini: {
    pros: { en: "Google's Gemini voices (Kore and Orus), the voice of the films since 2026-11-26. Your own Gemini API key; a few cents for the whole book.",
            tr: "Google'ın Gemini sesleri (Kore ve Orus); 2026-11-26'dan beri filmlerin sesi. Kendi Gemini API anahtarınla; bütün kitap birkaç sent." },
    cons: { en: "Needs an AI Studio project with billing and prepaid credit, and ffmpeg on this computer (it makes the clips mp3). The paid tier allows about 100 clips a day, so the book takes some days.",
            tr: "Faturalandırması ve ön ödemeli kredisi olan bir AI Studio projesi ve bu bilgisayarda ffmpeg gerekir (klipleri mp3 yapar). Ücretli katman günde yaklaşık 100 klip yapar; kitap birkaç gün sürer." },
    setup: { en: ["aistudio.google.com/apikey → Create API key, in a project with billing.", "Add prepaid credit to the project (a few dollars is plenty).", "Paste the key in Settings → Keys."],
             tr: ["aistudio.google.com/apikey → Create API key; faturalandırması açık bir projede.", "Projeye ön ödemeli kredi ekle (birkaç dolar fazlasıyla yeter).", "Anahtarı Ayarlar → Anahtarlar'a yapıştır."] },
  },
  elevenlabs: {
    pros: { en: "ElevenLabs v4 with native Greek voices from its library (Crhysa, Christos): the most natural voice we have heard, and the podcasts' voice. Your own key and plan.",
            tr: "ElevenLabs v4, kütüphanesinden ana dili Yunanca olan seslerle (Crhysa, Christos): duyduğumuz en doğal ses, podcast'lerin sesi. Kendi anahtarın ve planınla." },
    cons: { en: "A paid plan (from $6 a month; library voices are not available on the free plan). Its clips are for your own use only: ElevenLabs' terms do not let them be shared openly.",
            tr: "Ücretli plan gerekir (ayda 6 dolardan başlar; ücretsiz planda kütüphane sesleri yok). Klipleri yalnızca senin kullanımın içindir: ElevenLabs'in koşulları açıkça paylaşılmasına izin vermez." },
    setup: { en: ["elevenlabs.io: choose a paid plan (Starter or higher).", "Profile → API Keys → Create, with Text to Speech, Voices (read) and User (read).", "Paste the key in Settings → Keys."],
             tr: ["elevenlabs.io: ücretli bir plan seç (Starter ya da üstü).", "Profile → API Keys → Create; Text to Speech, Voices (read) ve User (read) açık.", "Anahtarı Ayarlar → Anahtarlar'a yapıştır."] },
  },
  openai: {
    pros: { en: "Clear Greek (gpt-4o-mini-tts), and the clips are yours. Pay as you go: about a dollar or two for the whole book.",
            tr: "Anlaşılır Yunanca (gpt-4o-mini-tts), klipler senin. Kullandıkça öde: bütün kitap bir iki dolar." },
    cons: { en: "An English voice speaking Greek: a slight accent, last of the online voices in our test. Needs an API balance (separate from ChatGPT Plus).",
            tr: "Yunanca konuşan İngilizce bir ses: hafif aksan; testimizde çevrimiçi sesler içinde sonuncu. API bakiyesi gerekir (ChatGPT Plus'tan ayrı)." },
    setup: { en: ["platform.openai.com/api-keys → Create new secret key (Restricted, with Audio on).", "Paste the key in Settings → Keys."],
             tr: ["platform.openai.com/api-keys → Create new secret key (Restricted, Audio açık).", "Anahtarı Ayarlar → Anahtarlar'a yapıştır."] },
  },
};

async function voicePanel(refresh) {
  // Which services read the Greek, in which order, each with samples: the Voice tab of Settings.
  let st;
  try { st = await api("/api/voice"); } catch { return h("p", { class: "warn" }, t("error")); }
  const lang = state.lang;
  const num = (n) => n.toLocaleString(lang === "tr" ? "tr-TR" : "en-GB");
  const order = [...st.order];
  const rows = [...st.providers].sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  const save = async (next) => {
    try { await api("/api/voice/order", { providers: next }); } catch { /* the list stays as it was */ }
    refresh();
  };
  const move = (name, d) => {
    const i = order.indexOf(name), j = i + d;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    save(order);
  };
  const toggle = (name) => save(order.includes(name) ? order.filter(n => n !== name) : [...order, name]);

  const cards = rows.map(p => {
    const info = VOICE_INFO[p.name] || {};
    const on = order.includes(p.name);
    const pill = p.problem ? h("span", { class: "pill warn" }, t("voice_needs"))
      : on ? h("span", { class: "pill ok" }, `#${p.position} · ${t("voice_in_use")}`)
      : h("span", { class: "pill" }, t("voice_ready_off"));
    const sample = (role) => {
      const label = role === "m" ? t("voice_sample_m") : t("voice_sample_f");
      const btn = h("button", { class: "secondary small-btn", type: "button" }, `▶ ${label}`);
      btn.addEventListener("click", async () => {
        stopSpeaking();
        let url = p.sample[role] ? `/voice-sample/${p.name}-${role}.mp3` : null;
        if (!url) {
          btn.disabled = true; btn.textContent = t("voice_making");
          try { url = (await api("/api/voice/sample", { provider: p.name, role })).url; }
          catch { btn.textContent = t("voice_sample_failed"); btn.disabled = false; return; }
          btn.disabled = false; btn.textContent = `▶ ${label}`;
          p.sample[role] = true;
        }
        const a = new Audio(`${url}?v=${Date.now()}`); playing = a; a.play().catch(() => {});
      });
      btn.disabled = !!p.problem && !p.sample[role];
      return btn;
    };
    const quota = p.free ? h("div", { class: "quota" }, ropeBar(Math.min(p.used, p.free), p.free),
      h("span", { class: "small muted" }, t("voice_quota", { used: num(p.used), free: num(p.free) }))) : null;
    return h("article", { class: `voice-card${on ? " on" : ""}` },
      h("div", { class: "voice-head" },
        h("div", { class: "voice-name" }, h("strong", {}, p.label), pill),
        h("div", { class: "voice-tools" },
          on ? h("button", { class: "icon-btn", type: "button", "aria-label": t("voice_up"), title: t("voice_up"), disabled: p.position === 1, onclick: () => move(p.name, -1) }, icon("up")) : null,
          on ? h("button", { class: "icon-btn", type: "button", "aria-label": t("voice_down"), title: t("voice_down"), disabled: p.position === order.length, onclick: () => move(p.name, 1) }, icon("down")) : null,
          h("button", { class: "secondary small-btn", type: "button", onclick: () => toggle(p.name) }, on ? t("voice_remove") : t("voice_add")))),
      p.problem ? h("p", { class: "small warn-text" }, t(/consent|yes/.test(p.problem) ? "voice_problem_yes" : /KEY|REGION/.test(p.problem) ? "voice_problem_key" : "voice_problem_install")) : null,
      h("div", { class: "voice-samples" }, sample("f"), sample("m")),
      quota,
      h("dl", { class: "voice-pc" },
        h("dt", {}, t("voice_for")), h("dd", {}, info.pros?.[lang] || ""),
        h("dt", {}, t("voice_against")), h("dd", {}, info.cons?.[lang] || "")),
      info.setup ? h("details", { class: "voice-setup" }, h("summary", {}, t("voice_how")),
        h("ol", {}, info.setup[lang].map(x => h("li", {}, x)))) : null);
  });
  const total = st.texts || 0, made = total - (st.missing || 0);
  const covered = total ? Math.round(100 * made / total) : 0;
  return h("section", { class: "voice-page" },
      h("h2", {}, t("voice_title")),
      h("p", { class: "lede" }, t("voice_lede")),
      h("div", { class: "voice-cover" }, ropeBar(made, total || 1),
        h("span", { class: "small muted" }, t("voice_covered", { pct: covered, made: num(made), total: num(total) }))),
      ...cards,
      h("article", { class: "voice-card browser" },
        h("div", { class: "voice-head" }, h("div", { class: "voice-name" }, h("strong", {}, t("voice_browser")), h("span", { class: "pill" }, t("voice_always")))),
        h("p", { class: "small muted" }, t("voice_browser_text"))),
      h("p", { class: "small muted voice-foot" }, t("voice_foot")));
}


// ---------- Settings (?settings, ?settings=<tab>; 2026-12-02, src/oknos/settings.py) ----------
// What a learner changes in learner/profile.json without the agent, each with one plain line; what
// needs the agent or the learner's own yes outside the app is shown, not changed (This computer).

const SETTINGS_TABS = ["study", "voice", "podcast", "chat", "keys", "computer"];

async function renderSettings(tab) {
  resetScreens();
  tab = SETTINGS_TABS.includes(tab) ? tab : "study";
  let data;
  // The first call looks for the agents on this computer (a second or two): say so if it takes a while.
  const slow = setTimeout(() => fill(app, ...appBar("settings"), h("div", { class: "center-note" }, t("loading"))), 300);
  try { data = await api("/api/settings"); } catch { return showError(); } finally { clearTimeout(slow); }
  if (!data.status && ["computer", "keys"].includes(tab)) tab = "study";
  const tabs = SETTINGS_TABS.filter(x => !["computer", "keys"].includes(x) || data.status);  // neither in the demo
  const nav = h("nav", { class: "set-tabs", "aria-label": t("set_title") },
    tabs.map(x => {
      const a = navLink("settings", t(`set_tab_${x}`), x === "study" ? null : x, `set-tab${x === tab ? " on" : ""}`);
      if (x === tab) a.setAttribute("aria-current", "page");
      return a;
    }));
  const flash = h("p", { class: "set-flash", role: "status" });
  const ui = { data, flash, editable: data.editable, refresh: () => renderSettings(tab) };
  const body = await SETTINGS_BODY[tab](ui);
  fill(app, ...appBar("settings"),
    h("section", { class: "set-page" },
      h("header", { class: "set-head" }, h("h1", {}, t("set_title")), h("p", { class: "lede" }, t("set_lede"))),
      data.demo ? h("p", { class: "set-note" }, t("set_demo")) : null,
      nav, flash, body));
}

async function saveSetting(ui, changes) {
  // One change, written at once; the screen keeps its place. False if the server refused it.
  ui.flash.className = "set-flash";
  try {
    ui.data = await api("/api/settings", { changes });
    ui.flash.textContent = t("set_saved");
    ui.flash.classList.add("ok");
    clearTimeout(ui.flashTimer);
    ui.flashTimer = setTimeout(() => { ui.flash.textContent = ""; }, 2200);
    return true;
  } catch {
    ui.flash.textContent = t("set_failed");
    ui.flash.classList.add("bad");
    return false;
  }
}

const setSlug = (key) => key.replace(/\./g, "_");

function setRow(key, control, { label = null, help = null } = {}) {
  const id = `set-${setSlug(key)}`;
  if (control instanceof HTMLElement && !control.id && /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName)) control.id = id;
  return h("div", { class: "set-row" },
    h("div", { class: "set-text" },
      h(control?.id === id ? "label" : "p", { class: "set-label", for: control?.id === id ? id : null }, label || t(`set_${setSlug(key)}`)),
      h("p", { class: "small muted" }, help || t(`set_${setSlug(key)}_help`))),
    h("div", { class: "set-control" }, control));
}

function setGroup(titleKey, ...rows) {
  return h("section", { class: "set-group" }, titleKey ? h("h2", {}, t(titleKey)) : null, ...rows);
}

function setSelect(ui, key, options, { onpick = null } = {}) {
  // options: [value, label]; "" stands for "not set" (the key is removed and the default applies).
  const f = ui.data.fields[key];
  const now = f.value ?? "";
  const sel = h("select", { class: "set-select", disabled: !ui.editable && !onpick },
    options.map(([v, label]) => h("option", { value: String(v), selected: String(v) === String(now) }, label)));
  sel.addEventListener("change", async () => {
    const raw = sel.value;
    const value = raw === "" ? null : f.kind === "int" ? Number(raw) : raw;
    if (onpick) return onpick(value);
    if (!await saveSetting(ui, { [key]: value })) sel.value = String(now);
  });
  return sel;
}

function setSegments(options, now, onpick, { disabled = false, label = "" } = {}) {
  const box = h("div", { class: "set-seg", role: "group", "aria-label": label });
  const paint = (v) => box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === String(v))));
  for (const [v, text] of options) {
    box.append(h("button", { type: "button", "data-v": String(v), disabled, onclick: async () => {
      if (await onpick(v) !== false) paint(v);
    } }, text));
  }
  paint(now);
  return box;
}

function setToggle(ui, key, after = null) {
  const f = ui.data.fields[key];
  const input = h("input", { type: "checkbox", role: "switch", class: "set-switch", disabled: !ui.editable });
  input.checked = !!(f.value ?? f.default);
  input.addEventListener("change", async () => {
    if (!await saveSetting(ui, { [key]: input.checked })) input.checked = !input.checked;
    else if (after) after();
  });
  return input;
}

function setText(ui, key, { list = false, placeholder = "" } = {}) {
  const f = ui.data.fields[key];
  const shown = list ? (f.value || []).join(", ") : (f.value || "");
  const input = h("input", { type: "text", class: "set-input", value: shown, placeholder, maxlength: list ? 400 : 200, disabled: !ui.editable });
  let last = shown;
  const save = async () => {
    if (input.value === last) return;
    const value = list ? input.value.split(",").map(x => x.trim()).filter(Boolean) : input.value.trim();
    if (await saveSetting(ui, { [key]: list ? (value.length ? value : null) : (value || null) })) last = input.value;
  };
  input.addEventListener("change", save);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); input.blur(); } });
  return input;
}

const SETTINGS_BODY = {
  study: async (ui) => {
    const f = ui.data.fields;
    const minuteOpts = [...new Set([5, 10, 15, 20, 25, 30, 45, 60, f.minutes.value ?? f.minutes.default])].sort((a, b) => a - b);
    const cur = f.curriculum;
    const autoName = cur.active && cur.titles[cur.active] ? tr(cur.titles[cur.active]) : "";
    const exams = { "b1-keg": "Ελληνομάθεια B1", "b2-keg": "Ελληνομάθεια B2", a2ltr: t("set_exam_a2ltr"), undecided: t("set_exam_undecided") };
    return h("div", { class: "set-body" },
      setGroup("set_group_app",
        setRow("ui_lang", setSegments([["tr", "Türkçe"], ["en", "English"]], state.lang, (v) => setLanguage(v), { label: t("set_ui_lang") })),
        setRow("theme", setSegments(THEMES.map(x => [x, t(`set_theme_${x}`)]), currentTheme(), (v) => {
          try { localStorage.setItem("gc-theme", v); } catch { /* this page only */ }
          applyTheme(v);
          mountShell(shell.active);
        }, { label: t("set_theme") }))),
      setGroup("set_group_study",
        setRow("minutes", setSelect(ui, "minutes", minuteOpts.map(n => [n, t("set_minutes_n", { n })]))),
        setRow("days_per_week", setSelect(ui, "days_per_week",
          [["", t("set_days_all")], ...[1, 2, 3, 4, 5, 6, 7].map(n => [n, t(n === 1 ? "set_days_1" : "set_days_n", { n })])])),
        setRow("curriculum", setSelect(ui, "curriculum", [
          ["", autoName ? t("set_curriculum_auto", { name: autoName }) : t("set_auto")],
          ...cur.options.filter(x => x !== "off").map(id => [id, cur.titles[id] ? tr(cur.titles[id]) : id]),
          ["off", t("set_curriculum_off")]])),
        setRow("target_exam", setSelect(ui, "target_exam", [["", t("set_unset")], ...f.target_exam.options.map(x => [x, exams[x] || x])])),
        setRow("level", setSelect(ui, "level", [["", t("set_level_default")], ...f.level.options.map(x => [x, x])]))),
      setGroup("set_group_you",
        setRow("name", setText(ui, "name")),
        setRow("goal", setText(ui, "goal", { placeholder: t("set_goal_placeholder") })),
        setRow("interests", setText(ui, "interests", { list: true, placeholder: t("set_interests_placeholder") }))));
  },

  voice: async (ui) => {
    // The voice's status counts every text the first time (seconds): the page does not wait for it.
    const holder = h("div", {}, h("p", { class: "center-note" }, t("loading")));
    const fill = async () => holder.replaceChildren(await voicePanel(fill));
    fill();
    return h("div", { class: "set-body" },
      setGroup(null, setRow("edge_tts_ok", setToggle(ui, "edge_tts_ok", fill))),  // the edge card says whether it may be used
      holder);
  },

  podcast: async (ui) => {
    const f = ui.data.fields;
    const st = ui.data.status;
    return h("div", { class: "set-body" },
      setGroup(null,
        setRow("podcast.lang", setSelect(ui, "podcast.lang", [["", t("set_follow_app")], ["tr", "Türkçe"], ["en", "English"]])),
        setRow("podcast.personal", setToggle(ui, "podcast.personal")),
        setRow("podcast.elevenlabs_queue", setToggle(ui, "podcast.elevenlabs_queue")),
        setRow("podcast.providers", orderControl(ui, "podcast.providers", f["podcast.providers"]))),
      st && !st.ffmpeg ? h("p", { class: "set-note" }, t("set_ffmpeg_missing")) : null,
      h("p", { class: "small" }, navLink("podcast", [t("set_to_podcasts"), icon("arrow")], null, "tile-link")));
  },

  chat: async (ui) => {
    const found = ui.data.status?.agents || {};
    const names = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", copilot: "GitHub Copilot", opencode: "OpenCode" };
    const agentLabel = (a, runs = false) => {
      const name = runs && a === "antigravity" ? `${names[a]} (${t("set_experimental")})` : names[a] || a;
      return found[a] === false ? `${name} · ${t("set_not_found")}` : name;
    };
    const models = { sonnet: t("set_model_sonnet"), opus: t("set_model_opus"), haiku: t("set_model_haiku") };
    const f = ui.data.fields;
    const title = (v) => v.charAt(0).toUpperCase() + v.slice(1);
    return h("div", { class: "set-body" },
      setGroup("set_group_chat",
        setRow("chat.agent", setSelect(ui, "chat.agent", [["", t("set_auto_agent")], ...f["chat.agent"].options.map(a => [a, agentLabel(a)])])),
        setRow("chat.model", setSelect(ui, "chat.model", f["chat.model"].options.map(m => [m, models[m] || m])))),
      setGroup("set_group_runs",
        setRow("runs.agent", setSelect(ui, "runs.agent", [["", t("set_auto_runs")], ...f["runs.agent"].options.map(a => [a, agentLabel(a, true)])])),
        found.antigravity || f["runs.agent"].value === "antigravity" ? h("p", { class: "set-note warn-note" }, t("set_runs_agy_note")) : null,
        f["runs.agent"].value === "opencode" ? h("p", { class: "set-note" }, t("set_runs_opencode_note")) : null,
        setRow("runs.model", setSelect(ui, "runs.model", f["runs.model"].options.map(m => [m, models[m] || m]))),
        setRow("runs.model_light", setSelect(ui, "runs.model_light", f["runs.model_light"].options.map(m => [m, models[m] || m]))),
        setRow("runs.effort", setSelect(ui, "runs.effort", f["runs.effort"].options.map(e => [e, t(`set_effort_${e}`)]))),
        setRow("runs.app_steps", setToggle(ui, "runs.app_steps")),
        setRow("runs.watch_gate", setToggle(ui, "runs.watch_gate"))),
      found.opencode || [f["chat.agent"].value, f["runs.agent"].value].includes("opencode") ? setGroup(null,
        setRow("opencode.model", setSelect(ui, "opencode.model", f["opencode.model"].options.map(m =>
          [m, m === f["opencode.model"].default ? `${m} · ${t("set_recommended")}` : m]))),
        h("p", { class: "set-note" }, t("set_opencode_note"))) : null,
      setGroup("set_group_voice",
        setRow("voice_chat.enabled", setToggle(ui, "voice_chat.enabled")),
        setRow("voice_chat.voice", setSelect(ui, "voice_chat.voice", f["voice_chat.voice"].options.map(v => [v, title(v)])))),
      found.codex === false ? h("p", { class: "set-note" }, t("set_voice_needs_codex")) : voiceWeek(ui.data.status?.voice_week),
      h("p", { class: "small muted" }, t("set_chat_note")));
  },

  keys: async (ui) => {
    let rows;
    try { rows = (await keyCall("GET")).keys; } catch { return h("p", { class: "warn" }, t("error")); }
    const box = h("div", { class: "set-body" });
    const paint = (list) => {
      rows = list;
      const byName = Object.fromEntries(rows.map(r => [r.name, r]));
      const group = (titleKey, names) => setGroup(titleKey, ...names.filter(n => byName[n]).map(n => keyRow(ui, byName[n], paint)));
      box.replaceChildren(
        h("p", { class: "lede" }, t("keys_lede")),
        group("keys_group_voice", ["GOOGLE_TTS_API_KEY", "AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION", "OPENAI_API_KEY"]),
        group("keys_group_podcast", ["GEMINI_API_KEY", "ELEVENLABS_API_KEY"]),
        h("p", { class: "small muted" }, t("keys_foot")));
    };
    paint(rows);
    return box;
  },


  computer: async (ui) => {
    const st = ui.data.status;
    const yes = (ok, good = "set_present", bad = "set_absent") => h("span", { class: `pill${ok ? " ok" : ""}` }, t(ok ? good : bad));
    const keys = h("ul", { class: "set-facts" }, Object.entries(st.keys).map(([name, ok]) => h("li", {}, h("code", {}, name), yes(ok))));
    const day = (code) => {
      const i = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].indexOf(code || "SUN");
      return new Date(2026, 10, 30 + i).toLocaleDateString(state.lang === "tr" ? "tr-TR" : "en-GB", { weekday: "long" });
    };
    const runs = st.schedule.length
      ? h("ul", { class: "set-facts" }, st.schedule.map(r => h("li", {}, h("code", {}, r.skill),
          h("span", {}, r.every === "day" ? t("set_run_day", { at: r.at }) : t("set_run_week", { day: day(r.day), at: r.at })))))
      : h("p", { class: "small muted" }, t("set_schedule_none"));
    const ts = st.tailscale;
    const tsLine = !ts.installed ? t("set_ts_none") : ts.serving ? t("set_ts_serving")
      : ts.ports.length ? t("set_ts_other", { ports: ts.ports.join(", ") }) : t("set_ts_off");
    const fact = (ic, key, ...content) => h("article", { class: "set-fact" }, h("div", { class: "set-fact-icon" }, icon(ic)),
      h("div", {}, h("h3", {}, t(`set_${key}`)), h("p", { class: "small muted" }, t(`set_${key}_help`)), ...content));
    return h("div", { class: "set-body" },
      h("p", { class: "lede" }, t("set_computer_lede")),
      h("div", { class: "set-facts-grid" },
        fact("key", "keys", keys, h("p", { class: "small" }, navLink("settings", [t("set_keys_manage"), icon("arrow")], "keys", "tile-link"))),
        fact("clock", "schedule", runs),
        fact("phone", "tailscale", h("p", { class: ts.funnel ? "set-ts warn" : "set-ts" }, ts.funnel ? t("set_ts_funnel") : tsLine)),
        fact("chat", "agents", h("ul", { class: "set-facts" }, Object.entries(st.agents).map(([a, ok]) =>
          h("li", {}, h("span", {}, { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", copilot: "GitHub Copilot", opencode: "OpenCode" }[a] || a), yes(ok, "set_found", "set_not_found"))))),
        fact("headphones", "ffmpeg", h("ul", { class: "set-facts" }, h("li", {}, h("code", {}, "ffmpeg"), yes(st.ffmpeg, "set_found", "set_not_found")))),
        fact("gear", "version", h("ul", { class: "set-facts" }, h("li", {}, h("span", {}, "Oknos"), h("code", {}, st.version))))),
      usageGroup());
  },
};

// ---------- Settings → This computer: what the agents cost (src/oknos/usage.py, GET /api/usage) ----------
// Every run and chat turn of the learner's agent is counted on this computer (learner/usage.jsonl). Claude Code's
// dollars are what the work would cost at API prices (a Pro or Max plan bills no tokens), Codex's are our estimate,
// Copilot's are its AI credits; the runs logged before the count began are estimated from their minutes.

const AGENT_NAMES = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", copilot: "GitHub Copilot", opencode: "OpenCode" };

function usageGroup() {
  const box = h("section", { class: "set-group", "aria-labelledby": "usage-title" },
    h("h2", { id: "usage-title" }, t("usage_title")), h("p", { class: "small muted" }, t("usage_loading")));
  api("/api/usage").then(u => box.replaceChildren(...usageBody(u))).catch(() =>
    box.replaceChildren(h("h2", { id: "usage-title" }, t("usage_title")), h("p", { class: "small muted" }, t("set_failed"))));
  return box;
}

function usageBody(u) {
  const usd = (x) => `$${Number(x || 0).toLocaleString(LOCALE(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const min = (x) => Number(x || 0).toLocaleString(LOCALE(), { maximumFractionDigits: 1 });
  const day = (iso, opts) => new Date(`${iso}T12:00:00`).toLocaleDateString(LOCALE(), opts);
  const kind = (k) => (state.strings[`usage_kind_${k}`] ? t(`usage_kind_${k}`) : k);
  const model = (m) => (m ? String(m).replace("[1m]", " (1M)") : t("usage_model_unknown"));
  const head = [h("h2", { id: "usage-title" }, t("usage_title")), h("p", { class: "small" }, t("usage_lede"))];
  if (!u.first) return [...head, h("p", { class: "small muted" }, t("usage_none"))];
  const tot = u.totals;
  const stat = (n, label) => h("span", { class: "stat" }, h("b", {}, n), h("span", {}, label));
  const table = (cols, rows) => h("table", { class: "tbl" },
    h("thead", {}, h("tr", {}, cols.map((c, i) => h("th", { class: i ? "num" : "" }, c)))),
    h("tbody", {}, rows.map(r => h("tr", {}, r.map((c, i) => h("td", { class: i ? "num" : "" }, c))))));
  const sub = (key) => h("div", { class: "panel-head" }, h("h3", {}, t(key)));
  const weeks = u.weeks.slice(Math.max(u.weeks.findIndex(w => w.runs), 0));  // from the first week with a run
  const days = u.days.filter(d => d.runs);
  return [
    ...head,
    h("div", { class: "stats" },
      stat(usd(tot.week.usd), t("usage_week")),
      stat(usd(tot.month.usd), t("usage_month")),
      stat(usd(u.per_day_usd), t("usage_per_day")),
      stat(String(tot.all.runs), t("usage_runs_since", { d: day(u.first, { day: "numeric", month: "short" }) }))),
    tot.all.estimated ? h("p", { class: "small muted" }, t("usage_estimated", { n: tot.all.estimated, d: day(u.measured_from || u.first, { day: "numeric", month: "long" }) })) : null,
    sub("usage_by_kind"),
    table([t("usage_col_kind"), t("usage_col_runs"), t("usage_col_avg_min"), t("usage_col_avg_usd"), t("usage_col_total")],
      u.by_kind.map(g => [kind(g.key), String(g.runs), min(g.avg_minutes), usd(g.avg_usd), usd(g.usd)])),
    sub("usage_by_agent"),
    table([t("usage_col_agent"), t("usage_col_runs"), t("usage_col_basis"), t("usage_col_total")],
      u.by_agent.map(g => [`${AGENT_NAMES[g.key[0]] || g.key[0]} · ${model(g.key[1])}`, String(g.runs),
        g.basis.map(b => t(`usage_basis_${b}`)).join(", "), usd(g.usd)])),
    sub("usage_by_week"),
    table([t("usage_col_week"), t("usage_col_runs"), t("usage_col_minutes"), t("usage_col_total")],
      weeks.map(w => [day(w.week, { day: "numeric", month: "short" }), String(w.runs), min(w.minutes), usd(w.usd)])),
    days.length ? sub("usage_by_day") : null,
    days.length ? table([t("usage_col_day"), t("usage_col_runs"), t("usage_col_minutes"), t("usage_col_total")],
      days.slice().reverse().map(d => [day(d.date, { weekday: "short", day: "numeric", month: "short" }), String(d.runs), min(d.minutes), usd(d.usd)])) : null,
    h("p", { class: "small muted" }, t("usage_where"), " ",
      h("a", { href: "https://github.com/soulipaco/oknos/blob/main/docs/AGENT-PLANS.md", target: "_blank", rel: "noopener" }, t("usage_plans_link"))),
  ];
}

// ---------- Settings → Keys (?settings=keys, src/oknos/keys.py) ----------
// The learner's own keys, pasted here instead of written into learner/secrets.env by hand. A key goes
// to the server and never comes back: a row shows only whether it is set, from where, and its last 4.

const KEY_INFO = {
  GOOGLE_TTS_API_KEY: { service: "Google Cloud Text-to-Speech", url: "https://console.cloud.google.com/apis/credentials" },
  AZURE_SPEECH_KEY: { service: "Azure Speech", url: "https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices" },
  AZURE_SPEECH_REGION: { service: "Azure Speech", url: "https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices", plain: true },
  OPENAI_API_KEY: { service: "OpenAI", url: "https://platform.openai.com/api-keys" },
  GEMINI_API_KEY: { service: "Gemini", url: "https://aistudio.google.com/apikey" },
  ELEVENLABS_API_KEY: { service: "ElevenLabs", url: "https://elevenlabs.io/app/settings/api-keys" },
};
const KEY_RESULTS = ["ok", "ok_restricted", "ok_credits", "missing", "azure_pair", "refused", "offline"];

async function keyCall(method, name = "", tail = "", body) {
  const opts = { method, headers: { "X-Oknos-Lang": state.lang } };
  if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
  const res = await fetch(`/api/settings/keys${name ? `/${name}` : ""}${tail}`, opts);
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).detail || ""; } catch { /* no reason given */ }
    const err = new Error(String(res.status));
    err.status = res.status; err.detail = detail;
    throw err;
  }
  return res.json();
}

function keyRow(ui, row, repaint) {
  const info = KEY_INFO[row.name] || { service: row.name, url: null };
  const id = `key-${row.name}`;
  const badge = !row.set ? h("span", { class: "pill" }, t("keys_unset"))
    : h("span", { class: "pill ok" }, t(row.source === "env" ? "keys_set_env" : "keys_set"),
        row.last4 ? h("code", { class: "key-last4" }, info.plain ? row.last4 : `…${row.last4}`) : null);
  const input = h("input", {
    id, class: "set-input", type: info.plain ? "text" : "password", autocomplete: "off", spellcheck: "false",
    autocapitalize: "off", maxlength: 600, "aria-describedby": `${id}-help`,
    placeholder: t(info.plain ? "keys_placeholder_region" : row.set ? "keys_placeholder_new" : "keys_placeholder"),
  });
  const result = h("p", { class: "key-result small", role: "status" });
  const say = (text, kind = "") => { result.textContent = text; result.className = `key-result small${kind ? ` ${kind}` : ""}`; };
  const save = h("button", { class: "primary small-btn", type: "submit" }, t("keys_save"));
  const test = h("button", { class: "secondary small-btn", type: "button" }, t("keys_test"));
  const remove = h("button", { class: "link-button", type: "button" }, t("keys_remove"));
  const form = h("form", { class: "key-form", novalidate: true }, input, h("div", { class: "key-buttons" }, save, test, remove));
  const settle = () => { input.disabled = save.disabled = false; test.disabled = !row.set; remove.hidden = !row.in_file; };
  const busy = () => { input.disabled = save.disabled = test.disabled = remove.disabled = true; };
  settle();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) { say(t("keys_empty"), "bad"); return; }
    busy(); say(t("keys_saving"));
    try {
      const data = await keyCall("POST", row.name, "", { value });
      input.value = "";
      repaint(data.keys);
      flashKey(ui, t("keys_saved"));
    } catch (err) {
      settle(); remove.disabled = false;
      say(err.status === 422 ? t("keys_bad_value", { why: err.detail }) : t("set_failed"), "bad");
    }
  });
  test.addEventListener("click", async () => {
    busy(); say(t("keys_testing"));
    try {
      const r = await keyCall("POST", row.name, "/test");
      const code = KEY_RESULTS.includes(r.code) ? r.code : "refused";
      const text = code === "ok" && r.detail && row.service === "azure" ? t("keys_test_ok_azure", { n: r.detail })
        : t(`keys_test_${code}`, { detail: r.detail || "—" });
      say(text, r.ok ? "ok" : "bad");
    } catch { say(t("set_failed"), "bad"); }
    settle(); remove.disabled = false;
  });
  remove.addEventListener("click", async () => {
    if (!confirm(t("keys_remove_confirm", { name: t(`key_${row.name}`) }))) return;
    busy();
    try { repaint((await keyCall("DELETE", row.name)).keys); flashKey(ui, t("keys_removed")); }
    catch { settle(); remove.disabled = false; say(t("set_failed"), "bad"); }
  });
  return h("div", { class: "set-row key-row" },
    h("div", { class: "set-text" },
      h("div", { class: "key-head" }, h("label", { class: "set-label", for: id }, t(`key_${row.name}`)), badge),
      h("p", { class: "small muted", id: `${id}-help` }, t(`key_${row.name}_help`), " ",
        info.url ? h("a", { href: info.url, target: "_blank", rel: "noopener noreferrer" }, t("keys_where")) : null),
      row.source === "env" ? h("p", { class: "small key-env" }, t("keys_env_note")) : null),
    form, result);
}

function flashKey(ui, text) {
  ui.flash.className = "set-flash ok";
  ui.flash.textContent = text;
  clearTimeout(ui.flashTimer);
  ui.flashTimer = setTimeout(() => { ui.flash.textContent = ""; }, 2200);
}

function orderControl(ui, key, f) {
  // An ordered list of services (podcast.providers): unset, it follows the voice order.
  const box = h("div", { class: "set-order" });
  const label = (n) => f.labels[n] || n;
  const paint = () => {
    const field = ui.data.fields[key];
    const own = Array.isArray(field.value) && field.value.length ? [...field.value] : null;
    const save = async (next) => { if (await saveSetting(ui, { [key]: next })) paint(); };
    if (!own) {
      box.replaceChildren(
        h("p", { class: "small" }, t("set_follows_voice", { list: field.follows.map(label).join(" → ") || "—" })),
        ui.editable ? h("button", { class: "secondary small-btn", type: "button", onclick: () => save(field.follows.length ? field.follows : [field.options[0]]) }, t("set_own_order")) : null);
      return;
    }
    const move = (i, d) => { const next = [...own]; [next[i], next[i + d]] = [next[i + d], next[i]]; save(next); };
    box.replaceChildren(
      h("ol", { class: "set-order-list" }, own.map((n, i) => h("li", {},
        h("span", { class: "set-order-name" }, `${i + 1}. ${label(n)}`),
        h("span", { class: "voice-tools" },
          h("button", { class: "icon-btn", type: "button", "aria-label": t("voice_up"), title: t("voice_up"), disabled: !ui.editable || i === 0, onclick: () => move(i, -1) }, icon("up")),
          h("button", { class: "icon-btn", type: "button", "aria-label": t("voice_down"), title: t("voice_down"), disabled: !ui.editable || i === own.length - 1, onclick: () => move(i, 1) }, icon("down")),
          h("button", { class: "icon-btn", type: "button", "aria-label": t("voice_remove"), title: t("voice_remove"), disabled: !ui.editable || own.length === 1, onclick: () => save(own.filter(x => x !== n)) }, icon("close")))))),
      h("div", { class: "set-order-add" },
        field.options.filter(n => !own.includes(n)).map(n => h("button", { class: "pod-act", type: "button", disabled: !ui.editable, onclick: () => save([...own, n]) }, icon("plus"), label(n)))),
      ui.editable ? h("button", { class: "link-button", type: "button", onclick: () => save(null) }, t("set_use_voice_order")) : null);
  };
  paint();
  return box;
}
