// Medications: a record of what the labels say. No advice, no doses worked out, no reminders from here.
import { button, h } from "./dom.js";
                                            
import { cleanPhone, PHONE_WRONG, phoneLink } from "./people.js";
import { careful, choice, day, isoDay, live, notShared, saved, words,           } from "./ui.js";

const REPEATS = [0, 30, 60, 90];
const DAY = 86_400_000;

/** The next refill date after one today, or none when it doesn't repeat. */
export function nextRefill(every        , now        )                {
  if (!REPEATS.includes(every) || every === 0) return null;
  const d = new Date(now);
  return isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + every).getTime());
}

export const showMedications       = (main, tools) => {
  const { home, say } = tools;
  let open = "";
  const draw = live(main, () => {
    const title = h("h1", {}, "Medications");
    if (!home.shareMedications) return [title, notShared(tools, "shareMedications", "Medications are")];
    const all = home.all("medication").sort((a, b) =>
      words(a.fields.forWhom).toLowerCase().localeCompare(words(b.fields.forWhom).toLowerCase()) || words(a.fields.name).localeCompare(words(b.fields.name)));
    const save = (id        , fields                 , message = "Changed.") => { home.together(() => home.edit("medication", id, fields)); say(message, true); };
    const text = (id        , f                 , name        , label        , length        , more = {}) =>
      saved({ label, key: `${id}/${name}`, value: words(f[name]), say, props: { maxlength: length }, save: (v) => save(id, { [name]: v }), ...more });
    const row = ({ id, fields: f }       ) => {
      const name = words(f.name) || "New medication";
      const refill = words(f.refillDate);
      const every = REPEATS.includes(Number(f.refillEveryDays)) ? Number(f.refillEveryDays) : 0;
      const pharmacy = [words(f.pharmacyName), words(f.prescriptionNumber) && `prescription ${words(f.prescriptionNumber)}`].filter(Boolean).join(", ");
      if (open !== id) return h("li", { class: "keep" },
        h("span", {}, h("strong", {}, name), words(f.forWhom) && `, ${words(f.forWhom)}`,
          h("span", { class: "soft lines" }, [words(f.labelDirections), pharmacy, words(f.notes)].filter(Boolean).map((t) => `\n${t}`).join("")),
          words(f.pharmacyPhone) ? h("span", {}, " ", phoneLink(words(f.pharmacyPhone))) : null),
        h("span", { class: "buttons" }, h("span", { class: "cond" }, refill ? `Order by ${day(refill)}` : "No refill date"),
          button("Edit", () => { open = id; draw(); }, "plain screen-only", { "aria-label": `Edit ${name}`, "data-key": `edit/${id}` })));
      return h("li", { class: "open" },
        text(id, f, "name", "Name, as on the label", 200), text(id, f, "forWhom", "Who takes it", 200),
        text(id, f, "labelDirections", "Directions, as printed on the label", 2000, { rows: 3 }),
        text(id, f, "pharmacyName", "Pharmacy name", 200),
        text(id, f, "pharmacyPhone", "Pharmacy phone", 25, { clean: (v        ) => (v ? cleanPhone(v) : ""), wrong: PHONE_WRONG }),
        text(id, f, "prescriptionNumber", "Prescription number", 80),
        text(id, f, "refillDate", "Order by", 10, { props: { type: "date" }, save: (v        ) => save(id, { refillDate: v || null }) }),
        choice({ label: "Repeat every", key: `${id}/every`, value: String(every), options: REPEATS.map((n) => [String(n), n ? `${n} days` : "Once"]         ), save: (v) => save(id, { refillEveryDays: Number(v) }) }),
        text(id, f, "notes", "Notes, such as where it is kept", 2000, { rows: 2 }),
        h("div", { class: "buttons" }, button("Done", () => { open = ""; draw(); }, "", { "data-key": `edit/${id}` }),
          refill && button("I refilled it", () => { const next = nextRefill(every, Date.now()); save(id, { refillDate: next }, next ? `Next order by ${day(next)}.` : "The refill date is cleared."); }, "plain")),
        careful("Remove medication", `This removes ${name} from every phone in the household. A photo of its label on a phone goes too.`, "Yes, remove", () => {
          (document.activeElement                      )?.blur();
          open = "";
          home.together(() => home.remove("medication", id));
          say(`${name}: removed.`, true);
        }));
    };
    const due = all.filter((m) => words(m.fields.refillDate) && new Date(`${words(m.fields.refillDate)}T00:00:00`).getTime() <= Date.now() + 7 * DAY);
    return [
      title,
      h("p", {}, "Copy the name, strength and directions from the label. Prep4Me does not give medical advice and does not order refills. Refill reminders and label photos stay on the phones."),
      due.length ? h("p", { class: "marker" }, `To order in the next 7 days: ${due.map((m) => words(m.fields.name) || "a medication with no name").join(", ")}.`) : "",
      h("ul", { class: "plain-rows" }, ...all.map(row)),
      all.length ? "" : h("p", {}, "No medications yet."),
      h("div", { class: "buttons screen-only" }, button("Add a medication", () => {
        open = crypto.randomUUID();
        home.together(() => home.edit("medication", open, { name: "", labelDirections: "", forWhom: "", pharmacyName: "", pharmacyPhone: "", prescriptionNumber: "", notes: "", refillDate: null, refillEveryDays: 0, sortOrder: home.nextOrder("medication") }));
        setTimeout(() => main.querySelector             (`[data-key="${CSS.escape(`${open}/name`)}"]`)?.focus(), 20);
      }, "", { "data-key": "add" }), all.length > 0 && button("Print the list", () => print())),
    ];
  });
  return draw;
};
