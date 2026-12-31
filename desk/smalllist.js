// The list on a small screen: one line opens at a time, in place of the table.
import { button, glyph, h } from "./dom.js";
import { catalog, daysLine, fmt, summarize, withFigures,                      } from "./engine.js";
import { readDay, readNumber } from "./rows.js";
import { careful, choice, live, saved,           } from "./ui.js";

const WRONG = "Type a number, such as 12 or 2.5.";

export const showSmallList       = (main, { home, say }) => {
  let open = "";
  let addTo = "food";
  const editor = (l      ) => {
    const change = (edits            ) => { home.together(edits); say(`${l.name}: changed.`, true); };
    const edit = (fields                                 ) => change(() => home.edit("line", l.id, fields));
    const count = (label        , pool      ) => saved({
      label: `${label}${l.unit ? `, ${l.unit}` : ""}`, key: `${l.id}/${pool}`, value: fmt(home.amount(l.id, pool)), say, wrong: WRONG, props: { inputmode: "decimal" },
      clean: (v) => { const n = readNumber(v || "0"); return n === null ? null : fmt(n); }, save: (v) => change(() => home.countStock(l.id, pool, Number(v))),
    });
    return h("li", { class: "open" },
      saved({ label: "Item", key: `${l.id}/name`, value: l.name, say, wrong: "A line needs a name.", clean: (v) => v || null, props: { maxlength: 200 }, save: (name) => edit({ name }) }),
      count("Stored", "stored"), count("In use", "inuse"),
      saved({ label: "Place", key: `${l.id}/place`, value: l.place, say, props: { list: "small-places", maxlength: 200 }, save: (v) => change(() => home.edit("line", l.id, { placeId: home.placeNamed(v) })) }),
      saved({ label: "Use by", key: `${l.id}/useBy`, value: l.useBy ?? "", say, props: { type: "date" }, save: (v) => edit({ useBy: readDay(v) }) }),
      l.kind === "supply" && saved({ label: "Per unit", key: `${l.id}/perUnit`, value: l.perUnit ? fmt(l.perUnit) : "", say, wrong: WRONG, props: { inputmode: "decimal" },
        clean: (v) => (v && readNumber(v) === null ? null : v), save: (v) => change(() => home.setPerUnit(l, v ? readNumber(v) : null)) }),
      saved({ label: "Cost each", key: `${l.id}/cost`, value: l.cost === null ? "" : l.cost.toFixed(2), say, wrong: WRONG, props: { inputmode: "decimal" },
        clean: (v) => (v && readNumber(v) === null ? null : v), save: (v) => edit({ costCents: v ? Math.round(readNumber(v)  * 100) : null }) }),
      choice({ label: "Applies to us", key: `${l.id}/applies`, value: l.applies ? "yes" : "no", options: [["yes", "Yes"], ["no", "No"]], save: (v) => edit({ applies: v === "yes" }) }),
      h("div", { class: "buttons" }, button("Done", () => { open = ""; draw(); }, "", { "data-key": `edit/${l.id}` })),
      careful("Remove", `This takes ${l.name} off the list on every phone in the household.`, "Yes, remove", () => {
        (document.activeElement                      )?.blur();
        open = "";
        change(() => home.remove("line", l.id));
      }));
  };
  const draw = live(main, () => {
    const lines = withFigures(home.lines(), home.figures());
    const s = summarize(home.profile(), home.lines(), home.figures());
    const d = daysLine(s);
    const name = h("input", { class: "input", placeholder: "New item", "aria-label": "New item", maxlength: 200, "data-key": "new" });
    const need = h("select", { class: "input", "aria-label": "Need", "data-key": "need", onchange: () => { addTo = need.value; } }, ...catalog.needs.map((n) => h("option", { value: n.id }, n.name)));
    need.value = addTo;
    return [
      h("h1", { class: "wide" }, d.holds), h("p", {}, `Level ${s.level}. ${d.why}.`),
      h("form", { class: "inline", onsubmit: (e       ) => {
        e.preventDefault();
        const typed = name.value.trim();
        if (!typed) return say("Type the item's name.");
        const known = lines.find((l) => l.name.toLowerCase() === typed.toLowerCase());
        name.value = "";
        if (known) say(`${known.name} is already on the list.`);
        else {
          home.together(() => { open = home.addLine(typed, addTo); });
          say(`Added ${typed}.`, true);
        }
        if (known) open = known.id;
        draw();
      } }, name, need, h("button", { type: "submit", class: "btn" }, "Add")),
      h("datalist", { id: "small-places" }, ...home.places().map((p) => h("option", { value: p.name }))),
      ...s.needs.filter((n) => n.lines.length).map((n) => h("section", {},
        h("h2", { class: "need-name" }, glyph(n.need.id, !n.short), n.need.name),
        h("ul", { class: "plain-rows" }, ...n.lines.map((l) => (open === l.id ? editor(lines.find((x) => x.id === l.id) ?? l) : h("li", {}, h("span", {}, l.name),
          h("span", { class: "buttons" }, h("span", { class: "cond" }, l.applies ? `${fmt(s.have[l.id] ?? 0)} / ${fmt(s.targets[l.id] ?? 0)}${l.kind === "supply" ? ` ${l.unit}` : ""}` : "Doesn't apply"),
            button("Edit", () => { open = l.id; draw(); }, "plain", { "aria-label": `Edit ${l.name}`, "data-key": `edit/${l.id}` })))))))),
    ];
  });
  return draw;
};
