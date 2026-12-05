import { contentTypeOf } from '@/api/uploads';
import { WORKSPACE_ICON_TYPES } from '@/features/workspace/lib/workspace-icon';

export const CROP_OUTPUT_SIZE = 512;
export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;
export const CROP_ZOOM_STEP = 0.15;
export const MAX_CROP_BYTES = 1024 * 1024;
export const MAX_CROP_SOURCE_BYTES = 15 * 1024 * 1024;

export interface CropDimensions {
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly frameSize: number;
  readonly zoom: number;
  readonly rotationDeg: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface CropTransform {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly maxOffsetX: number;
  readonly maxOffsetY: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function normalizeRotation(deg: number): number {
  const normalized = ((deg % 360) + 360) % 360;
  return normalized > 180 ? normalized - 360 : normalized;
}

/**
 * Computes the cover scale and clamped pan offsets so the rotated image always fills the square crop frame.
 */
export function computeCropTransform({
  naturalWidth,
  naturalHeight,
  frameSize,
  zoom,
  rotationDeg,
  offsetX,
  offsetY,
}: CropDimensions): CropTransform {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const safeFrame = Math.max(1, frameSize);
  const clampedZoom = clamp(zoom, MIN_CROP_ZOOM, MAX_CROP_ZOOM);

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rotatedW = safeW * cos + safeH * sin;
  const rotatedH = safeW * sin + safeH * cos;

  // Scale so the image covers the frame at zoom = 1 regardless of rotation angle.
  const baseScale = Math.max(safeFrame / safeW, safeFrame / safeH, safeFrame / Math.min(safeW, safeH));
  const scale = baseScale * clampedZoom;

  const maxOffsetX = Math.max(0, (rotatedW * scale - safeFrame) / 2);
  const maxOffsetY = Math.max(0, (rotatedH * scale - safeFrame) / 2);

  return {
    scale,
    offsetX: clamp(offsetX, -maxOffsetX, maxOffsetX),
    offsetY: clamp(offsetY, -maxOffsetY, maxOffsetY),
    maxOffsetX,
    maxOffsetY,
  };
}

export function cropSourceError(file: File): string | undefined {
  const type = contentTypeOf(file, file.name);
  if (!type.startsWith('image/')) return 'فقط فایل تصویری پذیرفته می‌شود.';
  if (!WORKSPACE_ICON_TYPES.some((allowed) => allowed === type)) {
    return 'فقط تصویر PNG، JPEG یا WebP پذیرفته می‌شود.';
  }
  if (file.size === 0) return 'فایل تصویر خالی است.';
  if (file.size > MAX_CROP_SOURCE_BYTES) return 'حجم تصویر نباید بیشتر از ۱۵ مگابایت باشد.';
  return undefined;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('خروجی گرفتن از تصویر ممکن نشد.'));
      },
      type,
      quality,
    );
  });
}

function replaceExtension(name: string, ext: string): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}.${ext}`;
}

export async function renderCroppedImageFile(options: {
  readonly image: CanvasImageSource & { readonly naturalWidth: number; readonly naturalHeight: number };
  readonly fileName: string;
  readonly mimeType: string;
  readonly frameSize: number;
  readonly zoom: number;
  readonly rotationDeg: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly outputSize?: number;
  readonly maxBytes?: number;
}): Promise<File> {
  const outputSize = options.outputSize ?? CROP_OUTPUT_SIZE;
  const maxBytes = options.maxBytes ?? MAX_CROP_BYTES;
  const transform = computeCropTransform({
    naturalWidth: options.image.naturalWidth,
    naturalHeight: options.image.naturalHeight,
    frameSize: options.frameSize,
    zoom: options.zoom,
    rotationDeg: options.rotationDeg,
    offsetX: options.offsetX,
    offsetY: options.offsetY,
  });

  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('مرورگر امکان پردازش تصویر را ندارد.');

  const ratio = outputSize / Math.max(1, options.frameSize);
  ctx.clearRect(0, 0, outputSize, outputSize);
  ctx.save();
  ctx.translate(outputSize / 2 + transform.offsetX * ratio, outputSize / 2 + transform.offsetY * ratio);
  ctx.rotate((options.rotationDeg * Math.PI) / 180);
  ctx.scale(transform.scale * ratio, transform.scale * ratio);
  ctx.drawImage(
    options.image,
    -options.image.naturalWidth / 2,
    -options.image.naturalHeight / 2,
    options.image.naturalWidth,
    options.image.naturalHeight,
  );
  ctx.restore();

  const preferredType = WORKSPACE_ICON_TYPES.some((allowed) => allowed === options.mimeType)
    ? options.mimeType
    : 'image/png';

  const attempts: ReadonlyArray<{ type: string; quality?: number; ext: string }> =
    preferredType === 'image/png'
      ? [
          { type: 'image/png', ext: 'png' },
          { type: 'image/webp', quality: 0.9, ext: 'webp' },
          { type: 'image/jpeg', quality: 0.85, ext: 'jpg' },
        ]
      : [
          { type: preferredType, quality: 0.92, ext: preferredType === 'image/webp' ? 'webp' : 'jpg' },
          { type: preferredType, quality: 0.8, ext: preferredType === 'image/webp' ? 'webp' : 'jpg' },
          { type: 'image/jpeg', quality: 0.7, ext: 'jpg' },
        ];

  for (const attempt of attempts) {
    const blob = await canvasToBlob(canvas, attempt.type, attempt.quality);
    if (blob.size <= maxBytes) {
      return new File([blob], replaceExtension(options.fileName, attempt.ext), { type: attempt.type });
    }
  }

  const fallback = await canvasToBlob(canvas, 'image/jpeg', 0.6);
  return new File([fallback], replaceExtension(options.fileName, 'jpg'), { type: 'image/jpeg' });
}
