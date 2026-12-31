                                                      
                                     

/** Makes an element. Text always goes in as text, never as HTML. */
export function h                                       (tag   , props        = {}, ...children         )                           {
  const el = document.createElement(tag);
  set(el, props);
  el.append(...children.filter((c)                     => c !== null && c !== false && c !== undefined));
  return el;
}

function set(el         , props       )       {
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) el.addEventListener(name.slice(2), value                 );
    else if (name === "value") (el                    ).value = String(value);
    else el.setAttribute(name === "class" ? "class" : name, value === true ? "" : String(value));
  }
}

export function button(label        , onclick            , kind = "", props        = {})                    {
  return h("button", { type: "button", class: `btn ${kind}`, onclick, ...props }, label);
}

const GLYPHS                                                  = {
  water: ["M12 3C12 3 5.5 10.5 5.5 15a6.5 6.5 0 0 0 13 0C18.5 10.5 12 3 12 3Z"],
  food: ["M6 6.5C6 4.3 18 4.3 18 6.5V17.5C18 19.7 6 19.7 6 17.5Z", "M6 7C6 9.2 18 9.2 18 7"],
  power: ["M13.5 2.5L5.5 13.5H11L10 21.5L18.5 10H13Z"],
  heat: ["M12 3C13 7 17.5 9.5 17.5 14.5a5.5 5.5 0 0 1-11 0C6.5 12 8 10.5 9 9C9.5 11 10.5 11.5 11 11.5C10.5 8.5 11 5.5 12 3Z"],
  health: ["M9 4H15V9H20V15H15V20H9V15H4V9H9Z"],
  sanitation: ["M5 9H19L17.5 20.5H6.5Z", "M7 9C7 2.5 17 2.5 17 9"],
  tools: ["M4.5 4H16.5V9.5H13V20.5H9.5V9.5H4.5Z"],
  pets: ["M3.5 11.5H20.5L18 19.5H6Z", "M9 7.5h6"],
};

/** One shape for each need: solid when the household has it, an outline when it lacks it. */
export function glyph(need        , solid         )                {
  const make = (tag        , props       ) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    set(el, props);
    return el;
  };
  const [body, detail] = GLYPHS[need] ?? GLYPHS.tools ;
  const svg = make("svg", { width: 20, height: 20, viewBox: "0 0 24 24", "aria-hidden": "true", class: "glyph" });
  svg.append(make("path", { d: body, fill: solid ? "currentColor" : "none", stroke: "currentColor" }));
  if (detail) svg.append(make("path", { d: detail, fill: "none", class: solid && need === "food" ? "cut" : "", stroke: "currentColor" }));
  return svg                 ;
}
