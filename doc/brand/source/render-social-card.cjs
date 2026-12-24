const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { Resvg } = require('@resvg/resvg-js');
const sharp = require('sharp');

const width = 1200;
const source = join(__dirname, 'social-card.svg');
const output = join(__dirname, '../../public/img/social-card.png');

async function renderSocialCard() {
  const svg = readFileSync(source);
  const oversampled = new Resvg(svg, { fitTo: { mode: 'width', value: width * 3 } })
    .render()
    .asPng();
  const png = await sharp(oversampled)
    .removeAlpha()
    .resize(width)
    .png({ compressionLevel: 9 })
    .toBuffer();
  writeFileSync(output, png);
}

renderSocialCard().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
