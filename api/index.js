import 'dotenv/config';
import { neon } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const SESSION_COOKIE = 'oom_session';
const SESSION_DAYS = 30;
const DEFAULT_USERS = [
  ['default-admin-1', 'Administrator 1', 'admin@rul.uz', 'admin', 'SEED_ADMIN_1_PASSWORD'],
  ['default-admin-2', 'Administrator 2', 'admin2@rul.uz', 'admin', 'SEED_ADMIN_2_PASSWORD'],
  ['default-admin-3', 'Administrator 3', 'admin3@rul.uz', 'admin', 'SEED_ADMIN_3_PASSWORD'],
  ['default-instructor-1', 'Instruktor 1', 'instruktor@rul.uz', 'instructor', 'SEED_INSTRUCTOR_1_PASSWORD'],
  ['default-instructor-2', 'Instruktor 2', 'instruktor2@rul.uz', 'instructor', 'SEED_INSTRUCTOR_2_PASSWORD'],
  ['default-instructor-3', 'Instruktor 3', 'instruktor3@rul.uz', 'instructor', 'SEED_INSTRUCTOR_3_PASSWORD'],
  ['default-instructor-4', 'Instruktor 4', 'instruktor4@rul.uz', 'instructor', 'SEED_INSTRUCTOR_4_PASSWORD'],
  ['default-instructor-5', 'Instruktor 5', 'instruktor5@rul.uz', 'instructor', 'SEED_INSTRUCTOR_5_PASSWORD']
];

let sql;
let schemaPromise;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function database() {
  if (!process.env.DATABASE_URL) {
    throw new ApiError(503, 'DATABASE_URL sozlanmagan. Neon ulanish satrini server muhitiga kiriting.');
  }
  if (!sql) sql = neon(process.env.DATABASE_URL);
  return sql;
}

async function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const query = database();
      await query`CREATE TABLE IF NOT EXISTS app_users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('student', 'instructor', 'admin')),
        category TEXT NOT NULL DEFAULT '',
        group_name TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await query`CREATE TABLE IF NOT EXISTS app_cars (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        plate TEXT NOT NULL UNIQUE,
        instructor_id TEXT REFERENCES app_users(id) ON DELETE SET NULL
      )`;
      await query`CREATE TABLE IF NOT EXISTS app_availability (
        id TEXT PRIMARY KEY,
        instructor_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        day INTEGER NOT NULL CHECK (day BETWEEN 0 AND 6),
        from_time TEXT NOT NULL,
        to_time TEXT NOT NULL,
        car_id TEXT REFERENCES app_cars(id) ON DELETE SET NULL
      )`;
      await query`CREATE TABLE IF NOT EXISTS app_lessons (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
        instructor_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
        car_id TEXT REFERENCES app_cars(id) ON DELETE SET NULL,
        start_at TIMESTAMPTZ NOT NULL,
        duration INTEGER NOT NULL DEFAULT 1 CHECK (duration > 0),
        status TEXT NOT NULL CHECK (status IN ('booked', 'completed', 'cancelled')),
        practice TEXT NOT NULL DEFAULT '',
        grade INTEGER CHECK (grade BETWEEN 1 AND 5),
        comment TEXT NOT NULL DEFAULT '',
        retry_task TEXT NOT NULL DEFAULT '',
        retry_result TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        cancelled_at TIMESTAMPTZ
      )`;
      await query`CREATE TABLE IF NOT EXISTS app_maintenance (
        id TEXT PRIMARY KEY,
        car_id TEXT NOT NULL REFERENCES app_cars(id) ON DELETE CASCADE,
        start_at TIMESTAMPTZ NOT NULL,
        end_at TIMESTAMPTZ NOT NULL,
        note TEXT NOT NULL DEFAULT ''
      )`;
      await query`CREATE TABLE IF NOT EXISTS app_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await query`CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`;
      await query`
        CREATE OR REPLACE FUNCTION app_book_lesson(
          p_id TEXT, p_student_id TEXT, p_instructor_id TEXT, p_car_id TEXT, p_start_at TIMESTAMPTZ
        ) RETURNS VOID LANGUAGE plpgsql AS $$
        DECLARE
          local_day DATE;
          local_time TIME;
        BEGIN
          local_day := (p_start_at AT TIME ZONE 'Asia/Tashkent')::date;
          local_time := (p_start_at AT TIME ZONE 'Asia/Tashkent')::time;

          PERFORM pg_advisory_xact_lock(hashtextextended('student:' || p_student_id || ':' || local_day::text, 0));
          PERFORM pg_advisory_xact_lock(hashtextextended('instructor:' || p_instructor_id, 0));
          PERFORM pg_advisory_xact_lock(hashtextextended('car:' || p_car_id, 0));

          IF p_start_at <= NOW() THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Faqat kelajakdagi mashg‘ulotga yozilish mumkin.';
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM app_users WHERE id = p_student_id AND role = 'student'
          ) OR NOT EXISTS (
            SELECT 1 FROM app_users WHERE id = p_instructor_id AND role = 'instructor'
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'O‘quvchi yoki instruktor hisobi topilmadi.';
          END IF;
          IF COALESCE((
            SELECT SUM(duration) FROM app_lessons
            WHERE student_id = p_student_id AND status <> 'cancelled'
              AND (start_at AT TIME ZONE 'Asia/Tashkent')::date = local_day
          ), 0) + 1 > 2 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Bir kunda 2 soatdan ortiq mashg‘ulotga yozila olmaysiz.';
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM app_availability
            WHERE instructor_id = p_instructor_id AND car_id = p_car_id
              AND day = EXTRACT(ISODOW FROM p_start_at AT TIME ZONE 'Asia/Tashkent')::int - 1
              AND from_time::time <= local_time
              AND to_time::time >= (local_time + INTERVAL '1 hour')::time
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Instruktor bu vaqt uchun ish jadvalini belgilamagan.';
          END IF;
          IF EXISTS (
            SELECT 1 FROM app_lessons
            WHERE status <> 'cancelled' AND start_at < p_start_at + INTERVAL '1 hour'
              AND start_at + duration * INTERVAL '1 hour' > p_start_at
              AND (instructor_id = p_instructor_id OR car_id = p_car_id)
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Bu instruktor yoki avtomobil tanlangan vaqtda band.';
          END IF;
          IF EXISTS (
            SELECT 1 FROM app_maintenance
            WHERE car_id = p_car_id AND start_at < p_start_at + INTERVAL '1 hour' AND end_at > p_start_at
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Avtomobil texnik ko‘rikda bo‘ladi.';
          END IF;

          INSERT INTO app_lessons (id, student_id, instructor_id, car_id, start_at, duration, status)
          VALUES (p_id, p_student_id, p_instructor_id, p_car_id, p_start_at, 1, 'booked');
        END;
        $$`;

      const seeded = await query`SELECT value FROM app_settings WHERE key = 'default-users-v1'`;
      if (!seeded.length) {
        const missingPassword = DEFAULT_USERS.find(([, , , , envName]) => {
          const password = process.env[envName];
          return !password || password.length < 12;
        });
        if (missingPassword) {
          throw new ApiError(503, 'Boshlang‘ich hisoblar uchun .env.example dagi SEED_*_PASSWORD o‘zgaruvchilarining har biriga kamida 12 belgili alohida parol kiriting.');
        }
        for (const [id, name, email, role, envName] of DEFAULT_USERS) {
          const passwordHash = await bcrypt.hash(process.env[envName], 12);
          await query`
            INSERT INTO app_users (id, name, email, password_hash, role)
            VALUES (${id}, ${name}, ${email}, ${passwordHash}, ${role})
            ON CONFLICT (email) DO NOTHING
          `;
        }
        await query`INSERT INTO app_settings (key, value) VALUES ('default-users-v1', 'done') ON CONFLICT (key) DO NOTHING`;
      }
    })();
  }
  return schemaPromise;
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (error) {
      throw new ApiError(400, 'So‘rov JSON formati noto‘g‘ri.');
    }
  }
  return {};
}

function requestAction(req) {
  return new URL(req.url, 'http://localhost').searchParams.get('action') || '';
}

function cookieValue(req, name) {
  const cookies = String(req.headers.cookie || '').split(';');
  const match = cookies.map(item => item.trim()).find(item => item.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function setSessionCookie(res, token, maxAge) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
}

async function authenticatedUser(req) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (!token) throw new ApiError(401, 'Tizimga kiring.');
  const rows = await database()`
    SELECT u.id, u.name, u.email, u.role, u.category, u.group_name AS "group"
    FROM app_sessions s
    JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > NOW()
  `;
  if (!rows.length) throw new ApiError(401, 'Sessiya tugagan. Qayta kiring.');
  return rows[0];
}

async function createSession(user, res) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await database()`INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES (${hashToken(token)}, ${user.id}, ${expiresAt.toISOString()})`;
  setSessionCookie(res, token, SESSION_DAYS * 24 * 60 * 60);
}

async function bootstrap(user) {
  const query = database();
  await query`UPDATE app_lessons SET status = 'completed' WHERE status = 'booked' AND start_at <= NOW()`;
  const [allUsers, cars, availability, allLessons, maintenance] = await Promise.all([
    query`SELECT id, name, email, role, category, group_name AS "group" FROM app_users ORDER BY name`,
    query`SELECT id, name, plate, instructor_id AS "instructorId" FROM app_cars ORDER BY name`,
    query`SELECT id, instructor_id AS "instructorId", day, from_time AS "from", to_time AS "to", car_id AS "carId" FROM app_availability ORDER BY day, from_time`,
    query`SELECT id, student_id AS "studentId", instructor_id AS "instructorId", car_id AS "carId", start_at AS start, duration, status, practice, grade, comment, retry_task AS "retryTask", retry_result AS "retryResult", created_at AS "createdAt", cancelled_at AS "cancelledAt" FROM app_lessons ORDER BY start_at`,
    query`SELECT id, car_id AS "carId", start_at AS start, end_at AS end, note FROM app_maintenance ORDER BY start_at`
  ]);
  let users;
  let lessons;
  let visibleCars = cars;
  let visibleAvailability = availability;
  let visibleMaintenance = maintenance;

  if (user.role === 'admin') {
    users = allUsers;
    lessons = allLessons;
  } else if (user.role === 'instructor') {
    const ownLessons = allLessons.filter(item => item.instructorId === user.id);
    const relatedStudents = new Set(ownLessons.map(item => item.studentId));
    users = allUsers.filter(item => item.id === user.id || relatedStudents.has(item.id));
    lessons = ownLessons;
    const carIds = new Set(cars.filter(car => car.instructorId === user.id).map(car => car.id));
    visibleCars = cars.filter(car => carIds.has(car.id));
    visibleAvailability = availability.filter(item => item.instructorId === user.id);
    visibleMaintenance = maintenance.filter(item => carIds.has(item.carId));
  } else {
    users = allUsers.filter(item => item.id === user.id || item.role === 'instructor');
    lessons = allLessons.filter(item => item.studentId === user.id || item.status === 'booked')
      .map(item => item.studentId === user.id ? item : {
        ...item,
        id: `busy-${item.id}`,
        studentId: '',
        practice: '',
        grade: null,
        comment: '',
        retryTask: '',
        retryResult: ''
      });
    const instructorIds = new Set(users.filter(item => item.role === 'instructor').map(item => item.id));
    visibleCars = cars.filter(car => instructorIds.has(car.instructorId));
    visibleAvailability = availability.filter(item => instructorIds.has(item.instructorId));
    const carIds = new Set(visibleCars.map(car => car.id));
    visibleMaintenance = maintenance.filter(item => carIds.has(item.carId));
  }

  return {
    currentUser: user,
    users,
    cars: visibleCars,
    availability: visibleAvailability,
    lessons,
    maintenance: visibleMaintenance
  };
}

function rowsFrom(body, key) {
  const rows = body.database?.[key];
  if (!Array.isArray(rows)) throw new ApiError(400, `Ma’lumot formati noto‘g‘ri: ${key}.`);
  return rows;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validateProfile(row) {
  const email = normalizeEmail(row.email);
  if (!row.id || !String(row.name || '').trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'Ism va to‘g‘ri email manzilini kiriting.');
  }
}

async function syncAdminUsers(rows) {
  const query = database();
  const submittedIds = new Set(rows.map(item => String(item.id)));
  const existingInstructors = await query`SELECT id FROM app_users WHERE role = 'instructor'`;
  for (const instructor of existingInstructors) {
    if (!submittedIds.has(instructor.id)) {
      const [lesson, car] = await Promise.all([
        query`SELECT id FROM app_lessons WHERE instructor_id = ${instructor.id} LIMIT 1`,
        query`SELECT id FROM app_cars WHERE instructor_id = ${instructor.id} LIMIT 1`
      ]);
      if (lesson.length || car.length) throw new ApiError(409, 'Mashg‘ulot yoki avtomobili bor instruktorni o‘chirib bo‘lmaydi.');
      await query`DELETE FROM app_users WHERE id = ${instructor.id} AND role = 'instructor'`;
    }
  }

  for (const row of rows) {
    validateProfile(row);
    if (row.password && String(row.password).length < 8) {
      throw new ApiError(400, 'Yangi parol kamida 8 belgidan iborat bo‘lishi kerak.');
    }
    const existing = await query`SELECT id, role FROM app_users WHERE id = ${String(row.id)}`;
    if (existing.length) {
      const passwordHash = row.password ? await bcrypt.hash(String(row.password), 12) : '';
      if (passwordHash) {
        await query`UPDATE app_users SET name = ${String(row.name).trim()}, email = ${normalizeEmail(row.email)}, category = ${String(row.category || '')}, group_name = ${String(row.group || '')}, password_hash = ${passwordHash} WHERE id = ${row.id}`;
      } else {
        await query`UPDATE app_users SET name = ${String(row.name).trim()}, email = ${normalizeEmail(row.email)}, category = ${String(row.category || '')}, group_name = ${String(row.group || '')} WHERE id = ${row.id}`;
      }
    } else {
      if (row.role !== 'instructor' || !row.password || String(row.password).length < 8) {
        throw new ApiError(400, 'Yangi instruktor uchun kamida 8 belgili parol kerak.');
      }
      const passwordHash = await bcrypt.hash(String(row.password), 12);
      await query`INSERT INTO app_users (id, name, email, password_hash, role, category, group_name) VALUES (${String(row.id)}, ${String(row.name).trim()}, ${normalizeEmail(row.email)}, ${passwordHash}, 'instructor', '', '')`;
    }
  }
}

async function removeMissing(currentRows, submittedRows, deleteRow) {
  const ids = new Set(submittedRows.map(row => String(row.id)));
  for (const row of currentRows) {
    if (!ids.has(String(row.id))) {
      await deleteRow(row.id);
    }
  }
}

function dateToIso(value, label) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new ApiError(400, `${label} noto‘g‘ri.`);
  return date.toISOString();
}

function validTime(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  return Boolean(match && Number(match[1]) <= 23 && Number(match[2]) <= 59);
}

function validateLesson(row) {
  const duration = Number(row.duration || 1);
  const grade = row.grade === '' || row.grade == null ? null : Number(row.grade);
  if (!row.id || !row.studentId || !row.instructorId || !['booked', 'completed', 'cancelled'].includes(row.status)) {
    throw new ApiError(400, 'Mashg‘ulot ma’lumotlari noto‘g‘ri.');
  }
  if (!Number.isInteger(duration) || duration < 1 || duration > 2) throw new ApiError(400, 'Mashg‘ulot davomiyligi 1 yoki 2 soat bo‘lishi kerak.');
  if (grade !== null && (!Number.isInteger(grade) || grade < 1 || grade > 5)) throw new ApiError(400, 'Baho 1 dan 5 gacha bo‘lishi kerak.');
  return { start: dateToIso(row.start, 'Mashg‘ulot vaqti'), duration, grade };
}

async function syncAdminCars(rows) {
  const query = database();
  const existing = await query`SELECT id FROM app_cars`;
  for (const row of rows) {
    if (!row.id || !String(row.name || '').trim() || !String(row.plate || '').trim()) {
      throw new ApiError(400, 'Avtomobil nomi va davlat raqami kerak.');
    }
    const instructorId = String(row.instructorId || '') || null;
    if (instructorId) {
      const instructor = await query`SELECT id FROM app_users WHERE id = ${instructorId} AND role = 'instructor'`;
      if (!instructor.length) throw new ApiError(400, 'Avtomobilga faqat instruktor biriktirilishi mumkin.');
    }
    await query`
      INSERT INTO app_cars (id, name, plate, instructor_id)
      VALUES (${String(row.id)}, ${String(row.name).trim()}, ${String(row.plate).trim().toUpperCase()}, ${instructorId})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, plate = EXCLUDED.plate, instructor_id = EXCLUDED.instructor_id
    `;
  }
  await removeMissing(existing, rows, id => query`DELETE FROM app_cars WHERE id = ${id}`);
}

async function syncAvailability(rows, instructorOnly = '') {
  const query = database();
  const existing = instructorOnly
    ? await query`SELECT id FROM app_availability WHERE instructor_id = ${instructorOnly}`
    : await query`SELECT id FROM app_availability`;
  const submitted = rows.filter(row => !instructorOnly || row.instructorId === instructorOnly);
  for (const row of submitted) {
    const day = Number(row.day);
    const from = String(row.from || '');
    const to = String(row.to || '');
    if (!row.id || !Number.isInteger(day) || day < 0 || day > 6 || !validTime(from) || !validTime(to) || from >= to) {
      throw new ApiError(400, 'Haftalik jadval ma’lumotlari noto‘g‘ri.');
    }
    const instructorId = instructorOnly || String(row.instructorId || '');
    const carId = String(row.carId || '');
    const [instructor, car] = await Promise.all([
      query`SELECT id FROM app_users WHERE id = ${instructorId} AND role = 'instructor'`,
      query`SELECT id FROM app_cars WHERE id = ${carId} AND instructor_id = ${instructorId}`
    ]);
    if (!instructor.length || !car.length) throw new ApiError(400, 'Jadvalga tegishli instruktor va avtomobilni tanlang.');
    if (submitted.some(other => other.id !== row.id && other.instructorId === instructorId && Number(other.day) === day && from < other.to && to > other.from)) {
      throw new ApiError(409, 'Instruktor ish jadvalidagi vaqtlar ustma-ust tushmasligi kerak.');
    }
    await query`
      INSERT INTO app_availability (id, instructor_id, day, from_time, to_time, car_id)
      VALUES (${String(row.id)}, ${instructorId}, ${day}, ${from}, ${to}, ${carId})
      ON CONFLICT (id) DO UPDATE SET instructor_id = EXCLUDED.instructor_id, day = EXCLUDED.day,
        from_time = EXCLUDED.from_time, to_time = EXCLUDED.to_time, car_id = EXCLUDED.car_id
    `;
  }
  await removeMissing(existing, submitted, id => instructorOnly
    ? query`DELETE FROM app_availability WHERE id = ${id} AND instructor_id = ${instructorOnly}`
    : query`DELETE FROM app_availability WHERE id = ${id}`);
}

async function syncAdminLessons(rows) {
  const query = database();
  const existing = await query`SELECT id FROM app_lessons`;
  for (const row of rows) {
    const { start, duration, grade } = validateLesson(row);
    const [student, instructor] = await Promise.all([
      query`SELECT id FROM app_users WHERE id = ${String(row.studentId)} AND role = 'student'`,
      query`SELECT id FROM app_users WHERE id = ${String(row.instructorId)} AND role = 'instructor'`
    ]);
    if (!student.length || !instructor.length) throw new ApiError(400, 'Mashg‘ulotdagi o‘quvchi yoki instruktor topilmadi.');
    let carId = String(row.carId || '') || null;
    if (carId) {
      const car = await query`SELECT id FROM app_cars WHERE id = ${carId}`;
      if (!car.length) carId = null;
    }
    await query`
      INSERT INTO app_lessons (id, student_id, instructor_id, car_id, start_at, duration, status, practice, grade, comment, retry_task, retry_result, created_at, cancelled_at)
      VALUES (${String(row.id)}, ${String(row.studentId)}, ${String(row.instructorId)}, ${carId}, ${start}, ${duration}, ${row.status},
        ${String(row.practice || '')}, ${grade}, ${String(row.comment || '')}, ${String(row.retryTask || '')},
        ${String(row.retryResult || '')}, ${dateToIso(row.createdAt || start, 'Yaratilgan vaqt')}, ${row.cancelledAt ? dateToIso(row.cancelledAt, 'Bekor qilingan vaqt') : null})
      ON CONFLICT (id) DO UPDATE SET student_id = EXCLUDED.student_id, instructor_id = EXCLUDED.instructor_id,
        car_id = EXCLUDED.car_id, start_at = EXCLUDED.start_at, duration = EXCLUDED.duration, status = EXCLUDED.status,
        practice = EXCLUDED.practice, grade = EXCLUDED.grade, comment = EXCLUDED.comment, retry_task = EXCLUDED.retry_task,
        retry_result = EXCLUDED.retry_result, cancelled_at = EXCLUDED.cancelled_at
    `;
  }
  await removeMissing(existing, rows, id => query`DELETE FROM app_lessons WHERE id = ${id}`);
}

async function syncAdminMaintenance(rows) {
  const query = database();
  const existing = await query`SELECT id FROM app_maintenance`;
  const existingIds = new Set(existing.map(row => row.id));
  const normalized = rows.map(row => ({
    ...row,
    start: dateToIso(row.start, 'Ko‘rik boshlanish vaqti'),
    end: dateToIso(row.end, 'Ko‘rik tugash vaqti')
  }));
  for (const row of normalized) {
    if (!row.id || (!existingIds.has(String(row.id)) && new Date(row.start) <= new Date()) || new Date(row.end) <= new Date(row.start)) {
      throw new ApiError(400, 'Texnik ko‘rik vaqti kelajakda bo‘lishi va tugash vaqti boshlanishdan keyin bo‘lishi kerak.');
    }
    const car = await query`SELECT id FROM app_cars WHERE id = ${String(row.carId || '')}`;
    if (!car.length) throw new ApiError(400, 'Texnik ko‘rik uchun avtomobil topilmadi.');
    const overlap = normalized.some(other => other.id !== row.id && other.carId === row.carId && row.start < other.end && row.end > other.start);
    if (overlap) throw new ApiError(409, 'Bir avtomobil uchun texnik ko‘riklar ustma-ust tushmasligi kerak.');
    await query`
      INSERT INTO app_maintenance (id, car_id, start_at, end_at, note)
      VALUES (${String(row.id)}, ${String(row.carId)}, ${row.start}, ${row.end}, ${String(row.note || '')})
      ON CONFLICT (id) DO UPDATE SET car_id = EXCLUDED.car_id, start_at = EXCLUDED.start_at, end_at = EXCLUDED.end_at, note = EXCLUDED.note
    `;
  }
  await removeMissing(existing, normalized, id => query`DELETE FROM app_maintenance WHERE id = ${id}`);
}

async function syncInstructorLessons(rows, instructorId) {
  const query = database();
  const ownRows = rows.filter(row => row.instructorId === instructorId && row.studentId);
  for (const row of ownRows) {
    const current = await query`SELECT id, student_id AS "studentId", start_at AS start, status FROM app_lessons WHERE id = ${String(row.id)} AND instructor_id = ${instructorId}`;
    if (!current.length) continue;
    const { grade } = validateLesson(row);
    const practice = String(row.practice || '');
    const comment = String(row.comment || '');
    const retryTask = String(row.retryTask || '');
    const retryResult = String(row.retryResult || '');
    const status = current[0].status === 'booked' && new Date(current[0].start) <= new Date() ? 'completed' : current[0].status;
    await query`
      UPDATE app_lessons SET practice = ${practice}, grade = ${grade}, comment = ${comment},
        retry_task = ${retryTask}, retry_result = ${retryResult}, status = ${status}
      WHERE id = ${String(row.id)} AND instructor_id = ${instructorId}
    `;

    if (retryResult) {
      const previous = await query`
        SELECT id FROM app_lessons
        WHERE student_id = ${current[0].studentId} AND instructor_id = ${instructorId}
          AND retry_task <> '' AND retry_result = '' AND start_at < ${current[0].start}
        ORDER BY start_at DESC LIMIT 1
      `;
      if (previous.length) {
        await query`UPDATE app_lessons SET retry_result = ${retryResult} WHERE id = ${previous[0].id}`;
      }
    }
  }
}

async function syncStudentLessons(rows, student) {
  const query = database();
  const ownRows = rows.filter(row => row.studentId === student.id && !String(row.id).startsWith('busy-'));
  const submittedById = new Map(ownRows.map(row => [String(row.id), row]));
  const existing = await query`SELECT id, status, start_at AS start, duration FROM app_lessons WHERE student_id = ${student.id}`;
  for (const lesson of existing) {
    const submitted = submittedById.get(lesson.id);
    if (submitted?.status === 'cancelled' && lesson.status === 'booked') {
      const result = await query`
        UPDATE app_lessons SET status = 'cancelled', cancelled_at = NOW()
        WHERE id = ${lesson.id} AND student_id = ${student.id} AND status = 'booked'
          AND start_at >= NOW() + INTERVAL '12 hours'
        RETURNING id
      `;
      if (!result.length) throw new ApiError(409, 'Darsni bekor qilish uchun kamida 12 soat oldin murojaat qilish kerak.');
    }
  }

  for (const row of ownRows) {
    if (existing.some(item => item.id === String(row.id))) continue;
    if (row.status !== 'booked') continue;
    const { start } = validateLesson(row);
    const startDate = new Date(start);
    if (startDate <= new Date()) throw new ApiError(400, 'Faqat kelajakdagi mashg‘ulotga yozilish mumkin.');
    const instructorId = String(row.instructorId || '');
    const carId = String(row.carId || '');
    const instructor = await query`SELECT id FROM app_users WHERE id = ${instructorId} AND role = 'instructor'`;
    if (!instructor.length) throw new ApiError(400, 'Instruktor topilmadi.');

    const availability = await query`
      SELECT id FROM app_availability
      WHERE instructor_id = ${instructorId} AND car_id = ${carId}
        AND day = (EXTRACT(ISODOW FROM (${start}::timestamptz AT TIME ZONE 'Asia/Tashkent'))::int - 1)
        AND from_time::time <= (${start}::timestamptz AT TIME ZONE 'Asia/Tashkent')::time
        AND to_time::time >= (((${start}::timestamptz AT TIME ZONE 'Asia/Tashkent') + INTERVAL '1 hour')::time)
    `;
    if (!availability.length) throw new ApiError(409, 'Instruktor bu vaqt uchun ish jadvalini belgilamagan.');

    const [daily, conflicts, maintenance] = await Promise.all([
      query`
        SELECT COALESCE(SUM(duration), 0)::int AS hours FROM app_lessons
        WHERE student_id = ${student.id} AND status <> 'cancelled'
          AND (start_at AT TIME ZONE 'Asia/Tashkent')::date = (${start}::timestamptz AT TIME ZONE 'Asia/Tashkent')::date
      `,
      query`
        SELECT id FROM app_lessons
        WHERE status <> 'cancelled' AND start_at < ${start}::timestamptz + INTERVAL '1 hour'
          AND start_at + duration * INTERVAL '1 hour' > ${start}::timestamptz
          AND (instructor_id = ${instructorId} OR car_id = ${carId})
        LIMIT 1
      `,
      query`
        SELECT id FROM app_maintenance
        WHERE car_id = ${carId} AND start_at < ${start}::timestamptz + INTERVAL '1 hour'
          AND end_at > ${start}::timestamptz LIMIT 1
      `
    ]);
    if (Number(daily[0].hours) + 1 > 2) throw new ApiError(409, 'Bir kunda 2 soatdan ortiq mashg‘ulotga yozila olmaysiz.');
    if (conflicts.length) throw new ApiError(409, 'Bu instruktor yoki avtomobil tanlangan vaqtda band.');
    if (maintenance.length) throw new ApiError(409, 'Avtomobil texnik ko‘rikda bo‘ladi.');

    try {
      await query`SELECT app_book_lesson(${String(row.id)}, ${student.id}, ${instructorId}, ${carId}, ${start}::timestamptz)`;
    } catch (error) {
      if (error.code === 'P0001') throw new ApiError(409, error.message);
      throw error;
    }
  }
}

async function commit(req, res, user) {
  const body = parseBody(req);
  if (user.role === 'admin') {
    await syncAdminUsers(rowsFrom(body, 'users'));
    await syncAdminCars(rowsFrom(body, 'cars'));
    await syncAvailability(rowsFrom(body, 'availability'));
    await syncAdminLessons(rowsFrom(body, 'lessons'));
    await syncAdminMaintenance(rowsFrom(body, 'maintenance'));
  } else if (user.role === 'instructor') {
    await syncAvailability(rowsFrom(body, 'availability'), user.id);
    await syncInstructorLessons(rowsFrom(body, 'lessons'), user.id);
  } else {
    await syncStudentLessons(rowsFrom(body, 'lessons'), user);
  }
  return bootstrap(user);
}

async function login(req, res) {
  const body = parseBody(req);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!email || !password) throw new ApiError(400, 'Email va parolni kiriting.');
  const rows = await database()`SELECT id, name, email, password_hash, role, category, group_name AS "group" FROM app_users WHERE email = ${email}`;
  if (!rows.length || !await bcrypt.compare(password, rows[0].password_hash)) {
    throw new ApiError(401, 'Email yoki parol noto‘g‘ri.');
  }
  const { password_hash: _passwordHash, ...user } = rows[0];
  await createSession(user, res);
  return { user };
}

async function signup(req, res) {
  const body = parseBody(req);
  const name = String(body.name || '').trim();
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Ism va to‘g‘ri email manzilini kiriting.');
  if (password.length < 8) throw new ApiError(400, 'Parol kamida 8 belgidan iborat bo‘lishi kerak.');
  const existing = await database()`SELECT id FROM app_users WHERE email = ${email}`;
  if (existing.length) throw new ApiError(409, 'Bu email bilan hisob mavjud.');
  const user = {
    id: randomUUID(),
    name,
    email,
    role: 'student',
    category: '',
    group: ''
  };
  await database()`INSERT INTO app_users (id, name, email, password_hash, role) VALUES (${user.id}, ${name}, ${email}, ${await bcrypt.hash(password, 12)}, 'student')`;
  await createSession(user, res);
  return { user };
}

async function logout(req, res) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (token) await database()`DELETE FROM app_sessions WHERE token_hash = ${hashToken(token)}`;
  setSessionCookie(res, '', 0);
  return { ok: true };
}

export default async function handler(req, res) {
  try {
    await ensureSchema();
    const action = requestAction(req);
    if (action === 'login' && req.method === 'POST') return res.status(200).json(await login(req, res));
    if (action === 'signup' && req.method === 'POST') return res.status(201).json(await signup(req, res));
    if (action === 'logout' && req.method === 'POST') return res.status(200).json(await logout(req, res));
    if (action === 'bootstrap' && req.method === 'GET') {
      const user = await authenticatedUser(req);
      return res.status(200).json({ database: await bootstrap(user) });
    }
    if (action === 'commit' && req.method === 'POST') {
      const user = await authenticatedUser(req);
      return res.status(200).json({ database: await commit(req, res, user) });
    }
    return res.status(404).json({ error: 'API manzili topilmadi.' });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('API xatosi:', error);
    return res.status(error.status || 500).json({
      error: error instanceof ApiError ? error.message : 'Serverda xatolik yuz berdi.'
    });
  }
}
