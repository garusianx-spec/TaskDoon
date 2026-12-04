import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ImageCropperModal } from '@/components/shared/ImageCropperModal';
import { computeCropTransform, cropSourceError, normalizeRotation } from '@/lib/image-crop';

vi.mock('@/components/ui/Modal', () => ({
  Modal: ({
    open,
    title,
    children,
    footer,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    footer: ReactNode;
  }) => (open ? createElement('section', null, createElement('h2', null, title), children, footer) : null),
}));

describe('image crop geometry and validation', () => {
  it('computes cover scale and clamps pan offsets for landscape, portrait, and rotated images', () => {
    const landscape = computeCropTransform({
      naturalWidth: 1600,
      naturalHeight: 800,
      frameSize: 264,
      zoom: 1,
      rotationDeg: 0,
      offsetX: 999,
      offsetY: -999,
    });
    expect(landscape.scale * 800).toBeGreaterThanOrEqual(264);
    expect(landscape.offsetX).toBeCloseTo(landscape.maxOffsetX);
    expect(landscape.offsetY).toBeCloseTo(-landscape.maxOffsetY);

    const zoomedRotated = computeCropTransform({
      naturalWidth: 800,
      naturalHeight: 1600,
      frameSize: 264,
      zoom: 2,
      rotationDeg: 90,
      offsetX: 50,
      offsetY: -40,
    });
    expect(zoomedRotated.scale).toBeCloseTo((264 / 800) * 2);
    expect(zoomedRotated.maxOffsetX).toBeGreaterThan(0);
    expect(zoomedRotated.maxOffsetY).toBeGreaterThan(0);
  });

  it('normalizes rotation angles into [-180, 180]', () => {
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(270)).toBe(-90);
    expect(normalizeRotation(-270)).toBe(90);
    expect(normalizeRotation(360)).toBe(0);
  });

  it('validates crop source files while allowing large raster photos before cropping', () => {
    const largePhoto = new File([new Uint8Array(2 * 1024 * 1024)], 'photo.jpg', { type: 'image/jpeg' });
    expect(cropSourceError(largePhoto)).toBeUndefined();
    expect(cropSourceError(new File(['svg'], 'logo.svg', { type: 'image/svg+xml' }))).toBeDefined();
    expect(cropSourceError(new File([], 'empty.png', { type: 'image/png' }))).toBeDefined();
  });

  it('renders the ImageCropperModal controls for zoom, rotate, and confirm in Persian', () => {
    const html = renderToStaticMarkup(
      createElement(ImageCropperModal, {
        open: true,
        file: new File(['img'], 'avatar.png', { type: 'image/png' }),
        shape: 'circle',
        title: 'برش و تنظیم عکس پروفایل',
        onCancel: () => undefined,
        onConfirm: () => undefined,
      }),
    );
    expect(html).toContain('برش و تنظیم عکس پروفایل');
    expect(html).toContain('بزرگ‌نمایی');
    expect(html).toContain('چرخش ۹۰ درجه به چپ');
    expect(html).toContain('چرخش ۹۰ درجه به راست');
    expect(html).toContain('بازنشانی');
    expect(html).toContain('تأیید و بارگذاری');
  });
});
