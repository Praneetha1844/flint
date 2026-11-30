// Builds the PDFs in docs/pdf from the Markdown in docs/.
//   node tools/build-docs.mjs
// It renders Markdown to HTML (markdown-it), prints each document to PDF with Electron, and for the thesis
// reads the PDF back to find the page of every heading so the table of contents can show page numbers.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import MarkdownIt from "markdown-it";

const root = path.resolve(import.meta.dirname, "..");
const docs = path.join(root, "docs");
const outDir = path.join(docs, "pdf");
const css = readFileSync(path.join(root, "tools", "print.css"), "utf8");
const require = createRequire(import.meta.url);
const electron = require("electron"); // the path to the Electron binary

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const norm = (s) => s.replace(/\s+/g, "").toLowerCase();

// ───────────── Markdown → HTML, collecting headings and figure captions ─────────────
function render(markdown) {
  const md = new MarkdownIt({ html: true, linkify: false, typographer: false });
  const headings = [];
  const figures = [];
  const seen = new Map();
  const slug = (t) => {
    const base = t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
  md.core.ruler.push("collect", (state) => {
    const t = state.tokens;
    for (let i = 0; i < t.length; i++) {
      if (t[i].type === "heading_open") {
        const level = Number(t[i].tag.slice(1));
        const text = t[i + 1].children?.map((c) => c.content).join("") ?? "";
        const id = slug(text);
        t[i].attrSet("id", id);
        headings.push({ level, text, id });
      }
    }
  });
  let html = md.render(markdown);
  // A paragraph holding only an image becomes a figure with a caption.
  html = html.replace(/<p><img src="([^"]+)" alt="([^"]*)"[^>]*><\/p>/g, (_, src, alt) => {
    if (/^Figure \d/.test(alt)) figures.push({ text: alt, id: `fig-${figures.length + 1}` });
    const id = /^Figure \d/.test(alt) ? ` id="fig-${figures.length}"` : "";
    return `<figure${id}><img src="${src}" alt="${esc(alt)}"><figcaption>${esc(alt)}</figcaption></figure>`;
  });
  return { html, headings, figures };
}

function tocHtml(headings, pages, maxLevel = 2) {
  return headings
    .filter((h) => h.level <= maxLevel)
    .map((h) => `<div class="toc-row l${h.level}"><a href="#${h.id}">${esc(h.text)}</a><span class="dots"></span><span class="pg">${pages?.get(h.id) ?? ""}</span></div>`)
    .join("\n");
}
const lofHtml = (figs, pages) =>
  figs.map((f) => `<div class="toc-row"><a href="#${f.id}">${esc(f.text)}</a><span class="dots"></span><span class="pg">${pages?.get(f.id) ?? ""}</span></div>`).join("\n");

const read = (rel) => readFileSync(path.join(docs, rel), "utf8");

// ───────────── Document definitions ─────────────
function thesisSources() {
  const dir = path.join(docs, "thesis");
  const chapters = readdirSync(dir).filter((f) => /^0[1-9]-.*\.md$/.test(f)).sort();
  const front = read("thesis/00-front-matter.md");
  const body = chapters.map((f) => read(`thesis/${f}`));
  // Appendices A and B come from the single-source reference document.
  const ref = read("reference.md").split(/^## /m).slice(1);
  const section = (name) => ref.find((s) => s.startsWith(name))?.replace(/^[^\n]*\n/, "") ?? "";
  const appendixAB = `# Appendix A. Event schema\n\n${section("Event schema")}\n# Appendix B. HTTP API\n\n${section("HTTP API")}\n`;
  const refs = read("thesis/10-references.md");
  const apps = read("thesis/11-appendices.md");
  return { front, main: [...body, refs, appendixAB, apps].join("\n\n") };
}

const DOCS = [
  {
    name: "Flint-Thesis",
    kind: "thesis",
    baseDir: path.join(docs, "thesis"),
  },
  {
    name: "Flint-User-Guide",
    kind: "guide",
    baseDir: docs,
    kicker: "User guide",
    title: "Flint",
    sub: "Run coding agents on your own projects, and stay in control of what they do.",
    sources: ["user-guide.md"],
  },
  {
    name: "Flint-Architecture-and-Security",
    kind: "guide",
    baseDir: docs,
    kicker: "Architecture and security",
    title: "Flint",
    sub: "How it is built, why, and what it protects.",
    sources: ["architecture.md", "security.md"],
  },
];

function pageHtml(title, body, baseDir) {
  const base = pathToFileURL(baseDir + path.sep).href;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><base href="${base}"><style>${css}</style></head><body>${body}</body></html>`;
}

function buildHtml(spec, pages) {
  if (spec.kind === "thesis") {
    const { front, main } = thesisSources();
    const f = render(front);
    const m = render(main);
    const toc = `<h2 class="toc-title">Contents</h2><div class="toc">${tocHtml(m.headings, pages)}</div>` +
      `<h2 class="toc-title" style="margin-top:22pt">List of figures</h2><div class="toc lof">${lofHtml(m.figures, pages)}</div><span class="marker">ENDOFCONTENTS</span><div class="pagebreak"></div>`;
    return { html: pageHtml("Flint: An Agentic Coding Harness for the Desktop", f.html + toc + m.html, spec.baseDir), headings: m.headings, figures: m.figures };
  }
  const parts = spec.sources.map((s) => read(s).replace(/^# .*\n/, (h) => h)); // keep each document's own title as a chapter heading
  const r = render(parts.join("\n\n"));
  const header = `<div class="docheader"><div class="kicker">${esc(spec.kicker)}</div><div class="title">${esc(spec.title)}</div><div class="sub">${esc(spec.sub)}</div></div>`;
  return { html: pageHtml(spec.title, header + r.html, spec.baseDir), headings: r.headings, figures: r.figures };
}

// ───────────── Printing ─────────────
function printAll(jobs) {
  const tmp = mkdtempSync(path.join(tmpdir(), "flint-docs-"));
  const list = jobs.map((j, i) => {
    const html = path.join(tmp, `${i}.html`);
    writeFileSync(html, j.html);
    return { html, pdf: j.pdf };
  });
  const jobsFile = path.join(tmp, "jobs.json");
  writeFileSync(jobsFile, JSON.stringify(list));
  return new Promise((resolve, reject) => {
    const child = spawn(electron, [path.join(root, "tools", "render-pdf.cjs"), jobsFile], { stdio: "ignore", windowsHide: true });
    child.on("error", reject);
    child.on("exit", () => {
      const failed = list.filter((j) => existsSync(j.pdf + ".error.txt"));
      if (failed.length) return reject(new Error(readFileSync(failed[0].pdf + ".error.txt", "utf8")));
      rmSync(tmp, { recursive: true, force: true });
      resolve();
    });
  });
}

// ───────────── Page numbers from the first pass ─────────────
async function pageTexts(pdfPath) {
  const pdfjs = await import(pathToFileURL(path.join(root, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.mjs")).href);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(pdfPath)), useSystemFonts: true, isEvalSupported: false }).promise;
  const texts = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    texts.push(norm(content.items.map((i) => i.str).join(" ")));
  }
  return texts;
}

function findPages(texts, items) {
  // Start after the page that holds the end-of-contents marker, so contents lines never match themselves.
  const marker = texts.findIndex((t) => t.includes("endofcontents"));
  let from = marker + 1;
  const pages = new Map();
  for (const it of items) {
    const needle = norm(it.text);
    let i = from;
    while (i < texts.length && !texts[i].includes(needle)) i++;
    if (i < texts.length) {
      pages.set(it.id, i + 1);
      from = Math.max(from, i); // headings are in reading order
    }
  }
  return pages;
}

mkdirSync(outDir, { recursive: true });
const only = process.argv[2];
for (const spec of DOCS.filter((d) => !only || d.name.toLowerCase().includes(only.toLowerCase()))) {
  const pdf = path.join(outDir, `${spec.name}.pdf`);
  process.stdout.write(`${spec.name}: `);
  let built = buildHtml(spec, null);
  await printAll([{ html: built.html, pdf }]);
  if (spec.kind === "thesis") {
    const texts = await pageTexts(pdf);
    const items = [...built.headings.filter((h) => h.level <= 2), ...built.figures].sort(() => 0);
    // Order matters for the forward search: headings and figures interleave in the document, so search each list in turn.
    const hp = findPages(texts, built.headings.filter((h) => h.level <= 2));
    const fp = findPages(texts, built.figures);
    const pages = new Map([...hp, ...fp]);
    built = buildHtml(spec, pages);
    await printAll([{ html: built.html, pdf }]);
    const missing = items.filter((i) => !pages.has(i.id)).length;
    const total = (await pageTexts(pdf)).length;
    console.log(`${total} pages, ${pages.size} entries numbered${missing ? `, ${missing} not found` : ""}`);
  } else {
    console.log("done");
  }
}
