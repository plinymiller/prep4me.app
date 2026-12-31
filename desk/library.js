// The Library: the phones' nine reference guides. The server hands them out only with the subscription.
import { explain, libraryFile } from "./api.js";
import { button, h } from "./dom.js";

                 
                                                                                                                                
                                            
 
let manifest                                                   = null;
const KEPT = new Set("A ARTICLE B BLOCKQUOTE BR CAPTION CODE DD DIV DL DT EM FIGCAPTION FIGURE H1 H2 H3 H4 H5 H6 HR I LI OL P PRE SMALL SPAN STRONG SUB SUP TABLE TBODY TD TFOOT TH THEAD TR U UL".split(" "));

/** The guide's own elements, made again one by one, so nothing in a file can run or load anything. */
function copy(from         , into         , pictures                      )       {
  for (const node of from.childNodes) {
    if (node instanceof Text) into.append(node.data);
    if (!(node instanceof Element) || node.classList.contains("pagenum")) continue;
    const source = node.getAttribute("src");
    if (node.tagName === "IMG" && source) {
      const picture = h("img", { alt: node.getAttribute("alt") ?? "", "data-file": source });
      into.append(picture);
      pictures.observe(picture);
    } else if (KEPT.has(node.tagName)) {
      const made = document.createElement(node.tagName);
      if (node.id) made.id = `g-${node.id}`;
      for (const name of ["colspan", "rowspan"]) if (node.hasAttribute(name)) made.setAttribute(name, node.getAttribute(name) );
      const link = node.getAttribute("href");
      if (link?.startsWith("#")) {
        made.setAttribute("href", link);
        made.addEventListener("click", (e) => { e.preventDefault(); document.getElementById(`g-${decodeURIComponent(link.slice(1))}`)?.scrollIntoView(); });
      }
      copy(node, made, pictures);
      into.append(made);
    } else copy(node, into, pictures);
  }
}

/** `open` is a guide's ID, or empty for the shelf. */
export async function showLibrary(main             , open        )                {
  main.append(h("p", {}, "Getting the guides"));
  try {
    manifest ??= (await (await libraryFile("manifest.json")).json())                                ;
    const guide = manifest.guides.find((g) => g.id === open);
    if (guide) await showGuide(main, guide);
    else main.replaceChildren(
      h("h1", {}, "Library"),
      h("p", {}, "Nine reference guides, the same ones as in the app. For use without a network, open them on the phone."),
      ...manifest.categories.map((c) => h("section", {}, h("h2", {}, c),
        h("ul", { class: "plain-rows" }, ...manifest .guides.filter((g) => g.category === c).map((g) => h("li", { class: "guide" },
          h("a", { href: `#library-${g.id}` }, g.title), h("p", {}, g.subtitle), h("p", { class: "small soft" }, `${g.author}, ${g.year}`)))))));
  } catch (e) {
    if (!main.isConnected) return;
    main.replaceChildren(h("h1", {}, "Library"), h("p", {}, explain(e)), button("Try again", () => { main.replaceChildren(); void showLibrary(main, open); }, "solid"));
  }
}

async function showGuide(main             , guide       )                {
  const page = new DOMParser().parseFromString(await (await libraryFile(guide.file.replace(/html$/, "txt"))).text(), "text/html");
  const body = h("article", { class: "reader" });
  const addresses           = [];
  const pictures = new IntersectionObserver((seen) => {
    for (const { isIntersecting, target } of seen) {
      if (!isIntersecting) continue;
      pictures.unobserve(target);
      const img = target                    ;
      libraryFile(img.dataset.file ).then((r) => r.blob()).then((b) => {
        if (!main.isConnected) return;
        addresses.push((img.src = URL.createObjectURL(b)));
      }, () => { img.alt = `${img.alt || "Picture"} (couldn't be shown)`; });
    }
  }, { rootMargin: "800px" });
  copy(page.getElementById("guide-content") ?? page.body, body, pictures);
  const jump = h("select", { class: "input", onchange: () => document.getElementById(`g-${jump.value}`)?.scrollIntoView() },
    h("option", { value: "" }, "Choose a section"), ...guide.sections.map((s) => h("option", { value: s.id }, s.title)));
  const find = h("input", { class: "input", type: "search", placeholder: "Words to find" });
  const found = h("p", { class: "small", role: "status" });
  let hits            = [], at = -1, sought = "";
  main.replaceChildren(
    h("p", {}, h("a", { href: "#library" }, "All guides")), h("h1", {}, guide.title), h("p", {}, `${guide.author}, ${guide.year}`), h("p", { class: "marker" }, guide.safetyNote),
    h("form", { class: "inline tools", onsubmit: (e       ) => {
      e.preventDefault();
      const want = find.value.trim().toLowerCase();
      if (want !== sought) {
        sought = want;
        at = -1;
        hits = want ? [...body.querySelectorAll("p, li, h1, h2, h3, h4, h5, td, pre, figcaption")].filter((el) => !el.querySelector("p, li, td") && el.textContent .toLowerCase().includes(want)) : [];
      }
      body.querySelector(".hit")?.classList.remove("hit");
      if (!hits.length) return void (found.textContent = want ? "Nothing found." : "");
      at = (at + 1) % hits.length;
      hits[at] .classList.add("hit");
      hits[at] .scrollIntoView({ block: "center" });
      found.textContent = `${at + 1} of ${hits.length}`;
    } }, guide.sections.length > 0 && h("label", {}, h("span", { class: "hidden" }, "Section"), jump), h("label", {}, h("span", { class: "hidden" }, "Find in this guide"), find), h("button", { type: "submit", class: "btn" }, "Find next"), found),
    body);
  // The pictures' memory is given back once the page is left.
  addEventListener("hashchange", () => { pictures.disconnect(); addresses.forEach((a) => URL.revokeObjectURL(a)); }, { once: true });
}
