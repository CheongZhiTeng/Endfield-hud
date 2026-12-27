import { readdir, readFile } from "node:fs/promises";

const output = new URL("./dist/", import.meta.url);
for (const file of await readdir(output, { recursive: true })) {
  if (/(^|[\\/])(\.env|\.dev\.vars|\.git)([.\\/]|$)|\.(pem|key|map)$/i.test(file)) {
    throw Error(`Unexpected private or debug file in production build: ${file}`);
  }
  if (!/\.(html|js|css)$/.test(file)) continue;
  const contents = await readFile(new URL(file, output), "utf8");
  if (/Czt101027|CheongZhiTeng|Navigation lab/.test(contents)) {
    throw new Error(`Private defaults or development fixtures found in ${file}`);
  }
}

for (const notice of ["EndfieldHUD-LICENSE.txt", "QR-LICENSE.txt"]) {
  const source = await readFile(new URL(`./public/${notice}`, import.meta.url));
  if (!source.length || !source.equals(await readFile(new URL(notice, output))))
    throw Error(`Missing or modified license notice: ${notice}`);
}
