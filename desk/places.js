// Places: what is kept where, and counting one place line by line.
import { button, h } from "./dom.js";
import { fmt, withFigures,                      } from "./engine.js";
import { readNumber } from "./rows.js";
import { careful, day, live, saved,           } from "./ui.js";

const tidy = (name        ) => name.trim().split(/\s+/).join(" ").slice(0, 200);

export const showPlaces       = (main, { home, say }) => {
  /** The count under way: its place, the lines that were there when it began, and how far it is. */
  let count                                                      = null;
  let renaming = "";
  const free = (name        , except = "") => !!name && !home.places().some((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase());
  const focus = (key        ) => setTimeout(() => main.querySelector             (`[data-key="${CSS.escape(key)}"]`)?.focus());

  const counting = (lines        )         => {
    const c = count ;
    while (c.at < c.ids.length && !lines.some((l) => l.id === c.ids[c.at])) c.at += 1; // Removed on a phone meanwhile.
    const line = lines.find((l) => l.id === c.ids[c.at]);
    const stop = (label        , kind = "") => button(label, () => { count = null; draw(); }, kind, { "data-key": "stop" });
    if (!line) return [h("h1", {}, `${c.title} is up to date`), h("p", {}, "Every line kept there was looked at."), h("div", { class: "buttons" }, stop("Back to the places", "solid"))];
    const amount = (label        , pool      ) => saved({
      label: `${label}${line.unit ? `, ${line.unit}` : ""}`, key: `${line.id}/${pool}`, value: fmt(home.amount(line.id, pool)), say, wrong: "Type a number, such as 6 or 2.5.",
      clean: (v) => { const n = readNumber(v); return n === null ? null : fmt(n); }, props: { inputmode: "decimal" },
      save: (v) => { home.together(() => home.countStock(line.id, pool, Number(v))); say(`${line.name}: changed.`, true); },
    });
    const last = line.lastCounted;
    return [
      h("p", { class: "cond" }, `Counting ${c.title}: line ${c.at + 1} of ${c.ids.length}`),
      h("h1", {}, line.name),
      h("p", { class: "small" }, `Last counted: ${last ? day(last) : "never"}`),
      h("section", { class: "narrow" }, amount("Stored", "stored"), amount("In use", "inuse")),
      h("div", { class: "buttons" }, button(c.at + 1 === c.ids.length ? "Confirm and finish" : "Confirm, next line", () => {
        c.at += 1;
        home.confirmCount(line.id);
        draw();
        focus(c.at < c.ids.length ? "confirm" : "stop");
      }, "solid", { "data-key": "confirm" }), stop("Stop counting")),
    ];
  };

  const draw = live(main, () => {
    const lines = withFigures(home.lines(), home.figures()).filter((l) => l.applies);
    if (count) return counting(lines);
    const places = home.places();
    const add = h("input", { class: "input", "aria-label": "Name of the new place", placeholder: "Such as Garage", "data-key": "new" });
    const section = (id        , title        , here        ) => {
      if (!id && !here.length) return "";
      return h("section", {},
        h("h2", {}, title),
        here.length
          ? h("ul", { class: "plain-rows" }, ...here.map((l) => h("li", {}, h("span", {}, l.name),
            h("span", { class: "cond" }, `${fmt(home.amount(l.id, "stored") + home.amount(l.id, "inuse"))}${l.unit ? ` ${l.unit}` : ""}`))))
          : h("p", {}, "Nothing kept here yet."),
        renaming === id && id ? saved({ label: "New name", key: `name/${id}`, value: title, say, wrong: "Another place has that name.",
          clean: (v) => (free(tidy(v), id) ? tidy(v) : null), save: (name) => { renaming = ""; home.together(() => home.edit("place", id, { name })); say("Renamed.", true); } }) : null,
        h("div", { class: "buttons" },
          here.length > 0 && button("Count this place", () => { count = { title, ids: here.map((l) => l.id), at: 0 }; draw(); focus("confirm"); }),
          id && renaming !== id && button("Rename", () => { renaming = id; draw(); focus(`name/${id}`); }, "plain", { "aria-label": `Rename ${title}` })),
        id && careful(`Delete ${title}`, "What is kept there stays on your list, under Not placed yet.", "Yes, delete the place", () => {
          (document.activeElement                      )?.blur();
          home.together(() => home.remove("place", id));
          say(`${title}: deleted.`, true);
        }));
    };
    return [
      h("h1", {}, "Places"),
      h("form", { class: "inline", onsubmit: (e       ) => {
        e.preventDefault();
        const name = tidy(add.value);
        if (!name) return say("Type a name for the place.");
        if (!free(name)) return say("Another place has that name.");
        add.value = "";
        home.together(() => home.placeNamed(name));
        say(`${name}: added.`, true);
      } }, add, h("button", { type: "submit", class: "btn" }, "Add a place")),
      ...places.map((p) => section(p.id, p.name, lines.filter((l) => l.place === p.name))),
      section("", "Not placed yet", lines.filter((l) => !l.place)),
    ];
  });
  return draw;
};
