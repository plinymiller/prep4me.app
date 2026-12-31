// The Desk's copy of the household's records, and its half of sync. The rules are in
// server/README.md. The Desk keeps everything in this tab's memory and nothing on the computer.
import { catalog, cleanFigure, figureId, onHand,                                                                                     } from "./engine.js";

                                                     
                                    
                   
               
             
 
                       
             
               
                           
             
              
                 
             
 
                  
               
             
                
               
             
 
                       
                    
                 
                    
                        
 
                         
                 
                
                    
                        
                         
                            
 
                        
             
               
 
                        
             
                 
 

const MAX_PUSH = 400;
const ONLY = "household";
const CONTACT_KINDS = ["contact", "meeting", "number", "comms"];
const MEDICATION_KINDS = ["medication"];
// Places go before the lines that point at them.
const ORDER = ["profile", "place", "line", "figure"];

const text = (v                   ) => (typeof v === "string" ? v : "");
const number = (v                   ) => (typeof v === "number" ? v : null);
const count = (v                   ) => Math.max(0, Math.trunc(number(v) ?? 0));
const order = (r       ) => number(r.fields.sortOrder) ?? 0;
const bySortOrder = (a       , b       ) => order(a) - order(b) || (a.id < b.id ? -1 : 1);

/** One step that takes an edit back, unless someone has changed the same thing since. */
                          

export class Household {
           id        ;
  cursor = 0;
  shareContacts = false;
  shareMedications = false;
  /** Goes up with every change, whoever made it. */
  version = 0;
  onChange             = () => {};
                   clock              ;
          clockOffset = 0;
                   records = new Map                                           ();
                   events = new Map                       ();
                   eventIds = new Set        ();
                   unsentFields = new Map                ();
                   unsentEvents = new Map                     ();
          undoSteps                   = null;

  constructor(id        , clock               = Date.now) {
    this.id = id;
    this.clock = clock;
  }

  // Reading

  all(kind        )          {
    return [...(this.records.get(kind) ?? [])]
      .map(([id, fields]) => ({ id, fields: Object.fromEntries([...fields].map(([k, f]) => [k, f.value])) }))
      .filter((r) => r.fields.deleted !== true);
  }

          field(kind        , id        , name        )                      {
    return this.records.get(kind)?.get(id)?.get(name);
  }

  get hasList()          {
    return this.records.has("line");
  }

  profile()          {
    const f = this.all("profile")[0]?.fields ?? {};
    const dogs = count(f.dogs), cats = count(f.cats), otherPets = count(f.otherPets);
    const pets = dogs + cats + otherPets;
    const heat = text(f.heatSource), water = text(f.waterSource), power = text(f.backupPower);
    return {
      adults: count(f.adults), olderAdults: count(f.olderAdults), children: count(f.children), infants: count(f.infants),
      dogs, cats, otherPets,
      // Until the household sets its own figure, the phones use these for a dog and a cat.
      petWaterGal: number(f.petWaterGal) ?? (pets ? (dogs * 0.5 + cats * 0.1) / pets : 0),
      waterSource: water === "well" ? "well" : ["city", "municipal", ""].includes(water) ? "city" : "other",
      heatSource: heat === "naturalGas" ? "gas" : (["gas", "wood", "oil", "propane"]         ).find((h) => h === heat) ?? "electric",
      backupPower: power === "powerStation" ? "battery" : (["generator", "battery", "solar"]         ).find((p) => p === power) ?? "none",
      medication: f.medication === true,
    };
  }

  homeFacts()         {
    return text(this.field("profile", ONLY, "homeFacts")?.value);
  }

  stormStartedAt()                {
    return number(this.field("storm", ONLY, "startedAt")?.value);
  }

  figures()          {
    const out          = {};
    for (const r of this.all("figure")) {
      const value = number(r.fields.value);
      if (value !== null && value > 0) out[r.id] = { value };
    }
    return out;
  }

  places()          {
    return this.all("place").sort(bySortOrder).map((r) => ({ id: r.id, name: text(r.fields.name) }));
  }

  /** Amounts used in Storm mode that haven't been bought again, by line. */
  usedInStorm()                      {
    return new Map(this.all("toget").flatMap((r) => (typeof r.fields.qty === "number" && r.fields.qty > 0 ? [[r.id, r.fields.qty]         ] : [])));
  }

  /** How many lines this Storm has drawn on. Amounts left from an earlier Storm are not part of it. */
  stormLinesUsed()         {
    const start = this.stormStartedAt();
    if (start === null) return 0;
    return [...this.events.values()].filter((list) => list.some((e) => e.storm && e.at >= start)).length;
  }

  lines()         {
    const places = new Map(this.places().map((p) => [p.id, p.name]));
    return this.all("line").sort(bySortOrder).map((r) => this.asLine(r, places));
  }

          asLine({ id, fields: f }       , places                     )       {
    const equipment = f.lineKind === "equipment";
    const cents = number(f.costCents);
    return {
      id, needId: text(f.need), catalogId: text(f.catalogId) || null, name: text(f.name),
      kind: equipment ? "equipment" : "supply", unit: text(f.unit),
      perUnit: equipment ? 1 : number(f.perUnit) ?? 0,
      per: f.per === "person" ? "person" : "household",
      from: equipment ? number(f.from) ?? 99 : 1, // 99: on the list without holding back a level.
      place: places.get(text(f.placeId)) ?? "", useBy: text(f.useBy) || null, applies: f.applies !== false,
      cost: cents === null ? null : cents / 100, changed: false, lastCounted: number(f.lastCountedAt), deleted: false,
      events: (this.events.get(id) ?? []).map((e) => ({ id: e.id, type: e.type, qty: e.qty, pool: e.pool, at: e.at, who: "" })),
    };
  }

  amount(line        , pool      )         {
    return onHand({ events: this.events.get(line) ?? [] }                   )[pool];
  }

  // Editing

  /** Runs some edits as one, so that undo() takes them all back. */
  together(edits            )       {
    this.undoSteps = [];
    const steps = this.undoSteps;
    try {
      edits();
    } finally {
      this.undoSteps = null;
      this.lastUndo = steps.length ? steps : null;
    }
    this.changed();
  }
          lastUndo                   = null;

  get canUndo()          {
    return this.lastUndo !== null;
  }

  undo()       {
    const steps = this.lastUndo ?? [];
    this.lastUndo = null;
    for (const step of steps.reverse()) step();
    this.changed();
  }

          changed()       {
    this.version += 1;
    this.onChange();
  }

          now()         {
    return Math.round(this.clock() + this.clockOffset);
  }

          put(kind        , id        , field        , value       )       {
    const old = this.field(kind, id, field);
    if (old?.value === value) return;
    // Always later than the value it replaces, even if that one came from a faster clock.
    const at = Math.max(this.now(), (old?.at ?? 0) + 1);
    this.store({ kind, id, field, value, at });
    this.unsentFields.set(`${kind}/${id}/${field}`, { kind, id, field, value, at });
    this.undoSteps?.push(() => {
      if (this.field(kind, id, field)?.at !== at) return;
      if (old) this.put(kind, id, field, old.value);
    });
  }

          store(c        )       {
    let kind = this.records.get(c.kind);
    if (!kind) this.records.set(c.kind, (kind = new Map()));
    let record = kind.get(c.id);
    if (!record) kind.set(c.id, (record = new Map()));
    record.set(c.field, { value: c.value, at: c.at });
  }

  /** Changes a record, making it when it isn't there. One that was removed comes back. */
  edit(kind        , id        , fields        )       {
    const known = this.records.get(kind)?.has(id) === true;
    const removed = this.field(kind, id, "deleted")?.value === true;
    for (const [field, value] of Object.entries(fields)) this.put(kind, id, field, value);
    if (removed) this.put(kind, id, "deleted", false);
    if (!known) this.undoSteps?.push(() => this.put(kind, id, "deleted", true));
    if (!this.undoSteps) this.changed();
  }

  remove(kind        , id        )       {
    const before = this.field(kind, id, "deleted")?.value === true;
    if (before || !this.records.get(kind)?.has(id)) return;
    this.put(kind, id, "deleted", true);
    // put() can't undo a field that wasn't there before.
    this.undoSteps?.push(() => {
      if (this.field(kind, id, "deleted")?.value === true) this.put(kind, id, "deleted", false);
    });
    if (!this.undoSteps) this.changed();
  }

  /** Sets an amount as of now. */
  countStock(line        , pool      , qty        )       {
    const before = this.amount(line, pool);
    const mine = (this.events.get(line) ?? []).filter((e) => e.pool === pool);
    const at = Math.max(this.now(), ...mine.map((e) => e.at + 1));
    const e              = { id: crypto.randomUUID(), line, type: "count", pool, qty: Math.max(0, qty), storm: false, at };
    this.storeEvent(e);
    this.unsentEvents.set(e.id, e);
    this.undoSteps?.push(() => {
      const newest = (this.events.get(line) ?? []).filter((x) => x.pool === pool).reduce((a, b) => (b.at >= a.at ? b : a));
      if (newest.id === e.id) this.countStock(line, pool, before);
    });
    this.put("line", line, "lastCountedAt", this.now());
    if (!this.undoSteps) this.changed();
  }

  /** Adds to an amount or takes from it, on top of what others log meanwhile. */
          move(type               , line        , pool      , qty        , storm = false)       {
    const before = this.amount(line, pool);
    const mine = (this.events.get(line) ?? []).filter((e) => e.pool === pool);
    const e              = { id: crypto.randomUUID(), line, type, pool, qty, storm, at: Math.max(this.now(), ...mine.map((x) => x.at + 1)) };
    this.storeEvent(e);
    this.unsentEvents.set(e.id, e);
    this.undoSteps?.push(() => {
      const newest = (this.events.get(line) ?? []).filter((x) => x.pool === pool).reduce((a, b) => (b.at >= a.at ? b : a));
      if (newest.id === e.id) this.countStock(line, pool, before);
    });
    this.put("line", line, "lastCountedAt", this.now());
  }

  /** Puts what was bought into Stored, and takes it off what Storm mode used. A Storm that is running is still counting. */
  bought(line        , qty        )       {
    if (!(qty > 0)) return;
    this.together(() => {
      this.move("add", line, "stored", qty);
      const used = this.usedInStorm().get(line);
      if (used === undefined || this.stormStartedAt() !== null) return;
      if (used - qty > 0) this.edit("toget", line, { qty: used - qty });
      else this.remove("toget", line);
    });
  }

  /** Logs one day of use of a need while Storm mode runs. */
  logDay(draws                                               )       {
    if (this.stormStartedAt() === null) return;
    this.together(() => {
      for (const d of draws) {
        this.move("use", d.lineId, d.pool, d.qty, true);
        this.edit("toget", d.lineId, { qty: (this.usedInStorm().get(d.lineId) ?? 0) + d.qty });
      }
    });
  }

  startStorm()       {
    if (this.stormStartedAt() === null) this.together(() => this.edit("storm", ONLY, { startedAt: this.now() }));
  }

  endStorm()       {
    this.together(() => this.edit("storm", ONLY, { startedAt: null }));
  }

  /** The line was looked at and its amounts are right. */
  confirmCount(line        )       {
    this.edit("line", line, { lastCountedAt: this.now() });
  }

          storeEvent(e             )       {
    if (this.eventIds.has(e.id)) return;
    this.eventIds.add(e.id);
    const mine = this.events.get(e.line);
    if (mine) mine.push(e);
    else this.events.set(e.line, [e]);
  }

  /** The place with this name, made when the household doesn't have it. Empty means no place. */
  placeNamed(name        )                {
    const clean = name.trim().split(/\s+/).join(" ").slice(0, 200);
    if (!clean) return null;
    const known = this.places().find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (known) return known.id;
    const id = crypto.randomUUID();
    this.edit("place", id, { name: clean, placeKind: "", needsPower: false, sortOrder: this.nextOrder("place") });
    return id;
  }

  nextOrder(kind        )         {
    let top = -1;
    for (const fields of this.records.get(kind)?.values() ?? []) top = Math.max(top, number(fields.get("sortOrder")?.value) ?? 0);
    return top + 1;
  }

  /** A first list for a household that begins on the web: the lines a phone starts with, all at zero. */
  begin()       {
    this.together(() => {
      this.edit("profile", ONLY, { adults: 2, olderAdults: 0, children: 0, infants: 0, dogs: 0, cats: 0, otherPets: 0,
        waterSource: "city", heatSource: "electric", backupPower: "none", medication: false, homeFacts: "" });
      for (const item of catalog.items) if (item.starter) this.addLine(item.name, item.need);
    });
  }

  /** Adds a line. A name from the catalog becomes that catalog line, with the same ID the phones give it. */
  addLine(name        , needId        , shape                                                   = {})         {
    const clean = name.trim().slice(0, 200);
    const item = catalog.items.find((i) => i.name.toLowerCase() === clean.toLowerCase());
    if (item) {
      const id = `cat-${item.id}`;
      const known = this.records.get("line")?.has(id);
      if (known) this.edit("line", id, {});
      else this.edit("line", id, { ...catalogFields(item), sortOrder: this.nextOrder("line") });
      return id;
    }
    const base = catalog.needs.find((n) => n.id === needId)?.base ?? "";
    const kind = shape.kind ?? (base ? "supply" : "equipment");
    // Food waits for its calories, so it adds nothing to the days until they are entered.
    const own = base && base !== "kcal" && kind === "supply" ? { unit: base, perUnit: 1 } : { unit: "each", perUnit: null };
    const id = crypto.randomUUID();
    this.edit("line", id, {
      need: needId, catalogId: "", name: clean, lineKind: kind, unit: (shape.unit || own.unit).slice(0, 40),
      perUnit: kind === "supply" ? shape.perUnit || own.perUnit : null,
      per: "household", from: null, placeId: null, useBy: null, applies: true, costCents: null, lastCountedAt: null,
      sortOrder: this.nextOrder("line"),
    });
    return id;
  }

  /** What one unit holds. For a catalog line that is a household figure, as on the phones. */
  setPerUnit(line      , value               )       {
    if (line.catalogId) {
      const figure = figureId.perUnit(line.catalogId);
      const clean = value === null ? null : cleanFigure(figure, value);
      if (clean === null) this.remove("figure", figure);
      else this.edit("figure", figure, { value: clean });
    } else this.edit("line", line.id, { perUnit: value });
  }

  // Talking to the server

  get unsent()         {
    return this.unsentFields.size + this.unsentEvents.size;
  }

  nextPush()       {
    const changes = [...this.unsentFields.values()]
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
      .slice(0, MAX_PUSH);
    const events = [...this.unsentEvents.values()].slice(0, MAX_PUSH - changes.length);
    return { household: this.id, cursor: this.cursor, changes, events };
  }

  /** Takes in the server's answer. Edits made here while waiting for it are kept. */
  receive(push      , answer        )       {
    for (const c of push.changes) {
      const key = `${c.kind}/${c.id}/${c.field}`;
      if (this.unsentFields.get(key) === c) this.unsentFields.delete(key);
    }
    for (const e of push.events) this.unsentEvents.delete(e.id);
    for (const c of answer.changes) {
      const mine = this.field(c.kind, c.id, c.field);
      if (mine && mine.at > c.at) continue;
      this.store(c);
      this.unsentFields.delete(`${c.kind}/${c.id}/${c.field}`);
    }
    for (const e of answer.events) this.storeEvent(e);
    if (!answer.shareContacts) this.drop("contacts");
    if (!answer.shareMedications) this.drop("medications");
    const switched = this.shareContacts !== answer.shareContacts || this.shareMedications !== answer.shareMedications;
    this.shareContacts = answer.shareContacts;
    this.shareMedications = answer.shareMedications;
    this.cursor = answer.cursor;
    if (switched || answer.changes.length || answer.events.length) this.changed();
  }

  /** A private part that is no longer shared goes from this tab too. The phones keep their own copies. */
  drop(part                            )       {
    for (const kind of part === "contacts" ? CONTACT_KINDS : MEDICATION_KINDS) {
      this.records.delete(kind);
      for (const [key, c] of this.unsentFields) if (c.kind === kind) this.unsentFields.delete(key);
    }
  }

  /** This computer's clock is ahead: queued times move back with their order kept, and later edits use the server's time. */
  correctClock(serverTime        )       {
    const offset = serverTime - this.clock();
    const queued = [...this.unsentFields.values(), ...this.unsentEvents.values()].sort((a, b) => a.at - b.at);
    queued.forEach((item, i) => {
      // One millisecond apart at least, so two edits never end up at the same time.
      const at = Math.round(Math.min(item.at + offset - this.clockOffset, serverTime - (queued.length - 1 - i)));
      if ("line" in item) item.at = at; // The list holds the same object, so both copies move.
      else {
        const moved = { ...item, at };
        this.unsentFields.set(`${item.kind}/${item.id}/${item.field}`, moved);
        this.store(moved);
      }
    });
    this.clockOffset = offset;
  }

  /** The server was restored from a backup: read it from the start and send everything this tab knows. */
  startOver()       {
    this.cursor = 0;
    for (const [kind, records] of this.records)
      for (const [id, fields] of records)
        for (const [field, f] of fields) this.unsentFields.set(`${kind}/${id}/${field}`, { kind, id, field, ...f });
    for (const list of this.events.values()) for (const e of list) this.unsentEvents.set(e.id, e);
  }
}

function catalogFields(item             )         {
  return {
    need: item.need, catalogId: item.id, name: item.name, lineKind: item.kind === "equipment" ? "equipment" : "supply",
    unit: item.unit, perUnit: item.perUnit ?? null, per: item.per === "person" ? "person" : "household", from: item.from ?? null,
    placeId: null, useBy: null, applies: true, costCents: null, lastCountedAt: null,
  };
}
