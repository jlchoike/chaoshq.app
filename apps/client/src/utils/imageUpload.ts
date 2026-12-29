export interface PreparedPhoto {
  base64: string;
  mimeType: string;
  fileName: string;
  previewUrl: string;
}

/**
 * Compresses and resizes a browser File (e.g. a phone photo of a monthly wall
 * calendar or school schedule) to a sharp JPEG payload suitable for fast
 * multimodal OCR upload without hitting payload limits.
 */
export async function preparePhotoForUpload(
  file: File,
  maxDimension = 1600,
  quality = 0.84
): Promise<PreparedPhoto> {
  const dataUrl = await readFileAsDataURL(file);

  try {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64 = stripDataUrlPrefix(jpegDataUrl);
      if (base64) {
        return {
          base64,
          mimeType: 'image/jpeg',
          fileName: file.name || 'calendar-photo.jpg',
          previewUrl: jpegDataUrl,
        };
      }
    }
  } catch {
    // Fall back to raw file data URL if browser cannot decode onto canvas
  }

  return {
    base64: stripDataUrlPrefix(dataUrl),
    mimeType: file.type || 'image/jpeg',
    fileName: file.name || 'calendar-photo.jpg',
    previewUrl: dataUrl,
  };
}

export function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}
