# راه‌اندازی حساب مشترک آزمون‌یار

این راهکار به GitHub Pages به‌علاوهٔ Cloudflare Workers و یک GitHub App محدود به مخزن نیاز دارد. صفحات ایستا به‌تنهایی امکان نوشتن امن در GitHub را ندارند. این پیاده‌سازی فقط با تنظیم مقادیر محلی/Secrets و استقرار Worker فعال می‌شود؛ تا پیش از آن، ثبت‌نام و همگام‌سازی واقعی کار نمی‌کنند.

## داده‌های عمومی و محدودیت‌ها

فایل `data/users.json` عمومی است و شامل شناسه، نام کاربری، نام نمایشی، نقش، زمان‌ها، تنظیمات، نتایج/تاریخچه و هش PBKDF2 به‌همراه salt اختصاصی است. رمز خام ذخیره نمی‌شود؛ pepper فقط در Cloudflare Secret قرار می‌گیرد. بااین‌حال، عموم می‌توانند هش‌ها را برای حدس آفلاین رمزهای ضعیف به‌کار ببرند. از رمز یکتا استفاده کنید و اطلاعات محرمانه را وارد نکنید. داده‌های قبلی و هش‌های قدیمی از تاریخچهٔ Git پاک نمی‌شوند.

یک فایل JSON عمومی، محدودیت اندازهٔ حدود ۹۵۰ کیلوبایت، تاریخچهٔ commit عمومی و نوشتن فایل کامل برای هر تغییر دارد؛ این معماری برای کاربر/ترافیک زیاد مناسب نیست. نرخ‌محدودکننده‌های ورود از bindingهای Cloudflare استفاده می‌کنند. تنظیمات حساب Cloudflare ممکن است هزینه/محدودیت متناسب با طرح آن حساب داشته باشد؛ بررسی هزینه‌ها و دسترس‌پذیری قابلیت‌ها در داشبورد Cloudflare بر عهدهٔ مالک حساب است.

## ۱. ساخت GitHub App

1. در GitHub به **Settings → Developer settings → GitHub Apps → New GitHub App** بروید.
2. نام یکتا انتخاب کنید. **Webhook** را غیرفعال کنید؛ این Worker نیازی به webhook ندارد.
3. در **Repository permissions** فقط **Contents: Read and write** را انتخاب کنید. به Issues، Actions، Administration یا دسترسی‌های اضافی نیاز نیست.
4. نصب را فقط روی `shoja7876-jpg/azmoon-yar` محدود کنید. از مجوزهای همهٔ مخازن استفاده نکنید.
5. مقدار **App ID**، شناسهٔ **Installation ID** همین مخزن و یک **Private key** بسازید و امن نگه دارید.
6. اگر روی شاخهٔ `main` قواعد محافظتی وجود دارد، مطمئن شوید نوشتن فایل `data/users.json` توسط این GitHub App مجاز است. Worker فقط همین فایل را از طریق GitHub Contents API می‌خواند و به‌روزرسانی می‌کند؛ هر تغییر موفق یک commit در `main` می‌سازد.

## ۲. ساخت Worker و افزودن Secrets

از پوشهٔ `worker` یک Worker به نام دلخواه بسازید. با Wrangler نصب‌شده و واردشده به حساب Cloudflare:

```sh
cd worker
npx wrangler login
npx wrangler deploy
```

تنظیمات عمومی Worker و bindingهای rate limit در `worker/wrangler.toml` هستند. اگر Wrangler نسخهٔ نصب‌شده خطای پیکربندی binding داد، در داشبورد Cloudflare برای Worker همان دو binding با نام‌های `LOGIN_IP_LIMITER` و `LOGIN_USER_LIMITER`، نوع **Rate limiting**، شناسه‌های namespace متفاوت، و محدودیت‌های ۳۰ درخواست/۶۰ ثانیه و ۸ درخواست/۹۰۰ ثانیه بسازید. سپس Worker را مجدداً deploy کنید. تا زمانی که هر دو binding حاضر نباشند، ثبت‌نام و ورود عمداً خطای پیکربندی می‌دهند.

این متغیرها را فقط به‌صورت **Worker Secrets** وارد کنید؛ مقدارها را در مخزن، چت، `wrangler.toml` یا کد مرورگر قرار ندهید:

```sh
npx wrangler secret put GITHUB_APP_ID
npx wrangler secret put GITHUB_INSTALLATION_ID
npx wrangler secret put GITHUB_APP_PRIVATE_KEY
npx wrangler secret put PASSWORD_PEPPER
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_BOOTSTRAP_TOKEN
```

Wrangler برای هر دستور مقدار را تعاملی می‌گیرد. برای `PASSWORD_PEPPER`، `SESSION_SECRET` و `ADMIN_BOOTSTRAP_TOKEN` رشته‌های تصادفی مستقل و حداقل ۳۲ نویسه بسازید؛ برای نمونه `openssl rand -base64 48` را در رایانهٔ خود اجرا کنید و خروجی را مستقیماً در ورودی Secret بگذارید. کلید خصوصی App را کامل، همراه سطرهای PEM، به‌عنوان Secret وارد کنید. هیچ‌یک از این خروجی‌ها را در پیام یا فایل عمومی نگذارید.

`SITE_ORIGINS` در `wrangler.toml` باید فقط originهای معتبر سایت را داشته باشد؛ مسیر `/azmoon-yar` را در Origin ننویسید. نشانی Worker در مرورگر عمومی است و Secret نیست.

## ۳. اتصال GitHub Pages

پس از اولین deploy، URL شبیه `https://<worker-name>.<account-subdomain>.workers.dev` را در `js/cloud-config.js` جایگزین مقدار نمونه کنید:

```js
baseUrl: "https://<worker-name>.<account-subdomain>.workers.dev",
```

تغییر `js/cloud-config.js` را در مخزن commit کنید و اجازه دهید GitHub Pages منتشر شود. این فایل نباید حاوی هیچ token، private key، pepper یا secret باشد. URL را از دامنهٔ واقعی خود Worker بردارید؛ نمونهٔ بالا placeholder است.

برای اجرای محلی، سایت را با وب‌سرور استاتیک در origin درج‌شده در `SITE_ORIGINS` اجرا کنید (پیش‌فرض پروژه `http://localhost:8080` است).

## ۴. ایجاد مدیر اولیه

1. پس از deploy و فعال‌شدن صفحات، از سایت با نام کاربری دلخواه ثبت‌نام کنید. نقش همهٔ حساب‌های ثبت‌نامی `Student` است.
2. از رایانهٔ خود، `ADMIN_BOOTSTRAP_TOKEN` را به‌صورت ورودی مخفی/محلی در متغیر محیطی قرار دهید؛ مقدار آن را در command history یا چت ننویسید.
3. یک درخواست `POST` به `https://<worker-url>/api/admin/bootstrap` با بدنهٔ `{"username":"<نام‌کاربری>"}` و header `X-Admin-Bootstrap-Token` بفرستید. نمونهٔ درخواست:

```sh
curl --fail-with-body -X POST "https://<worker-url>/api/admin/bootstrap" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Bootstrap-Token: $ADMIN_BOOTSTRAP_TOKEN" \
  --data '{"username":"<نام‌کاربری>"}'
```

جایگزین‌های `<worker-url>` و `<نام‌کاربری>` را با مقادیر خودتان پر کنید؛ مقدار Secret را در متن دستور جای‌گذاری نکنید. endpoint فقط یک‌بار مجاز است و بعد از داشتن مدیر، پاسخ `409` می‌دهد. پس از موفقیت، Secret `ADMIN_BOOTSTRAP_TOKEN` را از Worker حذف کنید و نشست وب‌سایت را دوباره وارد کنید تا نقش به‌روز شود.

برای ساخت مستقیم حساب مدیر از همین روش، همان endpoint می‌تواند حساب را در صورت نبودن بسازد؛ رمز عبور را در بدنهٔ HTTPS بفرستید و نه در کد عمومی. مثال امن با متغیر محیطی:

```sh
export ADMIN_BOOTSTRAP_TOKEN="<ADMIN_BOOTSTRAP_TOKEN_SECRET>"
export ADMIN_USERNAME="shoja-m"
export ADMIN_PASSWORD="<رمز-مدیر>"
curl --fail-with-body -X POST "https://<worker-url>/api/admin/bootstrap" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Bootstrap-Token: $ADMIN_BOOTSTRAP_TOKEN" \
  --data "{\"username\":\"$ADMIN_USERNAME\",\"fullName\":\"مدیر آزمون‌یار\",\"password\":\"$ADMIN_PASSWORD\"}"
unset ADMIN_PASSWORD
unset ADMIN_BOOTSTRAP_TOKEN
```

این درخواست حساب مدیر را در `data/users.json` می‌سازد، رمز را فقط PBKDF2 با salt اختصاصی و pepper سروری هش می‌کند، و نقش مدیر را برای ورود از همهٔ دستگاه‌ها در اختیار همین حساب قرار می‌دهد. رمز عبور، نام کاربری و هش حساب نباید در کد سایت، فایلهای عمومی مخزن یا مستندات قرار بگیرد. رمز supplied در همین گفتگو نباید برای commit یا source file استفاده شود. اگر حساب مدیری قبلاً وجود دارد، endpoint فقط با همان bootstrap token می‌تواند آن را ارتقا دهد یا رمز آن را تغییر دهد؛ پس از ساخته شدن یک مدیر، endpoint بیشتر از یک مدیر ایجاد نمی‌کند.

## ۵. بررسی راه‌اندازی

- `GET https://<worker-url>/api/health` باید `{"ok":true,...}` برگرداند.
- در مرورگر، از origin مجاز ثبت‌نام کنید و بررسی کنید نقش اولیه `Student` باشد.
- وارد حساب شوید، نام نمایشی را تغییر دهید و از صفحهٔ نتیجه یک آزمون آزمایشی ثبت کنید.
- در دستگاه/مرورگر دوم با همان حساب وارد شوید و بررسی کنید پروفایل و نتیجه از Worker دریافت می‌شوند.
- در دستگاه دوم با حساب دیگری وارد شوید و مطمئن شوید نتیجهٔ حساب اول دیده نمی‌شود.
- یک نتیجه را دوباره sync کنید؛ نباید نتیجهٔ تکراری بسازد. سپس اینترنت را قطع، یک نتیجهٔ جدید ثبت و دوباره آنلاین شوید؛ نتیجه باید در صف بماند و بعداً sync شود.
- در GitHub، محتوای `data/users.json` را بررسی کنید: نباید رمز خام یا کلید محرمانه باشد؛ نقش، شناسه، salt و هش و سایر داده‌ها عمومی هستند.

تست‌های خودکار Worker در `worker/test` با `cd worker && npm test` اجرا می‌شوند. تست‌های mock، GitHub واقعی، Cloudflare و رفتار چنددستگاهی را اثبات نمی‌کنند. تا انجام موفق آزمون‌های واقعی بالا، همگام‌سازی واقعی تأییدشده نیست.

## انتقال داده‌های قدیمی

با ورود/ثبت‌نام از همان نام کاربری، صفحهٔ انتقال نتیجه‌ها فهرست نتیجه‌های محلی همان نام کاربری را برای پیش‌نمایش نشان می‌دهد. کاربر باید انتقال را تأیید کند. شناسهٔ نتیجه‌ها برای جلوگیری از تکرار استفاده می‌شود و نسخهٔ محلی نتیجه‌ها حذف نمی‌شود. رمز قدیمی از LocalStorage به Worker ارسال نمی‌شود؛ کاربر رمز جدید/موجود را در فرم ثبت‌نام وارد می‌کند تا Worker آن را هش کند. پاک‌کردن رمز خام قدیمی از این دستگاه، گزینه‌ای جدا و پس از انتقال موفق است.
