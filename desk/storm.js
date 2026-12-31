// Storm mode: counts each need down in days and logs what is used, the way the phones do.
import { button, glyph, h } from "./dom.js";
import { dayOfUse, fmt, plural, summarize,                  } from "./engine.js";
import { live, words,           } from "./ui.js";
import { phoneLink } from "./people.js";

const HOUR = 3_600_000;
/** When the power went out. It stays in this tab, as the phones keep theirs to themselves. */
let outSince                = null;

const left = (ms        ) => `${Math.floor(ms / HOUR)} h ${String(Math.floor((ms % HOUR) / 60_000)).padStart(2, "0")} min`;
const clock = (at        ) => new Date(at).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });

export const showStorm       = (main, { home, say }) => {
  let logging                     = null;
  const list = h("div", {});
  const cold = h("section", {});
  const reach = h("div", {});
  main.append(list, cold, reach);

  const drawList = live(list, () => {
    const started = home.stormStartedAt();
    if (started === null) {
      logging = null;
      return [
        h("h1", {}, "Storm mode"),
        h("p", {}, "Start it when the stay begins. Each need counts down in days. One click logs a day of use, and the numbers follow what was really used. Ending it leaves what was used on your To get list."),
        h("p", {}, "It starts on every phone in the household too."),
        h("div", { class: "buttons" }, button("Start Storm mode", () => { home.startStorm(); say("Storm mode started."); }, "solid", { "data-key": "start" })),
      ];
    }
    const profile = home.profile(), lines = home.lines(), figures = home.figures();
    const s = summarize(profile, lines, figures);
    const row = (need             , days        ) => {
      const draws = logging === need ? dayOfUse(need, profile, lines, figures).filter((d) => d.qty > 0) : [];
      const close = () => { logging = null; drawList(); };
      return h("li", { class: "need-row" },
        h("span", { class: "need-name" }, glyph(need.id, days >= 1), need.name),
        h("span", { class: "cond" }, `${plural(Math.floor(days + 1e-9), "day")} left`),
        button("Log a day", () => { logging = need; drawList(); }, "", { disabled: days <= 0, "aria-label": `Log a day of ${need.name}`, "data-key": `log/${need.id}` }),
        logging === need && h("div", { class: "marker ask", role: "alert" },
          h("p", {}, draws.length ? `This takes one day of ${need.name.toLowerCase()} from what you have:` : `Nothing on hand for ${need.name.toLowerCase()}.`),
          h("ul", {}, ...draws.map((d) => { const l = lines.find((x) => x.id === d.lineId) ; return h("li", {}, `${fmt(d.qty)} ${l.unit} ${l.name} (${d.pool === "inuse" ? "In use" : "Stored"})`); })),
          h("div", { class: "buttons" },
            draws.length > 0 && button("Log a day", () => { logging = null; home.logDay(draws); say(`A day of ${need.name.toLowerCase()} is logged.`, true); }, "", { "data-key": `yes/${need.id}` }),
            button("Cancel", close, "plain"))));
    };
    return [
      h("div", { class: "pair" }, h("h1", { class: "wide" }, `${plural(s.days, "day")} left`), h("span", { class: "cond" }, `Day ${Math.floor(Math.max(0, Date.now() - started) / (24 * HOUR)) + 1}`)),
      s.limiting ? h("p", {}, `${s.limiting.name} runs out first`) : "",
      h("ul", { class: "plain-rows needs" }, ...s.needs.flatMap((n) => (n.days === null ? [] : [row(n.need, n.days)]))),
      h("p", { class: "small" }, `Used so far: ${plural(home.stormLinesUsed(), "line")}.`),
      h("div", { class: "buttons" }, button("End Storm mode", () => { home.endStorm(); say("Storm mode ended. What was used is under To get.", true); }, "solid", { "data-key": "end" })),
    ];
  });

  const drawCold = () => {
    if (!cold.isConnected) return clearInterval(ticking);
    if (cold.querySelector("input") && document.activeElement === cold.querySelector("input")) return;
    const time = h("input", { type: "datetime-local", class: "input", "aria-label": "When the power went out" });
    const since = outSince;
    const line = (name        , hours        ) => {
      const ms = since  + hours * HOUR - Date.now();
      return h("li", {}, h("span", {}, name), h("span", { class: "cond" }, ms > 0 ? `${left(ms)} left` : `Past ${hours} hours`));
    };
    cold.replaceChildren(h("h2", {}, "Fridge and freezer"),
      h("p", {}, "Food stays safer for about 4 hours in the fridge and about 48 in a full freezer, if the door stays shut."),
      ...(since === null
        ? [h("div", { class: "buttons" }, button("The power went out just now", () => { outSince = Date.now(); drawCold(); }), time,
          button("Set this time", () => {
            const at = new Date(time.value).getTime();
            if (Number.isNaN(at) || at > Date.now()) return say("Pick when the power went out. It can't be later than now.");
            outSince = at;
            time.blur();
            drawCold();
          }, "plain"))]
        : [h("p", {}, `Out since ${clock(since)}.`), h("ul", { class: "plain-rows" }, line("Fridge", 4), line("Full freezer", 48)),
          h("div", { class: "buttons" }, button("The power is back", () => { outSince = null; drawCold(); }))]),
      h("p", { class: "small" }, "This clock is in this tab only. The phones have their own."));
  };
  const ticking = window.setInterval(drawCold, 30_000);
  drawCold();

  const drawReach = live(reach, () => {
    const contacts = home.all("contact").filter((c) => words(c.fields.phones));
    const meetings = home.all("meeting").filter((m) => words(m.fields.place) || words(m.fields.address));
    return [
      h("section", {}, h("h2", {}, "Reaching people"),
        h("p", {}, "In an emergency, call 911. The flashlight, the I'm OK text and calling are on the phone app, which also works with no network."),
        !home.shareContacts ? h("p", {}, "Your contacts and meeting places show here once they are shared. ", h("a", { href: "#people" }, "People"))
          : contacts.length || meetings.length
            ? h("ul", { class: "plain-rows" },
              ...meetings.map((m) => h("li", {}, h("span", {}, m.id === "backup" ? "Backup meeting place" : "Meeting place"), h("span", {}, [words(m.fields.place), words(m.fields.address), words(m.fields.note)].filter(Boolean).join(", ")))),
              ...contacts.map((c) => h("li", {}, h("span", {}, words(c.fields.name) || "No name"), h("span", {}, ...words(c.fields.phones).split("\n").flatMap((p, i) => (i ? [", ", phoneLink(p)] : [phoneLink(p)]))))))
            : h("p", {}, "No contacts with a phone number yet. ", h("a", { href: "#people" }, "Add them under People"))),
      h("section", {}, h("h2", {}, "How-to"),
        h("ul", { class: "notes" }, h("li", {}, "Keep the fridge closed."), h("li", {}, "Use flashlights, not candles, if you can."),
          h("li", {}, h("a", { href: "#library" }, "First aid, shelter and repair guides are in the Library")))),
    ];
  });
  return () => { drawList(); drawReach(); };
};
