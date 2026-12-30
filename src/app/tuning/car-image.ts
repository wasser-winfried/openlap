export function describeProfile(value: unknown) {
  return JSON.stringify(value, (_, field) => {
    if (typeof field == 'string' && field.startsWith('data:image/')) {
      return field.startsWith('data:image/png;') ? 'PNG' : 'JPEG';
    }
    return field;
  });
}

export async function carImage(file: Blob) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error('Expected a JPEG, PNG or WebP image up to 10 MB');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 320 / image.width, 200 / image.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (file.type != 'image/jpeg') {
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      if (pixels.data.some((value, i) => i % 4 == 3 && value < 255)) {
        return canvas.toDataURL('image/png');
      }
    }
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
