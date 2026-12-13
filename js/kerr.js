// Apartado «Entorno de un agujero negro»: partículas de prueba (estrellas, nubes, manchas calientes) que siguen
// geodésicas temporales de la métrica de Kerr, integradas en directo (coordenadas de Boyer-Lindquist,
// formulación hamiltoniana, Runge-Kutta de 4.º orden en el tiempo propio). Unidades geométricas G = c = M = 1.
// No incluye el flujo de acreción (requiere magnetohidrodinámica relativista) ni la imagen con lente gravitatoria.
"use strict";
(function () {
  const TSOL = 4.925490947e-6;               // GM☉/c³ en segundos
  const RG_KM = 1.476625;                    // GM☉/c² en km
  const UA_KM = 1.495978707e8;
  const MASAS = [["sgra", "Sgr A* (4,30·10⁶ M☉)", 4.30e6], ["m87", "M87* (6,5·10⁹ M☉)", 6.5e9], ["cygx1", "Cyg X-1 (21,2 M☉)", 21.2], ["estelar", "agujero estelar de 10 M☉", 10]];
  const COLORES = ["#ffcf6b", "#7fd1ff", "#ff8a7a", "#9be38f", "#d6a4ff", "#ffa94d"];

  // ------------------------------------------------------------ métrica de Kerr (M = 1)
  function inversa(r, th, a) {               // componentes contravariantes g^{μν}
    const s = Math.sin(th), c = Math.cos(th), s2 = Math.max(s * s, 1e-12);
    const Sig = r * r + a * a * c * c, Del = r * r - 2 * r + a * a, A = (r * r + a * a) ** 2 - a * a * Del * s2;
    return {tt: -A / (Sig * Del), tf: -2 * a * r / (Sig * Del), ff: (Del - a * a * s2) / (Sig * Del * s2), rr: Del / Sig, hh: 1 / Sig};
  }
  function ham(r, th, pr, ph, E, L, a) {
    const g = inversa(r, th, a);
    return 0.5 * (g.tt * E * E - 2 * g.tf * E * L + g.ff * L * L + g.rr * pr * pr + g.hh * ph * ph);
  }
  // y = [t, r, θ, φ, p_r, p_θ]; derivadas respecto al tiempo propio
  function deriv(y, E, L, a, out) {
    const r = y[1], th = y[2], pr = y[4], ph = y[5], g = inversa(r, th, a);
    out[0] = -g.tt * E + g.tf * L;                     // dt/dτ  (p_t = −E, p_φ = L)
    out[1] = g.rr * pr;
    out[2] = g.hh * ph;
    out[3] = -g.tf * E + g.ff * L;                     // dφ/dτ
    const hr = 1e-6 * r, hth = 1e-6;
    out[4] = -(ham(r + hr, th, pr, ph, E, L, a) - ham(r - hr, th, pr, ph, E, L, a)) / (2 * hr);
    out[5] = -(ham(r, th + hth, pr, ph, E, L, a) - ham(r, th - hth, pr, ph, E, L, a)) / (2 * hth);
    return out;
  }
  const rHor = a => 1 + Math.sqrt(1 - a * a);
  function rIsco(a, retro) {                 // Bardeen, Press y Teukolsky (1972)
    const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a)), z2 = Math.sqrt(3 * a * a + z1 * z1);
    return 3 + z2 + (retro ? 1 : -1) * Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
  }
  const rFot = (a, retro) => 2 * (1 + Math.cos((2 / 3) * Math.acos(retro ? a : -a)));
  const periodoCirc = (r, a, retro) => 2 * Math.PI * (r ** 1.5 + (retro ? -a : a));   // para un observador lejano
  function vCirc(r, a, retro) {              // velocidad de la órbita circular ecuatorial medida por el observador de momento angular nulo
    const s = retro ? -1 : 1, D = r * r - 2 * r + a * a;
    return (r * r - 2 * s * a * Math.sqrt(r) + a * a) / (Math.sqrt(D) * (r ** 1.5 + s * a));
  }

  // ------------------------------------------------------------ estado
  const K = {a: 0.9, masa: "sgra", part: [], tM: 0, titulo: "", texto: "", plantilla: null, sel: 0, velM: 30};
  let malla = [], puntos = null, lineas = [], etqs = [], buf = [], puntosN = null, lineasN = [];
  // marcador hueco (anillo) para las partículas newtonianas
  const TEX_ANILLOP = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    x.strokeStyle = "#fff"; x.lineWidth = 9; x.beginPath(); x.arc(32, 32, 24, 0, 2 * Math.PI); x.stroke();
    return new THREE.CanvasTexture(c);
  })();
  // color de la gemela newtoniana: el tono complementario del de la partícula, más claro
  function colorN(k) {
    const c = new THREE.Color(COLORES[k % COLORES.length]), h = {}; c.getHSL(h);
    return new THREE.Color().setHSL((h.h + 0.5) % 1, Math.max(h.s, 0.6), 0.72);
  }
  function vueltasK() { const v = +$("kEst").value; return v > 0 ? Math.pow(10, (v - 20) / 10) : 0; }
  const ITER_MS = 12;
  const kmTexto = x => x >= 1e6 ? `${sig(x / 1e6, 3)} millones de km` : `${sig(x, 3)} km`;
  const Mmasa = () => MASAS.find(m => m[0] === K.masa)[2];
  const dias = tM => tM * Mmasa() * TSOL / 86400;          // GM/c³ → días
  const tMde = d => d * 86400 / (Mmasa() * TSOL);

  function nuevaParticula(o) {
    return Object.assign({nombre: "partícula", r0: 10, f: 1, inc: 0, retro: false, fi0: 0}, o || {});
  }
  function condiciones(p) {                  // a partir de r0, fracción f de la velocidad circular, inclinación ι y sentido
    const a = K.a, r = p.r0, th = Math.PI / 2;
    const Sig = r * r, Del = r * r - 2 * r + a * a, A = (r * r + a * a) ** 2 - a * a * Del;
    const alfa = Math.sqrt(Sig * Del / A), om = 2 * a * r / A, w = Math.sqrt(A / Sig);
    let v = p.f * (r > rFot(a, p.retro) * 1.0001 ? vCirc(r, a, p.retro) : 0.99);
    if (!isFinite(v) || v < 0) v = 0;
    v = Math.min(v, 0.995);
    const g = 1 / Math.sqrt(1 - v * v), s = p.retro ? -1 : 1, ii = p.inc * Math.PI / 180;
    const vf = s * v * Math.cos(ii), vh = -v * Math.sin(ii);
    const L = g * vf * w, ph = g * vh * Math.sqrt(Sig), E = g * alfa + om * L;
    return {y: [0, r, th, p.fi0 * Math.PI / 180, 0, ph], E, L, tau: 0, dentro: false, est: [], peri: [], nodos: [], prev: null};
  }
  // Comparación newtoniana: la misma partícula (mismo r₀, misma dirección de la velocidad, f veces la velocidad
  // circular de Kepler √(GM/r₀)) en el potencial −GM/r, integrada en cartesianas con el tiempo t del observador
  // lejano. Se detiene al llegar a r = 2 GM/c² (el radio del horizonte de Schwarzschild, como referencia).
  function condicionesN(p) {
    const r = p.r0, fi = p.fi0 * Math.PI / 180, v = p.f * Math.sqrt(1 / r), s = p.retro ? -1 : 1, ii = p.inc * Math.PI / 180;
    const ux = -Math.sin(fi), uz = -Math.cos(fi);                     // φ̂ en el plano ecuatorial (coordenadas de la página)
    return {x: [r * Math.cos(fi), 0, -r * Math.sin(fi)], v: [s * v * Math.cos(ii) * ux, v * Math.sin(ii), s * v * Math.cos(ii) * uz],
      t: 0, dentro: false, est: [], tEst: -Infinity};
  }
  const accN = (x, o) => { const r = Math.hypot(x[0], x[1], x[2]), q = -1 / (r * r * r); o[0] = q * x[0]; o[1] = q * x[1]; o[2] = q * x[2]; return o; };
  function pasoN(st, h) {      // RK4 en (x, v)
    const x = st.x, v = st.v, a1 = accN(x, [0, 0, 0]);
    const x2 = x.map((q, i) => q + h / 2 * v[i]), v2 = v.map((q, i) => q + h / 2 * a1[i]), a2 = accN(x2, [0, 0, 0]);
    const x3 = x.map((q, i) => q + h / 2 * v2[i]), v3 = v.map((q, i) => q + h / 2 * a2[i]), a3 = accN(x3, [0, 0, 0]);
    const x4 = x.map((q, i) => q + h * v3[i]), v4 = v.map((q, i) => q + h * a3[i]), a4 = accN(x4, [0, 0, 0]);
    for (let i = 0; i < 3; i++) { x[i] += h / 6 * (v[i] + 2 * v2[i] + 2 * v3[i] + v4[i]); v[i] += h / 6 * (a1[i] + 2 * a2[i] + 2 * a3[i] + a4[i]); }
    st.t += h;
    if (Math.hypot(x[0], x[1], x[2]) < 2) st.dentro = true;
  }
  const modoN = () => $("kNewt").value;       // "rel" | "newt" | "ambas"
  function reiniciar() {
    K.tM = 0; S.t = 0; buf = [];
    K.estN = K.part.map(condicionesN);
    K.est = K.part.map(condiciones);
    construir();
    ficha();
  }
  // un paso de RK4 con dτ adaptado a la distancia (≈ 1/400 del periodo kepleriano local)
  const k1 = new Float64Array(6), k2 = new Float64Array(6), k3 = new Float64Array(6), k4 = new Float64Array(6), yt = new Float64Array(6);
  function pasoRK(st) {
    const y = st.y, a = K.a, r = y[1];
    const h = Math.max(0.0025, Math.min(2, 0.016 * r ** 1.5 * Math.min(1, (r - rHor(a)) / r * 3)));
    deriv(y, st.E, st.L, a, k1);
    for (let i = 0; i < 6; i++) yt[i] = y[i] + h / 2 * k1[i]; deriv(yt, st.E, st.L, a, k2);
    for (let i = 0; i < 6; i++) yt[i] = y[i] + h / 2 * k2[i]; deriv(yt, st.E, st.L, a, k3);
    for (let i = 0; i < 6; i++) yt[i] = y[i] + h * k3[i]; deriv(yt, st.E, st.L, a, k4);
    const prev = y.slice();
    for (let i = 0; i < 6; i++) y[i] += h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    st.tau += h;
    // pericentros (mínimos de r) y nodos ascendentes (cruces del ecuador hacia θ < π/2)
    if (prev[4] < 0 && y[4] >= 0) st.peri.push({t: y[0], fi: y[3], r: y[1]});
    if (prev[2] > Math.PI / 2 && y[2] <= Math.PI / 2) st.nodos.push({t: y[0], fi: y[3]});
    if (st.peri.length > 40) st.peri.shift();
    if (st.nodos.length > 40) st.nodos.shift();
    if (st.tau > 0) { st.rmin = Math.min(st.rmin ?? y[1], y[1]); st.rmax = Math.max(st.rmax ?? y[1], y[1]); }
    if (y[1] < rHor(a) * 1.03 || !isFinite(y[1])) { st.dentro = true; st.tauH = st.tau; }
  }
  function avanzar(objetivo) {
    const t0 = performance.now();
    let limitado = false;
    for (const st of K.est) {
      while (!st.dentro && st.y[0] < objetivo) {
        pasoRK(st);
        const r = st.y[1];
        if (st.y[0] - (st.tEst ?? -Infinity) >= 2 * Math.PI * r ** 1.5 / 64) { st.tEst = st.y[0]; st.est.push(cart(r, st.y[2], st.y[3], [0, 0, 0])); if (st.est.length > 3000) st.est.shift(); }
        if (performance.now() - t0 > ITER_MS) { limitado = true; break; }
      }
    }
    if (modoN() !== "rel") for (const sn of K.estN || []) {
      while (!sn.dentro && sn.t < objetivo) {
        const r = Math.hypot(sn.x[0], sn.x[1], sn.x[2]);
        pasoN(sn, Math.min(0.01 * r ** 1.5, objetivo - sn.t) || 1e-9);
        if (sn.t - sn.tEst >= 2 * Math.PI * r ** 1.5 / 64) { sn.tEst = sn.t; sn.est.push([sn.x[0], sn.x[1], sn.x[2]]); if (sn.est.length > 3000) sn.est.shift(); }
        if (performance.now() - t0 > 2 * ITER_MS) { limitado = true; break; }
      }
    }
    K.limitado = limitado;
    K.tM = limitado ? Math.min(...K.est.filter(s => !s.dentro).map(s => s.y[0]), objetivo) : objetivo;
  }

  // ------------------------------------------------------------ escena
  const cart = (r, th, fi, out) => {           // Boyer-Lindquist → cartesianas de la página (eje de giro hacia arriba)
    const R = Math.sqrt(r * r + K.a * K.a) * Math.sin(th);
    out[0] = R * Math.cos(fi); out[1] = r * Math.cos(th); out[2] = -R * Math.sin(fi); return out;
  };
  function anillo(r, col, dash) {
    const N = 256, arr = new Float32Array(3 * (N + 1)), R = Math.sqrt(r * r + K.a * K.a);
    for (let k = 0; k <= N; k++) { const f = 2 * Math.PI * k / N; arr[3 * k] = R * Math.cos(f); arr[3 * k + 2] = -R * Math.sin(f); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const m = dash ? new THREE.LineDashedMaterial({color: col, dashSize: 0.4, gapSize: 0.3, transparent: true, opacity: 0.8})
                   : new THREE.LineBasicMaterial({color: col, transparent: true, opacity: 0.8});
    const l = new THREE.Line(g, m); if (dash) l.computeLineDistances(); return l;
  }
  function construir() {
    vaciar(grupo); grupo.position.set(0, 0, 0);
    const g = new THREE.Group(); grupo.add(g); K.g = g;
    const a = K.a, rh = rHor(a);
    // horizonte exterior: elipsoide (√(r₊² + a²) en el ecuador, r₊ en los polos)
    const hor = new THREE.Mesh(GEO_ESFERA, new THREE.MeshBasicMaterial({color: 0x000000}));
    hor.scale.set(Math.sqrt(rh * rh + a * a), rh, Math.sqrt(rh * rh + a * a)); g.add(hor);
    const borde = new THREE.Mesh(GEO_ESFERA, new THREE.MeshBasicMaterial({color: 0x5a4a3a, wireframe: true, transparent: true, opacity: 0.35}));
    borde.scale.copy(hor.scale); g.add(borde);
    // ergosfera: r_E(θ) = 1 + √(1 − a² cos²θ)
    if (Math.abs(a) > 0.05) {
      const pos = [], NT = 24, NF = 48, v = [0, 0, 0];
      const geo = new THREE.BufferGeometry(), idx = [];
      for (let i = 0; i <= NT; i++) for (let j = 0; j <= NF; j++) {
        const th = Math.PI * i / NT, fi = 2 * Math.PI * j / NF, rE = 1 + Math.sqrt(1 - a * a * Math.cos(th) ** 2);
        cart(rE, th, fi, v); pos.push(v[0], v[1], v[2]);
        if (i < NT && j < NF) { const q = i * (NF + 1) + j; idx.push(q, q + 1, q + NF + 1, q + 1, q + NF + 2, q + NF + 1); }
      }
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      const er = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({color: 0x6f8fd8, wireframe: true, transparent: true, opacity: 0.13}));
      g.add(er); K.ergo = er;
    } else K.ergo = null;
    // radios característicos en el plano ecuatorial
    K.radios = [];
    const marca = (r, col, dash, txt) => { const l = anillo(r, col, dash); g.add(l); const e = etiqueta(txt, "ref"); const p = cart(r, Math.PI / 2, -0.35, [0, 0, 0]); e.position.set(p[0], p[1], p[2]); g.add(e); K.radios.push(l, e); };
    marca(rIsco(a, false), 0xffcf6b, false, "órbita circular estable más interna (directa)");
    if (Math.abs(a) > 0.02) marca(rIsco(a, true), 0xff8a7a, true, "órbita circular estable más interna (retrógrada)");
    marca(rFot(a, false), 0x8fb7ff, false, "órbita de fotones");
    // eje de giro
    const eje = new THREE.ArrowHelper(new THREE.Vector3(0, Math.sign(a) || 1, 0), new THREE.Vector3(0, 0, 0), 4 * rh, 0x8f9bbf, 0.6, 0.3);
    if (Math.abs(a) > 0.02) g.add(eje);
    // partículas
    const n = K.part.length;
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    const cols = new Float32Array(3 * n); K.part.forEach((p, k) => new THREE.Color(COLORES[k % COLORES.length]).toArray(cols, 3 * k));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    puntos = new THREE.Points(geo, new THREE.PointsMaterial({size: 9, sizeAttenuation: false, vertexColors: true, map: TEX_PUNTO, transparent: true, depthWrite: false, alphaTest: 0.05}));
    puntos.frustumCulled = false; puntos.renderOrder = 3; g.add(puntos);
    lineas = []; etqs = [];
    K.part.forEach((p, k) => {
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 3000), 3));
      const ln = new THREE.Line(lg, new THREE.LineBasicMaterial({color: COLORES[k % COLORES.length], transparent: true, opacity: 0.6}));
      ln.frustumCulled = false; g.add(ln); lineas.push(ln);
      const e = etiqueta(p.nombre, ""); g.add(e); etqs.push(e);
    });
    // gemelas newtonianas: punto blanco y estela discontinua del mismo color
    const geoN = new THREE.BufferGeometry(); geoN.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    const colsN = new Float32Array(3 * n); K.part.forEach((p, k) => colorN(k).toArray(colsN, 3 * k));
    geoN.setAttribute("color", new THREE.BufferAttribute(colsN, 3));
    puntosN = new THREE.Points(geoN, new THREE.PointsMaterial({size: 7, sizeAttenuation: false, vertexColors: true, map: TEX_ANILLOP, transparent: true, depthWrite: false, alphaTest: 0.05}));
    puntosN.frustumCulled = false; puntosN.renderOrder = 3; g.add(puntosN);
    lineasN = K.part.map((p, k) => {
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 3002), 3));
      const ln = new THREE.Line(lg, new THREE.LineDashedMaterial({color: colorN(k), dashSize: 0.5, gapSize: 0.4, transparent: true, opacity: 0.75}));
      ln.frustumCulled = false; g.add(ln); return ln;
    });
    // extensión
    K.ext = Math.max(8, ...K.part.map(p => p.r0 * (p.f < 1 ? 1.05 : p.f > 1 ? 1 + 2 * (p.f - 1) * 5 : 1.05))) * 1.25;
    $("hudT").textContent = K.titulo || "Entorno de un agujero negro";
    $("hudS").textContent = `Geodésicas de Kerr · a = ${fmt(K.a, 3)} · ${MASAS.find(m => m[0] === K.masa)[1]}; GM/c³ = ${textoDuracion(dias(1))}, GM/c² = ${kmTexto(Mmasa() * RG_KM)}`;
    $("load").style.display = "none";
    lista();
    MODOS.ker.visibilidad();
    vistaK("oblicua");
  }
  const tmp = [0, 0, 0];
  function actualizarK(dt) {
    if (!K.est) return;
    let objetivo = tMde(S.t);
    if (objetivo < K.tM - 1e-9) { K.est = K.part.map(condiciones); K.tM = 0; buf = []; }   // hacia atrás: se recalcula desde el inicio
    avanzar(objetivo);
    if (K.limitado) S.t = dias(K.tM);
    const pa = puntos.geometry.attributes.position.array;
    K.est.forEach((st, k) => {
      cart(st.y[1], st.y[2], st.y[3], tmp);
      pa[3 * k] = tmp[0]; pa[3 * k + 1] = tmp[1]; pa[3 * k + 2] = tmp[2];
      etqs[k].position.set(tmp[0], tmp[1], tmp[2]);
      const Lmax = Math.round(vueltasK() * 64), e = st.est, arr = lineas[k].geometry.attributes.position.array, i0 = Math.max(0, e.length - Lmax);
      let c = 0; for (let i = i0; i < e.length; i++) { arr[3 * c] = e[i][0]; arr[3 * c + 1] = e[i][1]; arr[3 * c + 2] = e[i][2]; c++; }
      arr[3 * c] = tmp[0]; arr[3 * c + 1] = tmp[1]; arr[3 * c + 2] = tmp[2]; c++;
      lineas[k].geometry.setDrawRange(0, c); lineas[k].geometry.attributes.position.needsUpdate = true;
      // gemela newtoniana
      const sn = K.estN && K.estN[k], pn = puntosN.geometry.attributes.position.array;
      if (sn) {
        pn[3 * k] = sn.x[0]; pn[3 * k + 1] = sn.x[1]; pn[3 * k + 2] = sn.x[2];
        const en = sn.est, an = lineasN[k].geometry.attributes.position.array, j0 = Math.max(0, en.length - Lmax);
        let cn = 0; for (let i = j0; i < en.length; i++) { an[3 * cn] = en[i][0]; an[3 * cn + 1] = en[i][1]; an[3 * cn + 2] = en[i][2]; cn++; }
        an[3 * cn] = sn.x[0]; an[3 * cn + 1] = sn.x[1]; an[3 * cn + 2] = sn.x[2]; cn++;
        lineasN[k].geometry.setDrawRange(0, cn); lineasN[k].geometry.attributes.position.needsUpdate = true; lineasN[k].computeLineDistances();
      }
    });
    puntos.geometry.attributes.position.needsUpdate = true;
    puntosN.geometry.attributes.position.needsUpdate = true;
    if (S.juega) {
      const st = K.est[K.sel];
      if (st) {
        const dtdtau = deriv(st.y, st.E, st.L, K.a, k1)[0];
        const sn = K.estN && K.estN[K.sel];
        buf.push([K.tM, st.y[1], st.dentro ? NaN : dtdtau, sn && !sn.dentro && modoN() !== "rel" ? Math.hypot(sn.x[0], sn.x[1], sn.x[2]) : NaN]);
        if (buf.length > 900) buf.shift();
      }
    }
    $("hudF").textContent = `t = ${sig(K.tM, 4)} GM/c³ = ${textoDuracion(dias(K.tM))} (tiempo de un observador lejano)${K.limitado ? "; el cálculo no llega a la velocidad pedida" : ""}`;
  }

  // ------------------------------------------------------------ curvas
  function curvasK() {
    if (!$("oCu").checked) return;
    const cvC = $("cvC"), gc = cvC.getContext("2d");
    const w = cvC.clientWidth, h = cvC.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    if (cvC.width !== Math.round(w * dpr)) { cvC.width = Math.round(w * dpr); cvC.height = Math.round(h * dpr); }
    gc.setTransform(dpr, 0, 0, dpr, 0, 0); gc.clearRect(0, 0, w, h);
    if (buf.length < 2) return;
    const x0 = 64, x1 = w - 10, yA = [8, h / 2 - 6], yB = [h / 2 + 10, h - 16];
    const t0 = buf[0][0], t1 = buf[buf.length - 1][0], xs = t => x0 + (x1 - x0) * (t - t0) / Math.max(t1 - t0, 1e-12);
    gc.font = "11px Inter, sans-serif"; gc.lineWidth = 1.3;
    const p = K.part[K.sel];
    const panel = (y, idx, titulo, col, lineasRef, idx2) => {
      let lo = Infinity, hi = -Infinity;
      for (const b of buf) for (const q of idx2 ? [idx, idx2] : [idx]) if (isFinite(b[q])) { lo = Math.min(lo, b[q]); hi = Math.max(hi, b[q]); }
      gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, y[0], x1 - x0, y[1] - y[0]);
      gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(titulo, x0 + 6, y[0] + 12);
      if (!isFinite(lo)) return;
      for (const [v] of lineasRef || []) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (hi - lo < 1e-9) { hi += 0.5; lo -= 0.5; }
      lo -= 0.05 * (hi - lo); hi += 0.05 * (hi - lo);
      gc.textAlign = "right"; gc.fillText(sig(hi, 3), x0 - 4, y[0] + 9); gc.fillText(sig(lo, 3), x0 - 4, y[1]);
      const Y = v => y[1] - (y[1] - y[0]) * (v - lo) / (hi - lo);
      for (const [v, c, t] of lineasRef || []) { gc.strokeStyle = c; gc.setLineDash([4, 4]); gc.beginPath(); gc.moveTo(x0, Y(v)); gc.lineTo(x1, Y(v)); gc.stroke(); gc.setLineDash([]); gc.fillStyle = c; gc.textAlign = "left"; gc.fillText(t, x1 - 6 - gc.measureText(t).width, Y(v) - 3); }
      gc.strokeStyle = col; gc.beginPath(); let pen = false;
      for (const b of buf) { if (!isFinite(b[idx])) { pen = false; continue; } const X = xs(b[0]); pen ? gc.lineTo(X, Y(b[idx])) : gc.moveTo(X, Y(b[idx])); pen = true; }
      gc.stroke();
      if (idx2) {
        gc.strokeStyle = "#" + colorN(K.sel).getHexString();
        gc.setLineDash([5, 4]); gc.beginPath(); pen = false;
        for (const b of buf) { if (!isFinite(b[idx2])) { pen = false; continue; } const X = xs(b[0]); pen ? gc.lineTo(X, Y(b[idx2])) : gc.moveTo(X, Y(b[idx2])); pen = true; }
        gc.stroke(); gc.setLineDash([]);
      }
    };
    const col = COLORES[K.sel % COLORES.length];
    const conN = modoN() !== "rel" && buf.some(b => isFinite(b[3]));
    panel(yA, 1, `Coordenada radial r de ${p ? p.nombre : ""} (GM/c²)${conN ? "; discontinua: la misma partícula con gravitación newtoniana" : ""}`, col,
      [[rHor(K.a), "#777", "horizonte"], [rIsco(K.a, false), "#ffcf6b", "órbita circular estable más interna (ISCO)"]], conN ? 3 : null);
    panel(yB, 2, "dt/dτ: tiempo de un observador lejano por unidad de tiempo propio de la partícula", col);
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(`t = ${sig(t0, 4)} GM/c³`, x0, h - 3);
    gc.textAlign = "right"; gc.fillText(`t = ${sig(t1, 4)} GM/c³`, x1, h - 3);
  }

  // ------------------------------------------------------------ vista, selección y fichas
  function vistaK(tipo) {
    const D = K.ext * 2.4;
    ctl.target.set(0, 0, 0);
    if (tipo === "tierra") camara.position.set(0, 1e-4 * D, D);
    else if (tipo === "polar") camara.position.set(1e-4 * D, D, 1e-4 * D);
    else camara.position.set(D * 0.5, D * 0.55, D * 0.7);
    ctl.update();
  }
  function visibilidadK() {
    const nm = $("oNm").checked;
    etqs.forEach(e => { e.visible = nm; });
    (K.radios || []).forEach(o => { o.visible = $("kRad").checked && (!o.isCSS2DObject || nm); });
    if (K.ergo) K.ergo.visible = $("kErg").checked;
    const m = modoN(), rel = m !== "newt", nw = m !== "rel";
    lineas.forEach(l => l.visible = $("oOr").checked && vueltasK() > 0 && rel);
    if (puntos) puntos.visible = rel;
    etqs.forEach(e => { e.visible = nm && rel; });
    lineasN.forEach(l => l.visible = $("oOr").checked && vueltasK() > 0 && nw);
    if (puntosN) puntosN.visible = nw;
    $("curvas").style.display = $("oCu").checked ? "block" : "none";
  }
  function clicK(mx, my, r) {
    if (!puntos) return;
    const pa = puntos.geometry.attributes.position.array, v = new THREE.Vector3();
    let mejor = -1, dm = 16;
    for (let k = 0; k < K.part.length; k++) {
      v.set(pa[3 * k], pa[3 * k + 1], pa[3 * k + 2]).project(camara);
      if (v.z > 1) continue;
      const d = Math.hypot((v.x + 1) / 2 * r.width - mx, (1 - v.y) / 2 * r.height - my);
      if (d < dm) { dm = d; mejor = k; }
    }
    if (mejor >= 0) { K.sel = mejor; buf = []; K.vivo = mejor; fichaParticula(true); lista(); }
  }
  function precesiones(st) {
    const res = {};
    const P = st.peri;
    if (P.length >= 3 && (st.rmax - st.rmin) / (st.rmax + st.rmin) > 0.01) {     // avance del pericentro por ciclo radial (media de los últimos)
      let s = 0, n = 0; for (let i = Math.max(1, P.length - 6); i < P.length; i++) { s += P[i].fi - P[i - 1].fi; n++; }
      res.peri = (s / n - 2 * Math.PI) * 180 / Math.PI;
      res.Tr = (P[P.length - 1].t - P[Math.max(0, P.length - 1 - n)].t) / n;
    }
    const N = st.nodos;
    if (N.length >= 3) {     // avance del nodo por ciclo vertical (Lense-Thirring y efectos de orden superior)
      let s = 0, n = 0; for (let i = Math.max(1, N.length - 6); i < N.length; i++) { s += N[i].fi - N[i - 1].fi; n++; }
      res.nodo = (s / n - 2 * Math.PI) * 180 / Math.PI;
    }
    return res;
  }
  function fichaParticula(forzar) {
    const k = K.vivo;
    if (k == null || !K.est || !K.est[k] || (!forzar && $("info").style.display !== "block")) return;
    const st = K.est[k], p = K.part[k], y = st.y, a = K.a;
    const d = deriv(y, st.E, st.L, a, k2);
    const Q = y[5] ** 2 + Math.cos(y[2]) ** 2 * (a * a * (1 - st.E ** 2) + st.L ** 2 / Math.max(Math.sin(y[2]) ** 2, 1e-12));
    const err = Math.abs(2 * ham(y[1], y[2], y[4], y[5], st.E, st.L, a) + 1);
    const pr = precesiones(st);
    const fil = [["Coordenada radial r", `${sig(y[1], 4)} GM/c² = ${sig(y[1] * Mmasa() * RG_KM, 3)} km${Mmasa() > 1e5 ? ` = ${sig(y[1] * Mmasa() * RG_KM / UA_KM, 3)} ua` : ""}`],
      ["Latitud respecto al ecuador", `${fmt(90 - y[2] * 180 / Math.PI, 1)}°`],
      ["Energía por unidad de masa E", fmt(st.E, 5) + (st.E >= 1 ? " (no ligada)" : "")],
      ["Momento angular L_z", `${fmt(st.L, 4)} GM/c`], ["Constante de Carter Q", sig(Q, 3)],
      ["dt/dτ (dilatación temporal)", st.dentro ? "→ ∞ (en el horizonte)" : sig(d[0], 4)],
      ["Tiempo propio τ", `${sig(st.tau, 4)} GM/c³ = ${textoDuracion(dias(st.tau))}`]];
    if (pr.peri != null) fil.push(["Avance del pericentro por ciclo radial", `${fmt(pr.peri, 2)}°`], ["Periodo radial (observador lejano)", `${sig(pr.Tr, 4)} GM/c³ = ${textoDuracion(dias(pr.Tr))}`]);
    if (pr.nodo != null) fil.push(["Avance del nodo por ciclo vertical", `${fmt(pr.nodo, 3)}° (arrastre del sistema de referencia)`]);
    fil.push(["Comprobación |2H + 1|", sig(err, 2)]);
    const nota = st.dentro ? `<div class="nota">Ha cruzado el horizonte a los ${sig(st.tauH, 4)} GM/c³ de su tiempo propio. Para un observador lejano no llega a cruzarlo: su luz se desplaza al rojo sin límite y se queda quieta en el borde.</div>` : "";
    const html = `<b>${p.nombre}</b><table>${fil.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join("")}</table>${nota}`;
    if (forzar) mostrarInfo(html);
    else { const el = $("info"), x = el.querySelector(".x"); el.innerHTML = ""; el.appendChild(x); el.insertAdjacentHTML("beforeend", html); }
  }
  function ficha() {
    const a = K.a, M = Mmasa(), km = r => sig(r * M * RG_KM, 3) + " km" + (M > 1e5 ? ` (${sig(r * M * RG_KM / UA_KM, 3)} ua)` : "");
    const per = (r, retro) => `${sig(periodoCirc(r, a, retro), 4)} GM/c³ = ${textoDuracion(dias(periodoCirc(r, a, retro)))}`;
    const fil = [["Horizonte de sucesos r₊", `${sig(rHor(a), 4)} GM/c² = ${km(rHor(a))}`],
      ["Ergosfera en el ecuador", `2 GM/c² = ${km(2)}`],
      ["Órbita circular de fotones (directa / retrógrada)", `${sig(rFot(a, false), 4)} / ${sig(rFot(a, true), 4)} GM/c²`],
      ["Órbita circular estable más interna (ISCO), directa", `${sig(rIsco(a, false), 4)} GM/c² = ${km(rIsco(a, false))}; periodo ${per(rIsco(a, false), false)}`],
      ["Órbita circular estable más interna, retrógrada", `${sig(rIsco(a, true), 4)} GM/c²; periodo ${per(rIsco(a, true), true)}`],
      ["Energía de ligadura en la órbita circular estable más interna directa", `${fmt(100 * (1 - Math.sqrt(1 - 2 / (3 * rIsco(a, false)))), 1)} % de mc²`]];
    $("ficha").innerHTML = `<div><b>${K.titulo}</b></div><p style="margin:6px 0;font-size:13.5px">${K.texto}</p><table>${fil.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join("")}</table>
      <div class="nota">Partículas de prueba en geodésicas temporales de Kerr (coordenadas de Boyer-Lindquist, Runge-Kutta de 4.º orden en el tiempo propio). Se dibujan con x = √(r² + a²) sen θ cos φ, y = r cos θ. Sin flujo de acreción ni imagen con lente gravitatoria.</div>`;
  }
  // ------------------------------------------------------------ panel
  function lista() {
    $("kNpart").textContent = K.part.length;
    $("kLista").innerHTML = K.part.map((p, k) => `<button class="btn chico" data-k="${k}" aria-pressed="${k === K.sel}" style="border-left:4px solid ${COLORES[k % COLORES.length]}">${p.nombre}</button>`).join("");
    $("kLista").querySelectorAll("button").forEach(b => b.onclick = () => { K.sel = +b.dataset.k; buf = []; lista(); formulario(); });
    formulario();
  }
  function formulario() {
    const p = K.part[K.sel];
    if (!p) { $("kForm").innerHTML = ""; return; }
    const campo = (id, et, v, paso) => `<label for="${id}">${et}</label><input class="num" id="${id}" type="number" step="${paso || "any"}" value="${v}">`;
    $("kForm").innerHTML = `<label for="kNom">Nombre</label><input class="num" id="kNom" value="${p.nombre.replace(/"/g, "&quot;")}">` +
      campo("kR0", "Distancia inicial r₀ (GM/c²)", +p.r0.toPrecision(6)) +
      campo("kF", "Velocidad inicial (fracción de la circular)", +p.f.toPrecision(4), 0.01) +
      campo("kInc", "Inclinación de la velocidad respecto al ecuador (°)", p.inc, 1) +
      `<label for="kSen">Sentido</label><select id="kSen"><option value="0">directo (como el giro del agujero)</option><option value="1">retrógrado</option></select>` +
      campo("kFi", "Longitud inicial φ₀ (°)", p.fi0, 5);
    $("kSen").value = p.retro ? "1" : "0";
    const cambio = () => { reiniciar(); };
    const num = (id, f) => { $(id).onchange = () => { const v = parseFloat($(id).value); if (isFinite(v)) { f(v); cambio(); lista(); } }; };
    $("kNom").onchange = () => { p.nombre = $("kNom").value.trim() || p.nombre; reiniciar(); };
    num("kR0", v => { p.r0 = Math.max(v, rHor(K.a) * 1.1); });
    num("kF", v => { p.f = Math.min(Math.max(v, 0), 3); });
    num("kInc", v => { p.inc = Math.min(Math.max(v, -90), 90); });
    num("kFi", v => { p.fi0 = v; });
    $("kSen").onchange = () => { p.retro = $("kSen").value === "1"; reiniciar(); };
    const rc = rIsco(K.a, p.retro);
    $("kAyuda").textContent = `Con f = 1 la órbita es circular (para i = 0) y estable si r₀ > ${sig(rc, 3)} GM/c² (órbita circular estable más interna ${p.retro ? "retrógrada" : "directa"}); con f < 1 parte del apocentro, con f > 1 del pericentro. La velocidad se mide en el sistema del observador de momento angular nulo (Bardeen, Press y Teukolsky 1972). Cualquier cambio reinicia el cálculo.`;
  }

  // ------------------------------------------------------------ plantillas
  const PLANT = [["isco", "Órbitas circulares estables más internas"], ["gravity", "Mancha caliente (GRAVITY 2018)"], ["roseta", "Precesión del pericentro"],
    ["zoom", "Órbita de remolino («zoom-whirl»)"], ["lense", "Precesión de Lense-Thirring"], ["caida", "Caída y arrastre del sistema de referencia"]];
  function plantilla(id) {
    let a = 0.9, part = [], tit = "", txt = "", velM = 30;
    if (id === "isco") {
      a = 0.9; tit = "Órbitas circulares estables más internas, directa y retrógrada";
      txt = "Con a = 0,9 la órbita circular estable más interna (ISCO) está a 2,32 GM/c² en sentido directo y a 8,72 GM/c² en sentido retrógrado: el giro del agujero estabiliza las órbitas que lo acompañan. Ambas partículas parten un 2 % por fuera de la suya. Mira dt/dτ: en la directa el reloj de la partícula va unas 1,8 veces más lento que el del observador lejano.";
      part = [nuevaParticula({nombre: "directa", r0: rIsco(a, false) * 1.02}), nuevaParticula({nombre: "retrógrada", r0: rIsco(a, true) * 1.02, retro: true, fi0: 180})];
      velM = periodoCirc(rIsco(a, false), a, false) / 2.5;
    } else if (id === "gravity") {
      a = 0.5; tit = "Mancha caliente en órbita (fulguraciones de Sgr A*)";
      txt = "GRAVITY (2018) observó el desplazamiento del centroide de tres fulguraciones infrarrojas de Sgr A*: movimiento circular a unos 7-10 GM/c², con periodo de ~45 min y ~0,3c. Aquí, una mancha a 9 GM/c² con a = 0,5 (el espín no está medido; cámbialo y verás que el periodo apenas varía a esta distancia). La mancha real es una región de plasma magnetizado, no una partícula, y se disipa en una o dos vueltas.";
      part = [nuevaParticula({nombre: "mancha caliente", r0: 9}), nuevaParticula({nombre: "mancha inclinada 30°", r0: 9, inc: 30, fi0: 180})];
      velM = periodoCirc(9, a, false) / 4;
    } else if (id === "roseta") {
      a = 0.7; tit = "Precesión del pericentro en campo fuerte";
      txt = "Una partícula parte del apocentro a 30 GM/c² con el 60 % de la velocidad circular: su pericentro queda a ~4,9 GM/c² y avanza unos 160° por ciclo radial, frente a los 12′ de S2. La fórmula de primer orden 6πGM/[c²a(1 − e²)] da unos 128°: en campo fuerte deja de valer.";
      part = [nuevaParticula({nombre: "partícula", r0: 30, f: 0.6})];
      velM = periodoCirc(18, a, false) / 3;
    } else if (id === "zoom") {
      a = 0.9; tit = "Órbita de remolino («zoom-whirl»)";
      txt = "Cerca de la separatriz entre órbitas ligadas y de captura, una partícula se acerca desde lejos («zoom»), da varias vueltas casi circulares cerca del agujero («whirl»; aquí unas dos y media por ciclo radial, con el pericentro a ~1,9 GM/c², dentro de la ergosfera) y vuelve a alejarse. Con a = 0,9, el 45,3 % de la velocidad circular a 30 GM/c² es el límite: con menos, la partícula cae al agujero. Es característico de la relatividad general en campo fuerte: en mecánica newtoniana no existe.";
      part = [nuevaParticula({nombre: "partícula", r0: 30, f: 0.454})];
      velM = 60;
    } else if (id === "lense") {
      a = 0.95; tit = "Precesión de Lense-Thirring del plano orbital";
      txt = "Una órbita circular inclinada 45° respecto al ecuador del agujero, a 6 GM/c²: el giro arrastra el sistema de referencia y el nodo ascendente avanza en el sentido del giro (precesión nodal). Para r grande, Ω_LT ≈ 2J/r³ (en unidades geométricas); aquí, en campo fuerte, el avance por vuelta es de decenas de grados.";
      part = [nuevaParticula({nombre: "órbita inclinada", r0: 6, inc: 45})];
      velM = periodoCirc(6, a, false) / 2;
    } else if (id === "caida") {
      a = 0.95; tit = "Caída hacia el agujero y arrastre del sistema de referencia";
      txt = "Una partícula que parte del reposo (L = 0) a 12 GM/c² no cae en línea recta: el giro del agujero la arrastra en φ, y dentro de la ergosfera nada puede permanecer quieto respecto a las estrellas lejanas. Otra cruza la órbita circular estable más interna directa con un poco menos de la velocidad circular y cae en espiral. Para el observador lejano ninguna llega a cruzar el horizonte (dt/dτ → ∞).";
      part = [nuevaParticula({nombre: "desde el reposo", r0: 12, f: 0}), nuevaParticula({nombre: "en espiral", r0: rIsco(a, false) * 1.25, f: 0.97, fi0: 120})];
      velM = 15;
    }
    return {a, part, tit, txt, velM};
  }
  function cargarPlantilla(id) {
    const p = plantilla(id);
    K.a = p.a; K.part = p.part; K.titulo = p.tit; K.texto = p.txt; K.plantilla = id; K.sel = 0; K.velM = p.velM;
    $("kA").value = K.a; $("kAv").textContent = fmt(K.a, 3);
    $("kPlant").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === id));
    $("kPlantAct").textContent = (PLANT.find(q => q[0] === id) || [0, id])[1]; $("dKPlant").open = false;
    reiniciar();
    fijarVelocidad(dias(K.velM));
    history.replaceState(null, "", "#ker/" + id);
  }
  $("kPlant").innerHTML = PLANT.map(([id, n]) => `<button class="btn chico" data-id="${id}">${n}</button>`).join("");
  $("kPlant").querySelectorAll("button").forEach(b => b.onclick = () => cargarPlantilla(b.dataset.id));
  $("kMasa").innerHTML = MASAS.map(m => `<option value="${m[0]}">${m[1]}</option>`).join("");
  $("kMasa").onchange = () => { const v = S.vel / dias(1); K.masa = $("kMasa").value; reiniciar(); fijarVelocidad(dias(v)); };
  $("kA").oninput = () => { $("kAv").textContent = fmt(+$("kA").value, 3); };
  $("kA").onchange = () => { K.a = +$("kA").value; K.part.forEach(p => { p.r0 = Math.max(p.r0, rHor(K.a) * 1.1); }); reiniciar(); };
  $("kAdd").onclick = () => { K.part.push(nuevaParticula({nombre: `partícula ${K.part.length + 1}`, r0: 15})); K.sel = K.part.length - 1; reiniciar(); };
  $("kQuitar").onclick = () => { if (K.part.length > 1) { K.part.splice(K.sel, 1); K.sel = 0; reiniciar(); } };
  $("kEst").oninput = () => {
    const v = vueltasK(), tx = sig(v, v < 10 ? 2 : 3);
    $("kEstv").textContent = v === 0 ? "sin estela" : `${tx} ${tx === "1" ? "vuelta" : "vueltas"} de cada partícula`;
    visibilidadK();
  };
  $("kNewt").onchange = () => { reiniciar(); };
  $("kEst").oninput();
  ["kRad", "kErg"].forEach(id => $(id).onchange = () => visibilidadK());

  function iniciar(id) {
    $("kMasa").value = K.masa;
    if (id && PLANT.some(p => p[0] === id)) { cargarPlantilla(id); return; }
    if (K.part.length) { reiniciar(); fijarVelocidad(dias(K.velM)); return; }
    cargarPlantilla("isco");
  }
  function marcasK() {      // etiquetas que se solapan: primero las partículas, después los radios característicos
    const lst = etqs.map((l, k) => ({l, w: 10 - k * 1e-3}));
    (K.radios || []).forEach((o, k) => { if (o.isCSS2DObject) lst.push({l: o, w: -k}); });
    return {fuera: [], etq: lst};
  }
  MODOS.ker = {marcas: marcasK, iniciar, actualizar: actualizarK, curvas: curvasK, vista: vistaK, visibilidad: visibilidadK, clic: clicK,
    ficha_viva: () => fichaParticula(false), hoy: () => { reiniciar(); },
    textoVel: () => { $("spdv").textContent = `1 s de animación = ${sig(S.vel / dias(1), 3)} GM/c³ = ${textoDuracion(S.vel)}`; },
    _K: K, _avanzar: avanzar, _rIsco: rIsco, _rFot: rFot, _precesiones: precesiones, _cargar: cargarPlantilla};
})();
