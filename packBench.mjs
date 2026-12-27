import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";

// Package only the production site and the runner's local imports. Never copy
// a developer profile, prior results, .env files or installed dependencies.
const entry = (await readFile("dist/index.html", "utf8")).match(/assets\/(index-[\w-]+)\.js/);
if (!entry) throw Error("Missing production entry");
await mkdir("artifacts", { recursive: true });
const folder = await mkdtemp(`artifacts/HUD-GPU-${entry[1]}-`);
for (const file of [
  "dist",
  "benchmark.mjs",
  "benchMetrics.mjs",
  "hardware.mjs",
  "soak.mjs",
  "src/hud/registry.ts",
  "src/hud/benchmark.ts",
  "src/hud/benchStats.ts",
  "src/hud/frameStats.ts",
  "package.json",
  "package-lock.json",
  "GPU-README.md",
]) {
  await cp(file, `${folder}/${file}`, { recursive: true });
}
const cmd = await readFile("run.cmd", "utf8");
await writeFile(`${folder}/run.cmd`, cmd.replace(/\r?\n/g, "\r\n"));
console.log(`GPU kit ready in ${folder}`);
