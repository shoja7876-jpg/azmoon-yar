# احراز هویت امن مدیر

GitHub Pages یا JavaScript صفحهٔ استاتیک نمی‌تواند یک رمز عبور یا نقش مدیر را امن نگه دارد. برای این پروژه، Cloudflare Access نقش مرجع احراز هویت مدیر است و `admin-worker` نیز پاسخنامهٔ نشست را سمت سرور اعتبارسنجی می‌کند.

## راه‌اندازی Cloudflare Access

1. یک برنامهٔ خود hosted برای `admin.<دامنه>` یا مسیر `/admin.html` در Cloudflare Zero Trust بسازید.
2. Policy فقط یک هویت مالک را بپذیرد: ایمیل شخصی تأییدشدهٔ مدیر، یا حساب GitHub تأییدشدهٔ مالک مخزن. کاربر ثبت‌نام‌کنندهٔ عمومی ایجاد نکنید.
3. برای ورود از روش **One-time PIN** یا SSO تأییدشدهٔ ایمیل/GitHub استفاده کنید. نام کاربری عمومی `shoja-m` را فقط نام نمایشی یا label حساب تنظیم کنید؛ بدون هویت allowlist کنترل امنیتی نیست.
4. نشانی worker را در `js/admin-config.js` قرار دهید. هیچ client secret، GitHub token یا private key در این فایل قرار نگیرد.
5. Worker را پشت همان برنامهٔ Access اجرا کنید تا هنگام درخواست `CF-Access-Jwt-Assertion` ایجاد شود. مسیرهای `/api/admin/session` و `/api/admin/questions` را فقط از همین Policy بگذرانید.

## ساخت GitHub App برای ویرایش سؤال

1. یک GitHub App جدا بسازید با مجوز `Contents: Read and write` فقط روی مخزن `azmoon-yar`.
2. App را فقط روی این مخزن نصب کنید.
3. این Secretها را در Worker قرار دهید:
   - `GITHUB_APP_ID`
   - `GITHUB_INSTALLATION_ID`
   - `GITHUB_APP_PRIVATE_KEY`
   - `CF_ACCESS_TEAM_DOMAIN`
   - `CF_ACCESS_AUDIENCE`
4. نشانی Pages و originها را در `SITE_ORIGIN` یا `SITE_ORIGINS` ثبت کنید.
5. در Cloudflare، Worker را deploy کنید و Secretها را فقط در تنظیمات Worker وارد کنید.

```sh
cd admin-worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put GITHUB_APP_ID
npx wrangler secret put GITHUB_INSTALLATION_ID
npx wrangler secret put GITHUB_APP_PRIVATE_KEY
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
npx wrangler secret put CF_ACCESS_AUDIENCE
```

## رفتار امنیتی

`admin-worker` درخواست `/api/admin/questions` را قبل از خواندن یا نوشتن بانک سؤال بررسی می‌کند. نوشتن تنها در صورت امضای معتبر Cloudflare Access و Audience مطابق انجام می‌شود. مخزن فقط یک مسیر سروری برای تغییر بانک سؤال دارد؛ دست‌کاری LocalStorage یا مخفی‌کردن دکمه‌ها به تنهایی مجوز ایجاد نمی‌کند.

تا قبل از راه‌اندازی Access و deploy واقعی Worker، سایت عمومی آمادهٔ استفاده است اما پنل مدیریت نمی‌تواند ادعا کند امن است. فعال‌کردن Worker پس از نصب GitHub App و قرار دادن URL در `js/admin-config.js` لازم است. هیچ رمز مدیر، PIN، password یا توکن نباید در فایل مخزن یا JavaScript قرار گیرد.
