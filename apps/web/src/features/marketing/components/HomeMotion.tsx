'use client';

import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Effect } from '@animate-ui/react/primitives/effects/effect';
import { useReducedMotion } from 'motion/react';
import styles from './HomeMotion.module.css';

export function HomeHeroMotion({ children }: { children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const image = Array.from(panel.current?.querySelectorAll('img') ?? []).find(
      (candidate) => candidate.getClientRects().length > 0,
    );
    let frame = 0;
    const markReady = () => {
      frame = requestAnimationFrame(() => setReady(true));
    };
    if (!image || image.complete) {
      markReady();
    } else {
      image.addEventListener('load', markReady, { once: true });
      image.addEventListener('error', markReady, { once: true });
    }
    return () => {
      image?.removeEventListener('load', markReady);
      image?.removeEventListener('error', markReady);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <Effect
      ref={panel}
      className={`home-preview-card ${styles.hero}`}
      data-home-hero-motion
      data-ready={ready}
      animate={ready ? 'visible' : 'hidden'}
      fade={reduce ? false : { initialOpacity: 0.88 }}
      slide={reduce ? false : { direction: 'up', offset: 16 }}
      zoom={reduce ? false : { initialScale: 0.98 }}
      transition={{ duration: reduce ? 0 : 0.5, ease: [0.2, 0.7, 0.3, 1] }}
    >
      {children}
    </Effect>
  );
}

export function HomePanelMotion({
  children,
  play = false,
  className,
  id,
}: {
  children: ReactNode;
  play?: boolean;
  className?: string;
  id?: string;
}) {
  const reduce = useReducedMotion();
  if (!play || reduce)
    return (
      <div id={id} className={className} data-home-scene data-playing={false}>
        {children}
      </div>
    );
  return (
    <Effect
      id={id}
      className={`${styles.panel} ${className ?? ''}`}
      data-home-scene
      data-playing
      fade={{ initialOpacity: 0.72 }}
      slide={{ direction: 'up', offset: 10 }}
      transition={{ duration: 0.23, ease: [0.2, 0.7, 0.3, 1] }}
    >
      {children}
    </Effect>
  );
}

export function HomeEntrance({
  children,
  enabled,
  index = 0,
  asChild = false,
  offset = 10,
}: {
  children: ReactElement;
  enabled: boolean;
  index?: number;
  asChild?: boolean;
  offset?: number;
}) {
  const reduce = useReducedMotion();
  if (!enabled || reduce) return children;
  return (
    <Effect
      asChild={asChild}
      inView
      inViewOnce
      data-home-entrance
      className={styles.entry}
      delay={Math.min(index * 40, 120)}
      fade={{ initialOpacity: 0.92 }}
      slide={offset ? { direction: 'up', offset } : false}
      transition={{ duration: 0.28, ease: [0.2, 0.7, 0.3, 1] }}
    >
      {children}
    </Effect>
  );
}
