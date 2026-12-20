// Conservative cold payload inventory: unique local assets, img src (768px covers),
// all lazy images/islands, Latin WOFF2 fonts, static/dynamic JS imports. No HTTP headers.
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { gzipSync, brotliCompressSync } from "node:zlib";
const root = resolve(process.argv[2] ?? "dist");
const routes = [
  "index.html",
  "music/index.html",
  "music/frescade/index.html",
  "software/index.html",
  "altus/index.html",
  "404.html",
];
const size = (set, compress = (b) => b) =>
  [...set].reduce((n, file) => n + compress(readFileSync(file)).length, 0);
for (const route of routes) {
  const seen = new Set();
  function add(file) {
    if (!existsSync(file) || seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    const refs = file.endsWith(".html")
      ? [
          ...text.matchAll(
            /(?:src|href|component-url|renderer-url)="([^"?#]+)"/g,
          ),
        ]
          .map((m) => m[1])
          .filter((s) => /\.(js|css|webp|png|svg|woff2)$/.test(s))
      : file.endsWith(".js")
        ? [...text.matchAll(/["']((?:\.\/|\/)?[\w.-]+\.js)["']/g)].map(
            (m) => m[1],
          )
        : file.endsWith(".css")
          ? [...text.matchAll(/url\(["']?([^)'" ]+)/g)]
              .map((m) => m[1])
              .filter(
                (s) => !/inter-/.test(s) || /inter-latin-(?!ext-).*\.woff2$/.test(s),
              )
          : [];
    if (file.endsWith(".html")) {
      refs.push(...[...text.matchAll(/url\(["']?([^)'" ]+)/g)].map(m => m[1])
        .filter(s => !/inter-/.test(s) || /inter-latin-(?!ext-).*\.woff2$/.test(s)));
    }
    for (const ref of refs)
      if (!/^(https?:|data:)/.test(ref))
        add(
          ref.startsWith("/") ? join(root, ref) : resolve(dirname(file), ref),
        );
  }
  add(join(root, route));
  const js = new Set([...seen].filter((f) => f.endsWith(".js")));
  console.log(
    JSON.stringify({
      route,
      raw: size(seen),
      jsRaw: size(js),
      jsGzip: size(js, gzipSync),
      jsBrotli: size(js, brotliCompressSync),
      assets: [...seen].map((f) => f.slice(root.length)),
    }),
  );
}
