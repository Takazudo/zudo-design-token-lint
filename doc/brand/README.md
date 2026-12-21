# Design Token Lint docs brand assets

The docs site mark is the approved square geometry already used by
`public/img/logo.svg`. Social-card and favicon files follow the
`Takazudo/zudo-website-planner` docs convention: an editable SVG owns the
card, a pinned optional renderer writes the opaque PNG, and raster favicons
use a black mark on white.

## Files

| File | Contents |
| --- | --- |
| `source/social-card.svg` | Approved 1200 × 630 path-only OGP source (06-token-sieve) |
| `source/render-social-card.cjs` | Optional renderer for the published PNG |
| `../public/img/social-card.png` | 1200 × 630 opaque `og:image` / `twitter:image` |
| `../public/favicon.svg` | `#111111`, or `#ffffff` under `prefers-color-scheme: dark` |
| `../public/favicon.ico` | Black mark on white backing, frames 16/32/48 |
| `../public/favicon-16x16.png`, `favicon-32x32.png` | Black mark on white backing |
| `../public/apple-touch-icon.png` | 180 × 180, black mark on white with 16 px padding |

Normal docs builds use the committed files and need none of the render tools.

## Regenerating the social-card PNG

From the repository root, install the optional rendering tools into a
temporary directory:

```sh
zdtl_social_tools="$(mktemp -d)"
npm install --prefix "$zdtl_social_tools" --no-save --package-lock=false \
  @resvg/resvg-js@2.6.2 sharp@0.35.6
NODE_PATH="$zdtl_social_tools/node_modules" node doc/brand/source/render-social-card.cjs
```

The renderer reads the SVG, rasterizes it at 3600 px wide with resvg, then
uses sharp to remove the alpha channel, resize to 1200 px wide and encode
the opaque PNG at compression level 9.

## Regenerating favicons

```sh
node doc/scripts/generate-favicons.mjs
```

The script reads `public/favicon.svg` and writes the raster favicons plus
`apple-touch-icon.png`.
