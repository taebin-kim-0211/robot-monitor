import { LocalLive } from './live-local.mjs';
import { easternClock, latestUsExtended } from '../public/lib/us-session.js';

const eastern = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const num = value => typeof value === 'string' && value.trim() !== '' || typeof value === 'number' ? Number(value) : NaN;

export function tradeTime(tick) {
  const v = tick.values, received = Date.parse(tick.receivedAt);
  const time = String(tick.type === 'FE' ? v['51020'] || v['20'] || '' : v['20'] || '');
  if (!Number.isFinite(received) || !/^\d{6}$/.test(time) || +time.slice(0,2)>23 || +time.slice(2,4)>59 || +time.slice(4)>59) return null;
  let result;
  if (tick.type === '0B') {
    const day = new Date(received + 9*3600000).toISOString().slice(0,10);
    result = Date.parse(`${day}T${time.slice(0,2)}:${time.slice(2,4)}:${time.slice(4)}+09:00`);
    if (result > received + 12*3600000) result -= 86400000;
  } else if (tick.type === 'FE') {
    const date = String(v['22'] || '');
    if (!/^\d{8}$/.test(date)) return null;
    const local = Date.UTC(+date.slice(0,4), +date.slice(4,6)-1, +date.slice(6), +time.slice(0,2), +time.slice(2,4), +time.slice(4));
    result = local + 5*3600000;
    for (let i=0;i<2;i++) {
      const p = Object.fromEntries(eastern.formatToParts(result).map(x=>[x.type,x.value]));
      result += local - Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
    }
    const p = Object.fromEntries(eastern.formatToParts(result).map(x=>[x.type,x.value]));
    if (p.year+p.month+p.day !== date || p.hour+p.minute+p.second !== time) return null;
  }
  // Do not turn receipt time, stale packets or future packets into fresh trades.
  if (!Number.isFinite(result) || received-result>120000 || result-received>5000) return null;
  return new Date(result).toISOString();
}

export function normalizeTick(tick) {
  const at = tradeTime(tick), v = tick.values;
  const p = Math.abs(num(v['10'])), chg = num(v['12']);
  if (!at || !(p>0) || !Number.isFinite(p)) return null;
  if (tick.type === '0B') {
    if (v['9081'] && v['9081'] !== 'KRX') return null;
    return { p, chg, at, cap: Math.abs(num(v['311'])) || null, tv: Number.isFinite(num(v['14'])) ? Math.abs(num(v['14']))/100 : null };
  }
  const clock = easternClock(Date.parse(at));
  if (!clock.weekday) return null;
  const session = clock.minute>=240 && clock.minute<570 ? 'pre'
    : clock.minute>=570 && clock.minute<960 && String(v['290'])!=='3' ? 'regular'
    : clock.minute>=780 && clock.minute<1200 ? 'post' : null;
  return session ? { p, chg, at, session } : null;
}

export class KiwoomLive extends LocalLive {
  constructor({ client, ...options }) {
    super(options);
    this.client = client;
    this.usTicks = {};
    this.selection = { domestic: [...this.domesticCodes], overseas: this.overseas.filter(s=>['NASDAQ','NYSE','AMEX'].includes(s.market)).map(s=>({symbol:s.id,market:s.market})) };
    this.failures = 0;
  }
  ingest(tick) {
    const quote = normalizeTick(tick);
    if (!quote) return;
    const target = tick.type === '0B' ? this.ticks : this.usTicks;
    if (Date.parse(target[tick.id]?.at) > Date.parse(quote.at)) return;
    target[tick.id] = quote;
    this.feed.lastAt = tick.receivedAt;
    this.feed.count++;
    this.rev++;
  }
  async connectFeed() {
    if (this.stopped || this.connecting) return;
    this.connecting = true;
    const controller = this.controller = new AbortController();
    const retry = () => {
      if (controller !== this.controller || this.stopped) return;
      controller.abort(); this.socket?.close(); this.socket = null;
      clearInterval(this.watchdog); clearTimeout(this.retryTimer);
      this.feed.status = 'disconnected';
      this.retryTimer = setTimeout(()=>this.connectFeed(), Math.min(60000,5000*2**Math.min(this.failures++,4)));
    };
    try {
      this.lastActivity = Date.now();
      const socket = await this.client.connectQuotes(this.selection, {
        signal: controller.signal,
        onActivity: ()=>{ this.lastActivity = Date.now(); },
        onTick: tick=>this.ingest(tick),
        onState: event=>{ if (event.state==='disconnected') retry(); },
      });
      if (this.stopped || controller.signal.aborted) { socket.close(); return; }
      this.socket = socket; this.failures = 0;
      this.feed.status = 'connected'; this.feed.connectedAt = new Date().toISOString();
      this.log('Kiwoom quote subscription connected');
      this.watchdog = setInterval(()=>{
        if (Date.now()-this.lastActivity>180000 || Date.parse(this.client.expiresAt)-Date.now()<45000) retry();
      },15000);
    } catch { if (!this.stopped) { this.log('Kiwoom connection unavailable; retry scheduled'); retry(); } }
    finally { this.connecting = false; }
  }
  stop() { super.stop(); this.controller?.abort(); clearInterval(this.watchdog); }
  domesticQuote(id, now) {
    const quote = super.domesticQuote(id,now), tick = this.ticks[id];
    if (quote?.src==='kiwoom') {
      if (Number.isFinite(tick.chg)) quote.chg=tick.chg;
      // KRX ticks update prices only. Keep the polled KRX+NXT cumulative
      // amount (including null/zero), never replace it with KRX-only FID 14.
    }
    return quote;
  }
  snapshot() {
    const payload = super.snapshot(), now = Date.now();
    let usCount = 0;
    if (this.feedActive(now)) for (const stock of this.overseas) {
      const tick = this.usTicks[stock.id], base = this.base[stock.id];
      if (!tick || !base || now-Date.parse(tick.at)>120000) continue;
      if (tick.session === 'regular' && Date.parse(tick.at)>Date.parse(base.at)) {
        const scale = tick.p/base.p;
        payload.q[stock.id] = [tick.p,Number.isFinite(tick.chg)?tick.chg:base.chg,base.cap==null?null:base.cap*scale,base.capKrw==null?null:base.capKrw*scale,base.tv,tick.at,'OPEN','kiwoom'];
        delete payload.usExt[stock.id]; usCount++;
      } else if (tick.session !== 'regular') {
        const ext = latestUsExtended(base,[base.ext,{p:tick.p,at:tick.at,session:tick.session,open:true}],now);
        if (ext && ext.at===tick.at) { payload.usExt[stock.id]=ext; usCount++; }
      }
    }
    payload.feed.stocks += usCount;
    payload.feed.provider = 'kiwoom-direct';
    if (usCount) payload.marketSuccessAt.US = this.feed.lastAt;
    return payload;
  }
}
