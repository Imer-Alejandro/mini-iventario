import { app, BrowserWindow, dialog, Menu, nativeImage, Notification, Tray } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const electronDirectory = path.dirname(fileURLToPath(import.meta.url));
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  let mainWindow;
  let applicationUrl;
  let tray;
  let hasTray = false;
  let isQuitRequested = false;
  let backgroundNoticeShown = false;

  app.setName("Mini Inventario");
  const configuredDataDirectory = process.env.MINI_INVENTARIO_DATA_DIR;
  const userDataDirectory = configuredDataDirectory
    ? path.resolve(configuredDataDirectory)
    : path.join(app.getPath("appData"), "Mini Inventario");
  app.setPath("userData", userDataDirectory);

  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(startApplication);
  app.on("before-quit", () => {
    isQuitRequested = true;
  });
  app.on("activate", () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  async function startApplication() {
    try {
      const serverRoot = getServerRoot();
      const dataDirectory = app.getPath("userData");
      fs.mkdirSync(dataDirectory, { recursive: true });

      const databasePath = path.join(dataDirectory, "mini-inventario.db").replace(/\\/g, "/");
      const runtimeEnv = {
        ...process.env,
        NODE_ENV: "production",
        MINI_INVENTARIO_DATA_DIR: dataDirectory,
        DATABASE_URL: `file:${databasePath}`,
      };
      applyBundledPrismaEngines(serverRoot, runtimeEnv);

      await initializeDatabase(serverRoot, runtimeEnv, !fs.existsSync(databasePath));

      const port = await getAvailablePort();
      process.env.NODE_ENV = "production";
      process.env.MINI_INVENTARIO_DATA_DIR = dataDirectory;
      process.env.DATABASE_URL = runtimeEnv.DATABASE_URL;
      process.env.PRISMA_QUERY_ENGINE_BINARY = runtimeEnv.PRISMA_QUERY_ENGINE_BINARY;
      process.env.PRISMA_SCHEMA_ENGINE_BINARY = runtimeEnv.PRISMA_SCHEMA_ENGINE_BINARY;
      process.env.PORT = String(port);
      process.env.HOSTNAME = "127.0.0.1";

      console.info(`Iniciando servidor local en 127.0.0.1:${port}`);
      await import(pathToFileURL(path.join(serverRoot, "server.js")).href);
      console.info("Servidor Next inicializado; esperando la API local.");
      applicationUrl = `http://localhost:${port}`;
      await waitForServer(`${applicationUrl}/api/auth/status`);
      console.info(`Mini Inventario local en ${applicationUrl}`);
      await createMainWindow();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("No se pudo iniciar Mini Inventario:", error);
      dialog.showErrorBox(
        "No se pudo iniciar Mini Inventario",
        `La aplicación no pudo preparar la base local o iniciar su servidor.\n\n${message}`,
      );
      app.quit();
    }
  }

  function getServerRoot() {
    return app.isPackaged
      ? path.join(process.resourcesPath, "standalone")
      : path.join(electronDirectory, "..", ".next", "standalone");
  }

  function resolveLinuxBinaryTarget() {
    if (process.platform !== "linux") return null;
    const ssl3Paths = [
      "/lib/x86_64-linux-gnu/libssl.so.3",
      "/usr/lib/x86_64-linux-gnu/libssl.so.3",
      "/lib/aarch64-linux-gnu/libssl.so.3",
      "/usr/lib/aarch64-linux-gnu/libssl.so.3",
    ];
    if (ssl3Paths.some((candidate) => fs.existsSync(candidate))) return "debian-openssl-3.0.x";
    return "debian-openssl-1.1.x";
  }

  function ensureWritableEngine(sourcePath, runtimeEnginesDirectory) {
    if (!fs.existsSync(sourcePath)) return null;
    fs.mkdirSync(runtimeEnginesDirectory, { recursive: true });
    const destinationPath = path.join(runtimeEnginesDirectory, path.basename(sourcePath));
    try {
      const sourceStats = fs.statSync(sourcePath);
      const destinationStats = fs.existsSync(destinationPath) ? fs.statSync(destinationPath) : null;
      if (!destinationStats || destinationStats.size !== sourceStats.size) {
        fs.copyFileSync(sourcePath, destinationPath);
      }
    } catch {
      fs.copyFileSync(sourcePath, destinationPath);
    }
    try {
      fs.chmodSync(destinationPath, 0o755);
    } catch {
      // En Windows no aplica; en Linux el motor debe ser ejecutable.
    }
    return destinationPath;
  }

  function findBundledEngine(serverRoot, fileName) {
    const candidates = [
      path.join(serverRoot, "node_modules", "@prisma", "engines", fileName),
      path.join(serverRoot, "node_modules", ".prisma", "client", fileName),
      path.join(serverRoot, "node_modules", "prisma", fileName),
    ];
    return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
  }

  function applyBundledPrismaEngines(serverRoot, runtimeEnv) {
    const runtimeEnginesDirectory = path.join(
      runtimeEnv.MINI_INVENTARIO_DATA_DIR ?? app.getPath("userData"),
      "runtime-engines",
    );
    const preferredTarget = resolveLinuxBinaryTarget();
    const targets = preferredTarget
      ? [preferredTarget, ...["debian-openssl-3.0.x", "debian-openssl-1.1.x"].filter((t) => t !== preferredTarget)]
      : ["debian-openssl-3.0.x", "debian-openssl-1.1.x"];

    for (const binaryTarget of targets) {
      const schemaSource = findBundledEngine(serverRoot, `schema-engine-${binaryTarget}`);
      const querySource = findBundledEngine(serverRoot, `query-engine-${binaryTarget}`);
      if (!schemaSource || !querySource) continue;

      // Copiar a un directorio escribible del usuario evita que Prisma intente
      // descargar o escribir motores dentro de /opt/... en Linux.
      const schemaEnginePath = ensureWritableEngine(schemaSource, runtimeEnginesDirectory);
      const queryEnginePath = ensureWritableEngine(querySource, runtimeEnginesDirectory);
      if (!schemaEnginePath || !queryEnginePath) continue;

      runtimeEnv.PRISMA_SCHEMA_ENGINE_BINARY = schemaEnginePath;
      runtimeEnv.PRISMA_QUERY_ENGINE_BINARY = queryEnginePath;
      console.info(`Motores Prisma locales configurados para ${binaryTarget}.`);
      return;
    }

    console.warn("No se encontraron motores Prisma empaquetados para Linux; se usará la resolución predeterminada.");
  }

  function initializeDatabase(serverRoot, runtimeEnv, seedInitialData) {
    const schemaPath = path.join(serverRoot, "prisma", "schema.prisma");
    const prismaCli = path.join(serverRoot, "node_modules", "prisma", "build", "index.js");
    const tsxCli = path.join(serverRoot, "node_modules", "tsx", "dist", "cli.mjs");

    console.info("Aplicando migraciones SQLite locales.");
    return runNodeScript(
      prismaCli,
      ["migrate", "deploy", "--schema", schemaPath],
      serverRoot,
      runtimeEnv,
    )
      .then(() => {
        if (!seedInitialData) {
          console.info("Se conserva la base local existente sin volver a sembrar datos.");
          return;
        }
        console.info("Sembrando datos iniciales locales.");
        return runNodeScript(tsxCli, [path.join(serverRoot, "prisma", "seed.ts")], serverRoot, runtimeEnv);
      })
      .then(() => console.info("Base local preparada."));
  }

  function runNodeScript(scriptPath, args, cwd, runtimeEnv) {
    return new Promise((resolve, reject) => {
      const bootstrap = getNodeBootstrap(scriptPath);
      const commandDirectory = path.join(runtimeEnv.MINI_INVENTARIO_DATA_DIR ?? cwd, ".runtime");
      fs.mkdirSync(commandDirectory, { recursive: true });
      const child = spawn(process.execPath, ["-e", bootstrap, ...args], {
        cwd: commandDirectory,
        env: { ...runtimeEnv, ELECTRON_RUN_AS_NODE: "1" },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });

      let output = "";
      child.stdout.on("data", (chunk) => {
        output += chunk.toString();
        process.stdout.write(chunk);
      });
      child.stderr.on("data", (chunk) => {
        output += chunk.toString();
        process.stderr.write(chunk);
      });
      child.once("spawn", () => console.info(`Proceso de base iniciado: ${path.basename(scriptPath)} (PID ${child.pid}).`));
      child.once("error", (error) => {
        reject(error);
      });
      child.once("close", (code, signal) => {
        console.info(`Proceso de base finalizado: ${path.basename(scriptPath)} (código ${code}).`);
        if (code === 0) {
          resolve();
          return;
        }
        const status = signal ? `señal ${signal}` : `código ${code}`;
        const details = output.trim();
        reject(
          new Error(
            details
              ? `${details}\nPreparación de base falló (${status}).`
              : `Preparación de base falló (${status}).`,
          ),
        );
      });
    });
  }

  function getNodeBootstrap(scriptPath) {
    const encodedPath = JSON.stringify(scriptPath);
    if (path.extname(scriptPath) === ".mjs") {
      return [
        "const { pathToFileURL } = require('node:url');",
        `const scriptPath = ${encodedPath};`,
        "process.argv.splice(1, 0, scriptPath);",
        "import(pathToFileURL(scriptPath).href).catch((error) => { console.error(error); process.exitCode = 1; });",
      ].join("");
    }

    return [
      "const Module = require('node:module');",
      `const scriptPath = ${encodedPath};`,
      "process.argv.splice(1, 0, scriptPath);",
      "Module._load(scriptPath, null, true);",
    ].join("");
  }

  function getAvailablePort() {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (!address || typeof address === "string") {
          server.close();
          reject(new Error("No se pudo reservar un puerto local para el servidor."));
          return;
        }
        server.close((error) => {
          if (error) reject(error);
          else resolve(address.port);
        });
      });
    });
  }

  async function waitForServer(url) {
    const deadline = Date.now() + 30_000;
    let lastError;

    while (Date.now() < deadline) {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`El servidor local respondió con HTTP ${response.status}.`);
        return;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }

    throw new Error(`El servidor local no respondió a tiempo: ${lastError instanceof Error ? lastError.message : url}`);
  }

  async function createMainWindow() {
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 920,
      minWidth: 1024,
      minHeight: 700,
      icon: getWindowIconPath(),
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    mainWindow.on("close", (event) => {
      if (isQuitRequested) return;
      // Si el entorno Linux no permite crear la bandeja, cerrar la ventana
      // debe terminar la app en vez de dejarla oculta sin forma de salir.
      if (!hasTray) {
        app.quit();
        return;
      }
      event.preventDefault();
      mainWindow.hide();
      if (!backgroundNoticeShown && Notification.isSupported()) {
        new Notification({
          title: "Mini Inventario sigue activo",
          body: "La ventana se ocultó; el monitoreo continúa. Usa el menú de la bandeja para salir.",
        }).show();
        backgroundNoticeShown = true;
      }
    });

    mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    mainWindow.webContents.on("will-navigate", (event, url) => {
      if (new URL(url).origin !== applicationUrl) event.preventDefault();
    });

    await mainWindow.loadURL(applicationUrl);
    try {
      createTray();
    } catch (error) {
      console.warn("No se pudo crear el icono de bandeja; la app seguirá sin él:", error);
    }
  }

  function getWindowIconPath() {
    const isWindows = process.platform === "win32";
    if (app.isPackaged) {
      return path.join(process.resourcesPath, isWindows ? "tray-icon.ico" : "tray-icon.png");
    }
    return path.join(
      electronDirectory,
      "..",
      "public",
      isWindows ? "iconoEscritorio.ico" : "iconoLinux.png",
    );
  }

  function createTray() {
    const iconPath = getWindowIconPath();
    const icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) throw new Error(`No se pudo cargar el icono de la bandeja: ${iconPath}`);

    tray = new Tray(icon);
    hasTray = true;
    tray.setToolTip("Mini Inventario — monitoreo activo");
    tray.setContextMenu(Menu.buildFromTemplate([
      {
        label: "Abrir Mini Inventario",
        click: () => {
          if (!mainWindow) return;
          mainWindow.show();
          mainWindow.focus();
        },
      },
      { type: "separator" },
      {
        label: "Salir de Mini Inventario",
        click: () => {
          isQuitRequested = true;
          app.quit();
        },
      },
    ]));
    tray.on("double-click", () => {
      if (!mainWindow) return;
      mainWindow.show();
      mainWindow.focus();
    });
  }
}
