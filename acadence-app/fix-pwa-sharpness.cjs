const sharp = require("sharp");
const path = require("path");

const publicDir = path.join(__dirname, "public");
const icon512 = path.join(publicDir, "acadence-pwa-512.png");
const icon192 = path.join(publicDir, "acadence-pwa-192.png");

async function fixSharpness() {
  // Sharpen the existing bolder 512px icon.
  const sharpened = await sharp(icon512)
    .sharpen(1.2, 1.5, 2.5)
    .png()
    .toBuffer();

  // Save the improved large icon.
  await sharp(sharpened)
    .png()
    .toFile(icon512 + ".tmp.png");

  require("fs").renameSync(icon512 + ".tmp.png", icon512);

  // Resize from 512px using high-quality resampling,
  // then sharpen the smaller icon independently.
  await sharp(sharpened)
    .resize(192, 192, {
      fit: "contain",
      kernel: sharp.kernel.lanczos3,
    })
    .sharpen(0.8, 1.2, 2)
    .png()
    .toFile(icon192 + ".tmp.png");

  require("fs").renameSync(icon192 + ".tmp.png", icon192);

  console.log("Both PWA icons have been sharpened.");
}

fixSharpness().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});