/* Verbindung zu Firebase (Anmeldung und Daten) Google Drive (Unterlagen) und Google Kalender. Die App selbst steht in index.html.
   Bereiche in der Datenbank:
   urlaubreisen/REISE mit punkte, listen, kosten, fahrzeiten darunter, lesbar für den Haushalt und Eingeladene,
   haushalte/urlaub für Vorlagen und Personen des Haushalts, urlaubgaeste/KONTO für Vorlagen von Gästen. */
window.UZ = (() => {
  const FB = 'https://www.gstatic.com/firebasejs/13.5.1/', HAUS = ['haushalte', 'urlaub'], REISE = 'urlaubreisen';
  let fs, au, ap, store, auth, user = null, fertig, gesperrt = false, install = null;
  const da = new Promise(r => fertig = r);
  const merk = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v) } catch { return null } };

  /* Einladungslink #einladung=REISE.CODE: merken und sofort aus der Adresse nehmen */
  let einladung = null, meldung = '';
  try {
    const m = /^#einladung=(r\w{4,40})\.(\w{20,60})$/.exec(location.hash);
    if (m) { sessionStorage.setItem('uz-einladung', JSON.stringify([m[1], m[2]])); history.replaceState(null, '', location.pathname) }
    einladung = JSON.parse(sessionStorage.getItem('uz-einladung'));
  } catch { }

  /* Rückkehr von Google nach dem Verbinden: Das Ergebnis steht hinter dem # und kommt sofort aus der Adresse heraus */
  let rueck = null;
  try {
    const m = /^#verbunden=([\w-]+)$/.exec(location.hash);
    if (m) { sessionStorage.setItem('uz-rueck', new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); history.replaceState(null, '', location.pathname + (sessionStorage.getItem('uz-ort') || '')) }
    rueck = JSON.parse(sessionStorage.getItem('uz-rueck'));
  } catch { }
  addEventListener('pageshow', e => { if (e.persisted && merkS('uz-ort') !== null) location.reload() });
  const merkS = k => { try { return sessionStorage.getItem(k) } catch { return null } };

  /* ---------- Anmeldeseite ---------- */
  const box = document.createElement('div');
  box.id = 'uz-tor';
  box.innerHTML = `<style>#uz-tor{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;background:var(--bg);text-align:center;overflow:auto}#uz-tor>div{display:grid;gap:18px;justify-items:center;max-width:360px}#uz-tor img{width:112px;height:112px;border-radius:28px;box-shadow:var(--up)}#uz-tor .btn{min-height:52px;padding:10px 26px;border-radius:26px}#uz-tor button:disabled{opacity:.6}</style><div><img src="icon-192.png" alt=""><h1>Urlaubszettel</h1><p id="uz-t" role="status"></p><button type="button" class="btn p" id="uz-b" hidden>Mit Google anmelden</button></div>`;
  const el = id => box.querySelector('#' + id);
  function tor(text, knopf) {
    if (text) document.querySelectorAll('dialog[open]').forEach(d => d.close());
    box.hidden = !text; el('uz-t').textContent = text || ''; el('uz-b').hidden = !knopf; el('uz-b').textContent = knopf || '';
  }
  el('uz-b').onclick = async () => {
    const b = el('uz-b'), mail = merk('uz-mail'); b.disabled = true;
    try {
      const p = new au.GoogleAuthProvider();
      p.setCustomParameters(mail && !user ? { login_hint: mail } : { prompt: 'select_account' });
      if (user) { user = null; await au.signOut(auth) }
      await au.signInWithPopup(auth, p);
    } catch (e) {
      const c = String(e?.code || e?.message || e);
      if (!auth.currentUser && !c.includes('cancelled-popup')) tor(c.includes('popup-closed') ? 'Das Google-Fenster ging zu, bevor die Anmeldung fertig war. Tippe noch einmal und warte, bis es sich von selbst schließt.'
        : c.includes('popup-blocked') ? 'Dein Browser hat das Anmeldefenster blockiert. Erlaube es und versuche es noch einmal.'
        : c.includes('network') ? 'Keine Verbindung. Prüfe dein Netz und versuche es noch einmal.'
        : c.includes('unauthorized-domain') ? 'Diese Adresse ist in Firebase noch nicht freigegeben: Authentication, Einstellungen, Autorisierte Domains.'
        : c.includes('operation-not-allowed') || c.includes('configuration-not-found') ? 'Die Google-Anmeldung ist in Firebase noch nicht eingeschaltet.'
        : 'Die Anmeldung hat nicht geklappt. Versuche es noch einmal. (' + c.replace('auth/', '').slice(0, 60) + ')', 'Mit Google anmelden');
    } finally { b.disabled = false }
  };

  /* ---------- Start ---------- */
  async function laden() {
    for (;;) {
      try { return await Promise.all(['app', 'auth', 'firestore'].map(n => import(FB + 'firebase-' + n + '.js'))) }
      catch { await new Promise(r => { const t = setTimeout(r, 10000); addEventListener('online', () => { clearTimeout(t); r() }, { once: true }) }) }
    }
  }
  async function start() {
    const [app, a, f] = await laden(); ap = app; au = a; fs = f;
    const A = app.initializeApp(window.UZ_CONFIG);
    /* Kopie im Gerät, damit die Reisen auch ohne Netz zu lesen sind */
    try { store = fs.initializeFirestore(A, { ignoreUndefinedProperties: true, localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }) }
    catch { store = fs.getFirestore(A) }
    auth = au.getAuth(A); auth.languageCode = 'de';
    au.onAuthStateChanged(auth, u => {
      const vorher = user; user = u;
      if (!u) { if (!gesperrt) tor(einladung ? 'Du bist zu einer Reise eingeladen. Melde dich mit deinem Google-Konto an, um mitzuplanen.' : 'Melde dich an, um eure Reisen zu sehen.', 'Mit Google anmelden'); return }
      if (gesperrt || (vorher && vorher.uid !== u.uid)) return location.reload();
      merk('uz-mail', u.email || ''); if (vorher) return; tor('Einen Moment …'); anfang().then(() => { if (!gesperrt) { tor(''); fertig() } });
    });
  }
  const zu = () => { gesperrt = true; tor(`${user?.email || 'Dieses Konto'} hat keinen Zugriff. Prüfe, ob es das richtige Konto ist. Für Gäste müssen die Regeln für den Urlaubszettel in Firebase eingetragen sein.`, 'Anderes Konto wählen') };
  /* Haushalt oder Gast? Das entscheidet allein der Server: Gäste dürfen den Haushaltsbereich nicht lesen */
  let rolle = null;
  async function fragen() {
    for (let n = 0; n < 2; n++) {
      try { await fs.getDocFromServer(fs.doc(store, ...HAUS, 'einstellungen', 'personen')); return 'haus' }
      catch (e) { if (e?.code !== 'permission-denied') return null; if (!n) await user.getIdToken(true).catch(() => { }) }
    }
    return 'gast';
  }
  async function anfang() {
    const key = 'uz-rolle-' + user.uid; rolle = merk(key);
    if (rolle) fragen().then(n => { if (n && n !== rolle) { merk(key, n); location.reload() } });
    else for (;;) { rolle = await fragen(); if (rolle) { merk(key, rolle); break } tor('Beim ersten Mal braucht die App Internet. Sobald du Netz hast, geht es weiter.'); await new Promise(r => setTimeout(r, 5000)) }
    if (einladung) {
      const [r, beitritt] = einladung;
      try { if (rolle === 'gast') await fs.updateDoc(fs.doc(store, REISE, r), { mitglieder: fs.arrayUnion(user.email), beitritt }); location.hash = '#' + r + '-plan' }
      catch (e) { meldung = e?.code === 'permission-denied' || e?.code === 'not-found' ? 'Diese Einladung gilt nicht mehr. Bitte lass dir einen neuen Link schicken.' : 'Der Beitritt hat nicht geklappt. Öffne den Link noch einmal, wenn du Netz hast.' }
      einladung = null; try { sessionStorage.removeItem('uz-einladung') } catch { }
    }
  }

  /* ---------- Daten: gleiche Form wie in der Claude-Version ---------- */
  const pfad = p => fs.doc(store, ...(rolle === 'haus' ? HAUS : ['urlaubgaeste', user.uid]), ...p.split('/'));
  /* Unterwegs fehlt oft das Netz: Änderungen landen sofort in der Kopie im Gerät und gehen später von selbst hinaus */
  const schreib = f => async (...a) => { const p = f(...a); if (!navigator.onLine) { p.catch(() => { }); return } return Promise.race([p, new Promise(r => setTimeout(r, 4000))]) };
  function horch(ziel, form, ok, no) {
    let ab = null, aus = false, mal = 0;
    const los = () => { if (!aus) ab = fs.onSnapshot(ziel(), { includeMetadataChanges: true }, s => { if (!s.metadata.fromCache) mal = 0; ok(form(s)) }, async e => {
      if (aus || !user) return;
      if (e?.code !== 'permission-denied' || ++mal > 3) return no?.(e);
      await user.getIdToken(true).catch(() => { }); setTimeout(los, 700 * mal);
    }) };
    los(); return () => { aus = true; ab?.() };
  }
  const meta = s => ({ fromCache: s.metadata.fromCache }), eins = d => ({ id: d.id, exists: d.exists(), data: () => d.data(), metadata: meta(d) });
  const liste = s => ({ metadata: meta(s), docs: s.docs.map(eins) });
  /* Reisen liegen einzeln, damit man sie einzeln teilen kann. Für die App sieht es aus wie je eine große Sammlung */
  const TEILE = ['punkte', 'listen', 'kosten', 'fahrzeiten'], GESCHUETZT = ['mitglieder', 'einladung', 'leitung', 'beitritt'];
  const punkteFrisch = new Set(), reisen = new Map(), lager = Object.fromEntries(TEILE.map(c => [c, new Map()])), hoerer = {}; let reisenFrisch = false, reisenDa = false, laeuft = false, vorl = null;
  const dok = (id, d) => ({ id, exists: true, data: () => d }), melde = c => {
    if (!hoerer[c]) return;
    if (c === 'reisen') return hoerer.reisen[0]({ docs: [...reisen].map(([id, r]) => dok(id, r.d)) });
    if (!reisenDa || [...reisen.keys()].some(r => !lager[c].has(r)) || (c === 'listen' && !vorl)) return;
    hoerer[c][0]({ docs: [...(c === 'listen' ? vorl : []), ...[...lager[c].values()].flatMap(m => [...m].map(([id, d]) => dok(id, d)))] });
  };
  function reisenLos() {
    if (laeuft) return; laeuft = true; const C = fs.collection(store, REISE);
    horch(() => rolle === 'haus' ? C : fs.query(C, fs.where('mitglieder', 'array-contains', user.email)), liste, s => {
      if (!s.metadata.fromCache) reisenFrisch = true;
      const jetzt = new Set(s.docs.map(d => d.id));
      for (const [id, r] of reisen) if (!jetzt.has(id)) { r.ab.forEach(f => f()); reisen.delete(id); for (const c of TEILE) lager[c].delete(id) }
      for (const d of s.docs) {
        const alt = reisen.get(d.id); if (alt) { alt.d = d.data(); continue }
        reisen.set(d.id, { d: d.data(), ab: TEILE.map(c => horch(() => fs.collection(store, REISE, d.id, c), liste, q => { if (!reisen.has(d.id)) return; if (c === 'punkte' && !q.metadata.fromCache) punkteFrisch.add(d.id); lager[c].set(d.id, new Map(q.docs.map(x => [x.id, x.data()]))); melde(c) }, () => { if (reisen.has(d.id) && !lager[c].has(d.id)) { lager[c].set(d.id, new Map()); melde(c) } })) });
      }
      reisenDa = true; melde('reisen'); TEILE.forEach(melde);
    }, e => { if (e?.code === 'permission-denied') zu(); hoerer.reisen?.[1]?.(e) });
  }
  function ortVon(p, d) {
    const [c, id] = p.split('/'); if (c === 'reisen') return fs.doc(store, REISE, id);
    if (!TEILE.includes(c)) return pfad(p);
    const r = c === 'fahrzeiten' ? id : d?.reise || [...lager[c]].find(([, m]) => m.has(id))?.[0];
    if (r) return fs.doc(store, REISE, r, c, id); if (c === 'listen') return pfad(p); throw { code: 'not-found' };
  }
  const db = {
    doc: p => ({
      set: schreib(async d => { const o = ortVon(p, d), [c, id] = p.split('/');
        if (c === 'reisen') {
          const alt = reisen.get(id)?.d;
          /* Bestehende Reise: Wer dabei ist, bleibt unberührt, auch wenn die Änderung erst später hinausgeht */
          if (alt) { const n = {}; for (const k of new Set([...Object.keys(alt), ...Object.keys(d)])) if (!GESCHUETZT.includes(k)) n[k] = d[k] === undefined ? fs.deleteField() : d[k]; return fs.setDoc(o, n, { mergeFields: Object.keys(n) }) }
          d = { ...d, mitglieder: d.mitglieder || [], einladung: '', leitung: [...new Set([user.email, ...konten])] }; delete d.beitritt;
        }
        return fs.setDoc(o, d) }),
      update: schreib(async d => fs.setDoc(ortVon(p, d), d, { merge: true })), delete: schreib(async () => fs.deleteDoc(ortVon(p))),
      onSnapshot: (ok, no) => horch(() => pfad(p), eins, ok, no) }),
    collection: c => ({ onSnapshot: (ok, no) => {
      if (c !== 'reisen' && !TEILE.includes(c)) return horch(() => fs.collection(store, ...pfad('x/y').path.split('/').slice(0, 2), c), liste, ok, no);
      hoerer[c] = [ok, no]; if (c === 'listen') horch(() => fs.collection(store, ...pfad('x/y').path.split('/').slice(0, 2), 'listen'), liste, s => { vorl = s.docs; melde('listen') }, () => { vorl = []; melde('listen') });
      reisenLos();
    } })
  };
  /* Fotos: klein gerechnet in Firebase, damit alle in der Reise sie sofort sehen. Geladen wird nur, was gerade gezeigt wird */
  const fotos = new Map(), fotoDoc = (r, id) => fs.doc(store, REISE, r, 'bilder', id);
  const bilder = {
    speichern: async (r, blob) => {
      const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), b = new Uint8Array(await blob.arrayBuffer());
      await schreib(() => fs.setDoc(fotoDoc(r, id), { b: fs.Bytes.fromUint8Array(b) }))(); fotos.set(id, Promise.resolve(URL.createObjectURL(blob))); return id;
    },
    url: (r, id) => { if (!fotos.has(id)) fotos.set(id, (async () => {
      let d; try { d = await fs.getDocFromCache(fotoDoc(r, id)) } catch { } if (!d?.exists()) d = await fs.getDoc(fotoDoc(r, id));
      if (!d.exists()) return null; return URL.createObjectURL(new Blob([d.data().b.toUint8Array()], { type: 'image/jpeg' }));
    })().catch(() => { fotos.delete(id); return null })); return fotos.get(id) },
    weg: (r, id) => fs.deleteDoc(fotoDoc(r, id))
  };
  /* Einladen darf nur der Haushalt, prüfen tun es die Regeln in Firebase */
  const reiseDoc = r => fs.doc(store, REISE, r), netz = async p => { if (!navigator.onLine) throw { code: 'unavailable' }; return p() };
  const einladen = {
    link: r => { const c = reisen.get(r)?.d.einladung; return c ? location.origin + location.pathname + '#einladung=' + r + '.' + c : '' },
    an: r => netz(() => fs.updateDoc(reiseDoc(r), { einladung: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('') })),
    aus: r => netz(() => fs.updateDoc(reiseDoc(r), { einladung: '' })),
    /* Der alte Link soll danach nicht mehr funktionieren */
    raus: (r, mail) => netz(() => fs.updateDoc(reiseDoc(r), { mitglieder: fs.arrayRemove(mail), einladung: '' })),
    verlassen: r => netz(() => fs.updateDoc(reiseDoc(r), { mitglieder: fs.arrayRemove(user.email) }))
  };
  const downloads = { save: async ({ filename, data }) => {
    const u = URL.createObjectURL(new Blob([data], { type: 'application/json' })), a = document.createElement('a');
    a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  } };

  /* ---------- Google-Dienste ----------
     Das Konto für Drive und Kalender darf ein anderes sein als das der Anmeldung. Darum läuft die Erlaubnis über eine
     zweite, kurzlebige Anmeldung, die die eigentliche nicht berührt. Sie gilt etwa eine Stunde und nur in diesem Fenster.
     Der Haushalt nutzt stattdessen die Cloudflare-Verbindung aus config.js, damit bleibt die Erlaubnis dauerhaft: Verschlüsselt
     liegt sie unter zugang/, und nur der Worker kann daraus kurze Zugänge machen. Gäste verbinden ihr Drive weiter stündlich. */
  const SERVER = String(window.UZ_SERVER || '').trim().replace(/\/+$/, ''), dauer = () => !!SERVER && rolle === 'haus';
  async function server(weg, daten) {
    let a; try { a = await fetch(SERVER + weg, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() }, body: JSON.stringify(daten) }) } catch { throw fehler('netz') }
    const j = await a.json().catch(() => ({})); if (!a.ok) throw fehler(j.f || 'server-' + a.status); return j;
  }
  const API = 'https://www.googleapis.com/', ORDNER = 'application/vnd.google-apps.folder';
  const fehler = (code, message = '') => Object.assign(new Error(message || code), { code }), warte = ms => new Promise(r => setTimeout(r, ms));
  let zweit = null;
  function verbindung(kennung, rechte) {
    const key = 'uz-' + kennung, sitz = v => { try { return v === undefined ? JSON.parse(sessionStorage.getItem(key)) : v ? sessionStorage.setItem(key, JSON.stringify(v)) : sessionStorage.removeItem(key) } catch { return null } };
    let pass = sitz() || null, fest = null, holt = null;
    const gilt = () => !!pass && pass.bis > Date.now();
    const holen = () => holt ||= (async () => {
      const c = fest.c; try { const j = await server('/token', { c }); if (fest?.c !== c) return; pass = { t: j.t, mail: j.mail, bis: Date.now() + (j.sek - 300) * 1000 }; sitz(pass) }
      catch (e) { if (!['weg', 'ungueltig'].includes(e.code)) throw e; zugangSetzen(kennung, null).catch(() => { }); v.setz(null); throw fehler('neu-verbinden') }
    })().finally(() => holt = null);
    const v = {
      bereit: () => gilt() || !!fest, get mail() { return fest?.mail || pass?.mail || '' },
      /* Dauerhaften Zugang übernehmen oder vergessen */
      setz(z) { if (z?.c === fest?.c) return false; if (fest || (z && pass?.mail !== z.mail)) v.trennen(); fest = z || null; return true },
      /* Nur hier vergessen. Bei Google widerrufen würde auch den Bürozettel abhängen, der dieselbe Freigabe nutzt */
      async loesen() { await zugangSetzen(kennung, null); v.setz(null); v.trennen() },
      beimTrennen: () => { },
      trennen() { pass = null; sitz(null); v.beimTrennen() },
      async verbinden(anderes) {
        if (dauer()) {
          const j = await server('/start', { d: kennung, mail: merk(key + '-mail') || '', anderes: !!anderes });
          try { sessionStorage.setItem('uz-ort', location.hash) } catch { }
          location.assign(j.url); return new Promise(() => { });
        }
        zweit ||= au.initializeAuth(ap.initializeApp(window.UZ_CONFIG, 'google'), { persistence: au.inMemoryPersistence, popupRedirectResolver: au.browserPopupRedirectResolver });
        zweit.languageCode = 'de';
        const p = new au.GoogleAuthProvider(), mail = merk(key + '-mail'); rechte.forEach(q => p.addScope('https://www.googleapis.com/auth/' + q));
        p.setCustomParameters(mail && !anderes ? { login_hint: mail } : { prompt: 'select_account' });
        const e = await au.signInWithPopup(zweit, p), t = au.GoogleAuthProvider.credentialFromResult(e)?.accessToken;
        if (!t) throw fehler('kein-zugriff');
        v.trennen(); pass = { t, mail: e.user.email || '', bis: Date.now() + 55 * 60000 }; sitz(pass); merk(key + '-mail', pass.mail);
        au.signOut(zweit).catch(() => { });
      },
      async ruf(url, o = {}) {
        for (let n = 0; ; n++) {
          if (!gilt()) { if (!fest) throw fehler('neu-verbinden'); await holen(); if (!gilt()) throw fehler('neu-verbinden') }
          let a; try { a = await fetch(url.startsWith('http') ? url : API + url, { ...o, headers: { Authorization: 'Bearer ' + pass.t, ...o.headers } }) } catch { throw fehler('netz') }
          if (a.ok) return a;
          const j = await a.json().catch(() => null), g = JSON.stringify(j?.error || '');
          if (a.status === 401) { v.trennen(); if (fest && n < 1) continue; throw fehler('neu-verbinden') }
          if (/accessNotConfigured|SERVICE_DISABLED/.test(g)) throw fehler('api-aus');
          if (/insufficientPermissions|insufficient authentication scopes|SCOPE_INSUFFICIENT/i.test(g)) { v.trennen(); throw fehler('kein-zugriff') }
          if (/storageQuotaExceeded/.test(g)) throw fehler('voll');
          if (n < 4 && (a.status === 429 || a.status >= 500 || /rateLimitExceeded/i.test(g))) { await warte(800 * 2 ** n); continue }
          throw fehler('google-' + a.status, j?.error?.message);
        }
      }
    };
    return v;
  }

  /* Dauerhafte Zugänge dieses Kontos, verschlüsselt. Sie nützen nur diesem Konto zusammen mit dem Worker */
  let zugang = {}, beiZugang = () => { }, zugangDa; const zugangBereit = new Promise(r => zugangDa = r);
  const zugangSetzen = (d, z) => { if (!dauer()) return Promise.resolve(); const n = { ...zugang }; if (z) n[d] = z; else delete n[d]; zugang = n; return db.doc('zugang/' + user.uid).set(n) };

  /* ---------- Google Drive ---------- */
  const DV = verbindung('drive', ['drive.file']), ruf = DV.ruf, ordner = new Map(); let konten = [];
  DV.beimTrennen = () => ordner.clear();
  const json = d => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
  /* Ordner werden an einem unsichtbaren Kennzeichen erkannt, nicht am Namen: Umbenennen und Verschieben in Drive schadet nicht */
  async function ordnerId([key, name], eltern) {
    if (ordner.has(key)) return ordner.get(key);
    const q = `mimeType='${ORDNER}' and trashed=false and 'me' in owners and appProperties has { key='uz' and value='${key.replace(/[\\']/g, '')}' }`;
    const l = (await (await ruf('drive/v3/files?' + new URLSearchParams({ q, fields: 'files(id)', orderBy: 'createdTime', pageSize: '1' }))).json()).files;
    const id = l?.[0]?.id || (await (await ruf('drive/v3/files?fields=id', json({ name, mimeType: ORDNER, appProperties: { uz: key }, ...(eltern && { parents: [eltern] }) }))).json()).id;
    ordner.set(key, id); return id;
  }
  /* pfad: [[Kennzeichen, Name], ...] unterhalb von „Urlaubszettel“ */
  async function hochladen(datei, { name, pfad: weg, an = [] }) {
    const los = async () => {
      let e = null; for (const o of [['wurzel', 'Urlaubszettel'], ...weg]) e = await ordnerId(o, e);
      const art = datei.type || 'application/pdf';
      const a = await ruf('upload/drive/v3/files?uploadType=resumable&fields=id', { ...json({ name, parents: [e] }), headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': art } });
      const ziel = a.headers.get('Location'); if (!ziel) throw fehler('drive-ziel');
      return (await (await ruf(ziel, { method: 'PUT', headers: { 'Content-Type': art }, body: datei })).json()).id;
    };
    let id; try { id = await los() } catch (e) { if (e.code !== 'google-404') throw e; ordner.clear(); id = await los() }
    const f = { id, name, von: DV.mail, fuer: [] }; f.fuer = await teilen(f, an); return f;
  }
  /* Für alle freigeben, die sich in der App angemeldet haben. Ergebnis: wer die Datei öffnen kann */
  async function teilen(f, an = []) {
    const da = [...(f.fuer || [])];
    for (const m of new Set([...konten, ...an])) if (m !== f.von && !da.includes(m)) try { await ruf(`drive/v3/files/${encodeURIComponent(f.id)}/permissions?sendNotificationEmail=false`, json({ type: 'user', role: 'reader', emailAddress: m })); da.push(m) } catch { }
    return da;
  }
  const fehlt = f => f.von && DV.bereit() && f.von === DV.mail && konten.some(m => m !== f.von && !f.fuer?.includes(m));
  const drive = {
    bereit: DV.bereit, verbinden: DV.verbinden, trennen: DV.trennen, loesen: DV.loesen, get dauer() { return dauer() }, teilen, fehlt, upload: hochladen, get mail() { return DV.mail },
    /* In den Papierkorb, nicht endgültig */
    delete: id => ruf('drive/v3/files/' + encodeURIComponent(id), { ...json({ trashed: true }), method: 'PATCH' }),
    link: id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view` + (user?.email ? '?authuser=' + encodeURIComponent(user.email) : '')
  };
  /* ---------- Google Kalender ----------
     Die App erkennt ihre Termine an einem unsichtbaren Kennzeichen und fasst nur diese an. */
  const KV = verbindung('kalender', ['calendar.events', 'calendar.calendarlist.readonly']), ort = (k, e) => `calendar/v3/calendars/${encodeURIComponent(k)}/events${e ? '/' + e : ''}`;
  const kalender = {
    bereit: () => dauer() && KV.bereit(), get geht() { return dauer() }, verbinden: KV.verbinden, loesen: KV.loesen, get mail() { return KV.mail },
    liste: async () => ((await (await KV.ruf('calendar/v3/users/me/calendarList?minAccessRole=writer&maxResults=250')).json()).items || []).map(k => ({ id: k.id, name: k.summaryOverride || k.summary || k.id })),
    /* Einen Kalender auf den Stand der App bringen. soll: [{ key, termin, halt }]. halt: bestehenden Termin stehen lassen, keinen neuen anlegen. Vergangenes bleibt stehen */
    async abgleich(k, soll) {
      const ist = new Map(), von = new Date(); von.setHours(0, 0, 0, 0);
      const h16 = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].slice(0, 20).map(b => b.toString(16).padStart(2, '0')).join('');
      for (let seite = ''; seite !== null;) {
        const j = await (await KV.ruf(ort(k) + '?' + new URLSearchParams({ privateExtendedProperty: 'uz=reise', timeMin: von.toISOString(), singleEvents: 'true', maxResults: '2500', fields: 'nextPageToken,items(id,extendedProperties)', ...(seite && { pageToken: seite }) }))).json();
        for (const e of j.items || []) ist.set(e.id, e.extendedProperties?.private?.h); seite = j.nextPageToken || null;
      }
      let n = 0;
      for (const { key, termin, halt } of soll) {
        const id = 'ur' + await h16(key), h = await h16(JSON.stringify(termin)), da = ist.has(id), gleich = da && ist.get(id) === h; ist.delete(id); if (gleich || halt) continue;
        const t = { ...termin, status: 'confirmed', extendedProperties: { private: { uz: 'reise', h } } }, neu = () => KV.ruf(ort(k, id), { ...json(t), method: 'PUT' });
        if (da) await neu(); else try { await KV.ruf(ort(k), json({ ...t, id })) } catch (e) { if (e.code !== 'google-409') throw e; await neu() }
        n++;
      }
      for (const id of ist.keys()) { try { await KV.ruf(ort(k, id), { method: 'DELETE' }) } catch (e) { if (!/google-4(04|10)/.test(e.code)) throw e } n++ }
      return n;
    }
  };
  da.then(() => { if (dauer()) db.doc('zugang/' + user.uid).onSnapshot(s => {
    zugang = s.exists ? s.data() : {}; const neu = [DV.setz(zugang.drive), KV.setz(zugang.kalender)].some(Boolean);
    if (!s.metadata.fromCache) zugangDa(); if (neu) beiZugang();
  }, () => { }) });
  /* Ergebnis der Rückkehr: null, { d } oder { d, f } */
  const rueckkehr = !rueck ? Promise.resolve(null) : da.then(() => { try { sessionStorage.removeItem('uz-rueck'); sessionStorage.removeItem('uz-ort') } catch { } return dauer() ? zugangBereit : null }).then(async () => {
    const { d, c, mail, f } = rueck; if (f || !c || !dauer()) return { d, f: f || 'google' };
    try { const j = await server('/token', { c }); if (j.d !== d) throw fehler('ungueltig'); await zugangSetzen(d, { c, mail }); (d === 'drive' ? DV : KV).setz({ c, mail }); merk('uz-' + d + '-mail', mail); return { d } } catch (e) { return { d, f: e.code || 'google' } }
  });
  /* Wer die App nutzen darf, trägt sich hier selbst ein, damit Anhänge für alle freigegeben werden können */
  da.then(() => { if (rolle !== 'haus') return; let da = false; db.collection('konten').onSnapshot(s => {
    konten = [...new Set(s.docs.map(d => String(d.data().mail || '')).filter(Boolean))];
    if (!da && !s.metadata.fromCache && user?.email) { da = true; if (!konten.includes(user.email)) db.doc('konten/' + user.uid).set({ mail: user.email }).catch(() => { }) }
  }, () => { }) });

  /* ---------- Abmelden und Installieren ---------- */
  async function abmelden() {
    gesperrt = true; DV.trennen(); KV.trennen(); await au.signOut(auth);
    try { await fs.terminate(store); await fs.clearIndexedDbPersistence(store) } catch { }
    location.reload();
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });

  document.body.append(box); tor('Einen Moment …'); start();
  return {
    use: async n => { if (n === 'db') { await da; return db } return n === 'downloads' ? downloads : null },
    karten: true, drive, kalender, rueckkehr, set beiZugang(f) { beiZugang = f }, get frisch() { return reisenFrisch && [...reisen.keys()].every(r => punkteFrisch.has(r)) }, bilder, einladen, get gast() { return rolle === 'gast' }, get meldung() { return meldung }, abmelden, get mail() { return user?.email || '' }, get installierbar() { return !!install },
    installieren: async () => { const i = install; install = null; await i?.prompt() }
  };
})();
