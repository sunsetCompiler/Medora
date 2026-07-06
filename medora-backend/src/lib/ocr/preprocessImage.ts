"use client";

/**
 * Runs entirely in the browser via <canvas> — no server round-trip,
 * no external service, stays "local and free" per the OCR requirements.
 *
 * Pipeline: load -> upscale small images -> grayscale -> contrast
 * stretch -> adaptive threshold (binarize) -> deskew.
 */

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not load image."));
    });
    return img;
  } finally {
    // Revoked after decode; the Image keeps its own decoded bitmap.
    URL.revokeObjectURL(url);
  }
}

function toGrayscaleAndContrast(imageData: ImageData): ImageData {
  const { data } = imageData;
  let min = 255;
  let max = 0;

  // First pass: grayscale + find contrast range.
  const gray = new Uint8ClampedArray(data.length / 4);
  for (let i = 0; i < data.length; i += 4) {
    const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[i / 4] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }

  const range = Math.max(1, max - min);

  // Second pass: stretch contrast to full 0-255 range, write back.
  for (let i = 0; i < gray.length; i++) {
    const stretched = ((gray[i] - min) / range) * 255;
    const idx = i * 4;
    data[idx] = data[idx + 1] = data[idx + 2] = stretched;
  }

  return imageData;
}

/** Simple global-mean adaptive-ish threshold: good enough for printed text on paper. */
function binarize(imageData: ImageData): ImageData {
  const { data } = imageData;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i];
  const mean = sum / (data.length / 4);
  // Bias slightly below the mean so thin printed strokes survive.
  const threshold = mean * 0.9;

  for (let i = 0; i < data.length; i += 4) {
    const value = data[i] > threshold ? 255 : 0;
    data[i] = data[i + 1] = data[i + 2] = value;
  }

  return imageData;
}

/**
 * Estimates small-angle skew (-5..5 degrees) using a horizontal
 * projection profile: the correct rotation is the one where rows of
 * text line up, which maximizes the variance of per-row dark-pixel
 * counts. Cheap enough to run on a downscaled copy.
 */
function estimateSkewAngle(binImageData: ImageData): number {
  const { data, width, height } = binImageData;

  function rowVarianceAtAngle(angleDeg: number): number {
    const angle = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const rowSums = new Float64Array(height);

    // Sample every few pixels for speed rather than every pixel.
    const step = 3;
    for (let y = 0; y < height; y += step) {
      let sum = 0;
      for (let x = 0; x < width; x += step) {
        // Rotate (x,y) around center, sample darkness there.
        const cx = x - width / 2;
        const cy = y - height / 2;
        const sx = Math.round(cx * cos - cy * sin + width / 2);
        const sy = Math.round(cx * sin + cy * cos + height / 2);
        if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
        const idx = (sy * width + sx) * 4;
        if (data[idx] < 128) sum += 1; // dark pixel = ink
      }
      rowSums[y] = sum;
    }

    const mean = rowSums.reduce((a, b) => a + b, 0) / rowSums.length;
    const variance =
      rowSums.reduce((a, b) => a + (b - mean) ** 2, 0) / rowSums.length;
    return variance;
  }

  let bestAngle = 0;
  let bestVariance = -Infinity;

  for (let angle = -5; angle <= 5; angle += 0.5) {
    const variance = rowVarianceAtAngle(angle);
    if (variance > bestVariance) {
      bestVariance = variance;
      bestAngle = angle;
    }
  }

  return bestAngle;
}

/**
 * Preprocesses a prescription photo for OCR and returns a PNG blob.
 * Pipeline: upscale -> grayscale + contrast stretch -> binarize ->
 * estimate and correct small-angle skew.
 */
export async function preprocessImage(file: File): Promise<Blob> {
  const img = await loadImage(file);

  const canvas = document.createElement("canvas");

  // Upscale small photos — Tesseract does noticeably better above ~1200px.
  const MIN_DIMENSION = 1400;
  const scale = Math.max(1, MIN_DIMENSION / Math.max(img.width, img.height));

  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported in this browser.");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  imageData = toGrayscaleAndContrast(imageData);
  imageData = binarize(imageData);
  ctx.putImageData(imageData, 0, 0);

  const skewAngle = estimateSkewAngle(imageData);

  if (Math.abs(skewAngle) >= 0.5) {
    const rotated = document.createElement("canvas");
    rotated.width = canvas.width;
    rotated.height = canvas.height;
    const rctx = rotated.getContext("2d");
    if (rctx) {
      rctx.fillStyle = "white";
      rctx.fillRect(0, 0, rotated.width, rotated.height);
      rctx.translate(rotated.width / 2, rotated.height / 2);
      rctx.rotate((-skewAngle * Math.PI) / 180);
      rctx.translate(-rotated.width / 2, -rotated.height / 2);
      rctx.drawImage(canvas, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(rotated, 0, 0);
    }
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png")
  );

  if (!blob) throw new Error("Failed to encode preprocessed image.");
  return blob;
}
