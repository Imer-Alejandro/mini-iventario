import { spawnSync } from "node:child_process";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { download } = require("@prisma/fetch-engine");

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schemaPath = path.join(projectRoot, "prisma", "schema.prisma");
const temporarySchemaPath = path.join(projectRoot, "prisma", "schema.linux-build.prisma");
const binaryTargets = ["debian-openssl-1.1.x", "debian-openssl-3.0.x"];
const enginesVersion = require("@prisma/engines-version/package.json").prisma.enginesVersion;

const originalSchema = readFileSync(schemaPath, "utf8");
const linuxSchema = originalSchema.replace(
  /binaryTargets\s*=\s*\[[^\]]*\]/,
  `binaryTargets = [${binaryTargets.map((target) => `"${target}"`).join(", ")}]`,
);

if (!linuxSchema.includes("debian-openssl-3.0.x")) {
  throw new Error("No se pudo configurar binaryTargets de Linux en prisma/schema.prisma.");
}

writeFileSync(temporarySchemaPath, linuxSchema);

try {
  const prismaCli = path.join(projectRoot, "node_modules", "prisma", "build", "index.js");
  const generated = spawnSync(process.execPath, [prismaCli, "generate", "--schema", temporarySchemaPath], {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
  });
  if (generated.status !== 0) {
    throw new Error(`Prisma generate falló con código ${generated.status}.`);
  }

  console.log("Descargando motores SQLite para Debian/ChromeOS...");
  const paths = await download({
    binaries: {
      "query-engine": path.join(projectRoot, "node_modules", ".prisma", "client"),
      "schema-engine": path.join(projectRoot, "node_modules", "@prisma", "engines"),
    },
    binaryTargets,
    version: enginesVersion,
    showProgress: true,
  });

  for (const [binary, targets] of Object.entries(paths)) {
    for (const [target, file] of Object.entries(targets)) {
      console.log(`${binary} (${target}): ${file}`);
    }
  }

  // La generación se hace solo con objetivos Linux para no sobrescribir el
  // engine de Windows desde una máquina de desarrollo. Se añade "windows" al
  // cliente generado para que `npm run dev` siga funcionando después de crear
  // el paquete Linux.
  const generatedClientPath = path.join(projectRoot, "node_modules", ".prisma", "client", "index.js");
  let generatedClient = readFileSync(generatedClientPath, "utf8");
  const configuredTargets = [
    { fromEnvVar: null, value: "windows" },
    { fromEnvVar: null, value: "debian-openssl-1.1.x" },
    { fromEnvVar: null, value: "debian-openssl-3.0.x" },
  ];
  const serializedTargets = JSON.stringify(configuredTargets, null, 2)
    .split("\n")
    .map((line, index) => (index === 0 ? line : `  ${line}`))
    .join("\n");

  generatedClient = generatedClient.replace(
    /"binaryTargets":\s*\[[\s\S]*?\n    \]/,
    `"binaryTargets": ${serializedTargets}`,
  );
  generatedClient = generatedClient.replace(
    /^  "inlineSchema": ".*",$/m,
    `  "inlineSchema": ${JSON.stringify(originalSchema)},`,
  );
  generatedClient = generatedClient.replace(
    JSON.stringify(temporarySchemaPath),
    JSON.stringify(schemaPath),
  );
  writeFileSync(generatedClientPath, generatedClient);
} finally {
  unlinkSync(temporarySchemaPath);
}
