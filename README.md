# O‘qib ol mol

Avtomaktab boshqaruvi: statik HTML/CSS/JS interfeys, Vercel serverless API va Neon PostgreSQL.

## Sozlash

1. Neon’da PostgreSQL ulanish satrini oling va avval oshkor bo‘lgan PostgreSQL hamda S3 credential’larini almashtiring.
2. Mavjud `.env` faylingizga `.env.example` dagi yangi o‘zgaruvchilarni qo‘shing; mavjud S3 sozlamalarini saqlang. Quyidagilarni kiriting:
   - `DATABASE_URL` — Neon PostgreSQL ulanish satri (`postgresql://...`).
   - `.env.example` dagi har bir `SEED_*_PASSWORD` qiymati — tegishli hisob uchun alohida, kamida 12 belgili kuchli parol.
3. Vercel loyihasining **Settings → Environment Variables** bo‘limiga `DATABASE_URL` va barcha `SEED_*_PASSWORD` qiymatlarini Production, Preview va Development muhitlari uchun kiriting.
4. `npm install` bajaring va loyihani Vercel’ga deploy qiling. API birinchi so‘rovda jadvallarni yaratadi va standart hisoblarni qo‘shadi.

AWS S3 uchun `AWS_ACCESS_KEY_ID` va `AWS_SECRET_ACCESS_KEY` qiymatlari PostgreSQL ulanish satri emas; ularni `DATABASE_URL` sifatida ishlatmang.

## Standart xodim hisoblari

Har bir xodim o‘ziga mos `SEED_*_PASSWORD` qiymatidan foydalanadi.

**Administratorlar**
- `admin@rul.uz`
- `admin2@rul.uz`
- `admin3@rul.uz`

**Instruktorlar**
- `instruktor@rul.uz`
- `instruktor2@rul.uz`
- `instruktor3@rul.uz`
- `instruktor4@rul.uz`
- `instruktor5@rul.uz`

Ushbu hisoblar faqat ma’lumotlar bazasi birinchi marta tayyorlanayotganda yaratiladi. Muhit o‘zgaruvchilarini keyin o‘zgartirish mavjud hisob parolini o‘zgartirmaydi.
