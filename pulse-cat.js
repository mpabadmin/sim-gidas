// ───────── Pulse katalogai: aplinkos, pacientai, sužalojimai, gydymas (MARCH-PAWS), įvykiai, mechanizmų šablonai ─────────
const PCAT = (() => {
  // aplinka: trukmių koeficientas, kas prieinama
  const SETTINGS = {
    medevac: { n: 'MEDEVAC', d: 'Evakuacija transporte – procedūros ir vaistai pagal MARCH gidą; ribotos priemonės, triukšmas, vibracija, perdavimas atvykus', src: 'MARCH', no: ['tube', 'htube', 'hbleed', 'ett', 'fthor', 'pcd', 'ett_g'], blood: 2 },
    role1: { n: 'Role 1', d: 'Bataliono medicinos punktas – procedūros ir vaistai pagal Role 1 gidą; kraujas, RSI, krūtinės drenas', src: 'ETC', no: [], blood: 6 }
  };
  const PATIENTS = [
    ['Soldier@0s.json', 'Karys (vyras)', '~25 m., 80 kg – numatytasis'],
    ['StandardMale@0s.json', 'Vyras', '44 m., 77 kg'],
    ['StandardFemale@0s.json', 'Moteris', '44 m., 64 kg'],
    ['Underweight@0s.json', 'Mažo svorio', 'liesas pacientas – mažesnis kraujo tūris'],
    ['Overweight@0s.json', 'Antsvoris', 'didesnis svoris']
  ];
  // kraujavimo vietos: [Pulse skyrius, pavadinimas, grupė: limb – galima turniketas, junc – jungtis (kirkšnis / pažastis – jungties turniketas), torso – nesuspaudžiama]
  const LOCS = [
    ['RightLeg', 'Dešinė koja (šlaunis)', 'limb'], ['LeftLeg', 'Kairė koja (šlaunis)', 'limb'],
    ['RightArm', 'Dešinė ranka', 'limb'], ['LeftArm', 'Kairė ranka', 'limb'],
    ['RightLeg|j', 'Dešinė kirkšnis', 'junc'], ['LeftLeg|j', 'Kairė kirkšnis', 'junc'],
    ['RightArm|j', 'Dešinė pažastis', 'junc'], ['LeftArm|j', 'Kairė pažastis', 'junc'],
    ['Spleen', 'Blužnis', 'torso'], ['Liver', 'Kepenys', 'torso'], ['SmallIntestine', 'Plonoji žarna', 'torso'], ['LargeIntestine', 'Storoji žarna', 'torso'],
    ['Splanchnic', 'Pilvo organai (kiti)', 'torso'], ['RightKidney', 'Dešinysis inkstas', 'torso'], ['LeftKidney', 'Kairysis inkstas', 'torso'],
    ['Aorta', 'Aorta', 'torso'], ['VenaCava', 'Tuščioji vena', 'torso'], ['Muscle', 'Minkštieji audiniai', 'soft'], ['Skin', 'Oda (daug žaizdų)', 'soft']
  ];
  const SEV = [['l', 'Lengvas', 0.2], ['m', 'Vidutinis', 0.45], ['s', 'Sunkus', 0.7], ['x', 'Masyvus', 1.0]];
  const SIDES = [['L', 'Kairė'], ['R', 'Dešinė']];
  // sužalojimų tipai: kas pasirenkama (loc – vietos, side – pusė, sev – sunkumas), kaip paverčiama Pulse veiksmu
  const INJ = [
    { k: 'bleed', n: 'Kraujavimas', ico: '🩸', pick: ['loc', 'sev'] },
    { k: 'ptx', n: 'Įtampos pneumotoraksas', ico: '🫁', pick: ['side', 'sev'], open: false },
    { k: 'optx', n: 'Atviras pneumotoraksas', ico: '🫁', pick: ['side', 'sev'], open: true },
    { k: 'htx', n: 'Hemotoraksas', ico: '🫁', pick: ['side', 'sev'], sup: 'htx' },
    { k: 'aw', n: 'Kvėpavimo takų obstrukcija', ico: '😮', pick: ['sev'], sevs: [['l', 'Dalinė', 0.35], ['m', 'Vidutinė', 0.55], ['s', 'Sunki', 0.75], ['x', 'Visiška', 0.95]] },
    { k: 'tbi', n: 'Galvos smegenų trauma', ico: '🧠', pick: ['sev'], sevs: [['l', 'Lengva', 0.3], ['m', 'Vidutinė', 0.55], ['s', 'Sunki', 0.75], ['x', 'Labai sunki', 0.95]] },
    { k: 'tam', n: 'Širdies tamponada', ico: '❤️', pick: ['sev'], sevs: [['m', 'Lėta (40 ml/min)', 40], ['s', 'Greita (100 ml/min)', 100]] },
    { k: 'burn', n: 'Nudegimai', ico: '🔥', pick: ['sev'], sevs: [['l', '10 %', 0.1], ['m', '20 %', 0.2], ['s', '40 %', 0.4], ['x', '60 %', 0.6]] },
    { k: 'bronch', n: 'Bronchų spazmas / inhaliacinė trauma', ico: '💨', pick: ['sev'], sup: 'bronch' },
    { k: 'pain', n: 'Stiprus skausmas', ico: '⚡', pick: ['sev'], sup: 'pain', sevs: [['m', 'Vidutinis', 0.5], ['s', 'Stiprus', 0.8], ['x', 'Nepakeliamas', 1]] }
  ];
  const injBy = k => INJ.find(i => i.k === k);
  const locBy = l => LOCS.find(x => x[0] === l);
  const cmpOf = l => String(l).split('|')[0];
  // sužalojimo pradžios Pulse veiksmas
  function injAct(j) {
    switch (j.k) {
      case 'bleed': return { k: 'hem', cmp: cmpOf(j.loc), sev: j.sev };
      case 'ptx': case 'optx': return { k: 'tpx', side: j.side, sev: j.sev, open: j.k === 'optx' };
      case 'htx': return { k: 'htx', side: j.side, sev: j.sev };
      case 'aw': return { k: 'aw', sev: j.sev };
      case 'tbi': return { k: 'tbi', sev: j.sev };
      case 'tam': return { k: 'eff', rate: j.sev };
      case 'burn': return { k: 'burn', tbsa: j.sev };
      case 'bronch': return { k: 'bronch', sev: j.sev };
      case 'pain': return { k: 'pain', sev: j.sev, loc: 'LeftLeg' };
    }
    return null;
  }
  function injName(j) {
    const t = injBy(j.k) || { n: j.k };
    const sv = (t.sevs || SEV).find(s => Math.abs(s[2] - j.sev) < 1e-6);
    if (j.lbl) return { name: j.lbl, sev: sv ? sv[1] : '' };   // scenarijaus pavadinimas
    let w = t.n;
    if (j.loc) w += ' – ' + (locBy(j.loc) || [0, j.loc])[1].toLowerCase();
    if (j.side) w += ' – ' + (j.side === 'R' ? 'dešinė' : 'kairė');
    return { name: w, sev: sv ? sv[1] : '' };
  }
  // būsenų perėjimai kortelėse: [kodas, mygtukas, nauja būsena, Pulse veiksmai (funkcija), kas atlieka: team|instr, trukmė]
  // veiksmo laukas L – telefono modelio variantas (Pulse gauna veiksmą be L); k: '_' – tik telefono modeliui (Pulse nesiunčiama)
  const LO = a => ({ k: '_', L: a });
  // bleed: bleeding → tq | packed | pdress ; tq → tq_loose (instr) → tq (team)
  function cardActions(j, set) {
    const no = (SETTINGS[set] || SETTINGS.role1).no;
    return cardActions0(j).filter(a => no.indexOf(a[0]) < 0);
  }
  function cardActions0(j) {
    const L = locBy(j.loc) || [0, '', 'limb'], g = L[2], stop = { k: 'hem', cmp: cmpOf(j.loc), sev: 0 }, on = { k: 'hem', cmp: cmpOf(j.loc), sev: j.sev };
    const A = [];
    if (j.k === 'bleed') {
      if (j.state === 'bleeding' || j.state === 'rebleed') {
        if (g === 'limb') A.push(['tq', 'Turniketas', 'tq', [stop], 'team', '30–60 s']);
        if (g === 'limb' || g === 'junc' || g === 'soft') A.push(['pack', 'Tamponavimas + spaudimas', 'packed', [stop], 'team', '3 min']);
        if (g === 'limb' || g === 'soft') A.push(['pdress', 'Spaudžiamasis tvarstis', 'pdress', [{ k: 'hem', cmp: cmpOf(j.loc), sev: j.sev > 0.5 ? j.sev * 0.3 : 0 }], 'team', '1–2 min']);
        if (g === 'junc') A.push(['jtq', 'Jungties turniketas', 'tq', [stop], 'team', '1–2 min']);
      }
      if (j.state === 'tq') { A.push(['tqloose', 'Atsileido turniketas', 'tq_loose', [on], 'instr', '']); A.push(['tqconv', 'Konversija (tvarstis)', 'pdress', [], 'team', '10 min']); }
      if (j.state === 'tq_loose') A.push(['tqre', 'Turniketas vėl užveržtas', 'tq', [stop], 'team', '30 s']);
      if (j.state === 'packed' || j.state === 'pdress') A.push(['rebleed', 'Vėl kraujuoja', 'rebleed', [on], 'instr', '']);
      if (g === 'torso' && j.state !== 'stopped') A.push(['slow', 'Sulėtėjo (savaime / chirurgija)', 'stopped', [stop], 'instr', '']);
      if (j.state !== 'bleeding' && j.state !== 'rebleed' && j.state !== 'tq_loose' && g === 'torso') A.push(['rebleed', 'Vėl kraujuoja', 'rebleed', [on], 'instr', '']);
    }
    if (j.k === 'ptx' || j.k === 'optx') {
      if (j.state === 'active' || j.state === 'retension' || j.state === 'decomp') {
        A.push(['ndc', j.state === 'decomp' ? 'Pakartotinė adatinė dekompresija' : 'Adatinė dekompresija', 'decomp', [{ k: 'ndc', side: j.side }], 'team', '1–2 min']);
        A.push(['fthor', 'Pirštinė torakostomija', 'thor', [{ k: 'ndc', side: j.side, fthor: 1 }], 'team', '2–3 min']);
        if (j.k === 'optx' && !j.seal) {
          A.push(['occl', 'Krūtinės lipdukas (ventiliuojamas)', 'occl', [{ k: 'occl', side: j.side }], 'team', '30–60 s']);
          A.push(['occlu', 'Krūtinės lipdukas be vožtuvo', 'occl', [{ k: 'occl', side: j.side, L: { k: 'occl', side: j.side, unv: 1 } }], 'team', '30–60 s']);
        }
        if (j.k === 'ptx' && j.wound && !j.sealed) A.push(['seal', 'Krūtinės lipdukas (ventiliuojamas)', j.state, [], 'team', '30–60 s']);
      }
      // „atpūsti“ lipduką – kai lipdukas uždėtas (be vožtuvo – atslūgsta susikaupusi įtampa; telefono modelyje)
      if (((j.k === 'ptx' && j.wound && j.sealed) || (j.k === 'optx' && j.seal)) && j.state !== 'drained' && j.state !== 'thor') A.push(['burp', 'Atpūsti lipduką', j.state, [LO({ k: 'burp', side: j.side })], 'team', '10 s']);
      if (j.state === 'decomp' || j.state === 'occl' || j.state === 'thor') A.push(['retens', 'Vėl įsitempė', 'retension', [{ k: 'tpx', side: j.side, sev: j.sev, open: false }], 'instr', '']);
      if (j.state !== 'drained') A.push(['tube', 'Krūtinės drenas', 'drained', [{ k: 'ndc', side: j.side, L: { k: 'tube', side: j.side } }], 'team', '10–15 min']);
    }
    if (j.k === 'htx' && j.state !== 'drained') A.push(['htube', 'Krūtinės drenas', 'drained', [{ k: 'tube', side: j.side }, { k: 'htx', side: j.side, sev: 0 }], 'team', '10–15 min']);
    if (j.k === 'htx' && j.state === 'drained') A.push(['hbleed', 'Kraujuoja toliau (drenu > 200 ml/val.)', 'active', [{ k: 'htx', side: j.side, sev: j.sev }], 'instr', '']);
    if (j.k === 'aw') {
      if (j.state !== 'secured') {
        A.push(['pos', 'Galvos atlošimas / žandikaulio stūmimas', 'partial', [{ k: 'aw', sev: Math.round(j.sev * 0.6 * 100) / 100 }], 'team', '10–30 s']);
        A.push(['npa', 'Nosiaryklės vamzdelis (NPA)', 'partial', [{ k: 'aw', sev: Math.round(j.sev * 0.4 * 100) / 100 }], 'team', '30 s']);
        A.push(['suct', 'Atsiurbimas', j.state, [{ k: 'aw', sev: Math.round(j.sev * 0.7 * 100) / 100 }], 'team', '15–30 s']);
        A.push(['sga', 'Supraglotinis (i-gel)', 'secured', [{ k: 'sga' }], 'team', '1 min']);
        A.push(['cric', 'Krikotiroidotomija', 'secured', [{ k: 'cric' }], 'team', '2–3 min']);
        A.push(['ett', 'Intubacija (RSI)', 'secured', [{ k: 'intub' }], 'team', '5–10 min']);
      }
      if (j.state === 'partial' || j.state === 'secured') A.push(['aww', 'Vėl užsikimšo', 'active', [{ k: 'aw', sev: j.sev }], 'instr', '']);
    }
    // perikardiocentezė – laikina (telefono modelyje skystis vėl kaupiasi po ~20 min) – galima kartoti, kol chirurgiškai nesustabdyta
    if (j.k === 'tam' && j.state !== 'stopped') {
      A.push(['pcd', j.state === 'drained' ? 'Pakartotinė perikardiocentezė' : 'Perikardiocentezė', 'drained', [{ k: 'pcd', drain: 150, dur: 120 }], 'team', '5–10 min']);
      A.push(['tamx', 'Chirurgiškai sustabdyta / perduota', 'stopped', [{ k: 'eff', rate: 0 }], 'instr', '']);
    }
    if (j.k === 'pain') A.push(['painx', 'Skausmas praeina', 'stopped', [{ k: 'pain', sev: 0 }], 'instr', '']);
    // sunkumo keitimas (instruktorius)
    if (['bleed', 'aw', 'ptx', 'optx', 'htx', 'bronch', 'tbi', 'pain'].indexOf(j.k) >= 0) { A.push(['sevup', 'Stiprinti', '', null, 'instr', '']); A.push(['sevdn', 'Silpninti', '', null, 'instr', '']); }
    return A;
  }
  const STATES = { bleeding: 'Kraujuoja', rebleed: 'Vėl kraujuoja', tq: 'Turniketas užveržtas', tq_loose: 'Turniketas atsileidęs – kraujuoja', packed: 'Tamponuota', pdress: 'Spaudžiamasis tvarstis', stopped: 'Sustabdyta',
    active: 'Negydyta', retension: 'Vėl įsitempęs', decomp: 'Dekompresuota (adata)', thor: 'Pirštinė torakostomija – reikia dreno', relieved: 'Malšinamas (analgetikai)', occl: 'Okliuzinis tvarstis', drained: 'Drenuota', partial: 'Iš dalies atverta', secured: 'Kvėpavimo takai užtikrinti' };
  const BAD = ['bleeding', 'rebleed', 'tq_loose', 'active', 'retension'];
  // ── gydymas (MARCH-PAWS) – bendri veiksmai (vietiniai – ant sužalojimo kortelės) ──
  // [kodas, pavadinimas, lapas (o2|fluid|drug:<id>|null), trukmė, tipas (log|o2off|probe:…), aplinkos ('' – abi)]
  // tik būklę keičiantys bendri veiksmai (vietiniai – sužalojimų kortelėse; vaistai, kraujas ir skysčiai – skiltyje „Vaistai“)
  const TX = [
    ['Mon', 'Monitorius', [
      ['ecgon', 'EKG elektrodai prijungti', null, '', 'probe:ecg:1', ''],
      ['spo2on', 'SpO₂ jutiklis uždėtas', null, '', 'probe:spo2:1', ''],
      ['nibpon', 'AKS manžetė uždėta', null, '', 'probe:nibp:1', ''],
      ['tempon', 'Termometras prijungtas', null, '', 'probe:temp:1', ''],
      ['probes', 'Visi jutikliai prijungti', null, '', 'probe:all:1', '']
    ]],
    ['A', 'Kvėpavimo takai', [
      ['ett_g', 'Intubacija (RSI)', null, '5–10 min', 'rsi', 'role1']
    ]],
    ['R', 'Kvėpavimas', [
      ['o2', 'Deguonis', 'o2', '1 min', '', ''],
      ['o2off', 'Deguonis nuimtas', null, '', 'o2off', ''],
      ['bvm', 'Ventiliacija maišu (BVM)', null, 'nuolat', 'log', ''],
      ['vent', 'Dirbtinė plaučių ventiliacija', null, '', 'log', 'role1'],
      ['bvmoff', 'Ventiliacija nutraukta', null, '', 'log', '']
    ]],
    ['H', 'Šiluma', [
      ['hpmk', 'Hipotermijos prevencija (HPMK)', null, '2–3 min', 'log', ''],
      ['warm', 'Aktyvus šildymas, šilti skysčiai', null, '5 min', 'log', 'role1']
    ]]
  ];
  const txFor = set => TX.map(([L, n, items]) => [L, n, items.filter(x => !x[5] || x[5] === set)]).filter(g => g[2].length);
  const O2DEV = [['NasalCannula', 'Kaniulės', [1, 2, 4, 6]], ['SimpleMask', 'Kaukė', [6, 8, 10]], ['NonRebreatherMask', 'Kaukė su rezervuaru', [10, 12, 15]]];
  const FLUIDS = [['Blood', 'Pilnas kraujas'], ['PackedRBC', 'Eritrocitų masė'], ['Plasma', 'Plazma'], ['Saline', 'NaCl 0,9 %'], ['LactatedRingers', 'Ringerio laktatas']];
  const VOLS = [250, 500, 1000];
  const RATES = [['pb', 'Slėgio maišas', 50], ['grav', 'Laša savaime', 25], ['15', 'Per 15 min', 0], ['30', 'Per 30 min', 0], ['60', 'Per 60 min', 0]];
  // vaistai pagal gidą: {id, n, pulse (Pulse medžiaga arba null – tik žurnale), g (grupė), r: [[būdas, [dozės], vnt]], kg: [[būdas, mg/kg, pavadinimas]], note}
  // MEDEVAC – MARCH gidas (TCCC 2026), Role 1 – ETC gidas. Dozės iš gidų (vaistai.js).
  const D = (id, n, pulse, g, r, note, kg, lo) => ({ id, n, pulse, g, r, note: note || '', kg: kg || [], lo: !!lo });   // lo – Pulse medžiagą turi, bet sąmoningai tik žurnale
  const DRUGS = {
    medevac: [
      D('ket', 'Ketaminas', 'Ketamine', 'Analgezija', [['IV', [25], 'mg'], ['IO', [25], 'mg'], ['IM', [100], 'mg'], ['IN', [50], 'mg']], 'IV/IO – lėtai per 1 min; kartoti kas 30 min pagal poreikį (MARCH)', [['IV', 0.2, 'analgezija 0,2 mg/kg'], ['IV', 0.3, 'analgezija 0,3 mg/kg']]),
      D('esket', 'Esketaminas', 'Ketamine', 'Analgezija', [['IN', [14, 28], 'mg']], 'kartoti kas 30 min pagal poreikį (MARCH); modelyje – kaip ketaminas'),
      D('fen', 'Fentanilis', 'Fentanyl', 'Analgezija', [['IV', [50], 'mcg'], ['IO', [50], 'mcg'], ['IN', [100], 'mcg']], 'ne TCCC 2026 – tik pagal vieneto SOP; kartoti kas 30 min pagal poreikį (MARCH)', [['IV', 0.0005, '0,5 mcg/kg'], ['IV', 0.001, '1 mcg/kg']]),
      D('mor', 'Morfinas', 'Morphine', 'Analgezija', [['IV', [2.5, 5, 10], 'mg'], ['IO', [2.5, 5, 10], 'mg'], ['IM', [5, 10], 'mg']], 'ne TCCC 2026 – tik pagal SOP; IV kas 5 min titruoti, kol KD < 10 ar skausmas sumažėja; IM – kai nėra IV (JTS PFC); šoke – nuo 2,5 mg. Kiti šaltiniai: PCS – IV 2,5–15 mg, IM 10 mg kas 4 val.'),
      D('nal', 'Naloksonas', 'Naloxone', 'Analgezija', [['IV', [40], 'mcg'], ['IO', [40], 'mcg'], ['IM', [0.4], 'mg'], ['IN', [1.8], 'mg']], 'IV / IO po 40 mcg kas 2–3 min, kol KD > 10; IM 0,4 mg; IN Nyxoid 1,8 mg; iš viso ≤ 10 mg (JTS PFC)'),
      D('txa', 'TXA (traneksamo rūgštis)', null, 'Kraujavimas', [['IV', [2], 'g'], ['IO', [2], 'g']], 'vienkartinė dozė; po 3 val. neskirti'),
      D('ca', 'Kalcio gliukonatas 10 %', null, 'Kraujavimas', [['IV', [30], 'ml'], ['IO', [30], 'ml']], 'po 1-ojo kraujo vieneto (TCCC 2026 „1 g kalcio“ = 30 ml 10 % gliukonato)'),
      D('cacl', 'Kalcio chloridas 10 %', null, 'Kraujavimas', [['IV', [10], 'ml'], ['IO', [10], 'ml']], 'vietoj gliukonato – po 1-ojo kraujo vieneto'),
      D('hts', 'Hipertoninis NaCl 3 % / 5 %', null, 'Galva', [['IV', [250], 'ml'], ['IO', [250], 'ml']], '3 % arba 5 % – 250 ml per ≥ 10 min, po to praplauti; tik smegenų išvaržos požymiai; kartoti po 20 min (maks. 2)'),
      D('ond', 'Ondansetronas', null, 'Kiti', [['IV', [4], 'mg'], ['IO', [4], 'mg'], ['IM', [4], 'mg'], ['ODT', [4], 'mg']], 'kas 8 val. pagal poreikį; ODT – burnoje tirpstanti tabletė'),
      D('cro', 'Ceftriaksonas', null, 'Antibiotikai', [['IV', [2], 'g'], ['IO', [2], 'g'], ['IM', [2], 'g']], 'kai negali nuryti'),
      D('cfd', 'Cefadroksilis', null, 'Antibiotikai', [['PO', [1], 'g']], 'atviros kovinės žaizdos'),
      D('para', 'Paracetamolis', null, 'Analgezija', [['PO', [1000, 1300], 'mg']], 'CWMP dalis'),
      D('melox', 'Meloksikamas', null, 'Analgezija', [['PO', [15], 'mg']], 'CWMP dalis'),
      D('suz', 'Suzetriginas', null, 'Analgezija', [['PO', [100, 50], 'mg']], 'CWMP dalis (TCCC 2026)'),
      D('cfx', 'Cefaleksinas', null, 'Antibiotikai', [['PO', [500], 'mg']], 'alternatyva cefadroksiliui')
    ],
    role1: [
      D('ket', 'Ketaminas', 'Ketamine', 'Analgezija / anestezija', [['IV', [25], 'mg'], ['IO', [25], 'mg'], ['IM', [100, 300], 'mg'], ['IN', [50], 'mg']], 'analgezija 0,2–0,3 mg/kg (TCCC 2026), kartoti kas 30 min; sedacijai / indukcijai šoke dozę mažinti 50 %. Kiti šaltiniai: ETC 5.0 – iki 0,5 mg/kg', [['IV', 0.2, 'analgezija 0,2 mg/kg'], ['IV', 0.3, 'analgezija 0,3 mg/kg'], ['IV', 1, 'sedacija 1 mg/kg'], ['IV', 2, 'sedacija / indukcija 2 mg/kg']]),
      D('fen', 'Fentanilis', 'Fentanyl', 'Analgezija / anestezija', [['IV', [50], 'mcg'], ['IO', [50], 'mcg'], ['IN', [100], 'mcg']], 'medicinos personalui; kartoti kas 30 min pagal poreikį (ETC)', [['IV', 0.001, '1 mcg/kg']]),
      D('mor', 'Morfinas', 'Morphine', 'Analgezija / anestezija', [['IV', [2.5, 5, 10], 'mg'], ['IO', [2.5, 5, 10], 'mg'], ['IM', [5, 10], 'mg']], 'IV kas 5 min titruoti, kol KD < 10 ar skausmas sumažėja; IM – kai nėra IV (JTS PFC); šoke – nuo 2,5 mg. Kiti šaltiniai: ETC 5.0 – 2–3 mg (0,03–0,1 mg/kg)'),
      D('nal', 'Naloksonas', 'Naloxone', 'Analgezija / anestezija', [['IV', [40], 'mcg'], ['IO', [40], 'mcg'], ['IM', [0.4], 'mg'], ['IN', [1.8], 'mg']], 'IV / IO po 40 mcg kas 2–3 min, kol KD > 10; IM 0,4 mg; IN Nyxoid 1,8 mg; iš viso ≤ 10 mg (JTS PFC)'),
      D('mid', 'Midazolamas', 'Midazolam', 'Analgezija / anestezija', [['IV', [1, 2, 5], 'mg'], ['IO', [1, 2, 5], 'mg'], ['IM', [5], 'mg']], 'emergencijos reakcijai; traukuliams 5 mg IV/IO/IM, kartoti kas 5 min (JTS TBI PFC)', [['IM', 0.1, '0,1 mg/kg IM']]),
      D('roc', 'Rokuroniumas', null, 'Analgezija / anestezija', [], 'RSI 1 mg/kg, palaikomoji – 0,15 mg/kg (PCS). Telefono modelyje paralyžius po ~60 s, trunka ~45 min (be ventiliacijos – apnėja); Pulse modelyje tik žurnale – ventiliatorius neprijungtas (ventiliuokite garsiai)', [['IV', 1, 'RSI 1 mg/kg'], ['IV', 0.15, 'palaikomoji 0,15 mg/kg']], 1),
      D('adr', 'Adrenalinas', 'Epinephrine', 'Gaivinimas', [['IV', [1], 'mg'], ['IO', [1], 'mg']], 'sustojus širdžiai – ALS; trauminis sustojimas – tik po HOTT ir pradėjus kraują'),
      D('txa', 'TXA (traneksamo rūgštis)', null, 'Kraujavimas', [['IV', [2], 'g'], ['IO', [2], 'g']], 'geriausia per 90 min nuo sužeidimo'),
      D('ca', 'Kalcio gliukonatas 10 %', null, 'Kraujavimas', [['IV', [30], 'ml'], ['IO', [30], 'ml']], 'po 1-ojo kraujo vieneto, toliau – kas 4 vienetus (JTS DCR)'),
      D('cacl', 'Kalcio chloridas 10 %', null, 'Kraujavimas', [['IV', [10], 'ml'], ['IO', [10], 'ml']], 'vietoj gliukonato: po 1-ojo kraujo vieneto, toliau – kas 4 vienetus'),
      D('nor', 'Noradrenalinas', null, 'Kraujotaka', [], 'infuzomatu 0,1–0,4 mcg/kg/min: pradėti nuo 0,1 ir titruoti pagal sAKS; tik atkūrus tūrį – tik žurnale', [['IV', 0.0001, '0,1 mcg/kg/min', '/min'], ['IV', 0.0004, '0,4 mcg/kg/min', '/min']]),
      D('atr', 'Atropinas', null, 'Kraujotaka', [['IV', [0.5], 'mg']], ''),
      D('hts', 'Hipertoninis NaCl 3 % / 5 %', null, 'Galva', [['IV', [250], 'ml'], ['IO', [250], 'ml']], '3 % arba 5 % – 250 ml per ≥ 10 min, po to praplauti; kartoti po 20 min (maks. 2)'),
      D('man', 'Manitolis', null, 'Galva', [], 'tik kai nėra kraujavimo ir šoko, sAKS ≥ 110; per 20 min; pirmenybė – hipertoniniam NaCl', [['IV', 1000, '1 g/kg']]),
      D('lev', 'Levetiracetamas', null, 'Galva', [['IV', [2000], 'mg'], ['IO', [2000], 'mg']], 'traukuliams, nutraukus juos midazolamu: 2000 mg per 15 min, toliau 500 mg kas 12 val. – gydytojo sprendimu (JTS TBI PFC)'),
      D('para', 'Paracetamolis', null, 'Kiti', [['IV', [1], 'g'], ['PO', [1000, 1300], 'mg']], 'per burną 1000–1300 mg kas 8 val. (TCCC 2026); IV 1 g per 15 min (> 50 kg)', [['IV', 15, '15 mg/kg']]),
      D('melox', 'Meloksikamas', null, 'Kiti', [['PO', [15], 'mg']], 'kartą per parą (TCCC 2026)'),
      D('lido', 'Lidokainas', null, 'Kiti', [['IO', [20, 40], 'mg']], 'IO skausmui prieš infuziją – 2 % be konservantų 20–40 mg lėtai per 2 min; vietinė nejautra (infiltracija, pvz. drenui) – 1 % iki 3 mg/kg (80 kg – 240 mg = 24 ml)', [['infiltr.', 3, 'infiltracija iki 3 mg/kg']]),
      D('ins', 'Insulinas + gliukozė (hiperkalemija)', null, 'Kiti', [['IV', [10], 'IU']], '10 IU + 25 g gliukozės'),
      D('ond', 'Ondansetronas', null, 'Kiti', [['IV', [4], 'mg'], ['IO', [4], 'mg'], ['IM', [4], 'mg'], ['ODT', [4], 'mg']], 'kas 8 val. pagal poreikį; ODT – burnoje tirpstanti tabletė'),
      D('meto', 'Metoklopramidas', null, 'Kiti', [['IV', [10], 'mg']], ''),
      D('glu', 'Gliukozė 10 % (hipoglikemija)', null, 'Kiti', [['IV', [200], 'ml'], ['IO', [200], 'ml']], '200 ml 10 % gliukozės (20 g) per 15 min'),
      D('amx', 'Amoksiklavas', null, 'Antibiotikai', [['IV', [1.2], 'g']], ''),
      D('cro', 'Ceftriaksonas', null, 'Antibiotikai', [['IV', [2], 'g'], ['IO', [2], 'g'], ['IM', [2], 'g']], ''),
      D('ert', 'Ertapenemas', null, 'Antibiotikai', [['IV', [1], 'g']], ''),
      D('mox', 'Moksifloksacinas', null, 'Antibiotikai', [['PO', [400], 'mg']], ''),
      D('cfd', 'Cefadroksilis', null, 'Antibiotikai', [['PO', [1], 'g']], '')
    ]
  };
  const drugsFor = set => DRUGS[set] || DRUGS.role1;
  const drugBy = (id, set) => drugsFor(set).find(d => d.id === id) || DRUGS.role1.concat(DRUGS.medevac).find(d => d.id === id);
  // instruktoriaus įvykiai: [kodas, pavadinimas, grupė, aplinka (''|medevac|role1)]
  const EVENTS = [
    ['tqloose', 'Atsileido turniketas', 'kraujavimas', ''],
    ['newbleed', 'Naujas kraujavimas…', 'kraujavimas', ''],
    ['retens', 'Vėl įsitempė pneumotoraksas', 'kvėpavimas', ''],
    ['vomit', 'Vėmimas / aspiracija', 'kvėpavimas', ''],
    ['o2off', 'Nukrito deguonies kaukė', 'įranga', ''],
    ['ivout', 'Ištraukta IV / IO', 'įranga', ''],
    ['ecgoff', 'Atlipo EKG elektrodas', 'įranga', ''],
    ['spo2off', 'Nukrito SpO₂ jutiklis', 'įranga', ''],
    ['probeson', 'Jutikliai prijungti', 'įranga', ''],
    ['nibpoff', 'Nuimta AKS manžetė', 'įranga', ''],
    ['painup', 'Skausmas stiprėja', 'būklė', ''],
    ['newinj', 'Naujas sužalojimas…', 'būklė', ''],
    ['vib', 'Vibracija (artefaktai)', 'transportas', 'medevac'],
    ['noise', 'Triukšmas – aliarmai negirdimi', 'transportas', 'medevac'],
    ['land', 'Nusileidimas – perdavimas (MIST)', 'transportas', 'medevac'],
    ['evac', 'Evakuacija atvyko – ATMISTER', 'evakuacija', 'role1'],
    ['vf', 'Skilvelių virpėjimas', 'sustojimas', ''],
    ['asys', 'Asistolija', 'sustojimas', ''],
    ['rosc', 'ROSC – pulsas grįžo', 'sustojimas', '']
  ];
  // mechanizmų šablonai: [kodas, pavadinimas, aprašas, sužalojimai]
  const MECH = [
    ['ied', 'Sprogimas (SSU)', 'Kojos amputacija, skeveldros, pneumotoraksas, galva', [{ k: 'bleed', loc: 'RightLeg', sev: 1 }, { k: 'bleed', loc: 'LeftLeg', sev: 0.45 }, { k: 'ptx', side: 'R', sev: 0.35 }, { k: 'tbi', sev: 0.55 }]],
    ['gswc', 'Šautinė krūtinė', 'Atviras pneumotoraksas + hemotoraksas', [{ k: 'optx', side: 'L', sev: 0.6 }, { k: 'htx', side: 'L', sev: 0.45 }]],
    ['gswt', 'Šautinė šlaunis', 'Arterinis kraujavimas', [{ k: 'bleed', loc: 'RightLeg', sev: 0.7 }]],
    ['groin', 'Kirkšnies žaizda', 'Jungties kraujavimas – galūnės turniketas netinka', [{ k: 'bleed', loc: 'LeftLeg|j', sev: 0.7 }]],
    ['abd', 'Skeveldros pilve', 'Nesuspaudžiamas vidinis kraujavimas', [{ k: 'bleed', loc: 'Spleen', sev: 0.45 }, { k: 'bleed', loc: 'SmallIntestine', sev: 0.2 }]],
    ['fire', 'Šarvuočio gaisras', 'Nudegimai + inhaliacinė trauma', [{ k: 'burn', sev: 0.4 }, { k: 'aw', sev: 0.35 }, { k: 'bronch', sev: 0.45 }]],
    ['face', 'Veido trauma', 'Kvėpavimo takų obstrukcija', [{ k: 'aw', sev: 0.75 }]],
    ['tbi', 'Kritimas / galvos trauma', 'Sunki GST', [{ k: 'tbi', sev: 0.75 }, { k: 'aw', sev: 0.35 }]],
    ['tam', 'Skeveldra krūtinėje', 'Širdies tamponada', [{ k: 'tam', sev: 40 }]],
    ['none', 'Be sužalojimų', 'Sužalojimus pridėsite vėliau', []]
  ];
  // ── pagalba iki atvykimo (priešistorė) – pagal teikėjo lygį (MARCH gidas: CLS – kovos gelbėtojas, CMC – kovos medikas) ──
  // iki MEDEVAC – CLS lygio veiksmai ir vaistai; iki Role 1 – iki CMC lygio
  const LVLS = { medevac: ['CLS'], role1: ['CLS', 'CMC'] };
  const LVLN = { CLS: 'kovos gelbėtojas', CMC: 'kovos medikas' };
  // [kortelės veiksmas, pavadinimas, lygis, numatytasis laikas (min nuo sužeidimo)]
  const PRE_INJ = {
    limb: [['tq', 'Turniketas', 'CLS', 2], ['pack', 'Tamponavimas + spaudimas', 'CLS', 3], ['pdress', 'Spaudžiamasis tvarstis', 'CLS', 4]],
    junc: [['pack', 'Tamponavimas + spaudimas', 'CLS', 3], ['jtq', 'Jungties turniketas', 'CMC', 8]],
    soft: [['pack', 'Tamponavimas + spaudimas', 'CLS', 3], ['pdress', 'Spaudžiamasis tvarstis', 'CLS', 4]],
    ptx: [['ndc', 'Adatinė dekompresija', 'CLS', 10]],
    optx: [['occl', 'Krūtinės lipdukas (ventiliuojamas)', 'CLS', 3], ['ndc', 'Adatinė dekompresija', 'CLS', 10]],
    aw: [['pos', 'Galvos atlošimas / žandikaulio stūmimas', 'CLS', 1], ['npa', 'Nosiaryklės vamzdelis (NPA)', 'CLS', 3], ['cric', 'Krikotiroidotomija', 'CMC', 8]]
  };
  function preInj(j) { const g = j.k === 'bleed' ? (locBy(j.loc) || [0, 0, 'limb'])[2] : j.k; return PRE_INJ[g] || []; }
  // bendri: [kodas, pavadinimas, lygis, min, operacijos]
  const PRE_GEN = [
    ['hpmk', 'Hipotermijos prevencija', 'CLS', 10, [{ tx: 'hpmk' }]],
    ['cwmp', 'CWMP: paracetamolis + meloksikamas', 'CLS', 15, [{ drug: 'para', dose: 1300, unit: 'mg', route: 'PO' }, { drug: 'melox', dose: 15, unit: 'mg', route: 'PO' }]],
    ['abxpo', 'Cefadroksilis 1 g per os', 'CLS', 15, [{ drug: 'cfd', dose: 1, unit: 'g', route: 'PO' }]],
    ['txa', 'TXA 2 g IV / IO', 'CMC', 20, [{ drug: 'txa', dose: 2, unit: 'g', route: 'IV' }]],
    ['ket', 'Ketaminas 50 mg IN', 'CMC', 20, [{ drug: 'ket', dose: 50, unit: 'mg', route: 'IN' }]],
    ['blood', 'Pilnas kraujas 500 ml', 'CMC', 30, [{ fluid: 'Blood', ml: 500, rate: 50 }]],
    ['ca', 'Kalcio gliukonatas 10 % 30 ml', 'CMC', 32, [{ drug: 'ca', dose: 30, unit: 'ml', route: 'IV' }]],
    ['cro', 'Ceftriaksonas 2 g IV', 'CMC', 25, [{ drug: 'cro', dose: 2, unit: 'g', route: 'IV' }]]
  ];
  // vedlio pasirinkimai → monitoriaus stotelės [{t (s), by, ops}]; inj – su raktais (key), pre – {'uid:kodas': min}
  function preOps(inj, pre, ff, set) {
    const L = [], lv = LVLS[set] || LVLS.role1, ffm = Math.floor((+ff || 0) / 60);
    Object.keys(pre || {}).forEach(key => {
      const [uid, code] = key.split(':'), m = Math.max(0, Math.min(ffm, Math.round(+pre[key] || 0)));
      if (uid === 'g') { const G = PRE_GEN.find(x => x[0] === code); if (G && lv.indexOf(G[2]) >= 0) L.push({ t: m * 60, by: G[2].toLowerCase(), ops: G[4].map(o => Object.assign({ n: G[1] }, o)) }); return; }
      const j = inj.find(x => x.uid === uid); if (!j) return;
      const A = preInj(j).find(x => x[0] === code); if (!A || lv.indexOf(A[2]) < 0) return;
      L.push({ t: m * 60, by: A[2].toLowerCase(), ops: [{ card: j.key, a: code, n: A[1] + ' – ' + injName(j).name }] });
    });
    return L.sort((a, b) => a.t - b.t);
  }
  // ── procedūrų plytelės pagal traumų grupes ──
  // [grupė, pavadinimas, ikona, veiksmų kodai (kortelių ir bendrų)]
  const PROC = [
    ['M', 'Kraujavimas', 'drop', ['tq', 'jtq', 'pack', 'pdress', 'tqre', 'tqconv']],
    ['A', 'Kvėpavimo takai', 'mouth', ['pos', 'npa', 'suct', 'sga', 'cric', 'ett']],
    ['R', 'Krūtinė', 'lung', ['occl', 'occlu', 'seal', 'burp', 'ndc', 'fthor', 'tube']],
    ['B', 'Kvėpavimas', 'wind', ['o2', 'o2off', 'bvm', 'vent', 'bvmoff']],
    ['C', 'Širdis', 'heart', ['pcd', 'tamx']],
    ['H', 'Hipotermija', 'therm', ['hpmk', 'warm']]
  ];
  const PSHORT = { tq: 'Turniketas', jtq: 'Jungties turniketas', pack: 'Tamponavimas', pdress: 'Spaudž. tvarstis', tqre: 'Turniketas vėl', tqconv: 'Konversija', pos: 'Atlošti / stumti', npa: 'NPA', suct: 'Atsiurbti', sga: 'i-gel', cric: 'Krikotir.', ett: 'Intubacija',
    occl: 'Krūtinės lipdukas', occlu: 'Lipdukas be vožtuvo', seal: 'Lipdukas', tamx: 'Chirurgija', burp: 'Atpūsti lipduką', ndc: 'Adatinė dekompr.', fthor: 'Pirštinė torakost.', tube: 'Krūtinės drenas', o2: 'Deguonis', o2off: 'O₂ nuimti', bvm: 'BVM', vent: 'DPV (ventiliacija)', bvmoff: 'Nebeventiliuoti', pcd: 'Perikardiocentezė', hpmk: 'HPMK', warm: 'Šildymas' };
  // ≈ Pulse 4.3.1 tokios funkcijos neturi – rodiklių pokytis apytikslis (programėlės sprendimas)
  const APX = {
    'inj:burn': 'Pulse neturi nudegimų modelio – skysčių netekimas modeliuojamas kaip lėtas kraujavimas per odą',
    'inj:tbi': 'Pulse GST rodiklių beveik nekeičia – Cushingo reakciją (ŠSD ↓, AKS ↑, retas kvėpavimas) prideda programėlė',
    'inj:pain': 'Pulse neturi skausmo dirgiklio – modeliuojama ūmiu stresu (ŠSD, AKS ↑); analgetikus įvertina programėlė',
    'act:pdress': 'Pulse neturi tvarsčio – kraujavimas tik susilpninamas',
    'act:pos': 'Pulse neturi šios procedūros – obstrukcija sumažinama',
    'act:npa': 'Pulse neturi NPA – obstrukcija sumažinama',
    'act:suct': 'Pulse neturi atsiurbimo – obstrukcija šiek tiek sumažinama',
    'act:sga': 'Pulse intubacija be ventiliatoriaus netinka – modeliuojama kaip kvėpavimo takų atvėrimas',
    'act:cric': 'Pulse intubacija be ventiliatoriaus netinka – modeliuojama kaip kvėpavimo takų atvėrimas',
    'act:ett': 'Pulse ventiliatorius neprijungtas – modeliuojama kaip kvėpavimo takų atvėrimas (ventiliaciją sakykite garsiai)',
    'act:pcd': 'Pulse neturi perikardiocentezės – skystis iš perikardo siurbiamas 2 min (telefono modelyje skystis vėl kaupiasi po ~20 min)',
    'act:occlu': 'Pulse lipduko be vožtuvo neskiria – modeliuojama kaip įprastas okliuzinis tvarstis',
    'act:tube': 'Pulse 4.3.1 drenas įtampos pneumotoraksą neišsprendžia – modeliuojama kaip dekompresija',
    'act:tqconv': 'Pulse nemodeliuoja reperfuzijos (K⁺, acidozė) – tik žurnale',
    'act:htube': 'Pulse 4.3.1 drenas pleuros kraujo nepašalina – drenavus sustabdomas tolesnis kaupimasis',
    'act:fthor': 'Pulse neturi pirštinės torakostomijos – modeliuojama kaip dekompresija',
    'act:seal': 'Uždaram pneumotoraksui lipdukas modelio nekeičia – tik žurnale',
    'act:burp': 'Pulse neturi – tik žurnale (telefono modelyje įtampa atslūgsta)',
    'fl:LactatedRingers': 'Pulse neturi Ringerio tirpalo – lašinamas kaip NaCl 0,9 %',
    'drug:esket': 'Pulse neturi esketamino – modeliuojama kaip ketaminas',
    'route:IN': 'Pulse neturi intranazalinio vartojimo – modeliuojama kaip į raumenį',
    'route:IO': 'IO modelyje – kaip IV'
  };
  const apx = key => APX[key] || '';
  return { LO, LVLS, LVLN, PRE_INJ, PRE_GEN, preInj, preOps, PROC, PSHORT, APX, apx, SETTINGS, PATIENTS, LOCS, SEV, SIDES, INJ, injBy, locBy, cmpOf, injAct, injName, cardActions, STATES, BAD, TX, txFor, O2DEV, FLUIDS, VOLS, RATES, DRUGS, drugsFor, drugBy, EVENTS, MECH };
})();
