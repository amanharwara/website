// Run after building: node scripts/measure-assets.mjs [dist-directory]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve, join, basename } from "node:path";
import { gzipSync, brotliCompressSync } from "node:zlib";
const root = resolve(process.argv[2] ?? "dist");
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const files = walk(root);
const sum = (list) =>
  list.reduce((total, file) => total + statSync(file).size, 0);
const compressed = (file) => {
  const data = readFileSync(file);
  return {
    file: basename(file),
    raw: data.length,
    gzip: gzipSync(data).length,
    brotli: brotliCompressSync(data).length,
  };
};
console.log(
  JSON.stringify(
    {
      total: sum(files),
      js: files.filter((f) => f.endsWith(".js")).map(compressed),
      css: files.filter((f) => f.endsWith(".css")).map(compressed),
      fonts: {
        count: files.filter((f) => /\.woff2?$/.test(f)).length,
        bytes: sum(files.filter((f) => /\.woff2?$/.test(f))),
      },
      covers: {
        count: files.filter((f) =>
          /(?:mephistophilus|ephemeral|frescade|sem21|moodbender|ode-to-messier|music-for-sewers|as-the-day-goes-on).*webp$/.test(
            f,
          ),
        ).length,
        bytes: sum(
          files.filter((f) =>
            /(?:mephistophilus|ephemeral|frescade|sem21|moodbender|ode-to-messier|music-for-sewers|as-the-day-goes-on).*webp$/.test(
              f,
            ),
          ),
        ),
      },
    },
    null,
    2,
  ),
);
