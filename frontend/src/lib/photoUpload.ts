// Leave room below the Vercel Function request limit while accepting originals up to 8 MiB.
export function isPhonePhoto(file: File) {
  return /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}
export async function uploadBody(original: File, maxBytes = 4 * 1024 * 1024): Promise<Blob> {
  const file = isPhonePhoto(original)
    ? await (
        await import('heic-to/csp')
      ).heicTo({ blob: original, type: 'image/jpeg', quality: 0.9 })
    : original;
  if (file.size <= maxBytes) return file;
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (Math.max(width, height) > 12000 || width * height > 32_000_000)
      throw new Error('Image exceeds dimensions');
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.88),
    );
    if (!blob || blob.size > maxBytes) throw new Error('Image conversion failed');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
