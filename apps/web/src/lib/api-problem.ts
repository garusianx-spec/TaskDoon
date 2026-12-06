import type { ApiErrorCode } from '@taskin/contracts';
import { ApiProblem } from '@/lib/api-client';

/** What a failed call means to the person using the app, in Persian. */
const MESSAGES: Partial<Record<ApiErrorCode | 'NETWORK', string>> = {
  NETWORK: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.',
  SERVICE_UNAVAILABLE: 'سرور موقتاً پاسخ نمی‌دهد. چند لحظه دیگر دوباره تلاش کنید.',
  RATE_LIMITED: 'درخواست‌ها بیش از حد مجاز بود. کمی صبر کنید.',
  FORBIDDEN: 'اجازه انجام این کار را ندارید.',
  NOT_FOUND: 'این مورد دیگر وجود ندارد.',
  PRECONDITION_FAILED: 'همزمان کس دیگری این مورد را تغییر داده بود؛ آخرین نسخه بارگذاری شد.',
  CONFLICT: 'این تغییر با وضعیت فعلی سازگار نیست.',
  VALIDATION_FAILED: 'اطلاعات واردشده معتبر نیست.',
  AUTH_INVALID: 'تأیید ورود معتبر نیست؛ از ابتدا کد پیامکی تازه‌ای بگیرید.',
  AUTH_EXPIRED: 'مهلت تأیید ورود تمام شد؛ از ابتدا کد پیامکی تازه‌ای بگیرید.',
  OTP_INVALID: 'کد واردشده درست نیست.',
  OTP_EXPIRED: 'کد منقضی شده است؛ کد تازه‌ای بگیرید.',
  OTP_ATTEMPTS_EXCEEDED: 'تعداد تلاش‌ها بیش از حد مجاز شد؛ کد تازه‌ای بگیرید.',
  SIGNUP_TOKEN_INVALID: 'مهلت ثبت‌نام تمام شد؛ دوباره وارد شوید.',
  SMS_UNAVAILABLE: 'ارسال پیامک ممکن نشد. کمی بعد دوباره تلاش کنید.',
  PASSWORD_REQUIRED: 'ابتدا باید رمز مدیر تعیین کنید.',
  PASSWORD_INVALID: 'رمز عبور درست نیست.',
  PASSWORD_TOO_WEAK: 'رمز عبور ضعیف است؛ دست‌کم ۸ نویسه، با حروف و عدد یا نماد.',
  ACCOUNT_LOCKED: 'به‌دلیل تلاش‌های ناموفق، ورود با رمز موقتاً قفل شد.',
  STEP_UP_REQUIRED:
    'برای این کار دوباره هویت خود را تأیید کنید. اگر رمز تنظیم نکرده‌اید، دوباره با کد پیامکی وارد شوید.',
  WORKSPACE_NAME_MISMATCH: 'نام فضای کاری درست وارد نشده است.',
  PLAN_LIMIT_REACHED: 'به سقف طرح فعلی رسیده‌اید.',
  INVITATION_INVALID: 'این دعوت‌نامه معتبر نیست یا منقضی شده است.',
  INVITATION_ADDRESS_MISMATCH: 'این دعوت‌نامه برای شماره موبایل دیگری فرستاده شده است.',
  ALREADY_MEMBER: 'شما از قبل عضو این فضای کاری هستید.',
  UPLOAD_INVALID: 'فایل پذیرفته نشد: نوع یا حجم آن مجاز نیست.',
  SUBTASKS_CHANGED: 'فهرست زیروظیفه‌ها همزمان تغییر کرده بود؛ به‌روز شد.',
  MESSAGE_NOT_CONVERTIBLE: 'این پیام را نمی‌توان به وظیفه تبدیل کرد.',
  PROJECT_KEY_TAKEN: 'این کلید را پروژه دیگری دارد؛ کلید دیگری انتخاب کنید.',
  PRIVILEGE_ESCALATION: 'نمی‌توانید دسترسی بیشتر از دسترسی خودتان بدهید.',
  COLUMN_GONE: 'این ستون دیگر وجود ندارد؛ بورد به‌روز شد.',
  WORKFLOW_CATEGORY_REQUIRED: 'بورد باید دست‌کم یک ستون «برای انجام» و یک ستون «انجام شد» داشته باشد.',
  BOARD_CHANGED: 'بورد همزمان تغییر کرده بود؛ به‌روز شد.',
  ASSIGNEE_NO_ACCESS: 'مسئول انتخاب‌شده به این پروژه دسترسی ندارد.',
  DEPENDENCY_CYCLE: 'این پیوند وابستگی چرخه‌ای می‌سازد؛ دو وظیفه نمی‌توانند یکدیگر را مسدود کنند.',
  DEPENDENCY_EXISTS: 'این دو وظیفه از قبل به هم پیوند دارند.',
  DEPENDENCY_CROSS_PROJECT: 'فقط وظیفه‌های همین پروژه را می‌توان به هم پیوند داد.',
  CONVERSATION_ARCHIVED: 'این گفتگو بایگانی شده است.',
  POSTING_RESTRICTED: 'در این کانال فقط مدیران می‌توانند پیام بفرستند.',
  PASSWORD_RESET_REQUIRED: 'رمز عبور شما بازنشانی شده است؛ با پیوند بازنشانی، رمز تازه‌ای بگذارید.',
  RESET_TOKEN_INVALID: 'این پیوند بازنشانی دیگر معتبر نیست؛ پیوند تازه‌ای بخواهید.',
  PLATFORM_ADMIN_UNAVAILABLE: 'پنل مدیریت پلتفرم روی این سرور راه‌اندازی نشده است.',
  CREDENTIALS_INVALID: 'شماره موبایل یا رمز عبور درست نیست.',
  SMS_CONFIRMATION_REQUIRED: 'برای ادامه، این ورود را با کد پیامکی تأیید کنید.',
  ACCOUNT_SUSPENDED: 'حساب کاربری شما توسط مدیریت تسک‌دون معلق شده است. برای پیگیری با پشتیبانی تماس بگیرید.',
  ADMIN_SELF_ACTION: 'این اقدام روی حساب خودتان ممکن نیست.',
  ADMIN_TARGET_PROTECTED: 'این حساب مدیریت محافظت‌شده است و تغییر درخواستی مجاز نیست.',
  WORKSPACE_SUSPENDED: 'این فضای کاری توسط مدیریت تسک‌دون معلق شده است. فضاهای کاری دیگر شما در دسترس‌اند.',
  OWNERSHIP_TARGET_INVALID: 'مالک تازه باید عضو فعال این فضای کاری باشد و حساب کاربری‌اش فعال باشد.',
  ALREADY_OWNER: 'این عضو هم‌اکنون مالک این فضای کاری است.',
  SCHEDULED_MESSAGE_CLOSED: 'این پیام زمان‌بندی‌شده پیش‌تر ارسال یا لغو شده است.',
  SCHEDULE_LIMIT_REACHED: 'در هر گفتگو حداکثر ۱۰۰ پیام زمان‌بندی‌شده می‌تواند در انتظار باشد.',
  PROJECT_CHANNEL: 'اعضای کانال پروژه همان اعضای پروژه‌اند؛ آن‌ها را در خود پروژه اضافه یا حذف کنید.',
  EDIT_WINDOW_CLOSED: 'مهلت ویرایش این پیام گذشته است.',
  MESSAGE_GONE: 'این پیام حذف شده است.',
  NOTE_CATEGORY_IN_USE: 'این دفترچه هنوز یادداشت دارد.',
};

/** The text for an error code carried as data (a scheduled message's `failureCode`), if there is one. */
export function codeMessage(code: string | null): string | null {
  return code ? (MESSAGES[code as ApiErrorCode] ?? null) : null;
}

export function problemMessage(error: unknown, fallback = 'انجام این کار ممکن نشد.'): string {
  if (error instanceof ApiProblem) return MESSAGES[error.code] ?? error.body?.detail ?? fallback;
  return fallback;
}
