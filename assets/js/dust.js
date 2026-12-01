/* ============================================================
   全页浮尘层
   - 固定在视口上的一层细颗粒，给整页（尤其没有 3D 的区块）补齐"粒子感"
   - 用两张预渲染的径向渐变精灵 drawImage，避免逐帧建渐变
   - 24fps 上限 / 标签页隐藏暂停 / 减弱动效只画静态一帧 / 数量随屏宽缩放
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var docEl = doc.documentElement;
  var TAU = Math.PI * 2;

  if (!window.requestAnimationFrame) return;

  var reduced = false;
  try {
    reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduced = false; }

  var cv = doc.createElement('canvas');
  cv.className = 'dust';
  cv.setAttribute('aria-hidden', 'true');
  doc.body.appendChild(cv);

  var ctx = cv.getContext('2d');
  var W = 0, H = 0, dpr = 1;
  var parts = [];
  var inkRGB = '21,18,15';
  var accRGB = '200,64,30';
  var fgRGB = '244,239,230';
  var inkSpr = null, accSpr = null, fgSpr = null;

  function rgbOf(v) {
    var h = (v || '').trim().replace('#', '');
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (!/^[0-9a-f]{6}$/i.test(h)) return '';
    var n = parseInt(h, 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  function makeSprite(rgb) {
    var s = doc.createElement('canvas');
    s.width = s.height = 32;
    var c = s.getContext('2d');
    var g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(' + rgb + ',1)');
    g.addColorStop(0.26, 'rgba(' + rgb + ',0.74)');
    g.addColorStop(0.55, 'rgba(' + rgb + ',0.24)');
    g.addColorStop(0.8, 'rgba(' + rgb + ',0.06)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
    return s;
  }

  function refreshPalette() {
    var cs = window.getComputedStyle(docEl);
    var a = rgbOf(cs.getPropertyValue('--ink'));
    var b = rgbOf(cs.getPropertyValue('--accent'));
    var c = rgbOf(cs.getPropertyValue('--contact-fg'));
    if (a) inkRGB = a;
    if (b) accRGB = b;
    if (c) fgRGB = c;
    inkSpr = makeSprite(inkRGB);
    accSpr = makeSprite(accRGB);
    fgSpr = makeSprite(fgRGB);
  }
  refreshPalette();

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function seed(list) {
    for (var i = 0; i < list.length; i++) {
      var big = Math.random() < 0.16;
      list[i] = {
        x: Math.random() * W,
        y: Math.random() * H,
        r: big ? rnd(2.2, 3.4) : rnd(0.8, 2),
        a: big ? rnd(0.14, 0.26) : rnd(0.14, 0.28),
        sp: rnd(0.12, 0.42) * (big ? 0.55 : 1),
        ph: Math.random() * TAU,
        sway: rnd(6, 26),
        tw: rnd(0.7, 2.1),
        acc: Math.random() < 0.15
      };
    }
  }

  function resize() {
    W = window.innerWidth || docEl.clientWidth;
    H = window.innerHeight || docEl.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var target = Math.round((W * H) / 6800);
    if (W < 760) target = Math.round(target * 0.72);
    if (target < 32) target = 32;
    if (target > 210) target = 210;

    if (parts.length > target) parts.length = target;
    while (parts.length < target) parts.push(null);
    seed(parts);
    render(0);
  }

  /* 深色联系区范围：进入后换浅色颗粒，避免在深底上"消失" */
  var darkTop = Infinity, darkBot = -Infinity;
  function measureDark() {
    var el = doc.getElementById('contact');
    if (!el) return;
    var r = el.getBoundingClientRect();
    var sy = window.pageYOffset || window.scrollY || 0;
    darkTop = r.top + sy;
    darkBot = darkTop + r.height;
  }
  measureDark();

  /* 指针极轻微牵引，别抢主视觉 */
  var px = 0, py = 0, tx = 0, ty = 0;
  window.addEventListener('pointermove', function (e) {
    px = (e.clientX / (W || 1)) * 2 - 1;
    py = (e.clientY / (H || 1)) * 2 - 1;
  }, { passive: true });

  function render(t) {
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    tx += (px - tx) * 0.04;
    ty += (py - ty) * 0.04;

    var sy0 = window.pageYOffset || window.scrollY || 0;
    var shift = 0;
    if (!reduced) shift = (sy0 * 0.05) % (H + 60);
    var mid = sy0 + H * 0.5;
    var onDark = mid > darkTop && mid < darkBot;

    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;

      var x = p.x + Math.sin(t * 0.00032 + p.ph) * p.sway - tx * (6 + p.r * 5);
      var y = p.y - (reduced ? 0 : (t * 0.001 * p.sp)) + ty * (5 + p.r * 4);
      y = y + shift;
      /* 上下循环 */
      y = ((y % (H + 60)) + (H + 60)) % (H + 60) - 30;
      x = ((x % (W + 60)) + (W + 60)) % (W + 60) - 30;

      var tw = reduced ? 1 : 0.72 + 0.28 * Math.sin(t * 0.0011 * p.tw + p.ph * 2.3);
      var a = p.a * tw;
      if (a <= 0.004) continue;

      var rr = p.r * 2.8;
      ctx.globalAlpha = a;
      var spr = onDark ? (p.acc ? accSpr : fgSpr) : (p.acc ? accSpr : inkSpr);
      ctx.drawImage(spr, x - rr, y - rr, rr * 2, rr * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- 循环 ---------- */
  var raf = 0, last = 0, gap = 1000 / 20, start = 0;

  function loop(ts) {
    if (doc.hidden) { raf = 0; return; }
    if (!start) start = ts;
    if (ts - last >= gap) {
      last = ts;
      render(ts - start);
    }
    raf = window.requestAnimationFrame(loop);
  }
  function play() {
    if (reduced || raf || doc.hidden) return;
    start = 0;
    last = 0;
    raf = window.requestAnimationFrame(loop);
  }

  resize();
  if (!reduced) play();

  var rt = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(rt);
    rt = window.setTimeout(function () { resize(); measureDark(); }, 180);
  });

  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) {
      if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    } else {
      play();
    }
  });

  /* 主题切换后换色 */
  var tt = 0;
  function onTheme() {
    window.clearTimeout(tt);
    tt = window.setTimeout(function () {
      refreshPalette();
      render(0);
    }, 70);
  }
  if (window.MutationObserver) {
    new MutationObserver(onTheme).observe(docEl, { attributes: true, attributeFilter: ['data-theme'] });
  }
})();
