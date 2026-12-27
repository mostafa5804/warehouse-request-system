# سامانه انبارداری، درخواست کالا، تدارکات و مالی کارگاهی (`warehouse-request-system`)

یک سامانه تحت وب (PWA) مبتنی بر **Next.js 15 + TypeScript + Prisma + SQLite** برای مدیریت کامل چرخه درخواست کالا، انبار، خرید و تدارکات، حواله سوخت و روان‌کارها، برگ خروج حراست و فرم‌های مالی کارگاهی.

## امکانات اصلی
- **درخواست کالا از انبار (`FM 225-040`)**: ثبت درخواست با عکس قطعه (فشرده‌سازی خودکار سمت کلاینت)، تایید چندمرحله‌ای، تحویل جزئی/کامل، امضای دیجیتال و چاپ تک‌صفحه‌ای A5 افقی (تکی و گروهی).
- **درخواست خرید و تدارکات (`FM 225-041`)**: تجمیع یا تفکیک کسری‌ها، تایید سرپرست کارگاه، ثبت فاکتورهای خرید، رسید انبار، کنترل مالی و چاپ A5 افقی.
- **سوخت و روان‌کارها**: ثبت حواله سوخت، تایید سرپرست کارگاه، تحویل انبار، کاردکس سوخت و خروجی اکسل، چاپ A5 افقی.
- **برگ خروج کالا (حراست)**: صدور برگ خروج هنگام تحویل کالا یا سوخت و تایید نهایی توسط واحد حراست (چاپ A5 افقی).
- **فرم‌های مالی**: فرم مساعده (`FM12`)، خرید بدون فاکتور (`FM15`) و دستمزد کارگر روزمزد (`FM16`) با صحت‌سنجی هوشمند کد ملی و شماره شبا، تایید همراه با امکان اصلاح مبلغ، تاریخچه عملیات (Audit Log) و چاپ استاندارد A5.
- **اعلان‌ها (PWA Push + پیام‌رسان)**: پشتیبانی از Web Push با تنظیم صدا و اتصال به ربات پیام‌رسان.

## پیش‌نیازها
- Node.js 20+ (پیشنهادی: Node 22 LTS)
- npm 10+
- SQLite3 (برای بکاپ آنلاین روی سرور)

## راه‌اندازی سریع (محیط توسعه / محلی)

```bash
# 1. کپی فایل تنظیمات محیطی
cp .env.example .env

# 2. مقداردهی JWT_SECRET در فایل .env (مثلاً خروجی openssl rand -hex 32)

# 3. نصب پکیج‌ها
npm install

# 4. ایجاد دیتابیس SQLite و بارگذاری داده‌های نمونه
npm run db:push
npm run db:seed

# 5. اجرای محیط توسعه
npm run dev
```

پس از اجرا، سامانه در آدرس `http://localhost:3000` در دسترس است.
- **کاربر مدیر پیش‌فرض (نمونه)**: نام کاربری `admin` | رمز عبور `ChangeMe123!` *(حتماً پس از اولین ورود تغییر دهید)*

## استقرار روی سرور لینوکسی (Production + PM2 + Nginx)

```bash
cp .env.example .env
# ویرایش .env و تنظیم JWT_SECRET امن
npm ci
npx prisma db push
npx prisma generate
npm run db:seed   # فقط در نصب اولیه
npm run build

# فعال‌سازی حالت WAL روی SQLite برای هم‌زمانی بالا
sqlite3 prisma/dev.db "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;"

# اجرا با PM2 روی پورت 3000
pm2 start npm --name "warehouse-app" -- start -- -p 3000
pm2 save
```

### نمونه تنظیمات Nginx (HTTP/2 + gzip + کش استاتیک)

```nginx
upstream warehouse_backend {
    server 127.0.0.1:3000;
    keepalive 32;
}

server {
    listen 443 ssl http2;
    server_name warehouse.example.com;
    client_max_body_size 15M;

    location /_next/static/ {
        alias /var/www/warehouse-request-system/.next/static/;
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        access_log off;
    }

    location / {
        proxy_pass http://warehouse_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## بکاپ‌گیری و بازیابی امن (سازگار با WAL)
- **بکاپ آنلاین**: `sqlite3 prisma/dev.db ".backup '/path/to/backup.db'"`
- **بازیابی**: ابتدا سرویس را متوقف کنید، فایل‌های `prisma/dev.db-wal` و `prisma/dev.db-shm` را حذف کنید، سپس فایل `dev.db` بکاپ را جایگزین کرده و سرویس را مجدداً اجرا کنید.
