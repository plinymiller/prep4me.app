import { call, explain, Failure, syncNow,              } from "./api.js";
import { apply, describe, isDone, outgoing,                             } from "./check.js";
import { button, h } from "./dom.js";
import {
  catalog, daysLine, fmt, LEVEL_DAYS, levelName, onHand, peopleCount, petCount, plural, summarize, withFigures,                         
} from "./engine.js";
import { Grid } from "./grid.js";
import { Household,            } from "./household.js";
import { cite, guideNotes, showFigures } from "./figures.js";
import { showLibrary } from "./library.js";
import { showMedications } from "./medications.js";
import { showPeople } from "./people.js";
import { showPlaces } from "./places.js";
import { readNumber, toCsv } from "./rows.js";
import { showToGet } from "./shopping.js";
import { showSmallList } from "./smalllist.js";
import { showStorm } from "./storm.js";
import { careful, day, field, form, money,                       } from "./ui.js";

const root = document.getElementById("desk") ;
const small = matchMedia("(max-width: 899px)");
const PAGES = [
  ["list", "List"], ["toget", "To get"], ["places", "Places"], ["storm", "Storm"], ["people", "People"], ["medications", "Medications"], ["library", "Library"],
  ["household", "Household"], ["figures", "Figures"], ["check", "Check"], ["binder", "Binder"], ["account", "Account"],
]         ;

let account                 = null;
let home                   = null;
let grid              = null;
/** Draws the open page again from the household's list. */
let redraw             = () => {};

// The line under the page's name that says what just happened

const status = h("p", { class: "status", role: "status" });
const syncLine = h("p", { class: "sync", role: "status" });
function say(message        , undo = false)       {
  status.replaceChildren(message);
  if (undo && home?.canUndo) status.append(" ", button("Undo", () => { home?.undo(); say("Taken back."); grid?.focus(); }, "plain"));
}
function saySync(message        )       {
  if (syncLine.textContent !== message) syncLine.textContent = message;
}

// Keeping in step with the phones

const ENDED = {
  signed_out: "You were signed out on this computer.",
  household_changed: "This account's household has changed.",
  subscription_needed: "The subscription has ended. Nothing was deleted, and the list is still on your phones.",
};
let syncing = false;
let timer = 0;
function syncIn(ms        )       {
  clearTimeout(timer);
  timer = window.setTimeout(() => void tick(), ms);
}
async function tick()                {
  const mine = home;
  if (!mine || syncing) return;
  if (document.hidden && !mine.unsent) return; // Starts again when the tab is looked at.
  syncing = true;
  let wait = 4000;
  try {
    if (mine.unsent) saySync("Saving");
    await syncNow(mine);
    saySync("Saved");
  } catch (e) {
    const code = e instanceof Failure ? e.code : "";
    if (code === "signed_out" || code === "household_changed" || code === "subscription_needed") {
      const lost = mine.unsent;
      await start(ENDED[code],
        lost ? ` ${plural(lost, "change")} made here ${lost === 1 ? "wasn't" : "weren't"} saved.` : "");
      return;
    }
    wait = 10_000;
    saySync(mine.unsent ? "Not saved yet. Your changes are in this tab and will send when Prep4Me can be reached. Keep it open." : "Can't reach Prep4Me. This list may be out of date.");
  } finally {
    syncing = false;
    if (home === mine) syncIn(wait);
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncIn(0); });
addEventListener("online", () => syncIn(0));
addEventListener("beforeunload", (e) => { if (home?.unsent) e.preventDefault(); });

// Opening the Desk

async function start(...notes          )                {
  clearTimeout(timer);
  home = null;
  grid = null;
  checked = null;
  redraw = () => {};
  account = null;
  try {
    account = await call         ("GET", "/v1/me");
  } catch (e) {
    if (e instanceof Failure && e.code === "signed_out") return showSignIn(notes.join(""));
    frame(h("h1", {}, "The Desk can't open"), h("p", {}, explain(e)), button("Try again", () => void start(), "solid"));
    return;
  }
  const paid = new URLSearchParams(location.search).get("paid");
  if (paid) {
    history.replaceState(null, "", location.pathname + location.hash);
    notes.push(await finishCheckout(paid));
  }
  // The whole website is part of the subscription, so nothing of the list is asked for without it.
  if (!account.subscription.active) return showGate(notes.join(""));
  if (!account.household) return showNoHousehold(notes.join(""));
  frame(h("p", {}, "Getting your list"));
  const opened = new Household(account.household.id);
  try {
    await syncNow(opened);
  } catch (e) {
    frame(h("h1", {}, "The list can't be shown"), h("p", {}, explain(e)), button("Try again", () => void start(), "solid"));
    return;
  }
  home = opened;
  opened.onChange = () => {
    redraw();
    if (opened.unsent) syncIn(400);
  };
  saySync("Saved");
  openPage();
  if (notes.length) say(notes.join(""));
  syncIn(4000);
}

/** A plain page with one column, for everything before the list. */
function frame(...content                   )       {
  root.replaceChildren(h("header", { class: "nav" }, h("p", { class: "wide name" }, "Prep4Me")), h("main", { class: "page" }, ...content));
}

function showSignIn(note = "")       {
  const { row, input } = field("Email address", { type: "email", autocomplete: "email", name: "email" });
  frame(
    h("h1", {}, "Prep4Me on the web"),
    note ? h("p", { role: "status" }, note) : "",
    h("p", {}, "The whole app in your browser, for households with the subscription."),
    h("p", {}, "Sign in with the same email address as in the app. We'll email you a six-digit code. There is no password."),
    form([row], "Email me a code", async () => {
      const email = input.value.trim();
      const sent = await call                                                 ("POST", "/v1/auth/email/start", { email });
      showCode(email, sent);
    }),
  );
  input.focus();
}

function showCode(email        , sent                                                 )       {
  const { row, input } = field("Code", { inputmode: "numeric", autocomplete: "one-time-code", maxlength: 12, name: "code" });
  frame(
    h("h1", {}, "Enter the code"),
    h("p", {}, `Enter the six digits sent to ${email}. The code works for 10 minutes.`),
    sent.developmentCode ? h("p", { class: "marker" }, `Test server, no email is sent. The code is ${sent.developmentCode}.`) : "",
    form([row], "Sign in", async () => {
      await call("POST", "/v1/auth/email/finish", { email, challenge: sent.challenge, code: input.value, deviceName: "The Desk, in a browser" });
      await start();
    }, [button("Use another address", () => showSignIn(), "plain")]),
    h("p", { class: "small" }, "This browser stays signed in for 180 days after its last use. On a shared computer, sign out under Account when you're done."),
  );
  input.focus();
}

/** Joining the household someone else made. */
function joining()         {
  const { row, input } = field("Invitation", { autocomplete: "off", name: "invitation" });
  return [
    h("h2", {}, "Join a household"),
    h("p", {}, "If someone gave you an invitation, enter it here."),
    form([row], "Join", async () => {
      await call("POST", "/v1/household/join", { code: input.value });
      await start();
    }),
  ];
}

/** All there is without the subscription: getting it, joining a household that has it, and leaving. */
function showGate(note = "")       {
  const house = account .household;
  frame(
    h("h1", {}, "Prep4Me on the web needs the subscription"),
    note ? h("p", { role: "status" }, note) : "",
    h("p", {}, "With it, the whole app opens here: the list, To get, Places, Storm mode, People, Medications and the Library."),
    subscription(),
    h("div", { class: "buttons" }, button("Check again", () => void start())),
    ...(house ? [h("h2", {}, "Your household"), h("p", {}, "The server's copy of your list is kept, and each phone has its own."), leaving()] : joining()),
    h("h2", {}, "Your account"),
    accountButtons(),
  );
}

function showNoHousehold(note = "")       {
  const problem = h("p", { class: "problem", role: "alert" });
  const begin = button("Start a list here", async () => {
    begin.disabled = true;
    problem.textContent = "";
    try {
      await call("POST", "/v1/household", {});
      await start();
      startList();
    } catch (e) {
      problem.textContent = explain(e);
      begin.disabled = false;
    }
  }, "solid");
  frame(
    h("h1", {}, "No list on this account yet"),
    note ? h("p", { role: "status" }, note) : "",
    h("h2", {}, "Your list is on a phone"),
    h("p", {}, "In the app, open Household, then Account and sync, sign in with this address and turn sync on. Then come back here."),
    button("Check again", () => void start()),
    h("h2", {}, "You're new to Prep4Me"),
    h("p", {}, "Start a list here with the usual items, all at zero. If you already have a list on a phone, turn sync on there instead."),
    problem, begin,
    ...joining(),
    subscription(),
    h("h2", {}, "Your account"),
    accountButtons(),
  );
}

/** Puts the usual items on a list that has none. */
function startList()       {
  if (!home || home.hasList) return;
  home.begin();
  history.replaceState(null, "", "#household");
  openPage();
  say("Your list is started. Set who it is for, then count what you have.");
}

// The pages

function openPage()       {
  if (!home || !account) return;
  const pages = PAGES.filter(([id]) => id !== "check" || account .checksLeft !== null);
  const page = pages.find(([id]) => `#${id}` === location.hash.split("-")[0])?.[0] ?? "list";
  const nav = h("nav", { "aria-label": "Pages" },
    ...pages.map(([id, name]) => h("a", { href: `#${id}`, "aria-current": id === page ? "page" : null }, name)));
  const lights = button("Lights out", () => {
    const on = document.documentElement.classList.toggle("lights-out");
    lights.setAttribute("aria-pressed", String(on));
    try { localStorage.setItem("lights-out", on ? "1" : ""); } catch { /* It still works for this visit. */ }
  }, "plain", { "aria-pressed": String(document.documentElement.classList.contains("lights-out")) });
  status.replaceChildren();
  document.title = `${PAGES.find(([id]) => id === page) [1]} · Prep4Me Desk`;
  const main = h("main", { class: page === "list" ? "" : "page", id: "main", tabindex: -1 });
  root.replaceChildren(
    h("header", { class: "nav" }, h("p", { class: "wide name" }, "Prep4Me"), nav, syncLine, lights), status, main);
  const show                                  = {
    list: () => (small.matches ? shared(showSmallList)(main, home ) : showList(main, home )),
    toget: () => shared(showToGet)(main, home ),
    places: () => shared(showPlaces)(main, home ),
    storm: () => shared(showStorm)(main, home ),
    people: () => shared(showPeople)(main, home ),
    medications: () => shared(showMedications)(main, home ),
    figures: () => shared(showFigures)(main, home ),
    library: () => { redraw = () => {}; void showLibrary(main, location.hash.slice("#library-".length)); },
    household: () => showHousehold(main, home ),
    check: () => showCheck(main, home ),
    binder: () => showBinder(main, home ),
    account: () => showAccount(main),
  };
  main.classList.toggle("page", page !== "list" || small.matches);
  show[page]();
}
/** A page from its own file, with what it needs. */
const shared = (page      ) => (main             , from           )       => {
  const house = account .household ;
  const tools        = {
    home: from, say,
    owner: house.members.some((m) => m.owner && m.id === account .user.id),
    share: async (part) => {
      await call("POST", "/v1/household/switches", { [part]: true });
      house[part] = true;
      syncIn(0);
      say("Shared. What is on the phones shows here once they have synced.");
    },
  };
  redraw = page(main, tools);
}
addEventListener("hashchange", () => { openPage(); scrollTo(0, 0); document.getElementById("main")?.focus({ preventScroll: true }); });
small.addEventListener("change", openPage);

const summaryOf = (from           )          => summarize(from.profile(), from.lines(), from.figures());

function daysHead(s         )              {
  const d = daysLine(s);
  return h("div", {}, h("h1", { class: "wide" }, d.holds), h("p", {}, `Level ${s.level}. ${d.why}.`));
}

function gauge(s         , upright         )              {
  let position = 10;
  for (let i = 0, before = 0; i < LEVEL_DAYS.length; before = LEVEL_DAYS[i] , i++) {
    if (s.days < LEVEL_DAYS[i] ) { position = i + (s.days - before) / (LEVEL_DAYS[i]  - before); break; }
  }
  const label = `${plural(s.days, "day")}${s.limiting ? `: ${s.limiting.name.toLowerCase()}` : ""}`;
  const pointer = h("div", { class: "pointer" }, h("span", { class: `cond${position > 6 ? " flip" : ""}` }, label));
  pointer.style.setProperty("--at", `${position * 10}%`);
  return h("div", { class: `gauge ${upright ? "upright" : ""}`, role: "img", "aria-label": `Level ${s.level} of 10. ${label}.` },
    h("div", { class: "marks" }, ...LEVEL_DAYS.map((_, i) =>
      h("div", { class: `mark ${i < s.level ? "on" : ""}` },
        upright && h("span", { class: "wide" }, String(i + 1)), h("span", { class: "shape" }), upright && h("span", { class: "cond" }, levelName(i + 1))))),
    pointer);
}

function nextSteps(s         )              {
  if (!s.steps.length) return h("p", {}, `Every need covers ${levelName(s.nextLevel)}.`);
  return h("section", {},
    h("h2", {}, `To reach ${levelName(s.nextLevel)}`),
    h("ul", { class: "marker steps" }, ...s.steps.map((x) => h("li", {}, h("span", {}, x.name), h("span", { class: "cond" }, `+ ${fmt(x.qty)} ${x.unit}`)))),
    h("p", { class: "pair" }, h("span", {}, "Cost"), h("span", { class: "wide" }, money(s.stepCost))),
    s.stepCostMissing ? h("p", { class: "small" }, `${plural(s.stepCostMissing, "line has", "lines have")} no cost yet. Costs are the ones you type in.`) : null);
}

function showList(main             , from           )       {
  const head = h("div", { class: "head" });
  const levels = h("aside", { class: "levels", "aria-label": "Levels" });
  const next = h("div");
  const about = h("div");
  const need = h("select", { class: "input", id: "add-to" }, ...catalog.needs.map((n) => h("option", { value: n.id }, n.name)));
  const table = new Grid({ home: from, say, onMove: () => showAbout() });
  grid = table;
  table.addTo = need.value = "food";
  need.addEventListener("change", () => { table.addTo = need.value; });
  const showAbout = () => {
    const line = table.current;
    const its = line && catalog.needs.find((n) => n.id === line.needId);
    about.replaceChildren(...(line && its ? [
      h("h2", {}, line.name),
      its.rule ? h("p", { class: "small" }, `${its.name}: ${its.rule} `, ...cite(its.source)) : "",
      guideNotes(its.id),
    ] : []));
  };
  const file = h("input", {
    type: "file", accept: ".csv,.tsv,text/csv", hidden: true,
    onchange: async () => {
      const chosen = file.files?.[0];
      file.value = "";
      if (chosen) table.bring(await chosen.text());
    },
  });
  main.append(h("div", { class: "desk" },
    levels,
    h("section", { class: "middle", "aria-label": "The list" }, head, table.element),
    h("aside", { class: "side", "aria-label": "Next step" },
      next,
      h("section", {},
        h("h2", {}, "Add and move lines"),
        h("label", { class: "field" }, h("span", {}, "New lines go under"), need),
        h("div", { class: "buttons" },
          button("Export CSV", () => download("prep4me-list.csv", toCsv(withFigures(from.lines(), from.figures())))),
          button("Import CSV", () => file.click()), file),
        h("p", { class: "small" }, "Or paste rows from a spreadsheet: item, stored, in use, place, use by, cost. A row whose name is already on the list updates that line."),
        h("p", { class: "small", id: "grid-help" }, "Arrow keys move. Enter edits. Tab crosses the row. Space selects. Escape, then Tab, leaves the table.")),
      about)));
  redraw = () => {
    const s = summaryOf(from);
    const storm = from.stormStartedAt();
    head.replaceChildren(daysHead(s), storm ? h("p", { class: "marker" }, `Storm mode started ${day(storm)}. `, h("a", { href: "#storm" }, "Open Storm mode")) : "");
    levels.replaceChildren(gauge(s, true));
    next.replaceChildren(from.hasList ? nextSteps(s) : h("section", {}, h("h2", {}, "The list is empty"),
      h("p", { class: "small" }, "Start with the usual items, all at zero. If your list is on a phone, wait until it has synced."),
      button("Add the usual items", startList, "solid")));
    table.show(s);
  };
  redraw();
  showAbout();
  table.focus();
}

function download(name        , content        )       {
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv" }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showHousehold(main             , from           )       {
  const save = (fields                       ) => {
    from.together(() => from.edit("profile", "household", fields));
    say("Changed.", true);
  };
  const numbers                                                     = [
    ["adults", "Adults"], ["olderAdults", "Older adults"], ["children", "Children"], ["infants", "Infants"],
    ["dogs", "Dogs"], ["cats", "Cats"], ["otherPets", "Other pets"], ["petWaterGal", "Gallons of water for each pet a day"],
  ];
  const choices                                         = [
    ["waterSource", "Water", [["city", "City water"], ["well", "Well"], ["other", "Other"]]],
    ["heatSource", "Heat", [["electric", "Electric"], ["gas", "Gas"], ["wood", "Wood"], ["oil", "Oil"], ["propane", "Propane"]]],
    ["backupPower", "Backup power", [["none", "None"], ["generator", "Generator"], ["battery", "Battery"], ["solar", "Solar"]]],
  ];
  const inputs = new Map                                                                    ();
  const rows                              = {};
  for (const [name, label] of numbers) {
    const { row, input } = field(label, { inputmode: "decimal", autocomplete: "off" });
    input.addEventListener("change", () => {
      const n = readNumber(input.value);
      const whole = name !== "petWaterGal";
      if (n === null || (whole && (n % 1 || n > 99))) {
        say(whole ? "Type a whole number from 0 to 99." : "Type a number, such as 0.5.");
        input.value = fmt(from.profile()[name]          );
      } else save({ [name]: n });
    });
    inputs.set(name, input);
    rows[name] = row;
  }
  for (const [name, label, options] of choices) {
    const select = h("select", { class: "input", onchange: () => save({ [name]: select.value }) }, ...options.map(([value, text]) => h("option", { value }, text)));
    inputs.set(name, select);
    rows[name] = h("label", { class: "field" }, h("span", {}, label), select);
  }
  const medication = h("input", { type: "checkbox", onchange: () => save({ medication: medication.checked }) });
  const facts = h("textarea", { class: "input", rows: 8, maxlength: 10_000, onchange: () => save({ homeFacts: facts.value }) });
  inputs.set("homeFacts", facts);
  main.append(
    h("h1", {}, "Household"),
    h("p", {}, "Every amount on the list follows these numbers. Changes show on the phones too. ", h("a", { href: "#figures" }, "Figures and sources")),
    h("div", { class: "columns" },
      h("section", {}, h("h2", {}, "People and pets"), ...numbers.map(([n]) => rows[n] )),
      h("section", {}, h("h2", {}, "The home"), ...choices.map(([n]) => rows[n] ),
        h("label", { class: "check" }, medication, h("span", {}, "Count days of medication")),
        h("label", { class: "field tall" }, h("span", {}, "Home facts, such as shutoffs and the meeting place"), facts))));
  redraw = () => {
    const p = from.profile();
    for (const [name, input] of inputs) {
      if (input === document.activeElement) continue; // Never under someone's typing.
      const value = name === "homeFacts" ? from.homeFacts() : p[name                  ];
      input.value = typeof value === "number" ? fmt(value) : String(value);
    }
    medication.checked = p.medication;
  };
  redraw();
}

function showBinder(main             , from           )       {
  const paper = h("article", { class: "binder" });
  main.append(h("div", { class: "buttons screen-only" }, button("Print binder", () => print(), "solid")), paper);
  redraw = () => {
    const s = summaryOf(from);
    const p = from.profile();
    const d = daysLine(s);
    const lines = s.needs.flatMap((n) => n.lines).filter((l) => l.applies);
    const places = [...new Set(lines.map((l) => l.place))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
    const table = (rows                     , kind = "") => h("table", { class: kind }, h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c ?? h("span", { class: "tick" })))))));
    const stock = (l      ) => {
      const on = onHand(l);
      return [null, l.name, `${fmt(on.stored)} stored, ${fmt(on.inuse)} in use${l.kind === "supply" ? ` (${l.unit})` : ""}`, l.useBy ? `Use by ${day(l.useBy)}` : ""];
    };
    const get = (kind        ) => from.all(kind).sort((a, b) => Number(a.fields.sortOrder ?? 0) - Number(b.fields.sortOrder ?? 0)).map((r) => r.fields);
    const str = (v                   ) => (typeof v === "string" ? v : "");
    const meetings = get("meeting").filter((m) => str(m.place) || str(m.address) || str(m.note));
    const comms = get("comms")[0];
    const contacts = get("contact");
    const names                         = { city: "City water", well: "Well", other: "Other", electric: "Electric", gas: "Gas", wood: "Wood", oil: "Oil", propane: "Propane", none: "None", generator: "Generator", battery: "Battery", solar: "Solar" };
    paper.replaceChildren(
      h("h1", { class: "wide" }, "Household binder"),
      h("p", {}, `${d.holds}. ${d.why}. Printed ${day(Date.now())}.`),
      h("h2", {}, "The list, by place"),
      ...places.map((place) => h("section", { class: "keep" }, h("h3", {}, place || "No place set"), table(lines.filter((l) => l.place === place).map(stock), "stock"))),
      h("h2", {}, "Contact plan"),
      ...(from.shareContacts ? [
        contacts.length ? table(contacts.map((c) => [str(c.name), str(c.phones).split("\n").join(", "), str(c.note)])) : h("p", {}, "No contacts yet. Add them under People."),
        ...meetings.map((m) => h("p", {}, `Meeting place: ${[str(m.place), str(m.address), str(m.note)].filter(Boolean).join(", ")}`)),
        table(get("number").filter((n) => str(n.number)).map((n) => [str(n.label), str(n.number)])),
        ...(comms ? [str(comms.fallback), str(comms.schedule), str(comms.notes)].filter(Boolean).map((t) => h("p", { class: "lines" }, t)) : []),
      ] : [h("p", {}, "The contact plan isn't shared with the web. Print it from the phone, or turn on sharing under People.")]),
      h("h2", {}, "Home facts"),
      h("p", {}, `${plural(peopleCount(p), "person", "people")}, ${plural(petCount(p), "pet")}. Water: ${names[p.waterSource]}. Heat: ${names[p.heatSource]}. Backup power: ${names[p.backupPower]}.`),
      h("p", { class: "lines" }, from.homeFacts() || "Nothing written yet. Add shutoffs and the meeting place under Household."),
      h("h2", {}, "Guide notes"),
      ...s.needs.filter((n) => n.lines.length && catalog.guide.some((g) => g.need === n.need.id)).map((n) => h("section", {}, h("h3", {}, n.need.name), guideNotes(n.need.id))),
      h("p", { class: "small" }, `Amounts follow public guidance read ${day(catalog.readOn)}. Sources are under Figures.`));
  };
  redraw();
}

// The AI check

/** The last check, kept while the tab is open. */
let checked                                                                       = null;
let assumptions = "";

function showCheck(main             , from           )       {
  redraw = () => {};
  const left = account .checksLeft ?? 0;
  const month = h("p", { class: "small" });
  const count = () => { month.textContent = `${plural(account .checksLeft ?? 0, "check")} left this month for the household.`; };
  count();
  const results = h("section", { "aria-label": "What the check found", tabindex: -1 });
  main.append(h("h1", {}, "Check the list"),
    h("p", {}, "Claude, an AI made by Anthropic, reads your list and points out entries that are unclear or that conflict. It changes nothing. You decide about each suggestion."));
  {
    const words = h("textarea", { class: "input", rows: 4, maxlength: 1000, oninput: () => { assumptions = words.value; preview(); } });
    words.value = assumptions;
    const exact = h("pre", { class: "sent", tabindex: 0, "aria-label": "Exactly what is sent" });
    const preview = () => { exact.textContent = JSON.stringify(outgoing(from, assumptions).list, null, 1); };
    const problem = h("p", { class: "problem", role: "alert" });
    const go = button("Agree and send to Anthropic", async () => {
      const sent = outgoing(from, assumptions);
      go.disabled = true;
      problem.textContent = "";
      say("Checking. This can take a minute or two.");
      try {
        const answer = await call                                       ("POST", "/v1/check", { agreed: true, list: sent.list }, 220);
        if (home !== from) return;
        account .checksLeft = answer.left;
        checked = { sent, findings: answer.findings };
        say("The check is done.");
        count();
        showFindings(results, from);
        if (location.hash === "#check") results.focus();
      } catch (e) {
        say("");
        problem.textContent = explain(e);
      } finally {
        go.disabled = account?.checksLeft === 0;
      }
    }, "solid");
    go.disabled = left === 0;
    main.append(
      h("label", { class: "field tall" }, h("span", {}, "What are you planning for? You can leave this empty. It is sent with the list and not saved."), words),
      h("section", {}, h("h2", {}, "What is sent"),
        h("p", {}, "Sent to Anthropic: the names, amounts, units and use-by dates on your list, how many people and pets you have, how the home gets water, heat and backup power, daily amounts you changed, and what you typed above."),
        h("p", {}, "Not sent: anything under Health, medications, contacts, places, home facts, costs, your email address or who is in the household. If you typed something private into the name of a line, change it first."),
        h("details", {}, h("summary", {}, "See exactly what is sent"), exact),
        h("p", {}, "Prep4Me doesn't keep what is sent or the answer. Anthropic handles it under its own terms and may keep it for a time."),
        problem, h("div", { class: "buttons" }, go), month));
    redraw = () => { preview(); showFindings(results, from); };
    preview();
  }
  main.append(results);
  showFindings(results, from);
}

function showFindings(box             , from           )       {
  if (!checked) return;
  const { sent, findings } = checked;
  const name = (id        ) => sent.list.lines.find((l) => l.id === id)?.name ?? "";
  box.replaceChildren(h("h2", {}, "What the check found"),
    findings.length ? h("p", {}, "An AI wrote this and it can be wrong. Check the package before you change an amount.") : h("p", {}, "Nothing unclear and no conflicts. An AI can miss things, so this isn't a promise that the list is right."),
    h("ul", { class: "findings" }, ...findings.map((f) => {
      const s = f.suggestion;
      const answer = h("div", { class: "buttons" });
      const settle = (note        ) => {
        f.note = note;
        say(note);
        showFindings(box, from);
      };
      if (s && isDone(from, s, sent)) answer.append(h("p", { class: "soft" }, "Changed."));
      else if (f.note) answer.append(h("p", { class: "soft" }, f.note));
      else if (s) {
        answer.append(button(describe(s, sent), () => {
          if (apply(from, s, sent)) say(`${name(s.line)}: changed.`, true);
          else settle("This line has changed since the check, so nothing was done.");
        }), button("Leave it", () => settle("Left as it is."), "plain"));
      }
      return h("li", {},
        h("h3", {}, f.kind === "conflict" ? "Conflict" : "Unclear", f.lines.length ? `: ${f.lines.map(name).join(", ")}` : ""),
        h("p", {}, f.text), answer.childNodes.length > 0 && answer);
    })));
}

// The account

/** What the subscription is, who pays for it, and how to start or change it. */
function subscription()                   {
  const s = account .subscription;
  if (!s.needed && !s.source) return "";
  const problem = h("p", { class: "problem", role: "alert" });
  const go = (label        , path        , kind = "") => {
    const b = button(label, async () => {
      b.disabled = true;
      problem.textContent = "";
      try {
        location.assign((await call                 ("POST", path, {})).url);
      } catch (e) {
        problem.textContent = explain(e);
        b.disabled = false;
      }
    }, kind);
    return b;
  };
  const box = h("section", {}, h("h2", {}, "Subscription"));
  if (s.active) {
    box.append(h("p", {}, s.paidUntil ? `${s.renews ? "Renews" : "Ends"} on ${day(s.paidUntil)}. It covers everyone in this household.` : "Active."));
    if (!s.mine) box.append(h("p", {}, "Someone else in the household pays for it."));
    else if (s.source === "apple") box.append(h("p", {}, "It was bought in the iPhone app. To change or cancel it, open Settings on the iPhone, tap your name, then Subscriptions."));
    if (s.portal) box.append(problem, go("Change or cancel", "/v1/subscription/portal"));
    return box;
  }
  box.append(h("p", {}, "One subscription covers the household. It opens Prep4Me on the web, keeps your devices in step and lets everyone in the household share the list. The phone app itself works without it, and nothing is deleted if you stop."));
  if (!s.web) box.append(h("p", {}, "You can subscribe in the iPhone app, under Account and sync."));
  else {
    const buy = h("div", { class: "buttons" });
    box.append(problem, buy);
    call                                                        ("GET", "/v1/subscription/offer").then(
      ({ amount, currency, interval }) => {
        const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
        const price = format.format(amount / 10 ** format.resolvedOptions().maximumFractionDigits );
        buy.prepend(go(`Subscribe for ${price} a ${interval}`, "/v1/subscription/checkout", "solid"));
        buy.after(h("p", { class: "small" }, `You pay on Stripe's page. It renews every ${interval} until you cancel, which you can do here at any time.`));
      },
      (e         ) => { problem.textContent = explain(e); });
    if (s.portal) buy.append(go("Past payments", "/v1/subscription/portal"));
  }
  return box;
}

/** Back from Stripe's page. Returns what to say about it. */
async function finishCheckout(checkout        )                  {
  try {
    await call("POST", "/v1/subscription/checked-out", { checkout });
    account = await call         ("GET", "/v1/me");
    return account.subscription.active ? "You're subscribed. Thank you." : "The payment hasn't gone through yet. If you paid, look again in a minute.";
  } catch (e) {
    return `The payment couldn't be checked yet. ${explain(e)}`;
  }
}

const waiting = () => (home?.unsent ? " Changes that haven't been saved yet are lost." : "");

function accountButtons()              {
  const owner = account?.household?.members.some((m) => m.owner && m.id === account?.user.id);
  const s = account?.subscription;
  const ends = s?.active && s.portal ? " The subscription you pay for here ends at once." : "";
  return h("div", {},
    h("p", {}, account?.user.email ?? "Signed in with Apple"),
    careful("Sign out", `This browser forgets the list. Nothing is erased from your phones.${waiting()}`, "Yes, sign out", async () => {
      await call("POST", "/v1/signout");
      await start();
    }),
    careful("Delete account", owner
      ? `This erases your account and the household's copy on the server, and stops sync for every member. Each phone keeps its list.${ends} It cannot be undone.`
      : `This erases your account on the server. Your phone keeps its list.${ends} It cannot be undone.`, "Yes, delete my account", async () => {
      const { removeInAppleSettings, cancelWithApple } = await call                                                              ("DELETE", "/v1/me");
      await start(`Your account is deleted.${removeInAppleSettings ? " To finish, remove Prep4Me from Sign in with Apple in your Apple Account settings." : ""}${cancelWithApple ? " Apple still charges for your subscription until you cancel it: on the iPhone, open Settings, tap your name, then Subscriptions." : ""}`);
    }));
}

/** Ends sync for everyone, or for this person when someone else owns the household. */
function leaving()              {
  const me = account .user.id;
  return account .household .members.some((m) => m.owner && m.id === me)
    ? careful("Turn sync off for everyone", `This erases the household's copy on the server and stops sync for every member. The website no longer has a list. Each phone keeps its own.${waiting()}`, "Yes, turn it off", async () => {
      await call("DELETE", "/v1/household");
      await start("Sync is off.");
    })
    : careful("Leave this household", `The website no longer shows its list. Your phone keeps the list as it is now and stops syncing.${waiting()}`, "Yes, leave", async () => {
      await call("DELETE", `/v1/household/members/${me}`);
      await start("You left the household.");
    });
}

function showAccount(main             )       {
  redraw = () => {};
  const refresh = async (message        ) => {
    account = await call         ("GET", "/v1/me");
    if (!account.household) return start(message);
    if (location.hash === "#account") openPage();
    say(message);
  };
  const me = account ;
  const house = me.household ;
  const owner = house.members.some((m) => m.owner && m.id === me.user.id);
  const invitation = h("div", { role: "status" });
  const problem = h("p", { class: "problem", role: "alert" });
  const attempt = async (work                     ) => {
    problem.textContent = "";
    try { await work(); } catch (e) { problem.textContent = explain(e); }
  };
  const share = (label        , name                                      , note        ) => {
    const box = h("input", {
      type: "checkbox", disabled: !owner, checked: house[name],
      onchange: () => attempt(async () => {
        const on = box.checked;
        try {
          await call("POST", "/v1/household/switches", { [name]: on });
        } catch (e) { box.checked = !on; throw e; }
        house[name] = on;
        syncIn(0);
        say(on ? `${label}: shared.` : `${label}: not shared. The server's copy is erased.`);
      }),
    });
    return h("div", {}, h("label", { class: "check" }, box, h("span", {}, label)), h("p", { class: "small" }, note));
  };
  main.append(
    h("h1", {}, "Account"),
    problem,
    h("div", { class: "columns" },
      h("div", {},
        h("section", {}, h("h2", {}, "People in this household"),
          h("ul", { class: "plain-rows" }, ...house.members.map((m) => h("li", {},
            h("span", {}, `${m.email ?? "Signed in with Apple"}${m.id === me.user.id ? " (you)" : ""}${m.owner ? ", owner" : ""}`),
            owner && !m.owner && careful("Remove", "Their phone keeps the list as it is and stops syncing.", "Yes, remove", async () => {
              await call("DELETE", `/v1/household/members/${m.id}`);
              await refresh("Removed.");
            })))),
          owner && button("Make an invitation", () => attempt(async () => {
            const { code, expiresAt } = await call                                     ("POST", "/v1/household/invites", {});
            invitation.replaceChildren(h("p", { class: "wide code" }, code), h("p", {}, `Give this to one person. It works once, until ${day(expiresAt)}.`));
          })), invitation),
        h("section", {}, h("h2", {}, "What else to share"),
          share("Contact plan, meeting places and numbers", "shareContacts", "These show under People and print in the binder."),
          share("Medications", "shareMedications", "These show under Medications to everyone in the household."),
          h("p", { class: "small" }, owner
            ? "Shared parts are sent to the server and shown to everyone in the household. Turning one off erases the server's copy. Each phone keeps its own."
            : "Only the owner can change these.")),
        h("section", {}, h("h2", {}, "Stop syncing"), leaving())),
      h("div", {},
        subscription(),
        h("section", {}, h("h2", {}, "Devices signed in"),
          h("ul", { class: "plain-rows" }, ...me.devices.map((d) => h("li", {},
            h("span", {}, d.current ? `${d.name} (this browser)` : `${d.name}, last used ${day(d.lastSeenAt)}`),
            !d.current && button("Sign out", () => attempt(async () => {
              await call("DELETE", `/v1/devices/${d.id}`);
              await refresh(`${d.name} is signed out. It keeps its list and stops syncing.`);
            }), "", { "aria-label": `Sign out ${d.name}` }))))),
        h("section", {}, h("h2", {}, "Your account"), accountButtons()))));
}

try { if (localStorage.getItem("lights-out")) document.documentElement.classList.add("lights-out"); } catch { /* No saved choice. */ }
void start();
