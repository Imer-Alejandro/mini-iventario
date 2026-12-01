import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { c as createArchive } from "tar";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8"));
const version = packageJson.version;
const unpackedRoot = path.join(projectRoot, "release-desktop", "linux-unpacked");
const buildRoot = path.join(projectRoot, "release-desktop", ".deb-build");
const stagingRoot = path.join(buildRoot, "data");
const controlRoot = path.join(buildRoot, "control");
const outputPath = path.join(projectRoot, "release-desktop", `KortaBusiness-${version}-amd64.deb`);

if (!statSync(unpackedRoot, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error("No existe release-desktop/linux-unpacked. Ejecuta electron-builder --linux --dir primero.");
}

rmSync(buildRoot, { recursive: true, force: true });
mkdirSync(path.join(stagingRoot, "opt", "KortaBusiness"), { recursive: true });
mkdirSync(path.join(stagingRoot, "usr", "bin"), { recursive: true });
mkdirSync(path.join(stagingRoot, "usr", "share", "applications"), { recursive: true });
mkdirSync(path.join(stagingRoot, "usr", "share", "icons", "hicolor", "512x512", "apps"), { recursive: true });
mkdirSync(controlRoot, { recursive: true });

cpSync(unpackedRoot, path.join(stagingRoot, "opt", "KortaBusiness"), { recursive: true });
cpSync(
  path.join(projectRoot, "public", "iconoLinux.png"),
  path.join(stagingRoot, "usr", "share", "icons", "hicolor", "512x512", "apps", "kortabusiness.png"),
);

writeFileSync(
  path.join(stagingRoot, "usr", "bin", "kortabusiness"),
  ['#!/bin/sh', 'exec "/opt/KortaBusiness/mini-inventario" "$@"', ""].join("\n"),
);

writeFileSync(
  path.join(stagingRoot, "usr", "share", "applications", "com.kortabusiness.miniinventario.desktop"),
  [
    "[Desktop Entry]",
    "Name=KortaBusiness",
    "Comment=Control de inventario, ventas y caja en un solo equipo",
    "Exec=/usr/bin/kortabusiness",
    "Icon=kortabusiness",
    "Terminal=false",
    "Type=Application",
    "Categories=Utility;Office;",
    "StartupWMClass=Mini Inventario",
    "",
  ].join("\n"),
);

function directorySize(directory) {
  let total = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) total += directorySize(target);
    else total += statSync(target).size;
  }
  return total;
}

const installedSize = Math.ceil(directorySize(stagingRoot) / 1024);
const depends = packageJson.build.deb.depends.join(", ");
const recommends = packageJson.build.deb.recommends.join(", ");

writeFileSync(
  path.join(controlRoot, "control"),
  [
    "Package: kortabusiness",
    `Version: ${version}`,
    "Section: utils",
    "Priority: optional",
    "Architecture: amd64",
    `Installed-Size: ${installedSize}`,
    `Depends: ${depends}`,
    `Recommends: ${recommends}`,
    "Maintainer: Korta Business <soporte@kortabusiness.com>",
    "Description: Control de inventario, ventas y caja en un solo equipo",
    " Aplicación local de inventario, POS y arqueo de caja con SQLite embebido.",
    "",
  ].join("\n"),
);

writeFileSync(
  path.join(controlRoot, "postinst"),
  [
    "#!/bin/sh",
    "set -e",
    "",
    "SANDBOX=/opt/KortaBusiness/chrome-sandbox",
    'if [ -f "$SANDBOX" ]; then',
    '  chown root:root "$SANDBOX"',
    "  chmod 4755 \"$SANDBOX\"",
    "fi",
    "",
    "exit 0",
    "",
  ].join("\n"),
);

function isExecutable(archivePath) {
  return (
    archivePath === "./usr/bin/kortabusiness" ||
    archivePath === "./opt/KortaBusiness/mini-inventario" ||
    archivePath === "./opt/KortaBusiness/chrome-sandbox" ||
    archivePath === "./opt/KortaBusiness/chrome_crashpad_handler" ||
    archivePath.includes("query-engine-debian-openssl") ||
    archivePath.includes("schema-engine-debian-openssl") ||
    /\/@esbuild\/[^/]+\/bin\/esbuild$/.test(archivePath) ||
    archivePath === "./opt/KortaBusiness/resources/standalone/node_modules/esbuild/bin/esbuild"
  );
}

await createArchive(
  {
    cwd: stagingRoot,
    file: path.join(buildRoot, "data.tar.gz"),
    gzip: true,
    portable: true,
    noMtime: true,
    onWriteEntry(entry) {
      const archivePath = entry.path.replace(/\\/g, "/");
      if (isExecutable(archivePath)) entry.stat.mode = 0o755;
    },
  },
  ["."],
);

await createArchive(
  {
    cwd: controlRoot,
    file: path.join(buildRoot, "control.tar.gz"),
    gzip: true,
    portable: true,
    noMtime: true,
    onWriteEntry(entry) {
      if (entry.path === "postinst" || entry.path === "./postinst") entry.stat.mode = 0o755;
    },
  },
  ["control", "postinst"],
);

function arHeader(name, size) {
  const header = Buffer.alloc(60, 0x20);
  header.write(`${name}/`, 0, 16, "ascii");
  header.write("0", 16, 12, "ascii");
  header.write("0", 28, 6, "ascii");
  header.write("0", 34, 6, "ascii");
  header.write("100644", 40, 8, "ascii");
  header.write(String(size), 48, 10, "ascii");
  header.write("`\n", 58, 2, "ascii");
  return header;
}

function arMember(name, content) {
  const header = arHeader(name, content.length);
  const padding = content.length % 2 === 0 ? Buffer.alloc(0) : Buffer.from("\n");
  return Buffer.concat([header, content, padding]);
}

const debianBinary = Buffer.from("2.0\n", "ascii");
const controlArchive = readFileSync(path.join(buildRoot, "control.tar.gz"));
const dataArchive = readFileSync(path.join(buildRoot, "data.tar.gz"));

writeFileSync(
  outputPath,
  Buffer.concat([
    Buffer.from("!<arch>\n", "ascii"),
    arMember("debian-binary", debianBinary),
    arMember("control.tar.gz", controlArchive),
    arMember("data.tar.gz", dataArchive),
  ]),
);

rmSync(buildRoot, { recursive: true, force: true });
console.log(`Paquete Debian generado: ${outputPath}`);
