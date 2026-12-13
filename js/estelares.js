// Apartado «Sistemas estelares»: binarias reales, binarias de rayos X y Sgr A* con las estrellas S.
// Usa la escena, la cámara, el tiempo (S.t, días julianos) y las utilidades del script principal.
"use strict";
(function () {
  const D = window.DATOS_EST;
  if (!D) return;
  const UA_DIA_KMS = 1.495978707e8 / 86400;          // 1 ua/día en km/s
  const C_KMS = 299792.458, C_UA_DIA = C_KMS / UA_DIA_KMS;
  const GM_SOL_UA3_DIA2 = 2.959122082855911e-4;      // G·M☉ en ua³/día²
  const LAMBDA_T = 26159;                            // hc/(λk) a 550 nm (K)
  const ULD = 0.55;

  const E = {fam: null, sis: null, cuerpos: [], nodos: [], hojas: [], pos: [], mallas: [], halos: [], etq: [],
    seguir: -1, ext: 1, nodoRef: null, x: null, precF: 10};
  const g = new THREE.Group();
  let puntosE = null, gOrbE = null, flechaE = null, gX = null;
  const v3 = new THREE.Vector3(), v3b = new THREE.Vector3();

  // ------------------------------------------------------------ órbitas relativas
  // Constantes de Thiele-Innes: (Δα*, Δδ, z alejándose) → coordenadas de la página
  // (x = −Δα*, hacia el oeste; y = Δδ, al norte; z hacia el observador).
  function prepararElem(el) {
    const q = Object.assign({}, el);
    q.n = DOSPI / el.P; q.sq = Math.sqrt(1 - el.e * el.e);
    matriz(q, el.w);
    return q;
  }
  function matriz(q, wDeg) {
    const i = q.i * GR, W = q.W * GR, w = wDeg * GR;
    const A = Math.cos(w) * Math.cos(W) - Math.sin(w) * Math.sin(W) * Math.cos(i);
    const B = Math.cos(w) * Math.sin(W) + Math.sin(w) * Math.cos(W) * Math.cos(i);
    const F = -Math.sin(w) * Math.cos(W) - Math.cos(w) * Math.sin(W) * Math.cos(i);
    const G = -Math.sin(w) * Math.sin(W) + Math.cos(w) * Math.cos(W) * Math.cos(i);
    const C = Math.sin(w) * Math.sin(i), H = Math.cos(w) * Math.sin(i);
    q.P1 = [-B, A, -C];      // imagen del eje x del plano orbital (hacia el periastro)
    q.Q1 = [-G, F, -H];      // imagen del eje y del plano orbital
    q.N1 = [q.P1[1] * q.Q1[2] - q.P1[2] * q.Q1[1], q.P1[2] * q.Q1[0] - q.P1[0] * q.Q1[2], q.P1[0] * q.Q1[1] - q.P1[1] * q.Q1[0]];
  }
  function relativa(q, t, out) {
    let w = q.w;
    if (q.prec) {                                   // precesión de Schwarzschild del periastro
      const wt = q.w + q.prec * E.precF * (t - q.tp) / q.P;
      if (Math.abs(wt - q._wm) > 1e-6) { matriz(q, wt); q._wm = wt; }
    }
    const Ek = kepler(q.n * (t - q.tp), q.e);
    const x = q.a * (Math.cos(Ek) - q.e), y = q.a * q.sq * Math.sin(Ek);
    out[0] = q.P1[0] * x + q.Q1[0] * y; out[1] = q.P1[1] * x + q.Q1[1] * y; out[2] = q.P1[2] * x + q.Q1[2] * y;
    return out;
  }
  function masa(nodo) {
    if (nodo.b !== undefined) return E.cuerpos[nodo.b].M || 0;
    if (nodo.centro !== undefined) return E.cuerpos[nodo.centro].M;
    return masa(nodo.c[0]) + masa(nodo.c[1]);
  }
  function prepararArbol(nodo, nivel) {
    if (nodo.b !== undefined) return;
    if (nodo.centro !== undefined) {
      nodo.q = nodo.sat.map(s => { const q = prepararElem(s.el); q.b = s.b; return q; });
      E.nodos.push(nodo);
      return;
    }
    nodo.q = prepararElem(nodo.el);
    nodo.m1 = masa(nodo.c[0]); nodo.m2 = masa(nodo.c[1]);
    nodo.nivel = nivel;
    for (const h of nodo.c) if (h.b !== undefined) E.cuerpos[h.b].iSup = !!nodo.i_sup;
    E.nodos.push(nodo);
    prepararArbol(nodo.c[0], nivel + 1); prepararArbol(nodo.c[1], nivel + 1);
  }
  const rtmp = [0, 0, 0];
  function evaluar(nodo, t, cx, cy, cz, P) {
    if (nodo.b !== undefined) { P[nodo.b].set(cx, cy, cz); return; }
    if (nodo.centro !== undefined) {
      P[nodo.centro].set(cx, cy, cz);
      for (const q of nodo.q) { relativa(q, t, rtmp); P[q.b].set(cx + rtmp[0], cy + rtmp[1], cz + rtmp[2]); }
      return;
    }
    relativa(nodo.q, t, rtmp);
    const f1 = nodo.m2 / (nodo.m1 + nodo.m2), f2 = nodo.m1 / (nodo.m1 + nodo.m2);
    const rx = rtmp[0], ry = rtmp[1], rz = rtmp[2];
    evaluar(nodo.c[0], t, cx - f1 * rx, cy - f1 * ry, cz - f1 * rz, P);
    evaluar(nodo.c[1], t, cx + f2 * rx, cy + f2 * ry, cz + f2 * rz, P);
  }
  const Ptmp = [], Ptmp2 = [];
  function posiciones(t, P) { evaluar(E.sis.arbol, t, 0, 0, 0, P); return P; }

  // ------------------------------------------------------------ construcción de la escena
  function colorCuerpo(c) {
    if (c.tipo === "agujero") return new THREE.Color(0x111111);
    if (c.tipo === "neutrones") return new THREE.Color(0xbfe0ff);
    return colorTeff(c.T);
  }
  function radioMin(c) { return c.R || 1e-9; }

  function construirSis(fam, sis) {
    vaciar(grupo); grupo.position.set(0, 0, 0);
    vaciar(g); grupo.add(g);
    $("estAct").textContent = sis.n;
    E.fam = fam; E.sis = sis; E.cuerpos = sis.cuerpos; E.nodos = []; E.x = sis.x || null;
    $("info").style.display = "none"; E.selB = null;
    prepararArbol(sis.arbol, 0);
    if (sis.s) {                                   // precesión para S2 (y para la estrella seguida)
      const GM = sis.s.M * GM_SOL_UA3_DIA2;
      for (const q of sis.arbol.q) q.dw = 6 * Math.PI * GM / (C_UA_DIA * C_UA_DIA * q.a * (1 - q.e * q.e)) / GR;
    }
    E.pos = E.cuerpos.map(() => new THREE.Vector3());
    E.vMin = Math.min(...E.nodos.map(n => Array.isArray(n.q) ? Math.min(...n.q.map(q => q.P)) : n.q.P));
    Ptmp.length = 0; Ptmp2.length = 0;
    E.cuerpos.forEach(() => { Ptmp.push(new THREE.Vector3()); Ptmp2.push(new THREE.Vector3()); });
    // cuerpos
    E.mallas = []; E.halos = []; E.etq = [];
    E.cuerpos.forEach((c, k) => {
      const col = colorCuerpo(c);
      let m;
      if (E.x && k === 1 && E.x.roche) m = mallaRoche(E.x.roche.don, E.x.roche.mu, 1 - E.x.roche.mu, col);
      else m = new THREE.Mesh(GEO_ESFERA, new THREE.MeshBasicMaterial({color: col}));
      g.add(m); E.mallas.push(m);
      let h = null;
      if (c.tipo === "estrella" || c.tipo === "enana_blanca") {
        h = new THREE.Sprite(new THREE.SpriteMaterial({map: TEX_HALO, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55}));
        g.add(h);
      } else if (c.tipo === "agujero") {
        h = new THREE.Sprite(new THREE.SpriteMaterial({map: texturaAnillo(), color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8}));
        g.add(h);
      }
      E.halos.push(h);
      const l = etiqueta(c.n, k === 0 ? "st" : ""); g.add(l); E.etq.push(l);
    });
    // puntos de tamaño fijo
    const n = E.cuerpos.length, geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    const cols = new Float32Array(3 * n);
    E.cuerpos.forEach((c, k) => (c.tipo === "agujero" ? new THREE.Color(0x9a8f80) : colorCuerpo(c)).toArray(cols, 3 * k));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    puntosE = new THREE.Points(geo, new THREE.PointsMaterial({size: sis.s ? 5 : 7, sizeAttenuation: false, vertexColors: true, map: TEX_PUNTO, transparent: true, depthWrite: false, alphaTest: 0.05}));
    puntosE.frustumCulled = false; puntosE.renderOrder = 2; g.add(puntosE);
    // órbitas (líneas en el sistema del centro de masas de cada nivel: se mueven con él)
    gOrbE = new THREE.Group(); g.add(gOrbE);
    E.lineas = [];
    for (const nodo of E.nodos) {
      const lista = nodo.centro !== undefined ? nodo.q.map(q => ({q, nodo, sat: q.b})) : [{q: nodo.q, nodo}];
      for (const L of lista) {
        const col = L.sat !== undefined ? colorCuerpo(E.cuerpos[L.sat]) : new THREE.Color(0x8fa3d8);
        const lg = new THREE.BufferGeometry();
        lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 721), 3));
        const dash = nodo.cielo === false;
        const mat = dash ? new THREE.LineDashedMaterial({color: col, transparent: true, opacity: 0.55, dashSize: L.q.a * 0.05, gapSize: L.q.a * 0.04})
                         : new THREE.LineBasicMaterial({color: col, transparent: true, opacity: sis.s ? 0.45 : 0.6});
        // en una binaria se dibuja la órbita del secundario alrededor del centro de masas
        L.f = L.sat !== undefined ? 1 : nodo.m1 / (nodo.m1 + nodo.m2);
        L.f1 = L.sat !== undefined ? 0 : nodo.m2 / (nodo.m1 + nodo.m2);
        const ln = new THREE.Line(lg, mat); ln.frustumCulled = false;
        L.linea = ln; L.dash = dash; gOrbE.add(ln);
        if (L.sat === undefined && L.f1 > 0.02) {        // y la del primario
          const lg2 = new THREE.BufferGeometry();
          lg2.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 721), 3));
          const ln2 = new THREE.Line(lg2, mat.clone()); ln2.material.opacity = 0.35; ln2.frustumCulled = false;
          L.linea2 = ln2; gOrbE.add(ln2);
        }
        E.lineas.push(L);
        trazar(L);
      }
    }
    // binarias de rayos X
    gX = null;
    if (E.x) construirX();
    // dirección de la Tierra
    E.ext = sis.ext || extension();
    flechaE = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), E.ext * 1.2, 0x8fb7ff, E.ext * 0.07, E.ext * 0.03);
    const lf = etiqueta("hacia la Tierra", "ref"); lf.position.set(0, 0, E.ext * 1.25); flechaE.add(lf);
    g.add(flechaE);
    // nodo de referencia (vista polar): el más interior que contiene al cuerpo seguido o el raíz
    E.nodoRef = sis.arbol.centro !== undefined ? null : nodoPrincipal();
    // selector «Centrar en»
    const sel = $("estSeg");
    const opNodos = E.nodos.map((n, k) => n !== sis.arbol && n.c ? `<option value="${-k - 2}">Centro de masas de ${nombreNodo(n)}</option>` : "").join("");
    sel.innerHTML = `<option value="-1">Centro de masas del sistema</option>` + opNodos + E.cuerpos.map((c, k) => `<option value="${k}">${c.n}</option>`).join("");
    const np = nodoPrincipal();
    E.seguir = np !== sis.arbol && np.c ? -E.nodos.indexOf(np) - 2 : (sis.seguir == null ? -1 : sis.seguir);
    sel.value = String(E.seguir);
    $("estPrec").hidden = !sis.s;
    E.vis = E.cuerpos.map(() => true);
    if (sis.s) {
      E.curS = sis.s.s2;
      $("estCur").innerHTML = E.cuerpos.map((c, k) => k ? `<option value="${k}">${c.n}</option>` : "").join("");
      $("estCur").value = String(E.curS);
      $("estVis").innerHTML = E.cuerpos.map((c, k) => k ? `<label><input type="checkbox" data-k="${k}" checked>${c.n}</label>` : "").join("");
      $("estVis").querySelectorAll("input").forEach(ch => ch.onchange = () => { E.vis[+ch.dataset.k] = ch.checked; aplicarVisibles(); });
      aplicarVisibles();
      marcarPrecesion();
    }
    fijarVelocidad(sis.vel || 1);
    E.vel0 = sis.vel || 1;
    MODOS.est.vista("oblicua");
    MODOS.est.visibilidad();
    fichaSis();
    $("hudT").textContent = sis.n;
    $("hudS").textContent = [sis.d ? `${sig(sis.d, 3)} pc (${sig(sis.d * 3.2616, 3)} años luz)` : null, fam.n, `${E.cuerpos.length} cuerpos`].filter(Boolean).join(" · ");
    $("load").style.display = "none";
    document.querySelectorAll("#estSis button").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === sis.id));
    history.replaceState(null, "", "#est/" + sis.id);
  }
  function nodoPrincipal() {          // el nivel cuyo periodo marca la velocidad inicial (el de P más cercano a 8·vel)
    let mejor = E.sis.arbol, dm = 1e99;
    for (const nd of E.nodos) if (nd.q && !Array.isArray(nd.q)) {
      const d = Math.abs(Math.log(nd.q.P / (8 * (E.sis.vel || 1))));
      if (d < dm) { dm = d; mejor = nd; }
    }
    return mejor;
  }
  function extension() {
    const nd = nodoPrincipal();
    return nd.q && !Array.isArray(nd.q) ? nd.q.a * (1 + nd.q.e) * 1.1 : 1;
  }
  function trazar(L) {                         // geometría de la órbita (relativa al centro de masas del nivel)
    const q = L.q, arr = L.linea.geometry.attributes.position.array;
    const arr2 = L.linea2 ? L.linea2.geometry.attributes.position.array : null;
    for (let k = 0; k <= 720; k++) {
      const Ek = DOSPI * k / 720, x = q.a * (Math.cos(Ek) - q.e), y = q.a * q.sq * Math.sin(Ek);
      for (let j = 0; j < 3; j++) {
        const v = q.P1[j] * x + q.Q1[j] * y;
        arr[3 * k + j] = L.f * v;
        if (arr2) arr2[3 * k + j] = -L.f1 * v;
      }
    }
    L.linea.geometry.attributes.position.needsUpdate = true;
    if (L.dash) L.linea.computeLineDistances();
    if (arr2) { L.linea2.geometry.attributes.position.needsUpdate = true; if (L.dash) L.linea2.computeLineDistances(); }
  }
  function texturaAnillo() {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const x = c.getContext("2d"), gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.36, "rgba(0,0,0,0)"); gr.addColorStop(0.39, "rgba(255,255,255,1)");
    gr.addColorStop(0.46, "rgba(255,255,255,.25)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }

  // ------------------------------------------------------------ binarias de rayos X
  // Superficie r(θ, φ) en unidades de a alrededor del centro de la estrella, en el sistema que gira
  // (x del acretor a la donante, z normal a la órbita). Se escala por a y se orienta en cada fotograma.
  function geometriaRadios(R) {
    const nth = R.length - 1, nph = R[0].length - 1, pos = [], idx = [];
    for (let a = 0; a <= nth; a++) {
      const t = Math.PI * a / nth;
      for (let b = 0; b <= nph; b++) {
        const f = DOSPI * b / nph, r = R[a][b];
        pos.push(r * Math.sin(t) * Math.cos(f), r * Math.sin(t) * Math.sin(f), r * Math.cos(t));
      }
    }
    for (let a = 0; a < nth; a++) for (let b = 0; b < nph; b++) {
      const i0 = a * (nph + 1) + b, i1 = i0 + nph + 1;
      idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }
  function mallaRoche(R, _mu, _x2, col) {
    const m = new THREE.Mesh(geometriaRadios(R), new THREE.MeshBasicMaterial({color: col}));
    m.userData.roche = true;
    return m;
  }
  function texturaDiscoX(X) {
    const N = 1024, c = document.createElement("canvas"); c.width = c.height = N;
    const ctx = c.getContext("2d"), img = ctx.createImageData(N, N), d = img.data;
    const Rout = X.disco.Rout, Rin = X.disco.Rin, Rs = X.disco.R, Ts = X.disco.T;
    const lTmin = Math.log10(Ts[Ts.length - 1]), lTmax = Math.log10(Math.max(...Ts));
    const pitch = Math.tan(25 * GR), A = X.disco.amp_esp, man = X.disco.ang_mancha * GR;
    const lR0 = Math.log(Rs[0]), dlR = (Math.log(Rs[Rs.length - 1]) - lR0) / (Rs.length - 1);
    const cache = new Map();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (2 * (i + 0.5) / N - 1) * Rout, y = (1 - 2 * (j + 0.5) / N) * Rout;
      const r = Math.hypot(x, y), o = 4 * (j * N + i);
      if (r > Rout || r < Rin) { d[o + 3] = 0; continue; }
      const k = Math.min(Rs.length - 1, Math.max(0, Math.round((Math.log(r) - lR0) / dlR)));
      const T = Ts[k];
      let col = cache.get(k);
      if (!col) { col = colorTeff(Math.min(Math.max(T, 2200), 30000)); cache.set(k, col); }
      const s = (Math.log10(T) - lTmin) / (lTmax - lTmin);     // 0 en el borde, 1 en el centro
      let I = 0.38 + 0.62 * Math.pow(s, 0.9);
      // dos brazos espirales de marea (m = 2), que se arrastran: el ángulo crece hacia dentro
      const u = r / Rout, phi = Math.atan2(y, x);
      if (u > 0.3) {
        const fase = 2 * (phi - 25 * GR + Math.log(u) / pitch);
        const amp = A * Math.pow((u - 0.3) / 0.7, 0.8);
        I *= Math.max(0.15, 1 + 2.2 * amp * (Math.pow(0.5 + 0.5 * Math.cos(fase), 5) * 3.0 - 0.74));
      }
      // mancha brillante donde el chorro alcanza el borde
      const dx = x - Rout * Math.cos(man), dy = y - Rout * Math.sin(man);
      const hs = Math.exp(-(dx * dx + dy * dy) / (2 * (0.06 * Rout) ** 2));
      // el borde se difumina un poco
      const borde = Math.min(1, (1 - u) / 0.03);
      const rr = Math.min(1, col.r * I + 1.1 * hs), gg = Math.min(1, col.g * I + 1.0 * hs), bb = Math.min(1, col.b * I + 0.75 * hs);
      d[o] = rr * 255; d[o + 1] = gg * 255; d[o + 2] = bb * 255; d[o + 3] = 255 * Math.min(1, (0.8 + 0.2 * s + hs) * borde);
    }
    ctx.putImageData(img, 0, 0);
    const tx = new THREE.CanvasTexture(c);
    return tx;
  }
  function construirX() {
    const X = E.x, a = E.sis.arbol.q.a;
    gX = new THREE.Group(); g.add(gX);
    // lóbulos críticos (malla de alambre), centrados en cada estrella
    const matL = new THREE.MeshBasicMaterial({color: 0x8fa3d8, wireframe: true, transparent: true, opacity: 0.18});
    X.lob1M = new THREE.Mesh(geometriaRadios(X.roche.lob1), matL);
    X.lob2M = new THREE.Mesh(geometriaRadios(X.roche.lob2), matL.clone());
    gX.add(X.lob1M, X.lob2M);
    // disco
    const Rd = X.disco.Rout, rin = Math.max(X.disco.Rin, Rd * 0.002);
    X.discoM = new THREE.Mesh(new THREE.RingGeometry(rin, Rd, 256, 8),
      new THREE.MeshBasicMaterial({map: texturaDiscoX(X), transparent: true, side: THREE.DoubleSide, depthWrite: false}));
    X.discoM.renderOrder = 1;
    gX.add(X.discoM);
    // chorro desde L1: línea y partículas (en unidades de a, sistema que gira)
    const pts = X.chorro_L1, arr = new Float32Array(3 * pts.length);
    pts.forEach((p, k) => { arr[3 * k] = p[0]; arr[3 * k + 1] = p[1]; arr[3 * k + 2] = 0; });
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    X.chorroM = new THREE.Group();
    X.chorroM.add(new THREE.Line(lg, new THREE.LineBasicMaterial({color: 0xffb060, transparent: true, opacity: 0.8})));
    const NP = 40, pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * NP), 3));
    X.partL1 = new THREE.Points(pg, new THREE.PointsMaterial({size: 4, sizeAttenuation: false, color: 0xffd08a, map: TEX_PUNTO, transparent: true, depthWrite: false}));
    X.partL1.frustumCulled = false; X.chorroM.add(X.partL1); X.faseL1 = Math.random();
    gX.add(X.chorroM);
    // partículas del disco exterior, en órbitas keplerianas alrededor del acretor
    const ND = 300, dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * ND), 3));
    X.partD = new THREE.Points(dg, new THREE.PointsMaterial({size: 2.5, sizeAttenuation: false, color: 0xffe2b0, map: TEX_PUNTO, transparent: true, opacity: 0.8, depthWrite: false}));
    X.partD.frustumCulled = false;
    X.pdR = []; X.pdF = [];
    for (let k = 0; k < ND; k++) { X.pdR.push(Rd * (0.3 + 0.68 * Math.sqrt(Math.random()))); X.pdF.push(Math.random() * DOSPI); }
    X.GM1 = E.cuerpos[0].M * GM_SOL_UA3_DIA2;
    gX.add(X.partD);
    // chorros relativistas
    X.jetM = null;
    if (X.chorros) {
      const L = 2.5 * a, grp = new THREE.Group();
      for (const s of [1, -1]) {
        const cono = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * a, 0.004 * a, L, 32, 1, true),
          new THREE.MeshBasicMaterial({color: 0x9cc8ff, transparent: true, opacity: 0.16 * X.chorros.intensidad + 0.04, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
        cono.rotation.x = s > 0 ? Math.PI / 2 : -Math.PI / 2;      // eje del cilindro (y) → z local
        cono.position.z = s * L / 2;
        grp.add(cono);
      }
      const NK = 24, kg = new THREE.BufferGeometry();
      kg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * NK), 3));
      X.nudos = new THREE.Points(kg, new THREE.PointsMaterial({size: 5, sizeAttenuation: false, color: 0xcfe4ff, map: TEX_PUNTO, transparent: true, opacity: 0.4 + 0.6 * X.chorros.intensidad, depthWrite: false, blending: THREE.AdditiveBlending}));
      X.nudos.frustumCulled = false; grp.add(X.nudos); X.jetL = L;
      X.jetM = grp; g.add(grp);
    }
    // haz del púlsar
    X.pulM = null;
    if (X.pulsar) {
      const grp = new THREE.Group(), L = 1.5 * a;
      for (const s of [1, -1]) {
        const cono = new THREE.Mesh(new THREE.ConeGeometry(0.12 * a, L, 24, 1, true),
          new THREE.MeshBasicMaterial({color: 0xd8f0ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
        cono.position.y = s * L / 2; cono.rotation.z = s > 0 ? Math.PI : 0;   // vértice en la estrella
        grp.add(cono);
      }
      X.pulEje = new THREE.Group(); X.pulEje.add(grp); grp.rotation.x = 45 * GR;   // eje magnético a 45° del de giro (esquemático)
      X.pulM = new THREE.Group(); X.pulM.add(X.pulEje); g.add(X.pulM);
    }
  }
  const mBase = new THREE.Matrix4(), qBase = new THREE.Quaternion();
  function actualizarX(dt) {
    const X = E.x, nodo = E.sis.arbol, q = nodo.q, a = q.a;
    const pA = E.pos[0], pD = E.pos[1];
    // base del sistema que gira: x del acretor a la donante, z normal a la órbita
    const ex = v3.copy(pD).sub(pA).normalize();
    const ez = new THREE.Vector3(q.N1[0], q.N1[1], q.N1[2]).normalize();
    const ey = v3b.crossVectors(ez, ex).normalize();
    mBase.makeBasis(ex, ey, ez); qBase.setFromRotationMatrix(mBase);
    const kR = S.ks;
    // donante deformada (geometría alrededor de su centro)
    const don = E.mallas[1];
    don.quaternion.copy(qBase); don.position.copy(pD); don.scale.setScalar(a);
    X.lob1M.quaternion.copy(qBase); X.lob1M.position.copy(pA); X.lob1M.scale.setScalar(a);
    X.lob2M.quaternion.copy(qBase); X.lob2M.position.copy(pD); X.lob2M.scale.setScalar(a);
    X.discoM.quaternion.copy(qBase); X.discoM.position.copy(pA);
    // chorro L1: el sistema que gira tiene el origen en el centro de masas (acretor en x = −μ)
    X.chorroM.quaternion.copy(qBase);
    const cm = v3.copy(pA).multiplyScalar(nodo.m1).addScaledVector(pD, nodo.m2).divideScalar(nodo.m1 + nodo.m2);
    X.chorroM.position.copy(cm); X.chorroM.scale.setScalar(a);
    // partículas por el chorro con su ritmo real (puntos separados dt_chorro/Ω)
    const pts = X.chorro_L1, NP = X.partL1.geometry.attributes.position.count;
    const avance = S.juega ? (S.atras ? -1 : 1) * S.vel * dt * (DOSPI / q.P) / X.dt_chorro : 0;
    X.faseL1 = ((X.faseL1 * pts.length + avance) / pts.length) % 1; if (X.faseL1 < 0) X.faseL1 += 1;
    const pa = X.partL1.geometry.attributes.position.array;
    for (let k = 0; k < NP; k++) {
      const s = ((X.faseL1 + k / NP) % 1) * (pts.length - 1), i0 = Math.floor(s), fr = s - i0, i1 = Math.min(i0 + 1, pts.length - 1);
      pa[3 * k] = pts[i0][0] * (1 - fr) + pts[i1][0] * fr; pa[3 * k + 1] = pts[i0][1] * (1 - fr) + pts[i1][1] * fr; pa[3 * k + 2] = 0;
    }
    X.partL1.geometry.attributes.position.needsUpdate = true;
    // partículas del disco: ángulo kepleriano en el sistema inercial, menos el giro de la binaria
    const pd = X.partD.geometry.attributes.position.array, om = DOSPI / q.P;
    const dts = S.juega ? (S.atras ? -1 : 1) * S.vel * dt : 0;
    for (let k = 0; k < X.pdR.length; k++) {
      const r = X.pdR[k];
      X.pdF[k] += (Math.sqrt(X.GM1 / (r * r * r)) - om) * dts;
      pd[3 * k] = r * Math.cos(X.pdF[k]); pd[3 * k + 1] = r * Math.sin(X.pdF[k]); pd[3 * k + 2] = 0;
    }
    X.partD.geometry.attributes.position.needsUpdate = true;
    X.partD.quaternion.copy(qBase); X.partD.position.copy(pA);
    // chorros relativistas: perpendiculares al disco; los nudos avanzan con el reloj real (no a escala)
    if (X.jetM) {
      X.jetM.quaternion.copy(qBase); X.jetM.position.copy(pA);
      const ka = X.nudos.geometry.attributes.position.array, NK = ka.length / 3, ph = (performance.now() / 1500) % 1;
      for (let k = 0; k < NK; k++) {
        const s = k % 2 ? 1 : -1, u = ((Math.floor(k / 2) / (NK / 2)) + ph) % 1;
        ka[3 * k] = 0; ka[3 * k + 1] = 0; ka[3 * k + 2] = s * u * X.jetL;
      }
      X.nudos.geometry.attributes.position.needsUpdate = true;
    }
    if (X.pulM) {
      X.pulM.quaternion.copy(qBase); X.pulM.position.copy(pA);
      X.pulEje.rotation.set(0, 0, 0);
      X.pulEje.rotateOnAxis(new THREE.Vector3(0, 0, 1), DOSPI * ((S.t * 86400 / X.pulsar.P) % 1));
      X.pulLento = S.vel * 86400 <= 0.6;     // segundos simulados por segundo real
      X.pulM.visible = $("oPu").checked && X.pulLento;
    }
  }

  // ------------------------------------------------------------ fotograma
  function actualizarEst(dt) {
    if (!E.sis) return;
    posiciones(S.t, E.pos);
    // centrar en el cuerpo elegido
    if (E.seguir >= 0) grupo.position.copy(E.pos[E.seguir]).multiplyScalar(-1);
    else if (E.seguir <= -2) { cmNodo(E.nodos[-E.seguir - 2], grupo.position); grupo.position.multiplyScalar(-1); }
    else grupo.position.set(0, 0, 0);
    const pa = puntosE.geometry.attributes.position.array;
    E.cuerpos.forEach((c, k) => {
      const p = E.pos[k], m = E.mallas[k];
      if (!(E.x && k === 1)) { m.position.copy(p); m.scale.setScalar(radioMin(c) * S.ks); }
      if (E.halos[k]) {
        E.halos[k].position.copy(p);
        const R = radioMin(c) * S.ks;
        v3b.copy(p).add(grupo.position);
        const px = 2 * camara.position.distanceTo(v3b) * Math.tan(camara.fov * GR / 2) / Math.max(1, fig.clientHeight);
        E.halos[k].scale.setScalar(c.tipo === "agujero" ? Math.max(R * 5.2, px * 18) : Math.max(R * 2.2, px * (E.sis.s ? 10 : 22)));
      }
      E.etq[k].position.copy(p);
      pa[3 * k] = p.x; pa[3 * k + 1] = p.y; pa[3 * k + 2] = p.z;
    });
    puntosE.geometry.attributes.position.needsUpdate = true;
    // órbitas: cada una alrededor del centro de masas de su nivel
    for (const L of E.lineas) {
      if (L.sat !== undefined) {
        L.linea.position.copy(E.pos[L.nodo.centro]);
        if (L.q.prec && $("prec").value !== "0") { trazar(L); }
      } else {
        // centro de masas del nivel = media ponderada de sus cuerpos
        cmNodo(L.nodo, L.linea.position);
        if (L.linea2) L.linea2.position.copy(L.linea.position);
      }
    }
    flechaE.position.copy(grupo.position).multiplyScalar(-1);
    if (E.x) actualizarX(dt);
  }
  function cmNodo(nodo, out) {
    let mt = 0; out.set(0, 0, 0);
    (function rec(n) {
      if (n.b !== undefined) { const m = E.cuerpos[n.b].M || 0; out.addScaledVector(E.pos[n.b], m); mt += m; return; }
      rec(n.c[0]); rec(n.c[1]);
    })(nodo);
    if (mt > 0) out.divideScalar(mt);
  }

  // ------------------------------------------------------------ curvas
  const brillo = T => T ? 1 / Math.expm1(LAMBDA_T / T) : 0;
  function luz(t) {
    posiciones(t, Ptmp);
    let F = 0, F0 = 0;
    const n = E.cuerpos.length;
    for (let i = 0; i < n; i++) {
      const ci = E.cuerpos[i];
      if (!(ci.tipo === "estrella" || ci.tipo === "enana_blanca") || !ci.R) continue;
      const Bi = brillo(ci.T), Fi = Math.PI * ci.R * ci.R * Bi * (1 - ULD / 3);
      F0 += Fi;
      let tapado = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const cj = E.cuerpos[j];
        if (ci.iSup || cj.iSup) continue;             // inclinación supuesta: el eclipse sería ficticio
        if (!cj.R || Ptmp[j].z <= Ptmp[i].z) continue;     // j debe estar delante (más cerca del observador)
        const d = Math.hypot(Ptmp[j].x - Ptmp[i].x, Ptmp[j].y - Ptmp[i].y);
        if (d >= ci.R + cj.R) continue;
        const A = areaSolape(d, ci.R, cj.R);
        const mu = Math.sqrt(Math.max(0, 1 - Math.min(1, d / ci.R) ** 2));
        tapado += A * Bi * (1 - ULD * (1 - mu));
      }
      F += Fi - Math.min(tapado, Fi);
    }
    return F0 > 0 ? F / F0 : 1;
  }
  function rayosX(t) {                           // 1 si la fuente (acretor) se ve, 0 si la tapa la donante
    posiciones(t, Ptmp);
    const A = Ptmp[0], Dn = Ptmp[1], R2 = E.cuerpos[1].R;
    if (Dn.z <= A.z) return 1;
    return Math.hypot(A.x - Dn.x, A.y - Dn.y) < R2 ? 0 : 1;
  }
  function velocidades(t, out) {                 // km/s, positiva si se aleja (z de la página hacia el observador)
    const h = Math.max(1e-4, E.vMin * 1e-4);
    posiciones(t - h, Ptmp); posiciones(t + h, Ptmp2);
    for (let k = 0; k < E.cuerpos.length; k++) out[k] = -(Ptmp2[k].z - Ptmp[k].z) / (2 * h) * UA_DIA_KMS;
    return out;
  }
  function curvasEst() {
    if (!$("oCu").checked || !E.sis) return;
    E.vMin = Math.min(...E.nodos.map(n => Array.isArray(n.q) ? Math.min(...n.q.map(q => q.P)) : n.q.P));
    const w = cvC.clientWidth, h = cvC.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    if (cvC.width !== Math.round(w * dpr)) { cvC.width = Math.round(w * dpr); cvC.height = Math.round(h * dpr); }
    gc.setTransform(dpr, 0, 0, dpr, 0, 0); gc.clearRect(0, 0, w, h);
    const N = Math.max(200, Math.min(600, Math.round(w / 1.5))), span = VENTANA_S * S.vel, sgn = S.atras ? -1 : 1;
    const x0 = 58, x1 = w - 10, yA = [8, h / 2 - 6], yB = [h / 2 + 10, h - 16];
    gc.font = "11px Inter, sans-serif"; gc.lineWidth = 1.3;
    const marco = (y, titulo, et) => {
      gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, y[0], x1 - x0, y[1] - y[0]);
      gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(titulo, x0 + 6, y[0] + 12);
      gc.textAlign = "right"; gc.fillText(et[0], x0 - 4, y[0] + 9); gc.fillText(et[1], x0 - 4, y[1]);
    };
    const traza = (y, lo, hi, datos, col) => {
      gc.strokeStyle = col; gc.beginPath();
      for (let k = 0; k < N; k++) {
        const X = x0 + (x1 - x0) * k / (N - 1), Y = y[1] - (y[1] - y[0]) * (datos[k] - lo) / (hi - lo);
        k ? gc.lineTo(X, Y) : gc.moveTo(X, Y);
      }
      gc.stroke();
    };
    const ts = []; for (let k = 0; k < N; k++) ts.push(S.t - sgn * span * (N - 1 - k) / (N - 1));
    // panel superior
    if (E.sis.rx) {
      const X = ts.map(rayosX);
      marco(yA, "Rayos X: fuente visible (1) o eclipsada por la donante (0)", ["1", "0"]);
      traza(yA, -0.1, 1.1, X, "#b9a7ff");
    } else if (E.sis.s) {
      const k = E.curS;
      marco(yA, `Distancia de ${E.cuerpos[k].n} a Sgr A* (ua)`, ["", ""]);
      const r = ts.map(t => { posiciones(t, Ptmp); return Ptmp[k].distanceTo(Ptmp[0]); });
      const mx = Math.max(...r) * 1.05;
      gc.fillStyle = "#9aa3c0"; gc.textAlign = "right"; gc.fillText(sig(mx, 2), x0 - 4, yA[0] + 9); gc.fillText("0", x0 - 4, yA[1]);
      traza(yA, 0, mx, r, colorCuerpo(E.cuerpos[k]).getStyle());
    } else {
      const F = ts.map(luz), fmin = Math.min(...F);
      const lo = fmin > 0.995 ? 0.99 : fmin - (1 - fmin) * 0.1;
      marco(yA, "Flujo relativo a 550 nm (eclipses; no se calculan en los pares de inclinación desconocida)", [fmt(1.002, 3), fmt(lo, 3)]);
      traza(yA, lo, 1.002, F, "#ffcf6b");
    }
    // panel inferior: velocidades radiales
    const n = E.cuerpos.length, V = [];
    let sel = E.cuerpos.map((c, k) => k).filter(k => E.cuerpos[k].M > 0);
    if (E.sis.s) sel = [E.curS];
    else if (E.seguir <= -2) {                       // solo los cuerpos del par seguido
      const h = []; (function rec(m) { if (m.b !== undefined) h.push(m.b); else { rec(m.c[0]); rec(m.c[1]); } })(E.nodos[-E.seguir - 2]);
      sel = h;
    }
    const tmpv = new Array(n);
    for (const t of ts) V.push(velocidades(t, tmpv).slice());
    let vmax = 0;
    for (const v of V) for (const k of sel) vmax = Math.max(vmax, Math.abs(v[k]));
    let VR = null;
    if (E.sis.s) {                                   // con el corrimiento gravitatorio y el Doppler transversal
      const k = sel[0], GM = E.sis.s.M * GM_SOL_UA3_DIA2;
      VR = ts.map((t, j) => {
        posiciones(t, Ptmp); const r = Ptmp[k].distanceTo(Ptmp[0]);
        posiciones(t + 1e-3, Ptmp2); const v = Ptmp2[k].distanceTo(Ptmp[k]) / 1e-3 * UA_DIA_KMS;
        return V[j][k] + (v * v / 2 + GM / r * UA_DIA_KMS * UA_DIA_KMS) / C_KMS;
      });
      for (const x of VR) vmax = Math.max(vmax, Math.abs(x));
    }
    vmax = vmax * 1.1 || 1;
    marco(yB, E.sis.s ? "Velocidad radial (km/s): newtoniana (azul) y observada con la relatividad (naranja)" : "Velocidades radiales (km/s; positivas si se alejan)", [sig(vmax, 2), "−" + sig(vmax, 2)]);
    for (const k of sel) traza(yB, -vmax, vmax, V.map(v => v[k]), E.sis.s ? "#8fb7ff" : (E.cuerpos[k].tipo === "agujero" ? "#bbbbbb" : colorCuerpo(E.cuerpos[k]).getStyle()));
    if (VR) traza(yB, -vmax, vmax, VR, "#f0a35a");
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left";
    gc.fillText("−" + textoDuracion(span), x0, h - 3); gc.textAlign = "right"; gc.fillText("ahora", x1, h - 3);
  }

  // ------------------------------------------------------------ vista, visibilidad, selección, fichas
  function vistaEst(tipo) {
    const Dd = E.ext * 2.8;
    ctl.target.set(0, 0, 0);
    if (tipo === "tierra") camara.position.set(0, 0, Dd);
    else if (tipo === "polar") {
      const N = E.nodoRef ? E.nodoRef.q.N1 : [0, 0, 1];
      camara.position.set(N[0] * Dd + 1e-4 * Dd, N[1] * Dd, N[2] * Dd + 1e-4 * Dd);
    } else camara.position.set(Dd * 0.45, Dd * 0.55, Dd * 0.75);
    ctl.update();
  }
  function visibilidadEst() {
    if (!E.sis) return;
    const X = E.x;
    const muestra = (id, si) => { $(id).closest("label").style.display = si ? "" : "none"; };
    muestra("oRo", !!X); muestra("oDi", !!X); muestra("oL1", !!X); muestra("oJe", !!(X && X.chorros)); muestra("oPu", !!(X && X.pulsar));
    gOrbE.visible = $("oOr").checked;
    flechaE.visible = $("oTi").checked;
    const nm = $("oNm").checked;
    const vis = k => !E.vis || E.vis[k] !== false;
    E.etq.forEach((l, k) => { l.visible = nm && vis(k); l.element.style.display = nm && vis(k) ? "" : "none"; });
    E.mallas.forEach((m, k) => { if (!(E.x && k === 1)) m.visible = vis(k); });
    E.halos.forEach((h, k) => { if (h) h.visible = vis(k); });
    for (const L of E.lineas) if (L.sat !== undefined) L.linea.visible = vis(L.sat);
    flechaE.traverse(o => { if (o.isCSS2DObject) o.element.style.display = flechaE.visible ? "" : "none"; });
    $("curvas").style.display = $("oCu").checked ? "block" : "none";
    if (E.x) {
      E.x.lob1M.visible = E.x.lob2M.visible = $("oRo").checked;
      E.x.discoM.visible = E.x.partD.visible = $("oDi").checked;
      E.x.chorroM.visible = $("oL1").checked;
      if (E.x.jetM) E.x.jetM.visible = $("oJe").checked;
    }
  }
  function clicEst(mx, my, r) {
    let mejor = -1, dm = 16;
    E.pos.forEach((p, k) => {
      if (E.vis && E.vis[k] === false) return;
      v3.copy(p).add(grupo.position).project(camara);
      if (v3.z > 1) return;
      const sx = (v3.x + 1) / 2 * r.width, sy = (1 - v3.y) / 2 * r.height, d = Math.hypot(sx - mx, sy - my);
      if (d < dm) { dm = d; mejor = k; }
    });
    if (mejor >= 0) { fichaCuerpo(mejor); if (E.sis.s && mejor > 0) elegirCurva(mejor); }
  }
  const TIPO = {estrella: "estrella", enana_blanca: "enana blanca", agujero: "agujero negro", neutrones: "estrella de neutrones"};
  const EST = {M: "masa", R: "radio", T: "temperatura"};
  function fichaCuerpo(k) {
    E.selB = k;
    const c = E.cuerpos[k], s = E.sis;
    const sup = cl => c.est && c.est.includes(cl) ? ' class="sup" title="Valor estimado"' : "";
    let radio = "—";
    if (c.Rsol) radio = c.tipo === "agujero" || c.tipo === "neutrones" || c.Rsol < 0.05 ? `${sig(c.Rsol * 695700, 3)} km` : `${sig(c.Rsol, 3)} R☉`;
    const fil = [["Tipo", TIPO[c.tipo] + (c.sp ? ` (${c.sp})` : "")], ["Masa", `<span${sup("M")}>${c.M >= 1e5 ? fmt(c.M / 1e6, 2) + "·10⁶" : sig(c.M, 3)} M☉</span>`],
      [c.tipo === "agujero" ? "Radio de Schwarzschild" : "Radio", `<span${sup("R")}>${radio}</span>`],
      ["Temperatura efectiva", c.T ? `<span${sup("T")}>${fmt(c.T, 0)} K</span>` : "—"]];
    let nota = "";
    if (c.est && c.est.length) nota += `<div class="nota">En naranja, valores estimados (${c.est.map(x => EST[x]).join(", ")}), no medidos.</div>`;
    if (s.s && k > 0) {
      const q = s.arbol.q.find(q => q.b === k);
      if (q) {
        fil.push(["Periodo", textoDuracion(q.P)], ["Semieje mayor", `${sig(q.a, 4)} ua (${sig(q.a / s.s.R0, 3)}″)`], ["Excentricidad", fmt(q.e, 4)],
          ["Pericentro", `${sig(q.a * (1 - q.e), 4)} ua (${sig(q.a * (1 - q.e) / (s.s.M * 9.8705e-9 * 2), 3)} radios de Schwarzschild)`],
          ["Inclinación, Ω, ω", `${fmt(q.i, 1)}°, ${fmt(q.W, 1)}°, ${fmt(q.w, 1)}°`], ["Precesión de Schwarzschild por órbita", `${fmt(q.dw * 60, 2)}′`]);
      }
    }
    mostrarInfo(`<b>${c.n}</b><table>${fil.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join("")}<tbody id="dinamE"></tbody></table>${nota}`);
    fichaViva();
  }
  function fichaViva() {
    if (E.selB == null || $("info").style.display !== "block") return;
    const el = document.getElementById("dinamE"); if (!el) return;
    const k = E.selB, v = velocidades(S.t, new Array(E.cuerpos.length));
    posiciones(S.t, Ptmp);
    let html = `<tr><td>Velocidad radial</td><td>${sig(v[k], 3)} km/s</td></tr>`;
    if (E.sis.s && k > 0) html += `<tr><td>Distancia a Sgr A*</td><td>${sig(Ptmp[k].distanceTo(Ptmp[0]), 4)} ua</td></tr>`;
    el.innerHTML = html;
  }
  function filaNodo(n, nombre) {
    const q = n.q, sq = n.cielo === false ? ' class="sup"' : "";
    return `<tr><td>${nombre}</td><td>${textoDuracion(q.P)}</td><td>${sig(q.a, 3)}</td><td>${fmt(q.e, 3)}</td><td>${fmt(q.i, 1)}</td><td${sq}>${fmt(q.W, 0)}</td></tr>`;
  }
  function nombreNodo(n) {
    const hojas = []; (function rec(m) { if (m.b !== undefined) hojas.push(E.cuerpos[m.b].n); else { rec(m.c[0]); rec(m.c[1]); } })(n);
    const lado = m => { const h = []; (function rec(x) { if (x.b !== undefined) h.push(E.cuerpos[x.b].n); else { rec(x.c[0]); rec(x.c[1]); } })(m); return h.length > 1 ? "(" + h.join(", ") + ")" : h[0]; };
    return lado(n.c[0]) + " – " + lado(n.c[1]);
  }
  function fichaSis() {
    const s = E.sis;
    let tabla = "";
    if (s.arbol.centro === undefined) {
      tabla = `<table class="pl"><thead><tr><th>Par</th><th>P</th><th>a (ua)</th><th>e</th><th>i (°)</th><th>Ω (°)</th></tr></thead><tbody>${E.nodos.map(n => filaNodo(n, nombreNodo(n))).join("")}</tbody></table>`;
      const notas = E.nodos.filter(n => n.nota).map(n => `<div class="nota">${n.nota}</div>`).join("");
      tabla += notas;
    } else {
      tabla = `<div class="nota">${s.arbol.q.length} estrellas${s.s.omitidas.length ? ` (se omite ${s.s.omitidas.join(", ")}, en órbita hiperbólica)` : ""}. Pulsa una estrella para ver su ficha; el deslizador de precesión actúa sobre S2 o sobre la estrella elegida en «Centrar en».</div>`;
    }
    const cuerpos = `<table class="pl" style="margin-top:8px"><thead><tr><th>Cuerpo</th><th>M (M☉)</th><th>T (K)</th></tr></thead><tbody>${E.cuerpos.slice(0, s.s ? 1 : 99).map((c, k) => `<tr data-k="${k}"><td><span style="color:${c.tipo === "agujero" ? "#bbb" : colorCuerpo(c).getStyle()}">●</span> ${c.n}</td><td>${c.M >= 1e5 ? fmt(c.M / 1e6, 2) + "·10⁶" : sig(c.M, 3)}</td><td>${c.T ? fmt(c.T, 0) : "—"}</td></tr>`).join("")}</tbody></table>`;
    const im = IMAGENES[s.id] || [];
    const bot = im.length ? `<h2>Observaciones</h2><div class="row">${im.map((x, j) => `<button class="btn chico" data-img="${j}">${x.boton}</button>`).join("")}</div>` : "";
    $("ficha").innerHTML = `<div><b>${s.n}</b></div><p style="margin:6px 0;font-size:13.5px">${s.texto}</p>${tabla}${cuerpos}<div class="nota">En naranja, Ω supuesto (orientación convencional).</div>`;
    $("obs").innerHTML = bot;      // antes de «Ficha del sistema»
    $("obs").querySelectorAll("button[data-img]").forEach(b => b.onclick = () => verImagen(im[+b.dataset.img]));
    $("ficha").querySelectorAll("tbody tr[data-k]").forEach(tr => tr.onclick = () => fichaCuerpo(+tr.dataset.k));
  }
  // ------------------------------------------------------------ imágenes observadas (solo observaciones reales, no ilustraciones)
  // Se cargan de la web de cada fuente al pulsar: hace falta conexión a internet.
  const IMAGENES = {
    sirio: [{boton: "Imagen del telescopio espacial Hubble", src: "https://cdn.esahubble.org/archives/images/screen/heic0516a.jpg",
      pie: "Sirio A (saturada, con los picos de difracción del telescopio) y Sirio B, el punto pequeño abajo a la izquierda, unas 10 000 veces más débil en el visible. WFPC2, 2003-2004; separación de unos 8″ en esa época.",
      credito: "NASA, ESA, H. Bond (STScI) y M. Barstow (Universidad de Leicester). Licencia CC BY 4.0.", fuente: "https://esahubble.org/images/heic0516a/"}],
    algol: [{boton: "Imágenes interferométricas de CHARA", src: "https://commons.wikimedia.org/wiki/Special:FilePath/Algol_AB_movie_imaged_with_the_CHARA_interferometer_-_labeled.gif",
      pie: "Algol A y B reconstruidas en la banda H (1,65 µm) con el interferómetro CHARA a lo largo de la órbita de 2,87 días: se ve a B, la subgigante fría, girar alrededor de A. Separación ~2,2 mas (milisegundos de arco), entre 30 y 60 veces menos que la resolución del Hubble en el infrarrojo cercano.",
      credito: "F. Baron et al. 2012, ApJ 752, 20 (CHARA, Universidad de Míchigan); montaje de los fotogramas en Wikimedia Commons, donde figura su licencia.", fuente: "https://arxiv.org/abs/1205.0754"}],
    cygx1: [{boton: "Rayos X (Chandra)", src: "https://chandra.cfa.harvard.edu/photo/2011/cygx1/cygx1_xray_420.jpg",
      pie: "Cygnus X-1 en rayos X con el observatorio Chandra: el sistema no se resuelve (es una fuente puntual); la difusión del halo se debe al polvo interestelar en la línea de visión. El disco y el agujero negro solo se estudian por su espectro y su variabilidad.",
      credito: "NASA/CXC.", fuente: "https://chandra.cfa.harvard.edu/photo/2011/cygx1/"},
      {boton: "Chorro en radio (artículo)", src: null,
      pie: "Stirling et al. (2001) resolvieron con el VLBA un chorro relativista de unos 15 mas (~30 ua a 2,2 kpc) en el estado espectral duro (figura 1 del artículo). No hay una versión de la imagen con licencia libre para mostrarla aquí: se abre el artículo.",
      credito: "A. M. Stirling et al. 2001, MNRAS 327, 1273.", fuente: "https://arxiv.org/abs/astro-ph/0107192"}],
    sgra: [{boton: "Imagen polarizada del EHT (2024)", src: "https://cdn.eso.org/images/screen/eso2406a.jpg",
      pie: "Sgr A* con el Event Horizon Telescope a 1,3 mm en luz polarizada: las líneas indican la orientación del campo magnético, ordenado en espiral. El anillo mide unos 52 µas, unas 5 veces el radio de Schwarzschild (la sombra de un agujero de 4,3 millones de M☉ a 8,3 kpc).",
      credito: "EHT Collaboration. Licencia CC BY 4.0.", fuente: "https://www.eso.org/public/news/eso2406/"},
      {boton: "Primera imagen del EHT (2022)", src: "https://cdn.eso.org/images/news/eso2208-eht-mwa.jpg",
      pie: "Primera imagen de Sgr A* (observaciones de 2017, publicada en 2022): promedio de miles de reconstrucciones, porque la emisión varía en minutos (el periodo orbital en la órbita circular estable más interna es de 4 a 30 min según el espín).",
      credito: "EHT Collaboration. Licencia CC BY 4.0.", fuente: "https://www.eso.org/public/news/eso2208-eht-mw/"}]
  };
  function verImagen(x) {
    let ov = document.getElementById("imgObs");
    if (!ov) {
      ov = document.createElement("div"); ov.id = "imgObs";
      ov.style.cssText = "position:fixed;inset:0;background:rgba(3,5,12,.92);z-index:50;display:flex;align-items:center;justify-content:center;padding:24px";
      ov.onclick = ev => { if (ev.target === ov || ev.target.classList.contains("x")) ov.remove(); };
      document.body.appendChild(ov);
    }
    const enlace = `<a href="${x.fuente}" target="_blank" rel="noopener" style="color:#8fb7ff">${x.src ? "Página de la fuente" : "Abrir el artículo"}</a>`;
    ov.innerHTML = `<div style="max-width:min(1000px,94vw);color:#d7dcec;font-size:14px;line-height:1.45;position:relative">
      <button class="x btn chico" style="position:absolute;right:0;top:-34px" aria-label="Cerrar">Cerrar ×</button>
      ${x.src ? `<img src="${x.src}" alt="${x.boton}" style="max-width:100%;max-height:72vh;display:block;margin:0 auto 10px;border-radius:6px"
        onerror="this.outerHTML='<div class=&quot;msg&quot;>No se ha podido cargar la imagen (hace falta conexión a internet).</div>'">` : ""}
      <div>${x.pie}</div><div style="color:#9aa3c0;margin-top:6px">${x.credito} ${enlace}</div></div>`;
  }

  // precesión: factor 0 (sin), 1, 10 o 100
  const FACT = [0, 1, 10, 100];
  function marcarPrecesion() {
    E.precF = FACT[+$("prec").value];
    $("precv").textContent = E.precF === 0 ? "sin precesión" : E.precF === 1 ? "real (×1)" : "×" + E.precF;
    if (!E.sis || !E.sis.s) return;
    const k = E.curS;
    for (const L of E.lineas) {
      const q = L.q;
      q.prec = (L.sat === k && E.precF > 0) ? q.dw : 0;
      if (!q.prec) { matriz(q, q.w); q._wm = q.w; trazar(L); }
    }
  }
  $("prec").oninput = marcarPrecesion;
  $("estSeg").onchange = () => { E.seguir = +$("estSeg").value; };
  // Sgr A*: estrella de las curvas y estrellas visibles
  function elegirCurva(k) {
    E.curS = k; $("estCur").value = String(k);
    if (!E.vis[k]) { E.vis[k] = true; const ch = $("estVis").querySelector(`input[data-k="${k}"]`); if (ch) ch.checked = true; aplicarVisibles(); }
    marcarPrecesion();
  }
  $("estCur").onchange = () => elegirCurva(+$("estCur").value);
  function aplicarVisibles() {
    if (!E.sis || !E.sis.s) return;
    const idx = E.cuerpos.map((c, k) => k).filter(k => k === 0 || E.vis[k]);
    puntosE.geometry.setIndex(idx);
    $("estVisN").textContent = `${idx.length - 1} de ${E.cuerpos.length - 1}`;
    visibilidadEst();
  }
  const marcarTodas = f => { $("estVis").querySelectorAll("input").forEach(ch => { const k = +ch.dataset.k; ch.checked = f(k); E.vis[k] = ch.checked; }); aplicarVisibles(); };
  $("estTodas").onclick = () => marcarTodas(() => true);
  $("estNinguna").onclick = () => marcarTodas(() => false);
  $("estSola").onclick = () => marcarTodas(k => k === E.curS);

  // ------------------------------------------------------------ menús
  function menuFamilias(famId, sisId) {
    $("estFam").innerHTML = D.familias.map(f => `<button class="btn chico" data-id="${f.id}" aria-pressed="${f.id === famId}">${f.n}</button>`).join("");
    $("estFam").querySelectorAll("button").forEach(b => b.onclick = () => menuFamilias(b.dataset.id));
    const fam = D.familias.find(f => f.id === famId) || D.familias[0];
    $("estSis").innerHTML = fam.s.map(s => `<button class="btn chico" data-id="${s.id}">${s.n}</button>`).join("");
    $("estSis").querySelectorAll("button").forEach(b => b.onclick = () => { $("dEstSis").open = false; construirSis(fam, fam.s.find(s => s.id === b.dataset.id)); });
    const sis = fam.s.find(s => s.id === sisId) || fam.s[0];
    construirSis(fam, sis);
  }
  function iniciar(id) {
    let famId = D.familias[0].id;
    if (id) { for (const f of D.familias) if (f.s.some(s => s.id === id)) famId = f.id; }
    else if (E.sis) { famId = E.fam.id; id = E.sis.id; }
    menuFamilias(famId, id);
  }

  MODOS.est = {iniciar, actualizar: actualizarEst, curvas: curvasEst, vista: vistaEst, visibilidad: visibilidadEst,
    clic: clicEst, ficha_viva: fichaViva, _E: E};
})();
