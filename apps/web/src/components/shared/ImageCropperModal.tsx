'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toPersianDigits } from '@taskin/jalali';
import { contentTypeOf } from '@/api/uploads';
import { Button, Modal } from '@/components/ui';
import {
  CROP_ZOOM_STEP,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clamp,
  computeCropTransform,
  normalizeRotation,
  renderCroppedImageFile,
} from '@/lib/image-crop';
import { cn } from '@/lib/utils';

export interface ImageCropperModalProps {
  readonly open: boolean;
  readonly file: File | null;
  readonly shape?: 'circle' | 'square';
  readonly title?: string;
  readonly onCancel: () => void;
  readonly onConfirm: (croppedFile: File) => Promise<void> | void;
}

const FRAME_SIZE = 264;

export function ImageCropperModal({
  open,
  file,
  shape = 'circle',
  title = 'برش و تنظیم تصویر',
  onCancel,
  onConfirm,
}: ImageCropperModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(MIN_CROP_ZOOM);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    if (!open || !file) {
      setImageUrl(null);
      setNaturalSize(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setNaturalSize(null);
    setZoom(MIN_CROP_ZOOM);
    setRotationDeg(0);
    setOffset({ x: 0, y: 0 });
    setError(undefined);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [open, file]);

  const transform = useMemo(
    () =>
      computeCropTransform({
        naturalWidth: naturalSize?.width ?? FRAME_SIZE,
        naturalHeight: naturalSize?.height ?? FRAME_SIZE,
        frameSize: FRAME_SIZE,
        zoom,
        rotationDeg,
        offsetX: offset.x,
        offsetY: offset.y,
      }),
    [naturalSize, zoom, rotationDeg, offset.x, offset.y],
  );

  const reset = () => {
    setZoom(MIN_CROP_ZOOM);
    setRotationDeg(0);
    setOffset({ x: 0, y: 0 });
    setError(undefined);
  };

  const rotateBy = (delta: number) => {
    setRotationDeg((prev) => normalizeRotation(prev + delta));
  };

  const zoomBy = (delta: number) => {
    setZoom((prev) => Number(clamp(prev + delta, MIN_CROP_ZOOM, MAX_CROP_ZOOM).toFixed(2)));
  };

  const handleConfirm = async () => {
    if (!file || !imgRef.current || !naturalSize || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const cropped = await renderCroppedImageFile({
        image: imgRef.current,
        fileName: file.name,
        mimeType: contentTypeOf(file, file.name),
        frameSize: FRAME_SIZE,
        zoom,
        rotationDeg,
        offsetX: transform.offsetX,
        offsetY: transform.offsetY,
      });
      await onConfirm(cropped);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'پردازش تصویر ممکن نشد. دوباره تلاش کنید.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onCancel();
      }}
      size="sm"
      title={title}
      description="تصویر را بکشید، بچرخانید یا بزرگ‌نمایی را تنظیم کنید."
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onCancel}>
            انصراف
          </Button>
          <Button loading={saving} disabled={!naturalSize} onClick={() => void handleConfirm()}>
            {saving ? 'در حال ذخیره…' : 'تأیید و بارگذاری'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4" dir="rtl">
        <div
          role="application"
          aria-label="پیش‌نمایش برش تصویر — برای جابه‌جایی تصویر را بکشید"
          style={{ width: FRAME_SIZE, height: FRAME_SIZE }}
          className="relative cursor-grab touch-none select-none overflow-hidden rounded-2xl border border-secondary bg-sunken active:cursor-grabbing"
          onPointerDown={(event) => {
            if (!naturalSize || saving) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: transform.offsetX,
              originY: transform.offsetY,
            };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            setOffset({ x: drag.originX + dx, y: drag.originY + dy });
          }}
          onPointerUp={(event) => {
            if (dragRef.current?.pointerId === event.pointerId) {
              dragRef.current = null;
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        >
          {imageUrl && (
            <img
              ref={imgRef}
              src={imageUrl}
              alt="پیش‌نمایش تصویر انتخاب‌شده"
              draggable={false}
              onLoad={(event) => {
                const img = event.currentTarget;
                setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
              }}
              style={{
                width: naturalSize?.width ?? FRAME_SIZE,
                height: naturalSize?.height ?? FRAME_SIZE,
                maxWidth: 'none',
                maxHeight: 'none',
                transform: `translate(-50%, -50%) translate(${transform.offsetX}px, ${transform.offsetY}px) rotate(${rotationDeg}deg) scale(${transform.scale})`,
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 origin-center"
            />
          )}
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-0 border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]',
              shape === 'circle' ? 'rounded-full' : 'rounded-2xl',
            )}
          />
        </div>

        <div className="flex w-full flex-col gap-3 rounded-xl border border-secondary bg-sunken p-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-caption text-fg-secondary">
              <span>بزرگ‌نمایی</span>
              <span className="font-medium text-fg-primary numeric">
                {`${toPersianDigits(Math.round(zoom * 100))}٪`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="secondary"
                disabled={saving || zoom <= MIN_CROP_ZOOM}
                aria-label="کوچک‌نمایی"
                onClick={() => zoomBy(-CROP_ZOOM_STEP)}
              >
                −
              </Button>
              <input
                type="range"
                aria-label="میزان بزرگ‌نمایی"
                min={MIN_CROP_ZOOM}
                max={MAX_CROP_ZOOM}
                step={0.05}
                value={zoom}
                disabled={saving}
                onChange={(event) => setZoom(Number(event.currentTarget.value))}
                className="accent-brand h-2 flex-1 cursor-pointer"
              />
              <Button
                size="xs"
                variant="secondary"
                disabled={saving || zoom >= MAX_CROP_ZOOM}
                aria-label="بزرگ‌نمایی"
                onClick={() => zoomBy(CROP_ZOOM_STEP)}
              >
                +
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-caption text-fg-secondary">
              <span>چرخش</span>
              <span className="font-medium text-fg-primary numeric">
                {`${toPersianDigits(Math.round(rotationDeg))}°`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="secondary"
                disabled={saving}
                aria-label="چرخش ۹۰ درجه به چپ"
                onClick={() => rotateBy(-90)}
              >
                ۹۰° چپ
              </Button>
              <input
                type="range"
                aria-label="زاویه چرخش"
                min={-180}
                max={180}
                step={1}
                value={rotationDeg}
                disabled={saving}
                onChange={(event) => setRotationDeg(Number(event.currentTarget.value))}
                className="accent-brand h-2 flex-1 cursor-pointer"
              />
              <Button
                size="xs"
                variant="secondary"
                disabled={saving}
                aria-label="چرخش ۹۰ درجه به راست"
                onClick={() => rotateBy(90)}
              >
                ۹۰° راست
              </Button>
            </div>
          </div>

          <div className="flex justify-end">
            <Button size="xs" variant="ghost" disabled={saving} onClick={reset}>
              بازنشانی
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-caption text-status-blocked">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
