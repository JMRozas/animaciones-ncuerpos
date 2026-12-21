/* Apartado «Mundo» del editor «Sistema a medida» (21-dic): rotación, eje, albedo y color de cada planeta o luna, y enlace a
 * «El cielo visto desde otros cuerpos», que recibe el sistema en la dirección (#sistema=<JSON en base64url>&desde=<nombre>).
 * Los datos se guardan en el campo opcional c.mundo = {sinc, h, ob, az, p, color}; los que faltan toman el valor por defecto.
 * Los valores por defecto y el criterio de rotación síncrona son los mismos que en Web\cielo\js\mundo.js. */
"use strict";
(function () {
  const $ = id => document.getElementById(id), D = MODOS.edi._D;
  const G = 2.959122082855911e-4;
  const CIELO = "../cielo/index.html";
  const TIPO = {
    rocoso: {p: 0.30, color: "#d1b89a", C: 0.33, h: 24, ob: 23, Qk: 300},
    supertierra: {p: 0.30, color: "#c9b7a0", C: 0.33, h: 24, ob: 23, Qk: 300},
    neptuno: {p: 0.45, color: "#a8cdf2", C: 0.23, h: 16.1, ob: 28, Qk: 3e5},
    jupiter: {p: 0.52, color: "#ede3d3", C: 0.26, h: 9.925, ob: 3, Qk: 3e5},
    luna: {p: 0.12, color: "#cbc6c1", C: 0.39, h: 0, ob: 0, Qk: 300},
    luna_grande: {p: 0.43, color: "#d2cec8", C: 0.33, h: 0, ob: 0, Qk: 300}};
  const masaCentral = k => { const p = D.cuerpos[k].padre; return p >= 0 && p < k ? D.cuerpos[p].M : D.cuerpos.slice(0, k).reduce((s, c) => s + c.M, 0); };
  // tiempo de frenado por marea hasta la rotación síncrona (Goldreich y Soter 1966) menor que 1000 millones de años
  function sincrona(c, Mp) {
    const T = TIPO[c.tipo]; if (!T.h) return true;
    const w = 2 * Math.PI / (T.h / 24);
    return w * Math.pow(c.a, 6) * T.C * c.M * T.Qk / (3 * G * Mp * Mp * Math.pow(c.R, 3)) < 3.65e11;
  }
  function valores(c, k) {
    const T = TIPO[c.tipo], m = c.mundo || {}, si = m.sinc === undefined ? (k > 0 && sincrona(c, masaCentral(k))) : m.sinc;
    return {sinc: si, h: m.h || T.h || 24, ob: m.ob === undefined ? (si ? 0 : T.ob) : m.ob, az: m.az === undefined ? 90 : m.az,
      p: m.p === undefined ? T.p : m.p, color: m.color || T.color};
  }
  const guardar = () => { try { localStorage.setItem("animaciones3d_sistema", JSON.stringify(D)); } catch (e) { /* sin almacenamiento */ } };
  function formulario(c, k) {
    const cont = $("eMundo"); if (!cont) return;
    if (!TIPO[c.tipo] || k === 0) { cont.innerHTML = ""; return; }
    const v = valores(c, k), n = x => +(+x).toPrecision(6), abierto = $("dMundo") ? $("dMundo").open : false;
    cont.innerHTML = `<details class="pleg" id="dMundo"${abierto ? " open" : ""}><summary>Mundo: rotación y superficie</summary><div class="filtros">
<label for="mRot">Rotación</label><select id="mRot"><option value="1">Síncrona</option><option value="0">Con periodo propio</option></select>
${v.sinc ? "" : `<label for="mH">Periodo de rotación (h)</label><input class="num" id="mH" type="number" step="any" min="0.1" value="${n(v.h)}">`}
<label for="mOb" title="Ángulo entre el eje de rotación y la normal a la órbita; más de 90° es rotación retrógrada">Oblicuidad (°)</label><input class="num" id="mOb" type="number" step="1" min="0" max="180" value="${n(v.ob)}">
<label for="mAz" title="Longitud, en el plano de referencia, hacia la que se inclina el polo norte">Longitud de la inclinación (°)</label><input class="num" id="mAz" type="number" step="5" value="${n(v.az)}">
<label for="mP">Albedo geométrico (V)</label><input class="num" id="mP" type="number" step="0.01" min="0.01" max="1.5" value="${n(v.p)}">
<label for="mCol">Color con luz solar</label><input id="mCol" type="color" value="${v.color}">
</div><div class="msg">Solo influyen en el cielo, no en las órbitas. Por defecto, la rotación es síncrona si la marea la habría frenado en menos de 1000 millones de años.${c.mundo ? " <button class='btn chico' id='mDef'>Valores por defecto</button>" : ""}</div></details>
<div class="row" style="margin-top:6px"><button class="btn chico" id="mCielo" title="Abre «El cielo visto desde otros cuerpos» con este sistema y el observador en este cuerpo">Ver el cielo desde aquí</button></div>`;
    $("mRot").value = v.sinc ? "1" : "0";
    const pon = (q, x) => { c.mundo = Object.assign({}, c.mundo, {[q]: x}); guardar(); formulario(c, k); };
    const num = (id, q, a, b) => { if ($(id)) $(id).onchange = () => { const x = parseFloat($(id).value); if (isFinite(x)) pon(q, Math.min(b, Math.max(a, x))); }; };
    $("mRot").onchange = () => pon("sinc", $("mRot").value === "1");
    num("mH", "h", 0.1, 1e6); num("mOb", "ob", 0, 180); num("mAz", "az", -360, 360); num("mP", "p", 0.01, 1.5);
    $("mCol").onchange = () => pon("color", $("mCol").value);
    if ($("mDef")) $("mDef").onclick = () => { delete c.mundo; guardar(); formulario(c, k); };
    $("mCielo").onclick = () => abrirCielo(c.nombre);
  }
  function abrirCielo(desde) {
    if (!D.cuerpos.some(c => /^(estrella|gigante|supergigante|enana|neutrones)/.test(c.tipo))) { $("eMsg").textContent = "Para ver el cielo hace falta al menos una estrella."; return; }
    const S = {formato: "animaciones-3d/sistema", version: 1, titulo: D.titulo, cuerpos: D.cuerpos};
    const b = btoa(Array.from(new TextEncoder().encode(JSON.stringify(S)), x => String.fromCharCode(x)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    window.open(`${CIELO}#sistema=${b}&desde=${encodeURIComponent(desde)}`, "cielo_sistema");
  }
  window.EDITOR_MUNDO = {formulario, abrirCielo, valores};
})();
