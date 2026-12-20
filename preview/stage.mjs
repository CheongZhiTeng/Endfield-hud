import { copyFile, readdir, readFile } from "node:fs/promises";

const output = new URL("./dist/", import.meta.url);
for (const file of await readdir(output, { recursive: true })) {
  if (!/\.(html|js|css)$/.test(file)) continue;
  const contents = await readFile(new URL(file, output), "utf8");
  if (/Czt101027|CheongZhiTeng|fysamcs\.github\.io|Navigation lab/.test(contents)) {
    throw new Error(`Private defaults or development fixtures found in ${file}`);
  }
}
await copyFile(
  new URL("../public/EndfieldHUD-LICENSE.txt", import.meta.url),
  new URL("EndfieldHUD-LICENSE.txt", output),
);
await copyFile(
  new URL("../public/QR-LICENSE.txt", import.meta.url),
  new URL("QR-LICENSE.txt", output),
);
