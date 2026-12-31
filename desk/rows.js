// Rows in and out: CSV files, and rows pasted from a spreadsheet.
import { catalog, onHand,           } from "./engine.js";
                                                

/** A number the way people type one: 1,200 or $3.50. Null when it isn't one. */
export function readNumber(typed        )                {
  const clean = typed.trim().replace(/^\$\s*/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  return /^(\d+\.?\d*|\.\d+)$/.test(clean) && Number(clean) <= 1e9 ? Number(clean) : null;
}

/** A date as YYYY-MM-DD, from that or from month/day/year. Null when it isn't a real date. */
export function readDay(typed        )                {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(typed.trim());
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim());
  const parts = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : null;
  if (!parts) return null;
  const day = `${parts[0]}-${parts[1] .padStart(2, "0")}-${parts[2] .padStart(2, "0")}`;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? day : null;
}

const COLUMNS = ["need", "item", "kind", "unit", "per unit", "stored", "in use", "place", "use by", "cost per unit", "applies"]         ;

/** A cell that a spreadsheet would run as a formula gets an apostrophe in front, which the import takes off. */
const FORMULA = /^[=+\-@\t]/;
function cell(value        )         {
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(lines        )         {
  const rows = lines.map((l) => {
    const h = onHand(l);
    return [
      l.needId, l.name, l.kind, l.unit, l.kind === "supply" && l.perUnit ? String(l.perUnit) : "", String(h.stored), String(h.inuse),
      l.place, l.useBy ?? "", l.cost === null ? "" : l.cost.toFixed(2), l.applies ? "yes" : "no",
    ].map(cell).join(",");
  });
  return [COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

export function parseRows(source        )             {
  const input = source.replace(/^\uFEFF/, "");
  const separator = (input.split("\n", 1)[0] ?? "").includes("\t") ? "\t" : ",";
  const rows             = [];
  let row           = [];
  let value = "";
  let quoted = false;
  const endRow = () => {
    row.push(value);
    value = "";
    if (row.some((c) => c.trim())) rows.push(row.map((c) => (/^'[=+\-@\t]/.test(c) ? c.slice(1) : c)));
    row = [];
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i] ;
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"' && !value) quoted = true;
    else if (c === separator) { row.push(value); value = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      endRow();
    } else value += c;
  }
  endRow();
  return rows;
}

// The order of columns when rows are pasted without a header.
const PASTED = ["item", "stored", "in use", "place", "use by", "cost per unit"];

                           
                
                  
                                                                     
                  
 

/**
 * Puts rows into the list. A row whose name is already there updates that line, so a list exported,
 * edited in a spreadsheet and imported again isn't doubled. An empty cell changes nothing.
 */
export function importRows(home           , rows            , fallbackNeed        )           {
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const named = head.includes("item");
  const columns = named ? head : PASTED;
  const out           = { added: 0, updated: 0, skipped: 0 };
  const figures = home.figures();
  const known = new Map(home.lines().map((l) => [l.name.toLowerCase(), l]));
  home.together(() => {
    for (const row of rows.slice(named ? 1 : 0)) {
      const at = (name        ) => row[columns.indexOf(name)]?.trim() ?? "";
      const read =    (name        , reader                         )           => {
        const typed = at(name);
        const value = typed ? reader(typed) : null;
        if (typed && value === null) out.skipped += 1;
        return value;
      };
      const name = at("item").slice(0, 200);
      if (!name) continue;
      const kind = (["supply", "equipment"]         ).find((k) => k === at("kind").toLowerCase());
      const perUnit = read("per unit", readNumber);
      let line = known.get(name.toLowerCase());
      if (line) out.updated += 1;
      else {
        const asked = at("need").toLowerCase();
        const need = catalog.needs.find((n) => n.id === asked || n.name.toLowerCase() === asked)?.id ?? fallbackNeed;
        const id = home.addLine(name, need, { kind, unit: at("unit"), perUnit: perUnit ?? undefined });
        const item = catalog.items.find((i) => `cat-${i.id}` === id);
        line = { id, catalogId: item?.id ?? null, kind: item?.kind ?? kind, perUnit: item?.perUnit ?? perUnit ?? 0 }        ;
        known.set(name.toLowerCase(), line);
        out.added += 1;
      }
      const figure = figures[`item.${line.catalogId}.perUnit`]?.value ?? line.perUnit;
      if (perUnit !== null && line.kind !== "equipment" && perUnit !== figure) home.setPerUnit(line, perUnit);
      const stored = read("stored", readNumber);
      const inuse = read("in use", readNumber);
      if (stored !== null && stored !== home.amount(line.id, "stored")) home.countStock(line.id, "stored", stored);
      if (inuse !== null && inuse !== home.amount(line.id, "inuse")) home.countStock(line.id, "inuse", inuse);
      const useBy = read("use by", readDay);
      const cost = read("cost per unit", readNumber);
      const applies = read("applies", (v) => (/^(yes|no)$/i.test(v) ? v.toLowerCase() : null));
      home.edit("line", line.id, {
        ...(at("place") ? { placeId: home.placeNamed(at("place")) } : {}),
        ...(useBy ? { useBy } : {}),
        ...(cost !== null ? { costCents: Math.round(cost * 100) } : {}),
        ...(applies ? { applies: applies === "yes" } : {}),
      });
    }
  });
  return out;
}
