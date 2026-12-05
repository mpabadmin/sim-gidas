'use strict';
// ───────── Pulse pultas: pasiruošimas (aplinka → scenarijus → pradėti), eiga (Pacientas · Gydymas · Įvykiai · Ataskaita),
// apatiniai lapai parametrams, atšaukimas, laikymas patvirtinimui, monitoriaus gydymo juosta ir komandos meniu ─────────
const PUI = (() => {
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const T = s => PULSE.mmss(s);
  const LS = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const LSs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const num = x => String(x).replace('.', ',');
  // paieška: be diakritikų, žodžio pradžia, trumpinant galūnes (kalcis → kalci…), sinonimai
  const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/₂/g, '2');
  const SYN = { o2: 'deguonis', deguonis: 'o2', kpr: 'gaivinimas paspaudimai', cpr: 'kpr', tq: 'turniketas', ndc: 'adatine dekompresija', txa: 'traneksamo', abx: 'antibiotikas' };
  function match(text, q) {
    const W = norm(text).split(/[^a-z0-9]+/).filter(Boolean);
    return norm(q).split(/\s+/).filter(Boolean).every(t => { const st = t.length >= 6 ? t.slice(0, -2) : t.length >= 5 ? t.slice(0, -1) : t; const alt = SYN[t] ? norm(SYN[t]).split(' ') : []; return W.some(w => w.indexOf(st) === 0) || alt.some(a => W.some(w => w.indexOf(a) === 0)); });
  }
  const RUN = ['run', 'pause', 'load', 'conn'];
  // pasiruošimo juodraštis (instruktoriaus telefone)
  let SU = Object.assign({ set: 'medevac', mech: 'gswt', inj: null, pat: { state: 'Soldier@0s.json', name: '', age: 25, kg: 80, allergy: '', sex: 'M' }, ff: 0, scen: '', mode: 'chain', out: 'typ', auto: true, team2: false, eng: 'local', step: 1 }, LS('sim-pu-su', {}));
  if (SU.scen && !PSCEN.get(SU.scen)) SU.scen = ''; if (SU.scen && SU.eng === 'manual') SU.eng = 'local'; if (!SU.pat.sex) SU.pat.sex = 'M'; if (['manual', 'local', 'pulse'].indexOf(SU.eng) < 0) SU.eng = 'local';
  let LOCAL = SU.eng !== 'pulse', Q = '', seenR1 = LS('sim-pu-r1', ''), seenH = LS('sim-pu-h', '');
  const saveSU = () => LSs('sim-pu-su', SU);
  const mechBy = k => PCAT.MECH.find(m => m[0] === k) || PCAT.MECH[0];
  if (!SU.inj) SU.inj = mechBy(SU.mech)[3].map(j => Object.assign({}, j));
  const nuid = () => 'u' + Math.random().toString(36).slice(2, 8);
  SU.inj.forEach(j => { if (!j.uid) j.uid = nuid(); });
  if (!SU.pre || typeof SU.pre !== 'object') SU.pre = {};
  let view = LS('sim-pu-view', 'pt'), cmOpen = false, sheet = null, rerender = () => {}, lastP = null, PR = null, REC = [];

  // ── pagalbinės ──
  const supK = a => ({ hem_stop: 'hem', inf_stop: 'inf', o2_off: 'o2', intub: 'intub' })[a.k] || a.k;
  const sup = (P, acts) => !P || !P.sup || !P.sup.length || (acts || []).every(a => P.sup.indexOf(supK(a)) >= 0 || (a.k === 'arrest' && P.sup.indexOf('arrest') >= 0));
const apxB = (key, full) => { const t = LOCAL ? '' : PCAT.apx(key); return t ? (full ? `<small class="apxt">≈ ${E(t)}</small>` : `<span class="apx" title="${E(t)}">≈</span>`) : ''; };
  const btn = (k, x, label, cls, extra) => `<button class="${cls || 'pxb'}" data-act="px" data-k="${k}"${x != null ? ` data-x="${E(x)}"` : ''}${extra || ''}>${label}</button>`;
  const stTxt = { off: 'nevyksta', conn: 'jungiamasi…', load: 'ruošiamas modelis…', run: 'vyksta', pause: 'pauzė', dead: 'pacientas mirė', err: 'klaida' };
  // laukiama vykdymo (atšaukimo lange) – mygtukas pažymimas, kad nebūtų paspausta dukart
  const pend = (P, n) => { const q = (P.q || []).find(x => x.n === n); return q ? q.left : null; };
  const pendS = l => `<small class="pxpend">⏳ vykdoma po ${l} s – atšaukti apačioje</small>`;
  const logB = '<span class="apxl"><span class="apx">≈</span> tik žurnale</span>';
  function bleedLoss(P) { const s = P.sc; return s && P.v && P.v.bv && s.bv0 ? s.bv0 - P.v.bv : 0; }

  // ── apžiūros radiniai (apytiksliai iš rodiklių ir sužalojimų) ──
  function findings(P) {
    const v = P.v || {}, sc = P.sc || { inj: [] }, act = j => PCAT.BAD.indexOf(j.state) >= 0, inj = k => sc.inj.filter(j => j.k === k);
    const arrest = sc.arrest || (v.hr != null && v.hr < 20);
    const tbi = Math.max(0, ...inj('tbi').map(j => j.sev)), aw = inj('aw').find(j => j.state !== 'secured'), br = inj('bronch')[0];
    const recentOp = sc.log && sc.log.some(l => /Morfinas|Fentanilis/.test(l.n) && (P.simt - l.t) < 1800);
    const F = [];
    F.push(['Radialinis pulsas', arrest || v.sys < 50 ? 'nėra (miego arterijoje – ' + (arrest ? 'nėra' : 'silpnas') + ')' : v.sys < 80 ? 'nečiuopiamas, miego a. čiuopiamas' : v.sys < 90 ? 'silpnas' + (v.hr > 110 ? ', dažnas' : '') : 'čiuopiamas' + (v.hr > 120 ? ', dažnas' : ''), arrest || v.sys < 80]);
    const avpu = arrest ? 'U – nereaguoja' : (v.spo2 < 75 || v.sys < 60 || tbi >= 0.9) ? 'P – reaguoja tik į skausmą' : (tbi >= 0.5 || v.spo2 < 85 || v.sys < 75) ? 'V – reaguoja į balsą, sutrikęs' : 'A – sąmoningas';
    F.push(['Sąmonė (AVPU)', avpu, avpu[0] !== 'A']);
    F.push(['Vyzdžiai', arrest ? 'platūs, nereaguoja' : tbi >= 0.75 ? 'anizokorija – vienas vyzdys platesnis, vangiai reaguoja' : recentOp ? 'siauri' : 'vienodi, reaguoja', arrest || tbi >= 0.75]);
    const chest = [];
    ['R', 'L'].forEach(sd => {
      const J = sc.inj.filter(j => (j.k === 'ptx' || j.k === 'optx' || j.k === 'htx') && j.side === sd && j.state !== 'drained'); if (!J.length) return;
      const ten = J.some(j => j.k !== 'htx' && act(j)), htx = J.some(j => j.k === 'htx');
      chest.push((sd === 'R' ? 'dešinėje' : 'kairėje') + (ten ? ' nesigirdi' : ' susilpnėjęs') + (htx ? ', duslus perkusijoje' : ''));
    });
    if (aw && act(aw)) chest.push('stridoras / gargimas');
    if (br) chest.push('švokštimas');
    if (v.rr != null && v.rr < 8) chest.push('retas, paviršinis');
    F.push(['Kvėpavimas', chest.length ? chest.join('; ') : 'girdimas abipus, lygus', chest.length > 0]);
    const tension = sc.inj.some(j => (j.k === 'ptx' || j.k === 'optx') && act(j) && j.sev >= 0.5) || sc.inj.some(j => j.k === 'tam' && j.state !== 'drained');
    F.push(['Kaklo venos', tension && v.sys > 50 ? 'išsipūtusios' : 'neišsipūtusios', tension]);
    const burn = inj('burn')[0], shock = v.sys < 90 || (v.hr > 120 && v.sys < 100);
    F.push(['Oda', (v.spo2 != null && v.spo2 < 85 ? 'cianozė; ' : '') + (shock ? 'blyški, šalta, drėgna; KPL > 2 s' : 'šilta, rausva; KPL < 2 s') + (burn ? '; nudegimai ' + Math.round(burn.sev * 100) + ' %' : ''), shock]);
    if (sc.log && sc.log.some(l => l.code === 'efast')) {
      const E2 = [];
      ['R', 'L'].forEach(sd => { if (sc.inj.some(j => j.k === 'htx' && j.side === sd && j.state !== 'drained')) E2.push('skystis ' + (sd === 'R' ? 'dešinėje' : 'kairėje') + ' pleuroje'); if (sc.inj.some(j => (j.k === 'ptx' || j.k === 'optx') && j.side === sd && PCAT.BAD.indexOf(j.state) >= 0)) E2.push((sd === 'R' ? 'dešinėje' : 'kairėje') + ' nėra pleuros slydimo'); });
      E2.push(sc.inj.some(j => j.k === 'tam' && j.state !== 'drained') ? 'skystis perikarde' : 'perikardas – be skysčio');
      E2.push(sc.inj.some(j => j.k === 'bleed' && (PCAT.locBy(j.loc) || [])[2] === 'torso') ? 'laisvas skystis pilve' : 'pilvas – be skysčio');
      F.push(['e-FAST', E2.join('; '), E2.some(x => !/be skysčio/.test(x))]);
    }
    return F;
  }

  function prebrief() {
    const m = mechBy(SU.mech), S = PCAT.SETTINGS[SU.set];
    const I = SU.inj.map(j => PCAT.injName(j).name.toLowerCase()).join('; ') || 'nenustatyta';
    return `${S.n === 'MEDEVAC' ? 'Priimate sužeistąjį evakuacijai' : 'Į Role 1 punktą atvežamas sužeistasis'}${SU.ff ? ' praėjus ' + SU.ff / 60 + ' min nuo sužeidimo' : ''}. ` +
      `MIST: M – ${m[1]}; I – ${I}; S – matysite monitoriuje; T – ${SU.ff ? 'suteikta nebuvo (patikrinkite!)' : 'dar nesuteikta'}. ` +
      `Priemonės ir vaistai – pagal ${S.src} gidą${S.n === 'MEDEVAC' ? '; kraujo – ' + S.blood + ' vnt., deguonis – balionas' : ''}. Veiksmus, kurių modelis neskaičiuoja (pvz. TXA, antibiotikai), sakykite garsiai – jie žymimi žurnale.`;
  }

  // ── ikonos (linijinės, 24×24, spalva – currentColor) ──
  const ICP = {
    heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z|M3.2 12h6.3l.5-1 2 4.5 2-7 1.5 3.5h5.3',
    band: 'M18 6H6a4 4 0 0 0-4 4v4a4 4 0 0 0 4 4h12a4 4 0 0 0 4-4v-4a4 4 0 0 0-4-4Z|M10 10h.01M14 14h.01M10 14h.01M14 10h.01',
    syr: 'm18 2 4 4|m17 7 3-3|M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5|m9 11 4 4|m5 19-3 3|m14 4 6 6',
    zap: 'M4 14a1 1 0 0 1-.8-1.6l9.9-10.2a.5.5 0 0 1 .9.5l-1.9 6A1 1 0 0 0 13 10h7a1 1 0 0 1 .8 1.6l-9.9 10.2a.5.5 0 0 1-.9-.5l1.9-6A1 1 0 0 0 11 14z',
    clip: 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z|M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2|M9 12h6M9 16h6',
    wave: 'M22 12h-2.5a2 2 0 0 0-1.9 1.5l-2.4 8.3a.25.25 0 0 1-.5 0L9.2 2.2a.25.25 0 0 0-.5 0L6.4 10.5A2 2 0 0 1 4.5 12H2',
    drop: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5S12.5 5.5 12 3c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7z',
    wind: 'M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2|M9.6 4.6A2 2 0 1 1 11 8H2|M12.6 19.4A2 2 0 1 0 14 16H2',
    therm: 'M14 4v10.5a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z',
    stop: 'M6 6h12v12H6z', play: 'M7 4v16l13-8z', pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
    heli: 'M3 4h18|M12 4v4|M6 12a6 4 0 0 1 6-4h3a4 4 0 0 1 4 4v1a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2Z|M8 19h12|M10 15v4M16 15v4|M3 10l3 2',
    tent: 'M3 21h18|M5 21V9l7-6 7 6v12|M12 10v6M9 13h6',
    user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2|M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
    hand: 'M18 11V6a2 2 0 0 0-4 0|M14 10V4a2 2 0 0 0-4 0v2|M10 10.5V6a2 2 0 0 0-4 0v8|M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15',
    phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z|M12 18h.01',
    cloud: 'M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z',
    lung: 'M6.1 4.5C4 4.5 2 8.6 2 13.5c0 3 1 5 3 5.5 2.4.6 4-1 4-4V7c0-1.5-1.5-2.5-2.9-2.5Z|M17.9 4.5C20 4.5 22 8.6 22 13.5c0 3-1 5-3 5.5-2.4.6-4-1-4-4V7c0-1.5 1.5-2.5 2.9-2.5Z|M12 3v7l-3 2M12 10l3 2',
    brain: 'M12 5a3 3 0 1 0-6 .1 4 4 0 0 0-2.5 5.8 4 4 0 0 0 .6 6.6A4 4 0 1 0 12 18Z|M12 5a3 3 0 1 1 6 .1 4 4 0 0 1 2.5 5.8 4 4 0 0 1-.6 6.6A4 4 0 1 1 12 18Z|M12 5v13',
    flame: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2.4 1.6 1.4 2.7 2.5 2.7Z',
    mouth: 'M4 12a8 5 0 0 0 16 0|M4 12a8 3 0 0 1 16 0|M12 3v3M12 18v3',
    bolt: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z', check: 'M20 6 9 17l-5-5', x: 'M18 6 6 18M6 6l12 12',
    back: 'm15 18-6-6 6-6', next: 'm9 18 6-6-6-6', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z|m21 21-4.3-4.3',
    clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z|M12 7v5l3 2', tq: 'M3 10h18v4H3z|M8 10V6h3v4|M12 14v4',
    pill: 'M10.5 20.5 3.5 13.5a5 5 0 0 1 7-7l7 7a5 5 0 0 1-7 7Z|m8.5 8.5 7 7',
    needle: 'M3 21l8-8|M9 11l4 4|M11 9l4 4 6-6-4-4z', drain: 'M4 4c4 0 6 3 6 7s2 7 6 7h4|M18 15l3 3-3 3', mask: 'M7 9a5 5 0 0 1 10 0v4a5 5 0 0 1-10 0z|M12 18v3|M9 21h6|M5 10H3M21 10h-2',
    bvm: 'M3 8a4 4 0 0 1 8 0v8a4 4 0 0 1-8 0z|M11 12h4|M15 9h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-4z', blanket: 'M3 8c3-2 6 2 9 0s6-2 9 0v10c-3-2-6 2-9 0s-6-2-9 0z',
    seal: 'M5 5h14v14H5z|M10 10h4v4h-4z', cric: 'M3 21 14 10|M14 10l3-7 4 4-7 3', npa: 'M8 3c4 0 6 4 6 9s2 9 6 9|M5 3h6', tube2: 'M7 3v10a5 5 0 0 0 10 0|M5 3h4|M15 13h4', bed: 'M2 4v16|M2 8h18a2 2 0 0 1 2 2v10|M2 17h20|M6 8v9', ok: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z|m8 12 3 3 5-6'
  };
  const ic = (k, cls) => `<svg class="pxic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${(ICP[k] || ICP.plus).split('|').map(d => `<path d="${d}"/>`).join('')}</svg>`;
  // monitoriaus jutikliai (būsena – iš monitoriaus; nežinoma = prijungtas)
  const SENS = [['ecg', 'EKG', 'EKG elektrodai'], ['spo2', 'SpO₂', 'SpO₂ jutiklis'], ['nibp', 'AKS', 'AKS manžetė'], ['temp', 'T', 'Termometras']];
  const prb = () => PR || (typeof SIM !== 'undefined' && SIM.state ? SIM.state().probe : null) || {};
  const sOn = k => prb()[k] !== 0 && prb()[k] !== false;
  const SCIC = { lusis: 'drop', erelis: 'lung', sernas: 'flame', stumbras: 'brain', vilkas: 'zap' };
  const INJIC = { bleed: 'drop', ptx: 'lung', optx: 'lung', htx: 'lung', aw: 'mouth', tbi: 'brain', tam: 'heart', burn: 'flame', bronch: 'wind', pain: 'bolt' };
  // procedūrų ir priešistorės ikonos
  const PIC = { tq: 'tq', jtq: 'tq', tqre: 'tq', pack: 'band', pdress: 'band', tqconv: 'band', pos: 'user', npa: 'npa', suct: 'wind', sga: 'mouth', cric: 'cric', ett: 'tube2', occl: 'seal', seal: 'seal', burp: 'seal', ndc: 'needle', fthor: 'cric', tube: 'drain',
    o2: 'mask', o2off: 'mask', bvm: 'bvm', vent: 'bvm', bvmoff: 'bvm', pcd: 'needle', hpmk: 'blanket', warm: 'flame', cwmp: 'pill', abxpo: 'pill', txa: 'syr', ket: 'syr', blood: 'drop', ca: 'syr', cro: 'syr', occlu: 'seal', tamx: 'heart', probes: 'wave' };
  const INJS = { bleed: 'Kraujavimas', ptx: 'Įtampos PTX', optx: 'Atviras PTX', htx: 'Hemotoraksas', aw: 'Kv. takai', tbi: 'Galvos trauma', tam: 'Tamponada', burn: 'Nudegimai', bronch: 'Bronchų spazmas', pain: 'Skausmas' };
  const where = j => j.loc ? ((PCAT.locBy(j.loc) || [0, ''])[1]).replace(/ \(.*\)/, '') : j.side ? (j.side === 'R' ? 'Dešinė' : 'Kairė') + ' pusė' : '';
  const ENGN = { manual: ['hand', 'Rankinis', 'rodiklius keičiate patys'], local: ['phone', 'Telefono modelis ≈', 'automatiškai, be interneto'], pulse: ['cloud', 'Pulse simuliatorius', 'žmogaus fiziologijos modelis serveryje'] };

  // ── pasiruošimas: vedlys (vieta → pacientas → sužalojimai → dinamika) ──
  const pulseState = () => SU.pat.sex === 'F' ? 'StandardFemale@0s.json' : SU.pat.kg < 60 ? 'Underweight@0s.json' : SU.pat.kg > 100 ? 'Overweight@0s.json' : SU.pat.age <= 35 ? 'Soldier@0s.json' : 'StandardMale@0s.json';
  const keyed = () => SU.inj.map((j, i) => Object.assign({}, j, { key: 'w' + i }));
  // pradinių rodiklių prognozė atvykus (sužalojimai + pagalba iki atvykimo) – tuo pačiu telefono modeliu
  function preview() {
    try {
      const E0 = PLOCAL._fresh(SU.pat.kg || 80, 36.6, SU.pat.sex, SU.pat.age), set = SU.set;
      const inj = keyed().map(j => Object.assign(j, { state: j.k === 'bleed' ? 'bleeding' : 'active' }));
      inj.forEach(j => { const a = PCAT.injAct(j); if (a) PLOCAL._apply(E0, a); });
      let t = 0;
      PCAT.preOps(inj, SU.pre, SU.ff, set).forEach(p => {
        if (p.t > t) { PLOCAL._advance(E0, p.t - t); t = p.t; }
        p.ops.forEach(o => {
          if (o.card) { const j = inj.find(x => x.key === o.card), A = j && PCAT.cardActions(j, set).find(a => a[0] === o.a); if (A) { (A[3] || []).forEach(a => PLOCAL._apply(E0, a)); if (A[2]) j.state = A[2]; } }
          else if (o.tx) PLOCAL._apply(E0, { k: 'tx', id: o.tx });
          else if (o.drug) PLOCAL._apply(E0, { k: 'drug', id: o.drug, mg: o.unit === 'mcg' ? o.dose / 1000 : o.unit === 'g' ? o.dose * 1000 : +o.dose });
          else if (o.fluid) PLOCAL._apply(E0, { k: 'inf', cmp: o.fluid, ml: o.ml, rate: o.rate });
        });
      });
      if (SU.ff > t) PLOCAL._advance(E0, SU.ff - t);
      return PLOCAL._vitals(E0);
    } catch (e) { return null; }
  }
  const prevHtml = (v, lbl) => v ? `<div class="pxprev"><small>${ic('heart')} ${lbl}</small><div><span>ŠSD <b>${v.hr}</b></span><span>AKS <b>${v.sys}/${v.dia}</b></span><span>SpO₂ <b>${v.spo2}</b></span><span>KD <b>${v.rr}</b></span><span>Netekta <b>${num(Math.round(v.lost / 100) / 10)} l</b></span></div></div>` : '';
  // prognozė atvykus: be pulso / mirtis arba beveik – raudonas įspėjimas, PRADĖTI tik patvirtinus
  const progBad = v => !v ? '' : v.hr === 0 || v.sys <= 20 ? 'dead' : v.sys < 50 ? 'near' : '';
  const progWarn = v => { const b = progBad(v); return b ? `<div class="mira p2 pxwarn pxprogw">⚠ ${b === 'dead' ? 'Prognozė: pacientas atvyks <b>be pulso</b> (ŠSD ' + v.hr + ', AKS ' + v.sys + '/' + v.dia + ') – scenarijus prasidėtų jau sustojus širdžiai.' : 'Prognozė: pacientas atvyks <b>beveik be pulso</b> (AKS ' + v.sys + '/' + v.dia + ') – širdis gali sustoti vos pradėjus.'} Pažymėkite turniketą ar kitą pagalbą iki atvykimo, sumažinkite sunkumą arba sutrumpinkite laiką nuo sužeidimo.</div>` : ''; };
  const injDef = k => { const t = PCAT.injBy(k), S0 = t.sevs || PCAT.SEV, j = { k, sev: S0[Math.min(2, S0.length - 1)][2], uid: nuid() }; if (t.pick.indexOf('loc') >= 0) j.loc = 'RightLeg'; if (t.pick.indexOf('side') >= 0) j.side = 'R'; return j; };
  const preClean = () => { const ids = SU.inj.map(j => j.uid); Object.keys(SU.pre).forEach(k => { const u = k.split(':')[0]; if (u !== 'g' && ids.indexOf(u) < 0) delete SU.pre[k]; }); };
  function preRow(key, a, ffm) {
    const on = SU.pre[key] != null, v = on ? Math.min(ffm, SU.pre[key]) : 0;
    return `<div class="pxpr${on ? ' on' : ''}"><button class="pxprb" data-act="px" data-k="pre-t" data-x="${key}" aria-pressed="${on}">${ic(on ? 'check' : PIC[a[0]] || 'plus')}<span><b>${E(a[1])}</b><small>${a[2]}</small></span></button>` +
      (on ? `<div class="pxprt">${ic('clock')}<input class="pxsl" type="range" min="0" max="${ffm}" step="1" value="${v}" data-su="pre" data-pk="${key}" aria-label="Kada atlikta, min nuo sužeidimo"><b id="sl-pre-${key}">${v} min</b></div>` : '') + '</div>';
  }
  const SEVML = { l: 15, m: 40, s: 100, x: 250 };
  function wizardHtml(P, local) {
    const st = SU.step || 1, S = PCAT.SETTINGS;
    const steps = [['tent', 'Vieta', 'Vieta'], ['user', 'Pacientas', 'Pacient.'], ['drop', 'Sužalojimai', 'Sužal.'], ['band', 'Iki atvykimo', 'Iki atv.'], ['wave', 'Dinamika', 'Dinam.']], NST = steps.length;
    const SC0 = SU.scen ? PSCEN.get(SU.scen) : null;
    let h = '<div class="pxw pxwiz"><div class="pxsteps2">' + steps.map((x, i) => `<button class="${st === i + 1 ? 'on' : st > i + 1 ? 'done' : ''}" data-act="px" data-k="wz" data-x="${i + 1}" aria-label="${x[1]}"${SC0 && i > 0 && i < 4 ? ' disabled title="Nustatyta scenarijuje"' : ''}>${ic(x[0])}<small class="wl">${x[1]}</small><small class="ws" aria-hidden="true">${x[2]}</small></button>`).join('') + '</div>';
    if (st === 1) {
      h += '<h2 class="pxq2">Kur vyksta?</h2><div class="pxbig2">' +
        [['medevac', 'heli', 'MEDEVAC', 'MARCH gidas · transportas'], ['role1', 'tent', 'Role 1', 'Role 1 gidas · medicinos punktas']].map(o => `<button class="pxbigc${!SC0 && SU.set === o[0] ? ' on' : ''}" data-act="px" data-k="wz-set" data-x="${o[0]}">${ic(o[1], 'xl')}<b>${o[2]}</b><small>${o[3]}</small></button>`).join('') + '</div>';
      h += `<p class="pxlbl">${ic('heli')} Paruošti scenarijai: MEDEVAC → Role 1</p><div class="pxscl">` + PSCEN.LIST.map(o => `<button class="pxrow pxscn${SU.scen === o.id ? ' on' : ''}" data-act="px" data-k="su-scen" data-x="${o.id}" aria-pressed="${SU.scen === o.id}">${ic(SCIC[o.id] || 'heart')}<span><b>${E(o.n)}</b><small>${E(o.d)}</small></span></button>`).join('') + '</div>';
      if (SC0) {
        const MD = [['chain', 'Visa grandinė', 'MEDEVAC ' + PSCEN.mm(SC0.start.medevac) + ' → MIST → Role 1 → ATMISTER'], ['medevac', 'Tik MEDEVAC', 'baigiasi nusileidimu ir MIST'], ['role1', 'Tik Role 1', 'atvežamas ' + PSCEN.mm(SC0.role1At) + ' – MEDEVAC dalis atkartojama pagal pasirinktą baigtį']];
        h += `<div class="pxscd"><p class="pxlbl">Pradžia</p>` + MD.map(o => `<button class="pxrow${SU.mode === o[0] ? ' on' : ''}" data-act="px" data-k="su-mode" data-x="${o[0]}" aria-pressed="${SU.mode === o[0]}"><span><b>${E(o[1])}</b><small>${E(o[2])}</small></span></button>`).join('') +
          (SU.mode === 'role1' ? '<div class="pxo2q">' + Object.keys(SC0.out).map(k => `<button class="chip pxch${SU.out === k ? ' on' : ''}" data-act="px" data-k="su-out" data-x="${k}">${E(SC0.out[k].n)}</button>`).join('') + `</div><p class="muted pxc">${E((SC0.out[SU.out] || SC0.out.typ).d)}</p>` : '') +
          `<button class="pxrow" data-act="px" data-k="su-auto" aria-pressed="${!!SU.auto}"><span><b>Planuoti įvykiai automatiškai</b><small>${SU.auto ? 'Įvyks patys (pvz. atsilaisvinęs turniketas, užsilenkęs kateteris, triukšmas)' : 'Sukelsite patys skiltyje „Įvykiai“'}</small></span><i>${SU.auto ? 'Taip' : 'Ne'}</i></button>` +
          (SU.mode === 'chain' ? `<button class="pxrow" data-act="px" data-k="su-team2" aria-pressed="${!!SU.team2}"><span><b>Role 1 – kita komanda</b><small>${SU.team2 ? 'Perdavus keičiasi komanda; vertinama atskirai' : 'Ta pati komanda tęsia'}</small></span><i>${SU.team2 ? 'Taip' : 'Ne'}</i></button>` : '') +
          `<p class="pxlbl">Įžanga komandai (perskaitykite)</p><p class="pxbrief">${E(SU.mode === 'role1' ? SC0.brief1 || SC0.brief : SC0.brief)}</p>` +
          `<details class="pxinote"><summary>Tik instruktoriui: sužalojimai ir planuoti įvykiai</summary><ul>` + SC0.inj.filter(j => j.lbl).map(j => `<li><b>${E(j.lbl)}</b>${j.note ? ' – ' + E(j.note) : ''}</li>`).join('') + '</ul><ul>' +
          SC0.ev.filter(e => !e.hide && !e.quiet).map(e => `<li>${e.at != null ? (e.ph === 'role1' ? 'Role 1 +' + Math.round(e.at / 60) + ' min' : PSCEN.mm(e.at)) : 'pagal sąlygą'} – ${E(e.n)}</li>`).join('') + '</ul></details></div>';
      }
    } else if (st === 2) {
      const p = SU.pat;
      h += '<h2 class="pxq2">Pacientas</h2><div class="pxseg pxsex">' + [['M', '♂ Vyras'], ['F', '♀ Moteris']].map(o => `<button class="pxsg${p.sex === o[0] ? ' on' : ''}" data-act="px" data-k="wz-sex" data-x="${o[0]}"><b>${o[1]}</b></button>`).join('') + '</div>' +
        slider('age', 'Amžius', p.age, 18, 70, 1, ' m.') + slider('kg', 'Svoris', p.kg, 45, 130, 1, ' kg') +
        `<p class="muted pxc">${ic('drop')} Kraujo tūris ≈ <b id="sl-bv">${num(Math.round((p.sex === 'F' ? 65 : 70) * p.kg / 100) / 10)}</b> l</p>`;
    } else if (st === 3) {
      h += '<h2 class="pxq2">Sužalojimai</h2>' +
        `<button class="pxrow pxhealthy${!SU.inj.length ? ' on' : ''}" data-act="px" data-k="wz-healthy">${ic('ok')}<span><b>Sveikas</b><small>be sužalojimų – pridėsite eigos metu</small></span></button>` +
        '<div class="pxinjg">' + PCAT.INJ.map(t => { const c = SU.inj.filter(j => j.k === t.k).length; return `<button class="pxinjb${c ? ' on' : ''}" data-act="px" data-k="wz-inj" data-x="${t.k}" aria-pressed="${c ? 'true' : 'false'}">${c > 1 ? `<i class="pxcnt">${c}</i>` : ''}${ic(INJIC[t.k] || 'plus')}<small>${E(INJS[t.k] || t.n)}</small></button>`; }).join('') + '</div>' +
        (SU.inj.length ? '<div class="pxinj">' + SU.inj.map((j, i) => { const n = PCAT.injName(j), sk = ((PCAT.injBy(j.k) || {}).sevs || PCAT.SEV).find(x => Math.abs(x[2] - j.sev) < 1e-6), ml = j.k === 'bleed' && sk ? SEVML[sk[0]] : null; return `<div class="pxij"><button class="pxije" data-act="px" data-k="su-edit" data-x="${i}">${ic(INJIC[j.k] || 'plus')}<span>${E(n.name)}${n.sev ? ` <small>${E(n.sev)}${ml ? ' · ~' + ml + ' ml/min' : ''} · keisti ›</small>` : ''}</span></button><button class="pxx" data-act="px" data-k="su-del" data-x="${i}" aria-label="Pašalinti">${ic('x')}</button></div>`; }).join('') + btn('sh-inj', 'setup', ic('plus') + ' Dar vienas', 'pxb sm wide') + '</div>' : '') +
        slider('ff', 'Laikas nuo sužeidimo', Math.round((SU.ff || 0) / 60), 0, 60, 1, ' min');
      const pv = preview(); h += prevHtml(pv, 'Rodikliai atvykus (prognozė)') + progWarn(pv);
    } else if (st === 4) {
      const lv = PCAT.LVLS[SU.set] || ['CLS'], ffm = Math.round((SU.ff || 0) / 60);
      h += `<h2 class="pxq2">Kas atlikta iki atvykimo?</h2><p class="pxlvl">${ic('user')} ${lv.map(l => `<b>${l}</b> ${PCAT.LVLN[l]}`).join(' + ')} · per ${ffm} min nuo sužeidimo</p>`;
      if (!ffm) h += `<p class="muted pxc">${ic('clock')} Laikas nuo sužeidimo – 0 min, pagalba dar nesuteikta. Grįžkite į „Sužalojimai“ ir nustatykite laiką.</p>`;
      else {
        const okA = a => lv.indexOf(a[2]) >= 0;
        SU.inj.forEach(j => { const A = PCAT.preInj(j).filter(okA); if (A.length) h += `<p class="pxlbl">${ic(INJIC[j.k] || 'plus')} ${E(PCAT.injName(j).name)}</p><div class="pxpre">` + A.map(a => preRow(j.uid + ':' + a[0], a, ffm)).join('') + '</div>'; });
        h += `<p class="pxlbl">${ic('plus')} Bendra</p><div class="pxpre">` + PCAT.PRE_GEN.filter(okA).map(a => preRow('g:' + a[0], a, ffm)).join('') + '</div>';
        const pv = preview(); h += prevHtml(pv, 'Rodikliai atvykus (prognozė)') + progWarn(pv);
      }
    } else {
      h += '<h2 class="pxq2">Kaip keisis būklė?</h2><div class="pxengc">' + (SC0 ? ['local', 'pulse'] : ['manual', 'local', 'pulse']).map(k => `<button class="pxbigc row${SU.eng === k ? ' on' : ''}" data-act="px" data-k="su-eng" data-x="${k}">${ic(ENGN[k][0], 'xl')}<span><b>${E(ENGN[k][1])}</b><small>${E(ENGN[k][2])}</small></span></button>`).join('') + '</div>';
      if (SU.eng === 'pulse') {
        const w = PULSE.wakeState();
        h += `<div class="pxwake">${w.st === 'ready' ? `<b class="ok">${ic('check')} Serveris pabudęs</b><small>budrus dar ${w.left} min</small>` : w.st === 'waking' ? `<b class="amb">${ic('clock')} Žadinama… ${w.sec} s</b><small>miegantis serveris pasileidžia per 1–2 min</small>` : w.st === 'err' ? `<b class="bad">${ic('x')} ${E(w.msg)}</b>` : `<button class="pxb pri" data-act="px" data-k="wake">${ic('cloud')} Pažadinti serverį</button>`}</div>` +
          '<p class="muted pxc"><span class="apx">≈</span> – Pulse tokios funkcijos neturi, programėlė prideda apytiksliai.</p>';
        const tokOk = local ? PULSE.cfg().token : (!P || (P.ptok != null ? P.ptok : P.tok !== false) || String(PULSE.cfg().token || '').trim());
        if (!tokOk) h += `<p class="mira p1">Nėra serverio žetono ${local ? 'šiame telefone' : 'nei šiame, nei monitoriaus telefone'} – Nustatymai → Pulse serveris.</p>`;
      } else if (SU.eng === 'manual') h += '<p class="muted pxc">Pradiniai rodikliai – pagal sužalojimus. Toliau juos keičiate skirtuke „Rodikliai“, o veiksmai ir vaistai žymimi žurnale ir ataskaitoje.</p>';
      else h += '<p class="muted pxc"><span class="apx">≈</span> Telefono modelyje apytiksliai: kraujo netekimas, pneumotoraksas, kvėpavimo takai, deguonis, vaistai, nudegimai, temperatūra.</p>';
      const sm = SU.sens === 'on' ? 'on' : 'team';
      h += `<p class="pxlbl">${ic('wave')} Monitoriaus jutikliai</p>` + [['team', 'Prijungia komanda', 'Monitorius pradžioje tuščias. Kai komanda uždeda EKG, SpO₂, manžetę ar termometrą – paspauskite jį pulto juostoje „Monitorius“'], ['on', 'Prijungti iš karto', 'Visi rodikliai matomi nuo pradžios']].map(o => `<button class="pxrow${sm === o[0] ? ' on' : ''}" data-act="px" data-k="su-sens" data-x="${o[0]}" aria-pressed="${sm === o[0]}"><span><b>${E(o[1])}</b><small>${E(o[2])}</small></span></button>`).join('');
      if (P && P.sc && P.sc.end != null) h += btn('view', 'rep', ic('clip') + ' Ankstesnio scenarijaus ataskaita', 'pxb wide');
      if (SC0) h += `<p class="muted pxc">${ic('heli')} ${E(SC0.n)} · ${E({ chain: 'visa grandinė', medevac: 'tik MEDEVAC', role1: 'tik Role 1 (' + ((SC0.out[SU.out] || SC0.out.typ).n || '').toLowerCase() + ')' }[SU.mode] || '')} – pacientas, sužalojimai ir pagalba iki atvykimo nustatyti scenarijuje.</p>`;
      else h += progWarn(preview());
    }
    const npre = PCAT.preOps(keyed(), SU.pre, SU.ff, SU.set).length;
    const lbl = SC0 ? SC0.n.split(' · ')[0] + ' · ' + ({ chain: 'grandinė', medevac: 'MEDEVAC', role1: 'Role 1' }[SU.mode] || '') + ' · ' + ENGN[SU.eng || 'local'][1].replace(' ≈', '') : (SU.set === 'role1' ? 'Role 1' : 'MEDEVAC') + ' · ' + (SU.inj.length ? SU.inj.length + ' sužal.' : 'sveikas') + (npre ? ' · iki atv. ' + npre : '') + ' · ' + ENGN[SU.eng || 'local'][1].replace(' ≈', '');
    const prv = SC0 && st === 5 ? 1 : st - 1, nxt = SC0 && st === 1 ? 5 : st + 1;
    h += '<div class="pxbot pxbotsu pxwnav">' + (st > 1 ? btn('wz', prv, ic('back'), 'pxb pxwb', ' aria-label="Atgal"') : '<span></span>') +
      (st < NST ? btn('wz', nxt, 'Toliau ' + ic('next'), 'pxgo sm') : btn('start', null, ic('play') + ' PRADĖTI<small>' + E(lbl) + '</small>', 'pxgo sm pxstart')) + '</div></div>';
    return h;
  }
  function slider(k, lbl, v, min, max, step, u) {
    return `<label class="pxsll"><span>${lbl}</span><b id="sl-${k}">${v}${u}</b></label><input class="pxsl" type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-su="${k}" data-u="${u}" aria-label="${lbl}">`;
  }

  // ── eiga: antraštė su tikrais rodikliais ──
  const PHN = { medevac: ['MEDEVAC · MARCH', 'medevac'], handover: ['PERDAVIMAS', 'hand'], role1: ['ROLE 1 · ETC', 'role1'], prep: ['RUOŠIAMA', 'hand'] };
  function vitCls(k, x, r1) {
    if (x == null) return '';
    const R = { hr: [x > 130 || x < 50, x > 110], sys: [x < (r1 ? 80 : 90), x < 100 || x > 160], spo2: [x < 90, x < 94], rr: [x > 30 || x < 8, x > 24], temp: [x < 35, x < 36], lost: [x > 1500, x > 750] }[k];
    return R ? (R[0] ? 'bad' : R[1] ? 'amb' : 'ok') : '';
  }
  function trend(P, k, idx) {
    const H = (P.sc && P.sc.vh) || [], cur = P.v && P.v[k]; if (cur == null || !H.length) return '';
    let old = null; for (let i = H.length - 1; i >= 0; i--) if (H[i][0] <= P.simt - 60) { old = H[i][idx]; break; }
    if (old == null) return '';
    const th = { hr: 8, sys: 8, spo2: 3, rr: 4 }[k] || 99;
    return cur - old >= th ? '↑' : old - cur >= th ? '↓' : '';
  }
  function chipsHtml(P, compact) {
    const sc = P.sc, C = [], t = P.simt;
    if (!sc || !sc.inj) return '';
    const live = RUN.indexOf(P.st) >= 0;
    sc.inj.filter(j => j.tq0 != null && j.state !== 'pdress').forEach(j => { const loose = j.tqOn == null; C.push(`<span class="pxchip ${loose ? 'bad' : 'amb'}">TQ ${E(j.lbl ? j.lbl.split(' ')[0].toLowerCase() : (PCAT.locBy(j.loc) || [0, ''])[1].split(' ')[0].toLowerCase())} ${Math.floor((t - j.tq0) / 60)} min${loose ? ' · atsileidęs' : ''}</span>`); });
    const txa = PSCEN.drugT(sc, 'txa'), bleeding = sc.inj.some(j => j.k === 'bleed' || j.k === 'htx');
    if (txa != null) C.push(`<span class="pxchip">TXA ✓ prieš ${Math.round((t - txa) / 60)} min</span>`);
    else if (bleeding && t < 10800) { const r1 = sc.set === 'role1' && t < 5400, lim = r1 ? 5400 : 10800; C.push(`<span class="pxchip amb">TXA liko ${Math.round((lim - t) / 60)} min (${r1 ? 'ETC ≤ 90 min' : '≤ 3 val.'})</span>`); }
    (sc.inf || []).forEach(f => { const left = f.tot - Math.max(0, t - f.t0); if (left > 0) C.push(`<span class="pxchip blu">${E(f.n.replace('Pilnas kraujas', 'Kraujas'))} · liko ${Math.ceil(left / 60)} min</span>`); });
    if (sc.kit) C.push(`<span class="pxchip">Kraujo liko ${Math.max(0, sc.kit.max - Math.ceil(sc.kit.used))}/${sc.kit.max}</span>`);
    if (sc.o2) C.push(`<span class="pxchip blu">O₂ ${sc.o2.flow} l/min</span>`);
    const bu = (sc.log || []).filter(l => l.code === 'fluid' && /Blood|PackedRBC|Plasma/.test(l.cmp || '')).length, ca = (sc.log || []).filter(l => l.code === 'drug' && /^(ca|cacl)$/.test(l.id || '')).length;
    if (bu && !ca) C.push('<span class="pxchip bad">Kalcis – neskirtas</span>');
    if (live && !compact && sc.set === 'role1' && sc.r1t0 != null && t >= sc.r1t0) { const nx = 900 - ((t - sc.r1t0) % 900); C.push(`<span class="pxchip">Vertinimas po ${Math.ceil(nx / 60)}′</span>`); }
    const ne = live && !compact && nextEv(P); if (ne) C.push(`<span class="pxchip dim">Kitas įvykis: ${E(ne)}</span>`);
    return C.length ? '<div class="pxchips">' + C.join('') + '</div>' : '';
  }
  function nextEv(P) {
    const sc = P.sc, S = sc && sc.scen && PSCEN.get(sc.scen.id); if (!S || !sc.scen.auto || !sc.evd) return '';
    const ph = sc.ph, P0 = (sc.phs || [])[sc.phs.length - 1], base = ph === 'role1' && P0 ? P0.t0 : 0;
    const e = S.ev.filter(x => x.ph === ph && sc.evd[x.id] == null && x.at != null && !x.hide).sort((a, b) => a.at - b.at)[0];
    return e ? e.n.split(' – ')[0].split(' (')[0] + ' ' + T(base + e.at) : '';
  }

  // ── būklės centras ──
  let ADV = [];
  function statusHtml(P) {
    const sc = P.sc;
    ADV = P.st === 'dead' ? [] : PSCEN.advise(P).slice(0, 6);
    let h = '';
    const cm0 = (P.cm || []).filter(c => c.end == null).sort((a, b) => ((b.lvl === 'crit') - (a.lvl === 'crit')) || (a.t - b.t))[0];
    const cm = cm0 && cmClean(cm0, sc);
    const want = !cm ? null : cm.id === 'hypox' || cm.id === 'apnea' ? /^[RABO]/ : cm.id === 'cold' ? /^[HE]/ : /pneumotorak/i.test(cm.why[0] || '') ? /^[RB]/ : /^[MCc]/;
    const top = cm ? (ADV.find(a => (a.lvl === 'crit' || a.lvl === 'warn') && want.test(a.L)) || ADV.find(a => a.lvl === 'crit')) : ADV.find(a => a.lvl === 'crit');
    if (cm || (top && top.lvl === 'crit')) {
      const lvl = cm ? cm.lvl : 'crit';
      h += `<div class="pxalert ${lvl}"><b>${E(cm ? cm.title : top.n)}</b>` +
        `<span>${E(cm ? 'Kodėl: ' + (cm.why[0] || '') : top.why)}</span>` +
        (top ? `<button class="pxalertgo" data-act="px" data-k="adv" data-x="${ADV.indexOf(top)}">Atlikti: ${E(top.n)}</button>` : '') +
        (cm ? `<button class="pxalertmore" data-act="px" data-k="cm">${cmOpen ? 'Mažiau' : 'Daugiau – visos priežastys ir ką daryti'}</button>` : '') +
        (cm && cmOpen ? `<div class="pxcw"><p>Galimos priežastys:</p><ul>${cm.why.map(x => '<li>' + E(x) + '</li>').join('')}</ul>${cm.todo.length ? '<p>Ką daryti:</p><ul>' + cm.todo.map(x => '<li>' + E(x) + '</li>').join('') + '</ul>' : ''}<small>Užuomina pagal modelį ir pažymėtus veiksmus – ne diagnozė.</small></div>` : '') + '</div>';
    }
    if (sc.ph === 'handover' && sc.set === 'medevac') h += `<div class="pxalert hand"><b>${ic('heli')} Nusileidimas – MIST</b>${btn('xferask', null, ic('tent') + ' Perduoti į Role 1', 'pxalertgo')}</div>`;
    h += `<p class="pxlbl">${ic('bolt')} Dabar svarbiausia · ${sc.set === 'role1' ? 'Role 1' : 'MARCH'}</p>`;
    const LL = sc.set === 'role1' ? { M: 'c', R: 'B', H: 'E', P: 'E' } : {};
    const shownTop = top && top.lvl === 'crit' ? top : null;
    h += ADV.length ? ADV.map((a, i) => a === shownTop ? '' : `<button class="pxadv ${a.lvl}" data-act="px" data-k="adv" data-x="${i}"><span class="pxL">${E(LL[a.L] || a.L)}</span><span class="pxadvt"><b>${E(a.n)}</b><small>${E(a.why)}</small></span><i>›</i></button>`).join('') : '<p class="muted">Skubių veiksmų pagal rodiklius nėra – stebėkite, vertinkite pakartotinai.</p>';
    // paskutiniai vaistai / skysčiai / deguonis – pakartoti vienu paspaudimu (su 5 s atšaukimu)
    REC = [];
    (sc.log || []).slice().reverse().forEach(l => { if (REC.length >= 4 || l.pre || !l.p || ['drug', 'fluid', 'o2'].indexOf(l.code) < 0) return; const n = l.n.split(' (')[0]; if (!REC.some(r => r.n === n)) REC.push({ n, code: l.code, p: l.p }); });
    if (REC.length && RUN.indexOf(P.st) >= 0) h += `<p class="pxlbl">${ic('clock')} Paskutiniai veiksmai – pakartoti</p><div class="pxrecent">` + REC.map((r, i) => { const pl = pend(P, r.code === 'o2' ? 'Deguonis ' + r.p.flow + ' l/min' : r.n); return `<button class="chip pxch" data-act="px" data-k="rep" data-x="${i}"${pl != null ? ' disabled' : ''}>${ic(r.code === 'fluid' ? 'drop' : r.code === 'o2' ? 'mask' : 'syr')} ${E(r.n)}${pl != null ? ' ⏳' + pl : ''}</button>`; }).join('') + '</div>';
    h += '<div class="pxquick">' + btn('view', 'proc', ic('band') + ' Procedūros', 'pxb') + btn('view', 'med', ic('syr') + ' Vaistai', 'pxb') + '</div>';
    const done = (sc.log || []).filter(l => l.kind === 'tx' && !l.star && !l.ev && (!sc.r1t0 || sc.set !== 'role1' || l.t >= sc.r1t0)).slice(-6).reverse();
    if (done.length) h += '<p class="pxlbl">' + ic('check') + ' Atlikta</p><div class="pxdone">' + done.map(l => `<span><small>${T(l.t)}</small> ${E(l.n.replace(/^Iki atvykimo \([^)]*\): /, '').split(' (')[0])}${l.pre ? ` <small>(${E(String(l.by || '').toUpperCase())}, iki atvykimo)</small>` : ''}</span>`).join('') + '</div>';
    h += '<section class="pnl"><h2>Apžiūros radiniai' + (P.local ? '' : ' <span class="apx">≈</span>') + '</h2>' + (P.local ? '' : '<p class="apxt mt0">Pulse šių radinių neskaičiuoja – programėlė juos apytiksliai išveda iš rodiklių ir sužalojimų.</p>') + '<div class="pxf">' + findings(P).map(f => `<div class="${f[2] ? 'bad' : ''}"><small>${E(f[0])}</small><b>${E(f[1])}</b></div>`).join('') + '</div>' +
      htxLine(P) + '</section>';
    return h;
  }
  // komentaras be to, ko šioje fazėje nėra ar kas dar neturi būti žinoma (hemotoraksas MEDEVAC)
  function cmClean(cm, sc) {
    if (sc.set !== 'medevac') return cm;
    const hid = sc.inj.some(j => j.hideMist && j.state !== 'drained') && !(sc.log || []).some(l => l.code === 'efast');
    const why = cm.why.filter(x => !(hid && /Hemotoraks/.test(x))), todo = cm.todo.filter(x => !/drenas|Perikardiocentez/i.test(x) && !(sc.o2 && /^Deguon/i.test(x)));
    return Object.assign({}, cm, { why: why.length ? why : ['Aiškios priežasties nėra – vertinkite pagal MARCH.'], todo });
  }
  function htxLine(P) { const H = P.v && P.v.htx; if (!H) return ''; return Object.keys(H).filter(s => H[s].drained).map(s => `<p class="muted">Drenas ${s === 'R' ? 'dešinėje' : 'kairėje'}: išbėgo ${H[s].out} ml</p>`).join(''); }

  function headHtml(P) {
    const run = RUN.indexOf(P.st) >= 0, sp = P.speed || 1, sc = P.sc || {}, v = P.v || {}, r1 = sc.set === 'role1';
    const lost = v.lost != null ? v.lost : bleedLoss(P), en = P.manual ? 'manual' : P.local || P.sh ? 'local' : 'pulse';
    let h = `<div class="pxh${view === 'pt' || P.st === 'off' ? '' : ' stk'}"><div class="pxh1">` +
      `<span class="pxclkw"><span class="pxclkr"><b class="pxclk">${T(P.simt)}</b><small class="pxclkl">nuo sužeidimo</small></span><small class="pxst2 ${P.st}">${ic(r1 ? 'tent' : 'heli')} ${r1 ? 'Role 1' : sc.ph === 'handover' ? 'Perdavimas' : 'MEDEVAC'} · <span class="nw">${ic(ENGN[en][0])} ${P.st === 'off' && sc.end != null ? 'baigta' : P.st === 'run' ? (P.sh ? 'Telefono modelis → ' + ic('cloud') + ' ' + P.sh.pct + ' %' : { manual: 'Rankinis', local: 'Telefono modelis', pulse: 'Pulse' }[en]) : stTxt[P.st] || P.st}</span></small></span>` +
      `<button class="pxi" data-act="pu-curves" aria-label="Kreivės (monitorius)">${ic('wave')}</button>` +
      (run || P.st === 'dead' ? `<button class="pxi pxstop" data-act="px" data-k="stopask" aria-label="Baigti scenarijų">${ic('stop')}</button>` : '') + '</div>';
    if (P.v) {
      const C = [['hr', 'ŠSD', v.hr, 1], ['sys', 'AKS', v.sys != null ? v.sys + '/' + v.dia : null, 2], ['spo2', 'SpO₂', v.spo2, 3], ['rr', 'KD', v.rr, 4], ['temp', 'T', v.temp != null ? num(v.temp) : null], ['lost', 'Netekta', P.manual ? '–' : lost ? num(Math.round(lost / 100) / 10) + ' l' : '0 l']];
      const SK = { hr: 'ecg', rr: 'ecg', spo2: 'spo2', sys: 'nibp', temp: 'temp' };
      h += '<div class="pxvit">' + C.map(c => { const raw = c[0] === 'sys' ? v.sys : c[0] === 'lost' ? (P.manual ? null : lost) : v[c[0]], cl = vitCls(c[0], raw, r1), tr = c[3] ? trend(P, c[0], c[3]) : '', off = SK[c[0]] && !sOn(SK[c[0]]); return `<div class="${cl}${off ? ' off' : ''}"${off ? ' title="Monitorius šio rodiklio nerodo – jutiklis neprijungtas"' : ''}><small>${c[1]}${off ? ' ⊘' : ''}</small><b>${c[2] == null ? '–' : E(c[2])}${tr}</b></div>`; }).join('') + '</div>';
      if (RUN.indexOf(P.st) >= 0 || P.st === 'dead') h += '<div class="pxsens" role="group" aria-label="Monitoriaus jutikliai"><small>Monitorius</small>' + SENS.map(([k, n, nl]) => { const on = sOn(k); return `<button class="pxsen${on ? ' on' : ''}" data-act="px" data-k="sens" data-x="${k}" aria-pressed="${on}" aria-label="${nl}: ${on ? 'prijungta – paspaudus atjungti' : 'neprijungta – paspauskite, kai komanda uždės'}">${on ? '✓' : '＋'} ${n}</button>`; }).join('') + '</div>';
    }
    h += chipsHtml(P, !(view === 'pt' || P.st === 'off'));
    if (run && view === 'pt') h += '<div class="pxh2">' + btn('speed', sp, '×' + sp, 'pxi', ' aria-label="Greitis: ×' + sp + ' (keisti)"') + btn('skip', 300, ic('next') + '5 min', 'chip pxch') + btn('skip', 900, ic('next') + '15 min', 'chip pxch') + btn('mark', null, '★', 'pxi', ' aria-label="Pažymėti aptarimui"') + (P.skip ? `<span class="muted">praleidžiama… ${T(P.skip)}</span>` : '') + (P.msg && P.st !== 'run' ? `<span class="muted">${E(P.msg)}</span>` : '') + '</div>';
    else if (P.msg && !run) h += `<div class="pxh2"><span class="muted">${E(P.msg)}</span></div>`;
    if (P.manual && run && view === 'pt') h += `<div class="pxh2"><button class="chip pxch" data-act="tab" data-k="ctl">${ic('hand')} Keisti rodiklius</button><span class="muted">rankinis režimas</span></div>`;
    if (P.sh && view === 'pt') h += `<div class="pxh2"><span class="pxshw">${ic('cloud')} Pulse ruošiasi fone${P.sh.st === 'conn' ? ' (jungiamasi)' : ' – ' + P.sh.pct + ' %'} · kol kas – telefono modelis ≈</span></div>`;
    if (P.fl && view === 'pt') h += `<div class="pxh2"><span class="pxshw bad">${ic('phone')} Pulse nepasiekiamas${typeof P.fl === 'string' ? ' (' + E(P.fl) + ')' : ''} – tęsiama telefono modeliu ≈</span></div>`;
    if (P.eng && !P.pulse && !P.local && !P.sh) h += '<div class="pxh2"><span class="mira p1">Serveryje veikia testinis variklis, ne Pulse</span></div>';
    return h + '</div>';
  }
  // ── procedūros: tik tai, kas keičia būklę (sužalojimų kortelės + kvėpavimas, šiluma) ──
  // ── procedūros: plytelės pagal traumų grupes, tik tai, kas keičia būklę ──
  const TXC = { o2: 1, o2off: 1, bvm: 1, vent: 1, bvmoff: 1, hpmk: 1, warm: 1 };
  const codesOf = c => c === 'tube' ? ['tube', 'htube'] : c === 'ett' ? ['ett', 'ett_g'] : [c];
  function procTargets(P, code) { const cs = codesOf(code); return P.sc.inj.map(j => { const A = PCAT.cardActions(j, P.sc.set).find(a => cs.indexOf(a[0]) >= 0 && a[4] === 'team'); return A ? { j, A } : null; }).filter(Boolean); }
  function lastDone(P, cs) { const L = P.sc.log || [], vn = cs.indexOf('bvm') >= 0 || cs.indexOf('vent') >= 0; for (let i = L.length - 1; i >= 0; i--) { const l = L[i]; if (vn && l.code === 'bvmoff') return null;   // ventiliacija nutraukta – plytelė nebe „atlikta“
 if ((l.kind || 'tx') === 'tx' && (cs.indexOf(l.a) >= 0 || cs.indexOf(l.code) >= 0)) return l; } return null; }
  function injStrip(P) {
    return '<div class="pxis">' + P.sc.inj.map(j => { const bad = PCAT.BAD.indexOf(j.state) >= 0, w = where(j); return `<button class="pxisb ${bad ? 'bad' : 'ok'}" data-act="px" data-k="icard" data-x="${j.id}">${ic(INJIC[j.k] || 'plus')}<span><b>${E(INJS[j.k] || j.k)}</b><small>${E((w ? w + ' · ' : '') + (PCAT.STATES[j.state] || j.state))}</small></span></button>`; }).join('') +
      `<button class="pxisb add" data-act="px" data-k="sh-inj" data-x="live" aria-label="Naujas sužalojimas">${ic('plus')}</button></div>`;
  }
  function procTile(P, code, Tt, ld) {
    const cs = codesOf(code), q = (P.q || []).find(x => cs.indexOf(x.a) >= 0);
    let act = '', sub = '';
    if (Tt && Tt.tg) { if (Tt.tg.length === 1) { act = `data-act="px" data-k="card" data-x="${Tt.tg[0].j.id}|${Tt.tg[0].A[0]}"`; sub = where(Tt.tg[0].j); } else { act = `data-act="px" data-k="ptg" data-x="${code}"`; sub = Tt.tg.length + ' vietos'; } }
    else if (Tt && Tt.tx) act = `data-act="px" data-k="tx" data-x="${Tt.tx}"`;
    const ap = !LOCAL && (!!PCAT.apx('act:' + code) || (['bvm', 'vent', 'hpmk', 'warm'].indexOf(code) >= 0) || (code === 'ett' && Tt && Tt.tx));
    if (q) sub = '⏳ ' + q.left + ' s'; else if (ld && !Tt) sub = '✓ ' + (ld.pre ? 'iki atvykimo' : T(ld.t));
    const cls = 'pxpt' + (q ? ' pend' : ld && !Tt ? ' done' : '');
    // pilnas pavadinimas – užuominoje ir ekrano skaitytuvui (plytelėje trumpinys, pvz. „Krikotir.“, „DPV“)
    const it = PCAT.TX.flatMap(g => g[2]).find(i => i[0] === code), full = Tt && Tt.tg ? Tt.tg[0].A[1] : it ? it[1] : PCAT.PSHORT[code] || code;
    return `<button class="${cls}" ${act}${!act || q ? ' disabled' : ''} title="${E(full)}" aria-label="${E(full + (sub ? ' – ' + sub : ''))}">${ld && Tt && !q ? '<i class="pxok">' + ic('check') + '</i>' : ''}${ap ? '<i class="apx">≈</i>' : ''}${ic(PIC[code] || 'plus')}<b>${E(PCAT.PSHORT[code] || code)}</b>${sub ? `<small>${E(sub)}</small>` : ''}</button>`;
  }
  // deguonis vienu paspaudimu (išsamus lapas – plytelė „Deguonis“: kaniulės ir kiti srautai)
  const O2Q = [['SimpleMask', 6, 'Kaukė 6'], ['SimpleMask', 10, 'Kaukė 10'], ['NonRebreatherMask', 15, 'Rezervuaras 15']];
  function o2Quick(P, by) {
    const o2 = P.sc && P.sc.o2, db = by ? ` data-by="${by}"` : '';
    return '<div class="pxo2q" role="group" aria-label="Deguonis vienu paspaudimu">' + O2Q.map(([d, f, l]) => { const on = o2 && o2.dev === d && +o2.flow === f, pl = pend(P, 'Deguonis ' + f + ' l/min'); return `<button class="chip pxch${on ? ' on' : ''}" data-act="px" data-k="o2q" data-x="${d}|${f}"${db} aria-pressed="${on ? 'true' : 'false'}"${on || pl != null ? ' disabled' : ''} title="${E((PCAT.O2DEV.find(x => x[0] === d) || [0, ''])[1] + ' ' + f + ' l/min')}">${ic('mask')} ${E(l)}${pl != null ? ' ⏳' + pl : ''}</button>`; }).join('') +
      `<button class="chip pxch" data-act="px" data-k="o2q" data-x="off"${db}${o2 && pend(P, 'Deguonis nuimtas') == null ? '' : ' disabled'}>Nuimti</button></div>`;
  }
  function procHtml(P) {
    const sc = P.sc, txs = PCAT.txFor(sc.set).flatMap(g => g[2]).map(x => x[0]);
    let h = injStrip(P), any = false;
    PCAT.PROC.forEach(([G, gn, gi, codes]) => {
      const tiles = codes.map(code => {
        let Tt = null;
        if (code === 'ett') { const tg = procTargets(P, 'ett'); if (tg.length) Tt = { tg }; else if (txs.indexOf('ett_g') >= 0) Tt = { tx: 'ett_g' }; }
        else if (TXC[code]) { if (txs.indexOf(code) >= 0 && (code !== 'o2off' || sc.o2) && (code !== 'bvmoff' || sc.vnt != null)) Tt = { tx: code }; }
        else { const tg = procTargets(P, code); if (tg.length) Tt = { tg }; }
        const ld = lastDone(P, codesOf(code));
        if (ld && (code === 'hpmk' || code === 'warm' || code === 'vent')) Tt = null;   // vienkartiniai – lieka „atlikta“
        return Tt || ld ? procTile(P, code, Tt, ld) : '';
      }).filter(Boolean);
      if (tiles.length) { any = true; h += `<p class="pxlbl">${ic(gi)} ${E(gn)}</p><div class="pxpg">${tiles.join('')}</div>`; }
      if (G === 'B' && txs.indexOf('o2') >= 0) h += o2Quick(P);
    });
    if (!any) h += '<p class="muted pxc">Procedūrų nėra.</p>';
    h += `<p class="muted pxc">${ic('check')} – jau atlikta · paspaudus įvyks po 5 s (atšaukti – apačioje)${LOCAL ? '' : ' · <span class="apx">≈</span> Pulse apytiksliai / tik žurnale'}</p>`;
    return h;
  }
  // ── vaistai, kraujas ir skysčiai ──
  function medHtml(P, by) {
    const set = (P.sc && P.sc.set) || SU.set, q = Q.trim();
    let h = by ? '' : `<div class="pxqw">${ic('search')}<input class="inp pxq" id="pxq" type="search" placeholder="Paieška: ketam, TXA, kalc, plazm…" autocomplete="off" aria-label="Paieška" value="${E(Q)}"></div>`;
    const FL = PCAT.FLUIDS.filter(f => !q || match(f[1] + ' kraujas skysčiai', q));
    if (FL.length) h += `<p class="pxlbl">${ic('drop')} Kraujas ir skysčiai</p><div class="pxfl">` + FL.map(f => `<button class="pxflb${/Blood|PackedRBC|Plasma/.test(f[0]) ? ' red' : ''}" data-act="px" data-k="sf-open" data-x="${f[0]}"${by ? ` data-by="${by}"` : ''}>${ic('drop')}<b>${E(f[1].replace('Eritrocitų masė', 'Eritrocitai'))}</b></button>`).join('') + '</div>' +
      (P.sc && P.sc.kit ? `<p class="muted pxc">Kraujo liko ${Math.max(0, P.sc.kit.max - Math.ceil(P.sc.kit.used))} / ${P.sc.kit.max} vnt.</p>` : '');
    const DR = PCAT.drugsFor(set).filter(d => !q || match(d.n + ' ' + d.g, q)), G = [];
    DR.forEach(d => { if (G.indexOf(d.g) < 0) G.push(d.g); });
    h += G.map(g => `<p class="pxlbl">${ic('syr')} ${E(g)}</p><div class="pxdrg">` + DR.filter(d => d.g === g).map(d => `<button class="pxdrb" data-act="px" data-k="sd-open" data-x="${d.id}"${by ? ` data-by="${by}"` : ''}><b>${E(d.n.replace(' (traneksamo rūgštis)', '').replace(' 10 %', ''))}${(LOCAL ? !PLOCAL.fx(d.id) : !d.pulse || d.lo) ? ' <span class="apx" title="Rodiklių nekeičia – tik žurnale">≈</span>' : ''}</b><small>${E(d.r.length ? d.r.map(r => r[1].map(num).join('/') + ' ' + r[2] + ' ' + r[0]).slice(0, 2).join(' · ') : d.kg.length ? d.kg[0][2] : '')}</small></button>`).join('') + '</div>').join('');
    if (!FL.length && !DR.length) h += '<p class="muted pxc">Nerasta.</p>';
    h += `<p class="muted pxc">Pagal ${E(PCAT.SETTINGS[set].src)} gidą.</p>`;
    return h;
  }
  function offCard(P, j, other) {
    const here = PCAT.cardActions(j, P.sc.set).map(a => a[0]), miss = PCAT.cardActions(j, other).filter(a => a[4] === 'team' && here.indexOf(a[0]) < 0);
    if (!miss.length) return '';
    return '<div class="pxoff">' + miss.map(a => `<span data-q="${E(a[1].toLowerCase())}">${E(a[1])} – tik ${other === 'role1' ? 'Role 1 (ETC)' : 'MEDEVAC'}</span>`).join('') + '</div>';
  }

  // ── perdavimas (MIST / ATMISTER) ──
  let HM = LS('sim-pu-hm', {}), HO = Object.assign({ skip: 1, reprobe: 1, team2: 1 }, LS('sim-pu-ho', {}));
  // ── Role 1 priėmimas ──
  function recvHtml(P) {
    const sc = P.sc, v = P.v || {}, R = PSCEN.takeover(P);
    let h = '<div class="pxrecv"><b>Kas pasikeitė</b><dl>' +
      `<dt>Gidas</dt><dd>MARCH → ETC (procedūros, vaistai, dozės)</dd><dt>AKS tikslas</dt><dd>sAKS ≈ 100 (90–110), kai gaivinama krauju; be kraujo 80–90 (JTS); GST – ≥ 110${v.sys != null ? ' · dabar ' + v.sys + (v.sys > 110 && PSCEN.txT(sc, 'fluid') != null ? ' – virš tikslo' : v.sys < 90 ? ' – žemiau tikslo' : v.sys <= 110 ? ' – tiksle' : '') : ''}</dd>` +
      `<dt>Priemonės</dt><dd>kraujo bankas ${sc.kit ? sc.kit.max : 6} vnt., pirštinė torakostomija, drenas, RSI, e-FAST, šildymas</dd><dt>Laikmačiai</dt><dd>TXA – geriausia per 90 min; kalcis po 1-ojo ir kas 4 vnt.; vertinimas kas 15 min</dd></dl></div>`;
    h += '<p class="pxlbl">Perimta iš MEDEVAC – patikrinkite</p>' + R.map(r => `<div class="pxtk ${r[0]}"><b>${r[0] === 'ok' ? '✓' : r[0] === 'bad' ? '✕' : '!'}</b><span>${E(r[1])}<small>${E(r[2])}</small></span></div>`).join('');
    if (sc.team2) h += '<p class="muted">Komanda pasikeitė – Role 1 vertinimas skaičiuojamas atskirai.</p>';
    h += btn('recvok', null, 'Pradėti Role 1', 'pxgo');
    return h;
  }
  // ── sAKS kreivė per visą grandinę ──
  function curveSvg(sc) {
    const H = (sc.vh || []).filter(x => x[2] != null); if (H.length < 3) return '';
    const t0 = H[0][0], t1 = H[H.length - 1][0], W = 340, X = t => 34 + (t - t0) / Math.max(1, t1 - t0) * W, Y = s => 10 + (140 - Math.max(30, Math.min(140, s))) / 110 * 150;
    let g = `<rect x="34" y="${Y(70)}" width="${W}" height="${Y(30) - Y(70)}" fill="#3a1c1c"/>`;
    (sc.phs || []).forEach(p => {
      const a = Math.max(t0, p.t0), b = p.t1 != null ? Math.min(t1, p.t1) : t1; if (b <= a) return;
      if (p.ph === 'medevac') g += `<line x1="${X(a)}" y1="${Y(100)}" x2="${X(b)}" y2="${Y(100)}" stroke="#FAC775" stroke-dasharray="4 4" stroke-width="1.5"/><text x="${X(a) + 3}" y="20" fill="#FAC775" font-size="10">MEDEVAC</text>`;
      if (p.ph === 'role1') g += `<rect x="${X(a)}" y="${Y(110)}" width="${X(b) - X(a)}" height="${Y(90) - Y(110)}" fill="#0C447C" opacity=".6"/><text x="${X(b) - 3}" y="20" fill="#9DC1E6" font-size="10" text-anchor="end">Role 1</text>`;
    });
    const pts = H.map(x => X(x[0]).toFixed(1) + ',' + Y(x[2]).toFixed(1)).join(' ');
    const lo = H.reduce((m, x) => x[2] < m[2] ? x : m, H[0]);
    return `<svg viewBox="0 0 380 180" class="pxcurve" role="img" aria-label="Sistolinis AKS per scenarijų">${g}<polyline points="${pts}" fill="none" stroke="#F1EFE8" stroke-width="2" stroke-linejoin="round"/>` +
      [[100, '100'], [80, '80'], [70, '70']].map(([s, l]) => `<text x="30" y="${Y(s) + 3}" fill="#B4B2A9" font-size="10" text-anchor="end">${l}</text>`).join('') +
      `<text x="${X(lo[0])}" y="${Math.min(172, Y(lo[2]) + 12)}" fill="#ff9a9a" font-size="10" text-anchor="middle">${lo[2]} (${T(lo[0])})</text><text x="34" y="176" fill="#B4B2A9" font-size="10">${T(t0)}</text><text x="374" y="176" fill="#B4B2A9" font-size="10" text-anchor="end">${T(t1)}</text></svg>`;
  }
  function evalHtml(P) {
    const sc = P.sc; if (!sc.scen) return '';
    const ST = { ok: ['✓', 'ok'], late: ['~', 'amb'], bad: ['✕', 'bad'], wait: ['…', ''], na: ['–', 'na'] };
    return (sc.phs || []).filter(p => p.ph === 'medevac' || p.ph === 'role1').map(p => {
      const L = PSCEN.evaluate(sc, p.ph, P.simt), kc = L.filter(x => x.c === 'K'), ko = kc.filter(x => x.st === 'ok').length;
      return `<section class="pnl"><h2>${p.ph === 'medevac' ? 'MEDEVAC (MARCH)' : 'Role 1 (ETC)'}${p.pre ? ' <small class="tag pxtag">atkartota</small>' : ''}</h2><p class="muted mt0">Kritiniai laiku ${ko} / ${kc.length} · langai – juodraštis, tvirtina instruktoriai</p><div class="pxev2">` +
        L.map(x => `<div class="${ST[x.st][1]}"><b>${ST[x.st][0]}</b><span>${E(x.n)}<small>${x.c === 'K' ? 'kritinis' : x.c === 'S' ? 'svarbus' : 'pageidautinas'}${x.win ? ' · ' + E(x.win) : ''}</small></span><i>${E(x.txt)}</i></div>`).join('') + '</div></section>';
    }).join('');
  }
  function runningHtml(P) {
    const sc = P.sc, R = [];
    sc.inf.forEach(f => { const done = Math.max(0, Math.min(f.tot, P.simt - f.t0)), left = f.tot - done; R.push(`<div class="pxrun"><span>🩸 <b>${E(f.n)}</b> <small>${left > 0 ? 'liko ' + T(left) : 'sulašėjo'}</small></span><i class="pfb2"><i style="width:${Math.round(done / Math.max(1, f.tot) * 100)}%"></i></i>${left > 0 ? btn('istop', f.cmp, 'Stabdyti', 'chip pxch') : ''}</div>`); });
    if (sc.o2) R.push(`<div class="pxrun"><span>O₂ <b>${E(sc.o2.n)} ${sc.o2.flow} l/min</b> <small>nuo ${T(sc.o2.t)}</small></span>${btn('tx', 'o2off', 'Nuimti', 'chip pxch')}</div>`);
    sc.inj.filter(j => j.tq0 != null && j.state !== 'pdress').forEach(j => { const d = P.simt - j.tq0, loose = j.tqOn == null; R.push(`<div class="pxrun${d > 7200 || loose ? ' warn' : ''}"><span>⏱ <b>Turniketas – ${E((PCAT.locBy(j.loc) || [0, ''])[1].toLowerCase())}</b> <small>${T(d)} nuo pirmo uždėjimo${loose ? ' · ATSILEIDĘS' : j.tqOn > j.tq0 + 1 ? ' · vėl užveržtas ' + T(j.tqOn) : ''}</small></span></div>`); });
    if (sc.kit && sc.set === 'medevac') R.push(`<div class="pxrun"><span>Kraujo atsargos: <b>${Math.max(0, sc.kit.max - Math.ceil(sc.kit.used))} / ${sc.kit.max} vnt.</b></span></div>`);
    return R.length ? '<section class="pnl"><h2>Vykdoma</h2>' + R.join('') + '</section>' : '';
  }
  function actBtn(P, j, a, by) {
    const ok = !a[3] || sup(P, a[3]), ap = LOCAL ? '' : PCAT.apx('act:' + a[0]), pl = pend(P, a[1] + ' – ' + PCAT.injName(j).name);
    return `<button class="pxa${a[4] === 'instr' ? ' ins' : ''}${ap ? ' isapx' : ''}${pl != null ? ' pend' : ''}" data-act="px" data-k="card" data-x="${j.id}|${a[0]}"${by ? ` data-by="${by}"` : ''}${ok && pl == null ? '' : ' disabled'}${ap ? ` title="${E(ap)}"` : ''}><b>${E(a[1])}${ap ? '<span class="apx">≈</span>' : ''}</b>${pl != null ? pendS(pl) : (a[5] ? `<small>⏱ ${E(a[5])}</small>` : '') + (ap ? '<small class="apxs">Pulse neturi – apytiksliai</small>' : '') + (ok ? '' : '<small>nepalaikoma</small>')}</button>`;
  }
  function cardHtml(P, j) {
    const n = PCAT.injName(j), A = PCAT.cardActions(j, P.sc.set), bad = PCAT.BAD.indexOf(j.state) >= 0, ico = (PCAT.injBy(j.k) || {}).ico || '';
    const team = A.filter(a => a[4] === 'team'), ins = A.filter(a => a[4] === 'instr' && a[0] !== 'sevup' && a[0] !== 'sevdn'), sev = A.some(a => a[0] === 'sevup');
    const ab = a => actBtn(P, j, a);
    return `<div class="pxcd${bad ? ' bad' : ''}"><div class="pxcdh"><span class="pxcdn">${ico} <b>${E(n.name)}</b>${n.sev ? ` <small>${E(n.sev)}</small>` : ''}${apxB('inj:' + j.k, 1)}</span>` +
      (sev ? `<span class="pxsev">${btn('card', j.id + '|sevdn', '−', 'pxi', ' aria-label="Silpninti"')}${btn('card', j.id + '|sevup', '＋', 'pxi', ' aria-label="Stiprinti"')}</span>` : '') + '</div>' +
      `<div class="pxst ${bad ? 'bad' : 'ok'}">${bad ? '● ' : '✓ '}${E(PCAT.STATES[j.state] || j.state)} <small>· ${j.h.length ? E(j.h[j.h.length - 1][1]) + ' ' + T(j.h[j.h.length - 1][0]) : ''}</small></div>` +
      (team.length ? '<div class="pxacts">' + team.map(ab).join('') + '</div>' : '') +
      (ins.length ? '<div class="pxacts">' + ins.map(ab).join('') + '</div>' : '') + '</div>';
  }
  function txHtml(P, by, q) {
    const G = PCAT.txFor(P.sc.set);
    let h = '';
    G.forEach(([L, n, items0]) => {
      const items = q ? items0.filter(it => match(it[1] + ' ' + n, q)) : items0;
      if (!items.length) return;
      h += `<section class="pnl" id="pxg-${L}"><h2>${E(L.replace('A2', 'AB').replace('Mon', '♥'))} · ${E(n)}</h2>`;
      items.forEach(it => {
        const pk = /^probe:(\w+):1$/.exec(it[4] || ''), att = pk && (pk[1] === 'all' ? SENS.every(x => sOn(x[0])) : sOn(pk[1]));
        const ok = (it[0] !== 'o2' || sup(P, [{ k: 'o2' }])) && !att && (it[0] !== 'bvmoff' || P.sc.vnt != null), pl = it[2] ? null : pend(P, it[1]);
        const dr = it[2] && it[2].indexOf('drug:') === 0 && it[2] !== 'drug:abx' ? PCAT.drugBy(it[2].slice(5), P.sc.set) : null, log = LOCAL ? it[2] === 'drug:abx' || (dr && !PLOCAL.fx(dr.id)) : (it[4] === 'log' || it[4] === 'rsi' || it[2] === 'drug:abx' || (dr && !dr.pulse));
        h += `<button class="pxrow${pl != null ? ' pend' : ''}" data-act="px" data-k="tx" data-x="${it[0]}"${by ? ` data-by="${by}"` : ''}${ok && pl == null ? '' : ' disabled'}><span><b>${E(it[1])}</b>${pl != null ? pendS(pl) : it[3] ? `<small>⏱ ${E(it[3])}</small>` : ''}</span><i>${log ? logB : ''}${it[2] ? ' ›' : ''}</i></button>`;
        if (it[0] === 'o2' && ok) h += o2Quick(P, by);
      });
      h += '</section>';
    });
    return h;
  }
  // ── įvykiai (instruktorius) ──
  const EVIC = { tqloose: 'tq', newbleed: 'drop', retens: 'lung', vomit: 'mouth', o2off: 'wind', ivout: 'syr', ecgoff: 'wave', spo2off: 'heart', nibpoff: 'heart', probeson: 'check', painup: 'bolt', newinj: 'plus', vib: 'zap', noise: 'zap', land: 'heli', evac: 'tent', vf: 'heart', asys: 'heart', rosc: 'heart' };
  // įvykių grupės ir laukiamas poveikis (viena eilutė)
  const EVG = { 'įranga': 'eq', transportas: 'eq', kraujavimas: 'cl', 'kvėpavimas': 'cl', 'būklė': 'cl', evakuacija: 'cl' };
  const EVFX = { tqloose: 'kraujavimas atsinaujina – ŠSD ↑, AKS ↓', newbleed: 'pasirinksite vietą ir sunkumą', retens: 'per kelias min SpO₂ ↓, ŠSD ↑', vomit: 'kvėpavimo takai užsikemša – SpO₂ ↓', painup: 'ŠSD ir AKS ↑', newinj: 'pasirinksite sužalojimą',
    o2off: 'SpO₂ krenta per 1–2 min', ivout: 'infuzijos sustoja', ecgoff: 'EKG – tiesi linija, aliarmas', spo2off: 'SpO₂ „--“, aliarmas', nibpoff: 'AKS nebematuojamas', probeson: 'visi jutikliai vėl rodo', vib: 'judesio artefaktai kreivėse', noise: 'aliarmai negirdimi 10 min', evac: 'ATMISTER perdavimas',
    vf: 'pulso nėra – defibriliacija', asys: 'pulso nėra – KPR, adrenalinas', rosc: 'pulsas grįžta' };
  const inArrest = P => { const v = P.v || {}, sc = P.sc || {}; return !!sc.arrest || (v.hr != null && v.hr < 20) || (v.sys != null && v.sys < 30); };
  function evHtml(P) {
    const sc = P.sc, L = PCAT.EVENTS.filter(e => !e[3] || e[3] === sc.set), arr = ['vf', 'asys', 'rosc'], pr = PR || { ecg: 1, spo2: 1, nibp: 1 };
    const infOn = (sc.inf || []).some(f => P.simt - f.t0 < f.tot), arrOn = inArrest(P);
    // įvykis netinka (nėra ko keisti) – mygtukas pilkas su priežastimi, kad netyčia nesukurtų naujo sužalojimo ar tuščio įrašo
    const why = c => c === 'tqloose' ? (sc.inj.some(j => j.state === 'tq') ? '' : 'turniketas neuždėtas')
      : c === 'retens' ? (sc.inj.some(j => (j.k === 'ptx' || j.k === 'optx') && ['decomp', 'occl', 'thor'].indexOf(j.state) >= 0) ? '' : 'nėra dekompresuoto pneumotorakso')
      : c === 'o2off' ? (sc.o2 ? '' : 'deguonis neuždėtas')
      : c === 'ivout' ? (infOn ? '' : 'infuzija nelašinama')
      : c === 'ecgoff' ? (pr.ecg ? '' : 'EKG jau atjungta') : c === 'spo2off' ? (pr.spo2 ? '' : 'jutiklis jau nuimtas') : c === 'nibpoff' ? (pr.nibp ? '' : 'manžetė jau nuimta')
      : c === 'probeson' ? (pr.ecg && pr.spo2 && pr.nibp ? 'visi jau prijungti' : '')
      : c === 'rosc' ? (arrOn ? '' : 'širdis nesustojusi') : c === 'vf' || c === 'asys' ? (sc.arrest === c ? 'jau sukelta' : '') : '';
    const eb = (e, cls, k) => { const pl = pend(P, e[1]), no = pl == null ? why(e[0]) : ''; return `<button class="pxeb${cls ? ' ' + cls : ''}${pl != null ? ' pend' : ''}${no ? ' dim' : ''}" data-act="px" data-k="${k || 'ev'}" data-x="${e[0]}"${pl != null || no ? ' disabled' : ''}${no ? ` title="${E(no)}"` : ''}>${ic(EVIC[e[0]] || 'zap')}<b>${E(e[1].replace('…', ''))}</b><small>${pl != null ? '⏳ ' + pl + ' s' : E(no || EVFX[e[0]] || '')}</small></button>`; };
    let h = '';
    if (sc.set === 'medevac' && RUN.indexOf(P.st) >= 0) h += `<button class="pxbigc row xfer" data-act="px" data-k="xferask">${ic('tent', 'xl')}<span><b>Perduoti į Role 1</b><small>nusileidimas, MIST, toliau – Role 1 gidas</small></span></button>`;
    const grp = (g, ttl, icn) => { const X = L.filter(e => arr.indexOf(e[0]) < 0 && e[0] !== 'land' && EVG[e[2]] === g); return X.length ? `<p class="pxlbl">${ic(icn)} ${ttl}</p><div class="pxevg">` + X.map(e => eb(e)).join('') + '</div>' : ''; };
    h += grp('cl', 'Klinika – būklės pokyčiai', 'heart') + grp('eq', 'Įranga ir aplinka – monitorius, linijos', 'wave');
    h += `<p class="pxlbl">${ic('heart')} Širdies sustojimas</p><div class="pxevg">` + L.filter(e => arr.indexOf(e[0]) >= 0).map(e => eb(e, e[0] === 'rosc' ? 'grn' : 'red', e[0] === 'rosc' ? 'ev' : 'arrask')).join('') + '</div>';
    return h;
  }
  function navHtml(P, wide) {
    const V = [['pt', 'heart', 'Būklė'], ['proc', 'band', 'Procedūros'], ['med', 'syr', 'Vaistai'], ['ev', 'zap', 'Įvykiai'], ['rep', 'clip', 'Ataskaita']].filter(v => !wide || v[0] !== 'pt'), cur = wide && view === 'pt' ? 'proc' : view;
    return `<nav class="pxnav n${V.length}">` + V.map(v => `<button class="${cur === v[0] ? 'on' : ''}" data-act="px" data-k="view" data-x="${v[0]}">${ic(v[1])}<span>${v[2]}</span></button>`).join('') + '</nav>';
  }

  // ── ataskaita ──
  function metrics(P) {
    const sc = P.sc, t0 = sc.phs && sc.phs.length ? sc.phs[0].t0 : sc.ff || 0, M = [];
    const d = (t, goal) => t == null ? '<b class="bad">neatlikta</b>' : t < t0 - 0.5 ? '<b class="ok">iki atvykimo</b>' : `<b class="${goal && t - t0 > goal ? 'bad' : 'ok'}">${T(Math.max(0, t - t0))}</b>`;
    sc.inj.forEach(j => {
      const nm = PCAT.injName(j).name;
      if (j.k === 'bleed') { const g = (PCAT.locBy(j.loc) || [0, 0, 'limb'])[2]; if (g !== 'torso') M.push([nm + ' – kontrolė', d(j.ctl, g === 'limb' ? 60 : 180), g === 'limb' ? 'tikslas ≤ 1 min' : 'tikslas ≤ 3 min']); }
      if (j.k === 'ptx' || j.k === 'optx') M.push([nm + ' – dekompresija / tvarstis', d(j.ctl, 300), 'tikslas ≤ 5 min']);
      if (j.k === 'aw') M.push([nm + ' – atverta / užtikrinta', d(j.ctl, 120), 'tikslas ≤ 2 min']);
    });
    if (sc.inj.some(j => (j.k === 'bleed' && j.sev >= 0.45) || j.k === 'htx')) {
      M.push(['Pirmas kraujo vienetas', d(sc.tBlood, 900), 'tikslas ≤ 15 min']);
      const lim = sc.set === 'role1' ? 5400 : 10800;
      M.push(['TXA', sc.tTxa == null ? '<b class="bad">neskirta</b>' : `<b class="${sc.tTxa > lim ? 'bad' : 'ok'}">${T(sc.tTxa)} nuo sužeidimo</b>`, sc.set === 'role1' ? 'geriausia per 90 min' : 'ne vėliau 3 val.']);
    }
    if (sc.min && sc.min.sys < 900) M.push(['Mažiausias sAKS', `<b class="${sc.min.sys < 80 ? 'bad' : 'ok'}">${Math.round(sc.min.sys)} mm Hg</b>`, '']);
    if (sc.min) M.push(['Mažiausias SpO₂', `<b class="${sc.min.spo2 < 90 ? 'bad' : 'ok'}">${Math.round(sc.min.spo2)} %</b>`, '']);
    return M;
  }
  function mist(P) {
    const sc = P.sc, v = P.v || {}, F = findings(P);
    const tx = []; sc.log.filter(l => (l.kind || 'tx') === 'tx' && !l.star && !l.ev && !/^(probes|ecgon|spo2on|nibpon|tempon)$/.test(l.code || '') && !/^Naujas sužalojimas|komentaras|Atšaukta|Sustabdyta|Jau |būklė nesikeičia/.test(l.n)).forEach(l => { const k = l.pre ? l.n.replace(/^Iki atvykimo \(([A-Z]+)[^)]*\): /, '').split(' (')[0] + ' (' + l.by.toUpperCase() + ')' : l.n.split(' (')[0]; if (tx.indexOf(k) < 0) tx.push(k); });
    sc.inj.filter(j => j.tq0 != null).forEach(j => tx.push('TQ ' + (PCAT.locBy(j.loc) || [0, ''])[1].toLowerCase() + ' uždėtas prieš ' + Math.round((P.simt - j.tq0) / 60) + ' min'));
    const pat = sc.pat || {}, r1 = sc.set === 'role1';
    const need = []; if (sc.inj.some(j => (j.k === 'bleed' && (PCAT.locBy(j.loc) || [0, 0, ''])[2] === 'torso') || j.k === 'htx' || j.k === 'tam')) need.push('chirurgas'); if (sc.inj.some(j => j.k === 'bleed' || j.k === 'htx')) need.push('kraujas'); if (sc.inj.some(j => j.k === 'tbi' && j.sev >= 0.55)) need.push('neurochirurgija / KT'); if (sc.inj.some(j => j.k === 'aw' && j.state !== 'secured')) need.push('kvėpavimo takų užtikrinimas');
    return (r1 ? 'ATMISTER perdavimas (pagal ETC)' : 'MIST perdavimas (pagal MARCH)') + '\n' +
      (r1 ? `A – ${pat.age ? pat.age + ' m.' : 'amžius nežinomas'}${pat.kg ? ', ' + pat.kg + ' kg' : ''}${pat.allergy ? ', alergija: ' + pat.allergy : ''}\nT – sužeistas prieš ${Math.round(P.simt / 60)} min\n` : '') +
      `M – ${sc.mechN || 'nenurodyta'}\n` +
      `I – ${sc.inj.map(j => PCAT.injName(j).name.toLowerCase() + ' (' + (PCAT.STATES[j.state] || j.state).toLowerCase() + ')').join('; ') || 'nėra'}\n` +
      `S – ŠSD ${v.hr != null ? v.hr : '?'}, AKS ${v.sys != null ? v.sys + '/' + v.dia : '?'}, KD ${v.rr != null ? v.rr : '?'}, SpO₂ ${v.spo2 != null ? v.spo2 + ' %' : '?'}, AVPU ${F[1][1].split(' –')[0]}\n` +
      `T – ${tx.join('; ') || 'nesuteikta'}` + (r1 ? `\nE – atvykimas (laikas pagal situaciją)\nR – reikia: ${need.join(', ') || 'stebėjimo'}` : '');
  }
  function repHtml(P) {
    const sc = P.sc;
    const cv = curveSvg(sc);
    const hasM = (sc.phs || []).some(x => x.ph === 'medevac'), hasR = (sc.phs || []).some(x => x.ph === 'role1');
    let h = (cv ? '<section class="pnl"><h2>Sistolinis AKS per visą scenarijų</h2>' + cv + '<p class="muted">' + [hasM ? 'geltona brūkšninė – MEDEVAC tikslas ~100' : '', hasR ? 'mėlyna juosta – Role 1 tikslas 90–110 (gaivinama krauju)' : '', 'raudona – &lt; 70'].filter(Boolean).join('; ') + '.</p></section>' : '') + evalHtml(P) + handSum(sc) + '<section class="pnl"><h2>Pagrindiniai laikai <small class="tag pxtag">nuo komandos atvykimo</small></h2><div class="pxm">' + metrics(P).map(m => `<div><span>${E(m[0])}</span>${m[1]}<small>${E(m[2])}</small></div>`).join('') + '</div></section>';
    const txt = mist(P);
    h += `<section class="pnl"><h2>Perdavimas – etalonas aptarimui</h2><pre class="pxpre">${E(txt)}</pre>${btn('copy', null, 'Kopijuoti ataskaitą', 'pxb wide')}</section>`;
    const items = sc.log.map(l => ({ t: l.t, n: l.n, c: l.star ? 'star' : l.by === 'team' ? 'team' : 'ins' })).concat((P.cm || []).map(c => ({ t: c.t, n: '⚠ ' + c.title, c: 'cm' }))).sort((a, b) => a.t - b.t);
    h += '<section class="pnl"><h2>Eiga</h2><div class="pxtl">' + items.map(i => `<div class="${i.c}"><small>${T(i.t)}</small><span>${E(i.n)}</span></div>`).join('') + '</div><p class="muted">Rodiklių grafikas – skiltyje „Žurnalas“. Mėlyna – komanda, pilka – instruktorius, ★ – žymės.</p></section>';
    return h;
  }
  function handSum(sc) {
    const H = sc.hand || {}; if (!H.mist && !H.atm) return '';
    const f = (k, n, tot) => H[k] ? `<div><span>${n}</span><b class="${Object.values(H[k].m).filter(x => x === 1).length === tot ? 'ok' : 'bad'}">${Object.values(H[k].m).filter(x => x === 1).length} / ${tot}</b><small>pažymėta ${T(H[k].t)}</small></div>` : '';
    return '<section class="pnl"><h2>Perdavimai</h2><div class="pxm">' + f('mist', 'MIST (MEDEVAC → Role 1)', 4) + f('atm', 'ATMISTER (Role 1 → Role 2)', 8) + '</div></section>';
  }
  // ── apatinis meniu ir atšaukimas ──
  function railHtml(P) {
    return '<div class="pxrail" aria-label="MARCH-PAWS skyriai">' + PCAT.txFor(P.sc.set).map(g => btn('rail', g[0], g[0].replace('A2', 'AB').replace('Mon', '♥'), 'pxl', ` aria-label="${E(g[1])}"`)).join('') + '</div>';
  }
  const EFX = { o2: 'SpO₂ kils per 1–2 min', o2off: 'SpO₂ gali kristi', hpmk: 'temperatūra nebekris', warm: 'temperatūra kils', bvm: 'ventiliuojama', vent: 'ventiliuojama', bvmoff: 'nebeventiliuojama – stebėkite KD ir SpO₂', fluid: 'lašinama – stebėkite AKS', probes: 'monitorius vėl rodo' };
  function undoHtml(P) {
    const q = (P.q || []).slice(-1)[0];
    if (q) return `<div class="pxsnack"><span><small>${ic('clock')} Bus atlikta po ${q.left} s${P.q.length > 1 ? ' · laukia dar ' + (P.q.length - 1) : ''}</small><b>${E(q.n)}</b></span>${btn('undo', q.uid, 'Atšaukti', 'pxb')}</div>`;
    // ką tik atlikta – kas įvyko (būklė po veiksmo)
    const L = (P.sc && P.sc.log) || [], l = L[L.length - 1];
    if (!l || l.pre || l.star || P.simt - l.t > 15 || P.simt < l.t - 2 || /^Planuotas|perima|komentaras/.test(l.n)) return '';
    const j = l.iid && P.sc.inj.find(x => x.id === l.iid), fx = j ? (PCAT.STATES[j.state] || '') : EFX[l.code] || '';
    return `<div class="pxsnack ok"><span><small>${ic('check')} ${l.kind === 'ev' ? 'Įvykis' : 'Atlikta'} ${T(l.t)}</small><b>${E(l.n)}</b>${fx ? `<small class="pxfx">→ ${E(fx)}</small>` : ''}</span></div>`;
  }
  // laukimas: jungiamasi prie serverio / ruošiamas modelis – aiški būsena su laiku ir atšaukimu
  // sent – PRADĖTI išsiųstas, laukiama, kol monitorius patvirtins (scenarijaus nonce momentinėje nuotraukoje)
  let waitT = 0, sent = null, late = '';
  const SENT_S = 15;
  function waitHtml(P) {
    if (!waitT) waitT = (sent && sent.at) || Date.now();
    const sec = Math.round((Date.now() - waitT) / 1000), mon = !P || !P.sc, conn = P && P.st === 'conn', re = !mon && P.sc.on;
    const now = mon ? 0 : conn ? 1 : 2;
    const steps = re ? [['Ryšys su Pulse serveriu nutrūko', true], ['Monitorius jungiasi iš naujo' + (sec > 10 ? ' – serveris gali būti persikrovęs (iki 1–2 min.)' : ''), !conn], ['Sesija atkuriama', false]]
      : P && (P.local || P.sh) ? [[mon ? 'Komanda siunčiama monitoriui – laukiama atsakymo' : 'Monitorius gavo komandą', !mon], ['Paleidžiamas telefono modelis', now > 1], ['Ruošiama priešistorė' + (P.sc && P.sc.scen && P.sc.scen.mode === 'role1' ? ' ir MEDEVAC dalis' : ''), false]]
      : [[mon ? 'Komanda siunčiama monitoriui – laukiama atsakymo' : 'Monitorius gavo komandą', !mon], ['Monitorius jungiasi prie Pulse serverio' + (conn && sec > 10 ? ' – serveris pabunda (iki 1–2 min.)' : ''), now > 1], ['Pulse ruošia paciento modelį' + (P && P.ff ? ' ir prasuka laiką' : ''), false]];
    return '<section class="pnl pxwait"><h2>' + (re ? (P.local ? 'Atkuriamas modelis' : 'Atkuriamas ryšys su Pulse') : 'Pradedama') + '</h2><div class="pxspin" aria-hidden="true"></div>' +
      '<ol class="pxsteps">' + steps.map((s0, i) => `<li class="${s0[1] ? 'done' : i === now ? 'now' : ''}">${s0[1] ? '✓ ' : ''}${E(s0[0])}</li>`).join('') + '</ol>' +
      `<p><b>${E(mon ? '' : P.msg || '')}</b></p><p class="muted">Laukiama ${sec} s.${sec > 150 ? ' Ilgai – patikrinkite internetą monitoriaus telefone ir Pulse serverį (Nustatymai → Pulse serveris → Tikrinti ryšį).' : ''}</p>` +
      (re && P.fb ? btn('golocal', null, ic('phone') + ' Tęsti telefono modeliu', 'pxgo sm') + '<p class="muted pxc">Tas pats sužeistasis tęsiamas telefone be interneto: sužalojimai, gydymas ir laikas išlieka, rodikliai perskaičiuojami telefono modeliu ≈ (gali šoktelėti).</p>' : '') +
      (re ? btn('stop0', 'rep', 'Baigti scenarijų (ataskaita)', 'pxb wide') : btn('stop0', null, 'Atšaukti', 'pxb wide')) + '</section>';
  }
  function render(P, local, mver, probe, wide) {
    lastP = P; PR = probe || null; LOCAL = P && P.engSet ? P.engSet !== 'pulse' : SU.eng !== 'pulse';
    let pre = '';
    const cur = typeof VER !== 'undefined' ? VER : '';
    // mver: null – monitoriaus nuotraukos dar nėra; '' – monitorius siunčia nuotrauką be versijos (sena programėlė)
    if (!local && mver != null && (mver !== cur || !P || (P.st === 'run' && !P.sc && !P.scSame))) pre += `<div class="mira p1 pxwarn">⚠ Monitoriaus telefone kita programėlės versija (${E(mver || 'sena')}, čia ${E(cur)}). Atnaujinkite monitoriaus telefoną: uždarykite ir vėl atidarykite SIM (gali reikėti 2 kartų).</div>`;
    if (!local && mver == null) pre += '<div class="mira p2 pxwarn">Nėra ryšio su monitoriumi – prisijunkite (monitoriaus QR kodas arba kambario kodas), tada spauskite PRADĖTI.</div>';
    // PRADĖTI išsiųstas: laukti monitoriaus patvirtinimo; sena versija nonce neatsiunčia – priimama, jei ji pati pradėjo
    if (sent) {
      if (P && P.sc && (P.sc.nonce === sent.n || (P.sc.nonce == null && RUN.concat(['dead', 'err']).indexOf(P.st) >= 0))) sent = null;
      else if (Date.now() - sent.at > SENT_S * 1000) { sent = null; waitT = 0; late = 'Monitorius per ' + SENT_S + ' s nesureagavo į komandą PRADĖTI. Tikriausiai monitoriaus telefone sena SIM versija arba nutrūko ryšys – atnaujinkite monitoriaus telefoną (uždarykite ir vėl atidarykite SIM) ir bandykite dar kartą.'; }
      else return pre + waitHtml(P && P.sc && P.sc.nonce === sent.n ? P : null);
    }
    if (P && P.sc && (P.st === 'load' || P.st === 'conn')) return pre + headHtml(P) + waitHtml(P);
    waitT = 0;
    if (late && P && P.sc && RUN.concat(['dead']).indexOf(P.st) >= 0) late = '';   // monitorius vis dėlto pradėjo
    if (late) pre += `<div class="mira p1 pxwarn">⚠ ${E(late)}</div>`;
    if (P && P.st === 'err' && P.msg) pre += `<div class="mira p1 pxwarn">✕ ${E(P.msg)}</div>`;
    if (P && P.st === 'off' && P.sc && P.sc.lost) pre += `<div class="mira p1 pxwarn">⚠ ${E(P.msg || 'Pulse sesija prarasta – pradėkite iš naujo.')}</div>` + (P.fb ? btn('golocal', null, ic('phone') + ' Tęsti telefono modeliu', 'pxgo sm') + '<p class="muted pxc">Tas pats sužeistasis tęsiamas telefone: sužalojimai, gydymas ir laikas išlieka, rodikliai perskaičiuojami ≈.</p>' : '');
    const live = P && P.sc && (RUN.indexOf(P.st) >= 0 || P.st === 'dead');
    if (!live) return pre + (P && P.sc && P.sc.end != null && view === 'rep' ? headHtml(P) + repHtml(P) + btn('newsc', null, ic('plus') + ' Naujas scenarijus', 'pxgo') : wizardHtml(P, local));
    const sc = P.sc, nk = sc.nonce || '';
    if (sc.ph === 'role1' && sc.r1t0 != null && seenR1 !== nk + sc.r1t0) { seenR1 = nk + sc.r1t0; LSs('sim-pu-r1', seenR1); view = 'recv'; }
    if (view === 'tx' || view === 'all') view = 'proc';
    if (view === 'hand') view = 'pt';
    // plačiame ekrane (planšetė, kompiuteris): kairėje – rodikliai, būklė ir eiga; dešinėje – veiksmų skiltys
    if (wide) {
      const rv = view === 'pt' ? 'proc' : view;
      const rbody = rv === 'proc' ? procHtml(P) : rv === 'med' ? medHtml(P) : rv === 'ev' ? evHtml(P) : rv === 'rep' ? repHtml(P) : rv === 'recv' && sc.set === 'role1' ? recvHtml(P) : procHtml(P);
      const v0 = view; view = 'pt'; const head = headHtml(P); view = v0;
      return pre + '<div class="pxw pxwide"><div class="pxcolL">' + head + statusHtml(P) + eigaHtml(P) + '</div><div class="pxcolR">' + navHtml(P, true) + rbody + '<div class="pxbot">' + undoHtml(P) + '</div></div></div>';
    }
    const body = view === 'proc' ? procHtml(P) : view === 'med' ? medHtml(P) : view === 'ev' ? evHtml(P) : view === 'rep' ? repHtml(P) : view === 'recv' && sc.set === 'role1' ? recvHtml(P) : statusHtml(P);
    return pre + '<div class="pxw">' + headHtml(P) + body + '<div class="pxbot">' + undoHtml(P) + navHtml(P) + '</div></div>';
  }
  // eigos santrauka (plačiame ekrane – po būkle)
  function eigaHtml(P) {
    const L = ((P.sc && P.sc.log) || []).filter(l => !/komentaras/.test(l.n)).slice(-10).reverse();
    return L.length ? '<section class="pnl"><h2>Eiga</h2><div class="pxtl">' + L.map(l => `<div class="${l.star ? 'star' : l.by === 'team' ? 'team' : 'ins'}"><small>${T(l.t)}</small><span>${E(l.n)}</span></div>`).join('') + '</div></section>' : '';
  }

  // ── komandos gydymas monitoriuje: neutralios kūno vietos ir veiksmai (nerodo, kas sužalota ar kokia būklė) ──
  const SITES_B = { limb: [['tq', 'Turniketas'], ['pack', 'Tamponavimas'], ['pdress', 'Spaudžiamasis tvarstis']], junc: [['pack', 'Tamponavimas'], ['jtq', 'Jungties turniketas']], soft: [['pack', 'Tamponavimas'], ['pdress', 'Spaudžiamasis tvarstis']] };
  function teamSites(P) {
    const sc = P.sc, set = sc.set, S = [], seen = {};
    sc.inj.filter(j => j.k === 'bleed' && !j.hideMist).forEach(j => { const L = PCAT.locBy(j.loc) || [j.loc, String(j.loc || ''), 'limb']; if (!SITES_B[L[2]] || seen[j.loc]) return; seen[j.loc] = 1; S.push(['b:' + j.loc, L[1].replace(/ \(.*\)/, ''), SITES_B[L[2]]]); });
    ['R', 'L'].forEach(sd => S.push(['ch:' + sd, 'Krūtinė ' + (sd === 'R' ? 'D' : 'K'), [['ndc', 'Adatinė dekompresija'], ['seal', 'Krūtinės lipdukas'], ['burp', 'Atpūsti lipduką']].concat(set === 'role1' ? [['fthor', 'Pirštinė torakostomija'], ['tube', 'Krūtinės drenas']] : [])]));
    S.push(['aw', 'Kvėpavimo takai', [['pos', 'Atlošti / stumti žandikaulį'], ['npa', 'NPA'], ['suct', 'Atsiurbti'], ['sga', 'i-gel'], ['cric', 'Krikotiroidotomija']].concat(set === 'role1' ? [['ett', 'Intubacija (RSI)']] : [])]);
    if (set === 'role1') S.push(['hrt', 'Širdis', [['pcd', 'Perikardiocentezė']]]);
    return S;
  }
  function sitesHtml(P) {
    return teamSites(P).map(([k, n, A]) => `<p class="lbl pxlb">${E(n)}</p><div class="pxacts">` + A.map(([a, l]) => { const nm = l + ' – ' + n, pl = pend(P, nm); return `<button class="pxa${pl != null ? ' pend' : ''}" data-act="px" data-k="site" data-x="${E(k + '|' + a)}" data-n="${E(nm)}" data-by="team"${pl != null ? ' disabled' : ''}><b>${E(l)}</b>${pl != null ? pendS(pl) : ''}</button>`; }).join('') + '</div>').join('');
  }
  // ── apatiniai lapai ──
  function sheetEl() { let el = document.getElementById('pxs'); if (!el) { el = document.createElement('div'); el.id = 'pxs'; document.body.appendChild(el); } return el; }
  function openSheet(kind, data) { sheet = Object.assign({ kind }, data || {}); drawSheet(); }
  function closeSheet() { sheet = null; const el = document.getElementById('pxs'); if (el) el.innerHTML = ''; }
  function drawSheet() {
    if (!sheet) return closeSheet();
    const P = lastP || {}, set = (P.sc && P.sc.set) || SU.set;
    let title = '', body = '', foot = '';
    const seg = (k, opts, cur) => '<div class="pxseg">' + opts.map(o => `<button class="pxsg${cur == o[0] ? ' on' : ''}" data-act="px" data-k="${k}" data-x="${E(o[0])}"${o[2] ? ' disabled' : ''}><b>${E(o[1])}</b>${o[3] ? `<small>${E(o[3])}</small>` : ''}</button>`).join('') + '</div>';
    if (sheet.kind === 'inj') {
      title = sheet.k ? (PCAT.injBy(sheet.k) || {}).n : 'Naujas sužalojimas';
      if (!sheet.k) body = '<div class="pxgrid">' + PCAT.INJ.map(t => { const ok = !t.sup || !P.sup || P.sup.indexOf(t.sup) >= 0; return `<button class="pxe" data-act="px" data-k="si-k" data-x="${t.k}"${ok ? '' : ' disabled'}><b>${t.ico} ${E(t.n)}${apxB('inj:' + t.k)}</b>${ok ? (PCAT.apx('inj:' + t.k) ? '<small class="apxs">≈ Pulse neturi – apytiksliai</small>' : '') : '<small>nepalaikoma</small>'}</button>`; }).join('') + '</div>';
      else {
        const t = PCAT.injBy(sheet.k);
        body += apxB('inj:' + sheet.k, 1);
        body += '<p class="lbl pxlb">Sunkumas</p>' + seg('si-sev', (t.sevs || PCAT.SEV).map(s => [s[2], s[1], 0, sheet.k === 'bleed' && SEVML[s[0]] ? '~' + SEVML[s[0]] + ' ml/min' : '']), sheet.sev) + (sheet.k === 'bleed' ? '<p class="muted">Per 10 min: lengvas ~150 ml (rodikliai beveik nesikeičia), vidutinis ~400 ml, sunkus ~1 l (ŠSD ↑), masyvus ~2,5 l (šokas). Galūnėms; rankoms – mažiau.</p>' : '');
        if (t.pick.indexOf('side') >= 0) body += '<p class="lbl pxlb">Pusė</p>' + seg('si-side', PCAT.SIDES, sheet.side);
        if (t.pick.indexOf('loc') >= 0) {
          const grp = [['limb', 'Galūnės – galima turniketas'], ['junc', 'Jungtys (kirkšnis, pažastis) – jungties turniketas'], ['torso', 'Liemuo – nesuspaudžiamas'], ['soft', 'Kita']];
          const avail = l => !P.hemc || !P.hemc.length || P.hemc.indexOf(PCAT.cmpOf(l)) >= 0;
          body += grp.map(g => `<p class="lbl pxlb">${g[1]}</p><div class="pxgrid">` + PCAT.LOCS.filter(l => l[2] === g[0] && avail(l[0])).map(l => `<button class="pxsg${sheet.loc === l[0] ? ' on' : ''}" data-act="px" data-k="si-loc" data-x="${l[0]}"><b>${E(l[1])}</b></button>`).join('') + '</div>').join('');
        }
        const ready = sheet.sev != null && (t.pick.indexOf('loc') < 0 || sheet.loc) && (t.pick.indexOf('side') < 0 || sheet.side);
        const miss = [sheet.sev == null ? 'sunkumą' : '', t.pick.indexOf('side') >= 0 && !sheet.side ? 'pusę' : '', t.pick.indexOf('loc') >= 0 && !sheet.loc ? 'vietą' : ''].filter(Boolean);
        foot = (sheet.mode === 'edit' ? btn('sh-x', null, 'Atšaukti', 'pxb') : btn('si-back', null, '‹ Atgal', 'pxb')) + btn('si-ok', null, ready ? (sheet.mode === 'setup' ? 'Pridėti' : sheet.mode === 'edit' ? 'Išsaugoti' : 'Sukelti dabar') : 'Pasirinkite ' + miss.join(', '), 'pxgo sm', ready ? '' : ' disabled');
      }
    } else if (sheet.kind === 'card') {
      const j = P.sc && P.sc.inj.find(x => x.id === sheet.iid);
      title = j ? INJS[j.k] || j.k : 'Sužalojimas';
      body = j ? cardHtml(P, j) : '<p class="muted">Sužalojimas nerastas.</p>';
    } else if (sheet.kind === 'tgt') {
      title = PCAT.PSHORT[sheet.code] || sheet.code;
      body = '<p class="muted mt0">Kur?</p>' + (P.sc ? procTargets(P, sheet.code) : []).map(x => `<button class="pxrow" data-act="px" data-k="card" data-x="${x.j.id}|${x.A[0]}">${ic(INJIC[x.j.k] || 'plus')}<span><b>${E(where(x.j) || INJS[x.j.k])}</b><small>${E(PCAT.injName(x.j).name)} · ${E(PCAT.STATES[x.j.state] || '')}</small></span><i>›</i></button>`).join('');
    } else if (sheet.kind === 'pat') {
      title = 'Pacientas';
      body = '<p class="lbl pxlb">Fiziologinis profilis (Pulse)</p><div class="pxgrid">' + PCAT.PATIENTS.map(p => `<button class="pxsg${SU.pat.state === p[0] ? ' on' : ''}" data-act="px" data-k="sp-st" data-x="${p[0]}"><b>${E(p[1])}</b><small>${E(p[2])}</small></button>`).join('') + '</div>' +
        `<label class="rl">Vardas / šaukinys<input class="inp" id="sp-name" value="${E(SU.pat.name)}" autocomplete="off"></label>` +
        `<div class="pxtwo"><label class="rl">Amžius<input class="inp" id="sp-age" inputmode="numeric" value="${E(SU.pat.age)}"></label><label class="rl">Svoris, kg<input class="inp" id="sp-kg" inputmode="numeric" value="${E(SU.pat.kg)}"></label></div>` +
        `<label class="rl">Alergijos<input class="inp" id="sp-al" value="${E(SU.pat.allergy)}" autocomplete="off" placeholder="nėra"></label><p class="muted">Svoris naudojamas dozėms mg/kg; profilis lemia kraujo tūrį ir fiziologiją.</p>`;
      foot = btn('sp-ok', null, 'Išsaugoti', 'pxgo sm');
    } else if (sheet.kind === 'o2') {
      title = 'Deguonis';
      const D = PCAT.O2DEV.find(d => d[0] === sheet.dev) || PCAT.O2DEV[0];
      body = seg('so-dev', PCAT.O2DEV.map(d => [d[0], d[1], 0, d[2][0] + '–' + d[2][d[2].length - 1] + ' l/min']), D[0]) +
        '<p class="lbl pxlb">Srautas, l/min</p><div class="pxseg n8">' + [1, 2, 4, 6, 8, 10, 12, 15].map(f => `<button class="pxsg${sheet.flow === f ? ' on' : ''}${D[2].indexOf(f) < 0 ? ' dim' : ''}" data-act="px" data-k="so-fl" data-x="${f}"><b>${f}</b></button>`).join('') + '</div>' +
        '<p class="muted">Pilki skaičiai – ne šio prietaiso srautas.</p>' + (P.sc && P.sc.o2 ? `<p class="muted">Dabar: ${E(P.sc.o2.n)} ${P.sc.o2.flow} l/min</p>` : '');
      foot = btn('so-ok', null, 'Atlikti', 'pxgo sm', sheet.flow ? '' : ' disabled');
    } else if (sheet.kind === 'fluid') {
      title = 'Kraujas / skysčiai';
      const comp = P.comp || [];
      body = '<div class="pxgrid">' + PCAT.FLUIDS.map(f => { const has = !comp.length || comp.indexOf(f[0]) >= 0, alt = !LOCAL && !!PCAT.apx('fl:' + f[0]); return `<button class="pxsg${sheet.cmp === f[0] ? ' on' : ''}" data-act="px" data-k="sf-c" data-x="${f[0]}"${has || alt ? '' : ' disabled'}><b>${E(f[1])}${alt ? '<span class="apx">≈</span>' : ''}</b>${alt ? '<small class="apxs">Pulse neturi – lašinamas NaCl</small>' : !has ? '<small>Pulse neturi – neprieinama</small>' : ''}</button>`; }).join('') + '</div>' +
        '<p class="lbl pxlb">Tūris</p>' + seg('sf-v', PCAT.VOLS.map(v => [v, v + ' ml']), sheet.ml) +
        '<p class="lbl pxlb">Greitis</p>' + seg('sf-r', PCAT.RATES.map(r => [r[0], r[1]]), sheet.rate).replace('class="pxseg"', 'class="pxseg wrap"') +
        (P.sc && P.sc.set === 'medevac' && /Blood|PackedRBC|Plasma/.test(sheet.cmp || '') ? `<p class="muted">Kraujo atsargos: ${Math.max(0, P.sc.kit.max - Math.ceil(P.sc.kit.used))} / ${P.sc.kit.max} vnt.</p>` : '');
      foot = btn('sf-ok', null, 'Pradėti lašinti', 'pxgo sm', sheet.cmp && sheet.ml && sheet.rate ? '' : ' disabled');
    } else if (sheet.kind === 'drug') {
      const L = PCAT.drugsFor(set).filter(d => !sheet.grp || d.g === sheet.grp);
      if (!sheet.id) {
        title = sheet.grp || 'Vaistai';
        const G = []; L.forEach(d => { if (G.indexOf(d.g) < 0) G.push(d.g); });
        body = G.map(g => `<p class="lbl pxlb">${E(g)}</p><div class="pxgrid">` + L.filter(d => d.g === g).map(d => `<button class="pxsg" data-act="px" data-k="sd-id" data-x="${d.id}"><b>${E(d.n)}</b>${LOCAL ? (PLOCAL.fx(d.id) ? '' : '<small class="apxs"><span class="apx">≈</span> tik žurnale</small>') : !d.pulse || PCAT.apx('drug:' + d.id) ? `<small class="apxs"><span class="apx">≈</span> ${d.pulse ? 'apytiksliai' : d.lo ? 'tik žurnale' : 'Pulse neturi – tik žurnale'}</small>` : '<small>Pulse skaičiuoja</small>'}</button>`).join('') + '</div>').join('') + `<p class="muted">Pagal ${E(PCAT.SETTINGS[set].src)} gidą.</p>`;
      } else {
        const D = PCAT.drugBy(sheet.id, set), kg = +((P.sc && P.sc.pat && P.sc.pat.kg) || SU.pat.kg || 80);
        title = D.n;
        const opts = [];
        D.r.forEach(r => r[1].forEach(v => opts.push({ route: r[0], dose: v, unit: r[2], l: num(v) + ' ' + r[2] + ' ' + r[0] })));
        D.kg.forEach(k => { let v = k[1] * kg, u = 'mg'; if (v < 1) { v = Math.round(v * 1000); u = 'mcg'; } else v = Math.round(v * 10) / 10; if (k[1] >= 100) { v = Math.round(k[1] * kg / 100) / 10; u = 'g'; } u += k[3] || ''; opts.push({ route: k[0], dose: v, unit: u, l: num(v) + ' ' + u + ' ' + k[0], s: k[2] + ' × ' + kg + ' kg' }); });
        body = (D.pulse && !LOCAL ? apxB('drug:' + D.id, 1) : '') + '<p class="muted mt0">Palieskite dozę – suleidžiama iš karto (5 s galima atšaukti).</p><div class="pxgrid">' + opts.map((o, i) => { const ap = !LOCAL && D.pulse && PCAT.apx('route:' + o.route); return `<button class="pxsg${sheet.oi === i ? ' on' : ''}" data-act="px" data-k="sd-o" data-x="${i}"><b>${ap ? '<span class="apx">≈</span> ' : ''}${E(o.l)}</b>${o.s ? `<small>${E(o.s)}</small>` : ''}${ap ? `<small class="apxs">≈ ${E(ap)}</small>` : ''}</button>`; }).join('') + '</div>' +
          (D.note ? `<p class="muted">${E(D.note)}</p>` : '') + (LOCAL ? (PLOCAL.fx(D.id) ? '' : '<p class="apxt"><span class="apx">≈</span> Telefono modelyje apytiksliai: šio vaisto modelis neskaičiuoja – rodikliai nesikeičia, veiksmas žymimas tik žurnale.</p>') : D.pulse ? '' : D.lo ? '<p class="apxt"><span class="apx">≈</span> Modelyje tik žurnale (žr. pastabą).</p>' : '<p class="apxt"><span class="apx">≈</span> Pulse šio vaisto neturi – modelis nereaguoja, veiksmas žymimas tik žurnale.</p>');
        sheet.opts = opts;
        foot = sheet.fixed ? '' : btn('sd-back', null, '‹ Atgal', 'pxb');
      }
    } else if (sheet.kind === 'confirm' && sheet.what === 'dead') {
      title = 'Pacientas atvyks be pulso';
      body = `<p class="pxcf">${ic('heart', 'xl')}<span>Pagal prognozę pacientas atvykus jau ${progBad(sheet.v) === 'dead' ? 'be pulso (širdies sustojimas / mirtis)' : 'beveik be pulso'}. Grįžkite ir pažymėkite pagalbą iki atvykimo (pvz. turniketą) arba sutrumpinkite laiką – arba pradėkite vis tiek (pvz. gaivinimo treniruotei).</span></p>`;
      foot = btn('sh-x', null, 'Grįžti', 'pxb') + btn('start', 'force', ic('play') + ' Pradėti vis tiek', 'pxgo sm red');
    } else if (sheet.kind === 'confirm') {
      const ar = sheet.what === 'arrest';
      title = ar ? (sheet.code === 'vf' ? 'Skilvelių virpėjimas' : 'Asistolija') : 'Baigti scenarijų?';
      body = `<p class="pxcf">${ic(ar ? 'heart' : 'stop', 'xl')}<span>${ar ? 'Sukelti širdies sustojimą dabar?' : 'Modeliavimas bus sustabdytas, atsidarys ataskaita.'}</span></p>`;
      foot = btn('sh-x', null, 'Atšaukti', 'pxb') + btn('cf-ok', null, ar ? 'Sukelti' : ic('stop') + ' Baigti', 'pxgo sm red');
    } else if (sheet.kind === 'xfer') {
      title = 'Perduoti į Role 1';
      body = [['skip', 'clock', 'Pervežimas +3 min'], ['reprobe', 'wave', 'Jutikliai prijungiami iš naujo'], ['team2', 'user', 'Kita komanda']].map(o => `<button class="pxrow" data-act="px" data-k="xf-t" data-x="${o[0]}">${ic(o[1])}<span><b>${o[2]}</b></span><i>${sheet[o[0]] ? ic('check') : '–'}</i></button>`).join('') + '<p class="muted">Toliau – Role 1 gidas, kraujo bankas 6 vnt., tikslas sAKS ≈ 100 (90–110) gaivinant krauju, GST – ≥ 110. Jutikliai prijungiami iš naujo – komanda pažymi „Jutikliai prijungti“ monitoriaus „＋ Gydymas“.</p>';
      foot = btn('sh-x', null, 'Atšaukti', 'pxb') + btn('xf-ok', null, ic('tent') + ' Perduoti', 'pxgo sm');
    } else if (sheet.kind === 'team') {
      title = 'Gydymas (komanda)';
      // monitorių mato mokiniai: tik kūno vietos ir komandos veiksmai (be diagnozių ir būsenų), komandos pažymėtas deguonis / infuzijos,
      // tik komandos laukiantys veiksmai (instruktoriaus įvykiai nerodomi)
      const sc = P.sc, vis = sc ? Object.assign({}, sc, { o2: sc.vo2 !== undefined ? sc.vo2 : sc.o2, inf: sc.vinf || sc.inf }) : null;
      const PT = Object.assign({}, P, { sc: vis, q: (P.q || []).filter(x => x.by === 'team') });
      body = sc ? '<p class="muted mt0">Pažymėkite, ką atlikote – įvyks po 5 s (atšaukti – juostoje).</p>' + sitesHtml(PT) + txHtml(PT, 'team') + medHtml(PT, 'team') : '<p class="muted">Scenarijus nevyksta.</p>';
    }
    sheetEl().innerHTML = `<div class="pxs-bg" data-act="px" data-k="sh-x"></div><div class="pxs" role="dialog" aria-label="${E(title)}"><div class="pxs-h"><b>${E(title)}</b><button class="ib" data-act="px" data-k="sh-x" aria-label="Uždaryti">✕</button></div><div class="pxs-b">${body}</div>${foot ? '<div class="pxs-f">' + foot + '</div>' : ''}</div>`;
  }

  // ── paspaudimai: grąžina komandą monitoriui (arba null) ──
  const vib = () => { try { navigator.vibrate && navigator.vibrate(20); } catch (e) {} };
  function startCmd() {
    const c = PULSE.cfg();
    SU.pat.state = pulseState();
    const mechN = SU.inj.length ? SU.inj.map(j => PCAT.injName(j).name.split(' – ')[0]).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2).join(' + ') : 'Sveikas';
    const inj = keyed();
    // numatytasis adresas ir žetonas nesiunčiami (monitorius juos turi) – tik savi
    return Object.assign({ c: 'pulse', op: 'start', eng: SU.eng, nonce: sent ? sent.n : '', ff: SU.ff, pre: PCAT.preOps(inj, SU.pre, SU.ff, SU.set), sc: { set: SU.set, pat: SU.pat, mech: 'wiz', mechN, inj } },
      c.url && c.url !== PULSE.DEF_URL ? { url: c.url } : {}, c.token && c.token !== PULSE.DEF_TOKEN ? { token: c.token } : {},
      { sens: SU.sens === 'on' ? 'on' : 'team' },
      SU.scen && PSCEN.get(SU.scen) ? { scen: { id: SU.scen, mode: SU.mode || 'chain', out: SU.out || 'typ', auto: SU.auto !== false, team2: SU.mode === 'chain' && !!SU.team2 }, pre: [] } : {});
  }
  function txAct(x, by, C) {
    const P = lastP || {}, it = PCAT.TX.flatMap(g => g[2]).find(i => i[0] === x); if (!it) return null;
    if (it[2] === 'o2') { openSheet('o2', { dev: P.sc && P.sc.o2 ? P.sc.o2.dev : 'NonRebreatherMask', flow: P.sc && P.sc.o2 ? P.sc.o2.flow : 15, by }); return null; }
    if (it[2] === 'fluid') { openSheet('fluid', { cmp: (P.comp || []).indexOf('Blood') >= 0 || !P.comp ? 'Blood' : 'Saline', ml: P.sc && P.sc.set === 'medevac' ? 500 : 500, rate: 'pb', by }); return null; }
    if (it[2] === 'drug') { openSheet('drug', { by }); return null; }
    if (it[2] === 'drug:abx') { openSheet('drug', { grp: 'Antibiotikai', by }); return null; }
    if (it[2] && it[2].indexOf('drug:') === 0) { openSheet('drug', { id: it[2].slice(5), fixed: 1, by }); return null; }
    closeSheetIfTeam();
    return C({ op: 'tx', code: x, n: it[1] });
  }
  function click(el) {
    const k = el.dataset.k, x = el.dataset.x, by = el.dataset.by || (sheet && sheet.kind === 'team' ? 'team' : 'instr'), P = lastP || {};
    const C = o => { vib(); return Object.assign({ c: 'pulse', by }, o); };
    switch (k) {
      // pasiruošimas
      case 'su-set': SU.set = x; saveSU(); rerender(); return null;
      case 'wz': { let n = Math.max(1, Math.min(5, +x)); if (SU.scen && n > 1 && n < 5) n = n > (SU.step || 1) ? 5 : 1; SU.step = n; saveSU(); rerender(); scrollTop(); return null; }
      case 'su-scen': SU.scen = SU.scen === x ? '' : x; if (SU.scen) { SU.set = 'medevac'; if (SU.eng === 'manual') SU.eng = 'local'; } saveSU(); vib(); rerender(); return null;
      case 'su-mode': SU.mode = x; saveSU(); rerender(); return null;
      case 'su-out': SU.out = x; saveSU(); rerender(); return null;
      case 'su-auto': SU.auto = !SU.auto; saveSU(); rerender(); return null;
      case 'su-team2': SU.team2 = !SU.team2; saveSU(); rerender(); return null;
      case 'su-sens': SU.sens = x === 'on' ? 'on' : 'team'; saveSU(); rerender(); return null;
      case 'sens': { const on = !sOn(x); vib(); return C({ op: 'sens', k: x, on, by: on ? 'team' : 'instr' }); }
      case 'wz-inj': { if (SU.inj.some(j => j.k === x)) SU.inj = SU.inj.filter(j => j.k !== x); else SU.inj.push(injDef(x)); preClean(); saveSU(); vib(); rerender(); return null; }
      case 'su-edit': { const j = SU.inj[+x]; if (!j) return null; openSheet('inj', { mode: 'edit', idx: +x, k: j.k, sev: j.sev, loc: j.loc || null, side: j.side || null }); return null; }
      case 'pre-t': { if (SU.pre[x] != null) delete SU.pre[x]; else { const [u, code] = x.split(':'), ffm = Math.round((SU.ff || 0) / 60), j = SU.inj.find(z => z.uid === u), A = u === 'g' ? PCAT.PRE_GEN.find(a => a[0] === code) : j && PCAT.preInj(j).find(a => a[0] === code); SU.pre[x] = Math.min(ffm, A ? A[3] : 5); } saveSU(); vib(); rerender(); return null; }
      case 'ptg': openSheet('tgt', { code: x }); return null;
      case 'icard': openSheet('card', { iid: x }); return null;
      case 'wz-set': SU.set = x; SU.scen = ''; SU.step = 2; saveSU(); rerender(); scrollTop(); return null;
      case 'wz-sex': SU.pat.sex = x; saveSU(); rerender(); return null;
      case 'wz-healthy': SU.inj = []; preClean(); saveSU(); rerender(); return null;
      case 'si-k0': { const t = PCAT.injBy(x), S0 = t.sevs || PCAT.SEV; openSheet('inj', { mode: 'setup', k: x, sev: S0[Math.min(2, S0.length - 1)][2], loc: t.pick.indexOf('loc') >= 0 ? 'RightLeg' : null, side: t.pick.indexOf('side') >= 0 ? 'R' : null }); return null; }
      case 'newsc': view = 'pt'; LSs('sim-pu-view', view); SU.step = 1; saveSU(); rerender(); scrollTop(); return null;
      case 'stopask': openSheet('confirm', { what: 'stop' }); return null;
      case 'arrask': openSheet('confirm', { what: 'arrest', code: x }); return null;
      case 'xferask': openSheet('xfer', { skip: 1, reprobe: 1, team2: P.sc && P.sc.scen && P.sc.scen.team2 ? 1 : 0 }); return null;
      case 'xf-t': sheet[x] = sheet[x] ? 0 : 1; drawSheet(); return null;
      case 'xf-ok': { const o = { op: 'phase', to: 'role1', skip: sheet.skip ? 180 : 0, reprobe: !!sheet.reprobe, team2: !!sheet.team2 }; closeSheet(); view = 'recv'; LSs('sim-pu-view', view); return C(o); }
      case 'cf-ok': { const w = sheet.what, code = sheet.code; closeSheet(); if (w === 'stop') { view = 'rep'; LSs('sim-pu-view', view); return C({ op: 'stop' }); } return C({ op: 'ev', code }); }
      case 'su-eng': SU.eng = x; LOCAL = x !== 'pulse'; saveSU(); if (x === 'pulse') PULSE.wake(() => rerender()); rerender(); return null;
      case 'wake': PULSE.wake(() => rerender()); rerender(); return null;
      case 'adv': {
        const a = ADV[+x]; if (!a || !a.act) return null; const A = a.act;
        if (A.k === 'card') { const [iid, ac] = A.x.split('|'); return C({ op: 'card', iid, a: ac }); }
        if (A.k === 'tx') return txAct(A.x, by, C);
        if (A.k === 'drug') { openSheet('drug', { id: A.id, fixed: 1, by, oi: 0 }); return null; }
        if (A.k === 'fluid') { openSheet('fluid', { cmp: 'Blood', ml: 500, rate: 'pb', by }); return null; }
        if (A.k === 'ev') return C({ op: 'ev', code: A.x });
        if (A.k === 'view') { view = A.x; LSs('sim-pu-view', view); rerender(); scrollTop(); }
        return null;
      }
      case 'hm': { const sc = P.sc; if (!sc) return null; const kind = sc.set === 'role1' ? 'atm' : 'mist', key = (sc.nonce || '') + kind, [k, val] = x.split('|'); const M = HM[key] = HM[key] || {}; M[k] = M[k] === +val ? null : +val; Object.keys(HM).filter(z => z !== key && z.indexOf(sc.nonce || '#') !== 0).forEach(z => delete HM[z]); LSs('sim-pu-hm', HM); rerender(); return C({ op: 'hand', kind, m: M }); }
      case 'ho': HO[x] = HO[x] ? 0 : 1; LSs('sim-pu-ho', HO); rerender(); return null;
      case 'torole1': view = 'recv'; LSs('sim-pu-view', view); return C({ op: 'phase', to: 'role1', skip: HO.skip ? 180 : 0, reprobe: !!HO.reprobe, team2: !!HO.team2 });
      case 'recvok': view = 'pt'; LSs('sim-pu-view', view); rerender(); scrollTop(); return null;
      case 'sev': return C({ op: 'sev', id: x });
      case 'sd-open': openSheet('drug', { id: x, fixed: 1, by }); return null;
      case 'sf-open': openSheet('fluid', { cmp: x, ml: 500, rate: 'pb', by }); return null;
      case 'auto': return C({ op: 'auto', on: x === '1' });
      case 'su-mech': SU.mech = x; SU.inj = mechBy(x)[3].map(j => Object.assign({}, j)); saveSU(); rerender(); return null;
      case 'su-del': SU.inj.splice(+x, 1); preClean(); saveSU(); rerender(); return null;
      case 'su-ff': SU.ff = +x; saveSU(); rerender(); return null;
      case 'start': if (x !== 'force') { const pv = preview(); if (progBad(pv)) { openSheet('confirm', { what: 'dead', v: pv }); return null; } } else closeSheet();
        view = 'pt'; LSs('sim-pu-view', view); cmOpen = false; late = ''; sent = { at: Date.now(), n: Math.random().toString(36).slice(2, 8) }; return C(startCmd());
      case 'resume': return C({ op: 'resume' });
      case 'golocal': view = 'pt'; LSs('sim-pu-view', view); return C({ op: 'local' });
      case 'stop0': waitT = 0; sent = null; if (x === 'rep') { view = 'rep'; LSs('sim-pu-view', view); } return C({ op: 'stop' });
      case 'view': view = x; LSs('sim-pu-view', view); rerender(); scrollTop(); return null;
      // eiga
      case 'pause': return C({ op: 'pause', on: x === '1' });
      case 'speed': { const L = [1, 2, 5]; return C({ op: 'speed', x: L[(L.indexOf(+x) + 1) % L.length] }); }
      case 'skip': return C({ op: 'skip', s: +x });
      case 'mark': toast2('★ Pažymėta aptarimui'); return C({ op: 'mark', x: 'Žymė aptarimui' });
      case 'stop': view = 'rep'; LSs('sim-pu-view', view); return C({ op: 'stop' });
      case 'cm': cmOpen = !cmOpen; rerender(); return null;
      case 'rail': { const s = document.getElementById('pxg-' + x); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); return null; }
      case 'card': { const [iid, a] = x.split('|'); closeSheetIfTeam(); if (sheet && (sheet.kind === 'card' || sheet.kind === 'tgt') && !/^sev/.test(a)) closeSheet(); return C({ op: 'card', iid, a }); }
      case 'site': { const i = String(x).indexOf('|'); closeSheetIfTeam(); return C({ op: 'site', site: x.slice(0, i), a: x.slice(i + 1), n: el.dataset.n || '' }); }
      case 'rep': { const r = REC[+x]; if (!r) return null; return C(r.code === 'o2' ? { op: 'tx', code: 'o2', p: r.p, n: 'Deguonis ' + r.p.flow + ' l/min' } : { op: 'tx', code: r.code, p: r.p, n: r.n }); }
      case 'ev': { if (x === 'newbleed') { openSheet('inj', { mode: 'live', k: 'bleed' }); return null; } if (x === 'newinj') { openSheet('inj', { mode: 'live' }); return null; } return C({ op: 'ev', code: x }); }
      case 'istop': return C({ op: 'istop', cmp: x });
      case 'undo': return C({ op: 'undo', uid: x });
      case 'team': lastP = PULSE.status(); openSheet('team'); vib(); return null;
      case 'copy': { const txt = mist(P) + '\n\n' + metrics(P).map(m => m[0] + ': ' + m[1].replace(/<[^>]+>/g, '')).join('\n'); (async () => { let ok = false; try { ok = typeof copyText === 'function' ? await copyText(txt) : false; } catch (e) { ok = false; } toast2(ok ? 'Nukopijuota' : 'Nepavyko nukopijuoti – pažymėkite tekstą ataskaitoje'); })(); return null; }
      case 'tx': return txAct(x, by, C);
      case 'o2q': { closeSheetIfTeam(); if (x === 'off') return C({ op: 'tx', code: 'o2off', n: 'Deguonis nuimtas' }); const [dev, fl] = x.split('|'); return C({ op: 'tx', code: 'o2', p: { dev, flow: +fl }, n: 'Deguonis ' + fl + ' l/min' }); }
      // lapai
      case 'sh-x': closeSheet(); return null;
      case 'sh-inj': openSheet('inj', { mode: x }); return null;
      case 'sh-pat': openSheet('pat'); return null;
      case 'si-k': sheet.k = x; sheet.sev = null; sheet.loc = null; sheet.side = null; drawSheet(); return null;
      case 'si-loc': sheet.loc = x; drawSheet(); return null;
      case 'si-side': sheet.side = x; drawSheet(); return null;
      case 'si-sev': sheet.sev = +x; drawSheet(); return null;
      case 'si-back': sheet.k = null; drawSheet(); return null;
      case 'si-ok': { const j = { k: sheet.k, sev: sheet.sev }; if (sheet.loc) j.loc = sheet.loc; if (sheet.side) j.side = sheet.side; const mode = sheet.mode, idx = sheet.idx; closeSheet();
        if (mode === 'edit' && SU.inj[idx]) { j.uid = SU.inj[idx].uid; SU.inj[idx] = j; preClean(); saveSU(); rerender(); return null; }
        if (mode === 'setup') { j.uid = nuid(); SU.inj.push(j); saveSU(); rerender(); return null; } return C({ op: 'inj', j }); }
      case 'sp-st': SU.pat.state = x; drawSheetKeep(); return null;
      case 'sp-ok': { const v = id => (document.getElementById(id) || {}).value || ''; SU.pat.name = v('sp-name').trim(); SU.pat.age = Math.max(0, Math.min(99, parseInt(v('sp-age'), 10) || 0)); SU.pat.kg = Math.max(30, Math.min(200, parseInt(v('sp-kg'), 10) || 80)); SU.pat.allergy = v('sp-al').trim(); saveSU(); closeSheet(); rerender(); return null; }
      case 'so-dev': { sheet.dev = x; const D = PCAT.O2DEV.find(d => d[0] === x); if (D && D[2].indexOf(sheet.flow) < 0) sheet.flow = D[2][Math.min(1, D[2].length - 1)]; drawSheet(); return null; }
      case 'so-fl': sheet.flow = +x; drawSheet(); return null;
      case 'so-ok': { const o = { op: 'tx', code: 'o2', p: { dev: sheet.dev, flow: sheet.flow }, n: 'Deguonis ' + sheet.flow + ' l/min', by: sheet.by || by }; closeSheet(); vib(); return Object.assign({ c: 'pulse' }, o); }
      case 'sf-c': sheet.cmp = x; drawSheet(); return null;
      case 'sf-v': sheet.ml = +x; drawSheet(); return null;
      case 'sf-r': sheet.rate = x; drawSheet(); return null;
      case 'sf-ok': { const R = PCAT.RATES.find(r => r[0] === sheet.rate), rate = R[2] || Math.round(sheet.ml / +R[0]), F = PCAT.FLUIDS.find(f => f[0] === sheet.cmp); const o = { op: 'tx', code: 'fluid', p: { cmp: sheet.cmp, ml: sheet.ml, rate }, n: F[1] + ' ' + sheet.ml + ' ml', by: sheet.by || by }; closeSheet(); vib(); return Object.assign({ c: 'pulse' }, o); }
      case 'sd-id': sheet.id = x; sheet.oi = null; drawSheet(); return null;
      case 'sd-back': sheet.id = null; drawSheet(); return null;
      case 'sd-o': sheet.oi = +x;   // dozė – suleidžiama iš karto (atšaukti 5 s)
      // falls through
      case 'sd-ok': { if (!sheet || !sheet.opts || !sheet.opts[sheet.oi]) return null; const o = sheet.opts[sheet.oi], D = PCAT.drugBy(sheet.id, (P.sc && P.sc.set) || SU.set); const c = { op: 'tx', code: 'drug', p: { id: sheet.id, route: o.route, dose: o.dose, unit: o.unit }, n: D.n + ' ' + o.l, by: sheet.by || by }; closeSheet(); vib(); return Object.assign({ c: 'pulse' }, c); }
    }
    return null;
  }
  function closeSheetIfTeam() { if (sheet && sheet.kind === 'team') closeSheet(); }
  function drawSheetKeep() { const v = id => { const e = document.getElementById(id); return e ? e.value : null; }; const keep = { n: v('sp-name'), a: v('sp-age'), k: v('sp-kg'), l: v('sp-al') }; drawSheet(); const set = (id, x) => { const e = document.getElementById(id); if (e && x != null) e.value = x; }; set('sp-name', keep.n); set('sp-age', keep.a); set('sp-kg', keep.k); set('sp-al', keep.l); }
  function scrollTop() { try { const d = document.getElementById('dbd'); if (d && document.querySelector('#drawer.on')) d.scrollTop = 0; else scrollTo(0, 0); } catch (e) {} }
  function toast2(t) { if (typeof toast === 'function') toast(t); }

  // paspaudimas (iš app.js)
  function onClick(el, send) {
    const o = click(el);
    if (o && send(o) === false && o.op === 'start') { sent = null; rerender(); }   // komanda neišsiųsta (nėra ryšio) – nelaukti
  }

  // lipnios antraštės aukštis (programėlės juosta + skirtukai) – kad rodikliai liktų matomi slenkant
  setInterval(() => { try { const r = document.querySelector('.rhead'); if (r) document.documentElement.style.setProperty('--rh', r.offsetHeight + 'px'); } catch (e) {} }, 1000);
  // vedlio slankikliai: rašant – tik reikšmė, paleidus – perpiešiama (prognozė)
  document.addEventListener('input', e => {
    const t = e.target; if (!t || !t.dataset || !t.dataset.su) return;
    const k = t.dataset.su, v = +t.value;
    if (k === 'pre') { SU.pre[t.dataset.pk] = v; const l = document.getElementById('sl-pre-' + t.dataset.pk); if (l) l.textContent = v + ' min'; saveSU(); return; }
    if (k === 'ff') SU.ff = v * 60; else SU.pat[k] = v;
    const l = document.getElementById('sl-' + k); if (l) l.textContent = v + (t.dataset.u || '');
    const bv = document.getElementById('sl-bv'); if (bv) bv.textContent = num(Math.round((SU.pat.sex === 'F' ? 65 : 70) * SU.pat.kg / 100) / 10);
    saveSU();
  });
  document.addEventListener('change', e => { const t = e.target; if (t && t.dataset && t.dataset.su) rerender(); });
  // paieška „Visi veiksmai“ – filtruojama vietoje (be perpiešimo, kol rašoma)
  document.addEventListener('input', e => {
    if (!e.target || e.target.id !== 'pxq') return;
    Q = e.target.value; const q = Q.trim(), root = e.target.closest('.pxw') || document;
    root.querySelectorAll('.pxcd,.pxrow,.pxoff span,.pxdrb,.pxflb').forEach(el => { el.style.display = !q || match(el.textContent, q) ? '' : 'none'; });
    root.querySelectorAll('.pxdrg,.pxfl').forEach(g => { const any = [...g.children].some(c => c.style.display !== 'none'), lb = g.previousElementSibling; g.style.display = any ? '' : 'none'; if (lb && lb.classList.contains('pxlbl')) lb.style.display = any ? '' : 'none'; });
    root.querySelectorAll('section.pnl').forEach(sec => { const it = sec.querySelectorAll('.pxcd,.pxrow'); if (it.length) sec.style.display = !q || [...it].some(i => i.style.display !== 'none') ? '' : 'none'; });
  });
  // ── monitoriaus gydymo juosta ──
  function strip(P) {
    const lost = P && P.sc && P.sc.on && !P.local && (P.st === 'conn' || (P.st === 'off' && P.sc.lost)) ? '<span class="pxsc warn">⚠ Ryšys su Pulse nutrūko – rodikliai nekinta</span>' : '';
    if (lost && P.st === 'off') return lost;
    if (!P || !P.sc || !(RUN.indexOf(P.st) >= 0 || P.st === 'dead')) return '';
    const sc = P.sc, C = lost ? [lost] : [], vinf = sc.vinf || sc.inf, vo2 = sc.vo2 !== undefined ? sc.vo2 : sc.o2;
    // komandos pažymėta būsena (instruktoriaus įvykiai – nukrito kaukė, ištraukta IV – juostos nekeičia)
    vinf.forEach(f => { const done = Math.max(0, Math.min(f.tot, P.simt - f.t0)), left = f.tot - done; C.push(`<span class="pxsc"><i style="width:${Math.round(done / Math.max(1, f.tot) * 100)}%"></i>🩸 ${E(f.n.replace('Pilnas kraujas', 'Kraujas'))} · ${left > 0 ? T(left) : '✓'}</span>`); });
    if (vo2) C.push(`<span class="pxsc">O₂ ${vo2.flow} l/min</span>`);
    // monitorių mato mokiniai: instruktoriaus įvykiai (pvz. „Atsileido turniketas“) ir jų atšaukimas čia nerodomi – tik TQ laikas ir komandos (＋ Gydymas) veiksmai
    sc.inj.filter(j => j.tq0 != null && j.state !== 'pdress').forEach(j => C.push(`<span class="pxsc${P.simt - j.tq0 > 7200 ? ' warn' : ''}">TQ ${T(P.simt - j.tq0)}</span>`));
    const q = (P.q || []).filter(x => x.by === 'team').slice(-1)[0];
    if (q) C.push(`<span class="pxsc und" data-act="px" data-k="undo" data-x="${q.uid}">⏳ ${E(q.n)} · ${q.left} s ✕</span>`);
    C.push('<span class="pxsc add" data-act="px" data-k="team" role="button" aria-label="Pažymėti gydymą">＋ Gydymas</span>');
    return C.join('');
  }
  function refreshSheet(P) { if (sheet && sheet.kind === 'team' && P) { lastP = P; const b = document.querySelector('#pxs .pxs-b'), y = b ? b.scrollTop : 0; drawSheet(); const b2 = document.querySelector('#pxs .pxs-b'); if (b2) b2.scrollTop = y; } }
  // Pulse serverio nustatymai (Nustatymai → Pulse serveris)
  function settingsHtml() {
    const c = PULSE.cfg(), defT = c.token === PULSE.DEF_TOKEN;
    // numatytasis žetonas laukelyje nerodomas (tik užrašas); įrašius savą – naudojamas savas, ištrynus – vėl numatytasis
    return `<label class="rl">Serverio adresas<input class="inp" id="pu-url" placeholder="${E(PULSE.DEF_URL)}" value="${E(c.url === PULSE.DEF_URL ? '' : c.url)}" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url"></label>` +
      `<label class="rl">Žetonas<input class="inp" id="pu-tok" value="${defT ? '' : E(c.token)}" placeholder="${defT ? 'Numatytasis žetonas įrašytas' : ''}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>` +
      `<p class="muted">${defT ? 'Numatytasis žetonas įrašytas – keisti nereikia.' : 'Naudojamas savas žetonas. Ištrynus laukelį – vėl numatytasis.'}</p>` +
      `<div class="acts"><button class="btn" data-act="pu-save">Išsaugoti</button><button class="btn" data-act="pu-test">Tikrinti ryšį</button></div><p class="muted" id="pu-res"></p>` +
      '<p class="muted">Adresas ir žetonas įrašyti iš anksto (Azure serveris) – tuščias laukelis reiškia numatytąjį.</p>';
  }
  return { setView(v) { view = v; LSs('sim-pu-view', v); }, get view() { return view; }, render, settingsHtml, onClick, strip, refreshSheet, set rerender(f) { rerender = f; }, get sheetOpen() { return !!sheet; }, findings, mist, metrics, _SU: () => SU };
})();
