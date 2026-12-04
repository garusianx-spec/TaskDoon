import Image from 'next/image';
import type { PublishedSiteDocument } from '@taskin/contracts';
import { asText } from '@/lib/site-utils';
import {
  AddIcon,
  ArrowLeftIcon,
  CheckIcon,
  CloseIcon,
  MessagesIcon,
  PeopleIcon,
  TaskSquareIcon,
} from '@/components/icons';
import { SiteLink } from '../components/SiteLink';
import { HomeActions, HomePricing, Reveal, WorkflowShowcase, WorkspaceDemo } from './HomeInteractions';
import './taskdoon-home.css';

const defaultFaqs = [
  {
    question: 'آیا می‌توانیم رایگان شروع کنیم؟',
    answer: 'بله. تا ۵ نفر می‌توانید با پلن رایگان کار کنید. برای ساخت فضای کاری به کارت بانکی نیاز ندارید.',
  },
  {
    question: 'چه کسانی به اطلاعات فضای کاری دسترسی دارند؟',
    answer:
      'دسترسی به فضای کاری و پروژه‌ها بر اساس عضویت، نقش و مجوز کاربران تعیین می‌شود. برای جزئیات بیشتر، صفحهٔ امنیت و دسترسی‌ها را ببینید.',
    link: { href: '/security', label: 'امنیت و دسترسی‌ها' },
  },
  {
    question: 'چطور از ترلو یا جیرا مهاجرت کنیم؟',
    answer:
      'برای بررسی روش انتقال، تعداد پروژه‌ها و ساختار بردهای فعلی‌تان را در فرم دمو بنویسید. تیم تسک‌دون می‌تواند مسیر مناسب را با شما بررسی کند.',
    link: { href: '/demo-request', label: 'هماهنگی جلسهٔ دمو' },
  },
  {
    question: 'پشتیبانی فارسی دارید؟',
    answer: 'بله. سؤال‌های خود را به فارسی از طریق فرم تماس بفرستید یا راهنماهای فارسی تسک‌دون را بخوانید.',
    link: { href: '/contact', label: 'تماس با پشتیبانی' },
  },
];

export function TaskDoonHome({ faqs }: { faqs: PublishedSiteDocument[] }) {
  const questions = [
    ...defaultFaqs,
    ...faqs
      .filter((faq) => !defaultFaqs.some((entry) => entry.question === faq.title))
      .slice(0, 3)
      .map((faq) => ({
        question: faq.title,
        answer: asText(faq.data.answer, faq.description),
        link: undefined,
      })),
  ];
  return (
    <div className="td-home" data-home-redesign>
      <section className="td-hero td-wrap" aria-labelledby="td-title">
        <div className="td-hero-copy text-center">
          <h1 id="td-title">
            همه کارهای تیمت،
            <br />
            <em>یک‌جا و منظم</em>
          </h1>
          <p>
            گفتگوها را به کارهای قابل پیگیری تبدیل کنید، پروژه‌ها را پیش ببرید و همیشه بدانید قدم بعدی با
            کیست.
          </p>
          <HomeActions placement="hero" />
          <small>
            <CheckIcon size={16} /> رایگان تا ۵ کاربر <span aria-hidden="true">·</span> بدون نیاز به کارت
            بانکی
          </small>
        </div>
        <WorkspaceDemo />
      </section>

      <section className="td-wrap td-section" aria-labelledby="td-problem">
        <Reveal>
          <h2 id="td-problem">وقتی کارها یک‌جا باشند، قدم بعدی روشن است.</h2>
          <div className="td-comparison">
            <article>
              <h3>
                <CloseIcon size={21} /> کارها بین چند ابزار پراکنده‌اند
              </h3>
              <p>
                توافق‌ها در چت گم می‌شوند، فایل‌های اکسل چند نسخه دارند و برای فهمیدن وضعیت هر کار باید دوباره
                پیام بدهید.
              </p>
            </article>
            <article>
              <h3>
                <CheckIcon size={21} /> گفتگو و کار در تسک‌دون کنار هم‌اند
              </h3>
              <p>
                تصمیم‌ها را به تسک تبدیل کنید. مسئول، موعد تحویل و وضعیت هر کار در همان پروژه دیده می‌شود.
              </p>
            </article>
          </div>
        </Reveal>
      </section>

      <section className="td-wrap td-section" id="home-features" aria-labelledby="td-features">
        <h2 id="td-features">از اولین گفتگو تا آخرین کار</h2>
        <p className="td-intro">
          هر چیزی که برای پیش بردن یک پروژه نیاز دارید، در فضای کاری تیم کنار هم است.
        </p>
        <div className="td-bento">
          <article className="td-feature td-feature-board">
            <TaskSquareIcon size={24} />
            <h3>مدیریت وظایف و برد کانبان</h3>
            <p>
              کارها را با مسئول و موعد مشخص روی برد بچینید. وضعیت هر تسک با جابه‌جایی بین ستون‌ها به‌روز
              می‌شود.
            </p>
            <Image
              className="td-board-image"
              src="/marketing/kanban.png"
              alt="برد کانبان تسک‌دون با دادهٔ نمونه"
              width={1440}
              height={960}
              sizes="(max-width: 700px) 90vw, 630px"
            />
          </article>
          <article className="td-feature td-feature-chat">
            <MessagesIcon size={24} />
            <h3>تبدیل پیام به تسک</h3>
            <p>قرارهای کاری را از دل گفتگو به کارهای قابل پیگیری تبدیل کنید.</p>
            <div className="td-feature-sample" aria-hidden="true">
              <span>«متن صفحهٔ انتشار رو بازبینی کنیم.»</span>
              <span>
                <AddIcon size={16} /> تبدیل به تسک
              </span>
            </div>
          </article>
          <article className="td-feature">
            <PeopleIcon size={24} />
            <h3>فضاهای کاری و دپارتمان‌ها</h3>
            <p>برای هر تیم فضای کاری تعریف کنید، اعضا را دعوت کنید و دسترسی‌ها را بر اساس نقش تنظیم کنید.</p>
          </article>
          <article className="td-feature">
            <TaskSquareIcon size={24} />
            <h3>گزارش پیشرفت و شفافیت تیمی</h3>
            <p>
              کارهای تکمیل‌شده، وظایف باز و موعدهای نزدیک را مرور کنید تا بدانید کدام پروژه به توجه نیاز دارد.
            </p>
          </article>
        </div>
      </section>

      <section className="td-wrap td-section" id="home-workflow" aria-labelledby="td-workflow">
        <h2 id="td-workflow">هر تیم، جریان کار خودش را دارد</h2>
        <p className="td-intro">یک نمونه از کار روزمرهٔ هر تیم را ببینید.</p>
        <div className="td-workflows">
          <WorkflowShowcase />
        </div>
      </section>

      <section className="td-wrap td-section" id="home-pricing" aria-labelledby="td-pricing">
        <h2 id="td-pricing">پلنی متناسب با اندازهٔ تیم</h2>
        <p className="td-intro">
          با تیم کوچک رایگان شروع کنید. وقتی تیم بزرگ‌تر شد، بستهٔ مناسب را انتخاب کنید.
        </p>
        <HomePricing />
      </section>

      <section className="td-wrap td-section td-faq" id="home-faq" aria-labelledby="td-faq">
        <div>
          <h2 id="td-faq">سوالات متداول</h2>
          <SiteLink href="/contact" className="td-inline-link">
            پرسش دیگری دارید؟ <ArrowLeftIcon size={17} />
          </SiteLink>
        </div>
        <div>
          {questions.map(({ question, answer, link }) => (
            <details key={question} name="taskdoon-home-faq">
              <summary>
                {question}
                <AddIcon size={19} />
              </summary>
              <div>
                <p>{answer}</p>
                {link && (
                  <SiteLink href={link.href} className="td-inline-link">
                    {link.label}
                    <ArrowLeftIcon size={16} />
                  </SiteLink>
                )}
              </div>
            </details>
          ))}
        </div>
      </section>
      <section className="td-wrap td-section" aria-labelledby="td-close">
        <div className="td-closing text-center">
          <h2 id="td-close">اولین پروژهٔ تیم را بسازید</h2>
          <p>همکاران‌تان را دعوت کنید و کارهای پروژه را روی یک برد مشترک بچینید.</p>
          <HomeActions placement="closing" />
        </div>
      </section>
    </div>
  );
}
