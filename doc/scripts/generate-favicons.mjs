// One-off generator for favicon.ico / favicon-32x32.png / favicon-16x16.png
// and apple-touch-icon.png.
// Source mark: public/favicon.svg (theme-adaptive #111111 / #ffffff). Raster
// outputs follow the zudo-website-planner convention: black mark on a white
// backing. The SVG favicon itself stays adaptive and is committed as-is.
//
// zudo-doc's HeadWithDefaults emits these favicon links by default:
//   <link rel="icon" type="image/svg+xml" href="/favicon.svg">
//   <link rel="icon" href="/favicon.ico" sizes="any">
//   <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
//   <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
// apple-touch-icon.png is served at the conventional /apple-touch-icon.png path.
//
// Run once with: node doc/scripts/generate-favicons.mjs
// Not wired into the build — output is committed as static binaries.

import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const docRoot = path.resolve(__dirname, "..");
const srcSvg = path.join(docRoot, "public/favicon.svg");
const publicDir = path.join(docRoot, "public");

const INK = "#000000";
const BACKING = "#ffffff";
const RASTER_SIZES = [16, 32, 48];
const APPLE_SIZE = 180;
const APPLE_PADDING = 16;

function rasterSvg(svgText) {
  const pathMatch = svgText.match(/<path\b[^>]*\sd="([^"]+)"/);
  if (!pathMatch) {
    throw new Error("favicon.svg is missing a path d attribute");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="${INK}" fill-rule="evenodd" d="${pathMatch[1]}"/></svg>`;
}

async function renderSquarePng(svg, size) {
  return sharp(Buffer.from(svg), { density: 384 })
    .resize(size, size)
    .flatten({ background: BACKING })
    .removeAlpha()
    .png()
    .toBuffer();
}

async function renderAppleTouchIcon(svg) {
  const inner = APPLE_SIZE - APPLE_PADDING * 2;
  const mark = await renderSquarePng(svg, inner);
  return sharp({
    create: {
      width: APPLE_SIZE,
      height: APPLE_SIZE,
      channels: 3,
      background: BACKING,
    },
  })
    .composite([{ input: mark, left: APPLE_PADDING, top: APPLE_PADDING }])
    .flatten({ background: BACKING })
    .removeAlpha()
    .png()
    .toBuffer();
}

// ICO container: modern (Vista+) ICO allows embedding PNG data directly per
// entry, so no BMP/DIB conversion is needed. Hand-rolled here since the
// workspace has no ico-writer dependency.
function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6 + 16 * count;
  let offset = headerSize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);

  pngBuffers.forEach(({ size, buffer }, i) => {
    const entryOffset = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, entryOffset + 0); // width
    header.writeUInt8(size >= 256 ? 0 : size, entryOffset + 1); // height
    header.writeUInt8(0, entryOffset + 2); // color count
    header.writeUInt8(0, entryOffset + 3); // reserved
    header.writeUInt16LE(1, entryOffset + 4); // color planes
    header.writeUInt16LE(32, entryOffset + 6); // bits per pixel
    header.writeUInt32LE(buffer.length, entryOffset + 8); // size in bytes
    header.writeUInt32LE(offset, entryOffset + 12); // offset
    offset += buffer.length;
  });

  return Buffer.concat([header, ...pngBuffers.map((p) => p.buffer)]);
}

async function main() {
  const svg = rasterSvg(await readFile(srcSvg, "utf8"));
  const frames = {};
  for (const size of RASTER_SIZES) {
    frames[size] = await renderSquarePng(svg, size);
  }

  await writeFile(path.join(publicDir, "favicon-32x32.png"), frames[32]);
  await writeFile(path.join(publicDir, "favicon-16x16.png"), frames[16]);

  const ico = buildIco(RASTER_SIZES.map((size) => ({ size, buffer: frames[size] })));
  await writeFile(path.join(publicDir, "favicon.ico"), ico);

  await writeFile(path.join(publicDir, "apple-touch-icon.png"), await renderAppleTouchIcon(svg));

  console.log(
    "Generated favicon-32x32.png, favicon-16x16.png, favicon.ico, apple-touch-icon.png",
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
