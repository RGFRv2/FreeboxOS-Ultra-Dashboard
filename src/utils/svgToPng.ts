// An SVG chosen as a local logo is drawn once into a PNG, in the browser: the SVG itself
// is never stored nor sent. Drawn through <img> (blob: URL), it cannot run scripts or
// load anything else.

export const MAX_SVG_BYTES = 512 * 1024;
export const MAX_LOCAL_LOGO_BYTES = 256 * 1024;
export const SVG_RASTER_SIZE = 256;

export function isSvgFile(file: { type: string; name: string }) {
  return file.type === 'image/svg+xml' || (!file.type && /\.svg$/i.test(file.name));
}

// Largest rectangle with the image proportions that fits, centered, in a size x size square.
export function containRect(width: number, height: number, size = SVG_RASTER_SIZE) {
  const known = width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height);
  const scale = known ? size / Math.max(width, height) : 1;
  const fitted = known ? { width: width * scale, height: height * scale } : { width: size, height: size };
  return { x: (size - fitted.width) / 2, y: (size - fitted.height) / 2, ...fitted };
}

function readAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(blob);
  });
}

// PNG data URL (square, transparent background) of an SVG file.
export async function svgToPngDataUrl(file: Blob, size = SVG_RASTER_SIZE) {
  const url = URL.createObjectURL(new Blob([await file.arrayBuffer()], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('svg'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    const rect = containRect(image.naturalWidth, image.naturalHeight, size);
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png || png.size > MAX_LOCAL_LOGO_BYTES) throw new Error('png');
    return await readAsDataUrl(png);
  } finally {
    URL.revokeObjectURL(url);
  }
}
