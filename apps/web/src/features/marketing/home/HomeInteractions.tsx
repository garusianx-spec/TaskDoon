'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { TEAM_PACKAGE_CATALOG } from '@taskin/contracts';
import {
  AddIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckIcon,
  HomeIcon,
  MessagesIcon,
  PeopleIcon,
  TaskSquareIcon,
} from '@/components/icons';
import { SiteLink } from '../components/SiteLink';
import { trackCtaClick } from '@/lib/analytics';

const signup = '/feed?intent=signup';
const demo = '/demo-request';
const fa = new Intl.NumberFormat('fa-IR');

export function HomeActions({ placement }: { placement: 'hero' | 'closing' }) {
  const label = 'ایجاد فضای کاری رایگان';
  return (
    <div className="td-actions flex flex-wrap items-center justify-center gap-3">
      <SiteLink
        href={signup}
        className="td-button td-primary"
        onClick={() => trackCtaClick(placement === 'closing' ? 'footer' : 'hero', label, signup)}
      >
        {label} <ArrowLeftIcon size={18} />
      </SiteLink>
      <SiteLink
        href={demo}
        className="td-button td-secondary"
        onClick={() => trackCtaClick(placement === 'closing' ? 'footer' : 'hero', 'درخواست دمو', demo)}
      >
        درخواست دمو
      </SiteLink>
    </div>
  );
}

export function Reveal({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={false}
      whileInView={reduce ? undefined : { y: [12, 0], opacity: [0.85, 1] }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function PreviewTabs({
  labels,
  name,
  render,
}: {
  labels: string[];
  name: string;
  render: (selected: number) => ReactNode;
}) {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const reduce = useReducedMotion();

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const direction = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? labels.length - 1
          : direction
            ? (index + direction + labels.length) % labels.length
            : index;
    if (next === index) return;
    event.preventDefault();
    setSelected(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="td-tabs flex flex-wrap gap-1" role="tablist" aria-label={name}>
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={selected === index}
            tabIndex={selected === index ? 0 : -1}
            onKeyDown={(event) => move(event, index)}
            onClick={() => setSelected(index)}
          >
            {selected === index && (
              <motion.span
                aria-hidden="true"
                layoutId={reduce ? undefined : id}
                className="td-tab-indicator"
                transition={{ type: 'spring', stiffness: 440, damping: 38 }}
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>
      {labels.map((label, index) => (
        <div
          key={label}
          id={`${id}-panel-${index}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${index}`}
          tabIndex={0}
          hidden={selected !== index}
        >
          {selected === index && (
            <motion.div
              initial={reduce ? false : { opacity: 0.65, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
            >
              {render(selected)}
            </motion.div>
          )}
        </div>
      ))}
    </MotionConfig>
  );
}

const statuses = ['برای انجام', 'در حال انجام', 'انجام‌شده'];
const tasks = [
  [
    { title: 'جمع‌بندی بازخورد کاربران', tag: 'پژوهش', person: 'سارا', date: '۲۲ آذر' },
    { title: 'آماده‌سازی متن راهنما', tag: 'محتوا', person: 'نیما', date: '۲۴ آذر' },
  ],
  [
    { title: 'طراحی مسیر ساخت فضای کاری', tag: 'طراحی', person: 'مریم', date: '۲۰ آذر' },
    { title: 'بازبینی نسخهٔ آزمایشی', tag: 'محصول', person: 'علی', date: '۲۱ آذر' },
  ],
  [
    { title: 'تعریف دامنهٔ نسخهٔ اول', tag: 'محصول', person: 'نیما', date: '۱۶ آذر' },
    { title: 'ساخت برد انتشار', tag: 'هماهنگی', person: 'سارا', date: '۱۸ آذر' },
  ],
];
const newTask = { title: 'بازبینی متن دعوت همکاران', tag: 'محتوا', person: 'نیما', date: '۲۵ آذر' };

export function WorkspaceDemo() {
  const [created, setCreated] = useState(false);
  const groups = tasks.map((group, index) => (index === 0 && created ? [...group, newTask] : group));
  return (
    <div className="td-demo-frame">
      <div className="td-demo-top flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <TaskSquareIcon size={18} /> فضای کاری آبان
        </span>
        <span className="td-sample">دادهٔ نمونه</span>
      </div>
      <div className="td-demo-layout">
        <aside className="td-demo-sidebar" aria-label="بخش‌های فضای کاری نمونه">
          <span>
            <HomeIcon size={16} /> نمای کلی
          </span>
          <span className="td-demo-current">
            <TaskSquareIcon size={16} /> پروژه‌ها
          </span>
          <span>
            <MessagesIcon size={16} /> گفتگوها
          </span>
          <span>
            <PeopleIcon size={16} /> اعضای تیم
          </span>
        </aside>
        <div className="td-demo-body">
          <div className="td-demo-title">
            <span>پروژهٔ محصول</span>
            <h2>انتشار نسخهٔ جدید</h2>
          </div>
          <PreviewTabs
            name="نمای فضای کاری نمونه"
            labels={['برد کانبان', 'فهرست کارها', 'گفتگو']}
            render={(view) => {
              if (view === 2)
                return (
                  <div className="td-chat">
                    <div className="td-message">
                      <strong>نیما</strong>
                      <p>تا ۲۵ آذر متن دعوت همکاران رو بازبینی می‌کنی؟</p>
                    </div>
                    <button
                      type="button"
                      className="td-button td-secondary"
                      onClick={() => setCreated(true)}
                      disabled={created}
                    >
                      {created ? <CheckIcon size={18} /> : <AddIcon size={18} />}
                      {created ? 'به برد اضافه شد' : 'تبدیل پیام به تسک'}
                    </button>
                    <p role="status">
                      {created ? 'تسک «بازبینی متن دعوت همکاران» در ستون «برای انجام» قرار گرفت.' : ''}
                    </p>
                  </div>
                );
              if (view === 1)
                return (
                  <ul className="td-task-list">
                    {groups.flatMap((group, index) =>
                      group.map((task) => (
                        <li key={task.title}>
                          <strong>{task.title}</strong>
                          <span>{statuses[index]}</span>
                          <span>{task.date}</span>
                        </li>
                      )),
                    )}
                  </ul>
                );
              return (
                <div className="td-kanban">
                  {groups.map((group, index) => (
                    <div className="td-kanban-column" key={statuses[index]}>
                      <div className="td-column-title">
                        <i aria-hidden="true" data-stage={index} />
                        <strong>{statuses[index]}</strong>
                        <span>{fa.format(group.length)}</span>
                      </div>
                      {group.map((task) => (
                        <article key={task.title} className="td-task">
                          <span className="td-task-tag" data-stage={index}>
                            {task.tag}
                          </span>
                          <h3>{task.title}</h3>
                          <div className="td-task-meta">
                            <span className="td-avatar">{task.person}</span>
                            <span>
                              <CalendarIcon size={13} /> {task.date}
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>
                  ))}
                </div>
              );
            }}
          />
        </div>
      </div>
    </div>
  );
}

const workflows = [
  {
    title: 'از بازخورد تا انتشار',
    text: 'بازخوردها را جمع کنید، کارهای نسخهٔ بعد را اولویت‌بندی کنید و انتشار را در یک برد دنبال کنید.',
    rows: ['جمع‌بندی بازخورد نسخهٔ آزمایشی', 'اولویت‌بندی کارهای انتشار', 'هماهنگی روز انتشار'],
    states: [2, 1, 0],
  },
  {
    title: 'اسپرینت را با کارهای روشن شروع کنید',
    text: 'باگ‌ها و کارهای فنی را با مسئول، اولویت و موعد مشخص پیگیری کنید.',
    rows: ['رفع خطای بارگذاری فایل', 'بازبینی تغییرات اعلان‌ها', 'تست مسیر دعوت اعضا'],
    states: [1, 2, 0],
  },
  {
    title: 'پیشرفت پروژه‌ها را یک‌جا ببینید',
    text: 'وضعیت کارهای هر تیم و موعدهای نزدیک را مرور کنید تا بدانید کجا به هماهنگی نیاز است.',
    rows: ['تأیید برنامهٔ انتشار', 'هماهنگی آموزش تیم فروش', 'مرور پیشرفت پروژهٔ آبان'],
    states: [2, 0, 1],
  },
];

export function WorkflowShowcase() {
  return (
    <PreviewTabs
      name="جریان کار تیم‌ها"
      labels={['تیم محصول', 'تیم فنی', 'مدیریت']}
      render={(selected) => {
        const flow = workflows[selected]!;
        return (
          <div className="td-workflow-panel">
            <div>
              <h3>{flow.title}</h3>
              <p>{flow.text}</p>
            </div>
            <ul className="td-task-list">
              {flow.rows.map((row, index) => (
                <li key={row}>
                  <strong>{row}</strong>
                  <span className="td-task-tag" data-stage={flow.states[index]}>
                    {statuses[flow.states[index]!]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      }}
    />
  );
}

const plans = [
  {
    name: 'رایگان',
    subtitle: 'استارتر برای تیم‌های کوچک',
    features: ['تا ۵ کاربر', 'برد کانبان و گفتگوی تیمی', 'بدون نیاز به کارت بانکی'],
    cta: 'شروع رایگان',
    href: signup,
  },
  {
    name: 'حرفه‌ای',
    subtitle: 'برای تیم‌های در حال رشد',
    features: ['بسته‌های ۱۰ تا ۱۰۰ کاربر', 'نقش‌ها و دسترسی‌های فضای کاری', 'فضای بیشتر برای فایل‌های تیم'],
    cta: 'مشاهدهٔ بسته‌های حرفه‌ای',
    href: '/pricing',
  },
  {
    name: 'سازمانی',
    subtitle: 'برای تیم‌های بزرگ و چنددپارتمانی',
    features: ['بررسی نیاز و ظرفیت سازمان', 'مدیریت اعضا و دسترسی‌ها', 'جلسهٔ دمو برای تیم شما'],
    cta: 'درخواست دمو',
    href: demo,
  },
];

export function HomePricing() {
  const [yearly, setYearly] = useState(false);
  const teamPrice = TEAM_PACKAGE_CATALOG[10];
  return (
    <>
      <div className="td-billing td-tabs" role="group" aria-label="دورهٔ پرداخت">
        <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
          ماهانه
        </button>
        <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
          سالانه
        </button>
        <span>۲ ماه رایگان</span>
      </div>
      <div className="td-plans">
        {plans.map((plan, index) => (
          <article key={plan.name} className={index === 1 ? 'td-plan td-plan-featured' : 'td-plan'}>
            <h3>{plan.name}</h3>
            <p>{plan.subtitle}</p>
            <div className="td-price" aria-live={index === 1 ? 'polite' : undefined}>
              {index === 1 ? (
                <>
                  <span>از </span>
                  <strong>{fa.format((yearly ? teamPrice.yearly : teamPrice.monthly) / 10)}</strong>
                  <span> تومان / {yearly ? 'سال' : 'ماه'}</span>
                </>
              ) : (
                <strong>{index === 0 ? 'رایگان' : 'استعلام قیمت'}</strong>
              )}
            </div>
            <ul>
              {plan.features.map((feature) => (
                <li key={feature}>
                  <CheckIcon size={18} />
                  {feature}
                </li>
              ))}
            </ul>
            <SiteLink
              href={plan.href}
              className={`td-button ${index === 1 ? 'td-primary' : 'td-secondary'}`}
              onClick={() => trackCtaClick('pricing', plan.cta, plan.href)}
            >
              {plan.cta}
              <ArrowLeftIcon size={17} />
            </SiteLink>
          </article>
        ))}
      </div>
    </>
  );
}
