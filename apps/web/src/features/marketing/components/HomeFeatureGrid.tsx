'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { Effect } from '@animate-ui/react/primitives/effects/effect';
import { useInView, useReducedMotion } from 'motion/react';
import type { SiteSection } from '@taskin/contracts';
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckIcon,
  MessagesIcon,
  NotebookIcon,
  RefreshIcon,
  TaskSquareIcon,
} from '@/components/icons';
import { SiteLink } from './SiteLink';
import styles from './HomeFeatureGrid.module.css';

type Item = NonNullable<SiteSection['items']>[number];

const task = 'بازبینی صفحهٔ معرفی محصول';
const calendarItem: Item = {
  id: 'calendar',
  title: 'تقویم شمسی و برنامه‌ریزی تیم',
  description: 'رویدادها و موعد تحویل کارها را در تقویم شمسی ببینید و برای روزهای پیش رو برنامه‌ریزی کنید.',
  href: '/features/calendar',
};

function Board({ final }: { final: boolean }) {
  return (
    <div className={styles.board} data-feature-board data-final={final}>
      <div className={styles.lane}>
        <span>
          <i />
          در حال انجام
        </span>
      </div>
      <div className={styles.lane}>
        <span>
          <i />
          انجام شد
        </span>
      </div>
      <div className={styles.task}>
        <TaskSquareIcon size={16} />
        <strong>{task}</strong>
      </div>
    </div>
  );
}

function Chat() {
  return (
    <div className={styles.chat} data-feature-message>
      <span className={styles.avatar}>سا</span>
      <div>
        <strong>سارا احمدی</strong>
        <p>صفحهٔ معرفی آماده است. نسخهٔ موبایل را بازبینی کنیم.</p>
      </div>
    </div>
  );
}

const days = ['۲۰', '۲۱', '۲۲', '۲۳', '۲۴', '۲۵', '۲۶'];
function Calendar({ final }: { final: boolean }) {
  return (
    <div className={styles.calendar}>
      <strong>آذر ۱۴۰۵</strong>
      <div className={styles.week}>
        {days.map((day) => (
          <span key={day} className={styles.day} data-picked={day === '۲۳'} data-final={final}>
            {day}
          </span>
        ))}
      </div>
    </div>
  );
}

function Note() {
  return (
    <div className={styles.note}>
      <strong>یادداشت جلسهٔ معرفی محصول</strong>
      <span>نسخهٔ موبایل را قبل از انتشار بررسی کنیم.</span>
      <span className={styles.checklist}>
        <CheckIcon size={14} /> ثبت جمع‌بندی جلسه
      </span>
    </div>
  );
}

const scenes = {
  tasks: { icon: TaskSquareIcon, title: 'بورد پروژه', Scene: Board, result: 'وظیفه انجام شد', detail: task },
  chat: {
    icon: MessagesIcon,
    title: 'گفت‌وگوی پروژه',
    Scene: Chat,
    result: 'پیام به وظیفه تبدیل شد',
    detail: task,
  },
  calendar: {
    icon: CalendarIcon,
    title: 'تقویم تیم',
    Scene: Calendar,
    result: 'رویداد ۲۳ آذر ثبت شد',
    detail: 'جلسهٔ بازبینی · ساعت ۱۰:۳۰',
  },
  notes: {
    icon: NotebookIcon,
    title: 'دفترچهٔ تیم',
    Scene: Note,
    result: 'یادداشت ذخیره شد',
    detail: 'صورت‌جلسهٔ معرفی محصول',
  },
};

type SceneKey = keyof typeof scenes;
const routes: Record<string, SceneKey> = {
  '/features/task-management': 'tasks',
  '/features/team-chat': 'chat',
  '/features/calendar': 'calendar',
  '/features/notes': 'notes',
};

function sceneKey(item: Item): SceneKey | undefined {
  if (item.id && Object.prototype.hasOwnProperty.call(scenes, item.id)) return item.id as SceneKey;
  return item.href && Object.prototype.hasOwnProperty.call(routes, item.href) ? routes[item.href] : undefined;
}

function Preview({ label, kind, media }: { label: string; kind: SceneKey | undefined; media: ReactNode }) {
  const visual = useRef<HTMLDivElement>(null);
  const seen = useInView(visual, { once: true, amount: 0.4 });
  const reduce = useReducedMotion();
  const [replay, setReplay] = useState(0);
  const id = useId();
  const active = seen || replay > 0;
  const scene = kind ? scenes[kind] : undefined;
  const Scene = scene?.Scene;
  const Icon = scene?.icon;
  const result = scene && (
    <div className={styles.result}>
      <span className={styles.resultIcon}>
        <CheckIcon size={17} />
      </span>
      <span>
        <strong>{scene.result}</strong>
        <small>{scene.detail}</small>
      </span>
    </div>
  );

  return (
    <div className={styles.preview} ref={visual} data-feature-preview={kind ?? 'media'}>
      <div
        key={replay}
        className={styles.stage}
        data-feature-stage
        data-playing={active && !reduce}
        aria-hidden={scene ? true : undefined}
      >
        {scene && Icon && Scene ? (
          <>
            <span className={styles.icon}>
              <Icon size={23} />
            </span>
            <div className={styles.window}>
              <header>
                <span>{scene.title}</span>
                <span className={styles.windowDots}>
                  <i />
                  <i />
                  <i />
                </span>
              </header>
              <Scene final={Boolean(reduce)} />
            </div>
            <div className={styles.foreground}>
              {active && !reduce ? (
                <Effect
                  fade
                  slide={{ direction: 'up', offset: 13 }}
                  transition={{ duration: 0.34, delay: 0.09, ease: [0.2, 0.7, 0.3, 1] }}
                >
                  {result}
                </Effect>
              ) : (
                <div className={styles.staticResult}>{result}</div>
              )}
            </div>
          </>
        ) : (
          <div className={styles.media}>
            {active && !reduce ? (
              <Effect
                fade={{ initialOpacity: 0.7 }}
                slide={{ direction: 'up', offset: 8 }}
                transition={{ duration: 0.4 }}
              >
                {media}
              </Effect>
            ) : (
              media
            )}
          </div>
        )}
      </div>
      {scene && (
        <span id={id} className="sr-only">
          پیش‌نمایش با دادهٔ نمونه. {scene.result}. {scene.detail}.
        </span>
      )}
      <button
        type="button"
        className={styles.replay}
        aria-label={`بازپخش پیش‌نمایش ${label}`}
        aria-describedby={scene ? id : undefined}
        onClick={() => setReplay((previous) => previous + 1)}
      >
        <RefreshIcon size={17} />
        <span>بازپخش</span>
      </button>
    </div>
  );
}

export function HomeFeatureGrid({
  items,
  renderMedia,
}: {
  items: readonly Item[];
  renderMedia: (item: Item) => ReactNode;
}) {
  const notesIndex = items.findIndex((item) => sceneKey(item) === 'notes');
  const calendarIndex = notesIndex < 0 ? items.length : notesIndex;
  const cards = items.some((item) => sceneKey(item) === 'calendar')
    ? items
    : [...items.slice(0, calendarIndex), calendarItem, ...items.slice(calendarIndex)];

  return (
    <div className={styles.grid} data-home-feature-grid>
      {cards.map((item, index) => {
        const kind = sceneKey(item);
        const media = kind ? null : renderMedia(item);
        return (
          <article className={styles.card} key={item.id ?? item.href ?? index}>
            {(kind || media) && <Preview label={item.title ?? ''} kind={kind} media={media} />}
            <div className={styles.copy}>
              <h3>{item.title}</h3>
              {item.description && <p>{item.description}</p>}
              {item.href && (
                <SiteLink href={item.href}>
                  بررسی این قابلیت <ArrowLeftIcon size={16} />
                </SiteLink>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
