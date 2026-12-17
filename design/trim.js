const sharp = require('sharp');
const fs = require('fs');

(async () => {
  for (const name of process.argv.slice(2)) {
    const img = sharp(name).ensureAlpha();
    const { width, height } = await img.metadata();
    const raw = await img.raw().toBuffer();
    const px = (x, y) => { const i = (y * width + x) * 4; return [raw[i], raw[i+1], raw[i+2]]; };
    const bg = px(Math.floor(width/2), height - 3);
    const same = (c) => Math.abs(c[0]-bg[0]) + Math.abs(c[1]-bg[1]) + Math.abs(c[2]-bg[2]) < 12;
    let last = height - 1;
    for (let y = height - 1; y > 0; y -= 2) {
      let differs = false;
      for (let x = 0; x < width; x += 7) { if (!same(px(x, y))) { differs = true; break; } }
      if (differs) { last = y; break; }
    }
    const cut = Math.min(height, last + 24);
    const out = name.replace(/\.png$/, '.png');
    await sharp(name).extract({ left: 0, top: 0, width, height: cut }).toFile(out + '.tmp.png');
    fs.renameSync(out + '.tmp.png', out);
    console.log(name, width + 'x' + height, '->', width + 'x' + cut);
  }
})();
