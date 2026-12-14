# O‘qib ol mol

Avtomaktab boshqaruvi uchun faqat HTML, CSS va brauzer JavaScript’idan iborat statik ilova. Node.js, npm paketlari, API yoki ma’lumotlar bazasi talab qilinmaydi.

## Ishga tushirish

`index.html` faylini brauzerda oching yoki loyihani statik hostingga joylashtiring. Birinchi ochilganda ilova 3 ta administrator, 5 ta instruktor, 3 ta o‘quvchi, avtomobillar va dushanba–juma kunlari uchun jadval yaratadi.

## Demo hisoblari

Login sifatida email manzilidan foydalaning. Parollar registrga sezgir.

| Rol | Login | Parol |
|---|---|---|
| Administrator | `admin@rul.uz` | `Admin123!` |
| Administrator | `admin2@rul.uz` | `Admin123!` |
| Administrator | `admin3@rul.uz` | `Admin123!` |
| Instruktor | `instruktor@rul.uz` | `Instr123!` |
| Instruktor | `instruktor2@rul.uz` | `Instr123!` |
| Instruktor | `instruktor3@rul.uz` | `Instr123!` |
| Instruktor | `instruktor4@rul.uz` | `Instr123!` |
| Instruktor | `instruktor5@rul.uz` | `Instr123!` |
| O‘quvchi | `oquvchi@rul.uz` | `Oquvchi123!` |
| O‘quvchi | `oquvchi2@rul.uz` | `Oquvchi123!` |
| O‘quvchi | `oquvchi3@rul.uz` | `Oquvchi123!` |

Yangi ro‘yxatdan o‘tgan hisoblar o‘quvchi sifatida yaratiladi. Boshlang‘ich hisoblar mavjud bo‘lgan brauzerda qayta ochilganda ilova ularni saqlab qoladi.

## Ma’lumotlar va xavfsizlik

Ma’lumotlar shu brauzerning `localStorage`’ida saqlanadi; qurilmalar o‘rtasida sinxronlanmaydi. Brauzer ma’lumotlarini tozalash ularni o‘chiradi. Parollar brauzerda PBKDF2 hash ko‘rinishida saqlanadi, lekin bu haqiqiy server autentifikatsiyasi emas.

Yuqoridagi demo login va parollar ilovada hamma uchun ochiq. Ularni faqat namoyish va sinov uchun ishlating; haqiqiy shaxsiy ma’lumotlar yoki production tizim uchun ishlatmang.
