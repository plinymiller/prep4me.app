// The AI check, on the Desk's side: what is sent, and putting in a suggestion the person picked.
// The rules are in server/src/check.ts.
import { catalog, figureRows, peopleCount, petCount, summarize, withFigures,           } from "./engine.js";
                                                       

/** Its lines can name a medicine, so nothing about it is sent. */
const LEFT_OUT = "health";

                    
             
               
               
               
             
               
                       
                              
                 
                
                       
                   
 
                             
               
                                                                         
                                   
 
                          
                               
                  
               
                                
 

/** What one check sends, and which line each short ID stands for. The IDs mean nothing outside this tab. */
export function outgoing(home           , assumptions        ) {
  const figures = home.figures();
  const p = home.profile();
  const ids = new Map                ();
  const lines = withFigures(home.lines(), figures).filter((l) => l.needId !== LEFT_OUT).map((l, i)           => {
    const id = `L${i + 1}`;
    ids.set(id, l.id);
    return {
      id, own: !l.catalogId, need: l.needId, name: l.name, kind: l.kind, unit: l.unit, holds: l.kind === "supply" && l.perUnit > 0 ? l.perUnit : null,
      per: l.per, stored: home.amount(l.id, "stored"), inUse: home.amount(l.id, "inuse"), useBy: l.useBy, applies: l.applies,
    };
  });
  const list = {
    home: { people: peopleCount(p), pets: petCount(p), petWaterGal: p.petWaterGal, water: p.waterSource, heat: p.heatSource, backupPower: p.backupPower },
    totals: summarize(p, home.lines(), figures).needs.filter((n) => n.days !== null && n.need.id !== LEFT_OUT)
      .map((n) => ({ need: n.need.id, perDay: round(n.daily), days: round(n.days ) })),
    figures: figureRows(figures).filter((f) => f.yours && f.group === "daily" && f.id !== `need.${LEFT_OUT}`)
      .map((f) => ({ name: f.label, unit: f.unit, guidance: f.catalog, household: f.value })),
    lines,
    assumptions: assumptions.trim(),
  };
  return { list, ids };
}
const round = (n        ) => Math.round(n * 100) / 100;
                                                   

const needOf = (id        ) => catalog.needs.find((n) => n.id === id);
const holdsWords = (base        , n               ) => (n === null ? "nothing yet" : `${n.toLocaleString("en-US")} ${base === "kcal" ? "calories" : base}`);

/** A suggestion in words, for its button and for the line that says what changed. */
export function describe(s            , sent          )         {
  const line = sent.list.lines.find((l) => l.id === s.line) ;
  const base = needOf(line.need)?.base ?? "";
  switch (s.field) {
    case "name": return `Rename it to "${s.value}"`;
    case "unit": return `Count it in "${s.value}" instead of "${line.unit}"`;
    case "holds": return `Set what one holds to ${holdsWords(base, s.value          )}, from ${holdsWords(base, line.holds)}`;
    case "kind": return s.value === "supply" ? "Make it a supply, which can add days" : "Make it equipment, which adds no days";
    case "need": return `Move it to ${needOf(String(s.value))?.name ?? s.value}`;
    case "per": return s.value === "person" ? "Count one for each person" : "Count one for the household";
    case "applies": return s.value ? "Mark it as used by this household" : `Mark it "Doesn't apply", so it isn't counted`;
  }
}

/** The line as it is now, in the form the check saw it. */
function current(home           , s            , sent          )                       {
  const now = outgoing(home, "");
  return now.list.lines.find((l) => now.ids.get(l.id) === sent.ids.get(s.line));
}

/** Whether the line already says what is suggested, so that Undo brings the suggestion back. */
export const isDone = (home           , s            , sent          )          => current(home, s, sent)?.[s.field] === s.value;

/** Puts in one suggestion. False when the line has changed or gone since the check, and then nothing is changed. */
export function apply(home           , s            , sent          )          {
  const was = sent.list.lines.find((l) => l.id === s.line);
  const id = sent.ids.get(s.line);
  const line = current(home, s, sent);
  if (!was || !line || !id || line[s.field] !== was[s.field] || line.need !== was.need || line.kind !== was.kind) return false;
  const fields                        = {};
  if (s.field === "holds") fields.perUnit = s.value;
  else if (s.field === "kind") Object.assign(fields, { lineKind: s.value, perUnit: null });
  else fields[s.field] = s.value;
  // What one holds is in the old need's unit, so it can't move to a need with another one.
  if (s.field === "need" && needOf(String(s.value))?.base !== needOf(was.need)?.base) fields.perUnit = null;
  home.together(() => home.edit("line", id, fields));
  return true;
}
