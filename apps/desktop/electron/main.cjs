// Electron main process. It owns the window, the Next.js server process, folder picking and encrypted key storage.
const { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } = require("electron");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const DEV_URL = process.env.FLINT_DEV_URL; // set by `npm run dev:electron`: Next runs separately with hot reload
const token = randomBytes(24).toString("hex");
const keysFile = () => path.join(app.getPath("userData"), "keys.json");

let server; // child process running the production Next server
let origin; // http://127.0.0.1:<port>
let win;

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => win && (win.isMinimized() && win.restore(), win.focus()));

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function startServer() {
  if (DEV_URL) return DEV_URL;
  const dir = path.join(__dirname, "..", ".next", "standalone", "apps", "desktop");
  const entry = path.join(dir, "server.js");
  if (!fs.existsSync(entry)) throw new Error("The app is not built yet. Run `npm run build:app` first.");
  const port = await freePort();
  server = spawn(process.execPath, [entry], {
    cwd: dir,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", PORT: String(port), HOSTNAME: "127.0.0.1", NODE_ENV: "production", FLINT_INTERNAL_TOKEN: token, FLINT_DATA_DIR: app.getPath("userData") },
    stdio: "ignore",
    windowsHide: true,
  });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url + "/api/sessions", { headers: { cookie: `flint_token=${token}` } })).ok) return url;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("The Flint server did not start.");
}

/** Calls the server as the main process: it holds the launch token, the page does not. */
const callServer = (route, body) =>
  fetch(origin + route, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `flint_token=${token}`, "x-flint-token": token },
    body: JSON.stringify(body ?? {}),
  });

function readKeys() {
  try {
    return JSON.parse(fs.readFileSync(keysFile(), "utf8"));
  } catch {
    return {};
  }
}

async function pushStoredKeys() {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
  for (const [provider, enc] of Object.entries(readKeys())) {
    try {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(enc, "base64"));
      await callServer("/api/settings/keys", { provider, key: result });
    } catch {
      // a key that cannot be decrypted (for example after a Windows account change) is skipped
    }
  }
}

ipcMain.handle("flint:pick-folder", async (event) => {
  const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties: ["openDirectory"], title: "Choose the project folder" });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle("flint:save-key", async (_e, provider, key) => {
  if ((provider !== "anthropic" && provider !== "openai") || typeof key !== "string" || !key.trim()) return false;
  // Never fall back to storing a key in plain text.
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
  const keys = readKeys();
  keys[provider] = (await safeStorage.encryptStringAsync(key.trim())).toString("base64");
  fs.mkdirSync(path.dirname(keysFile()), { recursive: true });
  fs.writeFileSync(keysFile(), JSON.stringify(keys), { mode: 0o600 });
  return (await callServer("/api/settings/keys", { provider, key: key.trim() })).ok;
});

async function createWindow() {
  origin = await startServer();
  if (!DEV_URL) {
    // Only this window carries the cookie, so a web page in a browser cannot call the local API.
    await session.defaultSession.cookies.set({ url: origin, name: "flint_token", value: token, httpOnly: true, sameSite: "strict" });
  }
  await pushStoredKeys();

  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: "#14151a",
    autoHideMenuBar: true,
    title: "Flint",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });

  // The window may only show the app. Links to the web open in the user's browser, and nothing else navigates.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (new URL(url).origin !== new URL(origin).origin) e.preventDefault();
  });

  await win.loadURL(origin);
}

app.whenReady().then(() => createWindow().catch((e) => {
  dialog.showErrorBox("Flint could not start", String(e.message ?? e));
  app.quit();
}));

app.on("window-all-closed", () => app.quit());

let closing = false;
app.on("before-quit", (e) => {
  if (closing || !origin) return;
  // Let the server stop the agent processes it started (OpenCode servers) before it is killed.
  closing = true;
  e.preventDefault();
  Promise.race([callServer("/api/shutdown").catch(() => {}), new Promise((r) => setTimeout(r, 3000))]).finally(() => {
    server?.kill();
    app.quit();
  });
});
