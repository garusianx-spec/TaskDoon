'use client';

import { useId } from 'react';
import type { PublishedSiteDocument } from '@taskin/contracts';
import { asText } from '@/lib/site-utils';
import styles from './HomeMotion.module.css';

export function HomeFaq({ documents }: { documents: PublishedSiteDocument[] }) {
  const group = useId();
  return (
    <div className="marketing-faq-content">
      <div className="marketing-faq-list">
        {documents.map((document, index) => {
          const label = `${group}-question-${index}`;
          const panel = `${group}-answer-${index}`;
          return (
            <details
              className={`marketing-faq-item ${styles.faqItem}`}
              id={`faq-${document.slug}`}
              key={document.id}
              name={group}
              open={index === 0}
            >
              <summary id={label} aria-controls={panel} className="marketing-faq-trigger">
                {document.title}
                <span aria-hidden="true" />
              </summary>
              <div id={panel} role="region" aria-labelledby={label} className="marketing-faq-panel">
                <div>
                  <p>{asText(document.data.answer, document.description)}</p>
                </div>
              </div>
            </details>
          );
        })}
      </div>
      {!documents.length && (
        <p className="marketing-empty" role="status">
          پرسشی با این عبارت پیدا نشد. از راه فرم تماس با ما در ارتباط باشید.
        </p>
      )}
    </div>
  );
}
