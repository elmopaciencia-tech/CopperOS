import { GIFEncoder, applyPalette, quantize } from "./vendor/gifenc-1.0.3.js";

export async function downloadDemo(frames) {
  const width = 480;
  const height = 300;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const gif = GIFEncoder();

  for (const [index, frame] of frames.entries()) {
    const image = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${frame.data}`)).blob());
    try {
      const scale = Math.min(width / image.width, height / image.height);
      const w = Math.round(image.width * scale);
      const h = Math.round(image.height * scale);
      context.fillStyle = "#171717";
      context.fillRect(0, 0, width, height);
      context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
      const rgba = context.getImageData(0, 0, width, height).data;
      const palette = quantize(rgba, 128);
      const delay = Math.min(3000, Math.max(250, (frames[index + 1]?.at ?? frame.at + 750) - frame.at));
      gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay });
    } finally {
      image.close();
    }
  }

  gif.finish();
  const url = URL.createObjectURL(new Blob([gif.bytes()], { type: "image/gif" }));
  const anchor = document.createElement("a");
  anchor.download = "copperos-demo.gif";
  anchor.href = url;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
