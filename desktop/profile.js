// подсчёт работы кадра для measure.sh: вызовы и треугольники по размеру цели рисования, время скрипта кадра
{ const P = WebGL2RenderingContext.prototype; let vp = '', by = {}, frames = 0, cpu = 0, tex = 0, texMB = 0;
  const v = P.viewport; P.viewport = function (x, y, w, h) { vp = w + 'x' + h; return v.call(this, x, y, w, h) };
  const add = (n, k) => { const b = by[vp] ??= { calls: 0, tris: 0 }; b.calls++; b.tris += n / 3 * (k || 1) };
  for (const [name, i] of [['drawElements', 1], ['drawArrays', 2], ['drawElementsInstanced', 1], ['drawArraysInstanced', 2]]) { const f = P[name]; P[name] = function (...a) { add(a[i], /Inst/.test(name) ? a[a.length - 1] : 1); return f.apply(this, a) } }
  const s = P.texStorage2D; P.texStorage2D = function (t, l, f, w, h) { tex++; texMB += w * h * 4 / 1e6; return s.call(this, t, l, f, w, h) };
  const r = window.requestAnimationFrame; window.requestAnimationFrame = (cb) => r.call(window, (t) => { const a = performance.now(); cb(t); cpu += performance.now() - a });
  const tick = () => { frames++; r.call(window, tick) }; r.call(window, tick);
  window.__reset = () => { by = {}; frames = 0; cpu = 0 };
  window.__m = () => ({ 'скрипт, мс на кадр': +(cpu / frames).toFixed(1), 'текстур создано': tex, 'МБ': Math.round(texMB), цели: Object.fromEntries(Object.entries(by).map(([k, b]) => [k, Math.round(b.calls / frames) + ' вызовов, ' + Math.round(b.tris / frames / 1000) + ' тыс. треуг.'])) }) }
