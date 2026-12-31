// The Master List engine, from the Lovable design: pure functions only. The phones follow the same
// steps, and shared/master-list-cases.json checks that all three give the same answers.
import raw from "./catalog.json" with { type: "json" };

                                          
                                      
                             
             
                                
              
             
             
              
 
                       
             
                 
                           
               
             
               
                                                    
                                                                
                                                       
                
                       
                   
                      
                   
                             
                   
                       
 
                          
                 
                      
                   
                  
               
               
                    
                      
                                         
                                                              
                                                          
                      
 
                              
             
               
               
                    
                 
                       
               
                 
               
                 
                 
                   
                  
 
                              
             
               
               
               
               
                   
               
                
                 
                 
                   
                  
                
                      
                                                                  
 
                                
               
              
                                                         
 
/** The household's own verified figures, keyed by figure id. They replace the catalog's figure in every sum. */
                                                        
export const figureId = {
  need: (needId        ) => `need.${needId}`,
  perUnit: (catalogId        ) => `item.${catalogId}.perUnit`,
  from: (catalogId        ) => `item.${catalogId}.from`,
};
/** Lines with the household's verified figures applied. */
export function withFigures(lines        , figs         )         {
  return lines.map((l) => {
    if (!l.catalogId) return l;
    const v = figs[l.kind === "supply" ? figureId.perUnit(l.catalogId) : figureId.from(l.catalogId)]?.value;
    if (v === undefined) return l;
    return l.kind === "supply" ? { ...l, perUnit: v, changed: l.changed || v !== l.perUnit } : { ...l, from: v, changed: l.changed || v !== l.from };
  });
}
/** One figure the household can replace with its own verified value. */
                            
             
                                       
               
                
               
               
                  
                
                 
                 
                 
                
 
/** A figure the household typed, made safe: positive, and a level stays a whole number from 1 to 10. */
export function cleanFigure(id        , v        )                {
  if (!Number.isFinite(v) || v <= 0) return null;
  return id.endsWith(".from") ? Math.min(10, Math.max(1, Math.round(v))) : v;
}
/** Every figure behind the list: the catalog's value, and the household's own where it has entered one. */
export function figureRows(figs          = {})              {
  const out              = [];
  const push = (r                                    ) => {
    const v = figs[r.id]?.value;
    out.push({ ...r, value: v ?? r.catalog, yours: v !== undefined });
  };
  for (const n of catalog.needs) {
    if (n.perPerson > 0) push({ id: figureId.need(n.id), group: "daily", name: n.name, label: `${n.name} per person per day`, unit: n.base, step: n.base === "kcal" ? 100 : 0.25, catalog: n.perPerson, status: n.status, source: n.source, basis: "" });
  }
  for (const i of catalog.items) {
    const need = catalog.needs.find((n) => n.id === i.need);
    if (i.kind === "equipment") push({ id: figureId.from(i.id), group: "level", name: i.name, label: "Required from level", unit: "", step: 1, catalog: i.from ?? 1, status: i.status, source: i.source, basis: "" });
    else if (need && need.perPerson > 0 && i.perUnit !== undefined && i.unit !== need.base) push({ id: figureId.perUnit(i.id), group: "perUnit", name: i.name, label: `${need.base === "kcal" ? "Calories" : need.base} in one ${i.unit.replace(/s$/, "")}`, unit: need.base, step: need.base === "kcal" ? 50 : 1, catalog: i.perUnit, status: i.status, source: i.source, basis: i.basis ?? "" });
  }
  return out;
}
export const catalog = raw                
                  
                 
                   
                       
                                         
                       
                       
                                                          
 ;
export const LEVEL_DAYS = catalog.levels;

export const defaultProfile          = {
  adults: 2,
  olderAdults: 0,
  children: 0,
  infants: 0,
  dogs: 0,
  cats: 0,
  otherPets: 0,
  petWaterGal: 0,
  waterSource: "city",
  heatSource: "electric",
  backupPower: "none",
  medication: false,
};

export const peopleCount = (p         ) => p.adults + p.olderAdults + p.children + p.infants;
export const petCount = (p         ) => p.dogs + p.cats + p.otherPets;

function needApplies(n             , p         )          {
  switch (n.when) {
    case "always":
      return true;
    case "backupPower":
      return p.backupPower !== "none";
    case "storedHeatFuel":
      return p.heatSource === "wood" || p.heatSource === "oil" || p.heatSource === "propane";
    case "medication":
      return p.medication;
    case "pets":
      return petCount(p) > 0;
    default:
      return false;
  }
}

/** Base units this household uses per day for a need. 0 when the need has no daily rule here. */
export function dailyNeed(n             , p         , figs          = {})         {
  if (!needApplies(n, p)) return 0;
  const pet = n.perPet === "one" ? 1 : n.perPet === "petWaterGal" ? p.petWaterGal : 0;
  const perPerson = n.perPerson > 0 ? (figs[figureId.need(n.id)]?.value ?? n.perPerson) : 0;
  return perPerson * peopleCount(p) + pet * petCount(p) + n.perHousehold;
}

/** Amount on hand from the append-only log. A count sets the pool as of its time; later events apply on top. */
export function onHand(line      )                                                   {
  const out = { stored: 0, inuse: 0 };
  const seen = new Set        ();
  const sorted = [...line.events]
    .filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  for (const e of sorted) {
    if (e.type === "count") out[e.pool] = e.qty;
    else if (e.type === "add") out[e.pool] += e.qty;
    else out[e.pool] -= e.qty;
  }
  const stored = Math.max(0, out.stored);
  const inuse = Math.max(0, out.inuse);
  return { stored, inuse, total: stored + inuse };
}

/** Merge two copies of a line's log. Events carry IDs, so a replay is harmless. */
export function mergeEvents(a              , b              )               {
  const byId = new Map                    ();
  for (const e of [...a, ...b]) if (!byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()].sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
}

export function totalUsed(line      )         {
  return mergeEvents(line.events, []).reduce((s, e) => (e.type === "use" ? s + e.qty : s), 0);
}

                              
                    
                
                
                                                                              
                                                     
 
                       
                 
                        
               
              
               
                   
                      
 
                          
               
                               
                
                      
                       
                    
                   
                       
                
                                  
                               
                   
                          
 

export const equipmentNeed = (l      , p         ) => (l.per === "person" ? peopleCount(p) : 1);
const EPS = 1e-9;

export function summarize(profile         , allLines        , figs          = {})          {
  const lines = withFigures(allLines.filter((l) => !l.deleted), figs);
  const have                         = {};
  for (const l of lines) have[l.id] = onHand(l).total;

  const needs                = catalog.needs.map((need) => {
    const mine = lines.filter((l) => l.needId === need.id);
    const daily = dailyNeed(need, profile, figs);
    let days                = null;
    if (daily > 0) {
      const base = mine
        .filter((l) => l.kind === "supply" && l.applies)
        .reduce((s, l) => s + (have[l.id] ?? 0) * l.perUnit, 0);
      days = base / daily;
    }
    // Supply lines of a need this household has no daily rule for stay stored, out of view and out of the math.
    return { need, lines: mine.filter((l) => l.kind === "equipment" || daily > 0), daily, days, short: false };
  });

  const counted = needs.filter((n) => n.days !== null);
  let min = Infinity;
  let limiting                     = null;
  for (const n of counted) {
    if ((n.days ?? 0) < min) {
      min = n.days ?? 0;
      limiting = n.need;
    }
  }
  if (!counted.length) min = 0;
  const days = Math.floor(min + EPS);

  const equipment = lines.filter((l) => l.kind === "equipment" && l.applies);
  const missing = (l      ) => (have[l.id] ?? 0) < equipmentNeed(l, profile);
  let levelByDays = 0;
  for (let i = 0; i < LEVEL_DAYS.length; i++) if (min + EPS >= (LEVEL_DAYS[i] ?? Infinity)) levelByDays = i + 1;
  let level = 0;
  let blocker              = null;
  for (let L = 1; L <= levelByDays; L++) {
    const b = equipment.find((l) => l.from <= L && missing(l));
    if (b) {
      blocker = b;
      break;
    }
    level = L;
  }

  const nextLevel = Math.min(10, level + 1);
  const nextDays = LEVEL_DAYS[nextLevel - 1] ?? 365;
  const targets                         = {};
  const steps         = [];
  for (const l of lines) targets[l.id] = l.kind === "equipment" ? equipmentNeed(l, profile) : (have[l.id] ?? 0);

  for (const n of needs) {
    if (n.days === null || n.days + EPS >= nextDays) continue;
    n.short = true;
    const supply = n.lines.filter((l) => l.kind === "supply" && l.applies && l.perUnit > 0);
    let primary              = null;
    let best = -1;
    for (const l of supply) {
      const b = (have[l.id] ?? 0) * l.perUnit;
      if (b > best) {
        best = b;
        primary = l;
      }
    }
    const shortBase = n.daily * (nextDays - n.days);
    if (primary) {
      const qty = Math.ceil(shortBase / primary.perUnit - EPS);
      targets[primary.id] = (have[primary.id] ?? 0) + qty;
      steps.push({ needId: n.need.id, lineId: primary.id, name: primary.name, qty, unit: primary.unit, gainDays: nextDays - n.days, cost: primary.cost === null ? null : primary.cost * qty });
    } else {
      steps.push({ needId: n.need.id, lineId: null, name: `${n.need.name}: add a line`, qty: Math.ceil(shortBase - EPS), unit: n.need.base, gainDays: nextDays - n.days, cost: null });
    }
  }
  steps.sort((a, b) => b.gainDays - a.gainDays);
  for (const l of equipment) {
    if (l.from <= nextLevel && missing(l)) {
      const qty = equipmentNeed(l, profile) - (have[l.id] ?? 0);
      const n = needs.find((x) => x.need.id === l.needId);
      if (n) n.short = true;
      steps.push({ needId: l.needId, lineId: l.id, name: l.name, qty, unit: l.unit, gainDays: 0, cost: l.cost === null ? null : l.cost * qty });
    }
  }
  return {
    days, limiting, level, levelByDays, blocker, nextLevel, nextDays, needs, steps, targets, have,
    stepCost: steps.reduce((s, x) => s + (x.cost ?? 0), 0),
    stepCostMissing: steps.filter((x) => x.cost === null).length,
  };
}

export const plural = (n        , one        , many = one + "s") => `${fmt(n)} ${n === 1 ? one : many}`;
export const fmt = (n        ) => String(Math.round(n * 100) / 100);
export const levelName = (level        ) => catalog.levelNames[level - 1] ?? "1 day";

/** "Holds 9 days. Water runs out first." */
export function daysLine(s         )                                 {
  const holds = `Holds ${plural(s.days, "day")}`;
  let why = s.limiting ? `${s.limiting.name} runs out first` : "Add what you have to see your days";
  if (s.blocker && s.levelByDays > s.level) why += `. Level ${s.level} until you have: ${s.blocker.name.toLowerCase()}`;
  return { holds, why };
}

/** A line read as one sentence, for screen readers. */
export function lineSentence(l      , s         )         {
  const have = s.have[l.id] ?? 0;
  const target = s.targets[l.id] ?? 0;
  if (!l.applies) return `${l.name}. Doesn't apply to us.`;
  if (l.kind === "equipment") return `${l.name}. ${have >= target ? "On hand" : `Missing, ${fmt(have)} of ${fmt(target)}`}. Required from level ${l.from}.`;
  return `${l.name}. ${fmt(have)} ${l.unit} on hand${target > have ? `, ${fmt(target - have)} more reaches ${levelName(s.nextLevel)}` : ""}.`;
}

export function expiring(lines        , windowDays        , now        )         {
  const limit = now + windowDays * 86400000;
  return lines
    .filter((l) => !l.deleted && l.useBy && new Date(l.useBy + "T00:00:00").getTime() <= limit)
    .sort((a, b) => (a.useBy ?? "").localeCompare(b.useBy ?? ""));
}

/** One day's use of a need, drawn from the everyday shelf first, then from stored. */
export function dayOfUse(need             , profile         , lines        , figs          = {})                                                {
  let left = dailyNeed(need, profile, figs);
  const out                                                = [];
  const mine = withFigures(lines, figs).filter((l) => !l.deleted && l.needId === need.id && l.kind === "supply" && l.applies && l.perUnit > 0);
  for (const pool of ["inuse", "stored"]         ) {
    for (const l of mine) {
      if (left <= EPS) return out;
      const avail = onHand(l)[pool];
      if (avail <= 0) continue;
      const qty = Math.min(avail, left / l.perUnit);
      out.push({ lineId: l.id, pool, qty: Math.round(qty * 100) / 100 });
      left -= qty * l.perUnit;
    }
  }
  return out;
}
