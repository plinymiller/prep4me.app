// People: the contact plan the phones hold, with contacts, meeting places, numbers and what to do when phones are down.
import raw from "./numbers.json" with { type: "json" };
import { button, h } from "./dom.js";
                                            
import { careful, choice, live, notShared, saved, words,           } from "./ui.js";

const NATIONAL = raw.importantNumbers                                                    ;
const TIERS = [["household", "Household"], ["local", "Local"], ["outOfArea", "Out of area"]]         ;
/** The local numbers every phone asks for, under the same IDs. */
const SLOTS = [
  ["slot-police", "Police, non-emergency"], ["slot-fire", "Fire department, non-emergency"], ["slot-electric", "Electric utility"],
  ["slot-gas", "Gas or fuel supplier"], ["slot-water", "Water utility"], ["slot-doctor", "Doctor"], ["slot-pharmacy", "Pharmacy"],
  ["slot-vet", "Veterinarian"], ["slot-insurance", "Insurance"],
]         ;

/** A phone number as typed, when it could be one: the phones' own rule. */
export function cleanPhone(typed        )                {
  const v = typed.trim();
  return v.length <= 25 && /^[0-9+\-(). xX]+$/.test(v) && v.replace(/\D/g, "").length >= 3 ? v : null;
}
export const PHONE_WRONG = "Phone numbers can use digits, spaces and + - ( ) only, up to 25 characters.";
const phoneOrEmpty = (v        ) => (v ? cleanPhone(v) : "");
/** Up to five numbers, one on each line. */
export function cleanPhones(typed        )                {
  const all = typed.split("\n").map((p) => p.trim()).filter(Boolean).map(cleanPhone);
  return all.length > 5 || all.includes(null) ? null : all.join("\n");
}
export function phoneLink(number        )       {
  const main = cleanPhone(number)?.split(/x/i)[0] ?? "";
  const digits = main.replace(/\D/g, "");
  return digits.length < 3 ? document.createTextNode(number) : h("a", { href: `tel:${main.trim().startsWith("+") ? "+" : ""}${digits}` }, number);
}
const order = (a       , b       ) => Number(a.fields.sortOrder ?? 0) - Number(b.fields.sortOrder ?? 0) || (a.id < b.id ? -1 : 1);
/** Room the server gives each text. */
const max = (n        ) => ({ maxlength: n });

export const showPeople       = (main, tools) => {
  const { home, say } = tools;
  let open = "";
  const draw = live(main, () => {
    const title = h("h1", {}, "People");
    if (!home.shareContacts) return [title, notShared(tools, "shareContacts", "The contact plan, meeting places and numbers are")];
    const save = (kind        , id        , name        ) => (value        ) => { home.together(() => home.edit(kind, id, { [name]: value })); say("Changed.", true); };
    const text = (kind        , id        , name        , label        , value         , length        , more = {}) =>
      saved({ label, key: `${kind}/${id}/${name}`, value: words(value          ), save: save(kind, id, name), say, props: max(length), ...more });

    const contact = ({ id, fields: f }       ) => {
      const name = words(f.name) || "New contact";
      const tier = TIERS.find(([t]) => t === f.tier) ?? TIERS[0];
      if (open !== id) return h("li", {},
        h("span", {}, h("strong", {}, name), `, ${[tier[1], words(f.role)].filter(Boolean).join(", ")}`, words(f.note) ? h("span", { class: "soft lines" }, `\n${words(f.note)}`) : null),
        h("span", { class: "buttons" }, h("span", {}, ...words(f.phones).split("\n").filter(Boolean).flatMap((p, i) => (i ? [", ", phoneLink(p)] : [phoneLink(p)]))),
          button("Edit", () => { open = id; draw(); }, "plain", { "aria-label": `Edit ${name}`, "data-key": `edit/${id}` })));
      return h("li", { class: "open" },
        text("contact", id, "name", "Name", f.name, 80),
        choice({ label: "Group", key: `contact/${id}/tier`, value: tier[0], options: [...TIERS], save: save("contact", id, "tier") }),
        text("contact", id, "role", "Role, such as picks up the kids", f.role, 120),
        text("contact", id, "phones", "Phone numbers, one on each line", f.phones, 130, { rows: 2, clean: cleanPhones, wrong: `${PHONE_WRONG} A contact can have up to five.` }),
        text("contact", id, "email", "Email", f.email, 254, { clean: (v        ) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null), wrong: "That does not look like an email address.", props: { ...max(254), type: "email" } }),
        text("contact", id, "note", "Notes", f.note, 500, { rows: 2 }),
        h("div", { class: "buttons" }, button("Done", () => { open = ""; draw(); }, "", { "data-key": `edit/${id}` })),
        careful("Remove contact", `This removes ${name} from the plan on every phone in the household.`, "Yes, remove", () => {
          (document.activeElement                      )?.blur();
          open = "";
          home.together(() => home.remove("contact", id));
          say(`${name}: removed.`, true);
        }));
    };
    const meeting = (id                      , label        ) => {
      const f = home.all("meeting").find((m) => m.id === id)?.fields ?? {};
      return h("div", {}, h("h3", {}, label),
        text("meeting", id, "place", "Place", f.place, 120), text("meeting", id, "address", "Address", f.address, 200), text("meeting", id, "note", "Note", f.note, 500));
    };
    const numbers = home.all("number").sort(order);
    const comms = home.all("comms")[0]?.fields ?? {};
    return [
      title,
      h("section", {}, h("h2", {}, "Contacts"),
        h("ul", { class: "plain-rows" }, ...home.all("contact").sort(order).map(contact)),
        h("p", { class: "small" }, "Household: lives with you. Local: nearby. Out of area: far enough away to be unaffected."),
        h("div", { class: "buttons" }, button("Add a contact", () => {
          open = crypto.randomUUID();
          home.together(() => home.edit("contact", open, { name: "", tier: "household", role: "", phones: "", email: "", note: "", sortOrder: home.nextOrder("contact") }));
          setTimeout(() => main.querySelector             (`[data-key="${CSS.escape(`contact/${open}/name`)}"]`)?.focus(), 20);
        }, "", { "data-key": "add" }))),
      h("section", {}, h("h2", {}, "Meeting places"),
        h("p", { class: "small" }, "Pick a primary place close to home and a backup farther away, in case the neighborhood itself is not safe."),
        h("div", { class: "columns" }, meeting("primary", "Primary"), meeting("backup", "Backup"))),
      h("section", {}, h("h2", {}, "Numbers"),
        h("div", { class: "columns" },
          h("div", {}, h("h3", {}, "Local"),
            ...SLOTS.map(([id, label]) => saved({
              label, key: `number/${id}`, value: words(numbers.find((n) => n.id === id)?.fields.number), say, clean: phoneOrEmpty, wrong: PHONE_WRONG, props: max(25),
              save: (number) => { home.together(() => home.edit("number", id, { label, number, sortOrder: SLOTS.findIndex((x) => x[0] === id) })); say("Changed.", true); },
            }))),
          h("div", {}, h("h3", {}, "National"),
            h("ul", { class: "plain-rows" }, ...NATIONAL.map((n) => h("li", {}, h("span", {}, n.label), phoneLink(n.number)))),
            h("h3", {}, "Your own"),
            h("ul", { class: "plain-rows" }, ...numbers.filter((n) => !n.id.startsWith("slot-")).map((n) => h("li", { class: "open" },
              text("number", n.id, "label", "Label", n.fields.label, 60),
              text("number", n.id, "number", "Phone", n.fields.number, 25, { clean: phoneOrEmpty, wrong: PHONE_WRONG }),
              button("Remove", () => { home.together(() => home.remove("number", n.id)); say("Removed.", true); }, "plain", { "aria-label": `Remove ${words(n.fields.label)}` })))),
            h("div", { class: "buttons" }, button("Add a number", () => {
              const id = crypto.randomUUID();
              home.together(() => home.edit("number", id, { label: "", number: "", sortOrder: home.nextOrder("number") }));
              setTimeout(() => main.querySelector             (`[data-key="number/${id}/label"]`)?.focus(), 20);
            }, "", { "data-key": "add-number" }))))),
      h("section", {}, h("h2", {}, "If phones are down"),
        text("comms", "household", "fallback", "What everyone does, one step on each line", comms.fallback, 2000, { rows: 5 }),
        text("comms", "household", "schedule", "When everyone checks in", comms.schedule, 2000, { rows: 2 }),
        text("comms", "household", "notes", "Anything else", comms.notes, 5000, { rows: 3 })),
    ];
  });
  return draw;
};
