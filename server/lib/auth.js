/**
 * Per-browser sessions with optional accounts.
 * The first write creates an anonymous user bound to an HttpOnly cookie, so
 * visitors never share data. Registering turns that user into an account.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './respond.js';

const scrypt = promisify(scryptCb);
const COOKIE = 'spherex_session';
const TTL_MS = 180 * 86_400_000;
const OWNED_TABLES = ['portfolio_items', 'alerts', 'signal_snapshots'];

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

const DUMMY_HASH = `${'00'.repeat(16)}:${'00'.repeat(64)}`;

async function verifyPassword(password, stored) {
  const [salt, key] = (stored || DUMMY_HASH).split(':').map((h) => Buffer.from(h, 'hex'));
  const actual = await scrypt(password, salt, 64);
  return timingSafeEqual(actual, key) && Boolean(stored);
}

function readCookie(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return null;
}

export function createAuth(db) {
  const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

  function startSession(req, res, userId) {
    const old = readCookie(req);
    if (old) db.sql('DELETE FROM sessions WHERE token_hash = ?').run(sha256(old));
    const token = randomBytes(32).toString('base64url');
    db.sql('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(sha256(token), userId, Date.now() + TTL_MS);
    res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: TTL_MS });
  }

  /** The signed-in or anonymous user of this request, or null. */
  function currentUser(req) {
    const token = readCookie(req);
    if (!token) return null;
    return db.sql(`SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), Date.now()) || null;
  }

  function createUser(username = null, password = null) {
    return Number(db.sql('INSERT INTO users (username, password, created_at) VALUES (?, ?, ?)')
      .run(username, password, Date.now()).lastInsertRowid);
  }

  function ensureUser(req, res) {
    const user = currentUser(req);
    if (user) return user;
    const id = createUser();
    startSession(req, res, id);
    return { id, username: null };
  }

  async function register(req, res, { username, password }) {
    if (currentUser(req)?.username) throw new HttpError(409, 'Zaten giriş yapılmış');
    const hash = await hashPassword(password);
    const existing = currentUser(req);
    let id = existing?.id;
    try {
      if (id) db.sql('UPDATE users SET username = ?, password = ? WHERE id = ?').run(username, hash, id);
      else id = createUser(username, hash);
    } catch (e) {
      if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'Bu kullanıcı adı alınmış');
      throw e;
    }
    startSession(req, res, id);
    return { username };
  }

  async function login(req, res, { username, password }) {
    const row = db.sql('SELECT id, username, password FROM users WHERE username = ?').get(username);
    if (!(await verifyPassword(password, row?.password))) {
      throw new HttpError(401, 'Kullanıcı adı veya parola hatalı');
    }
    const previous = currentUser(req);
    if (previous && !previous.username) {
      // Carry over what this browser saved before signing in.
      db.tx(() => {
        for (const table of OWNED_TABLES) {
          db.sql(`UPDATE ${table} SET user_id = ? WHERE user_id = ?`).run(row.id, previous.id);
        }
        db.sql('UPDATE OR IGNORE watchlist SET user_id = ? WHERE user_id = ?').run(row.id, previous.id);
        db.sql('DELETE FROM users WHERE id = ?').run(previous.id);
      });
    }
    startSession(req, res, row.id);
    return { username: row.username };
  }

  function logout(req, res) {
    const token = readCookie(req);
    if (token) db.sql('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    res.clearCookie(COOKIE, cookieOptions(req));
  }

  async function deleteAccount(req, res, password) {
    const user = currentUser(req);
    if (!user?.username) throw new HttpError(401, 'Önce giriş yapın');
    const row = db.sql('SELECT password FROM users WHERE id = ?').get(user.id);
    if (typeof password !== 'string' || !(await verifyPassword(password, row.password))) {
      throw new HttpError(401, 'Parola hatalı');
    }
    db.sql('DELETE FROM users WHERE id = ?').run(user.id);
    res.clearCookie(COOKIE, cookieOptions(req));
  }

  return { currentUser, ensureUser, register, login, logout, deleteAccount };
}
