// Prints HTML files to PDF with Electron's built-in printer, so no other PDF software is needed.
// Usage (run by build-docs.mjs): electron render-pdf.cjs <jobs.json>   where jobs.json is [{ "html": "...", "pdf": "..." }]
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const jobsFile = process.argv[2];
const jobs = JSON.parse(fs.readFileSync(jobsFile, "utf8"));
app.disableHardwareAcceleration();
app.setPath("userData", path.join(os.tmpdir(), "flint-pdf-" + process.pid));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1000, height: 1400 });
  for (const job of jobs) {
    try {
      await win.loadFile(job.html);
      // Wait for every image (diagrams and screenshots) so none is missing from the PDF.
      await win.webContents.executeJavaScript(`Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))])`);
      const pdf = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, generateDocumentOutline: true, generateTaggedPDF: true });
      fs.writeFileSync(job.pdf, pdf);
    } catch (e) {
      fs.writeFileSync(job.pdf + ".error.txt", String(e && e.stack ? e.stack : e));
    }
  }
  fs.writeFileSync(jobsFile + ".done", "ok");
  app.quit();
});
