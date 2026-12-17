/*
 * SAPI · ExpoSmart 2026 — js/motor/lab-engine.js
 * SapiLab: autómata celular ILUSTRATIVO (contrato §5.2 y §5.3). Sin DOM propio
 * (solo emite un CustomEvent en document si existe).
 *
 * QUÉ ES
 *   Una heurística construida para ExpoSmart que muestra, paso a paso, cómo una
 *   exposición podría extenderse entre las 50 celdas (5×10) del prototipo del
 *   corredor Viña del Mar–Quilpué (Región de Valparaíso) según temperatura,
 *   humedad y viento. Capa B: simulación ilustrativa.
 *
 * QUÉ NO ES (límites)
 *   - NO es una predicción operacional ni una probabilidad calibrada.
 *   - NO usa el Modelo D del proyecto académico (capa A, priorización relativa)
 *     ni ningún dato real de incendios.
 *   - NO es física validada: los coeficientes son ARBITRARIOS, elegidos para que
 *     la animación sea legible.
 *   - UN PASO NO ES UNA HORA. No hay escala temporal real.
 *   - La regla 30-30-30 es una referencia meteorológica cualitativa; aquí solo
 *     cuenta umbrales para un factor, no es ecuación de propagación ni garantía.
 *   - Sin pendiente (DEM): fS = 1, desactivado y declarado.
 *
 * MODELO (idéntico a SapiLab.assumptions.equations)
 *   - Vecindad de 8. Recorrido fijo: celdas por id ascendente; vecinas N, NE, E,
 *     SE, S, SO, O, NO.
 *   - Fuentes activas al calcular el paso t: celdas origen/expuesta con
 *     exposedAt ≥ t − 2 (cada celda está activa 2 pasos).
 *   - Por cada par (fuente, vecina inactiva al inicio del paso) se extrae UN
 *     número u de mulberry32(seed); la vecina queda expuesta si u < p. Si varias
 *     fuentes la exponen en el mismo paso, cuenta la primera (sourceId).
 *   - p = min(0.95, base × fV × fM × fD)
 *       base = 0.18 (arbitrario)
 *       fV = max(0.10, 1 + 1.2 × (v/40) × cos θ); θ entre la dirección HACIA
 *            donde sopla (windFromDeg + 180) y el vector fuente→vecina
 *       fM = 1 + 0.5 × n; n = umbrales cumplidos de {T≥30 °C, HR≤30 %, v≥30 km/h}
 *       fD = 1 ortogonal, 0.7 diagonal
 *       fS = 1 (sin pendiente)
 *   - 8 pasos.
 *
 * Cambio sobre la copia de ExpoSmart (V3-01): los umbrales pasan de > / < a ≥ / ≤ para usar la misma definición
 * que el monitor. SHA-256 de la copia original: d7aa34e82dad0fbe440303712e8cee7af2b65e139ac540025d842302c01ecf2b.
 */
(function (root) {
  'use strict';

  var DISCLAIMER = 'SIMULACIÓN ILUSTRATIVA — ESCENARIO SINTÉTICO. NO CONSTITUYE UNA PREDICCIÓN OPERACIONAL.';

  var K = { base: 0.18, windGain: 1.2, windRef: 40, fVmin: 0.10, fMstep: 0.5, diag: 0.7, pMax: 0.95, activeSteps: 2 };

  // Orden fijo N, NE, E, SE, S, SO, O, NO como (dRow, dCol); fila 0 = norte, col 0 = oeste.
  var DIRS = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];

  var PRESETS = {
    'moderadas':      { seed: 101, params: { tempC: 24, rh: 45, windKmh: 10, windFromDeg: 225 }, ignition: 'C23' },
    'regla-30-30-30': { seed: 303, params: { tempC: 34, rh: 22, windKmh: 38, windFromDeg: 225 }, ignition: 'C23' },
    'viento-cambia':  { seed: 707, params: { tempC: 32, rh: 25, windKmh: 32, windFromDeg: 225 }, ignition: 'C23',
                        windShift: { atStep: 4, windFromDeg: 315 } }
  };

  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cellId(r, c, cols) { return 'C' + String(r * cols + c).padStart(2, '0'); }

  function thresholds(p) {
    return (p.tempC >= 30 ? 1 : 0) + (p.rh <= 30 ? 1 : 0) + (p.windKmh >= 30 ? 1 : 0);
  }

  /** Probabilidad heurística del par fuente→vecina (dr, dc). Pura; exportada para pruebas y UI. */
  function pairP(params, dr, dc) {
    var v = Math.max(0, Number(params.windKmh) || 0);
    var toDeg = ((Number(params.windFromDeg) || 0) + 180) * Math.PI / 180;
    var wx = Math.sin(toDeg), wy = Math.cos(toDeg);     // este, norte
    var vx = dc, vy = -dr, len = Math.sqrt(vx * vx + vy * vy);
    var cosT = (wx * vx + wy * vy) / len;
    var fV = Math.max(K.fVmin, 1 + K.windGain * (v / K.windRef) * cosT);
    var fM = 1 + K.fMstep * thresholds(params);
    var fD = (dr !== 0 && dc !== 0) ? K.diag : 1;
    var fS = 1;
    return Math.min(K.pMax, K.base * fV * fM * fD * fS);
  }

  function num(x, d) { x = Number(x); return isFinite(x) ? x : d; }

  function create(opts) {
    opts = opts || {};
    var rows = Math.max(1, opts.rows | 0 || 5);
    var cols = Math.max(1, opts.cols | 0 || 10);
    var maxSteps = Math.max(1, opts.maxSteps | 0 || 8);
    var seed = (opts.seed === undefined ? 20261202 : opts.seed) >>> 0;
    var params = { tempC: 24, rh: 45, windKmh: 10, windFromDeg: 225 };
    var n = rows * cols;
    var defaultIgn = n > 23 ? 'C23' : cellId(0, 0, cols);
    var ignition = defaultIgn;
    var windShift = null;       // { atStep, windFromDeg } (preset viento-cambia)
    var shiftApplied = false;
    var listeners = { step: [], reset: [], finished: [], params: [] };
    var cells, step, rng, playing = false, loopId = 'lab-play-' + (++create._n), destroyed = false;

    var ids = [];
    for (var i = 0; i < n; i++) ids.push(cellId(Math.floor(i / cols), i % cols, cols));

    function effParams() {
      var p = { tempC: params.tempC, rh: params.rh, windKmh: params.windKmh, windFromDeg: params.windFromDeg };
      if (windShift && shiftApplied) p.windFromDeg = windShift.windFromDeg;
      return p;
    }

    function emit(evt) {
      var st = getState();
      var l = listeners[evt].slice();
      for (var i = 0; i < l.length; i++) l[i](st);
      if (evt === 'step' && root.document && typeof root.CustomEvent === 'function') {
        root.document.dispatchEvent(new root.CustomEvent('sapi:lab-step', { detail: st }));
      }
      return st;
    }

    function init() {
      rng = mulberry32(seed);
      step = 0;
      shiftApplied = false;
      cells = [];
      for (var i = 0; i < n; i++) cells.push({ id: ids[i], state: 'inactiva', exposedAt: null, sourceId: null });
      var k = ids.indexOf(ignition);
      if (k >= 0) { cells[k].state = 'origen'; cells[k].exposedAt = 0; }
    }

    function getState() {
      return {
        step: step, maxSteps: maxSteps, finished: step >= maxSteps, playing: playing,
        params: effParams(), seed: seed,
        cells: cells.map(function (c) { return { id: c.id, state: c.state, exposedAt: c.exposedAt, sourceId: c.sourceId }; })
      };
    }

    function doStep() {
      if (destroyed || step >= maxSteps) return getState();
      var t = step + 1;
      if (windShift && !shiftApplied && t >= windShift.atStep) { shiftApplied = true; emit('params'); }
      var P = effParams();
      var newly = {};   // índice -> sourceId
      for (var i = 0; i < n; i++) {
        var s = cells[i];
        if (s.state === 'inactiva' || s.exposedAt < t - K.activeSteps) continue;
        var r = Math.floor(i / cols), c = i % cols;
        for (var d = 0; d < 8; d++) {
          var rr = r + DIRS[d][0], cc = c + DIRS[d][1];
          if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
          var j = rr * cols + cc;
          if (cells[j].state !== 'inactiva') continue;
          var u = rng();
          if (u < pairP(P, DIRS[d][0], DIRS[d][1]) && newly[j] === undefined) newly[j] = s.id;
        }
      }
      for (var key in newly) {
        var cj = cells[+key];
        cj.state = 'expuesta'; cj.exposedAt = t; cj.sourceId = newly[key];
      }
      step = t;
      var st = emit('step');
      if (step >= maxSteps) { stopPlay(); st = emit('finished'); }
      return st;
    }

    function stopPlay() {
      if (!playing) return;
      playing = false;
      if (root.SapiLoop) root.SapiLoop.remove(loopId);
    }

    var api = {
      setParams: function (p) {
        p = p || {};
        params = {
          tempC: num(p.tempC, params.tempC), rh: num(p.rh, params.rh),
          windKmh: Math.max(0, num(p.windKmh, params.windKmh)),
          windFromDeg: ((num(p.windFromDeg, params.windFromDeg) % 360) + 360) % 360
        };
        windShift = null; shiftApplied = false;   // un ajuste manual cancela el cambio programado
        emit('params');
      },
      setIgnition: function (id) {
        if (step !== 0) throw new Error('SapiLab.setIgnition: solo se permite en el paso 0 (paso actual ' + step + ')');
        if (ids.indexOf(id) < 0) throw new Error('SapiLab.setIgnition: celda desconocida ' + id);
        ignition = id; init(); emit('reset');
      },
      preset: function (name) {
        var pr = PRESETS[name];
        if (!pr) throw new Error('SapiLab.preset: preset desconocido ' + name);
        stopPlay();
        seed = pr.seed >>> 0;
        params = { tempC: pr.params.tempC, rh: pr.params.rh, windKmh: pr.params.windKmh, windFromDeg: pr.params.windFromDeg };
        ignition = ids.indexOf(pr.ignition) >= 0 ? pr.ignition : defaultIgn;
        windShift = pr.windShift ? { atStep: pr.windShift.atStep, windFromDeg: pr.windShift.windFromDeg } : null;
        init(); emit('params'); emit('reset');
      },
      step: doStep,
      play: function (intervalMs) {
        if (destroyed || playing || step >= maxSteps) return;
        var iv = Math.max(50, num(intervalMs, 900)), acc = 0;
        if (!root.SapiLoop) { if (root.console) root.console.warn('[SapiLab] SapiLoop ausente: play() no disponible'); return; }
        playing = true;
        root.SapiLoop.add(loopId, function (dt) {
          acc += dt;
          if (acc >= iv) { acc = 0; doStep(); }
        });
      },
      pause: function () { stopPlay(); },
      reset: function () { stopPlay(); init(); emit('reset'); },
      getState: getState,
      on: function (evt, fn) { if (listeners[evt] && listeners[evt].indexOf(fn) < 0) listeners[evt].push(fn); },
      off: function (evt, fn) { if (listeners[evt]) { var k = listeners[evt].indexOf(fn); if (k >= 0) listeners[evt].splice(k, 1); } },
      destroy: function () { stopPlay(); destroyed = true; for (var e in listeners) listeners[e] = []; },
      /* extra (no contractual): dimensiones para el render */
      rows: rows, cols: cols
    };
    init();
    return api;
  }
  create._n = 0;

  var assumptions = {
    title: 'Supuestos del laboratorio (simulación ilustrativa, capa B)',
    items: [
      'Es una heurística construida para ExpoSmart 2026; no es física validada ni una probabilidad calibrada.',
      'No usa el Modelo D del proyecto académico ni datos reales de incendios: el escenario es sintético.',
      'La grilla representa las 50 celdas (5×10) del alcance del prototipo, corredor Viña del Mar–Quilpué, dentro de la Región de Valparaíso.',
      'Un paso no es una hora: la simulación no tiene escala temporal real. Son 8 pasos.',
      '"Celda expuesta" significa que la heurística la alcanzó en este escenario; no significa que vaya a arder.',
      'Vecindad de 8 celdas. Cada celda expuesta permanece activa 2 pasos y luego deja de exponer vecinas.',
      'Coeficientes arbitrarios: base = 0,18; ganancia de viento 1,2 con referencia 40 km/h; mínimo de fV 0,10; diagonal 0,7; tope 0,95. Se eligieron para que la animación sea legible y el escenario moderado no sature la grilla.',
      'La regla 30-30-30 se usa solo como referencia meteorológica cualitativa: cuenta cuántos umbrales se cumplen (T ≥ 30 °C, HR ≤ 30 %, viento ≥ 30 km/h). No es una ecuación de propagación ni garantía de ignición.',
      'Sin pendiente del terreno (DEM): el factor de pendiente está desactivado (fS = 1).',
      'Determinista: con la misma semilla, parámetros e ignición, la secuencia es idéntica (generador mulberry32).',
      'Las pruebas automáticas demuestran el comportamiento programado, no validez científica.'
    ],
    equations: [
      'p = min(0,95 ; base × fV × fM × fD × fS)',
      'base = 0,18 (arbitrario)',
      'fV = max(0,10 ; 1 + 1,2 × (v / 40) × cos θ), θ = ángulo entre hacia dónde sopla el viento (dirección de origen + 180°) y la dirección fuente → vecina',
      'fM = 1 + 0,5 × n, n = umbrales cumplidos de {T ≥ 30 °C, HR ≤ 30 %, v ≥ 30 km/h} (0 a 3)',
      'fD = 1 (vecina ortogonal) · 0,7 (vecina diagonal)',
      'fS = 1 (pendiente desactivada)',
      'Fuente activa en el paso t: celda origen o expuesta con exposedAt ≥ t − 2',
      'Vecina expuesta si u < p, con u de mulberry32(semilla); un u por par (fuente, vecina), en orden fijo'
    ],
    disclaimer: DISCLAIMER
  };

  root.SapiLab = {
    create: create,
    DISCLAIMER: DISCLAIMER,
    assumptions: assumptions,
    /* extras para pruebas/UI (no contractuales) */
    presets: PRESETS,
    constants: K,
    pairP: pairP,
    mulberry32: mulberry32
  };
})(typeof window !== 'undefined' ? window : this);
