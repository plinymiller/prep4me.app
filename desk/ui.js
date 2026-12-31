// Pieces the pages share: forms, questions asked twice, and drawing a page again without
// disturbing someone who is typing in it.
import { explain } from "./api.js";
import { button, h } from "./dom.js";
                                                       

/** What a page is given to work with. */
                        
                  
                                                             
                                                 
                                                        
                 
                                                                       
 
/** Builds a page into its element. The answer draws it again from the household's list. */
                                                                   

export const day = (d                 ) =>
  (typeof d === "number" ? new Date(d) : new Date(`${d}T00:00:00`)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const money = (n        ) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: n % 1 ? 2 : 0 });
/** A date as YYYY-MM-DD where the person is. */
export const isoDay = (at        ) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const words = (v                   ) => (typeof v === "string" ? v : "");

export function field(label        , props                         )                                                {
  const input = h("input", { class: "input", ...props });
  return { row: h("label", { class: "field" }, h("span", {}, label), input), input };
}

/** A form whose problems are said beside its button. */
export function form(fields               , action        , act                     , more         = [])                  {
  const problem = h("p", { class: "problem", role: "alert" });
  const go = h("button", { type: "submit", class: "btn solid" }, action);
  return h("form", {
    novalidate: true,
    onsubmit: async (e       ) => {
      e.preventDefault();
      go.disabled = true;
      problem.textContent = "";
      try {
        await act();
      } catch (error) {
        problem.textContent = explain(error);
      } finally {
        go.disabled = false;
      }
    },
  }, ...fields, problem, h("div", { class: "buttons" }, go, ...more));
}

/** A button that asks once more, in words that say what will happen. */
export function careful(label        , warning        , sure        , act                            )              {
  const box = h("div", { class: "careful" });
  const ask = () => {
    const problem = h("p", { class: "problem", role: "alert" });
    const yes = button(sure, async () => {
      yes.disabled = true;
      try { await act(); } catch (e) { problem.textContent = explain(e); yes.disabled = false; }
    }, "flare");
    const no = button("Cancel", () => { rest(); (box.firstChild               ).focus(); });
    box.replaceChildren(h("p", {}, warning), problem, h("div", { class: "buttons" }, yes, no));
    no.focus();
  };
  const rest = () => box.replaceChildren(button(label, ask, "flare"));
  rest();
  return box;
}

const isTyping = (el                )                                               =>
  (el instanceof HTMLInputElement && !["checkbox", "file"].includes(el.type)) || el instanceof HTMLTextAreaElement;

/**
 * Draws part of a page, now and whenever the list changes. While someone types in it, or is being
 * asked whether they are sure, it waits. Afterwards the keyboard is where it was: give what can
 * hold it a data-key.
 */
export function live(box             , draw                         )             {
  let waiting = false;
  const busy = () => {
    const on = document.activeElement;
    return box.contains(on) && ((isTyping(on) && on.value !== on.defaultValue) || !!on .closest(".careful")?.querySelector(".flare + .btn"));
  };
  const show = () => {
    if (busy()) { waiting = true; return; }
    waiting = false;
    const on = document.activeElement;
    const key = box.contains(on) ? (on               ).dataset.key : undefined;
    const caret = isTyping(on) && on.type !== "date" ? on.selectionStart : null;
    box.replaceChildren(...draw());
    if (!key) return;
    const again = box.querySelector             (`[data-key="${CSS.escape(key)}"]`);
    again?.focus({ preventScroll: true });
    if (isTyping(again) && caret !== null) try { again.setSelectionRange(caret, caret); } catch { /* Not every kind of input has a caret. */ }
  };
  // After the keyboard has moved on, so the next field is found again and not lost.
  box.addEventListener("focusout", () => setTimeout(() => { if (waiting) show(); }));
  let due = 0;
  box.replaceChildren(...draw());
  return () => { clearTimeout(due); due = window.setTimeout(show); };
}

/** A labelled text field that saves when the person is done with it. `clean` refuses by answering null. */
export function saved(o   
                                                                                                                             
                                                                     
 )              {
  const props = {
    class: "input", "data-key": o.key, autocomplete: "off", ...o.props,
    onchange: () => {
      const typed = input.value.trim();
      const value = o.clean ? o.clean(typed) : typed;
      if (value === null) {
        o.say?.(o.wrong ?? "That can't be used.");
        input.value = o.value;
      } else {
        input.defaultValue = input.value;
        if (value !== o.value) o.save(value);
      }
    },
  };
  const input = o.rows ? h("textarea", { ...props, rows: o.rows }) : h("input", props);
  input.defaultValue = o.value;
  input.value = o.value;
  return h("label", { class: `field ${o.rows ? "tall" : ""}` }, h("span", {}, o.label), input);
}

export function choice(o                                                                                                                  )              {
  const select = h("select", { class: "input", "data-key": o.key, onchange: () => o.save(select.value) }, ...o.options.map(([value, text]) => h("option", { value }, text)));
  select.value = o.value;
  return h("label", { class: "field" }, h("span", {}, o.label), select);
}

/** In place of a private part of the plan while its sharing is off. */
export function notShared(tools       , part                                      , what        )              {
  const problem = h("p", { class: "problem", role: "alert" });
  return h("section", {},
    h("p", {}, `${what} on your phones and not on the web, until sharing is on. Shared parts are sent to the server and shown to everyone in the household. You can turn sharing off under Account, which erases the server's copy.`),
    problem,
    tools.owner
      ? h("div", { class: "buttons" }, button("Turn on sharing", async () => { try { await tools.share(part); } catch (e) { problem.textContent = explain(e); } }, "solid"))
      : h("p", {}, "Only the household's owner can turn it on."));
}
