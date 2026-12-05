'use client';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import type { PublishedSiteDocument, SiteMediaRef, SiteSection } from '@taskin/contracts';
import { asText, shouldOptimizeSiteImage, siteDate, siteMediaHref, sitePath } from '@/lib/site-utils';
import { ArrowLeftIcon, ShieldIcon, PeopleIcon, CalendarIcon } from '@/components/icons';
import { SiteLink } from '@/features/marketing/components/SiteLink';
import { FaqList } from '@/features/marketing/components/FaqList';
import { PricingPlans } from '@/features/marketing/components/PricingPlans';
import { ProductJourney } from '@/features/marketing/components/ProductJourney';
import { WorkspacePreview } from '@/features/marketing/components/WorkspacePreview';
import { BlogCard } from './BlogCard';
import { HomeFeatureGrid } from './HomeFeatureGrid';
import { HomeEntrance, HomeHeroMotion } from './HomeMotion';
import { HomeFaq } from './HomeFaq';
import { HomeTestimonialsCarousel } from './HomeTestimonialsCarousel';
import motionStyles from './HomeMotion.module.css';
import { trackCtaClick } from '@/lib/analytics';

const FEATURE_PREVIEWS = new Map([
  ['tasks', '/marketing/tasks.png'],
  ['chat', '/marketing/chat.png'],
  ['notes', '/marketing/notes.png'],
  ['calendar', '/marketing/calendar.png'],
]);

function Media({ media, priority = false }: { media: SiteMediaRef; priority?: boolean }) {
  return siteMediaHref(media.src) ? (
    <Image
      src={media.src}
      alt={media.alt}
      width={media.width ?? 1440}
      height={media.height ?? 960}
      sizes="(max-width: 768px) 94vw, 1160px"
      preload={priority}
      unoptimized={!shouldOptimizeSiteImage(media.src)}
    />
  ) : null;
}
function Actions({
  section,
  isHero = false,
  animate,
}: {
  section: SiteSection;
  isHero?: boolean;
  animate: boolean;
}) {
  return (
    <div className="home-actions-wrap">
      <div
        className={`marketing-actions home-actions ${isHero ? motionStyles.heroActions : ''} ${animate ? motionStyles.cta : ''}`}
      >
        {section.cta && (
          <SiteLink
            href={section.cta.href === '/feed' ? '/feed?intent=signup' : section.cta.href}
            className="marketing-button marketing-button-primary"
            onClick={() => {
              trackCtaClick(
                isHero ? 'hero' : 'features',
                section.cta?.label ?? '',
                section.cta?.href === '/feed' ? '/feed?intent=signup' : (section.cta?.href ?? ''),
              );
            }}
          >
            {section.cta.label}
            <ArrowLeftIcon size={18} />
          </SiteLink>
        )}
        {section.secondaryCta && (
          <SiteLink href={section.secondaryCta.href} className="marketing-button marketing-button-secondary">
            {section.secondaryCta.label}
          </SiteLink>
        )}
      </div>
      {isHero && (
        <div className={`home-microcopy ${motionStyles.heroMicrocopy}`}>
          <span>شروع فوری در ۳۰ ثانیه</span>
          <span className="home-microcopy-dot" aria-hidden="true">
            •
          </span>
          <span>بدون نیاز به ثبت کارت بانکی</span>
          <span className="home-microcopy-dot" aria-hidden="true">
            •
          </span>
          <span>پلن پایه رایگان برای تیم‌های نوپا</span>
        </div>
      )}
    </div>
  );
}
function Heading({ section, hero = false }: { section: SiteSection; hero?: boolean }) {
  const Tag = hero ? 'h1' : 'h2';
  return (
    <div className="home-heading">
      <Tag>{section.title}</Tag>
      {section.description && <p>{section.description}</p>}
    </div>
  );
}

function Trust({ animate }: { animate: boolean }) {
  return (
    <HomeEntrance enabled={animate} offset={8}>
      <div className="home-trust">
        <div>
          <h2>همکاری، با دسترسی‌های روشن</h2>
          <p>عضویت، مسئولیت و دسترسی در همان فضایی تعریف می‌شوند که کار اتفاق می‌افتد.</p>
          <SiteLink href="/security">
            آشنایی با امنیت و دسترسی‌ها
            <ArrowLeftIcon size={18} />
          </SiteLink>
        </div>
        <ul>
          <li>
            <ShieldIcon size={22} />
            <span>
              <strong>ورود با تأیید شماره موبایل</strong>کد یک‌بارمصرف و امکان مدیریت نشست‌های حساب
            </span>
          </li>
          <li>
            <PeopleIcon size={22} />
            <span>
              <strong>نقش‌های مشخص برای اعضا</strong>کنترل دسترسی در سطح فضای کاری
            </span>
          </li>
          <li>
            <CalendarIcon size={22} />
            <span>
              <strong>فارسی، در جریان روزانهٔ کار</strong>رابط راست‌به‌چپ و تقویم هجری شمسی
            </span>
          </li>
        </ul>
      </div>
    </HomeEntrance>
  );
}

/** Published sections keep their IDs, content, visibility and ordering. Sample proof is never promoted. */
export function HomeSection({
  section,
  documents,
  isPrimary,
}: {
  section: SiteSection;
  documents: PublishedSiteDocument[];
  isPrimary: boolean;
}) {
  const isHome = usePathname() === '/';
  const Faq = isHome ? HomeFaq : FaqList;
  const items = section.items ?? [];
  const wrap = (children: ReactNode, className = '') => (
    <section id={section.id} className={`home-section home-${section.type} ${className}`}>
      <div className="home-container">{children}</div>
    </section>
  );
  if (section.type === 'hero') {
    const preview = section.media ? (
      <div className="home-authored-hero-media">
        <Media media={section.media} priority={isPrimary} />
      </div>
    ) : (
      <WorkspacePreview animate={isHome} />
    );
    return (
      <section id={section.id} className="home-hero">
        <div className="home-hero-ambient" aria-hidden="true" />
        <div className="home-container">
          <div className="home-hero-copy">
            {Boolean(section.data?.badge) && (
              <div className="home-hero-badge-wrap">
                <span className="home-hero-badge">
                  <span className="home-hero-badge-dot" aria-hidden="true" />
                  {String(section.data?.badge)}
                </span>
              </div>
            )}
            <Heading section={section} hero={isPrimary} />
            <Actions section={section} isHero={isPrimary} animate={isHome} />
          </div>
          <div className="home-preview-wrapper">
            <div className="home-preview-glow" aria-hidden="true" />
            {isHome && isPrimary ? (
              <HomeHeroMotion>{preview}</HomeHeroMotion>
            ) : (
              <div className="home-preview-card">{preview}</div>
            )}
          </div>
          <div className="home-metrics-bar" role="region" aria-label="شاخص‌های عملکردی تسک‌دون">
            <div className="home-metric-item">
              <span className="home-metric-val">۳×</span>
              <span className="home-metric-lbl">سرعت تصمیم‌گیری تا اقدام اجرایی</span>
            </div>
            <div className="home-metric-divider" aria-hidden="true" />
            <div className="home-metric-item">
              <span className="home-metric-val">۲ تقویم</span>
              <span className="home-metric-lbl">انعطاف در هماهنگی شمسی و میلادی</span>
            </div>
            <div className="home-metric-divider" aria-hidden="true" />
            <div className="home-metric-item">
              <span className="home-metric-val">۱۰۰٪</span>
              <span className="home-metric-lbl">یکپارچگی گفتگو، اسناد و وظایف</span>
            </div>
          </div>
        </div>
      </section>
    );
  }
  if (section.type === 'steps' && section.data?.workflow === 'message-to-task')
    return wrap(
      <>
        <Heading section={section} />
        <ProductJourney animate={isHome} />
      </>,
      'home-workflow',
    );
  if (section.type === 'benefits' || section.type === 'steps')
    return wrap(
      <>
        <HomeEntrance enabled={isHome && section.type === 'steps'} offset={8}>
          <div>
            <Heading section={section} />
          </div>
        </HomeEntrance>
        <div className={`home-outcomes ${section.type === 'steps' ? 'home-start-steps' : ''}`}>
          {items.map((item, index) => (
            <HomeEntrance enabled={isHome} key={item.id ?? index} index={index}>
              <article className={isHome && section.type === 'steps' ? motionStyles.stepCard : undefined}>
                {section.type === 'steps' && (
                  <span className={`home-step-number ${isHome ? motionStyles.stepNumber : ''}`}>
                    {new Intl.NumberFormat('fa-IR').format(index + 1)}
                  </span>
                )}
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            </HomeEntrance>
          ))}
        </div>
      </>,
    );
  if (isHome && section.type === 'feature-grid' && section.data?.presentation === 'home-feature-grid')
    return wrap(
      <>
        <Heading section={section} />
        <HomeFeatureGrid items={items} renderMedia={(item) => item.media && <Media media={item.media} />} />
      </>,
    );
  if (section.type === 'feature-grid')
    return wrap(
      <>
        <Heading section={section} />
        <div className="home-capabilities">
          {items.map((item, index) => {
            const fallback = FEATURE_PREVIEWS.get(item.id ?? '');
            const media =
              item.media ??
              (fallback && {
                src: fallback,
                alt: `${item.title} در محیط تسک‌دون، با دادهٔ نمونه`,
                width: 1440,
                height: 960,
              });
            return (
              <article key={item.id ?? index}>
                <div className="home-capability-copy">
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  {item.href && (
                    <SiteLink href={item.href}>
                      بررسی این قابلیت
                      <ArrowLeftIcon size={18} />
                    </SiteLink>
                  )}
                </div>
                {media && (
                  <div className="home-capability-media">
                    <Media media={media} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </>,
    );
  if (section.type === 'image-text' && section.data?.workflow === 'message-to-task')
    return wrap(
      <>
        <Heading section={section} />
        <ProductJourney animate={isHome} />
      </>,
      'home-workflow',
    );
  if (section.type === 'product-preview')
    return wrap(
      <>
        <Heading section={section} />
        <WorkspacePreview animate={isHome} />
      </>,
    );
  if (section.type === 'video') {
    const video = siteMediaHref(section.data?.videoUrl);
    if (!video)
      return wrap(
        <>
          <Heading section={section} />
          <ProductJourney animate={isHome} />
        </>,
        'home-workflow',
      );
    const player = (
      <video
        className="marketing-video"
        controls
        preload="metadata"
        src={video}
        aria-label={section.title ?? 'معرفی تسک‌دون'}
      >
        <track
          kind="captions"
          src={siteMediaHref(section.data?.captions) ?? undefined}
          srcLang="fa"
          label="فارسی"
        />
      </video>
    );
    return wrap(
      <>
        <Heading section={section} />
        {isHome ? (
          <div className={motionStyles.videoFrame}>
            {player}
            <HomeEntrance enabled asChild offset={0}>
              <span className={motionStyles.videoUnderline} aria-hidden="true" />
            </HomeEntrance>
          </div>
        ) : (
          player
        )}
      </>,
    );
  }
  if (section.type === 'logos')
    return items.length
      ? wrap(
          <div className={motionStyles.logosSection}>
            {section.title && <p className={motionStyles.logosHeading}>{section.title}</p>}
            <HomeEntrance enabled={isHome} offset={8}>
              <div className={motionStyles.logosMarquee} dir="ltr">
                <div className={motionStyles.logosMarqueeTrack}>
                  {[0, 1].map((copy) => (
                    <ul
                      key={copy}
                      className={motionStyles.logosGroup}
                      aria-hidden={copy === 1 ? 'true' : undefined}
                    >
                      {items.map((item, index) => {
                        const logoSrc = startupLogoSrc(item.id);
                        return (
                          <li className={motionStyles.logoItem} key={`${copy}-${item.id ?? index}`}>
                            {item.media ? (
                              <Media media={item.media} />
                            ) : logoSrc ? (
                              item.id === 'torob' ? (
                                <span className={motionStyles.logoWithLabel}>
                                  <img
                                    src={logoSrc}
                                    alt={copy === 1 ? '' : item.title}
                                    className={`${motionStyles.logoImage} ${motionStyles.logoImageMark}`}
                                    loading="eager"
                                    decoding="async"
                                  />
                                  <span className={motionStyles.logoWordmark}>ترب</span>
                                </span>
                              ) : (
                                <img
                                  src={logoSrc}
                                  alt={copy === 1 ? '' : item.title}
                                  className={`${motionStyles.logoImage} ${
                                    item.id === 'divar' ? motionStyles.logoImageSquare : ''
                                  }`}
                                  loading="eager"
                                  decoding="async"
                                />
                              )
                            ) : (
                              <span>{item.title}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ))}
                </div>
              </div>
            </HomeEntrance>
          </div>,
          'home-logos-section',
        )
      : null;
  if (section.type === 'testimonials')
    return section.data?.sampleContent === true
      ? wrap(<Trust animate={isHome} />, 'home-trust-section')
      : items.length
        ? wrap(
            <>
              <Heading section={section} />
              <HomeTestimonialsCarousel items={items} animate={isHome} />
            </>,
            'home-testimonials-section',
          )
        : wrap(<Trust animate={isHome} />, 'home-trust-section');
  if (section.type === 'pricing-preview')
    return wrap(
      <>
        <div className="home-section-title-row">
          <Heading section={section} />
          <SiteLink className="home-text-link" href="/pricing">
            مقایسهٔ طرح‌ها
            <ArrowLeftIcon size={18} />
          </SiteLink>
        </div>
        <PricingPlans
          animatePreview={isHome}
          documents={documents.filter((document) => document.kind === 'pricing')}
        />
      </>,
    );
  if (section.type === 'faq')
    return wrap(
      <div className="home-faq-layout">
        <div>
          <Heading section={section} />
          <p className="home-faq-contact">
            پاسخ دیگری لازم دارید؟ <SiteLink href="/contact">پرسش خود را بپرسید</SiteLink>
          </p>
        </div>
        <Faq
          documents={documents
            .filter(
              (document) =>
                document.kind === 'faq' &&
                (!asText(section.data?.category) || document.data.category === section.data?.category),
            )
            .slice(0, typeof section.data?.limit === 'number' ? section.data.limit : 6)}
        />
      </div>,
    );
  if (section.type === 'content-grid') {
    const source = asText(section.data?.source, 'article');
    const articles = documents
      .filter((document) => document.kind === source)
      .slice(0, typeof section.data?.limit === 'number' ? section.data.limit : 3);
    return wrap(
      <>
        <div className="home-section-title-row">
          <Heading section={section} />
          <Actions section={section} animate={isHome} />
        </div>
        <div className={`home-articles ${motionStyles.homeArticles}`}>
          {articles.map((article, index) => (
            <HomeEntrance enabled={isHome} key={article.id} index={index}>
              {article.kind === 'article' ? (
                <BlogCard
                  document={article}
                  cover={
                    article.data.cover && typeof article.data.cover === 'object' ? (
                      <Media media={article.data.cover as SiteMediaRef} />
                    ) : undefined
                  }
                />
              ) : (
                <article>
                  {Boolean(article.data.cover) && typeof article.data.cover === 'object' && (
                    <div className="home-article-cover">
                      <Media media={article.data.cover as SiteMediaRef} />
                    </div>
                  )}
                  <time dateTime={article.publishedAt}>{siteDate(article.publishedAt)}</time>
                  <h3>
                    <SiteLink href={sitePath(article)}>
                      {article.title}
                      <ArrowLeftIcon size={18} />
                    </SiteLink>
                  </h3>
                  <p>{article.description}</p>
                </article>
              )}
            </HomeEntrance>
          ))}
        </div>
        {!articles.length && (
          <div className="home-editorial-empty">
            <h3>نوشته‌های تازه، پس از انتشار اینجا هستند</h3>
            <p>در این بخش فقط محتوای منتشرشدهٔ تیم تسک‌دون نمایش داده می‌شود.</p>
            <SiteLink href="/features">
              تا آن زمان، امکانات محصول را بشناسید
              <ArrowLeftIcon size={17} />
            </SiteLink>
          </div>
        )}
      </>,
    );
  }
  if (section.type === 'cta')
    return wrap(
      <HomeEntrance enabled={isHome} offset={8}>
        <div className="home-closing">
          <Heading section={section} />
          <Actions section={section} animate={isHome} />
        </div>
      </HomeEntrance>,
    );
  return null;
}

const STARTUP_LOGOS = new Set([
  'divar',
  'digikala',
  'snapp',
  'tapsi',
  'cafebazaar',
  'alibaba',
  'snappfood',
  'filimo',
  'torob',
  'arvancloud',
]);

function startupLogoSrc(id?: string): string | null {
  return id && STARTUP_LOGOS.has(id) ? `/marketing/logos/${id}.svg` : null;
}
