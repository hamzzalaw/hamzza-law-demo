# تشغيل HAMZZA LAW على سيرفر Ubuntu جديد

ده الدليل الكامل من سيرفر فاضي لحد النظام شغال على HTTPS، والنسخ الاحتياطي مشتغل.

## ١. تجهيز السيرفر (مرة واحدة)

```bash
# على جهازك: ادخل السيرفر
ssh root@SERVER_IP

# تحديث + أدوات أساسية
apt update && apt upgrade -y
apt install -y curl git ca-certificates ufw

# جدار حماية: بس SSH وHTTP وHTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable

# Docker + compose plugin
curl -fsSL https://get.docker.com | sh
docker --version && docker compose version
```

**قبل أي حاجة:** اعمل A record للدومين (`hamzza-demo.example.com` أو اللي هتستخدمه) على عنوان السيرفر. من غيره شهادة HTTPS مش هتطلع.

## ٢. الكود والإعدادات

```bash
adduser --disabled-password --gecos "" hamzza
usermod -aG docker hamzza
su - hamzza

git clone https://github.com/admin/hamzza-demo.git
cd hamzza-demo

cp .env.production.example .env
nano .env      # املا كل CHANGE_ME: DOMAIN, ACME_EMAIL, POSTGRES_PASSWORD, JWT_SECRET,
               # VAPID_*, ADMIN_PASSWORD, BACKUP_PASSPHRASE
chmod 600 .env
```

توليد القيم العشوائية:

```bash
openssl rand -hex 32    # JWT_SECRET
openssl rand -hex 24    # POSTGRES_PASSWORD
openssl rand -base64 32 # BACKUP_PASSPHRASE  (خزّنها بره السيرفر كمان)
npx web-push generate-vapid-keys   # أو: docker run --rm node:20 npx web-push generate-vapid-keys
```

## ٣. التشغيل

```bash
docker compose up -d --build     # أول مرة: بيبني الصور (٥-١٠ دقايق)
docker compose ps                # الكل لازم يبقى healthy
docker compose logs -f api       # تتابع المايغريشن والزرع
```

الـAPI وقت التشغيل بيعمل كده لوحده: يستنى Postgres → يطبّق أي مايغريشن ناقص (كل ملف مرة واحدة، ومتتبَّع في جدول `_hamzza_migrations`) → يزرع أول مستخدم لو `SEED_ON_FIRST_RUN=on` → يبدأ.

أول ما يشتغل:

```bash
curl -fsS https://YOUR_DOMAIN/api/health   # لازم يرجّع ok
```

**بعد أول دخول ناجح:** غيّر `SEED_ON_FIRST_RUN` لـ`off` في `.env` و`docker compose up -d` — عشان ما يزرعش تاني لو الداتابيز فضيت لأي سبب.

## ٤. HTTPS

Caddy جوه الـcompose بياخد شهادة Let's Encrypt تلقائيًا ويكتب HTTPS في النص، مفيش خطوة يدوية. شرط واحد: الدومين بيوصل للسيرفر على بورت ٨٠ (عشان تحقق ACME).

لو هتستخدم nginx بدل Caddy: `deploy/nginx/hamzza-demo.example.com.conf` موجود في المستودع، وشغّله مع `certbot --nginx -d YOUR_DOMAIN`.

## ٥. النسخ الاحتياطي الدوري

السكربتات موجودة في المستودع وبتشتغل جوه حاوية الـAPI (فيها psql والأدوات):

```bash
# نسخة مشفّرة الآن، مع نسخة تانية في مجلد تاني على نفس الجهاز
docker compose exec api sh -lc \
  'BACKUP_DIR=/data/backups BACKUP_OFFSITE_DIR=/data/backups-offsite \
   BACKUP_PASSPHRASE="$BACKUP_PASSPHRASE" npx tsx scripts/backup.ts'

# فحص الاسترجاع: بيفك التشفير ويفتح الداتابيز المسترجعة ويقرا منها
docker compose exec api sh -lc \
  'BACKUP_DIR=/data/backups BACKUP_PASSPHRASE="$BACKUP_PASSPHRASE" npx tsx scripts/backup-verify.ts'
```

تشغيل تلقائي كل يوم ٢:٣٠ صباحًا — timer على السيرفر نفسه بينده على الـcompose:

```bash
sudo tee /etc/systemd/system/hamzza-backup.service >/dev/null <<'UNIT'
[Unit]
Description=HAMZZA LAW encrypted backup + restore check
[Service]
Type=oneshot
WorkingDirectory=/home/demo/hamzza-demo
ExecStart=/usr/bin/docker compose exec -T api sh -lc 'BACKUP_DIR=/data/backups BACKUP_OFFSITE_DIR=/data/backups-offsite BACKUP_PASSPHRASE="$BACKUP_PASSPHRASE" npx tsx scripts/backup.ts'
ExecStartPost=/usr/bin/docker compose exec -T api sh -lc 'BACKUP_DIR=/data/backups BACKUP_PASSPHRASE="$BACKUP_PASSPHRASE" npx tsx scripts/backup-verify.ts'
UNIT

sudo tee /etc/systemd/system/hamzza-backup.timer >/dev/null <<'UNIT'
[Unit]
Description=HAMZZA LAW nightly backup
[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now hamzza-backup.timer
systemctl list-timers hamzza-backup.timer
```

**مهم:** النسخة «خارج السيرفر» الحقيقية محتاجة وجهة تانية (سيرفر تاني أو تخزين سحابي). دلوقتي الـoffsite مجرد مجلد تاني على نفس الجهاز — بيحمي من غلطة، مش من ضياع السيرفر. الوجهة دي محتاجة موافقة العميل.

## ٦. التحديث

```bash
su - hamzza && cd hamzza-demo
git pull
docker compose up -d --build
docker compose ps
```

المايغريشن الجديد بيتطبق لوحده وقت تشغيل الـAPI.

## ٧. لو حصلت مشكلة

| الأعراض | السبب المتوقع | الحل |
| --- | --- | --- |
| `caddy` بيفضل restart | الدومين مش بيوصل للسيرفر أو بورت ٨٠ مقفول | تأكد من A record و`ufw status` |
| الـAPI بيقف عند «بانتظار قاعدة البيانات» | باسورد Postgres غلط أو الـdb مش healthy | `docker compose logs db` |
| شاشة «حصلت مشكلة في تحميل الصفحة» | الـAPI واقع أو `API_URL` غلط | `docker compose ps` و`docker compose logs api` |
| المسح الضوئي (OCR) بيرجع فاضي | Tesseract مش موجود | جوه الصورة موجود أصلًا؛ لو استخدمت صورة تانية لازم `tesseract-ocr-ara` |
| المرفوعات بتضيع بعد `down -v` | الـ`-v` بيمسح الـvolumes | استخدم `down` من غير `-v` |

## ٨. اللي مش موجود في الصورة

- **نسخة خارج السيرفر** للباك أب (محتاجة وجهة من العميل).
- **مراقبة/تنبيهات** (لو السيرفر وقع مش هيجيلك إشعار) — ممكن يتضاف بـuptime monitor مجاني.
- **قاعدة بيانات مُدارة** — هنا Postgres جوه compose على نفس السيرفر.

## ٩. لو حبينا نروح على PaaS مجاني (Render + Postgres مُدارة)

اللي **بينتقل زي ما هو**: كل الكود (Next.js والـNestJS والـPrisma schema والمايغريشن)، وسكربتات النسخ الاحتياطي والفحص، والـPWA، والـDockerfileين — Render بيبني من Dockerfile على طول، فمفيش إعادة كتابة.

اللي **بيتغيّر**:
- قاعدة البيانات بقت خدمة مُدارة: `DATABASE_URL` بييجي من Render، ومايغريشن التشغيل لازم يتنفّذ كـPre-Deploy Command أو جوه نفس الـentrypoint (نفس السكربت شغال، بس لازم `psql` موجود في الصورة — وهو موجود).
- التخزين: قرص الـcontainer مؤقت، فلازم **Persistent Disk** لـ`/data/documents` أو تخزين كائنات. من غيره المستندات بتضيع مع كل نشر — دي أخطر نقطة.
- النسخ الاحتياطي: مفيش `pg_dump` على قاعدة مُدارة في الخطة المجانية عادة، والـdisk محدود. النسخة الخارجية بقت أهم، والـtimer مش موجود — بيتعمل Cron Job في المنصة.
- HTTPS: مجاني وتلقائي، فـCaddy مش محتاج. الـdomain بقى `*.onrender.com` أو دومين مخصص.
- الـPlan المجاني بينيم الخدمة بعد فترة خمول، فأول طلب بعد النوم بطيء، والمهام الخلفية (تذكيرات) مش مضمونة.
- `Tesseract` و`pdftoppm` موجودين في صورتنا فبيشتغلوا على Render، بس استهلاك الذاكرة أعلى — الخطة المجانية ممكن متكفيش للمسح الضوئي.
