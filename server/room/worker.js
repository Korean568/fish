/* 피싱 시뮬레이터 멀티플레이 서버 (Cloudflare Workers + Durable Objects)
   방 하나 = Room 하나. 모두 이 서버로 접속(WebSocket)하므로 와이파이가 달라도 만나고, 참가자끼리 IP 주소가 전달되지 않는다.
   서버는 받은 내용을 같은 방 사람들에게 전해 주기만 하고 아무것도 저장하지 않는다. */
import { DurableObject } from 'cloudflare:workers';
const VER = 4, MAX = 8, IDLE = 40000;
const ORIGINS = new Set(['https://korean568.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000', 'null']); // null = 파일을 더블클릭해 연 경우
const ROOM = /^(t-[a-z0-9]{4,20}-)?(pub([1-9]|[1-4]\d|50)|\d{6})$/; // pub1~50 = 공개 서버, 숫자 6자리 = 친구 방, t- = 시험용
const num = (v, a, b, d = 0) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
const info = m => ({ n: String(m.n ?? '').slice(0, 12), rod: String(m.rod ?? '').slice(0, 12), bag: num(m.bag, 0, 9), lv: num(m.lv, 1, 9999, 1), c: num(m.c, 0, 1e15), h: num(m.h, 0, 9), aq: (Array.isArray(m.aq) ? m.aq : []).slice(0, 7).filter(Array.isArray).map(a => [String(a[0]).slice(0, 12), num(a[1], 0, 3)]) }); // h = 집 크기, aq = 수족관 물고기

export default {
  async fetch(req, env) {
    const u = new URL(req.url), room = u.searchParams.get('room') || '';
    if (u.pathname !== '/join') return new Response('fish-room', { status: u.pathname === '/' ? 200 : 404 });
    if (req.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (!ORIGINS.has(req.headers.get('origin'))) return new Response('forbidden', { status: 403 });
    if (!ROOM.test(room)) return new Response('bad room', { status: 400 });
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(req);
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.seen = new Map(); this.rate = new Map(); this.swept = 0; }
  fetch(req) {
    const [client, server] = Object.values(new WebSocketPair());
    if (this.ctx.getWebSockets().length > MAX * 4) return new Response('busy', { status: 503 });
    this.ctx.acceptWebSocket(server); server.serializeAttachment({ pub: /pub\d+$/.test(new URL(req.url).searchParams.get('room')) }); this.seen.set(server, Date.now());
    return new Response(null, { status: 101, webSocket: client });
  }
  /* 들어와 있는 사람 [소켓, 정보] */
  people() { const a = []; for (const ws of this.ctx.getWebSockets()) { const d = ws.readyState === 1 && ws.deserializeAttachment(); if (d && d.id) a.push([ws, d]); } return a; }
  tell(ws, o) { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch { } }
  cast(o, except) { const s = JSON.stringify(o); for (const [ws] of this.people()) if (ws !== except) this.tell(ws, s); }
  no(ws, k) { this.tell(ws, { t: 'no', k }); ws.close(1000, k); }

  webSocketMessage(ws, raw) {
    const now = Date.now(); if (typeof raw !== 'string' || raw.length > 1500) return ws.close(1009, 'big');
    const r = this.rate.get(ws) || { t: now, n: 0, chat: 0 }; if (now - r.t > 1000) { r.t = now; r.n = 0; } this.rate.set(ws, r); if (++r.n > 60) return r.n > 400 ? ws.close(1008, 'flood') : undefined;
    this.seen.set(ws, now); let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
    const a = ws.deserializeAttachment() || {}; if (!a.id) return m.t === 'hi' ? this.join(ws, a, m, now) : undefined;
    if (now - this.swept > 3000) this.sweep(now);
    const to = x => this.cast({ ...x, i: a.id }, ws);
    if (m.t === 's') { if (Array.isArray(m.d) && m.d.length === 14 && m.d.every(Number.isFinite)) to({ t: 's', d: m.d }); }
    else if (m.t === 'k') this.tell(ws, { t: 'k' });
    else if (m.t === 'm') { if (m.d === null || Array.isArray(m.d) && m.d.length === 6 && m.d.every(Number.isFinite)) to({ t: 'm', d: m.d }); }
    else if (m.t === 'i') { a.info = info(m); ws.serializeAttachment(a); to({ t: 'i', ...a.info }); }
    else if (m.t === 'fish') to({ t: 'fish', f: String(m.f).slice(0, 30), mut: num(m.mut, 0, 3), kg: num(m.kg, 0, 1e5), z: m.z === 'lava' || m.z === 'ice' ? m.z : undefined });
    else if (m.t === 'chat') { if (now - r.chat < 400) return; r.chat = now; const x = String(m.m ?? '').trim().slice(0, 60); if (x) to({ t: 'chat', m: x }); }
    else if (m.t === 'em') { if (now - (r.em || 0) < 300) return; r.em = now; to({ t: 'em', e: num(m.e, 0, 20) }); } // 감정표현
    else if (m.t === 'hid') { a.hid = !!m.on; ws.serializeAttachment(a); this.handover(); }
    else if (m.t === 'w' && a.lead) this.cast({ t: 'w', w: m.w }, ws);
  }
  /* make: 0 = 있는 방에만, 1 = 새 방, 2 = 있으면 들어가고 없으면 새로 (공개 서버는 늘 2처럼) */
  join(ws, a, m, now) {
    if (!(m.v >= VER)) return this.no(ws, 'ver'); this.sweep(now); const P = this.people();
    if (!a.pub && !m.make && !P.length) return this.no(ws, 'none'); if (!a.pub && m.make === 1 && P.length) return this.no(ws, 'taken'); if (P.length >= MAX) return this.no(ws, 'full');
    const used = new Set(P.map(p => p[1].slot)); let slot = 0; while (used.has(slot)) slot++;
    const d = { ...a, id: crypto.randomUUID().slice(0, 8), slot, at: now, lead: !P.some(p => p[1].lead), info: info(m) }; ws.serializeAttachment(d);
    this.tell(ws, { t: 'wel', id: d.id, slot, lead: d.lead, ps: P.map(([, p]) => ({ id: p.id, slot: p.slot, ...p.info })) }); this.cast({ t: 'join', p: { id: d.id, slot, ...d.info } }, ws); this.handover();
  }
  /* 날씨·시간을 맡은 사람이 탭을 숨겼으면 화면을 보고 있는 사람에게 넘기기 */
  handover() { const P = this.people(), lead = P.find(p => p[1].lead); if (lead?.[1].hid && P.some(p => !p[1].hid)) this.elect(P.filter(p => !p[1].hid), lead); }
  /* 대답 없는 사람 내보내기, 날씨·시간을 맡은 사람이 멈췄으면 다른 사람에게 넘기기 */
  sweep(now) {
    this.swept = now; const age = ws => { if (!this.seen.has(ws)) this.seen.set(ws, now); return now - this.seen.get(ws); };
    for (const ws of this.ctx.getWebSockets()) if (age(ws) > IDLE) { this.gone(ws); try { ws.close(4000, 'idle'); } catch { } }
    const P = this.people(), lead = P.find(p => p[1].lead); if (P.length && (!lead || age(lead[0]) > 8000)) this.elect(P.filter(p => age(p[0]) < 8000), lead);
  }
  elect(P, old) { const next = P.filter(p => p !== old).sort((x, y) => !!x[1].hid - !!y[1].hid || x[1].at - y[1].at)[0]; if (!next) return; if (old) { old[0].serializeAttachment({ ...old[1], lead: false }); this.tell(old[0], { t: 'lead', on: false }); } next[0].serializeAttachment({ ...next[1], lead: true }); this.tell(next[0], { t: 'lead', on: true }); }
  gone(ws) { this.seen.delete(ws); this.rate.delete(ws); const a = ws.deserializeAttachment(); if (!a?.id) return; ws.serializeAttachment({}); this.cast({ t: 'bye', id: a.id }, ws); if (a.lead) this.elect(this.people()); }
  webSocketClose(ws) { this.gone(ws); try { ws.close(); } catch { } }
  webSocketError(ws) { this.gone(ws); }
}
