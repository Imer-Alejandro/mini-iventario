import { readFileSync, writeFileSync } from "node:fs";

const targets = [
  "node_modules/prisma/build/index.js",
  "node_modules/@prisma/fetch-engine/dist/chunk-GQ2B5OIS.js",
  "node_modules/@prisma/fetch-engine/dist/chunk-Q5QFYZJH.js",
];

const patterns = [
  {
    from: "throw new Error(`Can't write to ${a} please make sure you install \"prisma\" with the right permissions.`)",
    to: "return",
  },
  {
    from: "throw new Error(`Can't write to ${targetDir} please make sure you install \"prisma\" with the right permissions.`)",
    to: "return",
  },
];

for (const file of targets) {
  let content = readFileSync(file, "utf8");
  let changed = false;
  for (const { from, to } of patterns) {
    if (content.includes(from)) {
      content = content.replace(from, to);
      changed = true;
    }
  }
  console.log(`${changed ? "patched" : "unchanged"} ${file}`);
  if (changed) writeFileSync(file, content);
}
