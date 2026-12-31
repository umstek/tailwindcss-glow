import { test, expect } from "vitest";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { buildCss, createBuildDir, cleanup } from "./build.js";

const chrome =
  process.env.CHROME_BIN ||
  [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(existsSync);

test.skipIf(!chrome)(
  "2xl keeps a drawable box on small hosts and fixed insets on large ones",
  async () => {
    const sizes = [
      [16, 16],
      [24, 24],
      [100, 12],
      [400, 200],
    ];
    const hosts = sizes
      .map(
        ([width, height]) =>
          `<div class="glow-dynamic-2xl" style="width:${width}px;height:${height}px"></div>`,
      )
      .join("\n");
    const dir = await createBuildDir({
      "input.css": '@import "tailwindcss";\n@plugin "tailwindcss-glow";\n',
      "index.html": `<!doctype html>
        <link rel="stylesheet" href="out.css">
        ${hosts}
        <output></output>
        <script>
          const boxes = Array.from(document.querySelectorAll("div"), (host) => {
            const style = getComputedStyle(host, "::after");
            return ["width", "height", "top", "right", "bottom", "left"]
              .map((key) => parseFloat(style[key]));
          });
          document.querySelector("output").textContent = JSON.stringify(boxes);
        </script>`,
    });
    try {
      await buildCss(dir);
      const { stdout } = await promisify(execFile)(
        chrome,
        [
          "--headless",
          "--no-first-run",
          "--disable-background-networking",
          `--user-data-dir=${join(dir, "profile")}`,
          "--dump-dom",
          pathToFileURL(join(dir, "index.html")).href,
        ],
        { timeout: 20_000, windowsHide: true },
      );
      const output = stdout.match(/<output>(.*?)<\/output>/);
      expect(output).not.toBeNull();
      // Computed width, height, top, right, bottom and left, in CSS pixels.
      expect(JSON.parse(output[1])).toEqual([
        [12, 16, 4, 2, -4, 2],
        [18, 24, 6, 3, -6, 3],
        [76, 12, 3, 12, -3, 12],
        [376, 188, 25, 12, -13, 12],
      ]);
    } finally {
      await cleanup(dir);
    }
  },
  30_000,
);
