/* ============================================================
   浮尘层 · 只在深底出现
   - 浅色纸面**不铺粒子**：深色点落在奶油纸上只会像脏点，与纸墨配色冲突
   - 只在深底（浅色主题的联系区 / 深色主题整页）画浅色颗粒，像星尘
   - 首屏自带 dotCanvas 点阵，这里按边缘 140px 渐隐让位，避免两套粒子叠加
   - 运动由一个缓慢变化的流场驱动：整体朝右上漂移、局部打旋。
     不是每颗各自乱抖，所以看上去像"一片在流动的空气"
   - 三层景深：越近的颗粒越大、越亮、越快；朱红光点极少量带紧收光晕，
     另掺几颗十字微光做点缀
   - 指针经过只做轻微推开 + 提亮单颗，不做大面积晕光（那会糊成脏印）
   - 22fps 上限 / 标签页隐藏暂停 / 减弱动效只画静态一帧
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
  var ps = [];
  var inkRGB = '21,18,15';
  var accRGB = '200,64,30';
  var accDark = '255,106,61';
  var fgRGB = '244,239,230';
  var themeInk = false;
  var glowInk = null, glowAcc = null, sprKey = '';

  var BUCK = 8;               /* 透明度分桶，批量填充 */
  var bucket = [];

  function rgbOf(v) {
    var h = (v || '').trim().replace('#', '');
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (!/^[0-9a-f]{6}$/i.test(h)) return '';
    var n = parseInt(h, 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  /* 紧收的光晕：中心淡、边缘很快归零，缩到小球上不会散成一片 */
  function makeGlow(rgb, core) {
    var s = doc.createElement('canvas');
    s.width = s.height = 64;
    var c = s.getContext('2d');
    var g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + rgb + ',' + core + ')');
    g.addColorStop(0.3, 'rgba(' + rgb + ',' + (core * 0.42).toFixed(3) + ')');
    g.addColorStop(0.62, 'rgba(' + rgb + ',' + (core * 0.09).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(32, 32, 32, 0, TAU);
    c.fill();
    return s;
  }

  function refreshPalette() {
    var cs = window.getComputedStyle(docEl);
    var a = rgbOf(cs.getPropertyValue('--ink'));
    var b = rgbOf(cs.getPropertyValue('--accent'));
    var c = rgbOf(cs.getPropertyValue('--contact-fg'));
    var d = rgbOf(cs.getPropertyValue('--contact-accent'));
    if (a) inkRGB = a;
    if (b) accRGB = b;
    if (c) fgRGB = c;
    if (d) accDark = d;
    themeInk = docEl.getAttribute('data-theme') === 'ink';
    sprKey = '';
  }
  refreshPalette();

  /* kind 0 尘埃 / 1 朱红光点 / 2 十字微光 */
  function seed() {
    for (var i = 0; i < ps.length; i++) {
      var z = Math.pow(Math.random(), 1.55);   /* 0 远景 → 1 近景 */
      var roll = Math.random();
      var kind = roll > 0.9885 ? 2 : roll > 0.9705 ? 1 : 0;
      var near = kind === 0 ? z : Math.min(1, 0.35 + z * 0.75);
      ps[i] = {
        x: Math.random() * (W + 120) - 60,
        y: Math.pow(Math.random(), 1.18) * (H + 120) - 60,   /* 上方略密：像被光打亮的浮尘 */
        z: z,
        k: kind,
        r: kind === 0 ? 0.55 + z * 0.95 : 1.05 + near * 0.8,
        a: kind === 0 ? 0.1 + z * 0.2 : 0.3 + near * 0.26,
        v: kind === 0 ? 7 + z * 27 : 9 + near * 16,
        ph: Math.random() * TAU,
        tw: 0.55 + Math.random() * 1.5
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

    var target = Math.round((W * H) / 2300);
    if (W < 760) target = Math.round(target * 0.7);
    if (target < 40) target = 40;
    if (target > 620) target = 620;

    if (ps.length > target) ps.length = target;
    while (ps.length < target) ps.push(null);
    seed();
    render(0, 0);
  }

  /* 深色联系区范围：进入后换浅色颗粒，避免深底上看不见 */
  var darkTop = Infinity, darkBot = -Infinity;
  /* 首屏自带点阵粒子（dotCanvas），浮尘在这里退让，避免两套粒子叠在一起 */
  var heroTop = -Infinity, heroBot = -Infinity;
  function measureDark() {
    var sy = window.pageYOffset || window.scrollY || 0;
    var el = doc.getElementById('contact');
    if (el) {
      var r = el.getBoundingClientRect();
      darkTop = r.top + sy;
      darkBot = darkTop + r.height;
    }
    var hc = doc.getElementById('dotCanvas');
    if (hc) {
      var hr = hc.getBoundingClientRect();
      heroTop = hr.top + sy;
      heroBot = heroTop + hr.height;
    }
  }
  measureDark();

  var painted = false;
  var tx = 0, ty = 0, px = 0, py = 0;
  var mx = -9999, my = -9999;
  var LR = 140, LR2 = LR * LR;

  window.addEventListener('pointermove', function (e) {
    px = (e.clientX / (W || 1)) * 2 - 1;
    py = (e.clientY / (H || 1)) * 2 - 1;
    mx = e.clientX;
    my = e.clientY;
  }, { passive: true });
  window.addEventListener('pointerleave', function () { mx = my = -9999; }, { passive: true });

  function render(t, dt) {
    if (!W || !H) return;
    tx += (px - tx) * 0.045;
    ty += (py - ty) * 0.045;

    var sec = t * 0.001;
    var sy0 = window.pageYOffset || window.scrollY || 0;
    var mid = sy0 + H * 0.5;
    var inContact = mid > darkTop && mid < darkBot;
    /* 深色主题整页是深底、联系区反白；浅色主题相反 */
    var darkBg = themeInk ? !inContact : inContact;

    /* 浅色纸面不铺粒子：深色点在奶油纸上只会像脏点。
       粒子只留给深底（深色联系区 / 深色主题），那里浅色颗粒才像星尘。 */
    if (!darkBg) {
      if (painted) { ctx.clearRect(0, 0, W, H); painted = false; }
      return;
    }
    painted = true;
    ctx.clearRect(0, 0, W, H);

    var cInk = fgRGB;
    var cAcc = themeInk ? accRGB : accDark;

    if (!sprKey || sprKey !== cInk + '|' + cAcc) {
      glowInk = makeGlow(cInk, 0.6);
      glowAcc = makeGlow(cAcc, 0.85);
      sprKey = cInk + '|' + cAcc;
    }

    for (var b0 = 0; b0 < BUCK; b0++) {
      if (!bucket[b0]) bucket[b0] = [];
      bucket[b0].length = 0;
    }
    var accList = [], sparkList = [], softList = [];
    var spanX = W + 120, spanY = H + 120;
    var step = reduced ? 0 : dt;
    var i, p;

    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (!p) continue;

      if (step) {
        /* 流场：右上为主的缓慢漂移 + 局部打旋 */
        var f1 = Math.sin(p.y * 0.0042 - sec * 0.21 + p.ph * 0.2);
        var f2 = Math.cos(p.x * 0.0031 + sec * 0.18 + p.ph * 0.1);
        p.x += (0.42 + 0.52 * f1) * p.v * step;
        p.y += (-0.60 + 0.80 * f2) * p.v * step;
        if (p.x > W + 60) p.x -= spanX;
        else if (p.x < -60) p.x += spanX;
        if (p.y > H + 60) p.y -= spanY;
        else if (p.y < -60) p.y += spanY;
      }

      /* 视差：指针左右、页面滚动都带动不同景深 */
      var par = 4 + p.z * 11;
      var x = p.x - tx * par;
      var y = p.y + (sy0 * (0.035 + p.z * 0.055)) - ty * par * 0.6;
      y = ((y + 60) % spanY + spanY) % spanY - 60;

      var tw = reduced ? 1 : 0.82 + 0.18 * Math.sin(sec * 1.25 * p.tw + p.ph * 2.1);
      var a = p.a * tw;

      /* 首屏让位：那里已有 dotCanvas 点阵，浮尘按边缘 140px 渐隐，不硬切 */
      if (heroBot > heroTop) {
        var absY = sy0 + y;
        if (absY > heroTop && absY < heroBot) {
          var eIn = Math.min(absY - heroTop, heroBot - absY);
          if (eIn > 140) continue;
          a *= eIn / 140;
        }
      }

      /* 光带：一道很慢的明暗波自下而上掠过，被扫到的颗粒短暂提亮 */
      if (!reduced) {
        var bandY = H + 260 - ((sec * 46) % (H + 520));
        var bd = y - bandY;
        if (bd > -180 && bd < 180) {
          var bk = 1 - Math.abs(bd) / 180;
          a *= 1 + bk * bk * 0.85;
        }
      }

      /* 指针：轻微推开 + 提亮这一颗，不做大面积晕光 */
      if (!reduced) {
        var ddx = x - mx, ddy = y - my, d2 = ddx * ddx + ddy * ddy;
        if (d2 < LR2) {
          var k = 1 - Math.sqrt(d2) / LR;
          var boost = k * k;
          x += ddx * boost * 0.085;
          y += ddy * boost * 0.085;
          a *= 1 + boost * 0.5;
        }
      }

      if (p.k === 0) {
        if (p.z > 0.93) softList.push(x, y, p.r, a);   /* 最近的一层：轻微失焦 */
        else {
          var bi = (a / 0.62 * BUCK) | 0;
          if (bi < 0) bi = 0; else if (bi > BUCK - 1) bi = BUCK - 1;
          bucket[bi].push(x, y, p.r);
        }
      } else if (p.k === 1) {
        accList.push(x, y, p.r, a);
      } else {
        sparkList.push(x, y, p.r, a);
      }
    }

    /* 朱红光点：一圈紧收的晕 */
    for (i = 0; i < accList.length; i += 4) {
      var hr = accList[i + 2] * 3.6;
      ctx.globalAlpha = accList[i + 3] * 0.42;
      ctx.drawImage(glowAcc, accList[i] - hr, accList[i + 1] - hr, hr * 2, hr * 2);
    }
    ctx.globalAlpha = 1;

    /* 最近的一层：小半径轻微失焦，只为景深，不会散成一片雾 */
    for (i = 0; i < softList.length; i += 4) {
      var sr = softList[i + 2] * 2.6;
      ctx.globalAlpha = Math.min(0.46, softList[i + 3] * 1.05);
      ctx.drawImage(glowInk, softList[i] - sr, softList[i + 1] - sr, sr * 2, sr * 2);
    }
    ctx.globalAlpha = 1;

    /* 清晰颗粒：按透明度分桶，一批一次 fill */
    for (var k = 0; k < BUCK; k++) {
      var arr = bucket[k];
      var len = arr.length;
      if (!len) continue;
      ctx.beginPath();
      for (var j = 0; j < len; j += 3) {
        var rr = arr[j + 2];
        ctx.moveTo(arr[j] + rr, arr[j + 1]);
        ctx.arc(arr[j], arr[j + 1], rr, 0, TAU);
      }
      ctx.fillStyle = 'rgba(' + cInk + ',' + ((((k + 0.5) / BUCK) * 0.62).toFixed(3)) + ')';
      ctx.fill();
    }

    /* 朱红实心核 */
    if (accList.length) {
      ctx.beginPath();
      for (i = 0; i < accList.length; i += 4) {
        ctx.moveTo(accList[i] + accList[i + 2], accList[i + 1]);
        ctx.arc(accList[i], accList[i + 1], accList[i + 2], 0, TAU);
      }
      ctx.fillStyle = 'rgba(' + cAcc + ',0.78)';
      ctx.fill();
    }

    /* 十字微光：极少数，像纸面上的刻痕反光 */
    if (sparkList.length) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 0.75;
      for (i = 0; i < sparkList.length; i += 4) {
        var sx = sparkList[i], sy = sparkList[i + 1];
        var L = 1.8 + sparkList[i + 2] * 1.9;
        var sa = Math.min(0.5, sparkList[i + 3] * 1.15);
        ctx.strokeStyle = 'rgba(' + cInk + ',' + sa.toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(sx - L, sy); ctx.lineTo(sx + L, sy);
        ctx.moveTo(sx, sy - L); ctx.lineTo(sx, sy + L);
        ctx.stroke();
      }
    }
  }

  /* ---------- 循环 ---------- */
  var raf = 0, last = 0, gap = 1000 / 22, start = 0;

  function loop(ts) {
    if (doc.hidden) { raf = 0; return; }
    if (!start) start = ts;
    if (ts - last >= gap) {
      var dt = Math.min(0.06, (ts - last) / 1000);
      last = ts;
      render(ts - start, dt);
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

  var tt = 0;
  function onTheme() {
    window.clearTimeout(tt);
    tt = window.setTimeout(function () {
      refreshPalette();
      render(0, 0);
    }, 70);
  }
  if (window.MutationObserver) {
    new MutationObserver(onTheme).observe(docEl, { attributes: true, attributeFilter: ['data-theme'] });
  }
})();
