// Figures and sources: every figure behind the list, and the household's own in its place.
import { button, h } from "./dom.js";
import { catalog, cleanFigure, figureRows, fmt,                } from "./engine.js";
import { readNumber } from "./rows.js";
import { day, live, saved,           } from "./ui.js";

const STATUS                         = { sourced: "Sourced", draft: "Draft", "level proposed": "Proposed", household: "Your own figure" };

/** A source's name, as a link where it has a page, with the date it was read. */
export function cite(id        )         {
  const source = catalog.sources[id];
  if (!source) return [];
  const name = source.url ? h("a", { href: source.url, target: "_blank", rel: "noreferrer" }, source.name) : document.createTextNode(source.name);
  return source.read ? [name, document.createTextNode(`, read ${day(source.read)}`)] : [name];
}

export function guideNotes(need        )              {
  return h("ul", { class: "notes" }, ...catalog.guide.filter((g) => g.need === need).map((g) => h("li", {}, h("p", {}, g.text), h("p", { class: "soft" }, ...cite(g.source)))));
}

export const showFigures       = (main, { home, say }) => {
  const draw = live(main, () => {
    const rows = figureRows(home.figures());
    const set = (r           , value        ) => { home.together(() => home.edit("figure", r.id, { value })); say(`${r.name}: changed.`, true); };
    const row = (r           ) => h("li", { class: "open" }, h("h3", {}, r.name),
      saved({
        label: r.group === "daily" ? `${r.label}, in ${r.unit}` : r.label, key: r.id, value: fmt(r.value), say, props: { inputmode: "decimal" },
        wrong: r.group === "level" ? "Type a level from 1 to 10." : "Type a number above 0.",
        clean: (v) => { const n = cleanFigure(r.id, readNumber(v) ?? 0); return n === null ? null : fmt(n); }, save: (v) => set(r, Number(v)),
      }),
      h("p", { class: "small" }, `${r.yours ? "Verified by you" : STATUS[r.status] ?? r.status}. ${r.yours ? `Source figure: ${fmt(r.catalog)}${r.unit ? ` ${r.unit}` : ""}. ` : ""}`, ...cite(r.source)),
      r.basis && !r.yours ? h("p", { class: "small soft" }, r.basis) : null,
      r.yours ? button("Go back to the source's figure", () => { home.together(() => home.remove("figure", r.id)); say(`${r.name}: back to the source's figure.`, true); }, "plain", { "data-key": `use/${r.id}` })
        : button("Confirm this figure", () => set(r, r.catalog), "plain", { "aria-label": `Confirm this figure for ${r.name}`, "data-key": `use/${r.id}` }));
    const group = (name        , id                    , note = "") => h("section", {}, h("h2", {}, name), note && h("p", { class: "small" }, note),
      h("ul", { class: "plain-rows columns" }, ...rows.filter((r) => r.group === id).map(row)));
    return [
      h("h1", {}, "Figures and sources"),
      h("p", {}, "Every figure behind your list is shown here with its source and the date it was read. Any figure can be replaced with a verified number of your own. Your figures show on the phones too."),
      group("Daily needs per person", "daily"),
      group("Amount in one unit", "perUnit", "How much of a need one unit of an item holds, such as the calories in a pound of rice."),
      group("Equipment: required from level", "level", "The level from which each piece of equipment counts. Levels that are proposed come from no source yet."),
      h("section", {}, h("h2", {}, "Guide notes by need"), ...catalog.needs.filter((n) => catalog.guide.some((g) => g.need === n.id)).map((n) => h("div", {}, h("h3", {}, n.name), guideNotes(n.id)))),
      h("section", {}, h("h2", {}, "Sources"), h("ul", { class: "plain-rows" }, ...Object.entries(catalog.sources).filter(([, s]) => s.url).sort(([, a], [, b]) => a.name.localeCompare(b.name)).map(([id]) => h("li", {}, h("span", {}, ...cite(id)))))),
      h("section", {}, h("h2", {}, "About the advice here"),
        h("p", {}, "In an emergency, call 911. Prep4Me is a planning aid. It does not replace the instructions of local officials or the advice of medical and emergency professionals."),
        h("p", {}, "Prep4Me is not affiliated with FEMA, Ready.gov or the American Red Cross.")),
    ];
  });
  return draw;
};
