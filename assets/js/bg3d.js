/* ============================================================
   个人数据档案 · 3D 线框背景层
   零依赖：手写透视投影 + Canvas 2D 描线
   - 首屏：经纬线球体 + 三轨道环（含虚线环）+ 沿轨卫星 + 表面节点与连线
   - 联系区：经线球体 + 双轨道环（贴右侧出血）
   性能：30fps 上限 / IntersectionObserver 离屏暂停 / 标签页隐藏暂停
         / 低端屏降级 / prefers-reduced-motion 仅渲染静态帧
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var docEl = doc.documentElement;
  var TAU = Math.PI * 2;
  var reduced = false;
  try {
    reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduced = false; }

  var BUCKETS = 6; /* 按景深分 6 档透明度，减少 stroke 次数 */

  /* 滚动位置缓存：只在 scroll 事件里读一次，渲染时直接用 */
  var scrollY = window.pageYOffset || window.scrollY || 0;
  window.addEventListener('scroll', function () {
    scrollY = window.pageYOffset || window.scrollY || 0;
  }, { passive: true });

  /* ---------- 调色板：直接读 CSS 变量，随主题切换同步 ---------- */
  var palette = { ink: '21,18,15', accent: '200,64,30', fg: '244,239,230', acc2: '255,106,61' };

  function rgbOf(value) {
    var h = (value || '').trim().replace('#', '');
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (!/^[0-9a-f]{6}$/i.test(h)) return '';
    var n = parseInt(h, 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  function refreshPalette() {
    var cs = window.getComputedStyle(docEl);
    palette.ink = rgbOf(cs.getPropertyValue('--ink')) || palette.ink;
    palette.accent = rgbOf(cs.getPropertyValue('--accent')) || palette.accent;
    palette.fg = rgbOf(cs.getPropertyValue('--contact-fg')) || palette.fg;
    palette.acc2 = rgbOf(cs.getPropertyValue('--contact-accent')) || palette.acc2;
  }
  refreshPalette();

  /* ---------- 几何 ---------- */
  function Mesh() {
    this.v = [];      /* 顶点：x,y,z 平铺 */
    this.s = [];      /* 折线：[[索引...], 是否强调色, 是否虚线] */
    this.nodes = [];  /* 表面节点顶点索引 */
    this.orbits = []; /* 需要跑卫星的轨道定义 */
    this.arcs = [];   /* 节点连线：[起点, 终点, 控制点] */
  }
  Mesh.prototype.pt = function (x, y, z) {
    this.v.push(x, y, z);
    return this.v.length / 3 - 1;
  };
  Mesh.prototype.line = function (idx, accent, dash) {
    if (idx.length > 1) this.s.push([idx, !!accent, !!dash]);
  };

  /* 球体：经纬线 */
  function buildGlobe(o) {
    var mesh = new Mesh();
    var i, j, idx, th, phi, rp, yp, a;
    var cphi, sphi;

    for (i = 0; i < o.meridians; i++) {
      phi = (i / o.meridians) * Math.PI * 2;
      cphi = Math.cos(phi);
      sphi = Math.sin(phi);
      idx = [];
      for (j = 0; j <= o.mSeg; j++) {
        th = (j / o.mSeg) * Math.PI;
        idx.push(mesh.pt(Math.sin(th) * cphi, Math.cos(th), Math.sin(th) * sphi));
      }
      mesh.line(idx, i === 0);
    }

    if (o.parallels > 0) {
      var eq = Math.round((o.parallels + 1) / 2);
      for (i = 1; i <= o.parallels; i++) {
        th = (i / (o.parallels + 1)) * Math.PI;
        rp = Math.sin(th);
        yp = Math.cos(th);
        idx = [];
        for (j = 0; j <= o.pSeg; j++) {
          a = (j / o.pSeg) * Math.PI * 2;
          idx.push(mesh.pt(rp * Math.cos(a), yp, rp * Math.sin(a)));
        }
        mesh.line(idx, i === eq);
      }
    }

    if (o.orbits) {
      for (i = 0; i < o.orbits.length; i++) addOrbit(mesh, o.orbits[i]);
    }

    var nodes = [];
    var pts = null;
    if (o.nodes) {
      pts = surfaceNodes(o.nodes, 17);
      for (i = 0; i < pts.length; i++) {
        nodes.push(mesh.pt(pts[i][0], pts[i][1], pts[i][2]));
      }
    }

    mesh.nodes = nodes;
    mesh.arcs = buildArcs(mesh, pts, nodes, o.arcs);
    return mesh;
  }

  /* 球面节点之间的连线：控制点沿法线外推，投影后是一段向外鼓起的弧 */
  function buildArcs(mesh, pts, nodes, count) {
    var out = [];
    if (!count || !pts || pts.length < 3) return out;
    var s = 41;
    function rnd() {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    }
    for (var i = 0; i < count; i++) {
      var ia = (rnd() * pts.length) | 0;
      var ib = (rnd() * pts.length) | 0;
      if (ia === ib) ib = (ib + 1) % pts.length;
      var A = pts[ia], B = pts[ib];
      var mx = (A[0] + B[0]) * 0.5;
      var my = (A[1] + B[1]) * 0.5;
      var mz = (A[2] + B[2]) * 0.5;
      var ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
      var lift = 1.24;
      var ci = mesh.pt(mx / ml * lift, my / ml * lift, mz / ml * lift);
      out.push([nodes[ia], nodes[ib], ci]);
    }
    return out;
  }

  /* 倾斜圆环（轨道） */
  function addOrbit(mesh, o) {
    var idx = [];
    var cx1 = Math.cos(o.tiltX), sx1 = Math.sin(o.tiltX);
    var cz = Math.cos(o.tiltZ), sz = Math.sin(o.tiltZ);
    for (var i = 0; i <= o.seg; i++) {
      var a = (i / o.seg) * TAU;
      var x = Math.cos(a) * o.r;
      var z = Math.sin(a) * o.r;
      var y1 = -z * sx1;
      var z1 = z * cx1;
      idx.push(mesh.pt(x * cz - y1 * sz, x * sz + y1 * cz, z1));
    }
    mesh.line(idx, !!o.accent, !!o.dash);
    if (o.sat) mesh.orbits.push(o);
  }

  /* 球面均匀散布点（固定种子，尺寸变化时不跳） */
  function surfaceNodes(count, seed) {
    var out = [];
    var s = seed || 1;
    function rnd() {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    }
    for (var i = 0; i < count; i++) {
      var u = rnd() * 2 - 1;
      var v = rnd() * Math.PI * 2;
      var r = Math.sqrt(Math.max(0, 1 - u * u));
      out.push([r * Math.cos(v), u, r * Math.sin(v)]);
    }
    return out;
  }

  /* ---------- 场景 ---------- */
  function Scene(canvas, cfg) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cfg = cfg;
    this.mesh = null;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.progress = reduced ? 1 : 0;
    this.start = 0;
    this.last = 0;
    this.raf = 0;
    this.active = false;
    this.gap = cfg.fps ? 1000 / cfg.fps : 33;
    this.ptx = 0;
    this.pty = 0;
    this.tx = 0;
    this.ty = 0;
    this.top = 0;
    this.hgt = 0;
    this.soft = null;
    this.lastScroll = scrollY;
    this.vel = 0;
    this.extra = 0;
    this.bI = [];
    this.bA = [];
    this.haloG = null;
    this.haloKey = '';
    for (var i = 0; i < BUCKETS; i++) {
      this.bI.push([]);
      this.bA.push([]);
    }
  }

  Scene.prototype.resize = function () {
    var cv = this.canvas;
    var w = cv.clientWidth;
    var h = cv.clientHeight;
    if (!w || !h) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, this.cfg.maxDpr || 1.75);
    var pw = Math.round(w * dpr);
    var ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var box = cv.getBoundingClientRect();
    this.top = box.top + (window.pageYOffset || window.scrollY || 0);
    this.hgt = box.height;
    this.build();
    return true;
  };

  Scene.prototype.build = function () {
    var tier = this.w < 700 ? 0 : this.w < 1080 ? 1 : 2;
    var spec = this.cfg.tiers[tier];
    this.mesh = buildGlobe(spec);
    var n = this.mesh.v.length / 3;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pz = new Float32Array(n);
  };

  /* ---------- 渲染 ---------- */
  function render(sc, ts) {
    var mesh = sc.mesh;
    var ctx = sc.ctx;
    if (!mesh || !sc.w || !sc.h) return;

    var w = sc.w;
    var h = sc.h;
    var lay = sc.cfg.layout(w, h);

    /* 视差缓动 */
    sc.tx += (sc.ptx - sc.tx) * 0.07;
    sc.ty += (sc.pty - sc.ty) * 0.07;

    /* 滚动视差：以「视口中线」为基准，背景比内容慢半拍 */
    var vh = window.innerHeight || 1;
    var lim = vh * 0.9;
    var target = (scrollY + vh * 0.5) - (sc.top + sc.hgt * 0.5);
    if (target > lim) target = lim;
    else if (target < -lim) target = -lim;
    if (sc.soft === null) sc.soft = target;
    sc.soft += (target - sc.soft) * 0.12;
    var prog = sc.soft;
    var fade = 1 - 0.5 * Math.min(1, Math.abs(prog) / lim);

    /* 滚动速度 → 额外自转：滚得越快转得越急，停下即恢复常态 */
    var dv = scrollY - sc.lastScroll;
    sc.lastScroll = scrollY;
    if (dv > 420) dv = 420;
    else if (dv < -420) dv = -420;
    sc.vel += (dv - sc.vel) * 0.18;
    sc.extra += sc.vel * 0.0013;

    var time = reduced ? 0 : ts;
    var ay = lay.spin + time * sc.cfg.speed + sc.tx * 0.2 + sc.extra;
    var ax = lay.tilt + sc.ty * 0.14;

    var cY = Math.cos(ay), sY = Math.sin(ay);
    var cX = Math.cos(ax), sX = Math.sin(ax);
    var v = mesh.v;
    var px = sc.px, py = sc.py, pz = sc.pz;
    var par = sc.cfg.par || 0;
    var R = lay.r, cx = lay.cx, cy = lay.cy + prog * par, dist = lay.dist;
    var n = v.length / 3;
    var i, x, y, z, x1, z1, y2, z2, f;

    for (i = 0; i < n; i++) {
      x = v[i * 3];
      y = v[i * 3 + 1];
      z = v[i * 3 + 2];
      x1 = x * cY + z * sY;
      z1 = z * cY - x * sY;
      y2 = y * cX - z1 * sX;
      z2 = y * sX + z1 * cX;
      f = dist / (dist - z2);
      px[i] = cx + x1 * f * R;
      py[i] = cy - y2 * f * R;
      pz[i] = (z2 + 1) * 0.5; /* 0 远 → 1 近 */
    }

    ctx.clearRect(0, 0, w, h);

    /* 分桶收集线段 */
    var bI = sc.bI, bA = sc.bA;
    for (i = 0; i < BUCKETS; i++) {
      bI[i].length = 0;
      bA[i].length = 0;
    }

    var strips = mesh.s;
    var prog = sc.progress;
    var s, k, idx, lim, p0, p1, t, b, arr;
    for (s = 0; s < strips.length; s++) {
      if (strips[s][2]) continue; /* 虚线环单独描，不参与合批 */
      idx = strips[s][0];
      arr = strips[s][1] ? bA : bI;
      lim = Math.max(2, Math.ceil(idx.length * prog));
      for (k = 0; k < lim - 1; k++) {
        p0 = idx[k];
        p1 = idx[k + 1];
        t = (pz[p0] + pz[p1]) * 0.5;
        b = (t * BUCKETS) | 0;
        if (!(b > 0)) b = 0;                    /* 轨道环超出球面时 t 可能为负 */
        else if (b > BUCKETS - 1) b = BUCKETS - 1;
        arr[b].push(px[p0], py[p0], px[p1], py[p1]);
      }
    }

    var onDark = sc.cfg.tone === 'dark';
    var cInk = onDark ? palette.fg : palette.ink;
    var cAcc = onDark ? palette.acc2 : palette.accent;
    var aI = sc.cfg.alpha;
    var aA = sc.cfg.alphaAccent;
    var aI0 = aI[0] * fade, aI1 = aI[1] * fade;
    var aA0 = aA[0] * fade, aA1 = aA[1] * fade;

    /* 中心光晕：单位圆渐变，靠 scale 复用，避免逐帧创建 */
    if (!sc.haloG || sc.haloKey !== cAcc) {
      var hg = ctx.createRadialGradient(0, 0, 0.01, 0, 0, 1);
      hg.addColorStop(0, 'rgba(' + cAcc + ',0.055)');
      hg.addColorStop(0.38, 'rgba(' + cAcc + ',0.026)');
      hg.addColorStop(0.66, 'rgba(' + cAcc + ',0.008)');
      hg.addColorStop(1, 'rgba(' + cAcc + ',0)');
      sc.haloG = hg;
      sc.haloKey = cAcc;
    }
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(cx, cy);
    ctx.scale(R * 2.35, R * 2.35);
    ctx.fillStyle = sc.haloG;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = sc.cfg.lineWidth || 1;
    ctx.lineCap = 'round';

    var j, len, q;
    for (b = 0; b < BUCKETS; b++) {
      q = (b + 0.5) / BUCKETS;

      arr = bI[b];
      len = arr.length;
      if (len) {
        ctx.beginPath();
        for (j = 0; j < len; j += 4) {
          ctx.moveTo(arr[j], arr[j + 1]);
          ctx.lineTo(arr[j + 2], arr[j + 3]);
        }
        ctx.strokeStyle = 'rgba(' + cInk + ',' + (aI0 + (aI1 - aI0) * q).toFixed(3) + ')';
        ctx.stroke();
      }

      arr = bA[b];
      len = arr.length;
      if (len) {
        ctx.beginPath();
        for (j = 0; j < len; j += 4) {
          ctx.moveTo(arr[j], arr[j + 1]);
          ctx.lineTo(arr[j + 2], arr[j + 3]);
        }
        ctx.strokeStyle = 'rgba(' + cAcc + ',' + (aA0 + (aA1 - aA0) * q).toFixed(3) + ')';
        ctx.stroke();
      }
    }

    /* 近景辉光：最近两档再描一遍粗线，低透明度做出光的扩散 */
    var baseLW = sc.cfg.lineWidth || 1;
    ctx.lineWidth = baseLW * 2.8;
    for (b = BUCKETS - 2; b < BUCKETS; b++) {
      q = (b + 0.5) / BUCKETS;
      arr = bI[b];
      len = arr.length;
      if (len) {
        ctx.beginPath();
        for (j = 0; j < len; j += 4) {
          ctx.moveTo(arr[j], arr[j + 1]);
          ctx.lineTo(arr[j + 2], arr[j + 3]);
        }
        ctx.strokeStyle = 'rgba(' + cInk + ',' + ((aI0 + (aI1 - aI0) * q) * 0.3).toFixed(3) + ')';
        ctx.stroke();
      }
      arr = bA[b];
      len = arr.length;
      if (len) {
        ctx.beginPath();
        for (j = 0; j < len; j += 4) {
          ctx.moveTo(arr[j], arr[j + 1]);
          ctx.lineTo(arr[j + 2], arr[j + 3]);
        }
        ctx.strokeStyle = 'rgba(' + cAcc + ',' + ((aA0 + (aA1 - aA0) * q) * 0.3).toFixed(3) + ')';
        ctx.stroke();
      }
    }
    ctx.lineWidth = baseLW;

    /* 虚线轨道环 */
    for (s = 0; s < strips.length; s++) {
      if (!strips[s][2]) continue;
      idx = strips[s][0];
      lim = Math.max(2, Math.ceil(idx.length * prog));
      ctx.save();
      ctx.setLineDash([3, 8]);
      ctx.beginPath();
      for (k = 0; k < lim - 1; k++) {
        ctx.moveTo(px[idx[k]], py[idx[k]]);
        ctx.lineTo(px[idx[k + 1]], py[idx[k + 1]]);
      }
      ctx.strokeStyle = 'rgba(' + cInk + ',' + (aI1 * 0.58).toFixed(3) + ')';
      ctx.stroke();
      ctx.restore();
    }

    /* 节点之间的连线 */
    var arcs = mesh.arcs;
    if (arcs && arcs.length) {
      ctx.lineWidth = 0.9;
      for (i = 0; i < arcs.length; i++) {
        var A = arcs[i][0], B = arcs[i][1], C = arcs[i][2];
        t = (pz[A] + pz[B]) * 0.5;
        if (t < 0.36) continue; /* 背面的弧不画，避免穿模 */
        ctx.beginPath();
        ctx.moveTo(px[A], py[A]);
        ctx.quadraticCurveTo(px[C], py[C], px[B], py[B]);
        ctx.strokeStyle = 'rgba(' + cAcc + ',' + (((t - 0.36) / 0.64) * 0.42 * fade).toFixed(3) + ')';
        ctx.stroke();
      }
      ctx.lineWidth = baseLW;
    }

    /* 沿轨卫星：小亮点带外晕 */
    var orbs = mesh.orbits;
    if (orbs && orbs.length) {
      for (i = 0; i < orbs.length; i++) {
        var o = orbs[i];
        var ang = o.phase + time * o.sat * 0.001;
        var oX = Math.cos(ang) * o.r;
        var oZ = Math.sin(ang) * o.r;
        var ocx = Math.cos(o.tiltX), osx = Math.sin(o.tiltX);
        var ocz = Math.cos(o.tiltZ), osz = Math.sin(o.tiltZ);
        var qy = -oZ * osx;
        var qz = oZ * ocx;
        var wX = oX * ocz - qy * osz;
        var wY = oX * osz + qy * ocz;
        var wZ = qz;

        var sX1 = wX * cY + wZ * sY;
        var sZ1 = wZ * cY - wX * sY;
        var sY2 = wY * cX - sZ1 * sX;
        var sZ2 = wY * sX + sZ1 * cX;
        var sF = dist / (dist - sZ2);
        var spx = cx + sX1 * sF * R;
        var spy = cy - sY2 * sF * R;
        var st = (sZ2 + 1) * 0.5;
        var sr = 1.3 + st * 2.3;
        var sa = (0.18 + st * 0.72) * fade;

        /* 细环 + 实心核，比模糊光斑更"工程图" */
        ctx.beginPath();
        ctx.arc(spx, spy, sr * 2.6, 0, TAU);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(' + cAcc + ',' + (sa * 0.4).toFixed(3) + ')';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(spx, spy, sr * 0.62, 0, TAU);
        ctx.fillStyle = 'rgba(' + cAcc + ',' + sa.toFixed(3) + ')';
        ctx.fill();
      }
      ctx.lineWidth = baseLW;
    }

    /* 表面数据点：外晕 + 脉冲核心 */
    var nodes = mesh.nodes;
    if (nodes && nodes.length) {
      for (i = 0; i < nodes.length; i++) {
        var ni = nodes[i];
        t = pz[ni];
        if (t < 0.5) continue; /* 只画正面，避免背面噪点 */
        var pulse = reduced ? 1 : 0.74 + 0.26 * Math.sin(time * 0.0016 + i * 1.9);
        ctx.beginPath();
        ctx.arc(px[ni], py[ni], 3.2 + t * 2.8, 0, TAU);
        ctx.fillStyle = 'rgba(' + cAcc + ',' + (0.055 * t * pulse * fade).toFixed(3) + ')';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px[ni], py[ni], 0.9 + t * 1.5, 0, TAU);
        ctx.fillStyle = 'rgba(' + cAcc + ',' + ((0.16 + (t - 0.5) * 0.86) * pulse * fade).toFixed(3) + ')';
        ctx.fill();
      }
    }
  }

  /* ---------- 循环 ---------- */
  function loop(sc, ts) {
    if (!sc.active) {
      sc.raf = 0;
      return;
    }
    if (!sc.start) sc.start = ts;
    if (sc.progress < 1) {
      sc.progress = Math.min(1, (ts - sc.start) / 1000);
    }
    if (ts - sc.last >= sc.gap) {
      sc.last = ts;
      render(sc, ts);
    }
    sc.raf = window.requestAnimationFrame(function (t) {
      loop(sc, t);
    });
  }

  function start(sc) {
    if (reduced || doc.hidden || sc.raf) return;
    sc.lastScroll = scrollY;
    sc.soft = null; /* 恢复时直接对齐，避免从旧值滑过来 */
    sc.raf = window.requestAnimationFrame(function (t) {
      loop(sc, t);
    });
  }

  function stop(sc) {
    if (sc.raf) {
      window.cancelAnimationFrame(sc.raf);
      sc.raf = 0;
    }
  }

  /* ---------- 实例 ---------- */
  var scenes = [];

  function mount(canvas, cfg) {
    if (!canvas || !canvas.getContext) return null;
    var sc = new Scene(canvas, cfg);
    if (!sc.resize()) return null;
    scenes.push(sc);
    render(sc, 0);
    if (reduced) return sc;

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          sc.active = entries[i].isIntersecting;
          if (sc.active) start(sc);
          else stop(sc);
        }
      }, { threshold: 0 });
      io.observe(canvas);
    } else {
      sc.active = true;
      start(sc);
    }

    if (cfg.parallax) {
      var host = canvas.parentNode;
      host.addEventListener('pointermove', function (e) {
        var r = canvas.getBoundingClientRect();
        sc.ptx = ((e.clientX - r.left) / r.width) * 2 - 1;
        sc.pty = ((e.clientY - r.top) / r.height) * 2 - 1;
      }, { passive: true });
      host.addEventListener('pointerleave', function () {
        sc.ptx = 0;
        sc.pty = 0;
      }, { passive: true });
    }
    return sc;
  }

  /* 首屏：经纬线球体 + 三轨道环（含虚线环）+ 沿轨卫星 */
  mount(doc.getElementById('bgHero'), {
    tone: 'ink',
    fps: 30,
    maxDpr: 1.75,
    speed: 0.00007,
    lineWidth: 1,
    alpha: [0.05, 0.30],
    alphaAccent: [0.09, 0.46],
    par: 0.2,
    parallax: true,
    layout: function (w, h) {
      var phone = w < 760;
      var stack = w < 920; /* 与 CSS 断点一致：920 以下首屏改为单列 */
      return {
        cx: w * (phone ? 0.54 : stack ? 0.8 : 0.665),
        cy: h * (phone ? 0.235 : stack ? 0.19 : 0.415),
        r: Math.min(w, h) * (phone ? 0.44 : stack ? 0.33 : 0.355),
        dist: 3.4,
        tilt: 0.3,
        spin: -0.42
      };
    },
    tiers: [
      {
        meridians: 9, mSeg: 22, parallels: 6, pSeg: 34, nodes: 9, arcs: 3,
        orbits: [
          { r: 1.42, tiltX: 0.42, tiltZ: 0.16, seg: 56, sat: 0.46, phase: 0.7 },
          { r: 1.72, tiltX: -0.12, tiltZ: -0.3, seg: 64, accent: true, sat: -0.34, phase: 2.4 }
        ]
      },
      {
        meridians: 12, mSeg: 28, parallels: 7, pSeg: 44, nodes: 11, arcs: 5,
        orbits: [
          { r: 1.42, tiltX: 0.42, tiltZ: 0.16, seg: 72, sat: 0.46, phase: 0.7 },
          { r: 1.72, tiltX: -0.12, tiltZ: -0.3, seg: 84, accent: true, sat: -0.34, phase: 2.4 },
          { r: 1.94, tiltX: 0.74, tiltZ: 0.52, seg: 92, dash: true }
        ]
      },
      {
        meridians: 16, mSeg: 36, parallels: 9, pSeg: 60, nodes: 14, arcs: 7,
        orbits: [
          { r: 1.4, tiltX: 0.42, tiltZ: 0.16, seg: 88, sat: 0.46, phase: 0.7 },
          { r: 1.7, tiltX: -0.12, tiltZ: -0.3, seg: 104, accent: true, sat: -0.34, phase: 2.4 },
          { r: 1.94, tiltX: 0.74, tiltZ: 0.52, seg: 108, dash: true, sat: 0.24, phase: 4.1 }
        ]
      }
    ]
  });

  /* 联系区：经线球体 + 双轨道环，右侧出血 */
  mount(doc.getElementById('bgContact'), {
    tone: 'dark',
    fps: 24,
    maxDpr: 1.75,
    speed: 0.000055,
    lineWidth: 1,
    alpha: [0.03, 0.175],
    alphaAccent: [0.06, 0.27],
    par: 0.16,
    parallax: false,
    layout: function (w, h) {
      var narrow = w < 760;
      return {
        cx: w * (narrow ? 0.98 : 0.9),
        cy: h * (narrow ? 0.07 : 0.5),
        r: Math.min(w, h) * (narrow ? 0.42 : 0.4),
        dist: 3.6,
        tilt: -0.22,
        spin: 1.1
      };
    },
    tiers: [
      {
        meridians: 10, mSeg: 20, parallels: 4, pSeg: 30, nodes: 6, arcs: 2,
        orbits: [
          { r: 1.3, tiltX: 0.5, tiltZ: 0.2, seg: 60, accent: true, sat: 0.4, phase: 1.2 }
        ]
      },
      {
        meridians: 14, mSeg: 26, parallels: 5, pSeg: 38, nodes: 8, arcs: 3,
        orbits: [
          { r: 1.3, tiltX: 0.5, tiltZ: 0.2, seg: 76, accent: true, sat: 0.4, phase: 1.2 },
          { r: 1.62, tiltX: -0.28, tiltZ: -0.42, seg: 84, dash: true }
        ]
      },
      {
        meridians: 18, mSeg: 32, parallels: 6, pSeg: 46, nodes: 10, arcs: 4,
        orbits: [
          { r: 1.3, tiltX: 0.5, tiltZ: 0.2, seg: 92, accent: true, sat: 0.4, phase: 1.2 },
          { r: 1.62, tiltX: -0.28, tiltZ: -0.42, seg: 100, dash: true, sat: -0.3, phase: 3.6 }
        ]
      }
    ]
  });

  if (!scenes.length) return;

  /* ---------- 主题切换后重绘 ---------- */
  var themeTimer = null;
  function onTheme() {
    window.clearTimeout(themeTimer);
    themeTimer = window.setTimeout(function () {
      refreshPalette();
      for (var i = 0; i < scenes.length; i++) render(scenes[i], 0);
    }, 60);
  }
  if (window.MutationObserver) {
    new MutationObserver(onTheme).observe(docEl, { attributes: true, attributeFilter: ['data-theme'] });
  }
  window.addEventListener('resize', function () {
    window.clearTimeout(themeTimer);
    themeTimer = window.setTimeout(onTheme, 180);
  });

  /* ---------- 尺寸响应 ---------- */
  var resizeTimer = null;
  function relayout() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      for (var i = 0; i < scenes.length; i++) {
        scenes[i].resize();
        if (reduced || !scenes[i].active) render(scenes[i], 0);
      }
    }, 160);
  }
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(relayout);
    for (var i = 0; i < scenes.length; i++) ro.observe(scenes[i].canvas);
  } else {
    window.addEventListener('resize', relayout);
  }

  /* ---------- 标签页隐藏时暂停 ---------- */
  doc.addEventListener('visibilitychange', function () {
    for (var i = 0; i < scenes.length; i++) {
      if (doc.hidden) stop(scenes[i]);
      else if (scenes[i].active) start(scenes[i]);
    }
  });
})();
