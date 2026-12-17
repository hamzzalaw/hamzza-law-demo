# تجهيز النشر — hamzza-demo.example.com

دليل تشغيل السيرفر من الصفر. كل الأوامر بتتنفّذ على السيرفر (Ubuntu 22.04 أو 24.04) بحساب عنده sudo.
مفيش أي خطوة هنا بتفتح حساب أو بتشتري حاجة.

## 1. الحزم الأساسية

```bash
sudo apt update
sudo apt install -y curl git nginx postgresql postgresql-contrib certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # لازم 22
```

## 2. مستخدم التشغيل والمجلدات

```bash
sudo useradd -r -m -d /opt/hamzza -s /bin/bash hamzza || true
sudo mkdir -p /opt/hamzza/app /var/hamzza-demo/documents /var/backups/hamzza /var/log/hamzza /var/www/certbot
sudo chown -R hamzza:hamzza /opt/hamzza /var/hamzza /var/backups/hamzza /var/log/hamzza
```

## 3. قاعدة البيانات

```bash
sudo -u postgres psql <<'SQL'
CREATE USER hamzza_user WITH PASSWORD 'استبدلها-بباسورد-قوي';
CREATE DATABASE hamzza_law OWNER hamzza_user;
GRANT ALL PRIVILEGES ON DATABASE hamzza_law TO hamzza_user;
SQL
```

## 4. الكود

```bash
sudo -u hamzza git clone <رابط-المستودع> /opt/hamzza/app
cd /opt/hamzza/app
sudo -u hamzza npm ci
```

## 5. متغيرات البيئة

```bash
sudo mkdir -p /etc/hamzza
sudo cp deploy/env.example /etc/hamzza-demo/api.env
sudo cp deploy/web.env.example /etc/hamzza-demo/web.env
sudo nano /etc/hamzza-demo/api.env      # DATABASE_URL و JWT_SECRET (openssl rand -hex 32) ومفاتيح VAPID
sudo chown root:hamzza /etc/hamzza-demo/*.env
sudo chmod 640 /etc/hamzza-demo/*.env
```

مفاتيح الإشعارات:

```bash
npx web-push generate-vapid-keys
```

## 6. الميجريشن والبيانات الأولى

المشروع بيطبّق ملفات `database/migrations` بالترتيب. على Postgres عادي:

```bash
cd /opt/hamzza/app
set -a; . /etc/hamzza-demo/api.env; set +a
for d in database/migrations/*/; do
  echo "== $d"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$d/migration.sql"
done
```

بعدها الـseed — بيطلب `ADMIN_PASSWORD` (مفيش باسورد افتراضي في الكود، والأدمن بيتجبر يغيّره أول دخول):

```bash
sudo -u hamzza env $(cat /etc/hamzza-demo/api.env | xargs) ADMIN_PASSWORD='باسورد-أول-قوي' npx tsx database/seeds/seed.ts
```

## 7. البناء

```bash
cd /opt/hamzza/app
sudo -u hamzza npm run build:api
sudo -u hamzza npm run build:web
```

## 8. الخدمات (systemd)

```bash
sudo cp deploy/systemd/hamzza-api.service /etc/systemd/system/
sudo cp deploy/systemd/hamzza-web.service /etc/systemd/system/
sudo cp deploy/systemd/hamzza-backup.service /etc/systemd/system/
sudo cp deploy/systemd/hamzza-backup.timer   /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now hamzza-api hamzza-web
sudo systemctl enable --now hamzza-backup.timer
systemctl status hamzza-api hamzza-web --no-pager
```

فحص الصحة:

```bash
curl -s http://127.0.0.1:4000/api/health
# {"ok":true,"db":"up",...}
```

## 9. nginx و HTTPS

```bash
sudo cp deploy/nginx/hamzza-demo.example.com.conf /etc/nginx/sites-available/hamzza-demo.example.com
sudo ln -sf /etc/nginx/sites-available/hamzza-demo.example.com /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# الشهادة (DNS لازم يكون واخد على IP السيرفر الأول)
sudo certbot --nginx -d hamzza-demo.example.com -d www.hamzza-demo.example.com
```

بعد كده لازم يفتح:

```bash
curl -I https://hamzza-demo.example.com/login      # 200
curl -s https://hamzza-demo.example.com/api/health # ok:true
curl -I https://hamzza-demo.example.com/manifest.webmanifest
curl -s https://hamzza-demo.example.com/.well-known/assetlinks.json
```

مسار `assetlinks.json` بيرجع 404 مقصود لحد ما `ANDROID_SHA256_FINGERPRINT` يتحط في `/etc/hamzza-demo/web.env` (بيتاخد من الـkeystore بعد بناء تطبيق أندرويد). من غير البصمة الحقيقية التطبيق بيفتح بشريط عنوان، فمفيش فايدة من بصمة مزيفة.

## 10. النسخ الاحتياطي

النسخة الليلية بتشتغل من التايمر (`hamzza-backup.timer`, كل يوم 02:30) وبتنزل في `/var/backups/hamzza` كأرشيف واحد فيه الداتابيز + المستندات + manifest.

تشغيل يدوي:

```bash
sudo systemctl start hamzza-backup.service
ls -lh /var/backups/hamzza
```

الاسترجاع (في مكان تاني دايمًا، مش فوق الداتابيز الشغالة):

```bash
cd /opt/hamzza/app
set -a; . /etc/hamzza-demo/api.env; set +a
# Postgres (بيرجّع فوق قاعدة الهدف في DATABASE_URL — خُد نسخة من الحالية قبلها):
sudo -u hamzza env $(cat /etc/hamzza-demo/api.env | xargs) \
  npx tsx scripts/restore.ts /var/backups/hamzza/hamzza-backup-....tar.gz --docs /var/hamzza-demo/documents.restored

# لو بتجرّب على PGlite في التطوير:
npx tsx scripts/restore.ts backup.tar.gz --pglite /tmp/restore/.pglite --docs /tmp/restore/documents
```

الاختبار اللي اتعمل فعلًا على نسخة حقيقية: أخدت نسخة، نقلت مجلد الداتابيز بعيد، رجّعت من النسخة، والسيرفر رجع بنفس الأرقام (قضايا/موكلين/حركة) ونفس جلسات الدخول والمستندات.

## 11. تحديث نسخة بعد كود جديد

```bash
cd /opt/hamzza/app
sudo -u hamzza git pull
sudo -u hamzza npm ci
# لو فيه ميجريشن جديد: طبّقه زي خطوة 6
sudo -u hamzza npm run build:api && sudo -u hamzza npm run build:web
sudo systemctl restart hamzza-api hamzza-web
curl -s https://hamzza-demo.example.com/api/health
```

## 12. نقاط لازم تتظبط بعد الدومين

- `ANDROID_SHA256_FINGERPRINT` في `/etc/hamzza-demo/web.env` بعد بناء تطبيق أندرويد.
- الشهادة بتتجدد لوحدها (certbot timer). اتأكد: `systemctl list-timers | grep certbot`.
- مراقبة: `GET /api/health` كل دقيقة من أي خدمة مراقبة خارجية.
- سجل الأخطاء: `/var/log/hamzza/api.error.log` و`/var/log/nginx/hamzza.error.log`.
