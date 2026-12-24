/* 피싱 시뮬레이터 계정 서버 (Cloudflare Workers + D1)
   비밀번호는 게임 화면에서 PBKDF2 30만 번으로 변환된 값(key)만 받고, 서버는 그것을 다시 소금값과 섞어 해시로 저장한다. */
const ORIGINS = new Set(['https://korean568.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000', 'null']); // null = 파일을 더블클릭해 연 경우
const DAY = 86400, SESSION = 60 * DAY, MAX_SAVE = 60000;
const now = () => Math.floor(Date.now() / 1000), enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const same = (a, b) => a.length === b.length && crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b));
class Fail extends Error { constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; } }

async function body(req) {
  if (Number(req.headers.get('content-length') || 0) > MAX_SAVE * 4) throw new Fail(413, 'big', '기록이 너무 커요');
  let b; try { b = JSON.parse(await req.text()); } catch { throw new Fail(400, 'json', '잘못된 요청이에요'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Fail(400, 'json', '잘못된 요청이에요');
  return b;
}
function creds(b) {
  const name = typeof b.id === 'string' ? b.id.normalize('NFC').trim() : '';
  if (!/^[0-9A-Za-z가-힣_]{2,12}$/.test(name)) throw new Fail(400, 'id', '아이디는 한글·영어·숫자 2~12자로 만들어 주세요');
  if (typeof b.key !== 'string' || !/^[0-9a-f]{64}$/.test(b.key)) throw new Fail(400, 'key', '비밀번호를 다시 입력해 주세요');
  return { name, idkey: name.toLowerCase(), key: b.key };
}
/* 시도 횟수 제한: until 안에 max 번을 넘기면 막는다 */
async function limit(db, k, max, secs) {
  const t = now(), r = await db.prepare('INSERT INTO tries(k,n,until) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN until<?3 THEN 1 ELSE n+1 END, until=CASE WHEN until<?3 THEN ?2 ELSE until END RETURNING n,until').bind(k, t + secs, t).first();
  if (r.n > max) throw new Fail(429, 'slow', `시도가 너무 많아요. ${Math.max(1, Math.ceil((r.until - t) / 60))}분 뒤에 다시 해 주세요`);
}
async function session(db, uid) {
  const token = random(32), t = now();
  await db.batch([db.prepare('DELETE FROM sessions WHERE expires<?').bind(t), db.prepare('DELETE FROM tries WHERE until<?').bind(t), db.prepare('INSERT INTO sessions(token,uid,expires) VALUES(?,?,?)').bind(await sha(token), uid, t + SESSION)]);
  return token;
}
async function auth(req, db) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '');
  const u = m && await db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.uid=s.uid WHERE s.token=? AND s.expires>?').bind(await sha(m[1]), now()).first();
  if (!u) throw new Fail(401, 'login', '다시 로그인해 주세요');
  return { u, token: m[1] };
}
const view = u => ({ id: u.name, rev: u.rev, sid: u.sid, save: u.save ? JSON.parse(u.save) : null });

const routes = {
  async 'POST /signup'(req, db, ip) {
    const c = creds(await body(req)); await limit(db, 'join:' + ip, 60, 3600); // 학교처럼 한 인터넷을 같이 쓰는 경우를 생각해 넉넉하게
    const salt = random(16), r = await db.prepare('INSERT INTO users(idkey,name,salt,hash,created) VALUES(?,?,?,?,?) ON CONFLICT(idkey) DO NOTHING RETURNING uid').bind(c.idkey, c.name, salt, await sha(salt + c.key), now()).first();
    if (!r) throw new Fail(409, 'taken', '이미 있는 아이디예요. 다른 아이디로 해 주세요');
    return { token: await session(db, r.uid), id: c.name, rev: 0, save: null };
  },
  async 'POST /login'(req, db, ip) {
    const c = creds(await body(req)), k = `in:${c.idkey}:${ip}`; await limit(db, k, 10, 600); await limit(db, 'in:' + c.idkey, 100, 600);
    const u = await db.prepare('SELECT * FROM users WHERE idkey=?').bind(c.idkey).first(), h = await sha((u?.salt || '0'.repeat(32)) + c.key);
    if (!u || !same(h, u.hash)) throw new Fail(401, 'wrong', '아이디 또는 비밀번호가 달라요');
    await db.prepare('DELETE FROM tries WHERE k=?').bind(k).run();
    return { token: await session(db, u.uid), ...view(u) };
  },
  async 'GET /save'(req, db) { return view((await auth(req, db)).u); },
  async 'POST /save'(req, db) {
    const { u } = await auth(req, db), b = await body(req), s = JSON.stringify(b.save ?? null);
    if (!b.save || typeof b.save !== 'object' || Array.isArray(b.save) || !Number.isInteger(b.rev) || typeof b.sid !== 'string' || b.sid.length > 40) throw new Fail(400, 'save', '기록 형식이 잘못됐어요');
    if (s.length > MAX_SAVE) throw new Fail(413, 'big', '기록이 너무 커요');
    const r = await db.prepare('UPDATE users SET save=?1,rev=rev+1,sid=?2 WHERE uid=?3 AND (rev=?4 OR sid=?2) RETURNING rev').bind(s, b.sid, u.uid, b.rev).first();
    if (!r) throw new Fail(409, 'old', '다른 기기에서 저장한 새 기록이 있어요');
    return { rev: r.rev };
  },
  async 'POST /logout'(req, db) { const { token } = await auth(req, db); await db.prepare('DELETE FROM sessions WHERE token=?').bind(await sha(token)).run(); return { ok: true }; },
  async 'POST /delete'(req, db, ip) {
    const { u } = await auth(req, db), b = await body(req); await limit(db, `del:${u.uid}:${ip}`, 10, 600);
    if (typeof b.key !== 'string' || !same(await sha(u.salt + b.key), u.hash)) throw new Fail(403, 'wrong', '비밀번호가 달라요');
    await db.batch([db.prepare('DELETE FROM sessions WHERE uid=?').bind(u.uid), db.prepare('DELETE FROM users WHERE uid=?').bind(u.uid)]); return { ok: true };
  },
};

export default {
  async fetch(req, env) {
    const o = req.headers.get('origin'), h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin' };
    if (o && ORIGINS.has(o)) Object.assign(h, { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400' });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      if (o && !ORIGINS.has(o)) throw new Fail(403, 'origin', '허용되지 않은 주소예요');
      const run = routes[`${req.method} ${new URL(req.url).pathname}`]; if (!run) throw new Fail(404, 'none', '없는 주소예요');
      const ip = (await sha('fish:' + (req.headers.get('cf-connecting-ip') || 'local'))).slice(0, 24); // IP는 원문 대신 변환값만 잠깐 사용
      return new Response(JSON.stringify(await run(req, env.DB, ip)), { headers: h });
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      return new Response(JSON.stringify(e instanceof Fail ? { error: e.code, message: e.message } : { error: 'server', message: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요' }), { status: e.status || 500, headers: h });
    }
  },
};
