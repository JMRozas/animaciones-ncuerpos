// Apartado «Casos ficticios»: reproduce en 3D las integraciones de REBOUND de ficticios_rebound.py,
// registradas por exportar_animaciones_3d.py (posiciones y elementos osculadores en cada instante guardado).
"use strict";
(function () {
  const IND = window.FICT_INDICE;
  if (!IND) return;
  const TITULOS = {ocho: "Coreografía en ocho", kozai: "Ciclos de Kozai-Lidov", coorbitales: "Planetas coorbitales",
    salto: "Salto entre estrellas", retrograda: "Órbitas directas y retrógradas", polar: "Circumbinario polar",
    doble: "Planeta doble", cadena: "Cadena resonante", sublunas: "Luna de una luna", anidadas: "Lunas anidadas"};
  // qué es cada simulación guardada, en el orden en que las hace ficticios_rebound.py con sus parámetros por defecto
  const ETIQ = {
    ocho: ["Solución exacta (20 periodos)", "Un cuerpo con la velocidad inicial aumentada en 0,233 (un 37 %): el ocho se deforma pero se mantiene",
      "Tercer cuerpo con un 1 % más de masa: la coreografía se deshace poco a poco",
      "Tercer cuerpo con un 20 % más de masa: el sistema se rompe y un cuerpo sale despedido"],
    kozai: ["Júpiter a 5 ua con i = 65° respecto a una compañera de 0,5 M☉ a 100 ua (e = 0,2), 10⁶ años"],
    coorbitales: ["Troyano en L4 (renacuajo): Júpiter a 5,2 ua y una supertierra de 5 M⊕ 75° por delante",
      "Pareja en herradura: dos supertierras de 5 M⊕ a 1 ua con semiejes que difieren un 0,3 %"],
    salto: ["Prueba 10 del resumen (hasta que el planeta es expulsado o choca)", "Prueba 11 del resumen",
      "Prueba 12 del resumen", "Prueba 12 con muestreo fino (la del detalle y el vídeo)"],
    retrograda: ["37 partículas en órbitas directas (mismo sentido que la binaria), 5000 años: medida de la supervivencia",
      "Las mismas en órbitas retrógradas (sentido contrario), 5000 años", "Órbitas directas, 4 vueltas de la binaria (la del vídeo)",
      "Órbitas retrógradas, 4 vueltas de la binaria (la del vídeo)"],
    polar: ["Binaria de 1 y 0,6 M☉ (a = 1 ua, e = 0,5) y cinco partículas a 4 ua con i = 20°, 40°, 60°, 75° y 90° respecto a su plano"],
    doble: ["Separación inicial 0,25 r_H, 12 años: el par sigue ligado", "Separación inicial 0,6 r_H, 12 años: la estrella separa el par",
      "Separación 0,25 r_H, 1,5 años con muestreo fino (vídeo)", "Separación 0,6 r_H, 1,5 años con muestreo fino (vídeo)"],
    cadena: ["Migración en el disco de gas, disipación del gas y evolución libre (unidades con G = 1 y P₁ = 2π)"],
    sublunas: ["Subsatélites a 0,15; 0,3; 0,45; 0,6 y 0,75 del radio de Hill de la luna, 2 años",
      "Los mismos, 20 días con muestreo fino (la del vídeo)"],
    anidadas: ["Nivel 1: estrella, júpiter y su luna (problema restringido de tres cuerpos)", "Nivel 2: júpiter, luna y luna de la luna",
      "Nivel 3: luna, luna de la luna y el satélite de esta", "Nivel 4: el siguiente nivel de la jerarquía"]};
  // descripciones propias de la web (las simulaciones del ocho no son las del programa de escritorio)
  const DESC_WEB = {ocho: "Coreografía en «ocho» de tres cuerpos iguales (Moore 1993; Chenciner y Montgomery 2000), en unidades con G = 1 y masas 1 (periodo 6,326). La solución exacta, una con la velocidad inicial de un cuerpo bastante cambiada (la coreografía es linealmente estable: el ocho se deforma, pero sobrevive) y dos con la masa del tercer cuerpo cambiada un 1 % y un 20 % (la estabilidad solo tolera diferencias de masa muy pequeñas: Galán et al. 2002)."};
  function etiquetaSim(k) {
    const e = ETIQ[F.caso.id], ns = F.datos.sims.length;
    return e && e.length === ns ? e[k] : `Simulación ${k + 1} de ${ns}`;
  }
  const PALETA = ["#ffcf6b", "#58a6ff", "#f0605a", "#4cc38a", "#b48cf2", "#f0a35a", "#5fd3d3", "#e87fb5", "#c9d36b", "#9aa3c0"];
  const CACHE = {};
  const F = {caso: null, sim: null, k: 0, marco: -1, centro: -1, curva: 1};
  const g = new THREE.Group();
  let puntos = null, estelas = [], mallas = [], etq = [], osc = null;
  const v3 = new THREE.Vector3();

  // ------------------------------------------------------------ datos
  function decodificar(b64, Tipo) {
    const bin = atob(b64), buf = new ArrayBuffer(bin.length), u8 = new Uint8Array(buf);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Tipo(buf);
  }
  function cargar(id, hecho) {
    if (CACHE[id]) { hecho(CACHE[id]); return; }
    const s = document.createElement("script");
    s.src = `datos/ficticios/${id}.js`;
    s.onload = () => {
      const d = window.FICT_CASO; window.FICT_CASO = null;
      for (const sim of d.sims) {
        sim.T = decodificar(sim.t, Float64Array); sim.X = decodificar(sim.x, Float32Array); sim.E = decodificar(sim.el, Float32Array);
        delete sim.t; delete sim.x; delete sim.el;
      }
      CACHE[id] = d; hecho(d);
    };
    s.onerror = () => { $("fMsg").textContent = "No se pudo cargar datos/ficticios/" + id + ".js."; };
    document.head.appendChild(s);
  }
  // coordenadas de REBOUND (x, y, z) → página (x, z, −y): el plano de referencia queda horizontal
  const P = (sim, f, k, out) => {
    const o = 3 * (f * sim.n + k);
    out[0] = sim.X[o]; out[1] = sim.X[o + 2]; out[2] = -sim.X[o + 1];
    return out;
  };
  function indice(sim, t) {          // último cuadro con T ≤ t
    let lo = 0, hi = sim.f - 1;
    if (t <= sim.T[0]) return 0;
    if (t >= sim.T[hi]) return hi;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sim.T[m] <= t) lo = m; else hi = m; }
    return lo;
  }
  const a1 = [0, 0, 0], a2 = [0, 0, 0];
  // ---------------------------------------------------------- interpolación entre instantes guardados
  // Los instantes guardados pueden estar separados más de un periodo orbital (Kozai: 750 años frente a 11 y 816).
  // Si el intervalo supera P/20, la posición relativa al cuerpo central se propaga como un problema de dos cuerpos
  // desde el instante anterior y hacia atrás desde el siguiente (elementos osculadores guardados); la diferencia de
  // fase se reparte linealmente y las dos posiciones se promedian con peso u, de modo que la curva pasa exactamente
  // por los dos instantes guardados. En los demás casos, interpolación cúbica de Hermite con tangentes de
  // Catmull-Rom (diferencias centradas en el tiempo).
  const GSIM = sim => sim.u === "ua_ano" ? 39.476926421 : sim.u === "ua_dia" ? 2.959122083e-4 : 1;
  const LEJOS = 1e5;                  // directas y retrógradas: las partículas perdidas se aparcan en x ≈ 10⁶ ua
  function R(sim, f, k, o) { const i = 3 * (f * sim.n + k); o[0] = sim.X[i]; o[1] = sim.X[i + 1]; o[2] = sim.X[i + 2]; return o; }
  function muDe(sim, k) { const p = prim(sim, k); return GSIM(sim) * ((p === -2 ? sim.m[0] + sim.m[1] : sim.m[p]) + sim.m[k]); }
  function primR(sim, f, k, o) {      // posición guardada del cuerpo central de k (centro de masas de A y B si −2)
    const p = prim(sim, k);
    if (p !== -2) return R(sim, f, p, o);
    const b = [0, 0, 0]; R(sim, f, 0, o); R(sim, f, 1, b);
    const m0 = sim.m[0], m1 = sim.m[1];
    for (let i = 0; i < 3; i++) o[i] = (m0 * o[i] + m1 * b[i]) / (m0 + m1);
    return o;
  }
  function elemOK(el) { return el && el[0] > 0 && el[1] < 0.97 && isFinite(el[0]) && isFinite(el[2]) && isFinite(el[3]) && isFinite(el[4]); }
  function anomMedia(el, r) {         // anomalía media a partir de la posición relativa y de (a, e, i, Ω, ω)
    const [, e, inc, Om, om] = el, cO = Math.cos(Om), sO = Math.sin(Om);
    const xp = r[0] * cO + r[1] * sO, yp = (-r[0] * sO + r[1] * cO) * Math.cos(inc) + r[2] * Math.sin(inc);
    const f = Math.atan2(yp, xp) - om;
    const E = 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(f / 2));
    return E - e * Math.sin(E);
  }
  function kepler(el, M, o) {         // posición relativa en el sistema de REBOUND
    const [a, e, inc, Om, om] = el;
    M = ((M % DOSPI) + DOSPI) % DOSPI;
    let E = e < 0.8 ? M : Math.PI;
    for (let it = 0; it < 30; it++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-12) break; }
    const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cO = Math.cos(Om), sO = Math.sin(Om), cw = Math.cos(om), sw = Math.sin(om), ci = Math.cos(inc), si = Math.sin(inc);
    o[0] = (cO * cw - sO * sw * ci) * x + (-cO * sw - sO * cw * ci) * y;
    o[1] = (sO * cw + cO * sw * ci) * x + (-sO * sw + cO * cw * ci) * y;
    o[2] = sw * si * x + cw * si * y;
    return o;
  }
  function preparar(sim) {
    if (sim.Man) return;
    const n = sim.n, nf = sim.f, r = [0, 0, 0], rp = [0, 0, 0];
    sim.Man = new Float64Array(nf * n).fill(NaN);
    sim.kep = new Uint8Array(nf * n);          // 1: el intervalo [f, f+1] del cuerpo k se propaga con Kepler
    sim.Per = new Float64Array(nf * n).fill(NaN);
    const G1 = sim.u === "G1" && F.caso && F.caso.id === "ocho";   // el ocho no tiene cuerpo central
    for (let f = 0; f < nf; f++) for (let k = 1; k < n; k++) {
      if (G1) continue;
      const el = elementos(sim, f, k);
      if (!elemOK(el)) continue;
      R(sim, f, k, r); primR(sim, f, k, rp);
      if (!isFinite(r[0]) || Math.abs(r[0]) > LEJOS) continue;
      for (let i = 0; i < 3; i++) r[i] -= rp[i];
      sim.Man[f * n + k] = anomMedia(el, r);
      sim.Per[f * n + k] = DOSPI * Math.sqrt(el[0] ** 3 / muDe(sim, k));
    }
    for (let f = 0; f < nf - 1; f++) for (let k = 1; k < n; k++) {
      const i = f * n + k, P = sim.Per[i];
      // Kepler solo si hace falta (menos de 8 instantes por vuelta) y si la órbita apenas cambia en el intervalo;
      // si cambia mucho (encuentros, captura o escape), la de Hermite es más fiable
      if (!isFinite(sim.Man[i]) || !isFinite(sim.Man[i + n]) || !(sim.T[f + 1] - sim.T[f] > P / 8)) continue;
      const e1 = elementos(sim, f, k), e2 = elementos(sim, f + 1, k);
      if (Math.abs(e2[0] - e1[0]) < 0.2 * e1[0] && Math.abs(e2[1] - e1[1]) < 0.1) sim.kep[i] = 1;
    }
    // pareja de cada cuerpo: el más masivo que lo tiene por cuerpo central (≥ 1 % de su masa); el reflejo de su
    // movimiento (estrella A en una binaria, planeta doble) se reconstruye con el centro de masas de los dos
    sim.par = new Int32Array(n).fill(-1);
    for (let k = 1; k < n; k++) {
      const p = prim(sim, k);
      if (p >= 0 && sim.m[p] > 0 && sim.m[k] >= 0.01 * sim.m[p] && (sim.par[p] < 0 || sim.m[k] > sim.m[sim.par[p]])) sim.par[p] = k;
    }
  }
  function hermite(sim, j, u, get, out) {   // cúbica de Hermite entre j y j+1 con tangentes de Catmull-Rom
    const nf = sim.f, j2 = Math.min(j + 1, nf - 1), T = sim.T;
    const p1 = get(j, [0, 0, 0]), p2 = get(j2, [0, 0, 0]);
    if (j2 === j || !isFinite(p1[0]) || !isFinite(p2[0]) || Math.abs(p1[0]) > LEJOS || Math.abs(p2[0]) > LEJOS) {
      for (let i = 0; i < 3; i++) out[i] = Math.abs(p1[0]) > LEJOS ? NaN : p1[i];
      return out;
    }
    const h = T[j2] - T[j];
    const p0 = j > 0 ? get(j - 1, [0, 0, 0]) : null, p3 = j2 < nf - 1 ? get(j2 + 1, [0, 0, 0]) : null;
    const ok0 = p0 && isFinite(p0[0]) && Math.abs(p0[0]) < LEJOS, ok3 = p3 && isFinite(p3[0]) && Math.abs(p3[0]) < LEJOS;
    const s = u, s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    for (let i = 0; i < 3; i++) {
      const m1 = ok0 ? (p2[i] - p0[i]) / (T[j2] - T[j - 1]) * h : p2[i] - p1[i];
      const m2 = ok3 ? (p3[i] - p1[i]) / (T[j2 + 1] - T[j]) * h : p2[i] - p1[i];
      out[i] = h00 * p1[i] + h10 * m1 + h01 * p2[i] + h11 * m2;
    }
    return out;
  }
  // Entre los dos instantes se interpolan los elementos y no las posiciones (promediar dos puntos de elipses con
  // pericentros distintos acortaría el radio): a e i linealmente; Ω, el vector excentricidad (e cos ϖ, e sin ϖ) y
  // la longitud media λ = ϖ + M con su avance n·Δt desde cada extremo; la diferencia de fase se reparte
  // linealmente. ϖ = Ω ± ω y λ = ϖ ± M (signo de cos i en el primer instante: válido también en retrógradas,
  // donde Ω y ω por separado están mal definidos). En los extremos se recupera exactamente la posición guardada.
  const envuelve = d => { d %= DOSPI; if (d > Math.PI) d -= DOSPI; if (d < -Math.PI) d += DOSPI; return d; };
  const elI = [0, 0, 0, 0, 0];
  function relKepler(sim, j, u, t, k, out) {   // posición relativa de k a su cuerpo central, con Kepler
    const n = sim.n, j2 = j + 1, i = j * n + k;
    const e1 = elementos(sim, j, k), e2 = elementos(sim, j2, k);
    const sg = Math.cos(e1[2]) >= 0 ? 1 : -1;
    const w1 = e1[3] + sg * e1[4], w2 = e2[3] + sg * e2[4];
    const l1 = w1 + sg * sim.Man[i], l2 = w2 + sg * sim.Man[i + n];
    const n1 = DOSPI / sim.Per[i], n2 = DOSPI / sim.Per[i + n];
    const lf = l1 + sg * n1 * (t - sim.T[j]), lb = l2 - sg * n2 * (sim.T[j2] - t);
    const lam = lf + u * envuelve(lb - lf);
    const kx = (1 - u) * e1[1] * Math.cos(w1) + u * e2[1] * Math.cos(w2), ky = (1 - u) * e1[1] * Math.sin(w1) + u * e2[1] * Math.sin(w2);
    const ee = Math.hypot(kx, ky), w = ee > 1e-12 ? Math.atan2(ky, kx) : w1;
    elI[0] = (1 - u) * e1[0] + u * e2[0]; elI[1] = ee; elI[2] = (1 - u) * e1[2] + u * e2[2];
    elI[3] = e1[3] + u * envuelve(e2[3] - e1[3]);
    elI[4] = sg * (w - elI[3]);
    return kepler(elI, sg * (lam - w), out);
  }
  function posR(sim, t, k, out) {     // posición interpolada en el sistema de REBOUND
    preparar(sim);
    const j = indice(sim, t), nf = sim.f, n = sim.n;
    const u = j < nf - 1 ? Math.min(1, Math.max(0, (t - sim.T[j]) / (sim.T[j + 1] - sim.T[j]))) : 0;
    const b = sim.par[k];
    if (j < nf - 1 && b > 0 && sim.kep[j * n + b]) {
      // k = centro de masas de k y su pareja (varía despacio: Hermite) − m_b/(m_k + m_b) · r_rel(b)
      const mk = sim.m[k], mb = sim.m[b], c = [0, 0, 0], q1 = [0, 0, 0];
      hermite(sim, j, u, (f, o) => { R(sim, f, k, o); R(sim, f, b, q1); for (let q = 0; q < 3; q++) o[q] = (mk * o[q] + mb * q1[q]) / (mk + mb); return o; }, c);
      const rel = relKepler(sim, j, u, t, b, [0, 0, 0]);
      for (let q = 0; q < 3; q++) out[q] = c[q] - mb / (mk + mb) * rel[q];
      return out;
    }
    if (j < nf - 1 && k > 0 && sim.kep[j * n + k]) {
      const rel = relKepler(sim, j, u, t, k, [0, 0, 0]), p = prim(sim, k);
      if (p === -2) {
        const b = [0, 0, 0]; posR(sim, t, 0, out); posR(sim, t, 1, b);
        const m0 = sim.m[0], m1 = sim.m[1];
        for (let q = 0; q < 3; q++) out[q] = (m0 * out[q] + m1 * b[q]) / (m0 + m1) + rel[q];
      } else { posR(sim, t, p, out); for (let q = 0; q < 3; q++) out[q] += rel[q]; }
      return out;
    }
    return hermite(sim, j, u, (f, o) => R(sim, f, k, o), out);
  }
  const tR = [0, 0, 0];
  function posicion(sim, t, k, out) {   // en coordenadas de la página
    posR(sim, t, k, tR);
    out[0] = tR[0]; out[1] = tR[2]; out[2] = -tR[1];
    return out;
  }
  function prim(sim, k) { return sim.pr ? sim.pr[k] : 0; }       // cuerpo central de k (−2: centro de masas de A y B)
  function nomPrim(sim, k) { const p = prim(sim, k); return p === -2 ? `el centro de masas de ${F.cl[0].nom} y ${F.cl[1].nom}` : F.cl[p].nom; }
  function respectoA(sim, k) { const t = nomPrim(sim, k); return t.startsWith("el ") ? "respecto al " + t.slice(3) : "respecto a " + t; }
  function posPrim(sim, t, k, out) {
    const p = prim(sim, k);
    if (p !== -2) return posicion(sim, t, p, out);
    const b = [0, 0, 0]; posicion(sim, t, 0, out); posicion(sim, t, 1, b);
    const m0 = sim.m[0], m1 = sim.m[1];
    for (let i = 0; i < 3; i++) out[i] = (m0 * out[i] + m1 * b[i]) / (m0 + m1);
    return out;
  }
  function elementos(sim, f, k) {    // (a, e, i, Ω, ω) del cuerpo k respecto a su cuerpo central
    if (k < 1) return null;
    const o = 5 * (f * (sim.n - 1) + (k - 1));
    return [sim.E[o], sim.E[o + 1], sim.E[o + 2], sim.E[o + 3], sim.E[o + 4]];
  }

  // ------------------------------------------------------------ unidades
  function unidades(sim) {
    if (sim.u === "ua_ano") return {L: "ua", T: "años", dias: 365.25, masa: m => m >= 0.08 ? `${sig(m, 3)} M☉` : m >= 3e-5 ? `${sig(m / 9.547919e-4, 3)} M♃` : `${sig(m / 3.003489e-6, 3)} M⊕`};
    if (sim.u === "ua_dia") return {L: "ua", T: "días", dias: 1, masa: m => `${sig(m, 3)} M☉`};
    return {L: "unidades de longitud", T: "unidades de tiempo (G = 1)", dias: null, masa: m => `${sig(m, 3)} (G = 1)`};
  }
  function textoT(t) {
    const u = unidades(F.sim);
    if (Math.abs(t) < 1e-12) return "t = 0";
    return u.dias ? `t = ${textoDuracion(t * u.dias)}` : `t = ${sig(t, 4)} (G = 1)`;
  }
  function textoVelF() {
    const u = unidades(F.sim);
    $("spdv").textContent = u.dias ? `1 s de animación = ${textoDuracion(S.vel * u.dias)}` : `1 s de animación = ${sig(S.vel, 3)} unidades de tiempo (G = 1)`;
  }
  // nivel jerárquico: 0 estrella, 1 planeta (o partícula alrededor de las estrellas), 2 luna, 3 subluna…
  // un compañero de masa comparable (≥ 10 % de la de su cuerpo central) se queda en el nivel de este: planeta doble
  function niveles(sim) {
    const nv = [];
    for (let k = 0; k < sim.n; k++) {
      const p = k === 0 ? null : prim(sim, k);
      if (sim.u === "G1" && F.caso.id === "ocho") nv.push(1);
      else if (sim.m[k] >= 0.08) nv.push(0);
      else if (p === null || p === -2 || nv[p] === 0) nv.push(1);
      else nv.push(sim.m[k] >= 0.1 * sim.m[p] && sim.m[p] > 0 ? nv[p] : nv[p] + 1);
    }
    return nv;
  }
  function clases(sim) {
    const nv = niveles(sim), cuenta = {}, out = [];
    let ne = 0;
    for (let k = 0; k < sim.n; k++) {
      const m = sim.m[k];
      if (F.caso.id === "anidadas") {   // cadena jerárquica en G = 1: cuerpo central y satélites por nivel
        let d = 0, p = k; while (p > 0 && d < 20) { p = prim(sim, p); d++; }
        // cada simulación es un nivel (abuelo, padre, hijo): los nombres siguen la jerarquía completa
        const NIV = ["estrella", "júpiter", "luna (nivel 1)", "luna de la luna (nivel 2)", "satélite de nivel 3", "satélite de nivel 4", "satélite de nivel 5", "satélite de nivel 6", "satélite de nivel 7"];
        out.push({nom: NIV[Math.min(F.k + d, NIV.length - 1)], col: k === 0 ? "#ffcf6b" : PALETA[(k + 1) % PALETA.length], est: k === 0, nv: k === 0 ? 0 : d}); continue;
      }
      if (sim.u === "G1" && F.caso.id === "ocho") { out.push({nom: `cuerpo ${k + 1}`, col: PALETA[(k + 1) % PALETA.length], nv: 1}); continue; }
      if (nv[k] === 0) {
        out.push({nom: `estrella ${String.fromCharCode(65 + ne)}`, col: ne === 0 ? "#ffcf6b" : "#f0a35a", est: true, nv: 0}); ne++; continue;
      }
      const base = nv[k] === 1 ? (m > 0 ? "planeta" : "partícula") : nv[k] === 2 ? "luna" : nv[k] === 3 ? "subluna" : `luna de nivel ${nv[k] - 1}`;
      cuenta[base] = (cuenta[base] || 0) + 1;
      out.push({nom: `${base} ${cuenta[base]}`, col: m === 0 && nv[k] === 1 ? "#cfd6ee" : PALETA[(k + 1) % PALETA.length], nv: nv[k]});
    }
    return out;
  }

  // ------------------------------------------------------------ escena
  function construir() {
    vaciar(grupo); grupo.position.set(0, 0, 0);
    vaciar(g); grupo.add(g);
    $("info").style.display = "none";
    const sim = F.sim, n = sim.n;
    F.cl = clases(sim);
    // subsistema de satélites (planeta con lunas, planeta doble): la vista inicial se centra en él
    const raiz = k => { let p = k; while (p > 0 && prim(sim, p) >= 0 && F.cl[prim(sim, p)].nv >= 1) p = prim(sim, p); return p; };
    F.sub = null;
    for (let k = 1; k < n; k++) { const p = prim(sim, k); if (p >= 0 && F.cl[p].nv >= 1) { F.sub = {raiz: raiz(k), prim: k}; break; } }
    if (F.caso.id === "ocho") F.sub = null;   // tres cuerpos iguales sin jerarquía
    // en «luna de una luna» lo que interesa es el nivel más profundo: se centra en la luna y sus sublunas
    if (F.sub && F.caso.id === "sublunas") {
      let kp = F.sub.prim; for (let k = 1; k < n; k++) if (F.cl[k].nv > F.cl[kp].nv) kp = k;
      F.sub = {raiz: prim(sim, kp), prim: kp, solo: true};
    }
    const miembros = !F.sub ? null : F.sub.solo ? [...Array(n).keys()].filter(k => prim(sim, k) === F.sub.raiz)
      : [...Array(n).keys()].filter(k => k !== F.sub.raiz && raiz(k) === F.sub.raiz);
    // extensión: percentil 90 de las distancias al origen (o a la raíz del subsistema)
    const ds = [];
    for (let f = 0; f < sim.f; f += Math.max(1, Math.floor(sim.f / 200))) for (let k = 0; k < n; k++) {
      if (miembros && !miembros.includes(k)) continue;
      P(sim, f, k, a1);
      if (miembros) { P(sim, f, F.sub.raiz, a2); a1[0] -= a2[0]; a1[1] -= a2[1]; a1[2] -= a2[2]; }
      const d = Math.hypot(a1[0], a1[1], a1[2]); if (isFinite(d) && d < LEJOS) ds.push(d);
    }
    ds.sort((a, b) => a - b);
    F.ext = Math.max(ds[Math.floor((miembros ? 0.5 : 0.97) * (ds.length - 1))] || 1, 1e-6) * 1.15;
    mallas = []; etq = []; estelas = [];
    for (let k = 0; k < n; k++) {
      const col = new THREE.Color(F.cl[k].col);
      const m = new THREE.Mesh(GEO_ESFERA, F.cl[k].est ? new THREE.MeshBasicMaterial({color: col}) : new THREE.MeshStandardMaterial({color: col, roughness: 1}));
      m.visible = sim.r[k] > 0; g.add(m); mallas.push(m);
      const l = etiqueta(F.cl[k].nom); g.add(l); etq.push(l);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 4004), 3));
      const ln = new THREE.Line(lg, new THREE.LineBasicMaterial({color: col, transparent: true, opacity: 0.6}));
      ln.frustumCulled = false; g.add(ln); estelas.push(ln);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    const cols = new Float32Array(3 * n);
    F.cl.forEach((c, k) => new THREE.Color(c.col).toArray(cols, 3 * k));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    puntos = new THREE.Points(geo, new THREE.PointsMaterial({size: n > 20 ? 4 : 7, sizeAttenuation: false, vertexColors: true, map: TEX_PUNTO, transparent: true, depthWrite: false, alphaTest: 0.05}));
    puntos.frustumCulled = false; puntos.renderOrder = 2; g.add(puntos);
    // órbita osculadora del cuerpo elegido para las curvas
    const og = new THREE.BufferGeometry();
    og.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 361), 3));
    osc = new THREE.Line(og, new THREE.LineDashedMaterial({color: 0xcfd6ee, dashSize: F.ext * 0.03, gapSize: F.ext * 0.02, transparent: true, opacity: 0.7}));
    osc.frustumCulled = false; g.add(osc);
    // luz en la primera estrella
    // selectores
    const op = F.cl.map((c, k) => `<option value="${k}">${c.nom}</option>`).join("");
    $("fMarco").innerHTML = `<option value="-1">Inercial</option>` + F.cl.map((c, k) => k > 0 ? `<option value="${k}">Que gira con ${c.nom} (alrededor de ${F.cl[0].nom})</option>` : "").join("");
    $("fCentro").innerHTML = `<option value="-1">Origen de la simulación</option>` + op;
    $("fCurva").innerHTML = F.cl.map((c, k) => k > 0 ? `<option value="${k}">${c.nom}</option>` : "").join("");
    F.marco = F.caso.id === "coorbitales" && n > 1 ? 1 : -1;
    F.centro = -1; F.curva = Math.min(1, n - 1);
    for (let k = 1; k < n; k++) if (!F.cl[k].est) { F.curva = k; break; }
    if (F.sub) { F.centro = F.sub.raiz; F.curva = F.sub.prim; }
    const el0 = elementos(sim, 0, F.curva);
    F.Porb = el0 && el0[0] > 0 && el0[1] < 1 ? DOSPI * Math.sqrt(el0[0] ** 3 / muDe(sim, F.curva)) : NaN;
    F.Pref = isFinite(F.Porb) ? F.Porb : F.caso.id === "ocho" ? 6.32591398 : (sim.t1 - sim.t0) / 20;
    F.oculto = new Array(n).fill(false);
    let vEst = 21;                                   // 1,26 vueltas de cada cuerpo
    if (F.caso.id === "ocho") { vEst = 20; F.ext = 1.6; }   // un periodo de la coreografía: el ocho completo
    if (F.caso.id === "coorbitales") vEst = 45;      // 316 vueltas: en el marco que gira se ve la libración
    if (F.caso.id === "kozai" && n > 2) {
      // lo que interesa es la órbita osculadora del planeta (e e i se intercambian); el planeta, con
      // 90 000 vueltas en la simulación, no se dibuja; la compañera queda fuera y se señala en el borde
      F.oculto[1] = true; F.curva = 1; F.centro = 0;
      F.ext = el0[0] * (1 + el0[1]) * 1.6;
    }
    if (F.caso.id === "retrograda" && n > 2) {
      // centrada en la estrella A, con la órbita completa de la compañera B a la vista
      F.centro = 0; let dmax = 0;
      for (let f = 0; f < sim.f; f++) { R(sim, f, 0, a1); R(sim, f, 1, a2); dmax = Math.max(dmax, Math.hypot(a1[0] - a2[0], a1[1] - a2[1], a1[2] - a2[2])); }
      if (dmax > 0) F.ext = dmax * 1.1;
    }
    osc.material.dashSize = F.ext * 0.03; osc.material.gapSize = F.ext * 0.02;
    $("fEst").value = String(vEst); topeEstela();
    {  // en «directas y retrógradas» la gráfica es la de supervivencia: no hay espacio de fases
      const retro = F.caso.id === "retrograda", of = $("fGraf").querySelector('option[value="fase"]');
      of.disabled = retro; if (retro && $("fGraf").value === "fase") $("fGraf").value = "t";
      $("fGraf").options[0].text = retro ? "Supervivencia frente al tiempo" : "Excentricidad e inclinación frente al tiempo";
      verAjus();
    }
    $("fOsc").checked = F.caso.id !== "ocho";   // sin jerarquía, la órbita osculadora de dos cuerpos no significa nada
    $("fMarco").value = String(F.marco); $("fCentro").value = String(F.centro); $("fCurva").value = String(F.curva);
    // tiempo: la animación entera en unos 40 s
    S.t = sim.T[0];
    fijarVelocidad((sim.t1 - sim.t0) / 40 || 1);
    textoVelF();
    vistaF("oblicua");
    visibilidadF();
    ficha();
    const u = unidades(sim);
    $("hudT").textContent = TITULOS[F.caso.id] || F.caso.id;
    $("hudS").textContent = `${F.k + 1}/${F.datos.sims.length}. ${etiquetaSim(F.k)}. Longitudes en ${u.L}`;
    $("load").style.display = "none";
    history.replaceState(null, "", "#fic/" + F.caso.id);
  }
  // giro del marco: ángulo de (cuerpo marco − cuerpo 0) en el plano de referencia (x, −z de la página)
  function angulo(sim, t) {
    if (F.marco < 1) return 0;
    posicion(sim, t, F.marco, a1); posicion(sim, t, 0, a2);
    return Math.atan2(-(a1[2] - a2[2]), a1[0] - a2[0]);
  }
  function aMarco(p, th, c0) {                     // gira −θ alrededor del eje vertical (y de la página), respecto a c0
    const x = p[0] - c0[0], z = p[2] - c0[2], cs = Math.cos(th), sn = Math.sin(th);
    // en el plano de referencia: X = x, Y = −z; se gira (X, Y) por −θ
    const X = x * cs + (-z) * sn, Y = -x * sn + (-z) * cs;
    p[0] = X + c0[0]; p[2] = -Y + c0[2];
    return p;
  }
  // longitud de la estela en vueltas de cada cuerpo (escala logarítmica: 1 en 20, 10 en 30, 100 en 40)
  function vueltasEstela() { const v = +$("fEst").value; return v > 0 ? Math.pow(10, (v - 20) / 10) : 0; }
  function periodoDe(sim, j, k) {      // periodo orbital de k (o de su pareja) en el instante j; si no, el de referencia
    preparar(sim);
    const n = sim.n; let P = k > 0 ? sim.Per[j * n + k] : NaN;
    if (!isFinite(P) && sim.par[k] > 0) P = sim.Per[j * n + sim.par[k]];
    if (!isFinite(P) && k > 0 && F.caso.id !== "ocho") {   // órbita no ligada: tiempo dinámico local 2π√(r³/μ)
      const p = [0, 0, 0], q = [0, 0, 0]; R(sim, j, k, p); primR(sim, j, k, q);
      const r = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (isFinite(r) && Math.abs(p[0]) < LEJOS) P = DOSPI * Math.sqrt(r ** 3 / muDe(sim, k));
    }
    return isFinite(P) && P > 0 ? P : F.Pref;
  }
  const tmpP = [0, 0, 0], c0 = [0, 0, 0], cc = [0, 0, 0], qc = [0, 0, 0];
  function actualizarF() {
    const sim = F.sim; if (!sim) return;
    if (S.t > sim.t1) S.t = sim.t0 + (S.t - sim.t1) % Math.max(sim.t1 - sim.t0, 1e-12);
    if (S.t < sim.t0) S.t = sim.t1 - (sim.t0 - S.t) % Math.max(sim.t1 - sim.t0, 1e-12);
    const t = S.t, th = angulo(sim, t);
    if (F.marco >= 1) posicion(sim, t, 0, c0); else { c0[0] = c0[1] = c0[2] = 0; }
    // centro
    if (F.centro >= 0) { posicion(sim, t, F.centro, cc); aMarco(cc, th, c0); grupo.position.set(-cc[0], -cc[1], -cc[2]); }
    else grupo.position.set(0, 0, 0);
    const pa = puntos.geometry.attributes.position.array;
    const kR = S.ks;
    for (let k = 0; k < sim.n; k++) {
      posicion(sim, t, k, tmpP); aMarco(tmpP, th, c0);
      const ok = isFinite(tmpP[0]) && !F.oculto[k];
      pa[3 * k] = ok ? tmpP[0] : 1e30; pa[3 * k + 1] = ok ? tmpP[1] : 1e30; pa[3 * k + 2] = ok ? tmpP[2] : 1e30;
      mallas[k].position.set(tmpP[0], tmpP[1], tmpP[2]); mallas[k].scale.setScalar(Math.max(sim.r[k], 1e-12) * kR);
      mallas[k].visible = ok && sim.r[k] > 0;
      etq[k].position.set(tmpP[0], tmpP[1], tmpP[2]);
      etq[k].element.style.visibility = ok ? "" : "hidden";
    }
    puntos.geometry.attributes.position.needsUpdate = true;
    // estelas: se muestrea la trayectoria interpolada con un paso de P/64 de cada cuerpo (o más, si la estela es
    // muy larga), en una rejilla fija de tiempos para que no tiemble; cada punto en el marco de su instante
    const vu = vueltasEstela(), j = indice(sim, t);
    if ($("oOr").checked && vu > 0) {
      const Nmax = Math.max(200, Math.min(F.centro >= 0 ? 4000 : 1500, Math.floor(60000 / sim.n))), q = [0, 0, 0], q0 = [0, 0, 0];
      for (let k = 0; k < sim.n; k++) {
        if (F.oculto[k] || !isFinite(pa[3 * k]) || pa[3 * k] > 1e29) { estelas[k].visible = false; continue; }
        // con la vista centrada en otro cuerpo, el movimiento relativo incluye el de este: paso con el menor periodo
        const Pk = periodoDe(sim, j, k), Pc = F.centro >= 0 && k !== F.centro ? periodoDe(sim, j, F.centro) : Infinity;
        const Pm = Math.min(Pk, Pc);
        let span = Math.min(vu * Pk, t - sim.t0);
        if (F.marco < 1) span = Math.min(span, Nmax * Pm / 24);   // más largo saldría submuestreado (polígonos)
        const dt = Math.max(Pm / 64, span / Nmax), arr = estelas[k].geometry.attributes.position.array;
        let c = 0;
        if (span > 0 && dt > 0) {
          const tg = Math.floor(t / dt) * dt, m = Math.min(Nmax, Math.floor(span / dt));
          for (let i = m; i >= 0; i--) {
            const ts = tg - i * dt; if (ts < sim.t0) continue;
            posicion(sim, ts, k, q);
            if (F.marco >= 1) { posicion(sim, ts, 0, q0); aMarco(q, angulo(sim, ts), q0); }
            if (F.centro >= 0 && k !== F.centro) {     // estela relativa al cuerpo en el que se centra la vista
              posicion(sim, ts, F.centro, qc);
              if (F.marco >= 1) aMarco(qc, angulo(sim, ts), q0);
              q[0] += cc[0] - qc[0]; q[1] += cc[1] - qc[1]; q[2] += cc[2] - qc[2];
            } else if (F.centro >= 0) { q[0] = cc[0]; q[1] = cc[1]; q[2] = cc[2]; }
            if (!isFinite(q[0]) || Math.abs(q[0]) > 1e29) continue;
            arr[3 * c] = q[0]; arr[3 * c + 1] = q[1]; arr[3 * c + 2] = q[2]; c++;
          }
        }
        arr[3 * c] = pa[3 * k]; arr[3 * c + 1] = pa[3 * k + 1]; arr[3 * c + 2] = pa[3 * k + 2]; c++;
        estelas[k].geometry.setDrawRange(0, c);
        estelas[k].geometry.attributes.position.needsUpdate = true;
        estelas[k].visible = true;
      }
    } else estelas.forEach(e => e.visible = false);
    // órbita osculadora del cuerpo de las curvas, alrededor del cuerpo 0
    osc.visible = false;
    if ($("fOsc").checked && F.curva >= 1) {
      const el = elementos(sim, j, F.curva);
      if (el && el[0] > 0 && el[1] < 1 && isFinite(el[0])) {
        const [a, e, inc, Om, om] = el, arr = osc.geometry.attributes.position.array;
        posPrim(sim, t, F.curva, q0b); aMarco(q0b, th, c0);
        for (let s = 0; s <= 360; s++) {
          const E = DOSPI * s / 360, f = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
          const r = a * (1 - e * Math.cos(E)), u = om + f;
          const x = r * (Math.cos(Om) * Math.cos(u) - Math.sin(Om) * Math.sin(u) * Math.cos(inc));
          const y = r * (Math.sin(Om) * Math.cos(u) + Math.cos(Om) * Math.sin(u) * Math.cos(inc));
          const z = r * Math.sin(u) * Math.sin(inc);
          const p = [x, z, -y];
          if (F.marco >= 1) aMarco(p, th, [0, 0, 0]);
          arr[3 * s] = q0b[0] + p[0]; arr[3 * s + 1] = q0b[1] + p[1]; arr[3 * s + 2] = q0b[2] + p[2];
        }
        osc.geometry.attributes.position.needsUpdate = true; osc.computeLineDistances(); osc.visible = true;
      }
    }
  }
  const q0b = [0, 0, 0];

  // ------------------------------------------------------------ curvas: e(t) e i(t) del cuerpo elegido
  // directas y retrógradas: tiempo que sobrevive cada partícula (ligada a A y a menos de 0,6 veces el semieje de
  // la binaria, el mismo criterio que ficticios_rebound.py) en las dos simulaciones largas
  function supervivencia() {
    if (F.datos.superv) return F.datos.superv;
    const out = [];
    for (const sim of F.datos.sims.slice(0, 2)) {
      const n = sim.n, vida = [], a0 = [], quedan = new Float64Array(sim.f), pA = [0, 0, 0], p = [0, 0, 0];
      for (let k = 2; k < n; k++) {
        let tv = sim.t1, fv = sim.f;
        for (let f = 0; f < sim.f; f++) {
          R(sim, f, 0, pA); R(sim, f, k, p);
          const el = elementos(sim, f, k), d = Math.hypot(p[0] - pA[0], p[1] - pA[1], p[2] - pA[2]);
          if (!isFinite(d) || Math.abs(p[0]) > LEJOS || d > 12 || (el && el[1] >= 1)) { tv = Math.max(sim.T[f], 1); fv = f; break; }
        }
        vida.push(tv); a0.push(2 + 9 * (k - 2) / (n - 3));   // radios = linspace(2, 11, 37) en ficticios_rebound.py
        for (let f = 0; f < fv; f++) quedan[f]++;
      }
      out.push({vida, a0, quedan, T: sim.T, t1: sim.t1});
    }
    return (F.datos.superv = out);
  }
  function curvasRetro(w, h) {
    const sv = supervivencia(), x0 = 58, x1 = w - 10, yA = [8, h / 2 - 8], yB = [h / 2 + 10, h - 16];
    const cols = ["#f0605a", "#58a6ff"], noms = ["directas", "retrógradas"];
    gc.font = "11px Inter, sans-serif"; gc.lineWidth = 1.2;
    // arriba: años que sobrevive frente al semieje inicial (escala logarítmica)
    const tmax = sv[0].t1, la = Math.log10(tmax);
    const X = a => x0 + (x1 - x0) * (a - 1.5) / (11.5 - 1.5), Y = v => yA[1] - (yA[1] - yA[0] - 18) * Math.log10(Math.max(v, 1)) / la;
    gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, yA[0], x1 - x0, yA[1] - yA[0]);
    const mu = 0.5 / 1.5, eb = 0.3, aHW = 20 * (0.464 - 0.380 * mu - 0.631 * eb + 0.586 * mu * eb + 0.150 * eb * eb - 0.198 * mu * eb * eb);
    gc.strokeStyle = "#9aa3c0"; gc.setLineDash([4, 3]); gc.beginPath(); gc.moveTo(X(aHW), yA[0]); gc.lineTo(X(aHW), yA[1]); gc.stroke(); gc.setLineDash([]);
    // se construye a medida que avanza el tiempo (en las dos simulaciones largas): las que siguen ligadas
    // se dibujan huecas a la altura del tiempo actual; las perdidas, rellenas en el tiempo en que se perdieron
    const tc = F.k < 2 ? Math.max(S.t, 1) : tmax;
    sv.forEach((d, s) => {
      gc.strokeStyle = gc.fillStyle = cols[s]; gc.beginPath();
      d.a0.forEach((a, i) => { const px = X(a), py = Y(Math.min(d.vida[i], tc)); i ? gc.lineTo(px, py) : gc.moveTo(px, py); });
      gc.stroke();
      d.a0.forEach((a, i) => {
        gc.beginPath(); gc.arc(X(a), Y(Math.min(d.vida[i], tc)), 2.4, 0, DOSPI);
        if (d.vida[i] <= tc && d.vida[i] < tmax) gc.fill(); else { gc.fillStyle = "#0a0e1a"; gc.fill(); gc.stroke(); gc.fillStyle = cols[s]; }
      });
    });
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left";
    gc.fillText(`Años que sobrevive cada partícula (hueca: sigue ligada) frente a su semieje inicial alrededor de A; discontinua: límite de Holman y Wiegert (${fmt(aHW, 1)} ua)${F.k < 2 ? "" : ". Datos de las simulaciones 1 y 2"}`, x0 + 6, yA[0] + 12);
    gc.textAlign = "right"; gc.fillText(fmt(tmax, 0), x0 - 4, yA[0] + 22); gc.fillText("1", x0 - 4, yA[1]);
    // abajo: partículas que siguen ligadas a A frente al tiempo
    const nmax = sv[0].a0.length, Xt = t => x0 + (x1 - x0) * t / tmax, Yn = v => yB[1] - (yB[1] - yB[0] - 18) * v / nmax;
    gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, yB[0], x1 - x0, yB[1] - yB[0]);
    sv.forEach((d, s) => {
      gc.strokeStyle = cols[s]; gc.beginPath();
      let fu = 0;
      for (let f = 0; f < d.T.length && d.T[f] <= tc; f++) { const px = Xt(d.T[f]), py = Yn(d.quedan[f]); f ? gc.lineTo(px, py) : gc.moveTo(px, py); fu = f; }
      gc.stroke();
      gc.fillStyle = cols[s]; gc.textAlign = "right";
      gc.fillText(`${noms[s]}: siguen ligadas ${d.quedan[fu]} de ${nmax}`, x1 - 6, yB[0] + 12 + 13 * s);
    });
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText("Partículas que siguen ligadas a la estrella A", x0 + 6, yB[0] + 12);
    gc.textAlign = "right"; gc.fillText(String(nmax), x0 - 4, yB[0] + 22); gc.fillText("0", x0 - 4, yB[1]);
    if (F.k < 2) { const px = Xt(S.t); gc.strokeStyle = "#ffcf6b"; gc.beginPath(); gc.moveTo(px, yB[0]); gc.lineTo(px, yB[1]); gc.stroke(); }
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText("t = 0", x0, h - 3);
    gc.textAlign = "right"; gc.fillText(`t = ${fmt(tmax, 0)} años`, x1, h - 3);
  }
  // espacio de fases del cuerpo de las curvas respecto a su cuerpo central, en los instantes guardados:
  // con elementos osculadores (exactos: se definen con la posición y la velocidad de ese instante) o, sin
  // cuerpo central (ocho), con diferencias centradas respecto al centro de masas
  function fases(sim, k) {
    const clave = "fase" + k; if (sim[clave]) return sim[clave];
    preparar(sim);
    const n = sim.n, nf = sim.f, r = new Float64Array(nf).fill(NaN), vr = new Float64Array(nf).fill(NaN), v = new Float64Array(nf).fill(NaN);
    const p = [0, 0, 0], q = [0, 0, 0], p2 = [0, 0, 0], q2 = [0, 0, 0];
    const sinPrim = F.caso.id === "ocho";
    for (let f = 0; f < nf; f++) {
      const M = sim.Man[f * n + k], el = elementos(sim, f, k);
      if (!sinPrim && isFinite(M) && elemOK(el)) {
        const [a, e] = el, mu = muDe(sim, k);
        let E = M; for (let it = 0; it < 30; it++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        const rr = a * (1 - e * Math.cos(E)), fv = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
        r[f] = rr; vr[f] = Math.sqrt(mu / (a * (1 - e * e))) * e * Math.sin(fv); v[f] = Math.sqrt(mu * (2 / rr - 1 / a));
      } else if (f > 0 && f < nf - 1) {
        R(sim, f, k, p); if (sinPrim) q[0] = q[1] = q[2] = 0; else primR(sim, f, k, q);
        const rv = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], rr = Math.hypot(rv[0], rv[1], rv[2]);
        if (!isFinite(rr) || Math.abs(p[0]) > LEJOS) continue;
        R(sim, f + 1, k, p2); R(sim, f - 1, k, q2); const dt = sim.T[f + 1] - sim.T[f - 1];
        const c2 = [0, 0, 0], c1 = [0, 0, 0]; if (!sinPrim) { primR(sim, f + 1, k, c2); primR(sim, f - 1, k, c1); }
        const vv = [0, 1, 2].map(i => ((p2[i] - c2[i]) - (q2[i] - c1[i])) / dt);
        r[f] = rr; vr[f] = (rv[0] * vv[0] + rv[1] * vv[1] + rv[2] * vv[2]) / rr; v[f] = Math.hypot(vv[0], vv[1], vv[2]);
      }
    }
    return (sim[clave] = {r, vr, v});
  }
  function curvaFases(w, h) {
    const sim = F.sim, k = F.curva, fa = fases(sim, k), modo = "fase", Y = fa.vr;
    const u = unidades(sim), kv = sim.u === "ua_ano" ? 4.740470 : sim.u === "ua_dia" ? 1731.457 : 1, uv = sim.u === "G1" ? "(G = 1)" : "km/s";
    const x0 = 64, x1 = w - 12, y0 = 18, y1 = h - 18, jt = indice(sim, S.t);
    let rl = Infinity, rh = -Infinity, vl = Infinity, vh = -Infinity;
    for (let f = 0; f < sim.f; f++) if (isFinite(fa.r[f]) && isFinite(Y[f])) { rl = Math.min(rl, fa.r[f]); rh = Math.max(rh, fa.r[f]); vl = Math.min(vl, Y[f] * kv); vh = Math.max(vh, Y[f] * kv); }
    gc.font = "11px Inter, sans-serif"; gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, y0, x1 - x0, y1 - y0);
    const tit = `Espacio de fases: velocidad radial v_r frente a la distancia r de ${F.cl[k].nom} ${respectoA(sim, k)}; se construye con el tiempo (punto amarillo: ahora)`;
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(tit, x0 + 6, y0 - 5);
    if (!isFinite(rl)) { gc.fillText("Sin datos para este cuerpo.", x0 + 10, y0 + 20); return; }
    // escala mínima (±1 % de r medio y de |v| medio) y v_r simétrica: una órbita casi circular queda como un punto
    // en v_r = 0 en vez de ampliar oscilaciones diminutas hasta llenar el recuadro
    if ($("fAjus").checked) { if (rh - rl < 1e-12) { rh += 1e-9; rl -= 1e-9; } if (vh - vl < 1e-12) { vh += 1e-9; vl -= 1e-9; } }
    else { let sv = 0, nv = 0; for (let f = 0; f < sim.f; f++) if (isFinite(fa.v[f])) { sv += fa.v[f] * kv; nv++; }
      const vmed = nv ? sv / nv : 0, rc = 0.5 * (rl + rh), drr = Math.max(0.5 * (rh - rl), 0.01 * Math.abs(rc), 1e-9);
      rl = rc - drr; rh = rc + drr;
      const m = Math.max(Math.abs(vl), Math.abs(vh), 0.01 * vmed, 1e-9); vl = -m; vh = m; }
    const dr = (rh - rl) * 0.04, dv = (vh - vl) * 0.06; rl -= dr; rh += dr; vl -= dv; vh += dv;
    const X = r => x0 + (x1 - x0) * (r - rl) / (rh - rl), V = v => y1 - (y1 - y0) * (v * kv - vl) / (vh - vl);
    if (modo === "fase" && vl < 0 && vh > 0) { gc.strokeStyle = "#2a3150"; gc.beginPath(); gc.moveTo(x0, V(0)); gc.lineTo(x1, V(0)); gc.stroke(); }
    gc.fillStyle = F.cl[k].col; gc.globalAlpha = 0.75;
    for (let f = 0; f <= jt; f++) if (isFinite(fa.r[f]) && isFinite(Y[f])) gc.fillRect(X(fa.r[f]) - 1, V(Y[f]) - 1, 2, 2);
    gc.globalAlpha = 1;
    if (isFinite(fa.r[jt]) && isFinite(Y[jt])) { gc.fillStyle = "#ffcf6b"; gc.beginPath(); gc.arc(X(fa.r[jt]), V(Y[jt]), 3.5, 0, DOSPI); gc.fill(); }
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "right";
    gc.fillText(sig(vh, 3), x0 - 4, y0 + 9); gc.fillText(sig(vl, 3), x0 - 4, y1); gc.fillText(uv, x0 - 4, (y0 + y1) / 2);
    const nd = Math.min(12, Math.max(4, Math.ceil(Math.log10(Math.abs(rh + rl) / Math.max(rh - rl, 1e-300))) + 2));
    gc.textAlign = "left"; gc.fillText(`r = ${sig(rl, nd)} ${u.L}`, x0, h - 3); gc.textAlign = "right"; gc.fillText(`r = ${sig(rh, nd)} ${u.L}`, x1, h - 3);
  }
  function curvasF() {
    if (!$("oCu").checked || !F.sim) return;
    if ($("fGraf").value !== "t" && F.curva >= 1 && F.caso.id !== "retrograda") {
      const w = cvC.clientWidth, h = cvC.clientHeight, dpr = Math.min(devicePixelRatio, 2);
      if (cvC.width !== Math.round(w * dpr)) { cvC.width = Math.round(w * dpr); cvC.height = Math.round(h * dpr); }
      gc.setTransform(dpr, 0, 0, dpr, 0, 0); gc.clearRect(0, 0, w, h);
      curvaFases(w, h); return;
    }
    if (F.caso.id === "retrograda" && F.datos.sims.length >= 2 && F.datos.sims[0].n > 2) {
      const w = cvC.clientWidth, h = cvC.clientHeight, dpr = Math.min(devicePixelRatio, 2);
      if (cvC.width !== Math.round(w * dpr)) { cvC.width = Math.round(w * dpr); cvC.height = Math.round(h * dpr); }
      gc.setTransform(dpr, 0, 0, dpr, 0, 0); gc.clearRect(0, 0, w, h);
      curvasRetro(w, h); return;
    }
    const sim = F.sim, k = F.curva;
    const w = cvC.clientWidth, h = cvC.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    if (cvC.width !== Math.round(w * dpr)) { cvC.width = Math.round(w * dpr); cvC.height = Math.round(h * dpr); }
    gc.setTransform(dpr, 0, 0, dpr, 0, 0); gc.clearRect(0, 0, w, h);
    const x0 = 58, x1 = w - 10, yA = [8, h / 2 - 6], yB = [h / 2 + 10, h - 16];
    gc.font = "11px Inter, sans-serif"; gc.lineWidth = 1.2;
    const xs = f => x0 + (x1 - x0) * (sim.T[f] - sim.t0) / Math.max(sim.t1 - sim.t0, 1e-12);
    const panel = (y, idx, transf, titulo, col, lo, hi) => {
      gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, y[0], x1 - x0, y[1] - y[0]);
      gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(titulo, x0 + 6, y[0] + 12);
      gc.textAlign = "right"; gc.fillText(fmt(hi, hi >= 10 ? 0 : 1), x0 - 4, y[0] + 9); gc.fillText(fmt(lo, 0), x0 - 4, y[1]);
      gc.strokeStyle = col; gc.beginPath(); let pen = false;
      for (let f = 0; f < sim.f; f++) {
        const el = elementos(sim, f, k); const v = el ? transf(el[idx]) : NaN;
        if (!isFinite(v) || !el || el[1] >= 1) { pen = false; continue; }
        const X = xs(f), Y = y[1] - (y[1] - y[0]) * (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo);
        pen ? gc.lineTo(X, Y) : gc.moveTo(X, Y); pen = true;
      }
      gc.stroke();
    };
    if (k >= 1) {
      panel(yA, 1, v => v, `Excentricidad de ${F.cl[k].nom} ${respectoA(F.sim, k)} (osculadora)`, "#f0605a", 0, 1);
      panel(yB, 2, v => v / GR, `Inclinación (°) respecto al plano de referencia de la simulación`, "#58a6ff", 0, 180);
    }
    const X = x0 + (x1 - x0) * (S.t - sim.t0) / Math.max(sim.t1 - sim.t0, 1e-12);
    gc.strokeStyle = "#ffcf6b"; gc.beginPath(); gc.moveTo(X, yA[0]); gc.lineTo(X, yB[1]); gc.stroke();
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(textoT(sim.t0), x0, h - 3);
    gc.textAlign = "right"; gc.fillText(textoT(sim.t1), x1, h - 3);
  }

  // ------------------------------------------------------------ vista, visibilidad, fichas
  function vistaF(tipo) {
    const D = F.ext * 2.6;
    ctl.target.set(0, 0, 0);
    if (tipo === "tierra") camara.position.set(0, 1e-4 * D, D);          // en el plano de referencia
    else if (tipo === "polar") camara.position.set(1e-4 * D, D, 1e-4 * D);
    else camara.position.set(D * 0.45, D * 0.6, D * 0.7);
    ctl.update();
  }
  function visibilidadF() {
    const nm = $("oNm").checked;
    etq.forEach(l => l.element.style.display = nm ? "" : "none");
    $("curvas").style.display = $("oCu").checked ? "block" : "none";
  }
  function clicF(mx, my, r) {
    let mejor = -1, dm = 16;
    const pa = puntos.geometry.attributes.position.array;
    for (let k = 0; k < F.sim.n; k++) {
      v3.set(pa[3 * k], pa[3 * k + 1], pa[3 * k + 2]).add(grupo.position).project(camara);
      if (v3.z > 1) continue;
      const d = Math.hypot((v3.x + 1) / 2 * r.width - mx, (1 - v3.y) / 2 * r.height - my);
      if (d < dm) { dm = d; mejor = k; }
    }
    if (mejor >= 0) { F.sel = mejor; fichaViva(true); }
  }
  function fichaViva(forzar) {
    $("hudF").textContent = F.sim ? textoT(S.t) : "";
    if (F.sel == null || (!forzar && $("info").style.display !== "block")) return;
    const sim = F.sim, k = F.sel, u = unidades(sim), j = indice(sim, S.t);
    posicion(sim, S.t, k, a1); if (k > 0) posPrim(sim, S.t, k, a2);
    const fil = [["Masa", sim.m[k] > 0 ? u.masa(sim.m[k]) : "0 (partícula de prueba)"],
      ["Radio (para choques)", sim.r[k] > 0 ? `${sig(sim.r[k], 3)} ${u.L}` : "—"]];
    if (k > 0) {
      fil.push([`Distancia a ${nomPrim(sim, k)}`, `${sig(Math.hypot(a1[0] - a2[0], a1[1] - a2[1], a1[2] - a2[2]), 4)} ${u.L}`]);
      const el = elementos(sim, j, k);
      if (el && isFinite(el[0])) {
        fil.push(["Semieje mayor osculador", el[1] < 1 ? `${sig(el[0], 4)} ${u.L}` : "órbita no ligada"],
          ["Excentricidad", fmt(el[1], 3)], ["Inclinación", fmt(el[2] / GR, 1) + "°"]);
      }
    }
    const html = `<b>${F.cl[k].nom}</b><table>${fil.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join("")}</table>${k > 0 ? `<div class="nota">Elementos ${respectoA(sim, k)}, en el sistema de referencia de la simulación.</div>` : ""}`;
    if (forzar) { mostrarInfo(html); $("info").querySelector(".x").onclick = () => { $("info").style.display = "none"; F.sel = null; }; }
    else { const el = $("info"); const x = el.querySelector(".x"); el.innerHTML = ""; el.appendChild(x); el.insertAdjacentHTML("beforeend", html); }
  }
  function ficha() {
    const c = F.caso;
    const sims = F.datos.sims.map((s, k) => `<option value="${k}" title="${etiquetaSim(k)}">${k + 1}. ${etiquetaSim(k)}</option>`).join("");
    $("fSim").innerHTML = sims; $("fSim").value = String(F.k);
    $("ficha").innerHTML = `<div><b>${TITULOS[c.id] || c.id}</b></div><p style="margin:6px 0;font-size:13.5px">${DESC_WEB[c.id] || c.d}</p>
      <p style="margin:6px 0;font-size:13.5px"><b>Simulación ${F.k + 1} de ${F.datos.sims.length}:</b> ${etiquetaSim(F.k)}; ${F.sim.n} cuerpos, ${textoT(F.sim.t1 - F.sim.t0).slice(4)}, ${F.sim.f} instantes guardados.</p>
      ${F.caso.id === "kozai" ? "<div class='nota'>El planeta no se dibuja: da unas 90 000 vueltas en la simulación. Lo que muestra el ciclo es su órbita osculadora (discontinua) y las curvas de e e i. La compañera está a 100 ua, fuera del encuadre inicial (flecha en el borde).</div>" : ""}
      <div class="nota">Integración de ficticios_rebound.py con sus parámetros por defecto, repetida una vez para registrar las posiciones en 3D. Las simulaciones son las últimas que hace el caso: la de su vídeo y las de su figura principal. Entre dos instantes guardados, si están separados más de P/20, la posición relativa a su cuerpo central se propaga como un problema de dos cuerpos con los elementos osculadores de ambos extremos (la trayectoria es correcta, la fase entre ellos es aproximada); si no, interpolación cúbica de Hermite.${c.al_dia ? "" : " <span class='sup'>Las trayectorias son de una versión anterior del caso.</span>"}</div>`;
  }

  // ------------------------------------------------------------ menús
  function menu(idSel) {
    $("fCasos").innerHTML = IND.map(c => `<button class="btn chico" data-id="${c.id}" ${c.hecho ? "" : "disabled title='Sin trayectorias 3D: marca «Calcular las trayectorias 3D que falten» en el programa'"} aria-pressed="${c.id === idSel}">${TITULOS[c.id] || c.id}</button>`).join("");
    $("fCasos").querySelectorAll("button").forEach(b => b.onclick = () => { $("dCaso").open = false; abrir(b.dataset.id); });
    $("fCasoAct").textContent = TITULOS[idSel] || idSel || "—";
    const faltan = IND.filter(c => !c.hecho).map(c => TITULOS[c.id] || c.id);
    $("fMsg").textContent = faltan.length ? `Sin calcular todavía: ${faltan.join(", ")}.` : "";
  }
  function abrir(id, k) {
    const c = IND.find(x => x.id === id && x.hecho) || IND.find(x => x.hecho);
    if (!c) { $("load").style.display = "grid"; $("load").textContent = "Todavía no hay trayectorias 3D de los casos ficticios. Ejecuta el programa con la casilla «Calcular las trayectorias 3D que falten»."; vaciar(grupo); return; }
    menu(c.id);
    $("load").style.display = "grid"; $("load").textContent = "Cargando la simulación…";
    cargar(c.id, d => {
      F.caso = c; F.datos = d; F.k = k == null ? 0 : Math.min(k, d.sims.length - 1); F.sim = d.sims[F.k]; F.sel = null;
      construir();
    });
  }
  $("fGraf").onchange = () => { $("oCu").checked = $("fGraf").value !== "no"; aplicarVisibilidad(); verAjus(); };
  $("fSim").onchange = () => { F.k = +$("fSim").value; F.sim = F.datos.sims[F.k]; construir(); };
  // tope del deslizador: en marco inercial, 62 vueltas (1500 puntos a P/24); en el que gira, hasta 1000
  function topeEstela() {
    $("fEst").max = F.marco >= 1 ? "50" : "37";
    if (+$("fEst").value > +$("fEst").max) $("fEst").value = $("fEst").max;
    $("fEst").oninput();
  }
  $("fMarco").onchange = () => { F.marco = +$("fMarco").value; topeEstela(); };
  // al centrar en un cuerpo, la vista se ajusta a su entorno: sus satélites o, si es un satélite, su órbita
  $("fCentro").onchange = () => {
    F.centro = +$("fCentro").value;
    const sim = F.sim, k = F.centro, j = indice(sim, S.t), p = [0, 0, 0], q = [0, 0, 0];
    if (k >= 0) {
      let dmax = 0;
      for (let i = 0; i < sim.n; i++) if (i !== k && prim(sim, i) === k && sim.m[i] >= 0) { R(sim, j, i, p); R(sim, j, k, q); const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (isFinite(d) && d < LEJOS) dmax = Math.max(dmax, d); }
      if (!dmax && k > 0 && F.cl[prim(sim, k)] && F.cl[prim(sim, k)].nv >= 1) { primR(sim, j, k, p); R(sim, j, k, q); dmax = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
      if (dmax > 0 && isFinite(dmax)) { F.ext = dmax * 1.6; vistaF("oblicua"); }
    }
  };
  $("fCurva").onchange = () => { F.curva = +$("fCurva").value; };
  $("fEst").oninput = () => {
    const v = vueltasEstela();
    const tx = sig(v, v < 10 ? 2 : 3);
    $("fEstv").textContent = v === 0 ? "sin estela" : `${tx} ${tx === "1" ? "vuelta" : "vueltas"} de cada cuerpo`;
  };
  $("fEst").oninput();

  // cuerpos con masa fuera del encuadre (flecha en el borde) y prioridad de las etiquetas que se solapan
  function marcasF() {
    if (!F.sim) return {};
    const sim = F.sim, fuera = [], lst = [];
    for (let k = 0; k < sim.n; k++) {
      if (F.oculto[k] || etq[k].element.style.visibility === "hidden") continue;
      if (sim.m[k] > 0) fuera.push({o: etq[k], nom: F.cl[k].nom, col: F.cl[k].col});
      const P = periodoDe(sim, indice(sim, S.t), k);
      lst.push({l: etq[k], w: -10 * F.cl[k].nv + Math.log10(sim.m[k] + 1e-30) * 0.1 - k * 1e-4, rapido: S.juega && !F.cl[k].est && P / Math.abs(S.vel) < 2});
    }
    return {fuera, etq: lst};
  }
  MODOS.fic = {marcas: marcasF, iniciar: id => abrir(id || (F.caso && F.caso.id) || "kozai"), actualizar: actualizarF, curvas: curvasF,
    vista: vistaF, visibilidad: visibilidadF, clic: clicF, ficha_viva: () => fichaViva(false),
    hoy: () => { if (F.sim) S.t = F.sim.t0; }, textoVel: textoVelF, _F: F};
})();
