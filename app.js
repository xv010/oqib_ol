const CATEGORY_HOURS = { B: 56, C: 72 };
const PASSING_GRADE = 4;
const STORAGE_KEY = 'oqib-ol-static-v1';
const PASSWORD_ITERATIONS = 120000;
const app = document.querySelector('#app');
const toast = document.querySelector('#toast');

let db = emptyDatabase();
let activeView = 'overview';
let selectedSlot = '';
let selectedInstructorId = '';
let instructorSearchQuery = '';
let toastTimer;
let authSystemError = '';

function emptyDatabase() {
  return { currentUser: null, users: [], cars: [], availability: [], lessons: [], maintenance: [] };
}

async function createDemoDatabase(existing = emptyDatabase()) {
  const accounts = [
    { id: id(), name: 'Administrator 1', email: 'admin@rul.uz', role: 'admin', password: 'Admin123!' },
    { id: id(), name: 'Administrator 2', email: 'admin2@rul.uz', role: 'admin', password: 'Admin123!' },
    { id: id(), name: 'Administrator 3', email: 'admin3@rul.uz', role: 'admin', password: 'Admin123!' },
    { id: id(), name: 'Instruktor 1', email: 'instruktor@rul.uz', role: 'instructor', password: 'Instr123!' },
    { id: id(), name: 'Instruktor 2', email: 'instruktor2@rul.uz', role: 'instructor', password: 'Instr123!' },
    { id: id(), name: 'Instruktor 3', email: 'instruktor3@rul.uz', role: 'instructor', password: 'Instr123!' },
    { id: id(), name: 'Instruktor 4', email: 'instruktor4@rul.uz', role: 'instructor', password: 'Instr123!' },
    { id: id(), name: 'Instruktor 5', email: 'instruktor5@rul.uz', role: 'instructor', password: 'Instr123!' },
    { id: id(), name: 'O‘quvchi 1', email: 'oquvchi@rul.uz', role: 'student', category: 'B', group: 'B-26', password: 'Oquvchi123!' },
    { id: id(), name: 'O‘quvchi 2', email: 'oquvchi2@rul.uz', role: 'student', category: 'B', group: 'B-26', password: 'Oquvchi123!' },
    { id: id(), name: 'O‘quvchi 3', email: 'oquvchi3@rul.uz', role: 'student', category: 'B', group: 'B-26', password: 'Oquvchi123!' }
  ];
  const users = await Promise.all(accounts.map(async account => {
    const { password, ...user } = account;
    await setPassword(user, password);
    return user;
  }));
  const instructors = users.filter(user => user.role === 'instructor');
  const cars = instructors.map((instructor, index) => ({
    id: `demo-car-${index + 1}`,
    name: ['Chevrolet Cobalt', 'Chevrolet Nexia 3', 'Chevrolet Gentra', 'Chevrolet Spark', 'Chevrolet Onix'][index],
    plate: `01 A 10${index + 1} AA`,
    instructorId: instructor.id
  }));
  const availability = instructors.flatMap((instructor, index) =>
    [0, 1, 2, 3, 4].map(day => ({
      id: `demo-availability-${index + 1}-${day}`,
      instructorId: instructor.id,
      day,
      from: '08:00',
      to: '17:00',
      carId: cars[index].id
    }))
  );
  return {
    ...emptyDatabase(),
    ...existing,
    currentUser: null,
    users,
    cars: existing.cars.length ? existing.cars : cars,
    availability: existing.availability.length ? existing.availability : availability
  };
}

async function loadDatabase() {
  let stored;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    throw new Error('Brauzer xotirasiga kirib bo‘lmadi. Ilovani HTTP orqali oching va brauzer xotirasiga ruxsat bering.');
  }
  if (!stored) return createDemoDatabase();
  try {
    const database = JSON.parse(stored);
    if (!database || typeof database !== 'object'
      || !['users', 'cars', 'availability', 'lessons', 'maintenance'].every(key => Array.isArray(database[key]))) {
      throw new Error('Saqlangan ma’lumotlar tuzilmasi noto‘g‘ri.');
    }
    if (database.users.length === 0) return createDemoDatabase(database);
    return { ...emptyDatabase(), ...database };
  } catch (error) {
    throw new Error(`Brauzerda saqlangan ma’lumotlarni o‘qib bo‘lmadi: ${error.message}`);
  }
}

function toHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, salt) {
  if (!crypto.subtle) throw new Error('Parolni himoyalash uchun zamonaviy brauzer va HTTPS yoki localhost kerak.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: Uint8Array.from(salt.match(/.{2}/g), byte => parseInt(byte, 16)),
    iterations: PASSWORD_ITERATIONS,
    hash: 'SHA-256'
  }, key, 256);
  return toHex(new Uint8Array(bits));
}

async function setPassword(user, password) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  user.passwordSalt = salt;
  user.passwordHash = await hashPassword(password, salt);
}

async function saveDatabase() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return true;
  } catch (error) {
    console.error('Brauzer xotirasiga saqlashda xatolik:', error.message);
    notify('Ma’lumotlarni brauzerda saqlab bo‘lmadi. Xotira to‘lgan yoki bloklangan bo‘lishi mumkin.');
    return false;
  }
}

async function persistAndRender(message = '') {
  if (!await saveDatabase()) return;
  if (currentUser()) renderDashboard(currentUser());
  if (message) notify(message);
}

function currentUser() {
  return db.currentUser || null;
}

function id() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function dateTime(date, time) {
  return new Date(`${date}T${time}:00`);
}

function dateKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(value, options = {}) {
  return new Intl.DateTimeFormat('uz-UZ', { day: 'numeric', month: 'short', ...options }).format(new Date(value));
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('uz-UZ', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function todayInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addHours(date, hours) {
  return new Date(new Date(date).getTime() + hours * 3600000);
}

function userName(userId) {
  return db.users.find(user => user.id === userId)?.name || 'Noma’lum';
}

function carName(carId) {
  const car = db.cars.find(item => item.id === carId);
  return car ? `${car.name} · ${car.plate}` : 'Avtomobil belgilanmagan';
}

function selectedStudents() {
  return db.users.filter(user => user.role === 'student');
}

function lessonTime(lesson) {
  return new Date(lesson.start);
}

function hoursForStudent(studentId, status) {
  return db.lessons
    .filter(lesson => lesson.studentId === studentId && lesson.status === status)
    .reduce((sum, lesson) => sum + Number(lesson.duration || 1), 0);
}

function gradeAverage(studentId) {
  const grades = db.lessons
    .filter(lesson => lesson.studentId === studentId && lesson.status === 'completed' && Number(lesson.grade) > 0)
    .map(lesson => Number(lesson.grade));
  return grades.length ? grades.reduce((sum, value) => sum + value, 0) / grades.length : 0;
}

function examReady(student) {
  return Boolean(student.category)
    && hoursForStudent(student.id, 'completed') >= (CATEGORY_HOURS[student.category] || Infinity)
    && gradeAverage(student.id) >= PASSING_GRADE;
}

function startOfDay(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function isOverlap(startA, endA, startB, endB) {
  return new Date(startA) < new Date(endB) && new Date(endA) > new Date(startB);
}

function availableCars(instructorId, start, end, exceptLessonId = '') {
  const cars = db.cars.filter(car => car.instructorId === instructorId);
  return cars.filter(car => {
    const occupied = db.lessons.some(lesson =>
      lesson.id !== exceptLessonId && lesson.carId === car.id && lesson.status !== 'cancelled'
      && isOverlap(start, end, lesson.start, addHours(lesson.start, lesson.duration || 1))
    );
    const inMaintenance = db.maintenance.some(item =>
      item.carId === car.id && isOverlap(start, end, item.start, item.end)
    );
    return !occupied && !inMaintenance;
  });
}

function dayHasAvailability(instructorId, dayIndex, time) {
  const minute = time.hour * 60 + time.minute;
  return db.availability.some(slot => {
    if (slot.instructorId !== instructorId || Number(slot.day) !== dayIndex || !slot.carId) return false;
    const [fromHour, fromMinute] = slot.from.split(':').map(Number);
    const [toHour, toMinute] = slot.to.split(':').map(Number);
    return minute >= fromHour * 60 + fromMinute && minute + 60 <= toHour * 60 + toMinute;
  });
}

function carsForSlot(instructorId, dayIndex, time, start, end) {
  const minute = time.hour * 60 + time.minute;
  const matching = db.availability.filter(slot => {
    if (slot.instructorId !== instructorId || Number(slot.day) !== dayIndex || !slot.carId) return false;
    const [fromHour, fromMinute] = slot.from.split(':').map(Number);
    const [toHour, toMinute] = slot.to.split(':').map(Number);
    return minute >= fromHour * 60 + fromMinute && minute + 60 <= toHour * 60 + toMinute;
  });
  const free = availableCars(instructorId, start, end);
  return matching.map(slot => free.find(car => car.id === slot.carId)).filter(Boolean);
}

function render() {
  const user = currentUser();
  if (!user) {
    renderAuth('login');
    return;
  }
  renderDashboard(user);
}

function renderAuth(mode) {
  const signup = mode === 'signup';
  app.innerHTML = `
    <div class="auth-layout">
      <section class="auth-side">
        <div class="brand"><span class="brand-mark">O</span> O‘qib ol mol</div>
        <div class="auth-copy">
          <h1>Yo‘lingiz<br>shu yerdan.</h1>
          <p>Amaliy haydash darslarini rejalashtiring, natijalarni kuzating va imtihonga ishonch bilan tayyorlaning.</p>
        </div>
        <div class="auth-foot">Avtomaktab boshqaruvi · Oddiy. Tushunarli. Qulay.</div>
      </section>
      <section class="auth-main">
        <form class="auth-card" id="auth-form">
          <h2>${signup ? 'Hisob yarating' : 'Xush kelibsiz'}</h2>
          <p class="auth-subtitle">${signup ? 'Boshlash uchun ma’lumotlaringizni kiriting.' : 'Hisobingizga kirish uchun ma’lumotlarni kiriting.'}</p>
          ${authSystemError ? `<div class="notice">${escapeHtml(authSystemError)}</div>` : ''}
          <div class="form-grid">
            ${signup ? `
              <div class="field full"><label for="name">Ism va familiya</label><input id="name" name="name" autocomplete="name" required minlength="2" placeholder="Masalan, Ali Valiyev"></div>
            ` : ''}
            <div class="field full"><label for="email">Elektron pochta</label><input id="email" name="email" type="email" autocomplete="email" required placeholder="siz@example.com"></div>
            <div class="field full"><label for="password">Parol</label><input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="8" placeholder="Kamida 8 ta belgi"></div>
          </div>
          <div class="form-actions"><button class="button" type="submit">${signup ? 'Ro‘yxatdan o‘tish' : 'Kirish'} <span aria-hidden="true">→</span></button></div>
          <p class="auth-switch">${signup ? 'Hisobingiz bormi?' : 'Hali hisobingiz yo‘qmi?'} <button class="text-button" type="button" data-auth-switch="${signup ? 'login' : 'signup'}">${signup ? 'Kirish' : 'Hisob yaratish'}</button></p>
          <p class="form-note">${db.users.length ? 'Hisob va dars ma’lumotlari faqat shu brauzerda saqlanadi.' : 'Birinchi yaratilgan hisob administrator bo‘ladi. Keyingi hisoblar o‘quvchi sifatida yaratiladi.'}</p>
        </form>
      </section>
    </div>`;
  document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim().toLowerCase();
    const password = String(data.get('password'));
    const submitButton = event.currentTarget.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
      if (signup) {
        if (db.users.some(user => user.email.toLowerCase() === email)) throw new Error('Bu email allaqachon ro‘yxatdan o‘tgan.');
        const role = db.users.length ? 'student' : 'admin';
        const user = {
          id: id(),
          name: String(data.get('name') || '').trim(),
          email,
          role,
          category: '',
          group: ''
        };
        await setPassword(user, password);
        db.users.push(user);
        db.currentUser = { ...user };
      } else {
        const user = db.users.find(item => item.email.toLowerCase() === email);
        if (!user || !user.passwordSalt || !user.passwordHash
          || await hashPassword(password, user.passwordSalt) !== user.passwordHash) {
          throw new Error('Email yoki parol noto‘g‘ri.');
        }
        db.currentUser = { ...user };
      }
      if (!await saveDatabase()) throw new Error('Hisobni brauzer xotirasiga saqlab bo‘lmadi.');
      activeView = 'overview';
      render();
      if (signup) notify(db.currentUser.role === 'admin' ? 'Administrator hisobi yaratildi.' : 'O‘quvchi hisobi yaratildi.');
      authSystemError = '';
    } catch (error) {
      notify(error.message || 'Kirishda xatolik yuz berdi.');
      submitButton.disabled = false;
    }
  });
  document.querySelector('[data-auth-switch]').addEventListener('click', event => renderAuth(event.currentTarget.dataset.authSwitch));
}

const roleTitles = { student: 'O‘quvchi', instructor: 'Instruktor', admin: 'Administrator' };
const navByRole = {
  student: [['overview', '⌂', 'Umumiy'], ['book', '＋', 'Darsga yozilish'], ['my-lessons', '▤', 'Mashg‘ulotlar']],
  instructor: [['overview', '⌂', 'Umumiy'], ['schedule', '◷', 'Ish jadvali'], ['lessons', '▤', 'Mashg‘ulotlar'], ['statistics', '◫', 'Bandlik statistikasi']],
  admin: [['overview', '⌂', 'Umumiy'], ['students', '♙', 'O‘quvchilar'], ['instructors', '♧', 'Instruktorlar'], ['admin-lessons', '▤', 'Mashg‘ulotlar'], ['admin-statistics', '◫', 'Statistika'], ['cars', '▱', 'Avtomobillar'], ['maintenance', '⚙', 'Texnik ko‘rik']]
};
const pageTitles = {
  overview: 'Umumiy ko‘rinish', book: 'Darsga yozilish', 'my-lessons': 'Mashg‘ulotlar',
  schedule: 'Ish jadvali', lessons: 'Mashg‘ulotlar', statistics: 'Bandlik statistikasi',
  students: 'O‘quvchilar', instructors: 'Instruktorlar', 'admin-lessons': 'Mashg‘ulotlar', 'admin-statistics': 'Statistika', cars: 'Avtomobillar', maintenance: 'Texnik ko‘rik'
};

function renderDashboard(user) {
  if (!navByRole[user.role].some(item => item[0] === activeView)) activeView = 'overview';
  app.innerHTML = `
    <div class="dashboard">
      <aside class="sidebar" id="sidebar">
        <div class="brand"><span class="brand-mark">O</span> O‘qib ol</div>
        <div class="side-label">Menyu</div>
        <nav class="nav-list" aria-label="Asosiy menyu">
          ${navByRole[user.role].map(([key, icon, label]) => `<button class="nav-button ${activeView === key ? 'active' : ''}" data-view="${key}"><span class="nav-icon">${icon}</span>${label}</button>`).join('')}
        </nav>
        <div class="sidebar-bottom">
          <div class="user-mini"><div class="avatar">${escapeHtml(user.name.slice(0, 1).toUpperCase())}</div><div><strong>${escapeHtml(user.name)}</strong><span>${roleTitles[user.role]}</span></div><button class="logout" title="Chiqish" aria-label="Chiqish" data-logout>↪</button></div>
        </div>
      </aside>
      <section class="main-area">
        <header class="topbar">
          <button class="mobile-menu" aria-label="Menyuni ochish" data-menu>☰</button>
          <div class="topbar-title"><div class="eyebrow">Xayrli kun, ${escapeHtml(user.name.split(' ')[0])}</div><h1 class="page-title">${pageTitles[activeView]}</h1></div>
          <div class="top-actions"><div class="date-pill">${new Intl.DateTimeFormat('uz-UZ', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</div></div>
        </header>
        <div id="view-content">${renderView(user)}</div>
      </section>
    </div>`;
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    activeView = button.dataset.view;
    selectedSlot = '';
    renderDashboard(currentUser());
  }));
  document.querySelector('[data-logout]').addEventListener('click', async () => {
    db.currentUser = null;
    activeView = 'overview';
    if (await saveDatabase()) render();
  });
  document.querySelector('[data-menu]').addEventListener('click', () => document.querySelector('#sidebar').classList.toggle('open'));
  bindViewEvents(user);
}

function renderView(user) {
  if (user.role === 'student') return renderStudentView(user);
  if (user.role === 'instructor') return renderInstructorView(user);
  return renderAdminView(user);
}

function upcomingForStudent(studentId) {
  return db.lessons.filter(lesson => lesson.studentId === studentId && lesson.status === 'booked')
    .sort((a, b) => new Date(a.start) - new Date(b.start));
}

function retryTasksForStudent(studentId) {
  return db.lessons.filter(lesson => lesson.studentId === studentId && lesson.retryTask && !lesson.retryResult)
    .sort((a, b) => new Date(a.start) - new Date(b.start));
}

function studentStats(user) {
  const done = hoursForStudent(user.id, 'completed');
  const required = CATEGORY_HOURS[user.category] || 0;
  const average = gradeAverage(user.id);
  return { done, required, average, left: Math.max(0, required - done) };
}

function renderStudentView(user) {
  if (activeView === 'book') return renderBooking(user);
  if (activeView === 'my-lessons') return renderStudentLessons(user);
  const stats = studentStats(user);
  const upcoming = upcomingForStudent(user.id);
  const retry = retryTasksForStudent(user.id);
  const progress = stats.required ? Math.min(100, Math.round(stats.done / stats.required * 100)) : 0;
  return `
    <div class="stats-grid grid">
      <article class="stat-card"><div class="stat-label">O‘tilgan soatlar <span class="stat-icon">◷</span></div><div class="stat-value">${stats.done}<small class="small muted"> / ${stats.required || '—'} soat</small></div><div class="progress-track"><span style="width:${progress}%"></span></div><div class="stat-note">${stats.required ? `${progress}% yakunlandi` : 'Toifani administrator belgilaydi'}</div></article>
      <article class="stat-card"><div class="stat-label">Qolgan soatlar <span class="stat-icon">↗</span></div><div class="stat-value">${stats.required ? stats.left : '—'}</div><div class="stat-note">Toifangiz talabiga ko‘ra</div></article>
      <article class="stat-card"><div class="stat-label">O‘rtacha baho <span class="stat-icon">☆</span></div><div class="stat-value">${stats.average ? stats.average.toFixed(1) : '—'}<small class="small muted">${stats.average ? ' / 5' : ''}</small></div><div class="stat-note">O‘tilgan darslar bo‘yicha</div></article>
      <article class="stat-card"><div class="stat-label">Imtihon holati <span class="stat-icon">✓</span></div><div class="stat-value" style="font-size:21px">${examReady(user) ? 'Tayyor' : 'Jarayonda'}</div><div class="stat-note">${examReady(user) ? 'Omad tilaymiz!' : 'Soat va baho talabi bajarilishi kerak'}</div></article>
    </div>
    ${upcoming.some(item => new Date(item.start) > new Date() && new Date(item.start) < addHours(new Date(), 24)) ? `<div class="notice">⏰ Eslatma: yaqin 24 soat ichida amaliy darsingiz bor. Vaqtida kelishni unutmang.</div>` : ''}
    ${!user.category ? `<div class="notice">Administrator sizni toifa va guruhga biriktirgach, o‘quv soatlaringiz hisoblanadi.</div>` : ''}
    <div class="grid content-grid">
      <section class="panel"><div class="panel-head"><div><h2>Yaqin mashg‘ulotlar</h2><p>Jadvalingizdagi kelgusi amaliy darslar</p></div><button class="button secondary small-button" data-view="book">+ Dars band qilish</button></div>
        ${upcoming.length ? `<div class="list">${upcoming.slice(0, 5).map(lesson => lessonRow(lesson, user.id)).join('')}</div>` : `<div class="empty">Hozircha rejalashtirilgan dars yo‘q.<br>Bo‘sh vaqtdan tanlab darsga yoziling.</div>`}
      </section>
      <div>
        <section class="panel"><div class="panel-head"><div><h2>Qayta bajariladigan mashqlar</h2><p>Instruktor bergan topshiriqlar</p></div></div>
          ${retry.length ? `<div class="list">${retry.map(lesson => `<div class="list-row"><div class="row-main"><strong>${escapeHtml(lesson.retryTask)}</strong><span>${formatDateTime(lesson.start)} · ${escapeHtml(userName(lesson.instructorId))}</span></div><span class="badge orange">Keyingi darsda</span></div>`).join('')}</div>` : `<div class="empty">Hozircha qayta bajarish mashqi yo‘q.</div>`}
        </section>
        <section class="panel"><div class="panel-head"><div><h2>O‘quv maqsadi</h2><p>${user.category ? `${user.category} toifasi · ${user.group ? escapeHtml(user.group) : 'Guruh biriktirilmagan'}` : 'Toifa kutilmoqda'}</p></div></div>
          <div class="row-main"><strong>${stats.required ? `${stats.done} / ${stats.required} amaliy soat` : 'Toifa belgilanmagan'}</strong><span>Imtihonga tayyorlik uchun o‘rtacha baho kamida ${PASSING_GRADE} bo‘lishi kerak.</span></div>
        </section>
      </div>
    </div>`;
}

function lessonRow(lesson, viewerId, options = {}) {
  const statusLabel = lesson.status === 'booked' ? 'Rejalashtirilgan' : lesson.status === 'cancelled' ? 'Bekor qilingan' : 'O‘tilgan';
  const badgeClass = lesson.status === 'booked' ? 'orange' : lesson.status === 'cancelled' ? 'red' : 'green';
  const otherName = options.instructor ? userName(lesson.studentId) : userName(lesson.instructorId);
  const canCancel = !options.instructor && lesson.status === 'booked' && new Date() <= new Date(new Date(lesson.start).getTime() - 12 * 3600000);
  const cancelButton = canCancel ? `<button class="button danger small-button" data-cancel="${lesson.id}">Bekor qilish</button>` : '';
  return `<div class="list-row"><div class="row-main"><strong>${formatDateTime(lesson.start)} · ${escapeHtml(otherName)}</strong><span>${escapeHtml(carName(lesson.carId))} · ${lesson.duration || 1} soat${lesson.practice ? ` · ${escapeHtml(lesson.practice)}` : ''}</span>${lesson.comment ? `<span>Izoh: ${escapeHtml(lesson.comment)}</span>` : ''}${lesson.retryTask ? `<span>Qayta mashq: ${escapeHtml(lesson.retryTask)}${lesson.retryResult ? ` — ${escapeHtml(lesson.retryResult)}` : ''}</span>` : ''}</div><div class="row-actions"><span class="badge ${badgeClass}">${statusLabel}</span>${lesson.grade ? `<span class="badge">★ ${lesson.grade}/5</span>` : ''}${cancelButton}</div></div>`;
}

function renderBooking(user) {
  const instructors = db.users.filter(item => item.role === 'instructor');
  const todayHours = db.lessons
    .filter(item => item.studentId === user.id && item.status !== 'cancelled' && dateKey(item.start) === todayInput())
    .reduce((sum, item) => sum + Number(item.duration || 1), 0);
  return `<div class="grid content-grid">
    <section class="panel"><div class="panel-head"><div><h2>Bo‘sh vaqtni tanlang</h2><p>Har bir mashg‘ulot 1 soat. Kuniga ko‘pi bilan 2 soat.</p></div></div>
      ${instructors.length ? `<div class="form-grid">
        <div class="field"><label for="book-instructor">Instruktor</label><select id="book-instructor"><option value="">Tanlang</option>${instructors.map(item => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="book-date">Sana</label><input type="date" id="book-date" min="${todayInput()}" value="${todayInput()}"></div>
      </div><div id="weekly-availability" class="weekly-availability">${weeklyAvailabilityMarkup('')}</div><div id="slot-results" class="divider"></div>
      <div class="form-actions"><button class="button" id="book-submit" disabled>Darsga yozilish</button></div>
      <p class="form-note">Bekor qilish faqat dars boshlanishidan kamida 12 soat oldin mumkin. Keyin dars o‘tilgan soat sifatida hisoblanadi.</p>` : `<div class="empty">Hozircha instruktor yoki bo‘sh jadval mavjud emas.</div>`}
    </section>
    <section class="panel"><div class="panel-head"><div><h2>Kunlik cheklov</h2><p>Amaldagi biznes qoidasi</p></div></div>
      <div class="row-main"><strong>${todayHours} / 2 soat</strong><span>Bugungi yozuvlar va o‘tilgan darslar</span></div>
      <div class="divider"></div><div class="row-main"><strong>Toifangiz: ${user.category || 'Belgilanmagan'}</strong><span>Toifa va guruhni administrator biriktiradi.</span></div>
    </section>
  </div>`;
}

function slotChoices(instructorId, date) {
  if (!instructorId || !date) return [];
  const day = new Date(`${date}T12:00:00`).getDay();
  const weekday = (day + 6) % 7;
  const slots = db.availability.filter(item => item.instructorId === instructorId && Number(item.day) === weekday);
  const choices = [];
  slots.forEach(slot => {
    const [fromH, fromM] = slot.from.split(':').map(Number);
    const [toH, toM] = slot.to.split(':').map(Number);
    for (let minutes = fromH * 60 + fromM; minutes + 60 <= toH * 60 + toM; minutes += 60) {
      const time = { hour: Math.floor(minutes / 60), minute: minutes % 60 };
      const start = dateTime(date, `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`);
      const end = addHours(start, 1);
      if (start <= new Date()) continue;
      const cars = carsForSlot(instructorId, weekday, time, start, end);
      if (!cars.length) continue;
      const hasLesson = db.lessons.some(lesson => lesson.status !== 'cancelled' && lesson.instructorId === instructorId && isOverlap(start, end, lesson.start, addHours(lesson.start, lesson.duration || 1)));
      const withinDayLimit = db.lessons.filter(lesson => lesson.studentId === currentUser().id && lesson.status !== 'cancelled' && dateKey(lesson.start) === date).reduce((sum, lesson) => sum + Number(lesson.duration || 1), 0) < 2;
      choices.push({ time, start, car: cars[0], blocked: hasLesson || !withinDayLimit });
    }
  });
  return choices.sort((a, b) => a.start - b.start);
}

function showSlots(user) {
  const instructor = document.querySelector('#book-instructor')?.value || '';
  const date = document.querySelector('#book-date')?.value || '';
  const weeklyAvailability = document.querySelector('#weekly-availability');
  const results = document.querySelector('#slot-results');
  const submit = document.querySelector('#book-submit');
  if (!results || !submit) return;
  if (weeklyAvailability) weeklyAvailability.innerHTML = weeklyAvailabilityMarkup(instructor);
  const choices = slotChoices(instructor, date);
  selectedSlot = '';
  submit.disabled = true;
  results.innerHTML = choices.length
    ? `<div class="muted small">Mavjud vaqtlar — tanlangan vaqtda avtomobil va instruktor bo‘sh bo‘lishi tekshiriladi.</div><div class="slot-list">${choices.map(item => {
      const key = item.start.toISOString();
      return `<button type="button" class="slot-option" data-slot="${key}" ${item.blocked ? 'disabled' : ''}>${String(item.time.hour).padStart(2, '0')}:${String(item.time.minute).padStart(2, '0')}</button>`;
    }).join('')}</div>`
    : `<div class="empty">Tanlangan kunda bo‘sh vaqt topilmadi.</div>`;
  results.querySelectorAll('[data-slot]').forEach(button => button.addEventListener('click', () => {
    selectedSlot = button.dataset.slot;
    results.querySelectorAll('[data-slot]').forEach(item => item.classList.toggle('selected', item === button));
    submit.disabled = false;
  }));
}

function renderStudentLessons(user) {
  const lessons = db.lessons.filter(item => item.studentId === user.id).sort((a, b) => new Date(b.start) - new Date(a.start));
  return `<section class="panel"><div class="panel-head"><div><h2>Barcha mashg‘ulotlar</h2><p>Yozilgan, o‘tilgan va bekor qilingan darslar tarixi</p></div><button class="button small-button" data-view="book">+ Dars band qilish</button></div>
    ${lessons.length ? `<div class="list">${lessons.map(lesson => lessonRow(lesson, user.id)).join('')}</div>` : `<div class="empty">Mashg‘ulotlar tarixi bo‘sh.</div>`}
  </section>`;
}

const weekdays = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];

function weeklyAvailabilityMarkup(instructorId) {
  if (!instructorId) return '<div class="empty">Instruktorni tanlang — uning haftalik bo‘sh kunlari va soatlari shu yerda ko‘rinadi.</div>';
  const slots = db.availability
    .filter(item => item.instructorId === instructorId)
    .sort((a, b) => Number(a.day) - Number(b.day) || a.from.localeCompare(b.from));
  if (!slots.length) return '<div class="empty">Bu instruktor haftalik ish jadvalini hali kiritmagan.</div>';
  const byDay = weekdays.map((day, index) => ({
    day,
    slots: slots.filter(slot => Number(slot.day) === index)
  })).filter(item => item.slots.length);
  return `<div class="availability-head"><strong>${escapeHtml(userName(instructorId))} · haftalik ish jadvali</strong><span>Takrorlanuvchi vaqtlar</span></div><div class="availability-days">${byDay.map(item => `<div class="availability-day"><strong>${item.day}</strong><div>${item.slots.map(slot => `<span class="availability-time">${slot.from}–${slot.to}${slot.carId ? ` · ${escapeHtml(carName(slot.carId))}` : ''}</span>`).join('')}</div></div>`).join('')}</div><p class="form-note">Tanlangan sana uchun band bo‘lmagan aniq soatlar pastdagi tanlovda ko‘rsatiladi.</p>`;
}

function instructorLessons(instructorId) {
  return db.lessons.filter(item => item.instructorId === instructorId && item.status !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
}

function renderInstructorView(user) {
  if (activeView === 'schedule') return renderSchedule(user);
  if (activeView === 'lessons') return renderInstructorLessons(user);
  if (activeView === 'statistics') return renderStatistics(user);
  const upcoming = instructorLessons(user.id).filter(item => item.status === 'booked');
  const assignedCars = db.cars.filter(car => car.instructorId === user.id);
  const hoursThisWeek = instructorLessons(user.id).filter(lesson => {
    const day = lessonTime(lesson);
    const from = new Date(); from.setDate(from.getDate() - ((from.getDay() + 6) % 7)); from.setHours(0, 0, 0, 0);
    return day >= from;
  }).reduce((sum, lesson) => sum + Number(lesson.duration || 1), 0);
  return `<div class="stats-grid grid">
      <article class="stat-card"><div class="stat-label">Kelgusi mashg‘ulotlar <span class="stat-icon">▤</span></div><div class="stat-value">${upcoming.length}</div><div class="stat-note">Jadval bo‘yicha</div></article>
      <article class="stat-card"><div class="stat-label">Bu haftadagi soatlar <span class="stat-icon">◷</span></div><div class="stat-value">${hoursThisWeek}</div><div class="stat-note">Rejalashtirilgan va o‘tilgan</div></article>
      <article class="stat-card"><div class="stat-label">Biriktirilgan avtomobil <span class="stat-icon">▱</span></div><div class="stat-value">${assignedCars.length}</div><div class="stat-note">${assignedCars.length ? assignedCars.map(car => escapeHtml(car.plate)).join(', ') : 'Administrator biriktiradi'}</div></article>
      <article class="stat-card"><div class="stat-label">Haftalik jadval <span class="stat-icon">✓</span></div><div class="stat-value">${db.availability.filter(item => item.instructorId === user.id).length}</div><div class="stat-note">Ish vaqt oralig‘i</div></article>
    </div>
    <div class="grid content-grid"><section class="panel"><div class="panel-head"><div><h2>Yaqin mashg‘ulotlar</h2><p>O‘quvchilar bilan kelgusi darslar</p></div><button class="button secondary small-button" data-view="lessons">Barchasi</button></div>
      ${upcoming.length ? `<div class="list">${upcoming.slice(0, 6).map(item => lessonRow(item, user.id, { instructor: true })).join('')}</div>` : `<div class="empty">Rejalashtirilgan mashg‘ulot yo‘q.</div>`}
    </section><div>
      <section class="panel"><div class="panel-head"><div><h2>Haftalik ish jadvali</h2><p>O‘quvchilar band qilishi uchun vaqt belgilang</p></div></div><button class="button small-button" data-view="schedule">Jadvalni tahrirlash</button></section>
      ${retryTasksForInstructor(user.id)}
    </div></div>`;
}

function retryTasksForInstructor(instructorId) {
  const tasks = db.lessons.filter(item => item.instructorId === instructorId && item.retryTask && !item.retryResult);
  return `<section class="panel"><div class="panel-head"><div><h2>Kutilayotgan qayta mashqlar</h2><p>O‘quvchi keyingi darsda natijasini qayd etadi</p></div></div>${tasks.length ? `<div class="list">${tasks.map(item => `<div class="list-row"><div class="row-main"><strong>${escapeHtml(item.retryTask)}</strong><span>${escapeHtml(userName(item.studentId))} · ${formatDateTime(item.start)}</span></div><span class="badge orange">Kutilmoqda</span></div>`).join('')}</div>` : `<div class="empty">Qayta mashq kutilmayapti.</div>`}</section>`;
}

function renderSchedule(user) {
  const availability = db.availability.filter(item => item.instructorId === user.id);
  const cars = db.cars.filter(car => car.instructorId === user.id);
  return `<div class="grid content-grid">
    <section class="panel"><div class="panel-head"><div><h2>Yangi ish vaqti</h2><p>Takrorlanuvchi haftalik jadvalga vaqt qo‘shing</p></div></div>
      ${cars.length ? `<form id="availability-form"><div class="form-grid">
        <div class="field"><label for="availability-day">Hafta kuni</label><select id="availability-day" name="day">${weekdays.map((day, index) => `<option value="${index}">${day}</option>`).join('')}</select></div>
        <div class="field"><label for="availability-car">Avtomobil</label><select id="availability-car" name="carId" required>${cars.map(car => `<option value="${car.id}">${escapeHtml(car.name)} · ${escapeHtml(car.plate)}</option>`).join('')}</select></div>
        <div class="field"><label for="availability-from">Boshlanish</label><input id="availability-from" name="from" type="time" value="09:00" required></div>
        <div class="field"><label for="availability-to">Tugash</label><input id="availability-to" name="to" type="time" value="17:00" required></div>
      </div><div class="form-actions"><button class="button">Jadvalga qo‘shish</button></div></form>` : `<div class="notice">Jadval yaratish uchun administrator sizga avtomobil biriktirishi kerak.</div>`}
    </section>
    <section class="panel"><div class="panel-head"><div><h2>Joriy jadval</h2><p>${availability.length} ta vaqt oralig‘i</p></div></div>
      ${availability.length ? `<div class="list">${availability.map(item => `<div class="list-row"><div class="row-main"><strong>${weekdays[item.day]} · ${item.from}–${item.to}</strong><span>${escapeHtml(carName(item.carId))}</span></div><button class="button danger small-button" data-delete-availability="${item.id}">O‘chirish</button></div>`).join('')}</div>` : `<div class="empty">Hali haftalik ish vaqti belgilanmagan.</div>`}
    </section>
  </div>`;
}

function renderInstructorLessons(user) {
  const lessons = db.lessons.filter(item => item.instructorId === user.id).sort((a, b) => new Date(a.start) - new Date(b.start));
  return `<section class="panel"><div class="panel-head"><div><h2>Mashg‘ulotlarni boshqarish</h2><p>Dars yakunini, baho va o‘quvchi izohini qayd eting</p></div></div>
    ${lessons.length ? `<div class="list">${lessons.map(lesson => instructorLessonCard(lesson)).join('')}</div>` : `<div class="empty">Sizga biriktirilgan mashg‘ulotlar hozircha yo‘q.</div>`}
  </section>`;
}

function instructorLessonCard(lesson) {
  const canRecord = lesson.status !== 'cancelled';
  const priorTask = db.lessons.find(item => item.studentId === lesson.studentId && item.instructorId === lesson.instructorId && item.retryTask && !item.retryResult && new Date(item.start) < new Date(lesson.start));
  return `<article class="list-row" style="align-items:flex-start"><div class="row-main" style="flex:1">
    <strong>${formatDateTime(lesson.start)} · ${escapeHtml(userName(lesson.studentId))}</strong>
    <span>${escapeHtml(carName(lesson.carId))} · ${lesson.duration || 1} soat · <span class="badge ${lesson.status === 'booked' ? 'orange' : lesson.status === 'cancelled' ? 'red' : 'green'}">${lesson.status === 'booked' ? 'Rejalashtirilgan' : lesson.status === 'cancelled' ? 'Bekor qilingan' : 'O‘tilgan'}</span></span>
    ${lesson.comment ? `<span>Izoh: ${escapeHtml(lesson.comment)}</span>` : ''}
    ${priorTask ? `<span class="badge orange">Keyingi dars mashqi: ${escapeHtml(priorTask.retryTask)}</span>` : ''}
    ${lesson.retryResult ? `<span>Qayta mashq natijasi: ${escapeHtml(lesson.retryResult)}</span>` : ''}
    ${canRecord ? `<details style="margin-top:10px"><summary class="text-button" style="cursor:pointer">Natijani qayd etish / tahrirlash</summary>
      <form class="record-form" data-record="${lesson.id}" style="margin-top:12px">
        ${priorTask && !priorTask.retryResult ? `<div class="field"><label>Oldingi qayta mashq natijasi</label><input name="retryResult" placeholder="Masalan, muvaffaqiyatli bajarildi"></div>` : ''}
        <div class="form-grid" style="margin-top:10px">
          <div class="field"><label>Mashq turi</label><select name="practice"><option value="">Tanlang</option>${['Shahar', 'Maydoncha', 'Parkovka'].map(value => `<option ${lesson.practice === value ? 'selected' : ''}>${value}</option>`).join('')}</select></div>
          <div class="field"><label>Baho (1–5)</label><select name="grade"><option value="">Tanlang</option>${[1,2,3,4,5].map(value => `<option value="${value}" ${Number(lesson.grade) === value ? 'selected' : ''}>${value}</option>`).join('')}</select></div>
          <div class="field full"><label>O‘quvchiga izoh</label><textarea name="comment" placeholder="Dars bo‘yicha qisqa fikr">${escapeHtml(lesson.comment || '')}</textarea></div>
          <div class="field full"><label>Keyingi dars uchun qayta mashq (ixtiyoriy)</label><input name="retryTask" value="${escapeHtml(lesson.retryTask || '')}" placeholder="Masalan, parallel parkovkani takrorlash"></div>
        </div>
        <div class="form-actions"><button class="button small-button" type="submit">Natijani saqlash</button></div>
      </form>
    </details>` : ''}
  </div></article>`;
}

function renderStatistics(user) {
  const entries = weekdays.map((day, index) => {
    const planned = db.availability.filter(item => item.instructorId === user.id && Number(item.day) === index)
      .reduce((sum, item) => {
        const [h1, m1] = item.from.split(':').map(Number);
        const [h2, m2] = item.to.split(':').map(Number);
        return sum + (h2 * 60 + m2 - h1 * 60 - m1) / 60;
      }, 0);
    const lessons = instructorLessons(user.id).filter(item => ((new Date(item.start).getDay() + 6) % 7) === index)
      .reduce((sum, item) => sum + Number(item.duration || 1), 0);
    const rate = planned ? Math.min(100, Math.round(lessons / planned * 100)) : 0;
    return { day, planned, lessons, rate };
  });
  const planned = entries.reduce((sum, item) => sum + item.planned, 0);
  const taught = entries.reduce((sum, item) => sum + item.lessons, 0);
  return `<div class="stats-grid grid">
    <article class="stat-card"><div class="stat-label">Rejalashtirilgan ish vaqti</div><div class="stat-value">${planned}<small class="small muted"> soat/hafta</small></div></article>
    <article class="stat-card"><div class="stat-label">Mashg‘ulotlar</div><div class="stat-value">${taught}<small class="small muted"> soat</small></div></article>
    <article class="stat-card"><div class="stat-label">Umumiy bandlik</div><div class="stat-value">${planned ? Math.min(100, Math.round(taught / planned * 100)) : 0}<small class="small muted">%</small></div></article>
    <article class="stat-card"><div class="stat-label">Avtomobil</div><div class="stat-value">${db.cars.filter(car => car.instructorId === user.id).length}</div></article>
  </div>
  <section class="panel"><div class="panel-head"><div><h2>Hafta kunlari bo‘yicha bandlik</h2><p>Jadvaldagi ish vaqti va band qilingan soatlar</p></div></div>
    <div class="list">${entries.map(item => `<div class="list-row"><div class="row-main" style="flex:1"><strong>${item.day} <span class="muted">· ${item.lessons}/${item.planned} soat</span></strong><div class="progress-track"><span style="width:${item.rate}%"></span></div></div><span class="badge">${item.rate}%</span></div>`).join('')}</div>
  </section>`;
}

function renderAdminView(user) {
  if (activeView === 'students') return renderAdminStudents();
  if (activeView === 'instructors') return renderAdminInstructors();
  if (activeView === 'admin-lessons') return renderAdminLessons();
  if (activeView === 'admin-statistics') return renderAdminStatistics();
  if (activeView === 'cars') return renderAdminCars();
  if (activeView === 'maintenance') return renderMaintenance();
  const students = selectedStudents();
  const instructors = db.users.filter(item => item.role === 'instructor');
  const ready = students.filter(examReady);
  const lessons = db.lessons.filter(item => item.status === 'booked');
  const completed = db.lessons.filter(item => item.status === 'completed');
  const cancelled = db.lessons.filter(item => item.status === 'cancelled');
  const cars = db.cars.length;
  return `<div class="stats-grid grid">
    <article class="stat-card"><div class="stat-label">O‘quvchilar <span class="stat-icon">♙</span></div><div class="stat-value">${students.length}</div><div class="stat-note">Tizimdagi jami</div></article>
    <article class="stat-card"><div class="stat-label">Instruktorlar <span class="stat-icon">♧</span></div><div class="stat-value">${instructors.length}</div><div class="stat-note">Faol hisoblar</div></article>
    <article class="stat-card"><div class="stat-label">Mashg‘ulotlar <span class="stat-icon">▤</span></div><div class="stat-value">${db.lessons.length}</div><div class="stat-note">Rejada ${lessons.length} · O‘tilgan ${completed.length} · Bekor ${cancelled.length}</div></article>
    <article class="stat-card"><div class="stat-label">Imtihonga tayyor <span class="stat-icon">✓</span></div><div class="stat-value">${ready.length}</div><div class="stat-note">${cars} ta avtomobil ro‘yxatda</div></article>
  </div>
  <div class="grid content-grid"><section class="panel"><div class="panel-head"><div><h2>Oxirgi mashg‘ulotlar</h2><p>Barcha o‘quvchi va instruktorlar jadvali</p></div><button class="button secondary small-button" data-view="admin-lessons">Barchasini ko‘rish</button></div>
      ${db.lessons.length ? `<div class="list">${db.lessons.slice().sort((a, b) => new Date(b.start) - new Date(a.start)).slice(0, 6).map(adminLessonRow).join('')}</div>` : `<div class="empty">Mashg‘ulotlar hali yo‘q.</div>`}
    </section><div>
      <section class="panel"><div class="panel-head"><div><h2>Imtihonga tayyor o‘quvchilar</h2><p>Toifa soati to‘lgan va o‘rtacha bahosi ${PASSING_GRADE}+ bo‘lganlar</p></div><button class="button secondary small-button" data-view="students">O‘quvchilar</button></div>
      ${ready.length ? `<div class="list">${ready.map(student => `<div class="list-row"><div class="row-main"><strong>${escapeHtml(student.name)}</strong><span>${student.category} toifasi · ${escapeHtml(student.group || 'Guruh belgilanmagan')} · ${gradeAverage(student.id).toFixed(1)} baho</span></div><span class="badge green">Tayyor</span></div>`).join('')}</div>` : `<div class="empty">Hozircha imtihonga tayyor o‘quvchi yo‘q.</div>`}
    </section>
      <section class="panel"><div class="panel-head"><div><h2>Tezkor amallar</h2><p>Tizim ma’lumotlarini boshqaring</p></div></div><div class="form-actions"><button class="button secondary" data-view="students">O‘quvchilar</button><button class="button secondary" data-view="instructors">Instruktorlar</button><button class="button secondary" data-view="admin-statistics">Statistika</button><button class="button secondary" data-view="cars">Avtomobillar</button><button class="button secondary" data-view="maintenance">Texnik ko‘rik</button></div></section>
      <section class="panel"><div class="panel-head"><div><h2>Yangi ro‘yxatdan o‘tganlar</h2><p>Oxirgi qo‘shilgan foydalanuvchilar</p></div></div>${db.users.slice(-5).reverse().map(item => `<div class="list-row"><div class="row-main"><strong>${escapeHtml(item.name)}</strong><span>${roleTitles[item.role]} · ${escapeHtml(item.email)}</span></div><span class="badge">${roleTitles[item.role]}</span></div>`).join('') || '<div class="empty">Foydalanuvchi yo‘q.</div>'}</section>
    </div></div>`;
}

function renderAdminStudents() {
  const students = selectedStudents();
  return `<section class="panel"><div class="panel-head"><div><h2>O‘quvchi va imtihon holati</h2><p>Har bir o‘quvchiga toifa va guruh biriktiring</p></div></div>
    ${students.length ? `<div class="edit-list">${students.map(student => {
      const done = hoursForStudent(student.id, 'completed');
      return `<article class="edit-card"><div class="edit-card-head"><div><strong>${escapeHtml(student.name)}</strong><span>${done} / ${CATEGORY_HOURS[student.category] || '—'} soat · o‘rtacha ${gradeAverage(student.id) ? gradeAverage(student.id).toFixed(1) : '—'} · <span class="badge ${examReady(student) ? 'green' : ''}">${examReady(student) ? 'Imtihonga tayyor' : 'Jarayonda'}</span></span></div></div>
        <form class="student-edit" data-student="${student.id}"><div class="form-grid">
          <div class="field"><label>Ism familiya</label><input name="name" required value="${escapeHtml(student.name)}"></div>
          <div class="field"><label>Email</label><input name="email" type="email" required value="${escapeHtml(student.email)}"></div>
          <div class="field"><label>Toifa</label><select name="category"><option value="">Tanlang</option><option value="B" ${student.category === 'B' ? 'selected' : ''}>B</option><option value="C" ${student.category === 'C' ? 'selected' : ''}>C</option></select></div>
          <div class="field"><label>Guruh</label><input name="group" value="${escapeHtml(student.group || '')}" placeholder="Masalan, B-24"></div>
          <div class="field full"><label>Yangi parol <span class="muted">(o‘zgartirmaslik uchun bo‘sh qoldiring)</span></label><input name="password" type="password" minlength="8"></div>
        </div><div class="form-actions"><button class="button small-button">O‘quvchini saqlash</button></div></form>
      </article>`;
    }).join('')}</div>` : `<div class="empty">O‘quvchi hisoblari hali yo‘q. Yangi foydalanuvchi ro‘yxatdan o‘tgach shu yerda ko‘rinadi.</div>`}
  </section>`;
}

function renderAdminInstructors() {
  const instructors = db.users.filter(item => item.role === 'instructor');
  const selected = instructors.find(item => item.id === selectedInstructorId);
  const schedule = selected
    ? db.availability.filter(slot => slot.instructorId === selected.id).map(slot => `${weekdays[slot.day]} ${slot.from}–${slot.to}`).join(', ') || 'Jadval belgilanmagan'
    : '';
  return `<div class="grid content-grid">
    <section class="panel"><div class="panel-head"><div><h2>Instruktorlar ro‘yxati</h2><p>${instructors.length} ta profil · tahrirlash uchun tanlang</p></div></div>
      <div class="field"><label for="instructor-search">Qidirish</label><input id="instructor-search" type="search" value="${escapeHtml(instructorSearchQuery)}" placeholder="Ism yoki email bo‘yicha"></div>
      <div id="instructor-picker-list" class="instructor-picker-list">${instructorPickerRows(instructors, instructorSearchQuery)}</div>
    </section>
    <section class="panel"><div class="panel-head"><div><h2>${selected ? 'Instruktorni tahrirlash' : 'Instruktor tanlanmagan'}</h2><p>${selected ? 'Profil ma’lumotlari va kirish parolini o‘zgartiring' : 'Ro‘yxatdan instruktorni tanlang'}</p></div></div>
      ${selected ? `<div class="selected-instructor-meta"><span>${db.cars.filter(car => car.instructorId === selected.id).length} avtomobil</span><span>${instructorLessons(selected.id).length} mashg‘ulot</span><span>Jadval: ${escapeHtml(schedule)}</span></div>
        <form class="instructor-edit" data-instructor="${selected.id}"><div class="form-grid">
          <div class="field"><label>Ism familiya</label><input name="name" required value="${escapeHtml(selected.name)}"></div>
          <div class="field"><label>Email</label><input name="email" type="email" required value="${escapeHtml(selected.email)}"></div>
          <div class="field full"><label>Yangi parol <span class="muted">(o‘zgartirmaslik uchun bo‘sh qoldiring)</span></label><input name="password" type="password" minlength="8"></div>
        </div><div class="form-actions"><button class="button small-button">Saqlash</button><button class="button danger small-button" type="button" data-delete-instructor="${selected.id}">O‘chirish</button></div></form>`
        : `<div class="empty">Chap tomondagi qidiruvdan instruktorni tanlab, profilini tahrirlang.</div>`}
    </section>
  </div>
  <section class="panel instructor-create-panel"><div class="panel-head"><div><h2>Yangi instruktor qo‘shish</h2><p>Hisob yaratilgach, avtomobilni “Avtomobillar” bo‘limidan biriktiring</p></div></div>
    <form id="instructor-form"><div class="form-grid">
      <div class="field"><label>Ism familiya</label><input name="name" required></div>
      <div class="field"><label>Email</label><input name="email" type="email" required></div>
      <div class="field"><label>Vaqtinchalik parol</label><input name="password" type="password" required minlength="8"></div>
    </div><div class="form-actions"><button class="button">Instruktor yaratish</button></div></form>
  </section>`;
}

function instructorPickerRows(instructors, query) {
  const search = query.trim().toLocaleLowerCase();
  const filtered = instructors.filter(item => `${item.name} ${item.email}`.toLocaleLowerCase().includes(search));
  if (!filtered.length) return '<div class="empty">Mos instruktor topilmadi.</div>';
  return filtered.map(instructor => `<button type="button" class="instructor-picker-item ${instructor.id === selectedInstructorId ? 'selected' : ''}" data-select-instructor="${instructor.id}">
    <span class="avatar">${escapeHtml(instructor.name.slice(0, 1).toUpperCase())}</span>
    <span class="instructor-picker-copy"><strong>${escapeHtml(instructor.name)}</strong><small>${escapeHtml(instructor.email)}</small></span>
    <span class="picker-arrow">›</span>
  </button>`).join('');
}

function adminLessonRow(lesson) {
  const status = lesson.status === 'booked' ? 'Rejalashtirilgan' : lesson.status === 'completed' ? 'O‘tilgan' : 'Bekor qilingan';
  const badge = lesson.status === 'booked' ? 'orange' : lesson.status === 'completed' ? 'green' : 'red';
  return `<div class="list-row admin-lesson-row"><div class="row-main"><strong>${formatDateTime(lesson.start)} · ${escapeHtml(userName(lesson.studentId))}</strong><span>Instruktor: ${escapeHtml(userName(lesson.instructorId))} · ${escapeHtml(carName(lesson.carId))} · ${lesson.duration || 1} soat</span>${lesson.practice ? `<span>Mashq: ${escapeHtml(lesson.practice)}${lesson.grade ? ` · Baho: ${lesson.grade}/5` : ''}</span>` : ''}${lesson.comment ? `<span>Izoh: ${escapeHtml(lesson.comment)}</span>` : ''}${lesson.retryTask ? `<span>Qayta mashq: ${escapeHtml(lesson.retryTask)}${lesson.retryResult ? ` · Natija: ${escapeHtml(lesson.retryResult)}` : ''}</span>` : ''}</div><span class="badge ${badge}">${status}</span></div>`;
}

function renderAdminLessons() {
  const lessons = db.lessons.slice().sort((a, b) => new Date(b.start) - new Date(a.start));
  return `<section class="panel"><div class="panel-head"><div><h2>Barcha mashg‘ulotlar</h2><p>O‘quvchi, instruktor, avtomobil, baho va izohlar</p></div><span class="badge">${lessons.length} ta</span></div>
    ${lessons.length ? `<div class="list">${lessons.map(adminLessonRow).join('')}</div>` : `<div class="empty">Mashg‘ulotlar hali yo‘q.</div>`}
  </section>`;
}

function adminWeeklyStats() {
  const start = new Date();
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return db.users.filter(item => item.role === 'instructor').map(instructor => {
    const planned = db.availability.filter(slot => slot.instructorId === instructor.id).reduce((sum, slot) => {
      const [fromHour, fromMinute] = slot.from.split(':').map(Number);
      const [toHour, toMinute] = slot.to.split(':').map(Number);
      return sum + (toHour * 60 + toMinute - fromHour * 60 - fromMinute) / 60;
    }, 0);
    const hours = db.lessons.filter(lesson => lesson.instructorId === instructor.id && lesson.status !== 'cancelled' && new Date(lesson.start) >= start && new Date(lesson.start) < end)
      .reduce((sum, lesson) => sum + Number(lesson.duration || 1), 0);
    return { instructor, planned, hours, rate: planned ? Math.min(100, Math.round(hours / planned * 100)) : 0 };
  });
}

function instructorChart(stats) {
  const maxHours = Math.max(1, ...stats.map(item => item.hours));
  const step = 640 / Math.max(stats.length, 1);
  const bars = stats.map((item, index) => {
    const height = item.hours ? Math.max(5, Math.round(item.hours / maxHours * 145)) : 4;
    const width = Math.min(48, step - 10);
    const x = 28 + index * step + (step - width) / 2;
    const shortName = item.instructor.name.length > 10 ? `${item.instructor.name.slice(0, 9)}…` : item.instructor.name;
    return `<rect class="chart-bar" x="${x}" y="${190 - height}" width="${width}" height="${height}" rx="6"><title>${escapeHtml(item.instructor.name)}: ${item.hours} soat</title></rect><text class="chart-value" x="${x + width / 2}" y="${180 - height}">${item.hours}s</text><text class="chart-label" x="${x + width / 2}" y="214">${escapeHtml(shortName)}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 680 245" role="img" aria-label="Instruktorlar haftalik mashg‘ulot soatlari"><line class="chart-axis" x1="20" y1="190" x2="660" y2="190"></line>${bars}</svg>`;
}

function renderAdminStatistics() {
  const stats = adminWeeklyStats();
  const lessons = db.lessons;
  const completedHours = lessons.filter(item => item.status === 'completed').reduce((sum, item) => sum + Number(item.duration || 1), 0);
  const grades = lessons.filter(item => item.status === 'completed' && Number(item.grade) > 0).map(item => Number(item.grade));
  const mean = grades.length ? (grades.reduce((sum, item) => sum + item, 0) / grades.length).toFixed(1) : '—';
  return `<div class="stats-grid grid">
    <article class="stat-card"><div class="stat-label">Jami o‘quvchilar</div><div class="stat-value">${selectedStudents().length}</div></article>
    <article class="stat-card"><div class="stat-label">Jami instruktorlar</div><div class="stat-value">${stats.length}</div></article>
    <article class="stat-card"><div class="stat-label">O‘tilgan soatlar</div><div class="stat-value">${completedHours}</div></article>
    <article class="stat-card"><div class="stat-label">O‘rtacha baho</div><div class="stat-value">${mean}<small class="small muted">${mean === '—' ? '' : ' / 5'}</small></div></article>
  </div>
  <section class="panel"><div class="panel-head"><div><h2>Instruktorlar bandligi</h2><p>Joriy haftada o‘tilgan/rejalashtirilgan ish soatlari</p></div></div>
    ${stats.length ? `<div class="chart-wrap">${instructorChart(stats)}</div><div class="list">${stats.map(item => `<div class="list-row"><div class="row-main" style="flex:1"><strong>${escapeHtml(item.instructor.name)} <span class="muted">· ${item.hours}/${item.planned} soat</span></strong><div class="progress-track"><span style="width:${item.rate}%"></span></div></div><span class="badge">${item.rate}%</span></div>`).join('')}</div>` : `<div class="empty">Instruktor statistikasi mavjud emas.</div>`}
  </section>
  <section class="panel"><div class="panel-head"><div><h2>Mashg‘ulotlar holati</h2><p>Jami ${lessons.length} ta yozuv</p></div></div>
    <div class="chip-row"><span class="badge orange">Rejalashtirilgan: ${lessons.filter(item => item.status === 'booked').length}</span><span class="badge green">O‘tilgan: ${lessons.filter(item => item.status === 'completed').length}</span><span class="badge red">Bekor qilingan: ${lessons.filter(item => item.status === 'cancelled').length}</span></div>
  </section>`;
}

function renderAdminCars() {
  const instructors = db.users.filter(item => item.role === 'instructor');
  return `<div class="grid content-grid">
    <section class="panel"><div class="panel-head"><div><h2>Avtomobil qo‘shish</h2><p>Avtomobilni instruktorga biriktiring</p></div></div>
      <form id="car-form"><div class="form-grid">
        <div class="field"><label for="car-name">Rusum / nomi</label><input id="car-name" name="name" required placeholder="Chevrolet Cobalt"></div>
        <div class="field"><label for="car-plate">Davlat raqami</label><input id="car-plate" name="plate" required placeholder="01 A 123 BC"></div>
        <div class="field full"><label for="car-instructor">Instruktor</label><select id="car-instructor" name="instructorId"><option value="">Biriktirilmagan</option>${instructors.map(item => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('')}</select></div>
      </div><div class="form-actions"><button class="button">Avtomobilni saqlash</button></div></form>
    </section>
    <section class="panel"><div class="panel-head"><div><h2>Avtomobillar ro‘yxati</h2><p>${db.cars.length} ta avtomobil</p></div></div>
      ${db.cars.length ? `<div class="list">${db.cars.map(car => `<div class="list-row"><div class="row-main"><strong>${escapeHtml(car.name)} · ${escapeHtml(car.plate)}</strong><span>Instruktor: ${car.instructorId ? escapeHtml(userName(car.instructorId)) : 'Biriktirilmagan'}</span></div><button class="button danger small-button" data-delete-car="${car.id}">O‘chirish</button></div>`).join('')}</div>` : `<div class="empty">Avtomobil qo‘shilmagan.</div>`}
    </section>
  </div>`;
}

function maintenanceConflicts(item) {
  return db.lessons.filter(lesson => lesson.carId === item.carId && lesson.status !== 'cancelled' && isOverlap(item.start, item.end, lesson.start, addHours(lesson.start, lesson.duration || 1)));
}

function renderMaintenance() {
  const conflicts = db.maintenance.flatMap(item => maintenanceConflicts(item).map(lesson => ({ item, lesson })));
  return `<div class="grid content-grid">
    <section class="panel"><div class="panel-head"><div><h2>Texnik ko‘rik rejalashtirish</h2><p>Ko‘rik vaqtida mashg‘ulotlarga avtomobil ajratilmaydi</p></div></div>
      ${db.cars.length ? `<form id="maintenance-form"><div class="form-grid">
        <div class="field full"><label for="maintenance-car">Avtomobil</label><select name="carId" id="maintenance-car">${db.cars.map(car => `<option value="${car.id}">${escapeHtml(car.name)} · ${escapeHtml(car.plate)}</option>`).join('')}</select></div>
        <div class="field"><label for="maintenance-start">Boshlanish vaqti</label><input type="datetime-local" id="maintenance-start" name="start" required></div>
        <div class="field"><label for="maintenance-end">Tugash vaqti</label><input type="datetime-local" id="maintenance-end" name="end" required></div>
        <div class="field full"><label for="maintenance-note">Izoh (ixtiyoriy)</label><input id="maintenance-note" name="note" placeholder="Moy almashtirish"></div>
      </div><div class="form-actions"><button class="button">Ko‘rik vaqtini belgilash</button></div></form>` : `<div class="empty">Avval avtomobil qo‘shing.</div>`}
      <div class="divider"></div><div class="panel-head"><div><h2>Belgilangan ko‘riklar</h2></div></div>
      ${db.maintenance.length ? `<div class="list">${db.maintenance.slice().sort((a,b) => new Date(a.start)-new Date(b.start)).map(item => `<div class="list-row"><div class="row-main"><strong>${escapeHtml(carName(item.carId))}</strong><span>${formatDateTime(item.start)} – ${formatDateTime(item.end)}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</span></div><button class="button danger small-button" data-delete-maintenance="${item.id}">O‘chirish</button></div>`).join('')}</div>` : `<div class="empty">Ko‘rik vaqtlari belgilanmagan.</div>`}
    </section>
    <section class="panel"><div class="panel-head"><div><h2>Avtomobil almashtirish kerak</h2><p>Texnik ko‘rikka to‘g‘ri kelgan darslar</p></div></div>
      ${conflicts.length ? `<div class="list">${conflicts.map(({ item, lesson }) => {
        const replacements = db.cars.filter(car => car.id !== item.carId && car.instructorId === lesson.instructorId && !db.maintenance.some(m => m.carId === car.id && isOverlap(lesson.start, addHours(lesson.start, lesson.duration || 1), m.start, m.end)) && !db.lessons.some(other => other.id !== lesson.id && other.carId === car.id && other.status !== 'cancelled' && isOverlap(lesson.start, addHours(lesson.start, lesson.duration || 1), other.start, addHours(other.start, other.duration || 1))));
        return `<div class="list-row"><div class="row-main"><strong>${escapeHtml(userName(lesson.studentId))} · ${formatDateTime(lesson.start)}</strong><span>${escapeHtml(carName(item.carId))} · ${escapeHtml(item.note || 'Texnik ko‘rik')}</span></div><div class="row-actions">${replacements.length ? `<select data-reassign="${lesson.id}" aria-label="Boshqa avtomobil tanlash" style="max-width:130px;padding:7px;border:1px solid var(--line);border-radius:7px">${replacements.map(car => `<option value="${car.id}">${escapeHtml(car.plate)}</option>`).join('')}</select><button class="button small-button" data-apply-reassign="${lesson.id}">Biriktirish</button>` : '<span class="badge red">Mos avtomobil yo‘q</span>'}</div></div>`;
      }).join('')}</div>` : `<div class="empty">Ko‘rik vaqti bilan to‘qnashgan dars yo‘q.</div>`}
    </section>
  </div>`;
}

function bindViewEvents(user) {
  document.querySelectorAll('[data-cancel]').forEach(button => button.addEventListener('click', () => cancelLesson(button.dataset.cancel)));
  if (activeView === 'book') {
    const update = () => showSlots(user);
    document.querySelector('#book-instructor')?.addEventListener('change', update);
    document.querySelector('#book-date')?.addEventListener('change', update);
    document.querySelector('#book-submit')?.addEventListener('click', () => bookSelectedSlot(user));
  }
  if (activeView === 'instructors') {
    const search = document.querySelector('#instructor-search');
    const list = document.querySelector('#instructor-picker-list');
    search?.addEventListener('input', () => {
      instructorSearchQuery = search.value;
      list.innerHTML = instructorPickerRows(db.users.filter(item => item.role === 'instructor'), instructorSearchQuery);
    });
    list?.addEventListener('click', event => {
      const button = event.target.closest('[data-select-instructor]');
      if (!button) return;
      selectedInstructorId = button.dataset.selectInstructor;
      renderDashboard(currentUser());
    });
  }
  document.querySelector('#availability-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get('from'));
    const to = String(data.get('to'));
    if (from >= to) return notify('Tugash vaqti boshlanish vaqtidan keyin bo‘lishi kerak.');
    const day = Number(data.get('day'));
    const overlaps = db.availability.some(item => item.instructorId === user.id && Number(item.day) === day && from < item.to && to > item.from);
    if (overlaps) return notify('Bu vaqt oralig‘i mavjud jadval bilan ustma-ust tushadi.');
    db.availability.push({ id: id(), instructorId: user.id, day, from, to, carId: String(data.get('carId')) });
    persistAndRender('Haftalik jadvalga vaqt qo‘shildi.');
  });
  document.querySelectorAll('[data-delete-availability]').forEach(button => button.addEventListener('click', () => {
    db.availability = db.availability.filter(item => item.id !== button.dataset.deleteAvailability);
    persistAndRender();
  }));
  document.querySelectorAll('[data-record]').forEach(form => form.addEventListener('submit', event => {
    event.preventDefault();
    const lesson = db.lessons.find(item => item.id === form.dataset.record);
    if (!lesson) return;
    const data = new FormData(form);
    const grade = String(data.get('grade') || '');
    if (grade && (Number(grade) < 1 || Number(grade) > 5)) return notify('Baho 1 dan 5 gacha bo‘lishi kerak.');
    lesson.practice = String(data.get('practice') || '');
    lesson.grade = grade ? Number(grade) : '';
    lesson.comment = String(data.get('comment') || '').trim();
    lesson.retryTask = String(data.get('retryTask') || '').trim();
    if (data.get('retryResult')) {
      const prior = db.lessons.find(item => item.studentId === lesson.studentId && item.instructorId === lesson.instructorId && item.retryTask && !item.retryResult && new Date(item.start) < new Date(lesson.start));
      if (prior) prior.retryResult = String(data.get('retryResult')).trim();
    }
    if (lesson.status === 'booked' && new Date(lesson.start) <= new Date()) lesson.status = 'completed';
    persistAndRender('Mashg‘ulot natijasi saqlandi.');
  }));
  document.querySelectorAll('.student-edit').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const student = db.users.find(item => item.id === form.dataset.student && item.role === 'student');
    if (!student) return notify('O‘quvchi topilmadi.');
    const data = new FormData(form);
    const email = String(data.get('email')).trim().toLowerCase();
    if (db.users.some(item => item.id !== student.id && String(item.email).toLowerCase() === email)) return notify('Bu email boshqa hisobda ishlatilgan.');
    if (data.get('password')) {
      try {
        await setPassword(student, String(data.get('password')));
      } catch (error) {
        return notify(error.message || 'Parolni yangilab bo‘lmadi.');
      }
    }
    student.name = String(data.get('name')).trim();
    student.email = email;
    student.category = String(data.get('category') || '');
    student.group = String(data.get('group') || '').trim();
    if (db.currentUser.id === student.id) db.currentUser = { ...student };
    persistAndRender('O‘quvchi ma’lumotlari yangilandi.');
  }));
  document.querySelector('#instructor-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim().toLowerCase();
    if (db.users.some(item => String(item.email).toLowerCase() === email)) return notify('Bu email boshqa hisobda ishlatilgan.');
    const instructor = {
      id: id(), name: String(data.get('name')).trim(), email,
      role: 'instructor', category: '', group: ''
    };
    try {
      await setPassword(instructor, String(data.get('password')));
    } catch (error) {
      return notify(error.message || 'Instruktor parolini yaratib bo‘lmadi.');
    }
    db.users.push(instructor);
    selectedInstructorId = instructor.id;
    persistAndRender('Instruktor hisobi yaratildi.');
  });
  document.querySelectorAll('.instructor-edit').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const instructor = db.users.find(item => item.id === form.dataset.instructor && item.role === 'instructor');
    if (!instructor) return notify('Instruktor topilmadi.');
    const data = new FormData(form);
    const email = String(data.get('email')).trim().toLowerCase();
    if (db.users.some(item => item.id !== instructor.id && String(item.email).toLowerCase() === email)) return notify('Bu email boshqa hisobda ishlatilgan.');
    if (data.get('password')) {
      try {
        await setPassword(instructor, String(data.get('password')));
      } catch (error) {
        return notify(error.message || 'Parolni yangilab bo‘lmadi.');
      }
    }
    instructor.name = String(data.get('name')).trim();
    instructor.email = email;
    if (db.currentUser.id === instructor.id) db.currentUser = { ...instructor };
    persistAndRender('Instruktor ma’lumotlari yangilandi.');
  }));
  document.querySelectorAll('[data-delete-instructor]').forEach(button => button.addEventListener('click', () => {
    const instructorId = button.dataset.deleteInstructor;
    if (db.lessons.some(item => item.instructorId === instructorId) || db.cars.some(item => item.instructorId === instructorId)) {
      return notify('Instruktorning mashg‘ulotlari yoki avtomobili bor. Avval ularni boshqa instruktorga o‘tkazing.');
    }
    db.users = db.users.filter(item => item.id !== instructorId);
    db.availability = db.availability.filter(item => item.instructorId !== instructorId);
    selectedInstructorId = '';
    persistAndRender('Instruktor hisobi o‘chirildi.');
  }));
  document.querySelector('#car-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const plate = String(data.get('plate')).trim().toUpperCase();
    if (db.cars.some(car => car.plate.toUpperCase() === plate)) return notify('Bu davlat raqami ro‘yxatda bor.');
    db.cars.push({ id: id(), name: String(data.get('name')).trim(), plate, instructorId: String(data.get('instructorId') || '') });
    persistAndRender('Avtomobil ro‘yxatga qo‘shildi.');
  });
  document.querySelectorAll('[data-delete-car]').forEach(button => button.addEventListener('click', () => {
    const carId = button.dataset.deleteCar;
    if (db.lessons.some(item => item.carId === carId && item.status !== 'cancelled')) return notify('Bu avtomobilga mashg‘ulotlar biriktirilgan. Avval darslarni boshqa avtomobilga o‘tkazing.');
    db.cars = db.cars.filter(car => car.id !== carId);
    db.availability = db.availability.filter(item => item.carId !== carId);
    db.maintenance = db.maintenance.filter(item => item.carId !== carId);
    persistAndRender();
  }));
  document.querySelector('#maintenance-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const start = new Date(String(data.get('start'))).toISOString();
    const end = new Date(String(data.get('end'))).toISOString();
    if (new Date(start) <= new Date() || new Date(end) <= new Date(start)) return notify('Ko‘rik vaqti kelajakda bo‘lishi, tugash vaqti esa boshlanishdan keyin bo‘lishi kerak.');
    const carId = String(data.get('carId'));
    if (db.maintenance.some(item => item.carId === carId && isOverlap(start, end, item.start, item.end))) return notify('Bu avtomobil uchun shu vaqt oralig‘ida ko‘rik allaqachon belgilangan.');
    db.maintenance.push({ id: id(), carId, start, end, note: String(data.get('note') || '').trim() });
    persistAndRender('Texnik ko‘rik vaqti belgilandi. To‘qnashuvlar ro‘yxatda ko‘rsatiladi.');
  });
  document.querySelectorAll('[data-delete-maintenance]').forEach(button => button.addEventListener('click', () => {
    db.maintenance = db.maintenance.filter(item => item.id !== button.dataset.deleteMaintenance);
    persistAndRender();
  }));
  document.querySelectorAll('[data-apply-reassign]').forEach(button => button.addEventListener('click', () => {
    const select = document.querySelector(`[data-reassign="${button.dataset.applyReassign}"]`);
    const lesson = db.lessons.find(item => item.id === button.dataset.applyReassign);
    if (!select || !lesson) return;
    const start = lesson.start;
    const end = addHours(start, lesson.duration || 1);
    const car = db.cars.find(item => item.id === select.value);
    if (!car || car.instructorId !== lesson.instructorId || availableCars(lesson.instructorId, start, end, lesson.id).every(item => item.id !== car.id)) return notify('Tanlangan avtomobil bu vaqtda bo‘sh emas.');
    lesson.carId = car.id;
    persistAndRender('Mashg‘ulot boshqa avtomobilga biriktirildi.');
  }));
}

function cancelLesson(lessonId) {
  const lesson = db.lessons.find(item => item.id === lessonId);
  if (!lesson || lesson.status !== 'booked') return;
  if (new Date() > new Date(new Date(lesson.start).getTime() - 12 * 3600000)) {
    return notify('Mashg‘ulotni bekor qilish uchun kamida 12 soat oldin murojaat qilish kerak.');
  }
  lesson.status = 'cancelled';
  lesson.cancelledAt = new Date().toISOString();
  persistAndRender('Mashg‘ulot bekor qilindi.');
}

function bookSelectedSlot(user) {
  if (!selectedSlot) return notify('Avval bo‘sh vaqtni tanlang.');
  const start = new Date(selectedSlot);
  const instructorId = document.querySelector('#book-instructor').value;
  const date = document.querySelector('#book-date').value;
  const dateLessons = db.lessons.filter(item => item.studentId === user.id && item.status !== 'cancelled' && dateKey(item.start) === date);
  const used = dateLessons.reduce((sum, item) => sum + Number(item.duration || 1), 0);
  if (used + 1 > 2) return notify('Bir kunda 2 soatdan ortiq dars band qilib bo‘lmaydi.');
  const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
  const time = { hour: start.getHours(), minute: start.getMinutes() };
  const cars = carsForSlot(instructorId, weekday, time, start, addHours(start, 1));
  if (!cars.length || db.lessons.some(item => item.status !== 'cancelled' && item.instructorId === instructorId && isOverlap(start, addHours(start, 1), item.start, addHours(item.start, item.duration || 1)))) {
    selectedSlot = '';
    showSlots(user);
    return notify('Bu vaqt boshqa o‘quvchi band qildi. Yangilangan bo‘sh vaqtni tanlang.');
  }
  db.lessons.push({ id: id(), studentId: user.id, instructorId, carId: cars[0].id, start: start.toISOString(), duration: 1, status: 'booked', practice: '', grade: '', comment: '', retryTask: '', retryResult: '', createdAt: new Date().toISOString() });
  activeView = 'overview';
  selectedSlot = '';
  persistAndRender('Mashg‘ulot muvaffaqiyatli band qilindi.');
}

async function initialize() {
  try {
    db = await loadDatabase();
    if (!await saveDatabase()) throw new Error('Boshlang‘ich ma’lumotlarni brauzer xotirasiga saqlab bo‘lmadi.');
    authSystemError = '';
    render();
  } catch (error) {
    db = emptyDatabase();
    renderAuth('login');
    if (error.status !== 401) {
      authSystemError = error.message || 'Brauzerda saqlangan ma’lumotlarni yuklab bo‘lmadi.';
      renderAuth('login');
      console.error('Ilova ishga tushmadi:', error.message);
    }
  }
}

initialize();
