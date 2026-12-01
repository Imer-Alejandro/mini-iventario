import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { t as listArchive } from "tar";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const debPath = path.join(projectRoot, "release-desktop", "KortaBusiness-0.1.0-amd64.deb");
const temporaryRoot = path.join(projectRoot, "release-desktop", ".deb-verify");

const deb = readFileSync(debPath);
if (deb.subarray(0, 8).toString("ascii") !== "!<arch>\n") {
  throw new Error("El archivo no es un paquete ar/deb válido.");
}

const members = new Map();
let offset = 8;
while (offset + 60 <= deb.length) {
  const header = deb.subarray(offset, offset + 60);
  const name = header.toString("ascii", 0, 16).trim().replace(/\/$/, "");
  const size = Number.parseInt(header.toString("ascii", 48, 58).trim(), 10);
  const start = offset + 60;
  members.set(name, deb.subarray(start, start + size));
  offset = start + size + (size % 2);
}

for (const required of ["debian-binary", "control.tar.gz", "data.tar.gz"]) {
  if (!members.has(required)) throw new Error(`Falta el miembro ${required} en el .deb.`);
}

if (members.get("debian-binary").toString("ascii") !== "2.0\n") {
  throw new Error("debian-binary no contiene 2.0.");
}

mkdirSync(temporaryRoot, { recursive: true });
try {
  const entries = {};
  for (const name of ["control.tar.gz", "data.tar.gz"]) {
    const archivePath = path.join(temporaryRoot, name);
    writeFileSync(archivePath, members.get(name));
    const paths = [];
    await listArchive({ file: archivePath, gzip: true, onReadEntry: (entry) => paths.push(entry.path) });
    entries[name] = paths;
  }

  const requiredControl = ["control", "postinst"];
  const requiredData = [
    "./opt/KortaBusiness/mini-inventario",
    "./opt/KortaBusiness/chrome-sandbox",
    "./opt/KortaBusiness/resources/app.asar",
    "./opt/KortaBusiness/resources/standalone/node_modules/.prisma/client/query-engine-debian-openssl-3.0.x",
    "./opt/KortaBusiness/resources/standalone/node_modules/@prisma/engines/schema-engine-debian-openssl-3.0.x",
    "./usr/bin/kortabusiness",
    "./usr/share/applications/com.kortabusiness.miniinventario.desktop",
    "./usr/share/icons/hicolor/512x512/apps/kortabusiness.png",
  ];

  for (const required of requiredControl) {
    if (!entries["control.tar.gz"].includes(required) && !entries["control.tar.gz"].includes(`./${required}`)) {
      throw new Error(`Falta ${required} en control.tar.gz.`);
    }
  }

  for (const required of requiredData) {
    if (!entries["data.tar.gz"].includes(required)) {
      throw new Error(`Falta ${required} en data.tar.gz.`);
    }
  }

  console.log("Paquete Debian válido.");
  console.log(`Miembros ar: ${[...members.keys()].join(", ")}`);
  console.log(`Entradas data.tar.gz: ${entries["data.tar.gz"].length}`);
} finally {
  rmSync(temporaryRoot, { recursive: true, force: true });
}
