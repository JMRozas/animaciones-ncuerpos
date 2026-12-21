// Apartado «Sistema a medida»: el usuario compone un sistema (agujeros negros, estrellas de neutrones,
// enanas blancas, estrellas, planetas y lunas) y se integra en directo en el navegador.
// Integrador de Hermite de 4.º orden con paso común adaptativo; unidades: ua, días y M☉.
// Usa la escena, la cámara, el tiempo (S.t en días) y las utilidades del script principal.
"use strict";
(function () {
  // ------------------------------------------------------------ constantes
  const G = 2.959122082855911e-4;                    // G·M☉ en ua³/día²
  const C = 173.1446327;                             // velocidad de la luz en ua/día
  const RSOL = 6.957e5 / 1.495978707e8, RTIE = 6378.1 / 1.495978707e8, KM = 1 / 1.495978707e8;
  const MTIE = 3.003489e-6;
  const KMS = 1.495978707e8 / 86400;                  // ua/día → km/s
  const SIGMA = 5.670374e-8, G_SI = 6.674e-11, MSOL_KG = 1.98892e30, ANO_S = 3.15576e7, UA_M = 1.495978707e11;
  const EPS_PN = 1e-5;                               // GM/(rc²) a partir del cual un par lleva la corrección 1PN
  const ETA = 0.02;                                  // fracción del tiempo característico por paso
  const PRESUPUESTO_MS = 12;                         // tiempo de cálculo por fotograma

  // tipos de cuerpo con valores típicos. M en M☉ (o M⊕ si cat es planeta o luna); R en R☉, km o R⊕
  const TIPOS = {
    agujero: {nom: "Agujero negro estelar", cat: "compacto", M: 10, chorros: true, mdot: 1e-8,
      nota: "Radio de Schwarzschild 2GM/c²; disco desde la órbita circular estable más interna (6GM/c², sin rotación)."},
    agujero_sm: {nom: "Agujero negro supermasivo", cat: "compacto", M: 4.3e6, chorros: false, mdot: 1e-6,
      nota: "Como Sgr A*: 4,3 millones de M☉."},
    neutrones: {nom: "Estrella de neutrones", cat: "compacto", M: 1.4, Rkm: 12, T: 1e6, chorros: false, mdot: 1e-8,
      nota: "Radio típico 10-13 km; masa entre 1,2 y 2,1 M☉."},
    enana_blanca: {nom: "Enana blanca", cat: "compacto", M: 0.6, Rkm: 8700, T: 15000, chorros: false, mdot: 1e-9,
      nota: "Radio del orden del de la Tierra; masa máxima 1,4 M☉ (Chandrasekhar)."},
    estrella_O: {nom: "Estrella O (secuencia principal)", cat: "estrella", M: 30, R: 10, T: 38000},
    estrella_B: {nom: "Estrella B (secuencia principal)", cat: "estrella", M: 6, R: 3.5, T: 18000},
    estrella_A: {nom: "Estrella A (secuencia principal)", cat: "estrella", M: 2, R: 1.8, T: 8800},
    estrella_F: {nom: "Estrella F (secuencia principal)", cat: "estrella", M: 1.3, R: 1.3, T: 6600},
    estrella_G: {nom: "Estrella G (secuencia principal, como el Sol)", cat: "estrella", M: 1, R: 1, T: 5772},
    estrella_K: {nom: "Estrella K (secuencia principal)", cat: "estrella", M: 0.7, R: 0.72, T: 4500},
    estrella_M: {nom: "Enana roja M (secuencia principal)", cat: "estrella", M: 0.3, R: 0.32, T: 3400},
    gigante_roja: {nom: "Gigante roja", cat: "estrella", M: 1.2, R: 40, T: 4000, nota: "Radio típico 10-100 R☉."},
    supergigante_azul: {nom: "Supergigante azul", cat: "estrella", M: 20, R: 30, T: 22000},
    supergigante_roja: {nom: "Supergigante roja", cat: "estrella", M: 15, R: 700, T: 3600, nota: "Como Betelgeuse (unas 700 R☉)."},
    rocoso: {nom: "Planeta rocoso (como la Tierra)", cat: "planeta", M: 1, R: 1, col: "#58a6ff"},
    supertierra: {nom: "Supertierra", cat: "planeta", M: 5, R: 1.6, col: "#4cc38a"},
    neptuno: {nom: "Planeta tipo Neptuno", cat: "planeta", M: 17.1, R: 3.88, col: "#5fd3d3"},
    jupiter: {nom: "Planeta gigante (como Júpiter)", cat: "planeta", M: 317.8, R: 11.21, col: "#f0a35a"},
    luna: {nom: "Luna (como la de la Tierra)", cat: "luna", M: 0.0123, R: 0.2727, col: "#b8bccb"},
    luna_grande: {nom: "Luna grande (como Ganímedes)", cat: "luna", M: 0.0248, R: 0.413, col: "#c9b38a"}};
  const CORTO = {agujero: "agujero negro", agujero_sm: "agujero negro", neutrones: "estrella de neutrones", enana_blanca: "enana blanca",
    estrella_O: "estrella", estrella_B: "estrella", estrella_A: "estrella", estrella_F: "estrella", estrella_G: "estrella",
    estrella_K: "estrella", estrella_M: "enana roja", gigante_roja: "gigante roja", supergigante_azul: "supergigante azul",
    supergigante_roja: "supergigante roja", rocoso: "planeta", supertierra: "planeta", neptuno: "planeta", jupiter: "planeta",
    luna: "luna", luna_grande: "luna"};
  const esPl = t => TIPOS[t].cat === "planeta" || TIPOS[t].cat === "luna";
  const esComp = t => TIPOS[t].cat === "compacto";
  const esAg = t => t === "agujero" || t === "agujero_sm";
  const esCompEstr = t => esAg(t) || t === "neutrones";      // fuentes de ondas gravitatorias apreciables (2,5PN)

  // ------------------------------------------------------------ definición del sistema
  // cuerpo: {nombre, tipo, M (M☉), R (ua), T, padre (índice, −1 = centro de masas de los anteriores), a (ua), e, i, W, w, M0 (°),
  //          disco ("auto" | "si" | "no"), chorros, mdot (M☉/año)}
  function radioSchw(M) { return 2 * G * M / (C * C); }
  function nuevoCuerpo(tipo, nombre) {
    const T = TIPOS[tipo];
    const c = {nombre, tipo, M: 0, R: 0, T: T.T || 0, padre: 0, a: 1, e: 0, i: 0, W: 0, w: 0, M0: 0};
    fijarFisica(c, tipo);
    return c;
  }
  function fijarFisica(c, tipo) {
    const T = TIPOS[tipo];
    c.tipo = tipo;
    c.M = esPl(tipo) ? T.M * MTIE : T.M;
    c.R = esAg(tipo) ? radioSchw(c.M) : T.Rkm ? T.Rkm * KM : esPl(tipo) ? T.R * RTIE : T.R * RSOL;
    c.T = T.T || 0;
    if (esComp(tipo)) { c.disco = "auto"; c.chorros = !!T.chorros; c.mdot = T.mdot; }
    else { delete c.disco; delete c.chorros; delete c.mdot; }
  }
  const fEgg = q => { const q3 = Math.cbrt(q), q23 = q3 * q3; return 0.49 * q23 / (0.6 * q23 + Math.log(1 + q3)); };  // Eggleton (1983)
  const periodo = (a, Mt) => DOSPI * Math.sqrt(a * a * a / (G * Mt));
  const semieje = (P, Mt) => Math.cbrt(G * Mt * P * P / (DOSPI * DOSPI));
  const lum = c => c.T ? (c.R / RSOL) ** 2 * (c.T / 5772) ** 4 : 0;

  // plantillas: listas de cuerpos; las distancias se calculan aquí con las fórmulas de arriba
  function plantilla(id) {
    const L = [];
    const add = (tipo, nombre, o) => { const c = nuevoCuerpo(tipo, nombre); Object.assign(c, o || {}); L.push(c); return c; };
    let titulo = "", texto = "", vel = null;
    if (id === "planetas") {
      titulo = "Estrella con planetas y lunas";
      texto = "Una estrella como el Sol con un planeta como la Tierra y su luna, y un gigante como Júpiter con tres lunas galileanas (Ío, Europa y Ganímedes, en resonancia 4:2:1).";
      add("estrella_G", "Sol");
      add("rocoso", "Tierra", {padre: 0, a: 1, M0: 0});
      add("luna", "Luna", {padre: 1, a: 384400 * KM, i: 5.1});
      add("jupiter", "Júpiter", {padre: 0, a: 5.20, e: 0.048, i: 1.3, M0: 120});
      add("luna", "Ío", {padre: 3, a: 421700 * KM, M: 0.015 * MTIE, R: 0.286 * RTIE, M0: 0});
      add("luna", "Europa", {padre: 3, a: 671034 * KM, M: 0.008 * MTIE, R: 0.245 * RTIE, M0: 90});
      add("luna_grande", "Ganímedes", {padre: 3, a: 1070412 * KM, M0: 200});
    } else if (id === "cygx1") {
      titulo = "Rayos X con agujero negro (tipo Cyg X-1)";
      texto = "Agujero negro de 21 M☉ y supergigante O de 40 M☉ y 22 R☉ con P = 5,6 días (Miller-Jones et al. 2021). La supergigante llena el 96 % de su lóbulo de Roche y acreta sobre todo del viento focalizado; por eso el disco está forzado («Disco: siempre»).";
      const bh = add("agujero", "Cyg X-1", {M: 21}); bh.R = radioSchw(21); bh.disco = "si"; bh.chorros = true;
      add("supergigante_azul", "HDE 226868", {padre: 0, M: 40, R: 22 * RSOL, T: 31000, a: semieje(5.6, 61), i: 27});
    } else if (id === "scox1") {
      titulo = "Rayos X con estrella de neutrones (tipo Sco X-1)";
      texto = "Estrella de neutrones de 1,4 M☉ y enana K de 0,42 M☉ con P = 18,9 horas; la compañera llena su lóbulo de Roche y alimenta el disco por L1.";
      const ns = add("neutrones", "Sco X-1"); ns.chorros = true;
      const a = semieje(0.787, 1.82);
      add("estrella_K", "compañera", {padre: 0, M: 0.42, R: 1.005 * fEgg(0.42 / 1.4) * a, T: 4200, a, i: 44});
    } else if (id === "cv") {
      titulo = "Variable cataclísmica (enana blanca)";
      texto = "Enana blanca de 0,8 M☉ y enana roja de 0,2 M☉ con P = 3 horas, que llena su lóbulo de Roche: transferencia por L1, disco con mancha brillante (el origen de las jorobas orbitales de estas binarias).";
      add("enana_blanca", "enana blanca", {M: 0.8, R: 7000 * KM});
      const a = semieje(3 / 24, 1.0);
      add("estrella_M", "secundaria", {padre: 0, M: 0.2, R: 1.005 * fEgg(0.25) * a, T: 3100, a, i: 60});
    } else if (id === "circumbinario") {
      titulo = "Planeta circumbinario (tipo Kepler-16)";
      texto = "Binaria de una enana K (0,69 M☉) y una enana M (0,20 M☉) con P = 41 días y e = 0,16, y un planeta de la masa de Saturno a 0,70 ua del centro de masas (Doyle et al. 2011).";
      add("estrella_K", "Kepler-16 A", {M: 0.69, R: 0.65 * RSOL, T: 4450});
      add("estrella_M", "Kepler-16 B", {padre: 0, M: 0.20, R: 0.23 * RSOL, T: 3300, a: semieje(41.08, 0.89), e: 0.159, w: 263});
      add("jupiter", "Kepler-16 b", {padre: -1, M: 105.8 * MTIE, R: 8.45 * RTIE, a: 0.7048, e: 0.007, i: 0.3, M0: 60});
    } else if (id === "pulsar") {
      titulo = "Púlsar con planetas (tipo PSR B1257+12)";
      texto = "Los primeros exoplanetas descubiertos (Wolszczan y Frail 1992): tres planetas alrededor de un púlsar de milisegundos, con masas de 0,02, 4,3 y 3,9 M⊕.";
      add("neutrones", "PSR B1257+12");
      add("rocoso", "A", {padre: 0, M: 0.020 * MTIE, R: 0.3 * RTIE, a: 0.19});
      add("supertierra", "B", {padre: 0, M: 4.3 * MTIE, a: 0.36, e: 0.019, M0: 100});
      add("supertierra", "C", {padre: 0, M: 3.9 * MTIE, a: 0.46, e: 0.025, M0: 230});
    } else if (id === "sgra") {
      titulo = "Sgr A* con estrellas S";
      texto = "Sgr A* (4,3 millones de M☉) con S2, S38 y S55 (elementos de Gillessen et al. 2017, con R0 = 8,3 kpc). Con la relatividad automática se incluye el término 1PN: la precesión de Schwarzschild de S2 es de unos 12′ por órbita (medida por GRAVITY en 2020).";
      const bh = add("agujero_sm", "Sgr A*"); bh.disco = "no";
      const ua = s => s * 8300 * 206264.806 / 206264.806;   // 1″ a 8,3 kpc = 8300 ua
      add("estrella_B", "S2", {padre: 0, M: 13, R: 6 * RSOL, T: 28000, a: ua(0.1255), e: 0.8839, i: 134.18, W: 226.94, w: 65.51, M0: 330});
      add("estrella_B", "S38", {padre: 0, M: 8, R: 4 * RSOL, T: 22000, a: ua(0.1416), e: 0.8201, i: 171.1, W: 101.06, w: 17.99, M0: 90});
      add("estrella_B", "S55", {padre: 0, M: 8, R: 4 * RSOL, T: 22000, a: ua(0.1078), e: 0.7209, i: 150.1, W: 325.5, w: 331.5, M0: 200});
    } else if (id === "tde") {
      titulo = "Disrupción de marea por un agujero negro";
      texto = "Una estrella como el Sol en una órbita casi parabólica (a = 250 ua, e = 0,999) alrededor de un agujero negro de 10⁶ M☉, como en las disrupciones observadas. Su pericentro (0,25 ua) queda dentro del radio de marea R★(M/M★)^⅓ ≈ 0,47 ua: la marea la deshace al pasar. La energía específica de los restos se reparte en ε₀ ± GM·R★/r_t² (Rees 1988); como |ε₀| es mucho menor que esa dispersión, cerca de la mitad de los restos queda ligada (elipses discontinuas azules, vuelven al agujero y forman el disco) y la otra mitad escapa en hipérbolas (discontinuas anaranjadas; la parabólica, ε = 0, en blanco).";
      const bh = add("agujero_sm", "agujero negro", {M: 1e6}); bh.R = radioSchw(1e6); bh.disco = "no";
      add("estrella_G", "estrella", {padre: 0, a: 250, e: 0.999, i: 30, M0: 358});
    } else if (id === "solar") {
      titulo = "Sistema solar (J2000)";
      texto = "El Sol y los ocho planetas con los elementos medios de Standish (JPL) en la época J2000, en el sistema de la eclíptica, los mismos que usa el programa de órbitas del sistema solar (comun_sistema_solar.py). La «Tierra» es el baricentro Tierra-Luna, con la masa de ambas. Masas de las efemérides DE440. La integración de N cuerpos incluye las perturbaciones mutuas, pero en escalas de años son muy pequeñas: en el espacio de fases cada planeta recorre una curva cerrada casi exacta. La corrección 1PN no se aplica (GM/(rc²) ≈ 2,6·10⁻⁸ para Mercurio, por debajo del umbral de 10⁻⁵), de modo que el avance relativista de su perihelio, 43″ por siglo, no está incluido.";
      add("estrella_G", "Sol", {M: 1, R: RSOL, T: 5772});
      // a (ua), e, i (°), L (°), ϖ (°), Ω (°): Standish (1992), J2000; masa en M⊕; radio ecuatorial en km
      const PL = [["Mercurio", "rocoso", 0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593, 0.05527, 2440.5],
        ["Venus", "rocoso", 0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 0.81500, 6051.8],
        ["Tierra", "rocoso", 1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0, 1.01230, 6378.1],
        ["Marte", "rocoso", 1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.10745, 3396.2],
        ["Júpiter", "jupiter", 5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 317.828, 71492],
        ["Saturno", "jupiter", 9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, 95.161, 60268],
        ["Urano", "neptuno", 19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503, 14.536, 25559],
        ["Neptuno", "neptuno", 30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 17.147, 24764]];
      for (const [n, t, a, ex, inc, Lm, vp, Om, m, rkm] of PL)
        add(t, n, {padre: 0, a, e: ex, i: inc, W: Om, w: vp - Om, M0: Lm - vp, M: m * MTIE, R: rkm * KM});
      vel = 365.25;
    } else if (id === "precesion") {
      titulo = "Precesión relativista cerca de Sgr A*";
      texto = "Una estrella B de 8 M☉ en una órbita de a = 100 ua y e = 0,9 alrededor de Sgr A* (pericentro a 10 ua, unos 120 radios de Schwarzschild; v/c = 0,07 en el pericentro). El término 1PN hace girar el pericentro Δω = 6πGM/[c²a(1 − e²)] ≈ 2,4° por órbita (P = 176 días): la estela dibuja una roseta. Para comparar, en S2 (a ≈ 1000 ua, e = 0,88) son 12′ por órbita. Para ver el efecto, desactiva la relatividad en «Física»: la órbita se cierra.";
      const bh = add("agujero_sm", "Sgr A*"); bh.disco = "no";
      add("estrella_B", "estrella B", {padre: 0, M: 8, R: 4 * RSOL, T: 22000, a: 100, e: 0.9, i: 0, w: 0, M0: 180});
      vel = periodo(100, 4.3e6) / 1.5;
    } else if (id === "gw150914") {
      titulo = "Fusión de dos agujeros negros (tipo GW150914)";
      const M = 65, a = 20 * G * M / (C * C);
      texto = `Agujeros negros de 36 y 29 M☉ sin espín, en órbita circular a 20 GM/c² (${sig(a / KM, 3)} km; P = ${sig(periodo(a, M) * 86400, 2)} s). La reacción de radiación 2,5PN los acerca en unos ${sig((5 / 256) * C ** 5 * a ** 4 / (G ** 3 * 36 * 29 * M) * 86400, 2)} s (Peters 1964); al llegar a 6 GM/c² se pasa al modelo del simulador de ondas gravitatorias: agujero final de ~62 M☉ con espín ~0,69 y ~3 M☉c² radiadas (lo medido en GW150914: 62 ± 4 M☉, 0,67 ± 0,07 y 3,0 ± 0,5 M☉c²). Una descripción 1PN + 2,5PN de dos cuerpos es solo cualitativa a estas distancias (faltan los términos 2PN, 3PN y 3,5PN): la forma de onda y la fase exactas están en el simulador de ondas gravitatorias.`;
      const A = add("agujero", "BH 36 M☉", {M: 36}); A.R = radioSchw(36); A.disco = "no"; A.chorros = false;
      const B = add("agujero", "BH 29 M☉", {padre: 0, M: 29, a}); B.R = radioSchw(29); B.disco = "no"; B.chorros = false;
      vel = periodo(a, M) / 1.2;
    } else if (id === "agn") {
      titulo = "Gigante roja que cruza el disco de un núcleo activo";
      texto = "Agujero negro de 10⁶ M☉ con un disco de acreción (Ṁ = 0,5 Ṁ de Eddington, α = 0,02, hasta 2·10⁴ GM/c² ≈ 200 ua) y una gigante roja de 1 M☉ y 100 R☉ en una órbita de a = 150 ua, e = 0,3 e i = 40° respecto al disco (pericentro 105 ua: fuera de su límite de llenado del lóbulo de Roche, ~95 ua, y del radio de marea, 46 ua). En cada cruce del plano del disco barre ~0,01 M☉ de gas (Σ ≈ 1,4·10⁵ g/cm²) a ~2100 km/s: el semieje osculador disminuye ~1,1 % por órbita (de 148 a 120 ua en 20 órbitas), la excentricidad pasa de 0,29 a 0,15 y la inclinación respecto al disco de 39° a 24° (el disco tiende a capturar la órbita y a circularizarla). La energía disipada en el primer choque ya es unas 10 veces la de ligadura de la estrella: una gigante real perdería la envoltura (Armitage et al. 1996; Kieffer y Bogdanović 2016); aquí se conservan su masa y su radio. Con Ṁ = 0,1 Ṁ de Eddington y α = 0,1 el semieje solo baja ~0,13 % por órbita. Modelo impulsivo de orden de magnitud: la Σ es la de Shakura y Sunyaev con presión del gas, y a estas distancias un disco real sería autogravitante (Q de Toomre < 1). Los chorros son esquemáticos (longitud 1,5 radios del disco).";
      const bh = add("agujero_sm", "agujero negro", {M: 1e6}); bh.R = radioSchw(1e6); bh.disco = "si"; bh.mdot = 1.1e-2; bh.alfa = 0.02; bh.rdisco = 2e4; bh.chorros = true;
      add("gigante_roja", "gigante roja", {padre: 0, M: 1, R: 100 * RSOL, T: 4000, a: 150, e: 0.3, i: 40, w: 30, M0: 180});
      vel = periodo(150, 1e6) / 2.5;
    } else if (id === "triple") {
      titulo = "Sistema triple jerárquico";
      texto = "Una binaria cerrada de dos estrellas G (P = 10 días) y una enana K que gira alrededor de las dos a 20 ua, con una inclinación mutua de 60°: suficiente para los ciclos de von Zeipel-Kozai-Lidov de la binaria interior, aunque su escala de tiempo (miles de años) es larga para verla aquí.";
      add("estrella_G", "A");
      add("estrella_G", "B", {padre: 0, M: 0.9, R: 0.9 * RSOL, T: 5400, a: semieje(10, 1.9), e: 0.05});
      add("estrella_K", "C", {padre: -1, a: 20, e: 0.2, i: 60});
    }
    return {titulo, texto, cuerpos: L, vel};
  }
  const PLANTILLAS = [["solar", "Sistema solar"], ["planetas", "Estrella con planetas y lunas"], ["cygx1", "Rayos X con agujero negro"], ["scox1", "Rayos X con estrella de neutrones"],
    ["cv", "Variable cataclísmica"], ["circumbinario", "Planeta circumbinario"], ["pulsar", "Púlsar con planetas"],
    ["sgra", "Sgr A* y estrellas S"], ["tde", "Disrupción de marea"], ["triple", "Triple jerárquico"],
    ["precesion", "Precesión relativista"], ["gw150914", "Fusión de agujeros negros"], ["agn", "Gigante y disco de núcleo activo"]];

  // ------------------------------------------------------------ estado
  const D = {titulo: "", texto: "", cuerpos: [], plantilla: null};        // definición
  const Z = {n: 0, m: null, R: null, X: null, V: null, A: null, J: null, idx: [], t: 0, E0: 0, pasos: 0, h: 0,
    limitado: false, sucesos: [], avisos: [], marcas: new Set(), ligado: [], discos: new Map(),
    Prad: 0, Erad: 0, Edrag: 0, tipoF: {}, lado: {}, arr: {}};  // estado de la integración
  const U = {sel: 0, centro: -1, curva: 1, ext: 1, buf: [], estelas: [], estN: 0};
  const g = new THREE.Group();
  let puntos = null, mallas = [], etq = [], lineas = [], anillos = [];
  // anillo de fotones de un agujero negro (sombra de radio √27 GM/c² ≈ 2,6 R_s), para que se vea sobre el fondo negro
  const TEX_ANILLO = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256; const x = cv.getContext("2d");
    const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.70, "rgba(0,0,0,0)"); gr.addColorStop(0.77, "rgba(255,190,110,0.95)");
    gr.addColorStop(0.84, "rgba(255,140,60,0.35)"); gr.addColorStop(1, "rgba(255,120,40,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(cv);
  })();
  const v3 = new THREE.Vector3(), v3b = new THREE.Vector3(), v3c = new THREE.Vector3();

  // ------------------------------------------------------------ elementos ↔ estado (coordenadas de la simulación: z normal al plano de referencia)
  function estadoDesdeElementos(c, mu, out) {
    const a = c.a, e = Math.min(Math.max(c.e, 0), 0.999), inc = c.i * GR, W = c.W * GR, w = c.w * GR;
    const E = kepler(c.M0 * GR, e), cE = Math.cos(E), sE = Math.sin(E), sq = Math.sqrt(1 - e * e);
    const n = Math.sqrt(mu / (a * a * a)), den = 1 - e * cE;
    const xp = a * (cE - e), yp = a * sq * sE, vxp = -n * a * sE / den, vyp = n * a * sq * cE / den;
    const cW = Math.cos(W), sW = Math.sin(W), ci = Math.cos(inc), si = Math.sin(inc), cw = Math.cos(w), sw = Math.sin(w);
    const P = [cW * cw - sW * sw * ci, sW * cw + cW * sw * ci, sw * si];
    const Q = [-cW * sw - sW * cw * ci, -sW * sw + cW * cw * ci, cw * si];
    for (let k = 0; k < 3; k++) { out[k] = xp * P[k] + yp * Q[k]; out[3 + k] = vxp * P[k] + vyp * Q[k]; }
    return out;
  }
  function elementosDesdeEstado(r, v, mu) {
    const rn = Math.hypot(r[0], r[1], r[2]), v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    const h = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]], hn = Math.hypot(h[0], h[1], h[2]);
    const en = v2 / 2 - mu / rn, a = -mu / (2 * en);
    const ev = [(v[1] * h[2] - v[2] * h[1]) / mu - r[0] / rn, (v[2] * h[0] - v[0] * h[2]) / mu - r[1] / rn, (v[0] * h[1] - v[1] * h[0]) / mu - r[2] / rn];
    return {a, e: Math.hypot(ev[0], ev[1], ev[2]), i: Math.acos(Math.min(1, Math.max(-1, h[2] / (hn || 1)))), en, h, ev};
  }

  // ------------------------------------------------------------ condiciones iniciales
  function masaDe(lista) { return lista.reduce((s, c) => s + c.M, 0); }
  function centroMasas(k, X, V, m) {            // de los cuerpos 0..k−1
    const r = [0, 0, 0, 0, 0, 0]; let M = 0;
    for (let j = 0; j < k; j++) { M += m[j]; for (let d = 0; d < 3; d++) { r[d] += m[j] * X[3 * j + d]; r[3 + d] += m[j] * V[3 * j + d]; } }
    for (let d = 0; d < 6; d++) r[d] /= M || 1;
    return {r, M};
  }
  function reiniciar() {
    const L = D.cuerpos, n = L.length;
    Z.n = n; Z.m = new Float64Array(n); Z.R = new Float64Array(n); Z.X = new Float64Array(3 * n); Z.V = new Float64Array(3 * n);
    Z.A = new Float64Array(3 * n); Z.J = new Float64Array(3 * n); Z.idx = L.map((_, k) => k);
    U.restos = null; U.epsRef = {};
    Z.t = 0; Z.pasos = 0; Z.sucesos = []; Z.marcas = new Set(); Z.discos = new Map(); Z.limitado = false;
    Z.Prad = 0; Z.Erad = 0; Z.Edrag = 0; Z.hayPN = false; Z.tipoF = {}; Z.lado = {}; Z.arr = {}; U.ring = null; Z.lento = 0;
    const s = [0, 0, 0, 0, 0, 0];
    L.forEach((c, k) => {
      Z.m[k] = c.M; Z.R[k] = c.R;
      if (k === 0) return;
      let base, Mp;
      if (c.padre < 0 || c.padre >= k) { const cm = centroMasas(k, Z.X, Z.V, Z.m); base = cm.r; Mp = cm.M; }
      else { const p = c.padre; base = [Z.X[3 * p], Z.X[3 * p + 1], Z.X[3 * p + 2], Z.V[3 * p], Z.V[3 * p + 1], Z.V[3 * p + 2]]; Mp = Z.m[p]; }
      estadoDesdeElementos(c, G * (Mp + c.M), s);
      // órbita casi circular con la corrección 1PN (en coordenadas armónicas ω² ≈ (GM/r³)[1 − (3 − η)GM/(rc²)])
      // (con la velocidad newtoniana la órbita saldría excéntrica y más abierta)
      if (D.relat !== false && c.e < 0.05) {
        const eps = G * (Mp + c.M) / (Math.hypot(s[0], s[1], s[2]) * C * C), eta = Mp * c.M / (Mp + c.M) ** 2;
        // equilibrio radial exacto con la aceleración 1PN de pn() para ṙ = 0: v²r/GM = [1 − (4 + 2η)ε] / [1 − (1 + 3η)ε]
        if (eps > EPS_PN) { const f = Math.sqrt(Math.max((1 - (4 + 2 * eta) * eps) / (1 - (1 + 3 * eta) * eps), 0.1)); s[3] *= f; s[4] *= f; s[5] *= f; }
      }
      for (let d = 0; d < 3; d++) { Z.X[3 * k + d] = base[d] + s[d]; Z.V[3 * k + d] = base[3 + d] + s[3 + d]; }
    });
    // al sistema del centro de masas
    const cm = centroMasas(n, Z.X, Z.V, Z.m);
    for (let k = 0; k < n; k++) for (let d = 0; d < 3; d++) { Z.X[3 * k + d] -= cm.r[d]; Z.V[3 * k + d] -= cm.r[3 + d]; }
    aceleraciones(Z.X, Z.V, Z.A, Z.J);
    Z.E0 = energia();
    Z.ligado = L.map(() => true);
    S.t = 0; U.buf = []; U.estN = 0;
    Z.avisos = avisosIniciales();
    construirEscena();
    ficha(); lista();
  }

  // ------------------------------------------------------------ integrador de Hermite (paso común)
  function aceleraciones(X, V, A, J) {
    const n = Z.n, m = Z.m;
    A.fill(0); J.fill(0);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = X[3 * j] - X[3 * i], dy = X[3 * j + 1] - X[3 * i + 1], dz = X[3 * j + 2] - X[3 * i + 2];
      const dvx = V[3 * j] - V[3 * i], dvy = V[3 * j + 1] - V[3 * i + 1], dvz = V[3 * j + 2] - V[3 * i + 2];
      const r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2), r3 = r2 * r, rv = (dx * dvx + dy * dvy + dz * dvz) / r2;
      const fi = G * m[j] / r3, fj = G * m[i] / r3;
      const jx = dvx - 3 * rv * dx, jy = dvy - 3 * rv * dy, jz = dvz - 3 * rv * dz;
      A[3 * i] += fi * dx; A[3 * i + 1] += fi * dy; A[3 * i + 2] += fi * dz;
      A[3 * j] -= fj * dx; A[3 * j + 1] -= fj * dy; A[3 * j + 2] -= fj * dz;
      J[3 * i] += fi * jx; J[3 * i + 1] += fi * jy; J[3 * i + 2] += fi * jz;
      J[3 * j] -= fj * jx; J[3 * j + 1] -= fj * jy; J[3 * j + 2] -= fj * jz;
    }
    Z.Prad = 0;
    if (D.relat !== false) pn(X, V, A);
  }
  // Correcciones post-newtonianas por pares (aceleración relativa de dos cuerpos en coordenadas armónicas,
  // Blanchet 2014, Living Rev. Relativ. 17, 2, ec. 219): 1PN si GM/(rc²) > EPS_PN; 2,5PN (reacción de radiación)
  // si además los dos son agujeros negros o estrellas de neutrones. Comprobado: los promedios orbitales de da/dt y de/dt
  // coinciden con los de Peters (1964) con error < 10⁻⁴ (e = 0 y e = 0,5). Se tratan como perturbación: no entran en el «jerk».
  function pn(X, V, A) {
    const n = Z.n, m = Z.m, c2 = C * C, c5 = c2 * c2 * C;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const M = m[i] + m[j]; if (M <= 0) continue;
      const nx0 = X[3 * i] - X[3 * j], ny0 = X[3 * i + 1] - X[3 * j + 1], nz0 = X[3 * i + 2] - X[3 * j + 2];
      const r = Math.hypot(nx0, ny0, nz0), GMr = G * M / r;
      if (GMr / c2 < EPS_PN) continue;
      Z.hayPN = true;
      const nx = nx0 / r, ny = ny0 / r, nz = nz0 / r;
      const vx = V[3 * i] - V[3 * j], vy = V[3 * i + 1] - V[3 * j + 1], vz = V[3 * i + 2] - V[3 * j + 2];
      const v2 = vx * vx + vy * vy + vz * vz, rd = nx * vx + ny * vy + nz * vz, eta = m[i] * m[j] / (M * M);
      let Ac = (-1.5 * eta * rd * rd + (1 + 3 * eta) * v2 - (4 + 2 * eta) * GMr) / c2;
      let Bc = (-(4 - 2 * eta) * rd) / c2;
      const comp = esCompEstr(tipoK(i)) && esCompEstr(tipoK(j));
      let A25 = 0, B25 = 0;
      if (comp) {
        A25 = 1.6 * eta * GMr * rd * (-(17 / 3) * GMr - 3 * v2) / c5;
        B25 = 1.6 * eta * GMr * (3 * GMr + v2) / c5;
      }
      const f = -GMr / r;
      const ax = f * ((Ac + A25) * nx + (Bc + B25) * vx), ay = f * ((Ac + A25) * ny + (Bc + B25) * vy), az = f * ((Ac + A25) * nz + (Bc + B25) * vz);
      const wi = m[j] / M, wj = m[i] / M;
      A[3 * i] += wi * ax; A[3 * i + 1] += wi * ay; A[3 * i + 2] += wi * az;
      A[3 * j] -= wj * ax; A[3 * j + 1] -= wj * ay; A[3 * j + 2] -= wj * az;
      if (comp) {     // potencia de la reacción de radiación: μ a₂,₅·v (negativa)
        const mu = m[i] * m[j] / M;
        Z.Prad += mu * f * (A25 * rd + B25 * v2);
      }
    }
  }
  function energiaPN() {     // energía 1PN de los pares con corrección (Blanchet 2014, ec. 233)
    const n = Z.n, X = Z.X, V = Z.V, m = Z.m, c2 = C * C;
    let E = 0;
    if (D.relat === false) return 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const M = m[i] + m[j]; if (M <= 0) continue;
      const dx = X[3 * i] - X[3 * j], dy = X[3 * i + 1] - X[3 * j + 1], dz = X[3 * i + 2] - X[3 * j + 2], r = Math.hypot(dx, dy, dz), GMr = G * M / r;
      if (GMr / c2 < EPS_PN) continue;
      const vx = V[3 * i] - V[3 * j], vy = V[3 * i + 1] - V[3 * j + 1], vz = V[3 * i + 2] - V[3 * j + 2], v2 = vx * vx + vy * vy + vz * vz;
      const rd = (dx * vx + dy * vy + dz * vz) / r, eta = m[i] * m[j] / (M * M), mu = eta * M;
      E += mu * ((3 / 8) * (1 - 3 * eta) * v2 * v2 + 0.5 * GMr * ((3 + eta) * v2 + eta * rd * rd + GMr)) / c2;
    }
    return E;
  }
  function pasoCritico() {     // η · mín(tiempo de caída libre, tiempo de cruce) entre pares
    const n = Z.n, X = Z.X, V = Z.V, m = Z.m;
    let t = Infinity;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = X[3 * j] - X[3 * i], dy = X[3 * j + 1] - X[3 * i + 1], dz = X[3 * j + 2] - X[3 * i + 2];
      const dvx = V[3 * j] - V[3 * i], dvy = V[3 * j + 1] - V[3 * i + 1], dvz = V[3 * j + 2] - V[3 * i + 2];
      const r2 = dx * dx + dy * dy + dz * dz, v2 = dvx * dvx + dvy * dvy + dvz * dvz;
      const mu = G * (m[i] + m[j]);
      if (mu > 0) t = Math.min(t, Math.sqrt(r2 * Math.sqrt(r2) / mu));
      if (v2 > 0) t = Math.min(t, Math.sqrt(r2 / v2));
    }
    return ETA * t;
  }
  let Xp, Vp, A1, J1;
  function paso(h) {
    const n = Z.n, X = Z.X, V = Z.V, A = Z.A, J = Z.J;
    if (!Xp || Xp.length !== 3 * n) { Xp = new Float64Array(3 * n); Vp = new Float64Array(3 * n); A1 = new Float64Array(3 * n); J1 = new Float64Array(3 * n); }
    const h2 = h * h / 2, h3 = h * h * h / 6;
    for (let k = 0; k < 3 * n; k++) { Xp[k] = X[k] + V[k] * h + A[k] * h2 + J[k] * h3; Vp[k] = V[k] + A[k] * h + J[k] * h2; }
    const P0 = Z.Prad || 0;
    aceleraciones(Xp, Vp, A1, J1);
    const h12 = h * h / 12;
    for (let k = 0; k < 3 * n; k++) {
      const v1 = V[k] + (A[k] + A1[k]) * h / 2 + (J[k] - J1[k]) * h12;
      X[k] = X[k] + (V[k] + v1) * h / 2 + (A[k] - A1[k]) * h12;
      V[k] = v1;
    }
    aceleraciones(X, V, A, J);
    Z.Erad -= h * (P0 + Z.Prad) / 2;
    Z.t += h; Z.pasos++; Z.h = h;
  }
  function energia() {
    const n = Z.n, X = Z.X, V = Z.V, m = Z.m;
    let E = 0;
    for (let i = 0; i < n; i++) {
      E += 0.5 * m[i] * (V[3 * i] ** 2 + V[3 * i + 1] ** 2 + V[3 * i + 2] ** 2);
      for (let j = i + 1; j < n; j++) E -= G * m[i] * m[j] / Math.hypot(X[3 * j] - X[3 * i], X[3 * j + 1] - X[3 * i + 1], X[3 * j + 2] - X[3 * i + 2]);
    }
    return E + energiaPN() + (Z.Erad || 0) + (Z.Edrag || 0);     // más lo radiado y lo disipado: debe conservarse
  }
  // Estelas: se registran dentro de la integración, cada P/64 de tiempo simulado de cada cuerpo (P: periodo
  // orbital respecto a su cuerpo central), y no una vez por fotograma: a velocidad alta, un registro por
  // fotograma separaba los puntos más de un octavo de vuelta y las órbitas salían como polígonos.
  const MAX_EST = 16000;
  function pasosEstela() {
    const n = Z.n, dts = new Float64Array(n).fill(Infinity), refl = new Float64Array(n).fill(Infinity), r = [0, 0, 0];
    for (let k = 1; k < n; k++) {
      const c = D.cuerpos[Z.idx[k]];
      let pk = c.padre >= 0 && c.padre < n ? Z.idx.indexOf(c.padre) : -1;
      if (pk < 0) {       // el más cercano de los más masivos
        let dm = Infinity; for (let i = 0; i < n; i++) if (i !== k && Z.m[i] >= Z.m[k]) { const d = Math.hypot(Z.X[3 * i] - Z.X[3 * k], Z.X[3 * i + 1] - Z.X[3 * k + 1], Z.X[3 * i + 2] - Z.X[3 * k + 2]); if (d < dm) { dm = d; pk = i; } }
      }
      if (pk < 0) continue;
      const mu = G * (Z.m[k] + Z.m[pk]);
      for (let d = 0; d < 3; d++) r[d] = Z.X[3 * k + d] - Z.X[3 * pk + d];
      const rr = Math.hypot(r[0], r[1], r[2]), v2 = (Z.V[3 * k] - Z.V[3 * pk]) ** 2 + (Z.V[3 * k + 1] - Z.V[3 * pk + 1]) ** 2 + (Z.V[3 * k + 2] - Z.V[3 * pk + 2]) ** 2;
      const a = 1 / (2 / rr - v2 / mu);
      const P = a > 0 ? DOSPI * Math.sqrt(a ** 3 / mu) : DOSPI * Math.sqrt(rr ** 3 / mu);
      dts[k] = P / 64;
      if (Z.m[k] > 1e-3 * Z.m[pk]) refl[pk] = Math.min(refl[pk], P / 64);   // el reflejo del cuerpo central
    }
    for (let k = 0; k < n; k++) if (!isFinite(dts[k])) dts[k] = refl[k];    // sin órbita propia: el periodo de su compañero
    // con la vista centrada en un cuerpo, el movimiento relativo incluye el suyo: se muestrea con el menor paso
    const c = U.centro;
    if (c >= 0 && c < n && isFinite(dts[c])) for (let k = 0; k < n; k++) dts[k] = Math.min(dts[k], dts[c]);
    let mn = Infinity; for (let k = 0; k < n; k++) if (isFinite(dts[k])) mn = Math.min(mn, dts[k]);
    for (let k = 0; k < n; k++) if (!isFinite(dts[k])) dts[k] = isFinite(mn) ? mn : 1;
    return dts;
  }
  const pE = [0, 0, 0], cE = [0, 0, 0];
  function registrarEstelas(forzar) {
    const n = Z.n;
    if (!U.estelas || U.estelas.length !== n) return;
    if (!U.dtEst || U.dtEst.length !== n) { U.dtEst = pasosEstela(); U.tEst = new Float64Array(n).fill(-Infinity); }
    if (U.centro >= 0 && U.centro < n) pag(U.centro, cE); else cE[0] = cE[1] = cE[2] = 0;
    for (let k = 0; k < n; k++) {
      if (!forzar && Math.abs(Z.t - U.tEst[k]) < U.dtEst[k]) continue;
      U.tEst[k] = Z.t; pag(k, pE);
      const e = U.estelas[k]; e.push([pE[0] - cE[0], pE[1] - cE[1], pE[2] - cE[2]]); if (e.length > MAX_EST) e.shift();
    }
  }
  function vueltasEstelaE() { const v = +$("eEst").value; return v > 0 ? Math.pow(10, (v - 20) / 10) : 0; }
  function avanzar(objetivo) {
    const t0 = performance.now();
    let k = 0;
    while (Math.abs(objetivo - Z.t) > 1e-12 * Math.max(1, Math.abs(Z.t)) && Z.n > 0) {
      const dir = objetivo > Z.t ? 1 : -1;
      const h = Math.min(pasoCritico(), Math.abs(objetivo - Z.t));
      paso(dir * h);
      if (Z.hayAGN) arrastreDisco();
      registrarEstelas();
      if (++k % 4 === 0) sucesosDinamicos();
      if (performance.now() - t0 > PRESUPUESTO_MS) { Z.limitado = true; return; }
    }
    sucesosDinamicos();
    Z.limitado = false;
  }

  // ------------------------------------------------------------ sucesos: choques, mareas, escapes
  function nom(k) { return D.cuerpos[Z.idx[k]].nombre; }
  function tipoK(k) { return Z.tipoF[Z.idx[k]] || D.cuerpos[Z.idx[k]].tipo; }
  function suceso(texto, clave) {
    if (clave) { if (Z.marcas.has(clave)) return; Z.marcas.add(clave); }
    Z.sucesos.push({t: Z.t, texto});
    ficha();
  }
  function sucesosDinamicos() {
    const n = Z.n, X = Z.X, m = Z.m, R = Z.R;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(X[3 * j] - X[3 * i], X[3 * j + 1] - X[3 * i + 1], X[3 * j + 2] - X[3 * i + 2]);
      // marea: un cuerpo no compacto junto a otro mucho más denso
      for (const [a, b] of [[i, j], [j, i]]) {
        const ta = tipoK(a), tb = tipoK(b);
        if (esComp(ta) || m[b] <= m[a] || R[a] <= 0) continue;
        const rt = R[a] * Math.cbrt(m[b] / Math.max(m[a], 1e-30));
        if (!esPl(ta) && esComp(tb) && G * m[b] / (d * C * C) < 1e-3) {     // energía orbital lejos del agujero (sin términos PN)
          const vv = [0, 1, 2].map(q => Z.V[3 * a + q] - Z.V[3 * b + q]);
          (U.epsRef || (U.epsRef = {}))[Z.idx[a] + "-" + Z.idx[b]] = 0.5 * (vv[0] ** 2 + vv[1] ** 2 + vv[2] ** 2) - G * m[b] / d;
        }
        if (!esPl(ta) && esComp(tb) && d < rt) {
          if (esAg(tb) && rt < Z.R[b]) suceso(`${nom(a)} cruza el horizonte de ${nom(b)} sin deshacerse: su radio de marea (${sig(rt / KM, 3)} km) es menor que el de Schwarzschild.`);
          else {
            const {tf, fLig} = crearRestos(a, b, rt);
            const reparto = fLig >= 0.999 ? "todos quedan ligados (la estrella llegaba en una órbita ligada con |ε₀| mayor que esa dispersión)" : fLig <= 0.001 ? "ninguno queda ligado" : `el ${Math.round(100 * fLig)} % queda ligado`;
            suceso(`${nom(a)} pasa a ${sig(d, 3)} ua de ${nom(b)}, dentro de su radio de marea R★(M/M★)^⅓ = ${sig(rt, 3)} ua: la marea la deshace. Sus restos se reparten en energía específica ε₀ ± GM·R★/r_t²: ${reparto}; los ligados vuelven hacia el agujero negro a partir de ${textoDuracion(tf)} (tiempo de retorno de los más ligados)${fLig < 0.999 ? " y los demás escapan" : ""}. Discontinuas: órbitas keplerianas de una muestra de restos (azul, ligadas; blanco, parabólica; naranja, hiperbólicas). Los restos se dibujan como partículas de prueba que solo sienten a ${nom(b)}; la masa de la estrella se suma a él.`);
          }
          fusionar(b, a, true); return;
        }
        const roche = 2.44 * rt;
        if (esPl(ta) && d < roche && d > R[a] + R[b]) suceso(`${nom(a)} entra en el límite de Roche de ${nom(b)} (${sig(roche, 3)} ua, fluido): un satélite sin rigidez se deshace en anillos; aquí sigue entero.`, `roche${Z.idx[a]}-${Z.idx[b]}`);
      }
      if (esCompEstr(tipoK(i)) && esCompEstr(tipoK(j)) && D.relat !== false && d < Math.max(R[i] + R[j], 6 * G * (m[i] + m[j]) / (C * C))) {
        fusionCompactos(i, j, d); return;
      }
      if (d < R[i] + R[j]) {
        const k = m[i] >= m[j] ? i : j, l = k === i ? j : i;
        suceso(`Choque de ${nom(l)} con ${nom(k)} a ${sig(Math.hypot(Z.V[3 * j] - Z.V[3 * i], Z.V[3 * j + 1] - Z.V[3 * i + 1], Z.V[3 * j + 2] - Z.V[3 * i + 2]) * 1.495978707e8 / 86400, 3)} km/s: se fusionan conservando la masa y la cantidad de movimiento.`);
        fusionar(k, l, false); return;
      }
    }
    if (Z.pasos % 16 === 0) camaraLenta();
    // escapes: cuerpos que dejan de estar ligados a su cuerpo central inicial
    if (Z.pasos % 16 === 0) for (let k = 0; k < n; k++) {
      const c = D.cuerpos[Z.idx[k]];
      if (Z.idx[k] === 0) continue;
      const pk = c.padre >= 0 ? Z.idx.indexOf(c.padre) : -2;
      if (pk === -1) continue;
      const rel = relativo(k, pk);
      if (!rel) continue;
      const lig = rel.el.en < 0;
      if (Z.ligado[Z.idx[k]] && !lig) suceso(`La órbita de ${nom(k)} respecto a ${pk >= 0 ? nom(pk) : "los cuerpos interiores"} deja de estar ligada (energía orbital positiva).`, "esc" + Z.idx[k]);
      Z.ligado[Z.idx[k]] = lig;
    }
  }
  function relativo(k, pk) {        // estado y elementos de k respecto a pk (−2: centro de masas de los cuerpos anteriores)
    let px, pv, Mp;
    if (pk >= 0) { px = [Z.X[3 * pk], Z.X[3 * pk + 1], Z.X[3 * pk + 2]]; pv = [Z.V[3 * pk], Z.V[3 * pk + 1], Z.V[3 * pk + 2]]; Mp = Z.m[pk]; }
    else {
      const ant = []; for (let j = 0; j < Z.n; j++) if (Z.idx[j] < Z.idx[k]) ant.push(j);
      if (!ant.length) return null;
      Mp = 0; px = [0, 0, 0]; pv = [0, 0, 0];
      for (const j of ant) { Mp += Z.m[j]; for (let d = 0; d < 3; d++) { px[d] += Z.m[j] * Z.X[3 * j + d]; pv[d] += Z.m[j] * Z.V[3 * j + d]; } }
      for (let d = 0; d < 3; d++) { px[d] /= Mp; pv[d] /= Mp; }
    }
    const r = [Z.X[3 * k] - px[0], Z.X[3 * k + 1] - px[1], Z.X[3 * k + 2] - px[2]];
    const v = [Z.V[3 * k] - pv[0], Z.V[3 * k + 1] - pv[1], Z.V[3 * k + 2] - pv[2]];
    return {r, v, Mp, el: elementosDesdeEstado(r, v, G * (Mp + Z.m[k]))};
  }
  // restos de una disrupción de marea: partículas de prueba en el campo del cuerpo b (posiciones relativas a él)
  // estado de k respecto al centro de masas de su cuerpo central, de los cuerpos que orbitan a este por dentro de k
  // y de sus satélites (coordenadas de Jacobi): así no entra el movimiento reflejo del cuerpo central causado por
  // los cuerpos exteriores (el Sol en torno al baricentro por Júpiter y Saturno, visto desde Neptuno)
  function relativoJacobi(k) {
    const c = D.cuerpos[Z.idx[k]];
    if (!(c.padre >= 0)) return relativo(k, -2);
    const p = Z.idx.indexOf(c.padre); if (p < 0) return null;
    let M = 0; const px = [0, 0, 0], pv = [0, 0, 0];
    for (let j = 0; j < Z.n; j++) {
      if (j === k) continue;
      let incluir = j === p;
      if (!incluir) {
        let q = D.cuerpos[Z.idx[j]], g = 0, bajo = false;
        while (q && q.padre >= 0 && g++ < 50) {
          if (q.padre === Z.idx[k]) { bajo = false; break; }                 // satélite de k: fuera
          if (q.padre === c.padre) { bajo = true; break; }
          q = D.cuerpos[q.padre];
        }
        incluir = bajo && (q.a || 0) < (c.a || 0);
      }
      if (!incluir) continue;
      M += Z.m[j]; for (let d = 0; d < 3; d++) { px[d] += Z.m[j] * Z.X[3 * j + d]; pv[d] += Z.m[j] * Z.V[3 * j + d]; }
    }
    if (!(M > 0)) return null;
    return {r: [0, 1, 2].map(d => Z.X[3 * k + d] - px[d] / M), v: [0, 1, 2].map(d => Z.V[3 * k + d] - pv[d] / M), M};
  }
  function crearRestos(a, b, rt) {
    const N = 400, GM = G * Z.m[b];
    const r0 = [0, 1, 2].map(d => Z.X[3 * a + d] - Z.X[3 * b + d]), v0 = [0, 1, 2].map(d => Z.V[3 * a + d] - Z.V[3 * b + d]);
    const vn = Math.hypot(...v0), de = GM * Z.R[a] / (rt * rt);
    // energía orbital de referencia: la medida lejos del agujero (cerca de él la energía newtoniana instantánea
    // difiere de la conservada en términos post-newtonianos, y los restos se propagan con Kepler)
    const ref = U.epsRef && U.epsRef[Z.idx[a] + "-" + Z.idx[b]];
    const eps0 = ref !== undefined ? ref : 0.5 * vn * vn - GM / Math.hypot(...r0);
    const vDe = (eps, rr) => Math.sqrt(Math.max(0, 2 * (eps + GM / rr)));
    const P = new Float64Array(3 * N), V = new Float64Array(3 * N);
    const uv = v0.map(x => x / vn), ur = r0.map(x => x / Math.hypot(...r0));
    for (let k = 0; k < N; k++) {
      const f = 2 * (k + 0.5) / N - 1;                       // reparto uniforme de la energía en [−Δε, +Δε]
      const s = f * Z.R[a];                                   // los más ligados quedan del lado del agujero
      for (let d = 0; d < 3; d++) P[3 * k + d] = r0[d] + s * ur[d] + (Math.random() - 0.5) * 0.3 * Z.R[a] * uv[d];
      const vk = vDe(eps0 + f * de, Math.hypot(P[3 * k], P[3 * k + 1], P[3 * k + 2]));
      for (let d = 0; d < 3; d++) V[3 * k + d] = vk * uv[d];
    }
    // trayectorias keplerianas de una muestra de restos en [−Δε, +Δε], dibujadas discontinuas:
    // ligadas (elipse completa), la de energía nula (parábola) y las no ligadas (hipérbolas hasta Rmax)
    const conicas = [], ener = f => eps0 + f * de;
    const fPar = Math.abs(de) > 0 ? -eps0 / de : 9;                                  // ε = 0
    const fs = [-1, -0.5, 0, 0.5, 1].filter(f => Math.abs(f - fPar) > 0.08);
    if (fPar > -1 && fPar < 1) fs.push(fPar);
    const aLig = GM / (2 * Math.abs(Math.min(ener(-1), -1e-30)));
    const Rmax = Math.max(40 * Math.hypot(...r0), 30, Math.min(2.2 * aLig * 2, 400 * Math.hypot(...r0)));
    for (const f of fs) {
      const r = r0.map((x, d) => x + f * Z.R[a] * ur[d]), vm = vDe(ener(f), Math.hypot(...r)), v = uv.map(x => vm * x);
      const h = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]], hh = Math.hypot(...h);
      const vxh = [v[1] * h[2] - v[2] * h[1], v[2] * h[0] - v[0] * h[2], v[0] * h[1] - v[1] * h[0]], rn = Math.hypot(...r);
      const ev = vxh.map((x, d) => x / GM - r[d] / rn), e = Math.hypot(...ev), p = hh * hh / GM;
      const Pu = ev.map(x => x / e), hu = h.map(x => x / hh), Qu = [hu[1] * Pu[2] - hu[2] * Pu[1], hu[2] * Pu[0] - hu[0] * Pu[2], hu[0] * Pu[1] - hu[1] * Pu[0]];
      const f0 = Math.atan2(r.reduce((s2, x, d) => s2 + x * Qu[d], 0), r.reduce((s2, x, d) => s2 + x * Pu[d], 0));
      const tipo = Math.abs(f - fPar) < 1e-9 ? "par" : (e < 1 ? "lig" : "hip");
      let f1;
      if (tipo === "lig") f1 = f0 + 2 * Math.PI;
      else {
        const fInf = Math.acos(-1 / Math.max(e, 1)) - 1e-3;
        f1 = Math.min(fInf, Math.acos(Math.min(1, Math.max(-1, (p / Rmax - 1) / e))));
      }
      const pts = [], NP = 480;
      for (let i = 0; i <= NP; i++) {
        const nu = f0 + (f1 - f0) * i / NP, rr = p / (1 + e * Math.cos(nu));
        if (!(rr > 0) || rr > 1.01 * Rmax) break;
        const q = [0, 1, 2].map(d => rr * (Math.cos(nu) * Pu[d] + Math.sin(nu) * Qu[d]));
        pts.push(q[0], q[2], -q[1]);                                                // a la página
      }
      conicas.push({pts, e, tipo, rm: Math.min(Rmax, tipo === "lig" ? p / (1 - e) : Rmax)});
    }
    U.restos = {clave: Z.idx[b], P, V, GM, t: Z.t, nuevo: true, conicas};
    const amin = GM / (2 * Math.max(de - eps0, 1e-30));
    return {tf: DOSPI * Math.sqrt(amin ** 3 / GM), fLig: Math.min(1, Math.max(0, (fPar + 1) / 2))};
  }
  function avanzarRestos(t) {
    const R = U.restos; if (!R || t <= R.t) return;
    const T = t - R.t, N = R.P.length / 3;
    for (let k = 0; k < N; k++) {
      let x = R.P[3 * k], y = R.P[3 * k + 1], z = R.P[3 * k + 2], vx = R.V[3 * k], vy = R.V[3 * k + 1], vz = R.V[3 * k + 2], tt = 0, it = 0;
      while (tt < T && it++ < 4000) {
        const r = Math.hypot(x, y, z), v = Math.hypot(vx, vy, vz);
        const h = Math.min(T - tt, 0.01 * Math.min(r / v, Math.sqrt(r * r * r / R.GM)));
        // salto de rana (cinético-potencial-cinético)
        let f = -R.GM / (r * r * r);
        vx += f * x * h / 2; vy += f * y * h / 2; vz += f * z * h / 2;
        x += vx * h; y += vy * h; z += vz * h;
        const r2 = Math.hypot(x, y, z); f = -R.GM / (r2 * r2 * r2);
        vx += f * x * h / 2; vy += f * y * h / 2; vz += f * z * h / 2;
        tt += h;
      }
      R.P[3 * k] = x; R.P[3 * k + 1] = y; R.P[3 * k + 2] = z; R.V[3 * k] = vx; R.V[3 * k + 1] = vy; R.V[3 * k + 2] = vz;
    }
    R.t = t;
  }
  function fusionar(k, l, soloAbsorber) {   // l desaparece; k recibe su masa y su cantidad de movimiento
    const m = Z.m, mk = m[k], ml = m[l], M = mk + ml;
    for (let d = 0; d < 3; d++) {
      Z.V[3 * k + d] = (mk * Z.V[3 * k + d] + ml * Z.V[3 * l + d]) / M;
      if (!soloAbsorber) Z.X[3 * k + d] = (mk * Z.X[3 * k + d] + ml * Z.X[3 * l + d]) / M;
    }
    m[k] = M;
    const tk = tipoK(k);
    if (esAg(tk)) Z.R[k] = radioSchw(M);
    if (Z.lado) for (const c of Object.keys(Z.lado)) if (c.split("-").includes(String(Z.idx[l]))) delete Z.lado[c];
    else if (!esComp(tk)) Z.R[k] = Math.cbrt(Z.R[k] ** 3 + (esComp(tipoK(l)) ? 0 : Z.R[l] ** 3));
    const quitar = (arr, w) => { const o = new Float64Array(arr.length - w); let c = 0; for (let j = 0; j < arr.length / w; j++) if (j !== l) for (let d = 0; d < w; d++) o[c++] = arr[w * j + d]; return o; };
    Z.m = quitar(Z.m, 1); Z.R = quitar(Z.R, 1); Z.X = quitar(Z.X, 3); Z.V = quitar(Z.V, 3);
    Z.A = new Float64Array(Z.X.length); Z.J = new Float64Array(Z.X.length);
    Z.idx.splice(l, 1); Z.n--;
    aceleraciones(Z.X, Z.V, Z.A, Z.J);
    Z.E0 = energia();                       // la fusión no conserva la energía: se toma una referencia nueva
    construirEscena(true);
    lista();
  }

  // ---- fusión de dos objetos compactos: se pasa al modelo del simulador de ondas gravitatorias
  // (ondas_comun.py: energía radiada y espín final con ajustes a relatividad numérica, modo cuasinormal l = m = 2 de Berti et al. 2006)
  function eIsco(a) {
    a = Math.min(Math.max(a, -0.999), 0.999);
    const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a)), z2 = Math.sqrt(3 * a * a + z1 * z1);
    const r = 3 + z2 - Math.sign(a || 1) * Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
    return Math.sqrt(1 - 2 / (3 * r));
  }
  function remanente(m1, m2, chi) {
    const eta = m1 * m2 / (m1 + m2) ** 2, q = Math.min(m1, m2) / Math.max(m1, m2), at = chi * (1 + q * q) / (1 + q) ** 2;
    const erad = (1 - eIsco(at)) * eta + 4 * eta * eta * (4 * 0.04827 + 16 * 0.01707 * at * (at + 1) + eIsco(at) - 1);
    const af = chi - 0.1229 * chi * chi * eta + 0.4537 * chi * eta * eta - 2.8904 * chi * eta + 2 * Math.sqrt(3) * eta - 3.5171 * eta * eta + 2.5763 * eta ** 3;
    return {fm: 1 - erad, af: Math.min(Math.max(af, -0.99), 0.99)};
  }
  function modoCuasinormal(af) { const w = 1.5251 - 1.1568 * (1 - af) ** 0.1292, q = 0.7 + 1.4187 * (1 - af) ** -0.499; return {w, tau: 2 * q / w}; }
  const TSOL = 4.925490947e-6, ERG = 1.787e54;          // GM☉/c³ (s) y M☉c² (erg)
  function fusionCompactos(i, j, d) {
    let k = Z.m[i] >= Z.m[j] ? i : j; const l = k === i ? j : i, mk = Z.m[k], ml = Z.m[l], M = mk + ml, tk = tipoK(k), tl = tipoK(l);
    const radiada = (Z.Erad || 0) / (C * C);                 // M☉ ya radiadas en la fase de espiral (2,5PN)
    const nk = nom(k), nl = nom(l), clave = Z.idx[k];
    if (esAg(tk) && esAg(tl)) {
      const r = remanente(mk, ml, 0), Mf = r.fm * M, qn = modoCuasinormal(r.af);
      const f = qn.w / (DOSPI * Mf * TSOL), tau = qn.tau * Mf * TSOL;
      fusionar(k, l, false); k = Z.idx.indexOf(clave);
      Z.m[k] = Mf; Z.R[k] = (1 + Math.sqrt(1 - r.af * r.af)) * G * Mf / (C * C);
      Z.tipoF[clave] = tk; Z.espin = Z.espin || {}; Z.espin[clave] = r.af;
      aceleraciones(Z.X, Z.V, Z.A, Z.J); Z.E0 = energia();
      suceso(`Fusión de ${nl} con ${nk} a ${sig(d / (G * M / (C * C)), 2)} GM/c² (${sig(d / KM, 3)} km): se pasa al modelo del simulador de ondas gravitatorias. ` +
        `Agujero negro final: ${sig(Mf, 4)} M☉, espín a = ${fmt(r.af, 3)} (horizonte de Kerr r₊ = ${sig(Z.R[k] / KM, 3)} km). ` +
        `Energía radiada en la fusión y la oscilación amortiguada: ${sig(M - Mf, 3)} M☉c² = ${sig((M - Mf) * ERG, 3)} erg` +
        (radiada > 0 ? `, más ${sig(radiada, 2)} M☉c² en la espiral calculada aquí` : "") +
        `. Modo cuasinormal l = m = 2: f = ${sig(f, 3)} Hz, τ = ${sig(tau * 1e3, 3)} ms. La oscilación del horizonte que se dibuja está frenada y exagerada para que se vea. Se desprecia el retroceso por emisión asimétrica (hasta ~10³ km/s con espines desalineados).`);
      U.ring = {clave, t0: performance.now(), f, tau};
    } else {
      const Mf = M;
      fusionar(k, l, false); k = Z.idx.indexOf(clave);
      let txt = `Fusión de ${nl} con ${nk} a ${sig(d / KM, 3)} km`;
      if (!esAg(tk) && Mf > 2.3) {
        Z.tipoF[clave] = "agujero"; Z.R[k] = radioSchw(Mf);
        txt += `: el remanente (${sig(Mf, 3)} M☉) supera la masa máxima de una estrella de neutrones (~2,3 M☉) y colapsa en un agujero negro.`;
      } else if (esAg(tk)) txt += `: la estrella de neutrones cae en el agujero negro (con un agujero de más de ~5-10 M☉ sin espín, la marea no la deshace antes de la órbita circular estable más interna).`;
      else txt += ".";
      txt += " No se modelan la kilonova, la eyección de materia ni la energía radiada en la fusión.";
      if (Z.R[k] && esAg(Z.tipoF[clave] || tk)) Z.R[k] = radioSchw(Z.m[k]);
      aceleraciones(Z.X, Z.V, Z.A, Z.J); Z.E0 = energia();
      suceso(txt);
    }
    Z.Erad = 0;
    construirEscena(true); lista();
  }
  // tiempo hasta la fusión por emisión de ondas (Peters 1964, órbita circular) para los pares compactos;
  // si se acerca, la animación pasa a cámara lenta para que se vea la espiral
  function tFusion(i, j) {
    const d = Math.hypot(Z.X[3 * j] - Z.X[3 * i], Z.X[3 * j + 1] - Z.X[3 * i + 1], Z.X[3 * j + 2] - Z.X[3 * i + 2]), M = Z.m[i] + Z.m[j];
    return {t: (5 / 256) * C ** 5 * d ** 4 / (G ** 3 * Z.m[i] * Z.m[j] * M), P: DOSPI * Math.sqrt(d ** 3 / (G * M)), d};
  }
  function camaraLenta() {
    if (D.relat === false || !S.juega) return;
    for (let i = 0; i < Z.n; i++) for (let j = i + 1; j < Z.n; j++) {
      if (!esCompEstr(tipoK(i)) || !esCompEstr(tipoK(j))) continue;
      const tf = tFusion(i, j); if (tf.t > 1e3 * S.vel) continue;
      const obj = Math.max(tf.t / 15, tf.P / 2.5);
      if (S.vel > 3 * obj) {
        fijarVelocidad(obj);
        if (!Z.lento) suceso(`${nom(i)} y ${nom(j)} se fusionarán en unos ${textoDuracion(tf.t)} por la emisión de ondas gravitatorias (Peters 1964): la animación pasa a cámara lenta y se irá frenando para que se vea la espiral.`);
        Z.lento = 1;
      }
    }
  }
  // ---- arrastre del disco de un núcleo activo (solo agujeros negros supermasivos con disco)
  // Densidad superficial de Shakura y Sunyaev (presión del gas, opacidad de Kramers; Frank, King y Raine 2002, ec. 5.49):
  // Σ = 5,2 α^−4/5 Ṁ₁₆^7/10 m₁^1/4 R₁₀^−3/4 f^14/5 g/cm², f = [1 − (R*/R)^1/2]^1/4.
  // Cada vez que un cuerpo atraviesa el plano del disco recibe un impulso inelástico: barre la masa π R² Σ / |cos θ|
  // y su velocidad relativa al gas (kepleriano, directo) se reduce en la fracción M_b/(m + M_b).
  const UA_CM = 1.495978707e13, MSOL_G = 1.98847e33;
  function sigmaDisco(c, Mbh, R) {        // g/cm²
    const Rin = radioInterno(c), f = Math.pow(Math.max(1 - Math.sqrt(Rin / R), 0), 0.25);
    const md16 = (c.mdot || 1e-3) * MSOL_G / ANO_S / 1e16, al = c.alfa || 0.1;
    return 5.2 * al ** -0.8 * md16 ** 0.7 * Mbh ** 0.25 * (R * UA_CM / 1e10) ** -0.75 * f ** 2.8;
  }
  function alturaDisco(c, Mbh, R) {      // semiespesor H (cm) de Shakura y Sunyaev (FKR 2002, ec. 5.49)
    const Rin = radioInterno(c), f = Math.pow(Math.max(1 - Math.sqrt(Rin / R), 0), 0.25);
    const md16 = (c.mdot || 1e-3) * MSOL_G / ANO_S / 1e16, al = c.alfa || 0.1;
    return 1.7e8 * al ** -0.1 * md16 ** 0.15 * Mbh ** -0.375 * (R * UA_CM / 1e10) ** 1.125 * f ** 0.6;
  }
  function discosAGN() {
    const L = [];
    for (const [cl, info] of Z.discos) if (info.activo && tipoK(info.a) === "agujero_sm") L.push(info.a);
    return L;
  }
  function arrastreDisco() {
    const ags = discosAGN(); if (!ags.length) return;
    let cambio = false;
    for (const a of ags) {
      const ca = D.cuerpos[Z.idx[a]], GM = G * Z.m[a], Rd = (ca.rdisco || 1e4) * GM / (C * C), Rin = radioInterno(ca);
      for (let k = 0; k < Z.n; k++) {
        if (k === a || esComp(tipoK(k)) || Z.R[k] <= 0) continue;
        const x = Z.X[3 * k] - Z.X[3 * a], y = Z.X[3 * k + 1] - Z.X[3 * a + 1], z = Z.X[3 * k + 2] - Z.X[3 * a + 2];
        const cl = Z.idx[a] + "-" + Z.idx[k], s = z >= 0 ? 1 : -1, prev = Z.lado[cl];
        Z.lado[cl] = s;
        // órbita contenida en el disco (r sen i < H + R★): arrastre continuo con ρ = Σ/(2H) en vez de cruces
        {
          const vx = Z.V[3 * k] - Z.V[3 * a], vy = Z.V[3 * k + 1] - Z.V[3 * a + 1], vz = Z.V[3 * k + 2] - Z.V[3 * a + 2];
          const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx, hh = Math.hypot(hx, hy, hz);
          const Rr = Math.hypot(x, y), sinI = Math.hypot(hx, hy) / hh, r3 = Math.hypot(x, y, z);
          if (Rr < Rd && Rr > Rin && hh > 0) {
            const Hd = alturaDisco(ca, Z.m[a], Rr) / UA_CM;
            if (r3 * sinI < Hd + Z.R[k] && Math.abs(z) < Hd + Z.R[k]) {
              const vk = Math.sqrt(GM / Rr), ux = vx + vk * y / Rr, uy = vy - vk * x / Rr, uz = vz, u = Math.hypot(ux, uy, uz);
              const rho = sigmaDisco(ca, Z.m[a], Rr) * UA_CM * UA_CM / MSOL_G / (2 * Hd);     // M☉/ua³
              const dtp = Math.abs(Z.h || 0), m = Z.m[k], fq = rho * Math.PI * Z.R[k] ** 2 * u * dtp / m, fr = fq / (1 + fq);
              const v0 = [Z.V[3 * k], Z.V[3 * k + 1], Z.V[3 * k + 2]];
              Z.V[3 * k] -= fr * ux; Z.V[3 * k + 1] -= fr * uy; Z.V[3 * k + 2] -= fr * uz;
              Z.Edrag -= 0.5 * m * (Z.V[3 * k] ** 2 + Z.V[3 * k + 1] ** 2 + Z.V[3 * k + 2] ** 2 - v0[0] ** 2 - v0[1] ** 2 - v0[2] ** 2);
              const st = Z.arr[Z.idx[k]] || (Z.arr[Z.idx[k]] = {n: 0, E: 0, M: 0, aviso: 0});
              if (!st.dentro) { st.dentro = 1; suceso(`${nom(k)} se mueve dentro del disco de ${nom(a)} (semiespesor H = ${sig(Hd, 2)} ua a ${sig(Rr, 3)} ua; densidad ${sig(rho * MSOL_G / UA_CM ** 3, 2)} g/cm³): arrastre aerodinámico continuo, F = ρ π R² |u| u, con u su velocidad respecto al gas kepleriano. Frena la componente no circular: amortigua la excentricidad y la inclinación; una órbita circular corrotante apenas pierde semieje (faltan la fricción dinámica y la migración por torques, no incluidas).`); }
              cambio = true; continue;
            }
          }
        }
        if (prev === undefined || prev === s) continue;
        const R = Math.hypot(x, y); if (R > Rd || R < Rin) continue;
        const vk = Math.sqrt(GM / R), vgx = -vk * y / R, vgy = vk * x / R;
        const ux = Z.V[3 * k] - Z.V[3 * a] - vgx, uy = Z.V[3 * k + 1] - Z.V[3 * a + 1] - vgy, uz = Z.V[3 * k + 2] - Z.V[3 * a + 2];
        const u = Math.hypot(ux, uy, uz), cos = Math.max(Math.abs(uz) / u, 0.05);
        const Sg = sigmaDisco(ca, Z.m[a], R), Mb = Math.PI * (Z.R[k] * UA_CM) ** 2 * Sg / cos / MSOL_G;     // M☉
        const fr = Mb / (Z.m[k] + Mb), m = Z.m[k];
        const v0 = [Z.V[3 * k], Z.V[3 * k + 1], Z.V[3 * k + 2]];
        Z.V[3 * k] -= fr * ux; Z.V[3 * k + 1] -= fr * uy; Z.V[3 * k + 2] -= fr * uz;
        const dK = 0.5 * m * (Z.V[3 * k] ** 2 + Z.V[3 * k + 1] ** 2 + Z.V[3 * k + 2] ** 2 - v0[0] ** 2 - v0[1] ** 2 - v0[2] ** 2);
        Z.Edrag -= dK;
        const Edep = 0.5 * Mb * m / (m + Mb) * u * u;                     // energía disipada en el choque (M☉ ua²/día²)
        const st = Z.arr[Z.idx[k]] || (Z.arr[Z.idx[k]] = {n: 0, E: 0, M: 0, aviso: 0});
        st.n++; st.E += Edep; st.M += Mb;
        const Eb = G * m * m / Z.R[k], conv = MSOL_G * (UA_CM / 86400) ** 2;
        if (st.n === 1) suceso(`${nom(k)} atraviesa el disco de ${nom(a)} a ${sig(R, 3)} ua: Σ = ${sig(Sg, 2)} g/cm², barre ${sig(Mb, 2)} M☉ de gas (${sig(fr * 100, 2)} % de su masa) a ${sig(u * 1731.46, 3)} km/s respecto al gas y disipa ${sig(Edep * conv, 2)} erg (energía de ligadura de la estrella, Gm²/R ≈ ${sig(Eb * conv, 2)} erg). Modelo impulsivo de orden de magnitud: no es hidrodinámica.`);
        if (!st.aviso && st.E > Eb) { st.aviso = 1; suceso(`La energía disipada en ${st.n === 1 ? "el choque" : `los ${st.n} choques`} de ${nom(k)} con el disco (${sig(st.E * conv, 2)} erg) ya supera Gm²/R ≈ ${sig(Eb * conv, 2)} erg. Si una fracción apreciable se deposita en la envoltura, esta deja de estar ligada: es el mecanismo propuesto para la escasez de gigantes rojas en el centro galáctico (Armitage et al. 1996; Kieffer y Bogdanović 2016). Aquí se conservan su masa y su radio.`); }
        cambio = true;
      }
    }
    if (cambio) aceleraciones(Z.X, Z.V, Z.A, Z.J);
  }

  // ------------------------------------------------------------ avisos al construir
  function avisosIniciales() {
    const L = D.cuerpos, av = [];
    const ant = k => L.slice(0, k);
    L.forEach((c, k) => {
      if (k === 0) return;
      const p = c.padre >= 0 && c.padre < k ? L[c.padre] : null;
      const Mp = p ? p.M : masaDe(ant(k));
      const peri = c.a * (1 - c.e), apo = c.a * (1 + c.e);
      // choque inmediato
      if (p && peri < c.R + p.R) av.push(`${c.nombre}: su pericentro (${sig(peri, 3)} ua) es menor que la suma de los radios: chocará con ${p.nombre}.`);
      // radio de Hill del cuerpo central respecto al suyo
      if (p && c.padre > 0) {
        const gp = p.padre >= 0 && p.padre < c.padre ? L[p.padre] : null, Mgp = gp ? gp.M : masaDe(L.slice(0, c.padre));
        const RH = p.a * Math.cbrt(p.M / (3 * (Mgp + p.M))), retro = c.i > 90, lim = limiteHill(p.e, c.e, retro);
        if (apo > RH) av.push(`${c.nombre}: su apocentro (${sig(apo, 3)} ua) está fuera del radio de Hill de ${p.nombre} (${sig(RH, 3)} ua): no puede quedar ligado.`);
        else if (c.a > lim * RH) av.push(`${c.nombre}: su semieje es el ${fmt(100 * c.a / RH, 1)} % del radio de Hill de ${p.nombre}; con estas excentricidades, una órbita ${retro ? "retrógrada" : "directa"} es estable hasta el ${fmt(100 * lim, 1)} % (Domingos et al. 2006).`);
      }
      // límite de Roche (satélites) y radio de marea (estrellas junto a objetos compactos)
      if (p && c.R > 0) {
        const rt = c.R * Math.cbrt(p.M / c.M);
        if (esPl(c.tipo) && p.M > c.M && peri < 2.44 * rt && peri > c.R + p.R) av.push(`${c.nombre}: su pericentro está dentro del límite de Roche de ${p.nombre} (${sig(2.44 * rt, 3)} ua para un cuerpo fluido; 1,26 veces menos para uno rígido).`);
        if (!esPl(c.tipo) && !esComp(c.tipo) && esComp(p.tipo) && peri < rt) av.push(`${c.nombre}: su pericentro (${sig(peri, 3)} ua) está dentro del radio de marea R★(M/M★)^⅓ = ${sig(rt, 3)} ua de ${p.nombre}: se deshará al pasar.`);
      }
      // dos estrellas: lóbulo de Roche (Eggleton 1983)
      if (p && !esPl(c.tipo) && !esPl(p.tipo)) {
        for (const [x, y] of [[c, p], [p, c]]) {
          if (esComp(x.tipo) || x.R <= 0) continue;
          if (esComp(y.tipo) && peri < x.R * Math.cbrt(y.M / x.M)) continue;     // ya avisado: la marea la deshace
          const rl = fEgg(x.M / y.M) * peri;
          if (x.R >= rl) av.push(`${x.nombre} llena su lóbulo de Roche en el pericentro (R = ${sig(x.R / RSOL, 3)} R☉, lóbulo ${sig(rl / RSOL, 3)} R☉)${esComp(y.tipo) ? (y.disco === "no" ? `: transferiría masa a ${y.nombre} (disco desactivado en este cuerpo)` : `: transfiere masa a ${y.nombre} por L1 y se forma un disco de acreción`) : ": habría transferencia de masa o contacto, que aquí no se modela"}.`);
        }
      }
      // separación entre órbitas vecinas: criterio de Gladman (1993), Δa > 2√3 radios de Hill mutuos
      const herm = L.filter((o, j) => j < k && j > 0 && o.padre === c.padre && esPl(o.tipo) === esPl(c.tipo));
      for (const o of herm) {
        const RHm = 0.5 * (o.a + c.a) * Math.cbrt((o.M + c.M) / (3 * Mp));
        const da = Math.abs(c.a - o.a);
        if (RHm > 0 && da < 2 * Math.sqrt(3) * RHm) av.push(`${o.nombre} y ${c.nombre}: sus semiejes difieren en ${fmt(da / RHm, 1)} radios de Hill mutuos, menos de 2√3 ≈ 3,5 (Gladman 1993): sus órbitas se desestabilizan.`);
      }
      // estabilidad en binarias (Holman y Wiegert 1999)
      if (c.padre < 0 && k === 2 && L[1].padre === 0 && !esPl(L[0].tipo) && !esPl(L[1].tipo)) {
        const ab = L[1].a, eb = L[1].e, mu = L[1].M / (L[0].M + L[1].M);
        const ac = ab * (1.60 + 5.10 * eb - 2.22 * eb * eb + 4.12 * mu - 4.27 * eb * mu - 5.09 * mu * mu + 4.61 * eb * eb * mu * mu);
        if (c.a < ac) av.push(`${c.nombre}: a = ${sig(c.a, 3)} ua es menor que el semieje crítico circumbinario de Holman y Wiegert (1999), ${sig(ac, 3)} ua: órbita inestable.`);
      }
      if (p && esPl(c.tipo) && !esPl(p.tipo)) {        // planeta alrededor de una estrella con compañera (tipo S)
        const comp = L.find((o, j) => j !== c.padre && !esPl(o.tipo) && ((o.padre === c.padre && j < k) || (j === p.padre)));
        if (comp) {
          const bin = comp.padre === c.padre ? comp : p, ab = bin.a, eb = bin.e, mu = comp.M / (comp.M + p.M);
          const ac = ab * (0.464 - 0.380 * mu - 0.631 * eb + 0.586 * mu * eb + 0.150 * eb * eb - 0.198 * mu * eb * eb);
          if (c.a > ac) av.push(`${c.nombre}: a = ${sig(c.a, 3)} ua supera el semieje crítico alrededor de una estrella de una binaria (Holman y Wiegert 1999), ${sig(ac, 3)} ua: órbita inestable.`);
        }
      }
      // relatividad
      const v = Math.sqrt(G * (Mp + c.M) * (2 / peri - 1 / c.a));
      if (v / C > 0.01) av.push(`${c.nombre}: en el pericentro v/c = ${fmt(v / C, 3)}; la mecánica newtoniana deja de ser exacta (precesión del periastro de ${(dw => dw >= 1 ? sig(dw, 3) + "°" : sig(dw * 60, 3) + "′")(6 * Math.PI * G * (Mp + c.M) / (C * C * c.a * (1 - c.e * c.e)) / GR)} por órbita, ${D.relat === false ? "no incluida: la relatividad está desactivada" : "incluida con el término 1PN"}).`);
    });
    return av;
  }

  // ------------------------------------------------------------ discos de acreción
  // Donante: la estrella no compacta que más llena su lóbulo de Roche respecto a un objeto compacto con el que está ligada.
  function evaluarDiscos() {
    const n = Z.n, vistos = new Set();
    for (let a = 0; a < n; a++) {
      const ca = D.cuerpos[Z.idx[a]];
      if (!esComp(ca.tipo)) continue;
      let mejor = null;
      // un agujero supermasivo no tiene «donante»: su disco es el del núcleo activo (radio exterior rdisco)
      if (ca.tipo !== "agujero_sm") for (let d = 0; d < n; d++) {
        const cd = D.cuerpos[Z.idx[d]];
        if (d === a || esComp(cd.tipo) || esPl(cd.tipo)) continue;
        const r = [Z.X[3 * d] - Z.X[3 * a], Z.X[3 * d + 1] - Z.X[3 * a + 1], Z.X[3 * d + 2] - Z.X[3 * a + 2]];
        const v = [Z.V[3 * d] - Z.V[3 * a], Z.V[3 * d + 1] - Z.V[3 * a + 1], Z.V[3 * d + 2] - Z.V[3 * a + 2]];
        const el = elementosDesdeEstado(r, v, G * (Z.m[a] + Z.m[d]));
        if (el.en >= 0) continue;
        const sep = Math.hypot(r[0], r[1], r[2]), q = Z.m[d] / Z.m[a], fill = Z.R[d] / (fEgg(q) * sep);
        if (!mejor || fill > mejor.fill) mejor = {d, fill, sep, q, r, v, h: el.h};
      }
      const clave = Z.idx[a];
      const prev = Z.discos.get(clave);
      const llena = mejor && (mejor.fill >= 1 || (prev && prev.activo && mejor.fill >= 0.97));
      const forz = ca.disco === "si", nunca = ca.disco === "no";
      const activo = !nunca && (forz || llena);
      if (activo && !(prev && prev.activo)) {
        if (llena) suceso(`${mejor ? nom(mejor.d) : "?"} llena su lóbulo de Roche (factor ${fmt(mejor.fill, 2)}): transfiere masa a ${ca.nombre} por L1 y se forma un disco de acreción.`, "disco" + clave + "-" + Z.pasos);
      }
      Z.discos.set(clave, {activo, a, socio: mejor, forz: forz && !llena});
      vistos.add(clave);
    }
    for (const k of [...Z.discos.keys()]) if (!vistos.has(k)) Z.discos.delete(k);
    Z.hayAGN = discosAGN().length > 0;
  }

  // geometría de Roche en unidades de la separación (acretor en el origen, donante en x = 1, z normal a la órbita)
  function potencial(x, y, z, mu1) {             // mu1: fracción de masa del acretor
    const mu2 = 1 - mu1, r1 = Math.hypot(x, y, z), r2 = Math.hypot(x - 1, y, z);
    return -mu1 / r1 - mu2 / r2 - 0.5 * ((x - mu2) ** 2 + y * y);
  }
  function puntoL1(mu1) {
    const mu2 = 1 - mu1, dfx = x => mu1 / (x * x) - mu2 / ((1 - x) ** 2) - (x - mu2);
    let lo = 1e-6, hi = 1 - 1e-6;
    for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (dfx(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function superficie(mu1, cx, phiObj, rmax, nth, nph) {   // r(θ, φ) alrededor de (cx, 0, 0) con potencial phiObj
    const R = [];
    for (let a = 0; a <= nth; a++) {
      const t = Math.PI * a / nth, fila = [];
      for (let b = 0; b <= nph; b++) {
        const f = DOSPI * b / nph, ux = Math.sin(t) * Math.cos(f), uy = Math.sin(t) * Math.sin(f), uz = Math.cos(t);
        let lo = 1e-5, hi = 1e-5;
        while (hi < rmax && potencial(cx + hi * ux, hi * uy, hi * uz, mu1) < phiObj) hi *= 1.15;
        hi = Math.min(hi, rmax);
        for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (potencial(cx + m * ux, m * uy, m * uz, mu1) < phiObj) lo = m; else hi = m; }
        fila.push((lo + hi) / 2);
      }
      R.push(fila);
    }
    return R;
  }
  function geometriaRadios(R, cx) {
    const nth = R.length - 1, nph = R[0].length - 1, pos = [], idx = [];
    for (let a = 0; a <= nth; a++) {
      const t = Math.PI * a / nth;
      for (let b = 0; b <= nph; b++) {
        const f = DOSPI * b / nph, r = R[a][b];
        pos.push(cx + r * Math.sin(t) * Math.cos(f), r * Math.sin(t) * Math.sin(f), r * Math.cos(t));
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
  function chorroL1(mu1, xL1, Rd) {            // trayectoria balística desde L1 (Lubow y Shu 1975), sistema que gira, Ω = 1
    const mu2 = 1 - mu1;
    const acc = (x, y, vx, vy) => {
      const r1 = Math.hypot(x, y) ** 3, r2 = Math.hypot(x - 1, y) ** 3;
      return [-mu1 * x / r1 - mu2 * (x - 1) / r2 + (x - mu2) + 2 * vy, -mu1 * y / r1 - mu2 * y / r2 + y - 2 * vx];
    };
    let s = [xL1 - 1e-3, 0, -1e-3, 0];
    const pts = [[s[0], s[1], 0]], dt = 2e-4;
    for (let k = 0; k < 60000; k++) {
      const f = st => { const a = acc(st[0], st[1], st[2], st[3]); return [st[2], st[3], a[0], a[1]]; };
      const k1 = f(s), k2 = f(s.map((v, i) => v + k1[i] * dt / 2)), k3 = f(s.map((v, i) => v + k2[i] * dt / 2)), k4 = f(s.map((v, i) => v + k3[i] * dt));
      s = s.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
      if (k % 25 === 0) pts.push([s[0], s[1], k * dt]);
      if (Math.hypot(s[0], s[1]) <= Rd) { pts.push([s[0], s[1], k * dt]); break; }
    }
    return {pts, ang: Math.atan2(s[1], s[0]) / GR};
  }
  function texturaDisco(X) {
    const N = 512, c = document.createElement("canvas"); c.width = c.height = N;
    const ctx = c.getContext("2d"), img = ctx.createImageData(N, N), d = img.data;
    const Rout = X.Rout, Rin = X.Rin, Rs = X.R, Ts = X.T;
    const lTmin = Math.log10(Ts[Ts.length - 1]), lTmax = Math.log10(Math.max(...Ts));
    const pitch = Math.tan(25 * GR), A = X.amp, man = X.ang * GR;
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
      const s = Math.min(1, Math.max(0, (Math.log10(Math.max(T, 1)) - lTmin) / Math.max(lTmax - lTmin, 1e-6)));
      let I = 0.38 + 0.62 * Math.pow(s, 0.9);
      const u = r / Rout, phi = Math.atan2(y, x);
      if (u > 0.3 && A > 0) {
        const fase = 2 * (phi - 25 * GR + Math.log(u) / pitch);
        const amp = A * Math.pow((u - 0.3) / 0.7, 0.8);
        I *= Math.max(0.15, 1 + 2.2 * amp * (Math.pow(0.5 + 0.5 * Math.cos(fase), 5) * 3.0 - 0.74));
      }
      let hs = 0;
      if (X.mancha) { const dx = x - Rout * Math.cos(man), dy = y - Rout * Math.sin(man); hs = Math.exp(-(dx * dx + dy * dy) / (2 * (0.06 * Rout) ** 2)); }
      const borde = Math.min(1, (1 - u) / 0.03);
      d[o] = Math.min(1, col.r * I + 1.1 * hs) * 255; d[o + 1] = Math.min(1, col.g * I + 1.0 * hs) * 255; d[o + 2] = Math.min(1, col.b * I + 0.75 * hs) * 255;
      d[o + 3] = 255 * Math.min(1, (0.8 + 0.2 * s + hs) * borde);
    }
    ctx.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  }
  // perfil de Shakura y Sunyaev: T⁴ = 3GMṀ/(8πσR³)·(1 − √(Rin/R))
  function perfilT(M, mdot, Rin, Rout) {
    const Mk = M * MSOL_KG, Md = mdot * MSOL_KG / ANO_S, R = [], T = [];
    for (let k = 0; k < 80; k++) {
      const r = Rin * Math.pow(Rout / Rin, (k + 0.5) / 80), rm = r * UA_M;
      R.push(r); T.push(Math.pow(3 * G_SI * Mk * Md / (8 * Math.PI * SIGMA * rm ** 3) * Math.max(0, 1 - Math.sqrt(Rin / r)), 0.25));
    }
    return {R, T};
  }
  function radioInterno(c) { return esAg(c.tipo) ? 3 * radioSchw(c.M) : c.R; }
  // objetos 3D del disco de un acretor (todo en unidades de la separación, salvo si no hay compañera)
  function construirDisco(info) {
    const a = info.a, ca = D.cuerpos[Z.idx[a]], so = info.socio, M = Z.m[a];
    const grp = new THREE.Group(); grp.userData = {clave: Z.idx[a]};
    let escala = 1, Rout, mu1 = null, xL1 = null, est = null;
    if (so && !info.forz || (so && info.forz && so.fill > 0.3)) {
      mu1 = M / (M + Z.m[so.d]); xL1 = puntoL1(mu1);
      Rout = 0.9 * fEgg(M / Z.m[so.d]);          // 0,9 veces el lóbulo del acretor (radio de truncamiento por marea)
      escala = so.sep;
    } else if (ca.tipo === "agujero_sm") Rout = (ca.rdisco || 1e4) * G * M / (C * C);   // disco de un núcleo activo
    else Rout = Math.max(200 * radioInterno(ca), 1e-4);
    const Rin = radioInterno(ca) / escala;
    const pt = perfilT(M, ca.mdot || 1e-9, radioInterno(ca), Rout * escala);
    const X = {Rout, Rin, R: pt.R.map(r => r / escala), T: pt.T, amp: 0, ang: 0, mancha: false};
    let ch = null;
    if (mu1 != null && !info.forz) {
      ch = chorroL1(mu1, xL1, Rout);
      X.ang = ch.ang; X.mancha = true;
      const q = Z.m[so.d] / M; X.amp = 0.15 + 0.3 * Math.min(1, q / 2);
    } else if (mu1 != null) { const q = Z.m[so.d] / M; X.amp = 0.15 + 0.3 * Math.min(1, q / 2); }
    const rin = Math.max(Rin, Rout * 0.002);
    const disco = new THREE.Mesh(new THREE.RingGeometry(rin, Rout, 256, 8),
      new THREE.MeshBasicMaterial({map: texturaDisco(X), transparent: true, side: THREE.DoubleSide, depthWrite: false}));
    disco.renderOrder = 1; grp.add(disco);
    // donante deformada y lóbulos críticos
    if (mu1 != null) {
      const phiL1 = potencial(xL1, 0, 0, mu1);
      const cd = D.cuerpos[Z.idx[so.d]];
      const rd = Z.R[so.d] / so.sep;
      const phiDon = so.fill >= 1 ? phiL1 : potencial(1 - rd, 0, 0, mu1);
      if (rd > 0.01) {
        est = new THREE.Mesh(geometriaRadios(superficie(mu1, 1, phiDon, 1 - xL1 + 0.3, 24, 48), 1), new THREE.MeshBasicMaterial({color: colorTeff(cd.T)}));
        grp.add(est); grp.userData.donante = so.d;
      }
      const matL = new THREE.MeshBasicMaterial({color: 0x8fa3d8, wireframe: true, transparent: true, opacity: 0.16});
      const l1 = new THREE.Mesh(geometriaRadios(superficie(mu1, 1, phiL1, 1.2, 16, 32), 1), matL);
      const l2 = new THREE.Mesh(geometriaRadios(superficie(mu1, 0, phiL1, 1.2, 16, 32), 0), matL.clone());
      grp.add(l1, l2); grp.userData.lobulos = [l1, l2];
    }
    // chorro desde L1 con partículas
    if (ch) {
      const arr = new Float32Array(3 * ch.pts.length);
      ch.pts.forEach((p, k) => { arr[3 * k] = p[0]; arr[3 * k + 1] = p[1]; });
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(arr, 3));
      const linea = new THREE.Line(lg, new THREE.LineBasicMaterial({color: 0xffb060, transparent: true, opacity: 0.8}));
      grp.add(linea);
      const NP = 40, pg = new THREE.BufferGeometry();
      pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * NP), 3));
      const part = new THREE.Points(pg, new THREE.PointsMaterial({size: 4, sizeAttenuation: false, color: 0xffd08a, map: TEX_PUNTO, transparent: true, depthWrite: false}));
      part.frustumCulled = false; grp.add(part);
      grp.userData.chorro = {pts: ch.pts, part, linea, fase: Math.random()};
    }
    // partículas del disco
    const ND = 260, dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * ND), 3));
    const pd = new THREE.Points(dg, new THREE.PointsMaterial({size: 2.5, sizeAttenuation: false, color: 0xffe2b0, map: TEX_PUNTO, transparent: true, opacity: 0.8, depthWrite: false}));
    pd.frustumCulled = false; grp.add(pd);
    grp.userData.pd = {obj: pd, R: Array.from({length: ND}, () => Rout * (0.3 + 0.68 * Math.sqrt(Math.random()))), F: Array.from({length: ND}, () => Math.random() * DOSPI)};
    // chorros relativistas
    if (ca.chorros) {
      // longitud esquemática: 2,5 separaciones con compañera; sin ella (núcleo activo), 1,5 radios del disco
      const L = mu1 != null ? 2.5 : 1.5 * Rout, jg = new THREE.Group();
      for (const s of [1, -1]) {
        const cono = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * L / 2.5, 0.004, L, 32, 1, true),
          new THREE.MeshBasicMaterial({color: 0x9cc8ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
        cono.rotation.x = s > 0 ? Math.PI / 2 : -Math.PI / 2; cono.position.z = s * L / 2; jg.add(cono);
      }
      const NK = 24, kg = new THREE.BufferGeometry();
      kg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * NK), 3));
      const nudos = new THREE.Points(kg, new THREE.PointsMaterial({size: 5, sizeAttenuation: false, color: 0xcfe4ff, map: TEX_PUNTO, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}));
      nudos.frustumCulled = false; jg.add(nudos);
      grp.add(jg); grp.userData.jet = {jg, nudos, L};
    }
    grp.userData.escala0 = escala; grp.userData.conSocio = mu1 != null; grp.userData.mu1 = mu1;
    grp.userData.datos = {Rout: Rout * escala, Rin: radioInterno(ca), Tmax: Math.max(...pt.T), amp: X.amp, ang: X.ang, mancha: X.mancha, xL1};
    return grp;
  }

  // ------------------------------------------------------------ escena
  const pag = (k, out) => { out[0] = Z.X[3 * k]; out[1] = Z.X[3 * k + 2]; out[2] = -Z.X[3 * k + 1]; return out; };   // simulación → página
  const pagV = (v, out) => { out[0] = v[0]; out[1] = v[2]; out[2] = -v[1]; return out; };
  function colorCuerpo(c) {
    if (esAg(c.tipo)) return "#d0d0d0";
    if (TIPOS[c.tipo].col) return TIPOS[c.tipo].col;
    return "#" + colorTeff(c.T).getHexString();
  }
  let gDiscos = null;
  function construirEscena(conservarCamara) {
    vaciar(grupo); grupo.position.set(0, 0, 0);
    vaciar(g); grupo.add(g);
    const n = Z.n;
    mallas = []; etq = []; lineas = []; anillos = [];
    for (let k = 0; k < n; k++) {
      const c = D.cuerpos[Z.idx[k]], col = new THREE.Color(colorCuerpo(c));
      const mat = esAg(tipoK(k)) ? new THREE.MeshBasicMaterial({color: 0x000000}) : esPl(c.tipo) ? new THREE.MeshStandardMaterial({color: col, roughness: 1}) : new THREE.MeshBasicMaterial({color: col});
      const m = new THREE.Mesh(GEO_ESFERA, mat); g.add(m); mallas.push(m);
      if (esAg(tipoK(k))) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: TEX_ANILLO, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}));
        g.add(sp); anillos.push(sp);
      } else anillos.push(null);
      const l = etiqueta(c.nombre, esPl(c.tipo) ? "" : "st"); g.add(l); etq.push(l);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * (MAX_EST + 2)), 3));
      const ln = new THREE.Line(lg, new THREE.LineBasicMaterial({color: col, transparent: true, opacity: 0.55}));
      ln.frustumCulled = false; g.add(ln); lineas.push(ln);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    const cols = new Float32Array(3 * n);
    for (let k = 0; k < n; k++) new THREE.Color(colorCuerpo(D.cuerpos[Z.idx[k]])).toArray(cols, 3 * k);
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    puntos = new THREE.Points(geo, new THREE.PointsMaterial({size: 7, sizeAttenuation: false, vertexColors: true, map: TEX_PUNTO, transparent: true, depthWrite: false, alphaTest: 0.05}));
    puntos.frustumCulled = false; puntos.renderOrder = 2; g.add(puntos);
    gDiscos = new THREE.Group(); g.add(gDiscos);
    U.estelas = Array.from({length: n}, () => []); U.estN = 0; U.dtEst = null;
    U.restosM = null; U.restosC = null; if (U.restos) U.restos.nuevo = true;
    // extensión: percentil 90 de las distancias al centro
    if (!conservarCamara) {
      const ds = [], p = [0, 0, 0];
      for (let k = 0; k < n; k++) { pag(k, p); ds.push(Math.hypot(p[0], p[1], p[2]) + Z.R[k]); }
      ds.sort((a, b) => a - b);
      // con pocos cuerpos, el más lejano; con muchos, el percentil 90 (para que un cuerpo muy alejado no lo domine)
      U.ext = Math.max(ds.length <= 6 ? ds[ds.length - 1] : ds[Math.floor(0.9 * (ds.length - 1))], 1e-6) * 1.3;
    }
    menusVista();
    $("hudT").textContent = D.titulo || "Sistema a medida";
    $("hudS").textContent = `${n} ${n === 1 ? "cuerpo" : "cuerpos"}; integración de N cuerpos en directo (Hermite de 4.º orden)`;
    evaluarDiscos(); sincronizarDiscos();
    MODOS.edi.visibilidad();
    $("load").style.display = n ? "none" : "grid";
    if (!n) $("load").textContent = "Elige una plantilla o añade un cuerpo.";
    if (!conservarCamara) vistaE("oblicua");
  }
  function sincronizarDiscos() {
    const activos = new Map([...Z.discos.entries()].filter(([, v]) => v.activo));
    for (const h of [...gDiscos.children]) {
      const cl = h.userData.clave, info = activos.get(cl);
      const sig2 = info ? `${info.socio ? Z.idx[info.socio.d] : -1}|${Z.m[info.a].toPrecision(6)}|${info.forz}` : null;
      if (!info || h.userData.firma !== sig2) { vaciar(h); gDiscos.remove(h); }
    }
    for (const [cl, info] of activos) {
      if (gDiscos.children.some(h => h.userData.clave === cl)) continue;
      const grp = construirDisco(info);
      grp.userData.firma = `${info.socio ? Z.idx[info.socio.d] : -1}|${Z.m[info.a].toPrecision(6)}|${info.forz}`;
      gDiscos.add(grp);
    }
  }
  const EJE_X = new THREE.Vector3(1, 0, 0);
  const mB = new THREE.Matrix4(), qB = new THREE.Quaternion(), pt = [0, 0, 0], pt2 = [0, 0, 0], cc = [0, 0, 0];
  function actualizarE(dt) {
    if (!Z.n) return;
    if (S.juega) avanzar(S.t); else if (Math.abs(S.t - Z.t) > 0) avanzar(S.t);
    if (Z.limitado) S.t = Z.t;
    if (Z.pasos % 8 === 0 || true) { evaluarDiscos(); sincronizarDiscos(); }
    const n = Z.n, kR = S.ks;
    if (U.centro >= 0 && U.centro < n) { pag(U.centro, cc); grupo.position.set(-cc[0], -cc[1], -cc[2]); } else { cc[0] = cc[1] = cc[2] = 0; grupo.position.set(0, 0, 0); }
    const pa = puntos.geometry.attributes.position.array;
    let brillo = -1, kl = -1;
    for (let k = 0; k < n; k++) {
      pag(k, pt);
      pa[3 * k] = pt[0]; pa[3 * k + 1] = pt[1]; pa[3 * k + 2] = pt[2];
      mallas[k].position.set(pt[0], pt[1], pt[2]);
      mallas[k].scale.setScalar(Math.max(Z.R[k], 1e-12) * kR);
      etq[k].position.set(pt[0], pt[1], pt[2]);
      const L = lum(D.cuerpos[Z.idx[k]]); if (L > brillo) { brillo = L; kl = k; }
      mallas[k].visible = true;
      let fx = 1, fy = 1;
      if (U.ring && U.ring.clave === Z.idx[k]) {          // oscilación amortiguada del horizonte tras la fusión (cualitativa, frenada para verla)
        const s = (performance.now() - U.ring.t0) / 1000;
        if (s > 6) U.ring = null;
        else { const A = 0.35 * Math.exp(-s / 1.3) * Math.cos(DOSPI * 1.2 * s); fx = 1 + A; fy = 1 - A; }
      }
      mallas[k].scale.set(Math.max(Z.R[k], 1e-12) * kR * fx, Math.max(Z.R[k], 1e-12) * kR * fy, Math.max(Z.R[k], 1e-12) * kR * fx);
      if (anillos[k]) { const s = 2 * 2.6 * 1.3 * Math.max(Z.R[k], 1e-12) * kR; anillos[k].position.set(pt[0], pt[1], pt[2]); anillos[k].scale.set(s * fx, s * fy, 1); }
    }
    puntos.geometry.attributes.position.needsUpdate = true;
    if (kl >= 0) { pag(kl, pt); luz.position.set(pt[0] - cc[0], pt[1] - cc[1], pt[2] - cc[2]); }
    // estelas: relativas al cuerpo en que se centra la vista
    const vu = vueltasEstelaE();
    if (U.estN === 0) { registrarEstelas(true); U.estN++; }
    for (let k = 0; k < n; k++) {
      const ln = lineas[k], e = U.estelas[k], arr = ln.geometry.attributes.position.array;
      const Lest = Math.min(MAX_EST, Math.round(vu * 64));
      const i0 = Math.max(0, e.length - Lest); let c = 0;
      for (let i = i0; i < e.length; i++) { arr[3 * c] = e[i][0] + cc[0]; arr[3 * c + 1] = e[i][1] + cc[1]; arr[3 * c + 2] = e[i][2] + cc[2]; c++; }
      pag(k, pt); arr[3 * c] = pt[0]; arr[3 * c + 1] = pt[1]; arr[3 * c + 2] = pt[2]; c++;     // hasta la posición actual
      ln.geometry.setDrawRange(0, c); ln.geometry.attributes.position.needsUpdate = true;
      ln.visible = $("oOr").checked && vu > 0;
    }
    // discos
    const dts = S.juega ? (S.atras ? -1 : 1) * S.vel * dt : 0;
    for (const grp of gDiscos.children) {
      const info = Z.discos.get(grp.userData.clave); if (!info) continue;
      const a = info.a; pag(a, pt);
      let esc = 1, om = 0;
      if (grp.userData.conSocio && info.socio) {
        const so = info.socio; pag(so.d, pt2);
        const ex = v3.set(pt2[0] - pt[0], pt2[1] - pt[1], pt2[2] - pt[2]); const sep = ex.length(); ex.normalize();
        const h = pagV(so.h, [0, 0, 0]); const ez = v3c.set(h[0], h[1], h[2]).normalize();
        const ey = v3b.crossVectors(ez, ex).normalize(); ez.crossVectors(ex, ey);
        mB.makeBasis(ex, ey, ez); qB.setFromRotationMatrix(mB);
        esc = sep; om = Math.hypot(so.h[0], so.h[1], so.h[2]) / (sep * sep);
        if (grp.userData.donante != null) { const kd = grp.userData.donante; if (kd < n) mallas[kd].visible = false; }
      } else qB.setFromAxisAngle(EJE_X, -Math.PI / 2);     // disco en el plano de referencia (normal = z de la simulación)
      grp.position.set(pt[0], pt[1], pt[2]); grp.quaternion.copy(qB); grp.scale.setScalar(esc);
      const ch = grp.userData.chorro;
      if (ch) {
        const pts = ch.pts, NP = ch.part.geometry.attributes.position.count, tMax = pts[pts.length - 1][2] || 1;
        ch.fase = ((ch.fase + dts * om / tMax) % 1 + 1) % 1;
        const arr = ch.part.geometry.attributes.position.array;
        for (let k = 0; k < NP; k++) {
          const s = ((ch.fase + k / NP) % 1) * (pts.length - 1), i0 = Math.floor(s), fr = s - i0, i1 = Math.min(i0 + 1, pts.length - 1);
          arr[3 * k] = pts[i0][0] * (1 - fr) + pts[i1][0] * fr; arr[3 * k + 1] = pts[i0][1] * (1 - fr) + pts[i1][1] * fr; arr[3 * k + 2] = 0;
        }
        ch.part.geometry.attributes.position.needsUpdate = true;
      }
      const pd = grp.userData.pd, GM = G * Z.m[a], arr = pd.obj.geometry.attributes.position.array;
      for (let k = 0; k < pd.R.length; k++) {
        const r = pd.R[k] * esc;
        pd.F[k] += (Math.sqrt(GM / (r * r * r)) - om) * dts;
        arr[3 * k] = pd.R[k] * Math.cos(pd.F[k]); arr[3 * k + 1] = pd.R[k] * Math.sin(pd.F[k]); arr[3 * k + 2] = 0;
      }
      pd.obj.geometry.attributes.position.needsUpdate = true;
      const jt = grp.userData.jet;
      if (jt) {
        jt.jg.visible = $("oJe").checked;
        const ka = jt.nudos.geometry.attributes.position.array, NK = ka.length / 3, ph = (performance.now() / 1500) % 1;
        for (let k = 0; k < NK; k++) { const s = k % 2 ? 1 : -1, u = ((Math.floor(k / 2) / (NK / 2)) + ph) % 1; ka[3 * k] = 0; ka[3 * k + 1] = 0; ka[3 * k + 2] = s * u * jt.L; }
        jt.nudos.geometry.attributes.position.needsUpdate = true;
      }
      grp.children[0].visible = $("oDi").checked; grp.userData.pd.obj.visible = $("oDi").checked;
      if (grp.userData.lobulos) grp.userData.lobulos.forEach(l => l.visible = $("oRo").checked);
      if (ch) { ch.part.visible = ch.linea.visible = $("oL1").checked; }
    }
    // restos de una disrupción de marea
    const Rs = U.restos;
    if (Rs) {
      if (Rs.nuevo || !U.restosM) {
        if (U.restosM) { g.remove(U.restosM); U.restosM.geometry.dispose(); }
        const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(Rs.P.length), 3));
        U.restosM = new THREE.Points(rg, new THREE.PointsMaterial({size: 2.5, sizeAttenuation: false, color: 0xffc890, map: TEX_PUNTO, transparent: true, opacity: 0.85, depthWrite: false}));
        U.restosM.frustumCulled = false; g.add(U.restosM); Rs.nuevo = false;
        if (U.restosC) g.remove(U.restosC);
        U.restosC = new THREE.Group();
        for (const c of Rs.conicas || []) {
          const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(c.pts, 3));
          const ln = new THREE.Line(lg, new THREE.LineDashedMaterial({color: c.tipo === "lig" ? 0x7fb4ff : c.tipo === "par" ? 0xffffff : 0xffa060, dashSize: c.rm / 120, gapSize: c.rm / 160, transparent: true, opacity: 0.6}));
          ln.computeLineDistances(); ln.frustumCulled = false; U.restosC.add(ln);
        }
        g.add(U.restosC);
      }
      const kb = Z.idx.indexOf(Rs.clave);
      if (kb >= 0) {
        avanzarRestos(Z.t);
        pag(kb, pt);
        const arr = U.restosM.geometry.attributes.position.array, N = Rs.P.length / 3;
        for (let k = 0; k < N; k++) { arr[3 * k] = pt[0] + Rs.P[3 * k]; arr[3 * k + 1] = pt[1] + Rs.P[3 * k + 2]; arr[3 * k + 2] = pt[2] - Rs.P[3 * k + 1]; }
        U.restosM.geometry.attributes.position.needsUpdate = true;
        U.restosM.visible = Z.t >= Rs.t - 1e-9;
        if (U.restosC) { U.restosC.position.set(pt[0], pt[1], pt[2]); U.restosC.visible = U.restosM.visible && $("oOr").checked; }
      }
    } else if (U.restosM) { g.remove(U.restosM); U.restosM.geometry.dispose(); U.restosM = null; if (U.restosC) { g.remove(U.restosC); U.restosC = null; } }
    // registro para las curvas
    if (S.juega && (U.buf.length === 0 || Z.t !== U.buf[U.buf.length - 1][0])) {
      const k = U.curva < n ? U.curva : -1;
      let d = NaN, e = NaN, aos = NaN, vr = NaN, va = NaN, rJ = NaN, vrJ = NaN;
      if (k > 0) {
        const c = D.cuerpos[Z.idx[k]], pk = c.padre >= 0 ? Z.idx.indexOf(c.padre) : -2;
        const rel = pk !== -1 ? relativo(k, pk) : null;
        if (rel) {
          d = Math.hypot(rel.r[0], rel.r[1], rel.r[2]); e = rel.el.e; if (rel.el.en < 0) aos = rel.el.a;
          va = Math.hypot(rel.v[0], rel.v[1], rel.v[2]) * KMS; vr = (rel.r[0] * rel.v[0] + rel.r[1] * rel.v[1] + rel.r[2] * rel.v[2]) / d * KMS;
        }
        const J = relativoJacobi(k);
        if (J) { rJ = Math.hypot(...J.r); vrJ = (J.r[0] * J.v[0] + J.r[1] * J.v[1] + J.r[2] * J.v[2]) / rJ * KMS; }
      }
      U.buf.push([Z.t, d, Z.n > 1 ? Math.abs((energia() - Z.E0) / Z.E0) : NaN, e, aos, vr, va, rJ, vrJ]);
      if (U.buf.length > 4000) U.buf.shift();
    }
  }

  // ------------------------------------------------------------ curvas
  const cvC = $("cvC"), gc = cvC.getContext("2d");
  function curvasE() {
    if (!$("oCu").checked) return;
    const w = cvC.clientWidth, h = cvC.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    if (cvC.width !== Math.round(w * dpr)) { cvC.width = Math.round(w * dpr); cvC.height = Math.round(h * dpr); }
    gc.setTransform(dpr, 0, 0, dpr, 0, 0); gc.clearRect(0, 0, w, h);
    const B0 = U.buf; if (B0.length < 2) return;
    if ($("eGraf").value !== "t") { faseE(w, h); return; }
    const B = B0.length > 900 ? B0.slice(-900) : B0;
    const x0 = 64, x1 = w - 10, yA = [8, h / 2 - 6], yB = [h / 2 + 10, h - 16];
    const t0 = B[0][0], t1 = B[B.length - 1][0], xs = t => x0 + (x1 - x0) * (t - t0) / Math.max(t1 - t0, 1e-12);
    gc.font = "11px Inter, sans-serif"; gc.lineWidth = 1.2;
    const panel = (y, idx, titulo, col, log, idx2, col2) => {
      let lo = Infinity, hi = -Infinity;
      for (const b of B) for (const ii of idx2 ? [idx, idx2] : [idx]) { let v = b[ii]; if (log) v = Math.log10(Math.max(v, 1e-17)); if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
      gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, y[0], x1 - x0, y[1] - y[0]);
      gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText(titulo, x0 + 6, y[0] + 12);
      if (!isFinite(lo)) return;
      if (hi - lo < 1e-12) { hi += 0.5 * (Math.abs(hi) || 1); lo -= 0.5 * (Math.abs(lo) || 1); }
      const et = v => log ? "10^" + fmt(v, 1) : sig(v, 3);
      gc.textAlign = "right"; gc.fillText(et(hi), x0 - 4, y[0] + 9); gc.fillText(et(lo), x0 - 4, y[1]);
      for (const [ii, cc2] of idx2 ? [[idx, col], [idx2, col2]] : [[idx, col]]) {
        gc.strokeStyle = cc2; gc.beginPath(); let pen = false;
        for (const b of B) {
          let v = b[ii]; if (log) v = Math.log10(Math.max(v, 1e-17));
          if (!isFinite(v)) { pen = false; continue; }
          const X = xs(b[0]), Y = y[1] - (y[1] - y[0]) * (v - lo) / (hi - lo);
          pen ? gc.lineTo(X, Y) : gc.moveTo(X, Y); pen = true;
        }
        gc.stroke();
      }
    };
    const k = U.curva < Z.n ? U.curva : -1;
    const c = k > 0 ? D.cuerpos[Z.idx[k]] : null;
    const cen = c ? (c.padre >= 0 && Z.idx.includes(c.padre) ? D.cuerpos[c.padre].nombre : "el centro de masas de los anteriores") : "";
    panel(yA, 1, c ? `Distancia de ${c.nombre} a ${cen} (rojo) y semieje mayor osculador (amarillo), ua` : "Distancia (elige un cuerpo)", "#f0605a", false, 4, "#e8c547");
    panel(yB, 2, (Z.Erad || Z.Edrag ? "|ΔE/E₀| sumando la energía radiada y la disipada" : "Error relativo de la energía |ΔE/E₀|") +
      (Z.hayPN ? " (con 1PN, los picos en el pericentro son del orden 2PN despreciado, no del integrador)" : " (comprobación del integrador)"), "#58a6ff", true);
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left"; gc.fillText("t = " + textoDuracion(t0), x0, h - 3);
    gc.textAlign = "right"; gc.fillText("t = " + textoDuracion(t1), x1, h - 3);
  }

  // espacio de fases del cuerpo de las curvas respecto a su cuerpo central: (r, v_r) es la proyección sobre el par
  // conjugado (r, p_r = m·dr/dt); (r, |v|) solo refleja la conservación de la energía
  function faseE(w, h) {
    const B = U.buf, fase = true, ix = 7, iy = 8;
    const x0 = 70, x1 = w - 14, y0 = 10, y1 = h - 22;
    let xl = Infinity, xh = -Infinity, yl = Infinity, yh = -Infinity;
    for (const b of B) if (isFinite(b[ix]) && isFinite(b[iy])) { xl = Math.min(xl, b[ix]); xh = Math.max(xh, b[ix]); yl = Math.min(yl, b[iy]); yh = Math.max(yh, b[iy]); }
    gc.strokeStyle = "#1f2640"; gc.strokeRect(x0, y0, x1 - x0, y1 - y0);
    const k = U.curva < Z.n ? U.curva : -1, c = k > 0 ? D.cuerpos[Z.idx[k]] : null;
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "left";
    const cen = c && c.padre >= 0 ? D.cuerpos[c.padre] : null;
    gc.fillText(c ? `Espacio de fases de ${c.nombre}: velocidad radial v_r (km/s) frente a r (ua), respecto al c. de masas de ${cen ? cen.nombre + " y los cuerpos interiores" : "los cuerpos anteriores"} (Jacobi)` : "Elige un cuerpo", x0 + 6, y0 + 12);
    if (!isFinite(xl)) return;
    // escala mínima: ±1 % de r medio y de la velocidad orbital; sin ella, una órbita casi circular llenaría el
    // recuadro con oscilaciones de metros por segundo (perturbaciones y ruido numérico) que no se ven en la animación
    const MJ = ((k > 0 && relativoJacobi(k)) || {M: 0}).M + (Z.m[k] || 0);
    let vm = 0, nv = 0; for (const b of B) if (isFinite(b[ix])) { vm += Math.sqrt(G * MJ / b[ix]) * KMS; nv++; if (nv > 50) break; }
    vm = nv ? vm / nv : 0;
    if ($("eAjus").checked) { if (xh - xl < 1e-12) { xh += 1e-9; xl -= 1e-9; } if (yh - yl < 1e-12) { yh += 1e-9; yl -= 1e-9; } }
    else {
      const rc = 0.5 * (xl + xh), dr = Math.max(0.5 * (xh - xl), 0.01 * rc, 1e-12); xl = rc - dr; xh = rc + dr;
      const m = Math.max(Math.abs(yl), Math.abs(yh), 0.01 * vm, 1e-9); yl = -m; yh = m;
    }
    const px = (xh - xl) * 0.04, py = (yh - yl) * 0.06; xl -= px; xh += px; yl -= py; yh += py;
    const X = v => x0 + (x1 - x0) * (v - xl) / (xh - xl), Y = v => y1 - (y1 - y0) * (v - yl) / (yh - yl);
    gc.textAlign = "right"; gc.fillText(sig(yh, 3), x0 - 4, y0 + 9); gc.fillText(sig(yl, 3), x0 - 4, y1);
    const nd = Math.min(12, Math.max(3, Math.ceil(Math.log10(Math.abs(xh + xl) / Math.max(xh - xl, 1e-300))) + 2));
    gc.textAlign = "left"; gc.fillText(sig(xl, nd), x0, h - 6); gc.textAlign = "right"; gc.fillText(sig(xh, nd), x1, h - 6);
    if (fase && yl < 0 && yh > 0) { gc.strokeStyle = "#2a3354"; gc.beginPath(); gc.moveTo(x0, Y(0)); gc.lineTo(x1, Y(0)); gc.stroke(); }
    // los puntos antiguos, más tenues
    const n = B.length, col = c ? new THREE.Color(colorCuerpo(c)) : new THREE.Color(0xffffff), rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
    gc.lineWidth = 1.2;
    // puntos y no segmentos: con la animación rápida hay pocas muestras por órbita y las cuerdas falsearían la curva
    for (let i = 0; i < n; i++) {
      const b = B[i];
      if (!isFinite(b[ix]) || !isFinite(b[iy])) continue;
      gc.fillStyle = `rgba(${rgb},${(0.2 + 0.8 * i / n).toFixed(3)})`;
      gc.fillRect(X(b[ix]) - 1, Y(b[iy]) - 1, 2, 2);
    }
    const u = B[n - 1];
    if (isFinite(u[ix]) && isFinite(u[iy])) { gc.fillStyle = "#ffffff"; gc.beginPath(); gc.arc(X(u[ix]), Y(u[iy]), 3.5, 0, DOSPI); gc.fill(); }
    gc.fillStyle = "#9aa3c0"; gc.textAlign = "center";
    gc.fillText(`últimos ${n} fotogramas (${textoDuracion(B[n - 1][0] - B[0][0])}); una muestra por fotograma; los puntos más recientes, más intensos`, (x0 + x1) / 2, h - 6);
  }

  // ------------------------------------------------------------ vista, selección y fichas
  function vistaE(tipo) {
    const D2 = U.ext * 2.6;
    ctl.target.set(0, 0, 0);
    if (tipo === "tierra") camara.position.set(0, 1e-4 * D2, D2);
    else if (tipo === "polar") camara.position.set(1e-4 * D2, D2, 1e-4 * D2);
    else camara.position.set(D2 * 0.45, D2 * 0.6, D2 * 0.7);
    ctl.update();
  }
  function visibilidadE() {
    const nm = $("oNm").checked;
    etq.forEach(l => l.element.style.display = nm ? "" : "none");
    $("curvas").style.display = $("oCu").checked ? "block" : "none";
  }
  function clicE(mx, my, r) {
    let mejor = -1, dm = 16;
    const pa = puntos ? puntos.geometry.attributes.position.array : [];
    for (let k = 0; k < Z.n; k++) {
      v3.set(pa[3 * k], pa[3 * k + 1], pa[3 * k + 2]).add(grupo.position).project(camara);
      if (v3.z > 1) continue;
      const d = Math.hypot((v3.x + 1) / 2 * r.width - mx, (1 - v3.y) / 2 * r.height - my);
      if (d < dm) { dm = d; mejor = k; }
    }
    if (mejor >= 0) { U.vivo = mejor; fichaViva(true); U.sel = Z.idx[mejor]; U.mostrar = true; lista(); formulario(); }
  }
  function textoMasa(c, M) {
    if (esPl(c.tipo)) return `${sig(M / MTIE, 3)} M⊕`;
    return M >= 1e4 ? `${sig(M / 1e6, 3)} millones de M☉` : `${sig(M, 3)} M☉`;
  }
  function textoRadio(c, R) {
    if (esPl(c.tipo)) return `${sig(R / RTIE, 3)} R⊕`;
    if (esComp(c.tipo)) return R / KM > 1e6 ? `${sig(R, 3)} ua` : `${sig(R / KM, 3)} km`;
    return `${sig(R / RSOL, 3)} R☉`;
  }
  function fichaViva(forzar) {
    $("hudF").textContent = Z.n ? `t = ${textoDuracion(Z.t)}${Z.limitado ? " (el cálculo no llega a la velocidad pedida)" : ""}` : "";
    const k = U.vivo;
    if (k == null || k >= Z.n || (!forzar && $("info").style.display !== "block")) return;
    const c = D.cuerpos[Z.idx[k]];
    const fil = [["Tipo", TIPOS[c.tipo].nom], ["Masa", textoMasa(c, Z.m[k])], [esAg(c.tipo) ? "Radio de Schwarzschild" : "Radio", textoRadio(c, Z.R[k])]];
    if (c.T && !esAg(c.tipo)) fil.push(["Temperatura", `${sig(c.T, 3)} K`]);
    if (Z.idx[k] > 0) {
      const pk = c.padre >= 0 ? Z.idx.indexOf(c.padre) : -2;
      const rel = pk !== -1 ? relativo(k, pk) : null;
      if (rel) {
        const nomP = pk >= 0 ? nom(pk) : "el centro de masas de los anteriores";
        const d = Math.hypot(rel.r[0], rel.r[1], rel.r[2]), v = Math.hypot(rel.v[0], rel.v[1], rel.v[2]);
        fil.push([`Distancia a ${nomP}`, `${sig(d, 4)} ua`], ["Velocidad relativa", `${sig(v * 1.495978707e8 / 86400, 4)} km/s`]);
        if (rel.el.en < 0) {
          const P = periodo(rel.el.a, rel.Mp + Z.m[k]);
          fil.push(["Semieje mayor osculador", `${sig(rel.el.a, 4)} ua`], ["Excentricidad", fmt(rel.el.e, 3)], ["Inclinación", fmt(rel.el.i / GR, 1) + "°"], ["Periodo", textoDuracion(P)]);
          if (rel.el.e > 1e-3) fil.push(["Longitud del pericentro ϖ (osculadora)", fmt(((Math.atan2(rel.el.ev[1], rel.el.ev[0]) / GR) % 360 + 360) % 360, 3) + "°"]);
        } else fil.push(["Órbita", "no ligada"]);
        const eps = G * (rel.Mp + Z.m[k]) / (d * C * C);
        if (pk >= 0) {
          const corr = D.relat === false ? "ninguna (desactivada)" : eps < EPS_PN ? "ninguna (< 10⁻⁵)" : esCompEstr(tipoK(k)) && esCompEstr(tipoK(pk)) ? "1PN y 2,5PN" : "1PN";
          fil.push(["GM/(rc²)", `${sig(eps, 2)}; corrección: ${corr}`]);
          if (rel.el.en < 0) {
            const dw = 6 * Math.PI * G * (rel.Mp + Z.m[k]) / (C * C * rel.el.a * (1 - rel.el.e ** 2)) / GR;
            if (eps >= EPS_PN) fil.push(["Precesión 1PN prevista", dw >= 1 ? `${sig(dw, 3)}° por órbita` : `${sig(dw * 3600, 3)}″ por órbita`]);
          }
          if (D.relat !== false && esCompEstr(tipoK(k)) && esCompEstr(tipoK(pk))) fil.push(["Tiempo hasta la fusión (Peters, circular)", textoDuracion(tFusion(k, pk).t)]);
        }
      }
    }
    const st = Z.arr[Z.idx[k]];
    if (st) { const conv = MSOL_G * (UA_CM / 86400) ** 2; fil.push(["Cruces del disco", `${st.n}; gas barrido ${sig(st.M, 2)} M☉; energía depositada ${sig(st.E * conv, 2)} erg = ${sig(st.E / (G * Z.m[k] ** 2 / Z.R[k]), 2)} Gm²/R`]); }
    const disco = [...Z.discos.values()].find(x => x.a === k && x.activo);
    let nota = TIPOS[c.tipo].nota ? `<div class="nota">${TIPOS[c.tipo].nota}</div>` : "";
    if (disco) {
      const gd = gDiscos.children.find(h => h.userData.clave === Z.idx[k]);
      const dd = gd ? gd.userData.datos : null;
      if (dd) fil.push(["Disco: radio exterior", `${sig(dd.Rout, 3)} ua`], ["Disco: temperatura máxima", `${sig(dd.Tmax, 3)} K`], ["Tasa de acreción", `${sig(c.mdot, 2)} M☉/año`]);
      nota += `<div class="nota">${disco.forz ? "Disco forzado (no hay desbordamiento del lóbulo de Roche)." : `Disco alimentado por ${nom(disco.socio.d)}, que llena su lóbulo de Roche (factor ${fmt(disco.socio.fill, 2)}).`} Espirales de marea m = 2 esquemáticas; temperatura de Shakura y Sunyaev.</div>`;
    }
    const html = `<b>${c.nombre}</b><table>${fil.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join("")}</table>${nota}`;
    if (forzar) { mostrarInfo(html); $("info").querySelector(".x").onclick = () => { $("info").style.display = "none"; U.vivo = null; }; }
    else { const el = $("info"); const x = el.querySelector(".x"); el.innerHTML = ""; el.appendChild(x); el.insertAdjacentHTML("beforeend", html); }
  }
  function ficha() {
    const av = Z.avisos.length ? `<h2>Avisos</h2><ul class="avisos">${Z.avisos.map(a => `<li>${a}</li>`).join("")}</ul>` : `<div class="nota">Sin avisos: ningún criterio de estabilidad, de Roche ni de marea se incumple en las condiciones iniciales.</div>`;
    const su = Z.sucesos.length ? `<h2>Sucesos</h2><ul class="avisos">${Z.sucesos.map(s => `<li><b>${textoDuracion(s.t)}</b>: ${s.texto}</li>`).join("")}</ul>` : "";
    $("ficha").innerHTML = `<div><b>${D.titulo || "Sistema a medida"}</b></div>${D.texto ? `<p style="margin:6px 0;font-size:13.5px">${D.texto}</p>` : ""}${av}${su}
      <div class="nota">Integración de N cuerpos (Hermite de 4.º orden, paso común adaptativo η = ${ETA}) ${D.relat === false ? "newtoniana: la relatividad está desactivada" : "con correcciones post-newtonianas por pares: 1PN donde GM/(rc²) > 10⁻⁵ y 2,5PN entre objetos compactos"}; masas y radios fijos salvo en los choques y fusiones. ${Z.n} cuerpos.</div>`;
  }

  // ------------------------------------------------------------ panel de edición
  function opcionesPadre(k) {
    let h = `<option value="-1">centro de masas de los anteriores</option>`;
    for (let j = 0; j < k; j++) h += `<option value="${j}">${D.cuerpos[j].nombre}</option>`;
    return h;
  }
  function lista() {
    const L = D.cuerpos;
    $("eLista").innerHTML = L.map((c, k) => {
      const vivo = Z.idx.includes(k);
      const donde = k === 0 ? "centro" : `${c.padre >= 0 ? "alrededor de " + (L[c.padre] ? L[c.padre].nombre : "?") : "alrededor del centro de masas"}, a = ${sig(c.a, 3)} ua`;
      return `<button data-k="${k}" class="${k === U.sel ? "sel" : ""}"><span><span style="color:${colorCuerpo(c)}">●</span> ${c.nombre}${vivo ? "" : " <span class='sup'>(eliminado de la simulación)</span>"}</span><span class="c">${CORTO[c.tipo]}${k ? " · " + donde : ""}</span></button>`;
    }).join("");
    $("eLista").querySelectorAll("button").forEach(b => b.onclick = () => {
      const k = +b.dataset.k;
      if (U.mostrar && U.sel === k) U.mostrar = false; else { U.sel = k; U.mostrar = true; }
      lista(); formulario();
    });
    $("eNcuerpos").textContent = `${L.length} (pulsa uno para ver y cambiar sus datos)`;
    if (!U.mostrar) $("eLista").querySelectorAll("button.sel").forEach(b => b.classList.remove("sel"));
    opcionesCompactos();
    $("ePadre").innerHTML = (L.length ? opcionesPadre(L.length) : "") ;
    if (L.length) $("ePadre").value = String(U.sel >= 0 && U.sel < L.length ? U.sel : 0);
    $("ePadre").disabled = !L.length;
  }
  function campo(id, et, valor, paso, extra) {
    return `<label for="${id}">${et}</label><input class="num" id="${id}" type="number" step="${paso || "any"}" value="${valor}" ${extra || ""}>`;
  }
  const r6 = x => +(+x).toPrecision(6);
  // radio de Hill del cuerpo p (que a su vez gira alrededor de otro): R_H = a_p[M_p/(3(M + M_p))]^⅓
  function limiteRoche(p, c) {        // distancia a la que la marea de p deshace a c (fluido): 2,44 R_c (M_p/M_c)^⅓
    return c.R > 0 && c.M > 0 ? 2.44 * c.R * Math.cbrt(p.M / c.M) : null;
  }
  function radioHill(p) {
    const L = D.cuerpos, cp = L[p];
    if (!cp || p === 0) return null;
    const gp = cp.padre >= 0 && cp.padre < p ? L[cp.padre] : null, Mgp = gp ? gp.M : masaDe(L.slice(0, p));
    return cp.a * Math.cbrt(cp.M / (3 * (Mgp + cp.M)));
  }
  // semieje crítico de un satélite en unidades de R_H (Domingos, Winter y Yokoyama 2006, MNRAS 373, 1227):
  // directo 0,4895(1 − 1,0305 e_p − 0,2738 e_s); retrógrado 0,9309(1 − 1,0764 e_p − 0,9812 e_s)
  function limiteHill(ep, es, retro) {
    return Math.max(retro ? 0.9309 * (1 - 1.0764 * ep - 0.9812 * es) : 0.4895 * (1 - 1.0305 * ep - 0.2738 * es), 0);
  }
  // las opciones de disco, chorro desde L1, chorros relativistas y haz del púlsar solo tienen sentido con un
  // objeto compacto (enana blanca, estrella de neutrones o agujero negro)
  function opcionesCompactos() {
    if (MODO !== "edi") return;
    const hay = D.cuerpos.some(c => esComp(c.tipo)), ns = D.cuerpos.some(c => c.tipo === "neutrones");
    ["oDi", "oL1", "oJe"].forEach(id => { $(id).closest("label").hidden = !hay; });
    $("oPu").closest("label").hidden = !ns;
  }
  function formulario() {
    const k = U.sel, c = D.cuerpos[k];
    $("eSelBloque").hidden = !(c && U.mostrar);
    if (!c) { $("eForm").innerHTML = ""; $("eQuitar").disabled = true; return; }
    $("eSelTit").textContent = `${c.nombre} (${TIPOS[c.tipo].nom.toLowerCase()})`;
    $("eQuitar").disabled = false;
    const pl = esPl(c.tipo), comp = esComp(c.tipo);
    const uM = pl ? "M⊕" : "M☉", fM = pl ? MTIE : 1;
    const uR = pl ? "R⊕" : comp ? "km" : "R☉", fR = pl ? RTIE : comp ? KM : RSOL;
    let h = `<label for="fNom">Nombre</label><input class="num" id="fNom" value="${c.nombre.replace(/"/g, "&quot;")}">`;
    h += `<label for="fTipo">Tipo</label><select id="fTipo">${Object.entries(TIPOS).map(([t, v]) => `<option value="${t}" ${t === c.tipo ? "selected" : ""}>${v.nom}</option>`).join("")}</select>`;
    h += campo("fM", `Masa (${uM})`, r6(c.M / fM));
    if (!esAg(c.tipo)) h += campo("fR", `Radio (${uR})`, r6(c.R / fR));
    if (!pl && !esAg(c.tipo)) h += campo("fT", "Temperatura (K)", r6(c.T), 100);
    if (k > 0) {
      const Mp = c.padre >= 0 ? D.cuerpos[c.padre].M : masaDe(D.cuerpos.slice(0, k));
      h += `<label for="fPadre">Alrededor de</label><select id="fPadre">${opcionesPadre(k)}</select>`;
      h += campo("fA", "Semieje mayor a (ua)", r6(c.a)) + campo("fP", "Periodo (días)", r6(periodo(c.a, Mp + c.M)));
      var RH = c.padre > 0 && c.padre < k ? radioHill(c.padre) : null;
      if (RH) h += campo("fHill", `Semieje a en radios de Hill de ${D.cuerpos[c.padre].nombre}`, r6(c.a / RH), 0.01);
      var dRo = c.padre >= 0 && c.padre < k && c.R > 0 ? limiteRoche(D.cuerpos[c.padre], c) : null;
      if (dRo) h += campo("fRoche", `Semieje a en límites de Roche (${D.cuerpos[c.padre].nombre}–${c.nombre})`, r6(c.a / dRo), 0.1);
      h += campo("fE", "Excentricidad e", r6(c.e), 0.01, 'min="0" max="0.999"') + campo("fI", "Inclinación i (°)", r6(c.i), 1);
      h += campo("fW", "Nodo ascendente Ω (°)", r6(c.W), 1) + campo("fw", "Argumento del pericentro ω (°)", r6(c.w), 1) + campo("fM0", "Anomalía media inicial (°)", r6(c.M0), 1);
    }
    if (comp) {
      h += `<label for="fDisco">Disco de acreción</label><select id="fDisco"><option value="auto">si una estrella llena su lóbulo de Roche</option><option value="si">siempre</option><option value="no">nunca</option></select>`;
      h += campo("fMdot", "Tasa de acreción (M☉/año)", c.mdot, "any");
      if (c.tipo === "agujero_sm") {
        h += campo("fRd", "Radio exterior del disco (GM/c²)", c.rdisco || 1e4, "any") + campo("fAl", "Viscosidad α del disco", c.alfa || 0.1, "any");
      }
      h += `<label for="fJet">Chorros relativistas</label><select id="fJet"><option value="1">sí, cuando hay disco</option><option value="0">no</option></select>`;
    }
    $("eForm").innerHTML = h;
    const notaAGN = c.tipo === "agujero_sm" ? ` Ṁ de Eddington (eficiencia 0,1): ${sig(2.2e-8 * c.M, 2)} M☉/año. Con disco, cada cruce de una estrella o un planeta por su plano frena el cuerpo (arrastre impulsivo con la Σ de Shakura y Sunyaev).` : "";
    let notaHill = "";
    if (typeof RH !== "undefined" && RH) {
      const f = c.a / RH, retro = c.i > 90, lim = limiteHill(D.cuerpos[c.padre].e, c.e, retro);
      notaHill = ` Radio de Hill de ${D.cuerpos[c.padre].nombre}: ${sig(RH, 3)} ua. Semieje de ${c.nombre}: ${fmt(f, 3)} radios de Hill. Con las excentricidades actuales (e = ${fmt(D.cuerpos[c.padre].e, 3)} de ${D.cuerpos[c.padre].nombre}, e = ${fmt(c.e, 3)} de ${c.nombre}), una órbita ${retro ? "retrógrada" : "directa"} es estable hasta ${fmt(lim, 3)} radios de Hill (Domingos et al. 2006; con órbitas circulares, 0,489 directa y 0,931 retrógrada). ` +
        (f * (1 + c.e) > 1 ? "El apocentro queda fuera del radio de Hill: no puede seguir ligado. " : f > lim ? "Por encima del límite: inestable a largo plazo. " : f > 0.85 * lim ? "Cerca del límite. " : "Dentro del intervalo estable. ");
    }
    let notaRoche = "";
    if (typeof dRo !== "undefined" && dRo) {
      const q = c.a * (1 - c.e) / dRo;
      notaRoche = ` Límite de Roche (cuerpo fluido, 2,44 R (M/m)^⅓): ${sig(dRo, 3)} ua; el pericentro está a ${fmt(q, 2)} veces ese límite${q < 1 ? ": la marea lo deshace" : ""}. Para dos estrellas de masa parecida lo que importa es el lóbulo de Roche (Eggleton 1983), que se evalúa aparte.`;
    }
    $("eAyuda").innerHTML = (TIPOS[c.tipo].nota || "") + notaHill + notaRoche + notaAGN + (k > 0 ? (TIPOS[c.tipo].nota ? " " : "") + (RH || dRo ? "Al cambiar uno de a, el periodo, los radios de Hill o los límites de Roche se recalculan los demás." : "Al cambiar a se recalcula el periodo, y al revés.") + " Cualquier cambio reinicia la simulación." : "Es el cuerpo central: está en el origen. Cualquier cambio reinicia la simulación.");
    if (k > 0) $("fPadre").value = String(c.padre);
    if (comp) { $("fDisco").value = c.disco; $("fJet").value = c.chorros ? "1" : "0"; }
    const cambio = () => { guardarLocal(); reiniciar(); };
    const num = (id, f) => { const el = $(id); if (el) el.onchange = () => { const v = parseFloat(el.value); if (isFinite(v)) { f(v); cambio(); formulario(); } }; };
    $("fNom").onchange = () => { c.nombre = $("fNom").value.trim() || c.nombre; cambio(); };
    $("fTipo").onchange = () => { fijarFisica(c, $("fTipo").value); cambio(); formulario(); };
    num("fM", v => { c.M = Math.max(v, 0) * fM; if (esAg(c.tipo)) c.R = radioSchw(c.M); });
    num("fR", v => { c.R = Math.max(v, 0) * fR; });
    num("fT", v => { c.T = Math.max(v, 0); });
    if (k > 0) {
      $("fPadre").onchange = () => { c.padre = +$("fPadre").value; cambio(); formulario(); };
      const Mt = () => (c.padre >= 0 ? D.cuerpos[c.padre].M : masaDe(D.cuerpos.slice(0, k))) + c.M;
      num("fA", v => { c.a = Math.max(v, 1e-12); });
      num("fP", v => { c.a = semieje(Math.max(v, 1e-9), Mt()); });
      num("fE", v => { c.e = Math.min(Math.max(v, 0), 0.999); });
      num("fHill", v => { const R = radioHill(c.padre); if (R) c.a = Math.max(v, 1e-4) * R; });
      num("fRoche", v => { const d = limiteRoche(D.cuerpos[c.padre], c); if (d) c.a = Math.max(v, 1e-3) * d; });
      num("fI", v => { c.i = v; }); num("fW", v => { c.W = v; }); num("fw", v => { c.w = v; }); num("fM0", v => { c.M0 = v; });
    }
    if (comp) {
      $("fDisco").onchange = () => { c.disco = $("fDisco").value; cambio(); };
      num("fMdot", v => { c.mdot = Math.max(v, 1e-15); });
      num("fRd", v => { c.rdisco = Math.max(v, 10); }); num("fAl", v => { c.alfa = Math.min(Math.max(v, 1e-4), 1); });
      $("fJet").onchange = () => { c.chorros = $("fJet").value === "1"; cambio(); };
    }
    if (window.EDITOR_MUNDO) window.EDITOR_MUNDO.formulario(c, k);     // rotación, eje, albedo y color (js/mundo_editor.js)
  }
  function nombreLibre(base) {
    const usados = new Set(D.cuerpos.map(c => c.nombre));
    if (!usados.has(base)) return base;
    for (let n = 2; ; n++) if (!usados.has(`${base} ${n}`)) return `${base} ${n}`;
  }
  function anadir() {
    const tipo = $("eTipo").value, L = D.cuerpos, k = L.length;
    const c = nuevoCuerpo(tipo, nombreLibre(CORTO[tipo]));
    if (k > 0) {
      c.padre = +$("ePadre").value;
      const p = c.padre >= 0 ? L[c.padre] : null, Mp = p ? p.M : masaDe(L);
      const hermanos = L.filter((o, j) => j > 0 && o.padre === c.padre);
      const amax = hermanos.reduce((s, o) => Math.max(s, o.a * (1 + o.e)), 0);
      let a;
      if (!p) {                                   // alrededor del centro de masas: fuera de todo lo anterior
        a = 3 * Math.max(...L.map((o, j) => j ? o.a * (1 + o.e) : 0), 0.3);
      } else if (esPl(tipo) && esPl(p.tipo)) {    // luna: una décima del radio de Hill del planeta
        const gp = p.padre >= 0 ? L[p.padre] : null;
        const RH = c.padre > 0 ? p.a * Math.cbrt(p.M / (3 * ((gp ? gp.M : masaDe(L.slice(0, c.padre))) + p.M))) : 100 * p.R;
        a = Math.max(0.1 * RH, 3 * p.R);
      } else if (esPl(tipo)) {                    // planeta: zona templada de la estrella (o 0,5 ua)
        const Lp = lum(p);
        a = Lp > 0 ? Math.min(Math.max(Math.sqrt(Lp), 0.05), 50) : 0.5;
      } else if (esComp(p.tipo) && !esComp(tipo)) { // estrella junto a un objeto compacto: llenando su lóbulo de Roche
        a = c.R / fEgg(c.M / p.M) / 1.005;
      } else if (esComp(tipo) && !esComp(p.tipo) && !esPl(p.tipo)) {
        a = p.R / fEgg(p.M / c.M) / 1.005;
      } else if (esPl(p.tipo)) a = 50 * p.R;
      else a = Math.max(3 * (c.R + p.R) / fEgg(Math.min(c.M, p.M) / Math.max(c.M, p.M)), 0.05);
      if (amax > 0 && esPl(tipo)) a = Math.max(a, 1.6 * amax);
      c.a = a; c.M0 = (k * 137.5) % 360;
      if (!p && Mp === 0) c.a = 1;
    }
    L.push(c); U.sel = k; U.mostrar = true; D.titulo = D.titulo || "Sistema a medida";
    guardarLocal(); reiniciar(); formulario();
    $("dAnadir").open = false; $("dCuerpos").open = true;
  }
  function quitar() {
    const k = U.sel, L = D.cuerpos;
    if (!L[k]) return;
    L.splice(k, 1);
    for (const c of L) { if (c.padre === k) c.padre = k > 0 ? (L[k - 1] ? Math.min(k - 1, L.length - 1) : 0) : -1; else if (c.padre > k) c.padre--; }
    for (let j = 1; j < L.length; j++) if (L[j].padre >= j) L[j].padre = -1;
    U.sel = Math.min(k, L.length - 1);
    guardarLocal(); reiniciar(); formulario();
  }
  function menusVista() {
    const op = Z.idx.map((j, k) => `<option value="${k}">${D.cuerpos[j].nombre}</option>`).join("");
    $("eCentro").innerHTML = `<option value="-1">Centro de masas del sistema</option>` + op;
    $("eCentro").value = String(U.centro < Z.n ? U.centro : -1);
    $("eCurva").innerHTML = Z.idx.map((j, k) => k > 0 || j > 0 ? `<option value="${k}">${D.cuerpos[j].nombre}</option>` : "").join("");
    if (U.curva >= Z.n || U.curva < 1) U.curva = Math.min(1, Z.n - 1);
    $("eCurva").value = String(U.curva);
  }
  function cargarPlantilla(id) {
    const p = plantilla(id);
    D.titulo = p.titulo; D.texto = p.texto; D.cuerpos = p.cuerpos; D.plantilla = id; D.vel = p.vel;
    U.sel = 0; U.centro = -1; U.curva = 1; U.mostrar = false;
    $("ePlantAct").textContent = (PLANTILLAS.find(q => q[0] === id) || [0, id])[1];
    if (id === "precesion" || id === "gw150914" || id === "agn") { D.relat = true; }
    $("eRel").value = D.relat === false ? "0" : "1";
    $("ePlant").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === id));
    guardarLocal(); reiniciar(); formulario();
    velocidadInicial();
    history.replaceState(null, "", "#edi/" + id);
  }
  function velocidadInicial() {
    if (D.vel) { fijarVelocidad(D.vel); return; }
    // la órbita más amplia tarda unos 20 s
    let P = 365.25, amax = -1;
    D.cuerpos.forEach((c, k) => {
      if (!k) return;
      const Mp = c.padre >= 0 ? D.cuerpos[c.padre].M : masaDe(D.cuerpos.slice(0, k));
      if (c.a > amax) { amax = c.a; P = periodo(c.a, Mp + c.M); }
    });
    fijarVelocidad(Math.max(P / 20, 1e-6));
  }
  // guardar y cargar
  function guardarLocal() { try { localStorage.setItem("animaciones3d_sistema", JSON.stringify(D)); } catch (e) { /* sin almacenamiento */ } }
  function exportar() {
    const blob = new Blob([JSON.stringify({formato: "animaciones-3d/sistema", version: 1, unidades: "ua, días, M☉; radios en ua; ángulos en grados", ...D}, null, 1)], {type: "application/json"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = (D.titulo || "sistema").replace(/[^\wáéíóúñü -]+/gi, "").trim().replace(/\s+/g, "_") + ".json";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importar(f) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!Array.isArray(d.cuerpos) || d.cuerpos.some(c => !TIPOS[c.tipo])) throw new Error("formato");
        D.titulo = d.titulo || f.name; D.texto = d.texto || ""; D.cuerpos = d.cuerpos; D.plantilla = null;
        U.sel = 0; U.centro = -1; U.curva = 1; $("eMsg").textContent = `Cargado: ${f.name}.`;
        guardarLocal(); reiniciar(); formulario(); velocidadInicial();
      } catch (e) { $("eMsg").textContent = "El fichero no es un sistema guardado desde esta página."; }
    };
    r.readAsText(f);
  }

  // ------------------------------------------------------------ montaje de los mandos
  $("ePlant").innerHTML = PLANTILLAS.map(([id, t]) => `<button class="btn chico" data-id="${id}">${t}</button>`).join("") + `<button class="btn chico" data-id="vacio">Vacío</button><button class="btn chico" data-id="defecto" title="Borra el sistema guardado en el navegador y carga la plantilla inicial">Valores por defecto</button>`;
  $("ePlant").querySelectorAll("button").forEach(b => b.onclick = () => {
    $("dPlant").open = false;
    if (b.dataset.id === "defecto") { valoresDefecto(); return; }
    if (b.dataset.id === "vacio") { $("ePlantAct").textContent = "vacío"; D.titulo = "Sistema a medida"; D.texto = ""; D.cuerpos = []; D.plantilla = null; U.sel = 0; guardarLocal(); reiniciar(); formulario(); return; }
    cargarPlantilla(b.dataset.id);
  });
  const grupos = [["Objetos compactos", ["agujero", "agujero_sm", "neutrones", "enana_blanca"]],
    ["Estrellas", ["estrella_O", "estrella_B", "estrella_A", "estrella_F", "estrella_G", "estrella_K", "estrella_M", "gigante_roja", "supergigante_azul", "supergigante_roja"]],
    ["Planetas y lunas", ["rocoso", "supertierra", "neptuno", "jupiter", "luna", "luna_grande"]]];
  $("eTipo").innerHTML = grupos.map(([n, ts]) => `<optgroup label="${n}">${ts.map(t => `<option value="${t}">${TIPOS[t].nom}</option>`).join("")}</optgroup>`).join("");
  $("eTipo").value = "rocoso";
  $("eAdd").onclick = anadir;
  $("eQuitar").onclick = quitar;
  $("eRel").onchange = () => { D.relat = $("eRel").value === "1"; guardarLocal(); reiniciar(); };
  $("eGuardar").onclick = exportar;
  $("eCargar").onclick = () => $("eFich").click();
  $("eFich").onchange = e => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ""; };
  $("eCentro").onchange = () => {
    U.centro = +$("eCentro").value; U.estelas.forEach(e => e.length = 0); U.estN = 0; U.dtEst = null;
    // la vista se ajusta al entorno del cuerpo: sus satélites o, si es un satélite, su órbita alrededor del padre
    const k = U.centro; if (k < 0 || k >= Z.n) return;
    const dist = (i, j) => Math.hypot(Z.X[3 * i] - Z.X[3 * j], Z.X[3 * i + 1] - Z.X[3 * j + 1], Z.X[3 * i + 2] - Z.X[3 * j + 2]);
    let dmax = 0;
    for (let i = 0; i < Z.n; i++) if (i !== k && D.cuerpos[Z.idx[i]].padre === Z.idx[k]) dmax = Math.max(dmax, dist(i, k));
    const pd = D.cuerpos[Z.idx[k]].padre, kp = pd >= 0 ? Z.idx.indexOf(pd) : -1;
    if (!dmax && kp >= 0 && D.cuerpos[pd].padre >= 0) dmax = dist(k, kp);      // satélite de un cuerpo que a su vez orbita
    if (dmax > 0) { U.ext = dmax * 1.6; vistaE("oblicua"); }
  };
  $("eCurva").onchange = () => { U.curva = +$("eCurva").value; U.buf = []; };
  $("eAjus").onchange = () => curvasE();
  $("eGraf").onchange = () => { $("oCu").checked = $("eGraf").value !== "no"; aplicarVisibilidad(); verAjus(); curvasE(); };
  $("eEst").oninput = () => {
    const v = vueltasEstelaE(), tx = sig(v, v < 10 ? 2 : 3);
    $("eEstv").textContent = v === 0 ? "sin estela" : `${tx} ${tx === "1" ? "vuelta" : "vueltas"} de cada cuerpo`;
  };
  $("eEst").oninput();

  // borra el sistema guardado en el navegador y vuelve a la plantilla inicial con sus valores por defecto
  function valoresDefecto() {
    try { localStorage.removeItem("animaciones3d_sistema"); } catch (e) { /* sin almacenamiento */ }
    D.relat = true; $("eRel").value = "1"; $("eEst").value = "21"; $("eEst").oninput(); $("eGraf").value = "t"; verAjus();
    cargarPlantilla("cygx1");
    $("eMsg").textContent = "Borrado el sistema guardado; cargada la plantilla inicial con los valores por defecto.";
  }
  function iniciar(id) {
    if (id && PLANTILLAS.some(p => p[0] === id)) { cargarPlantilla(id); return; }
    if (D.cuerpos.length) { reiniciar(); formulario(); return; }
    let guardado = null;
    try { guardado = JSON.parse(localStorage.getItem("animaciones3d_sistema") || "null"); } catch (e) { guardado = null; }
    if (guardado && Array.isArray(guardado.cuerpos) && guardado.cuerpos.length && guardado.cuerpos.every(c => TIPOS[c.tipo])) {
      Object.assign(D, guardado); U.sel = 0; U.mostrar = false; reiniciar(); formulario(); velocidadInicial();
      $("ePlantAct").textContent = D.titulo || "sistema guardado";
      $("eMsg").innerHTML = "Recuperado el último sistema editado: se guarda en el almacenamiento local del navegador (localStorage) y se conserva al cerrar la página y el navegador. <button class='btn chico' id='eDefecto'>Valores por defecto</button>";
      $("eDefecto").onclick = valoresDefecto;
    } else cargarPlantilla("cygx1");
  }
  // cuerpos fuera del encuadre (flecha en el borde) y prioridad de las etiquetas que se solapan (por masa)
  function marcasE() {
    const fuera = [], lst = [];
    for (let k = 0; k < Z.n && k < etq.length; k++) {
      const c = D.cuerpos[Z.idx[k]];
      fuera.push({o: etq[k], nom: c.nombre, col: colorCuerpo(c)});
      const P = U.dtEst && U.dtEst[k] ? 64 * U.dtEst[k] : Infinity;
      lst.push({l: etq[k], w: Math.log10(Z.m[k] + 1e-30) - k * 1e-4, rapido: k > 0 && S.juega && P / Math.abs(S.vel) < 2});
    }
    return {fuera, etq: lst};
  }
  MODOS.edi = {marcas: marcasE, iniciar, actualizar: actualizarE, curvas: curvasE, vista: vistaE, visibilidad: visibilidadE, clic: clicE,
    ficha_viva: () => fichaViva(false), hoy: () => { reiniciar(); }, textoVel: () => { $("spdv").textContent = `1 s de animación = ${textoDuracion(S.vel)}`; },
    _D: D, _Z: Z, _U: U, _plantilla: plantilla, _avanzar: avanzar, _relativo: relativo, _energia: energia, _reiniciar: reiniciar};
})();
