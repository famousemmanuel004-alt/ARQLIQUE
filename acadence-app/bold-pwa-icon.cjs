const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const publicDir = path.join(__dirname, "public");
const source = path.join(publicDir, "acadence-pwa-512.png");
const icon192 = path.join(publicDir, "acadence-pwa-192.png");
const icon512 = path.join(publicDir, "acadence-pwa-512.png");

async function makeLogoBolder() {
  if (!fs.existsSync(source)) {
    throw new Error("The source PWA icon was not found.");
  }

  // Preserve the original icons before editing them.
  for (const file of [icon192, icon512]) {
    const backup = file + ".original.png";

    if (!fs.existsSync(backup)) {
      fs.copyFileSync(file, backup);
    }
  }

  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const output = Buffer.from(data);

  // Use the top-left pixel as the background reference.
  const bg = [
    data[0],
    data[1],
    data[2],
  ];

  const foreground = new Uint8Array(width * height);

  // Identify coloured logo pixels while leaving the dark
  // background largely untouched.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const distance = Math.sqrt(
        (r - bg[0]) ** 2 +
        (g - bg[1]) ** 2 +
        (b - bg[2]) ** 2
      );

      if (distance > 65) {
        foreground[y * width + x] = 1;
      }
    }
  }

  // Expand the coloured artwork by approximately two pixels.
  // Original artwork is preserved; only nearby background
  // pixels are filled using the nearest logo colour.
  const radius = 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;

      if (foreground[pixel]) continue;

      let nearest = -1;
      let nearestDistance = Infinity;

      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;

          if (
            nx < 0 || nx >= width ||
            ny < 0 || ny >= height
          ) {
            continue;
          }

          const distance = dx * dx + dy * dy;

          if (
            distance > radius * radius ||
            distance >= nearestDistance
          ) {
            continue;
          }

          const neighbour = ny * width + nx;

          if (foreground[neighbour]) {
            nearest = neighbour;
            nearestDistance = distance;
          }
        }
      }

      if (nearest !== -1) {
        const from = nearest * channels;
        const to = pixel * channels;

        output[to] = data[from];
        output[to + 1] = data[from + 1];
        output[to + 2] = data[from + 2];
      }
    }
  }

  const enhanced512 = await sharp(output, {
    raw: { width, height, channels },
  })
    .png()
    .toBuffer();

  await sharp(enhanced512)
    .resize(512, 512, { fit: "contain" })
    .png()
    .toFile(icon512 + ".tmp.png");

  fs.renameSync(icon512 + ".tmp.png", icon512);

  await sharp(enhanced512)
    .resize(192, 192, { fit: "contain" })
    .png()
    .toFile(icon192 + ".tmp.png");

  fs.renameSync(icon192 + ".tmp.png", icon192);

  console.log("PWA icons enhanced successfully!");
  console.log("Updated: acadence-pwa-192.png");
  console.log("Updated: acadence-pwa-512.png");
  console.log("Original icon backups preserved.");
}

makeLogoBolder().catch((error) => {
  console.error("Icon enhancement failed:", error);
  process.exitCode = 1;
});