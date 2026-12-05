'use client';

import { useEffect, useState } from 'react';
import type { SiteItem } from '@taskin/contracts';
import useEmblaCarousel, { CarouselCounter, CarouselDots } from '@animate-ui/react/primitives/carousel';
import { HomeEntrance } from './HomeMotion';
import styles from './HomeMotion.module.css';

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ت';
  if (parts.length === 1) return parts[0]!.slice(0, 2);
  return `${parts[0]!.slice(0, 1)}‌${parts[parts.length - 1]!.slice(0, 1)}`;
}

export function HomeTestimonialsCarousel({ items, animate }: { items: SiteItem[]; animate: boolean }) {
  const [isMobile, setIsMobile] = useState(false);
  const [activeSlide, setActiveSlide] = useState(1);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [emblaRef, api] = useEmblaCarousel({
    loop: items.length >= (isMobile ? 2 : 5),
    align: 'center',
    scale: isMobile ? 1 : 0.85,
    visible: isMobile ? 1 : 3,
    direction: 'rtl',
  });

  useEffect(() => {
    if (!api) return;
    const onSelect = () => setActiveSlide(api.selectedScrollSnap() + 1);
    onSelect();
    api.on('select', onSelect);
    return () => {
      api.off('select', onSelect);
    };
  }, [api]);

  const faCount = (n: number) => new Intl.NumberFormat('fa-IR').format(n);

  return (
    <HomeEntrance enabled={animate} offset={10}>
      <div
        className={styles.carouselRoot}
        data-slot="carousel"
        role="region"
        aria-roledescription="carousel"
        aria-label="نظرات تیم‌های استفاده‌کننده از تسک‌دون"
      >
        <div className={styles.carouselViewport} ref={emblaRef}>
          <div className={styles.carouselTrack}>
            {items.map((item, index) => (
              <div className={styles.carouselSlide} key={item.id ?? index}>
                <figure className={styles.testimonialCard}>
                  <span className={styles.testimonialQuoteMark} aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
                      <path
                        d="M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.8-1.4 4.6-4 5.5m13-7.5h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.8-1.4 4.6-4 5.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <blockquote className={styles.testimonialQuote}>{item.description}</blockquote>
                  <figcaption className={styles.testimonialFooter}>
                    <span className={styles.testimonialAvatar} aria-hidden="true">
                      {initialsFor(item.title)}
                    </span>
                    <span className={styles.testimonialAuthor}>
                      <strong>{item.title}</strong>
                      {item.label && <span>{item.label}</span>}
                    </span>
                  </figcaption>
                </figure>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.carouselControls} dir="rtl">
          <button
            type="button"
            className={styles.carouselNavBtn}
            aria-label="نظر قبلی"
            onClick={() => api?.scrollPrev()}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
              <path
                d="m9 6 6 6-6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <div className={styles.carouselMeta}>
            <CarouselDots className={styles.carouselDots} />
            <CarouselCounter
              className={styles.carouselCounter}
              format={(_current, count) => (
                <>
                  <span>{faCount(activeSlide)}</span>
                  <span> از </span>
                  <span>{faCount(count)}</span>
                </>
              )}
            />
          </div>

          <button
            type="button"
            className={styles.carouselNavBtn}
            aria-label="نظر بعدی"
            onClick={() => api?.scrollNext()}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
              <path
                d="m15 6-6 6 6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </HomeEntrance>
  );
}
