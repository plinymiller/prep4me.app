// To get: what reaches the next level, what Storm mode used, and what to use up soon.
import { button, h } from "./dom.js";
import { expiring, fmt, levelName, plural, summarize, withFigures } from "./engine.js";
import { readNumber } from "./rows.js";
import { day, live, money,           } from "./ui.js";

const WINDOWS = [7, 14, 30, 60, 90];
/** How far ahead to look for use-by dates. Kept while the tab is open. */
let ahead = 30;

export const showToGet       = (main, { home, say }) => {
  /** The line being marked as bought. One line can be on both lists. */
  let asking = "";
  const row = (list        , id               , name        , qty        , unit        ) => {
    const key = `${list}/${id}`;
    const amount = h("input", { class: "input", inputmode: "decimal", "aria-label": `How many did you buy: ${name}`, "data-key": `amount/${key}` });
    amount.defaultValue = fmt(qty);
    const add = () => {
      const n = readNumber(amount.value);
      if (!n) return say("Type how many you bought.");
      amount.defaultValue = amount.value;
      asking = "";
      home.bought(id , n);
      say(`Added ${fmt(n)} ${unit} to ${name}.`, true);
    };
    amount.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    return h("li", {}, h("span", {}, name), h("span", { class: "cond" }, `+ ${fmt(qty)} ${unit}`),
      id === null ? h("a", { href: "#list", class: "screen-only" }, "Add a line")
        : asking === key
          ? h("span", { class: "buttons screen-only" }, amount, button("Add to stock", add, "solid"), button("Cancel", () => { asking = ""; draw(); }, "plain"))
          : h("span", { class: "screen-only" }, button("Bought", () => {
            asking = key;
            draw();
            setTimeout(() => { const box = main.querySelector                  (`[data-key="${CSS.escape(`amount/${key}`)}"]`); box?.focus(); box?.select(); });
          }, "", { "aria-label": `Bought ${name}`, "data-key": key })));
  };
  const draw = live(main, () => {
    const lines = home.lines();
    const s = summarize(home.profile(), lines, home.figures());
    const used = lines.flatMap((l) => { const qty = home.usedInStorm().get(l.id); return qty ? [{ l, qty }] : []; });
    const soon = expiring(withFigures(lines, home.figures()).filter((l) => l.applies && (s.have[l.id] ?? 0) > 0), ahead, Date.now());
    const pick = h("select", { class: "input", "data-key": "window", onchange: () => { ahead = Number(pick.value); draw(); } }, ...WINDOWS.map((n) => h("option", { value: n }, plural(n, "day"))));
    pick.value = String(ahead);
    return [
      h("h1", {}, "To get"),
      h("div", { class: "buttons screen-only" }, button("Print this list", () => print())),
      h("section", {}, h("h2", {}, `To reach ${levelName(s.nextLevel)}`),
        s.steps.length
          ? h("ul", { class: "plain-rows amounts" }, ...s.steps.map((x) => row("next", x.lineId, x.name, x.qty, x.unit)))
          : h("p", {}, `Every need covers ${levelName(s.nextLevel)}.`),
        s.stepCost > 0 && h("p", { class: "pair" }, h("span", {}, "Cost"), h("span", { class: "wide" }, money(s.stepCost))),
        s.stepCostMissing > 0 && h("p", { class: "small" }, `${plural(s.stepCostMissing, "line has", "lines have")} no cost yet. Costs are the ones you type in.`)),
      used.length ? h("section", {}, h("h2", {}, "Used in Storm mode"),
        h("ul", { class: "plain-rows amounts" }, ...used.map(({ l, qty }) => row("storm", l.id, l.name, qty, l.unit)))) : "",
      h("section", {}, h("h2", {}, "Use soon"),
        h("label", { class: "field" }, h("span", {}, "Show use-by dates in the next"), pick),
        soon.length
          ? h("ul", { class: "plain-rows" }, ...soon.map((l) => h("li", {}, h("span", {}, l.name, l.place ? h("span", { class: "soft" }, `, ${l.place}`) : null), h("span", { class: "cond" }, `Use by ${day(l.useBy )}`))))
          : h("p", {}, "Nothing is close to its use-by date.")),
    ];
  });
  return draw;
};
