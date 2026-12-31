// The list as a table that works like a spreadsheet: arrow keys move, Enter edits, Tab crosses the
// row, Space selects, and typing in the last row adds a line.
import { catalog, fmt, onHand, plural,                         } from "./engine.js";
import { button, glyph, h } from "./dom.js";
                                                
import { importRows, parseRows, readDay, readNumber } from "./rows.js";

const COLUMNS = [
  { key: "name", label: "Item", number: false },
  { key: "stored", label: "Stored", number: true },
  { key: "inuse", label: "In use", number: true },
  { key: "place", label: "Place", number: false },
  { key: "useBy", label: "Use by", number: true },
  { key: "perUnit", label: "Per unit", number: true },
  { key: "cost", label: "Cost each", number: true },
]         ;
                                           
const LAST = COLUMNS.length - 1;
/** The empty row at the end, where typing adds a line. */
const NEW = "new";

                              
                  
                                                             
                                                 
                     
 

                   
                          
                    
 

export class Grid {
           element             ;
                   home           ;
                   options             ;
                   table                  ;
                   body = h("tbody");
                   bulk = h("div", { class: "bulk", hidden: true });
                   bulkCount = h("span", { class: "cond" });
                   bulkPlace = h("input", { class: "input", list: "places", "aria-label": "Place for the selected lines", placeholder: "Place" });
                   placeList = h("datalist", { id: "places" });
                   itemList = h("datalist", { id: "items" });
                   newRow                     ;
                   rows = new Map                 ();
                   headings = new Map                 ();
          lines = new Map              ();
          order           = [NEW];
          row = NEW;
          column = 0;
          editor                          = null;
                   selected = new Set        ();
  /** After Escape, Tab leaves the table instead of crossing the row. */
          leaving = false;
          waiting                 = null;

  constructor(options             ) {
    this.options = options;
    this.home = options.home;
    this.newRow = h("tr", {}, h("td"), h("td", { id: this.cellId(NEW, 0), colspan: COLUMNS.length + 2, class: "cell soft" }, "Type here to add a line"));
    this.table = h("table", { role: "grid", tabindex: 0, "aria-label": "Master List", "aria-multiselectable": "true", "aria-describedby": "grid-help" },
      h("thead", {}, h("tr", {},
        h("th", { class: "pick" }, h("span", { class: "hidden" }, "Selected")),
        ...COLUMNS.map((c) => h("th", { scope: "col", class: c.number ? "num" : "" }, c.label)),
        h("th", { scope: "col", class: "num" }, "Have / need"),
        h("th", { class: "fill" }, h("span", { class: "hidden" }, "Filled")))),
      this.body);
    this.table.addEventListener("keydown", (e) => this.onKey(e));
    this.table.addEventListener("paste", (e) => this.onPaste(e));
    this.table.addEventListener("mousedown", (e) => this.onMouse(e));
    this.table.addEventListener("dblclick", (e) => { if (this.cellAt(e.target)) this.edit(); });
    this.table.addEventListener("focusout", (e) => { if (e.target === this.editor && !this.table.contains(e.relatedTarget               )) this.finish(true); });
    this.table.addEventListener("focus", () => { this.leaving = false; });
    this.buildBulk();
    this.element = h("div", { class: "list" }, this.bulk, h("div", { class: "scroll" }, this.table), this.placeList, this.itemList);
  }

  focus()       {
    this.table.focus({ preventScroll: true });
  }

  /** The line the person is on, if any. */
  get current()                   {
    return this.lines.get(this.row);
  }

  // Drawing

  show(s         )       {
    // A row being typed in must not move or be redrawn. It catches up when the edit ends.
    if (this.editor) {
      this.waiting = s;
      return;
    }
    this.waiting = null;
    this.lines = new Map(s.needs.flatMap((n) => n.lines.map((l) => [l.id, l]         )));
    this.order = [...this.lines.keys(), NEW];
    for (const id of this.selected) if (!this.lines.has(id)) this.selected.delete(id);
    if (!this.order.includes(this.row)) { this.row = NEW; this.column = 0; }
    const wanted                        = [];
    for (const n of s.needs) {
      if (!n.lines.length) continue;
      const days = n.days === null ? "" : plural(Math.floor(n.days + 1e-9), "day");
      wanted.push(this.view(this.headings, n.need.id, `${days}|${n.short}`, () =>
        h("tr", { class: "need" }, h("th", { colspan: COLUMNS.length + 3, scope: "rowgroup" },
          h("span", {}, glyph(n.need.id, !n.short), h("span", {}, n.need.name), h("span", { class: "cond" }, days))))));
      for (const l of n.lines) wanted.push(this.lineRow(l, s));
    }
    wanted.push(this.newRow);
    for (const [id] of this.rows) if (!this.lines.has(id)) this.rows.delete(id);
    if (wanted.length !== this.body.children.length || wanted.some((tr, i) => this.body.children[i] !== tr)) this.body.replaceChildren(...wanted);
    this.fillLists();
    this.mark();
    this.showBulk();
  }

          view(views                      , id        , signature        , make                           )                      {
    const known = views.get(id);
    if (known?.signature === signature) return known.tr;
    const tr = make();
    known?.tr.replaceWith(tr);
    views.set(id, { tr, signature });
    return tr;
  }

          lineRow(l      , s         )                      {
    const have = s.have[l.id] ?? 0;
    const target = s.targets[l.id] ?? 0;
    const chosen = this.selected.has(l.id);
    const shown = COLUMNS.map((c) => this.text(l, c.key));
    const amount = l.applies ? `${fmt(have)} / ${fmt(target)}${l.kind === "supply" ? ` ${l.unit}` : ""}` : "";
    return this.view(this.rows, l.id, JSON.stringify([shown, amount, l.applies, chosen]), () => {
      const tr = h("tr", { "data-line": l.id, class: l.applies ? "" : "off", "aria-selected": String(chosen) },
        h("td", { class: "pick" }, h("span", { class: "box", "data-pick": true, title: `Select ${l.name}` })),
        ...COLUMNS.map((c, i) => h("td", { id: this.cellId(l.id, i), "data-column": i, class: `cell ${c.number ? "num" : ""}` },
          shown[i], i === 0 && !l.applies ? " (doesn't apply)" : null)),
        h("td", { class: "cell num" }, amount),
        h("td", { class: "fill" }));
      if (l.applies) {
        const bar = h("span", { class: "bar" }, h("span"));
        (bar.firstChild               ).style.width = `${target > 0 ? Math.min(100, (have / target) * 100) : have > 0 ? 100 : 0}%`;
        tr.lastElementChild .append(bar);
      }
      return tr;
    });
  }

          text(l      , key     )         {
    if (key === "stored" || key === "inuse") return fmt(onHand(l)[key]);
    if (key === "perUnit") return l.kind === "supply" && l.perUnit ? fmt(l.perUnit) : "";
    if (key === "cost") return l.cost === null ? "" : l.cost.toFixed(2);
    return key === "useBy" ? l.useBy ?? "" : l[key];
  }

          cellId(id        , column        )         {
    return `cell-${id}-${column}`;
  }

          fillLists()       {
    this.placeList.replaceChildren(...this.home.places().map((p) => h("option", { value: p.name })));
    const here = new Set([...this.lines.values()].map((l) => l.catalogId));
    this.itemList.replaceChildren(...catalog.items.filter((i) => !here.has(i.id)).map((i) => h("option", { value: i.name })));
  }

          mark(scroll = false)       {
    this.table.querySelector(".active")?.classList.remove("active");
    const id = this.cellId(this.row, this.column);
    const cell = document.getElementById(id) ?? this.table.querySelector(`[id="${CSS.escape(id)}"]`);
    cell?.classList.add("active");
    this.table.setAttribute("aria-activedescendant", id);
    if (scroll) cell?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  // Moving and selecting

          go(row        , column        )       {
    const moved = row !== this.row;
    this.row = row;
    this.column = row === NEW ? 0 : column;
    this.mark(true);
    if (moved) this.options.onMove();
  }

          move(down        , across        , extend = false)       {
    let r = this.order.indexOf(this.row) + down;
    let c = this.column + across;
    if (c > LAST || (this.row === NEW && across > 0)) { c = 0; r += 1; }
    if (c < 0) { c = LAST; r -= 1; }
    r = Math.max(0, Math.min(this.order.length - 1, r));
    const to = this.order[r] ;
    if (extend) {
      for (const id of [this.row, to]) if (id !== NEW) this.selected.add(id);
      this.redrawSelection();
    }
    this.go(to, c);
  }

          toggle(id        )       {
    if (!this.selected.delete(id)) this.selected.add(id);
    this.redrawSelection();
  }

          redrawSelection()       {
    for (const [id, view] of this.rows) {
      const chosen = String(this.selected.has(id));
      if (view.tr.getAttribute("aria-selected") === chosen) continue;
      view.tr.setAttribute("aria-selected", chosen);
      view.signature = ""; // Drawn again at the next change.
    }
    this.showBulk();
  }

          cellAt(target                    )                                        {
    const cell = (target                  )?.closest?.("td");
    if (!cell) return null;
    if (cell.parentElement === this.newRow) return { id: NEW, column: 0 };
    const id = cell.parentElement?.getAttribute("data-line");
    return id ? { id, column: Number(cell.getAttribute("data-column") ?? 0) } : null;
  }

          onMouse(e            )       {
    if (e.target === this.editor) return;
    const at = this.cellAt(e.target);
    if (!at) return;
    e.preventDefault();
    this.finish(true);
    this.focus();
    if ((e.target           ).closest(".pick")) {
      this.toggle(at.id);
      return;
    }
    const again = at.id === this.row && at.column === this.column;
    this.go(at.id, at.column);
    if (at.id === NEW || (again && e.detail === 1)) this.edit();
  }

          onKey(e               )       {
    if (this.editor) {
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const adding = this.row === NEW;
        if (this.finish(true) && !adding) this.move(e.shiftKey ? -1 : 1, 0);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.finish(false);
      } else if (e.key === "Tab") {
        e.preventDefault();
        if (this.finish(true)) this.move(0, e.shiftKey ? -1 : 1);
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) {
      if (e.key.toLowerCase() === "a" && !e.altKey) {
        e.preventDefault();
        for (const id of this.order) if (id !== NEW) this.selected.add(id);
        this.redrawSelection();
      }
      return;
    }
    const first = this.row === this.order[0] && this.column === 0;
    const keys                             = {
      ArrowDown: () => this.move(1, 0, e.shiftKey),
      ArrowUp: () => this.move(-1, 0, e.shiftKey),
      ArrowRight: () => { if (this.row !== NEW && this.column < LAST) this.move(0, 1); },
      ArrowLeft: () => { if (this.column > 0) this.move(0, -1); },
      Home: () => this.go(this.row, 0),
      End: () => this.go(this.row, LAST),
      PageDown: () => this.move(15, 0),
      PageUp: () => this.move(-15, 0),
      Enter: () => this.edit(),
      F2: () => this.edit(),
      " ": () => { if (this.row !== NEW) this.toggle(this.row); },
      Escape: () => { this.selected.clear(); this.redrawSelection(); this.leaving = true; },
      Delete: () => { if (this.row !== NEW && this.column > 0) this.commit(""); },
    };
    if (e.key === "Tab") {
      if (this.leaving || (e.shiftKey ? first : this.row === NEW)) return;
      e.preventDefault();
      this.move(0, e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key !== "Escape") this.leaving = false;
    const act = keys[e.key];
    if (act) {
      e.preventDefault();
      act();
    } else if (e.key.length === 1) {
      e.preventDefault();
      this.edit(e.key);
    }
  }

  // Editing

          edit(typed         )       {
    const line = this.current;
    const column = COLUMNS[this.column] ;
    if (this.row !== NEW && !line) return;
    if (column.key === "perUnit" && line?.kind === "equipment") {
      this.options.say("Equipment is counted by piece, so it has no amount per unit.");
      return;
    }
    const cell = this.table.querySelector(".active");
    if (!cell) return;
    const list = this.row === NEW ? "items" : column.key === "place" ? "places" : undefined;
    const input = h("input", {
      class: "editor", list, autocomplete: "off", value: typed ?? (line ? this.text(line, column.key) : ""),
      "aria-label": line ? `${column.label}, ${line.name}` : "New line",
      inputmode: column.number && column.key !== "useBy" ? "decimal" : undefined,
      placeholder: column.key === "useBy" ? "YYYY-MM-DD" : undefined,
    });
    this.editor = input;
    cell.replaceChildren(input);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  /** Ends the edit. False when what was typed can't be used, so the person can put it right. */
          finish(save         )          {
    const input = this.editor;
    if (!input) return true;
    const typed = input.value;
    this.editor = null;
    const hadFocus = document.activeElement === input;
    const view = this.rows.get(this.row);
    if (view) view.signature = "";
    if (this.row === NEW) this.newRow.lastElementChild .replaceChildren("Type here to add a line");
    const line = this.current;
    if (hadFocus) this.focus();
    const before = this.home.version;
    const problem = save ? this.commit(typed) : null;
    if (problem) this.options.say(problem);
    // Nothing changed, so nothing else will redraw the row.
    if (line && this.home.version === before) {
      const cell = view?.tr.querySelector(".active");
      cell?.replaceChildren(this.text(line, COLUMNS[this.column] .key));
    }
    if (this.waiting) this.show(this.waiting);
    return !problem;
  }

  /** Puts a typed value into the list. Returns what is wrong with it, if anything. */
          commit(typed        )                {
    const value = typed.trim();
    if (this.row === NEW) {
      if (!value) return null;
      const need = this.lines.get(this.order[this.order.length - 2] ?? "")?.needId ?? "food";
      const known = [...this.lines.values()].find((l) => l.name.toLowerCase() === value.toLowerCase());
      if (known) {
        this.go(known.id, 1);
        return `${known.name} is already on the list.`;
      }
      let id = "";
      this.home.together(() => { id = this.home.addLine(value, this.addTo ?? need); });
      const line = this.home.lines().find((l) => l.id === id);
      const name = catalog.needs.find((n) => n.id === line?.needId)?.name ?? "";
      if (this.lines.has(id)) this.go(id, 1);
      this.options.say(this.lines.has(id) ? `Added ${value} under ${name}.` : `Added ${value} under ${name}. It shows once that need applies to your household.`, true);
      return null;
    }
    const line = this.current;
    if (!line) return null;
    const key = COLUMNS[this.column] .key;
    if (value === this.text(line, key)) return null;
    const edit = (fields                                  ) => this.home.together(() => this.home.edit("line", line.id, fields));
    if (key === "name") {
      if (!value) return "A line needs a name. To take it off the list, select it and choose Remove.";
      edit({ name: value.slice(0, 200) });
    } else if (key === "place") {
      this.home.together(() => this.home.edit("line", line.id, { placeId: this.home.placeNamed(value) }));
    } else if (key === "useBy") {
      const day = readDay(value);
      if (value && !day) return "Type the date as 2027-03-31 or 3/31/2027.";
      edit({ useBy: day });
    } else {
      const amount = value ? readNumber(value) : null;
      if (value && amount === null) return `"${value}" isn't an amount. Type a number, such as 12 or 2.5.`;
      if (key === "cost") edit({ costCents: amount === null ? null : Math.round(amount * 100) });
      else if (key === "perUnit") this.home.together(() => this.home.setPerUnit(line, amount));
      else this.home.together(() => this.home.countStock(line.id, key, amount ?? 0));
    }
    return null;
  }

  /** The need that a line typed in the last row goes under. */
  addTo                = null;

          onPaste(e                )       {
    if (this.editor) return;
    e.preventDefault();
    this.bring(e.clipboardData?.getData("text/plain") ?? "");
  }

  /** Takes in pasted rows or a CSV file. */
  bring(source        )       {
    const rows = parseRows(source);
    if (!rows.length) return;
    const done = importRows(this.home, rows, this.addTo ?? this.current?.needId ?? "food");
    if (!done.added && !done.updated) {
      this.options.say("No lines found. The first row needs an \"item\" column.");
      return;
    }
    const parts = [done.added ? `Added ${plural(done.added, "line")}.` : "", done.updated ? `Updated ${plural(done.updated, "line")}.` : "",
      done.skipped ? `${plural(done.skipped, "cell")} couldn't be read and ${done.skipped === 1 ? "was" : "were"} left out.` : ""];
    this.options.say(parts.filter(Boolean).join(" "), true);
  }

  // Changing many lines together

          buildBulk()       {
    const each = (message                       , act                      ) => {
      const ids = [...this.selected];
      this.home.together(() => ids.forEach(act));
      this.options.say(message(plural(ids.length, "line")), true);
    };
    const place = () => {
      const name = this.bulkPlace.value.trim();
      if (!name) return this.bulkPlace.focus();
      let id                = null;
      const ids = [...this.selected];
      this.home.together(() => {
        id = this.home.placeNamed(name);
        for (const line of ids) this.home.edit("line", line, { placeId: id });
      });
      this.options.say(`${plural(ids.length, "line")} moved to ${name}.`, true);
      this.bulkPlace.value = "";
    };
    this.bulkPlace.addEventListener("keydown", (e) => { if (e.key === "Enter") place(); });
    this.bulk.append(
      this.bulkCount, this.bulkPlace, button("Set place", place),
      button("Doesn't apply to us", () => each((n) => `${n} marked as not applying.`, (id) => this.home.edit("line", id, { applies: false }))),
      button("Applies to us", () => each((n) => `${n} marked as applying.`, (id) => this.home.edit("line", id, { applies: true }))),
      button("Remove", () => { each((n) => `${n} removed.`, (id) => this.home.remove("line", id)); this.focus(); }, "flare"),
      button("Clear selection", () => { this.selected.clear(); this.redrawSelection(); this.focus(); }, "plain"),
    );
  }

          showBulk()       {
    this.bulk.hidden = this.selected.size === 0;
    this.bulkCount.textContent = `${plural(this.selected.size, "line")} selected`;
  }
}

