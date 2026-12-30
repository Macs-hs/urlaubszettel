/* Zettel-Verbindung: hält Google Drive und Google Kalender dauerhaft verbunden, für Bürozettel und Urlaubszettel.
   Läuft als Cloudflare Worker und speichert nichts. Der dauerhafte Zugang wird hier verschlüsselt und liegt nur
   verschlüsselt in der Datenbank der App. Lesen kann ihn allein dieser Worker, und nur für das Konto und die App, zu denen er gehört.
   Einzustellen unter Settings → Variables and Secrets: GOOGLE_ID, GOOGLE_GEHEIM, SCHLUESSEL, ERLAUBT. */
/* Firebase-Projekt → Adresse der App */
const APPS = { buerozettel: 'https://macs-hs.github.io/buerozettel/', urlaubszettel: 'https://macs-hs.github.io/urlaubszettel/' };
/* Zugänge aus der ersten Fassung tragen keine App, sie gehören zum Bürozettel */
const ERSTE = 'buerozettel', adresse = (env, app) => (app === ERSTE && env.APP) || APPS[app] || APPS[ERSTE];
const RECHTE = { drive: ['drive.file'], kalender: ['calendar.events', 'calendar.calendarlist.readonly'] };
const PFLICHT = ['GOOGLE_ID', 'GOOGLE_GEHEIM', 'SCHLUESSEL', 'ERLAUBT'];
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
class Fehler extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status } }

/* Verschlüsseln und entschlüsseln. zweck trennt Anmeldevorgang und dauerhaften Zugang */
const schluessel = async env => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(env.SCHLUESSEL)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function zu(env, zweck, daten) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(zweck) }, await schluessel(env), enc.encode(JSON.stringify(daten)));
  return b64(iv) + '.' + b64(c);
}
async function auf(env, zweck, text) {
  try {
    const [iv, c] = String(text).split('.').map(un64);
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(zweck) }, await schluessel(env), c)));
  } catch { throw new Fehler('ungueltig') }
}

/* Wer fragt? Prüft die Firebase-Anmeldung der App: Unterschrift, Projekt, Ablauf und ob das Konto erlaubt ist */
let jwks = null, jwksBis = 0;
async function wer(req, env) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer /, ''), [h, p, s] = t.split('.');
  let kopf, d; try { kopf = JSON.parse(dec.decode(un64(h))); d = JSON.parse(dec.decode(un64(p))) } catch { throw new Fehler('anmeldung', 401) }
  if (kopf.alg !== 'RS256') throw new Fehler('anmeldung', 401);
  if (!jwks || jwksBis < Date.now() || !jwks.some(k => k.kid === kopf.kid)) {
    const a = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'); if (!a.ok) throw new Fehler('google', 502);
    jwks = (await a.json()).keys; jwksBis = Date.now() + 3600e3;
  }
  const k = jwks.find(q => q.kid === kopf.kid); if (!k) throw new Fehler('anmeldung', 401);
  const key = await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, un64(s), enc.encode(h + '.' + p))) throw new Fehler('anmeldung', 401);
  const jetzt = Date.now() / 1000;
  if (!Object.hasOwn(APPS, String(d.aud)) || d.iss !== 'https://securetoken.google.com/' + d.aud || !(d.exp > jetzt) || !(d.iat < jetzt + 300) || !d.sub) throw new Fehler('anmeldung', 401);
  const darf = env.ERLAUBT.toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (d.email_verified !== true) throw new Fehler('kein-konto', 403);
  if (!darf.includes(String(d.email).toLowerCase())) { if (!await freund(t, d)) throw new Fehler('kein-konto', 403); return { uid: d.sub, app: d.aud, freund: true } }
  return { uid: d.sub, app: d.aud };
}
/* Freunde stehen nicht in ERLAUBT. Im Urlaubszettel zählt stattdessen, ob das Konto gerade zu einem Haushalt gehört. Gefragt wird
   mit der Anmeldung der Person selbst, also gelten die Regeln der Datenbank. Wem der Zugang entzogen wird, der verliert auch das hier */
async function freund(t, d) {
  if (d.aud !== 'urlaubszettel' || !/^[\w-]{1,128}$/.test(d.sub)) return false;
  const lies = async p => { const a = await fetch('https://firestore.googleapis.com/v1/projects/urlaubszettel/databases/(default)/documents/' + p, { headers: { Authorization: 'Bearer ' + t } }); return a.ok ? a.json() : null };
  const h = (await lies('urlaubgaeste/' + d.sub + '/einstellungen/haushalt'))?.fields?.id?.stringValue || '';
  return /^\w{1,64}$/.test(h) && !!(await lies('haushalte/' + h + '/mitglieder/' + d.sub))?.fields;
}
const google = (pfad, daten) => fetch('https://oauth2.googleapis.com/' + pfad, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(daten) });

async function start(req, env, url) {
  const { uid, app, freund } = await wer(req, env), { d, mail, anderes } = await req.json().catch(() => ({}));
  if (!Object.hasOwn(RECHTE, d || '')) throw new Fehler('ungueltig');
  /* Der Kalender braucht heikle Rechte, den gibt es nur für die Adressen in ERLAUBT */
  if (freund && d !== 'drive') throw new Fehler('kein-konto', 403);
  const pruef = b64(crypto.getRandomValues(new Uint8Array(32)));
  const q = new URLSearchParams({
    client_id: env.GOOGLE_ID, redirect_uri: url.origin + '/fertig', response_type: 'code', access_type: 'offline', hl: 'de',
    scope: ['openid', 'email', ...RECHTE[d].map(r => 'https://www.googleapis.com/auth/' + r)].join(' '),
    prompt: anderes || !mail ? 'select_account consent' : 'consent', state: await zu(env, 'start', { uid, app, d, pruef, bis: Date.now() + 15 * 60e3 }),
    code_challenge: b64(await crypto.subtle.digest('SHA-256', enc.encode(pruef))), code_challenge_method: 'S256'
  });
  if (mail && !anderes) q.set('login_hint', String(mail).slice(0, 200));
  return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q };
}
/* Google schickt hierher zurück, danach geht es weiter in die App */
async function fertig(env, url) {
  let s = {};
  const zurueck = o => new Response(null, { status: 302, headers: { Location: adresse(env, s.app) + '#verbunden=' + b64(enc.encode(JSON.stringify(o))), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  try {
    s = await auf(env, 'start', url.searchParams.get('state')); if (!(s.bis > Date.now())) throw new Fehler('abgelaufen');
    if (url.searchParams.get('error')) throw new Fehler('abgebrochen');
    const a = await google('token', { client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_GEHEIM, code: url.searchParams.get('code') || '', code_verifier: s.pruef, grant_type: 'authorization_code', redirect_uri: url.origin + '/fertig' }), j = await a.json().catch(() => ({}));
    if (!a.ok) throw new Fehler(j.error === 'invalid_client' ? 'geheimnis' : 'google');
    const da = String(j.scope || '').split(' '); if (!j.refresh_token || !RECHTE[s.d].every(r => da.includes('https://www.googleapis.com/auth/' + r))) throw new Fehler('kein-zugriff');
    const mail = JSON.parse(dec.decode(un64(j.id_token.split('.')[1]))).email || '';
    return zurueck({ d: s.d, mail, c: await zu(env, 'zugang', { uid: s.uid, app: s.app, d: s.d, mail, r: j.refresh_token }) });
  } catch (e) { return zurueck({ d: s.d, f: e.code || 'google' }) }
}
async function token(req, env, weg) {
  const { uid, app } = await wer(req, env), { c } = await req.json().catch(() => ({})), z = await auf(env, 'zugang', c);
  if (z.uid !== uid || (z.app || ERSTE) !== app) throw new Fehler('ungueltig', 403);
  if (weg) { await google('revoke', { token: z.r }).catch(() => { }); return { ok: true } }
  const a = await google('token', { client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_GEHEIM, refresh_token: z.r, grant_type: 'refresh_token' }), j = await a.json().catch(() => ({}));
  if (!a.ok) throw new Fehler(j.error === 'invalid_grant' ? 'weg' : j.error === 'invalid_client' ? 'geheimnis' : 'google', j.error === 'invalid_grant' ? 410 : 502);
  return { t: j.access_token, sek: j.expires_in || 3600, mail: z.mail, d: z.d };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), von = req.headers.get('Origin') || '', erlaubt = Object.keys(APPS).map(a => new URL(adresse(env, a)).origin), her = erlaubt.includes(von) ? von : erlaubt[0];
    const kopf = { 'Access-Control-Allow-Origin': her, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400', Vary: 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    const antwort = (o, status = 200) => Response.json(o, { status, headers: kopf });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: kopf });
    const fehlt = PFLICHT.filter(k => !String(env[k] || '').trim() || (k === 'SCHLUESSEL' && env[k].length < 32));
    if (req.method === 'GET' && url.pathname === '/') return new Response(fehlt.length ? 'Fast fertig. Es fehlt noch oder ist zu kurz: ' + fehlt.join(', ') : 'Die Zettel-Verbindung ist fertig eingerichtet, für Bürozettel und Urlaubszettel.', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (fehlt.length) return antwort({ f: 'einrichtung' }, 500);
    if (req.method === 'GET' && url.pathname === '/fertig') return fertig(env, url);
    try {
      if (req.method === 'POST' && von === her) {
        if (url.pathname === '/start') return antwort(await start(req, env, url));
        if (url.pathname === '/token') return antwort(await token(req, env));
        if (url.pathname === '/trennen') return antwort(await token(req, env, true));
      }
      return antwort({ f: 'unbekannt' }, 404);
    } catch (e) { return antwort({ f: e.code || 'google' }, e.status || 500) }
  }
};
