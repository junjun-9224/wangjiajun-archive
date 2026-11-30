/* ============================================================
   个人数据档案 — interactions
   vanilla JS, no dependencies
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (sel, ctx) { return (ctx || doc).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); };

  /* ---------------------------------------------------------
     Theme
     --------------------------------------------------------- */
  var themeBtn = $('#themeBtn');
  var themeMeta = doc.querySelector('meta[name="theme-color"]');
  var STORE_KEY = 'wjj-site-theme';

  function applyTheme(theme, persist) {
    root.setAttribute('data-theme', theme);
    if (themeMeta) themeMeta.setAttribute('content', theme === 'ink' ? '#0D0C0B' : '#F3EEE5');
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', theme === 'ink' ? 'true' : 'false');
      themeBtn.setAttribute('aria-label', theme === 'ink' ? '切换到浅色主题' : '切换到深色主题');
    }
    if (persist) { try { localStorage.setItem(STORE_KEY, theme); } catch (e) {} }
    if (window.__dotsRecolor) window.__dotsRecolor();
  }

  var savedTheme = null;
  try { savedTheme = localStorage.getItem(STORE_KEY); } catch (e) {}
  applyTheme(savedTheme === 'ink' ? 'ink' : 'paper', false);

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      applyTheme(root.getAttribute('data-theme') === 'ink' ? 'paper' : 'ink', true);
    });
  }

  /* ---------------------------------------------------------
     Nav: stuck state, progress, active link, mobile menu
     --------------------------------------------------------- */
  var nav = $('#nav');
  var progressBar = $('#progressBar');
  var navLinks = $('#navLinks');
  var menuBtn = $('#menuBtn');
  var sectionIds = ['about', 'timeline', 'experience', 'projects', 'skills', 'honors', 'contact'];

  function onScroll() {
    var y = window.scrollY || doc.documentElement.scrollTop;
    if (nav) nav.classList.toggle('is-stuck', y > 12);

    var h = doc.documentElement.scrollHeight - window.innerHeight;
    var p = h > 0 ? Math.min(1, Math.max(0, y / h)) : 0;
    if (progressBar) progressBar.style.width = (p * 100).toFixed(2) + '%';

    // active section: the last one whose top passed the 30% viewport line
    var current = '';
    var line = window.innerHeight * 0.32;
    sectionIds.forEach(function (id) {
      var el = doc.getElementById(id);
      if (!el) return;
      var r = el.getBoundingClientRect();
      if (r.top <= line) current = id;
    });
    $$('.nav-links a[data-nav]').forEach(function (a) {
      a.classList.toggle('is-active', a.getAttribute('data-nav') === current);
    });

    updateRail();
  }

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { onScroll(); ticking = false; });
  }, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      var open = doc.body.classList.toggle('nav-open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    });
  }
  $$('.nav-links a').forEach(function (a) {
    a.addEventListener('click', function () {
      doc.body.classList.remove('nav-open');
      if (menuBtn) {
        menuBtn.setAttribute('aria-expanded', 'false');
        menuBtn.setAttribute('aria-label', '打开菜单');
      }
    });
  });

  /* ---------------------------------------------------------
     Reveal on scroll
     --------------------------------------------------------- */
  var revealEls = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------------------------------------------------------
     Hero counters
     --------------------------------------------------------- */
  function animateCount(el) {
    var target = parseFloat(el.getAttribute('data-count')) || 0;
    var suffix = el.getAttribute('data-suffix') || '';
    if (reduceMotion) { el.textContent = target + suffix; return; }
    var start = performance.now();
    var dur = 1400;
    function tick(now) {
      var t = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(target * eased) + suffix;
      if (t < 1) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  var statNums = $$('.stat-num');
  if ('IntersectionObserver' in window) {
    var statIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { animateCount(en.target); statIO.unobserve(en.target); }
      });
    }, { threshold: 0.5 });
    statNums.forEach(function (el) { statIO.observe(el); });
  }

  /* ---------------------------------------------------------
     Timeline: filter, expand, rail fill
     --------------------------------------------------------- */
  var tlItems = $$('.tl-item');
  var tlFill = $('#tlFill');

  function updateRail() {
    if (!tlFill) return;
    var items = $('.tl-items');
    if (!items) return;
    var r = items.getBoundingClientRect();
    var vh = window.innerHeight;
    var startLine = vh * 0.55;
    var p = (startLine - r.top) / Math.max(1, r.height);
    p = Math.min(1, Math.max(0, p));
    tlFill.style.transform = 'scaleY(' + p.toFixed(4) + ')';
  }

  tlItems.forEach(function (item) {
    item.addEventListener('click', function (e) {
      // don't hijack text selection
      if (window.getSelection && String(window.getSelection()).length > 0) return;
      item.classList.toggle('is-open');
    });
    item.setAttribute('tabindex', '0');
    item.setAttribute('role', 'button');
    item.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        item.classList.toggle('is-open');
      }
    });
  });

  $$('.chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var f = chip.getAttribute('data-filter');
      $$('.chip').forEach(function (c) {
        var on = c === chip;
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      tlItems.forEach(function (item) {
        var show = f === 'all' || item.getAttribute('data-cat') === f;
        item.classList.toggle('is-hidden', !show);
        if (!show) item.classList.remove('is-open');
      });
      window.setTimeout(updateRail, 60);
    });
  });

  /* ---------------------------------------------------------
     Project modal
     --------------------------------------------------------- */
  var modal = $('#modal');
  var modalBody = $('#modalBody');
  var lastFocus = null;

  function openModal(id) {
    var tpl = doc.getElementById('detail-' + id);
    if (!tpl || !modal || !modalBody) return;
    lastFocus = doc.activeElement;
    modalBody.innerHTML = '';
    modalBody.appendChild(tpl.content.cloneNode(true));
    modal.hidden = false;
    doc.body.style.overflow = 'hidden';
    window.requestAnimationFrame(function () { modal.classList.add('is-in'); });
    var closeBtn = $('.modal-close', modal);
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    if (!modal || modal.hidden) return;
    modal.classList.remove('is-in');
    doc.body.style.overflow = '';
    window.setTimeout(function () {
      modal.hidden = true;
      modalBody.innerHTML = '';
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }, reduceMotion ? 0 : 300);
  }

  $$('[data-open]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      openModal(btn.getAttribute('data-open'));
    });
  });
  if (modal) {
    $$('[data-close]', modal).forEach(function (el) {
      el.addEventListener('click', closeModal);
    });
    doc.addEventListener('keydown', function (e) {
      if (modal.hidden) return;
      if (e.key === 'Escape') closeModal();
      if (e.key === 'Tab') {
        var focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal)
          .filter(function (el) { return el.offsetParent !== null; });
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  /* ---------------------------------------------------------
     邮箱：点击展开 + 复制到剪贴板
     地址以 base64 存放，源码中不出现明文
     --------------------------------------------------------- */
  function decodeValue(raw) {
    if (!raw) return '';
    try {
      var bin = window.atob(raw);
      if (window.TextDecoder) {
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new window.TextDecoder('utf-8').decode(bytes);
      }
      return bin;
    } catch (e) {
      return '';
    }
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return false; }
      );
    }
    try {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      var ok = doc.execCommand('copy');
      doc.body.removeChild(ta);
      return Promise.resolve(ok);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  var mailBtn = doc.getElementById('mailBtn');
  if (mailBtn) {
    var mailFull = decodeValue(mailBtn.getAttribute('data-enc'));
    var mailMasked = $('.masked', mailBtn);
    var mailHint = $('.mail-hint', mailBtn.parentNode);
    var mailDefault = mailMasked ? mailMasked.textContent : '';
    var hintDefault = mailHint ? mailHint.textContent : '';
    var mailOpen = false;
    var hintTimer = null;

    if (mailMasked && mailFull) {
      mailBtn.addEventListener('click', function () {
        mailOpen = !mailOpen;
        mailBtn.setAttribute('aria-expanded', mailOpen ? 'true' : 'false');
        mailBtn.setAttribute('aria-label', mailOpen ? '收起邮箱' : '展开完整邮箱并复制');
        mailMasked.textContent = mailOpen ? mailFull : mailDefault;

        if (!mailHint) return;
        window.clearTimeout(hintTimer);
        if (!mailOpen) {
          mailHint.textContent = hintDefault;
          return;
        }
        copyText(mailFull).then(function (ok) {
          mailHint.textContent = ok ? '已复制到剪贴板 · 再次点击收起' : '再次点击收起';
          hintTimer = window.setTimeout(function () {
            mailHint.textContent = hintDefault;
          }, 4000);
        });
      });
    }
  }

  /* ---------------------------------------------------------
     Hero dot field — layered dust + cursor lens
     三层景深 / 批量绘制（按透明度分 4 桶，每桶一次 fill）
     --------------------------------------------------------- */
  var canvas = $('#dotCanvas');
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    var TAU = Math.PI * 2;
    var dots = [];
    var W = 0;
    var H = 0;
    var dpr = 1;
    var rafId = null;
    var visible = true;
    var lastTs = 0;
    var frameGap = 1000 / 45;
    var colors = { ink: '21,18,15', accent: '200,64,30' };
    var isInk = false;

    /* 滚动缓存 + 缓动值：视差用，避免每帧读布局 */
    var scrollY = window.pageYOffset || window.scrollY || 0;
    var softScroll = scrollY;
    window.addEventListener('scroll', function () {
      scrollY = window.pageYOffset || window.scrollY || 0;
    }, { passive: true });

    /* 指针：目标 / 缓动 / 光晕强度 */
    var pointer = { x: -9999, y: -9999, ex: 0, ey: 0, glow: 0, on: false };

    /* 景深分层：远（细密低对比）→ 近（稀疏大点） */
    var LAYERS = [
      { gap: 46, jitter: .5,  rMin: .5,  rMax: .95, aMin: .05,  aMax: .1,   drift: 3,   spd: .48, acc: .03 },
      { gap: 38, jitter: .44, rMin: .95, rMax: 1.5, aMin: .1,   aMax: .19,  drift: 5,   spd: .78, acc: .12 },
      { gap: 68, jitter: .5,  rMin: 1.5, rMax: 2.3, aMin: .12,  aMax: .23,  drift: 7,   spd: 1.0, acc: .24 }
    ];
    var LEVEL_ALPHA = [0.055, 0.12, 0.21, 0.38];

    /* 8 条绘制通道：4 档透明度 × 2 种颜色 */
    var buckets = [];
    for (var bi = 0; bi < 8; bi++) buckets.push([]);
    var near = [];

    function hexToRgb(h) {
      h = (h || '').replace('#', '').trim();
      if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
      if (!/^[0-9a-f]{6}$/i.test(h)) return '';
      var n = parseInt(h, 16);
      return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
    }

    function readColors() {
      var cs = getComputedStyle(root);
      var ink = hexToRgb(cs.getPropertyValue('--ink'));
      var accent = hexToRgb(cs.getPropertyValue('--accent'));
      if (ink) colors.ink = ink;
      if (accent) colors.accent = accent;
      isInk = root.getAttribute('data-theme') === 'ink';
      if (!reduceMotion) return;
      renderStatic();
    }

    function sizeCanvas() {
      W = canvas.clientWidth || canvas.offsetWidth;
      H = canvas.clientHeight || canvas.offsetHeight;
      dpr = Math.min(window.devicePixelRatio || 1, W < 760 ? 1.6 : 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildDots();
    }

    function buildDots() {
      dots = [];
      var scale = W < 640 ? 1.15 : 1;
      for (var L = 0; L < LAYERS.length; L++) {
        var cfg = LAYERS[L];
        var gap = cfg.gap * scale;
        var cols = Math.ceil(W / gap) + 1;
        var rows = Math.ceil(H / gap) + 1;
        for (var i = 0; i < cols; i++) {
          for (var j = 0; j < rows; j++) {
            var gx = i * gap;
            var gy = j * gap;
            /* 大尺度疏密：让点阵成团成带，而不是均匀撒盐 */
            var clump = 0.42 + 0.62 * (0.5 + 0.5 * Math.sin(gx * 0.0043 + gy * 0.0027 + 0.6)) *
              (0.55 + 0.45 * Math.cos(gy * 0.0062 - gx * 0.0019 - 1.1));
            dots.push({
              x: gx + (Math.random() - .5) * gap * cfg.jitter,
              y: gy + (Math.random() - .5) * gap * cfg.jitter,
              r: cfg.rMin + Math.random() * (cfg.rMax - cfg.rMin),
              a: (cfg.aMin + Math.random() * (cfg.aMax - cfg.aMin)) * clump,
              sp: cfg.spd * (.65 + Math.random() * .7),
              sd: Math.random() * TAU,
              df: cfg.drift * (.55 + Math.random() * .9),
              acc: Math.random() < cfg.acc,
              spark: L > 0 && Math.random() < 0.014,
              lvf: L === 0 ? 0.3 : L === 1 ? 0.62 : 1
            });
          }
        }
      }
      if (!pointer.on) {
        pointer.ex = W * .5;
        pointer.ey = H * .42;
      }
    }

    function render(ts) {
      var t = ts * 0.001;
      var i, k, d, m;

      /* 指针缓动 */
      var want = pointer.on ? 1 : 0;
      pointer.glow += (want - pointer.glow) * 0.09;
      if (pointer.on) {
        pointer.ex += (pointer.x - pointer.ex) * 0.16;
        pointer.ey += (pointer.y - pointer.ey) * 0.16;
      }
      var lens = pointer.glow > 0.02;

      /* 滚动视差：整片点阵比内容慢半拍，越近的层位移越大 */
      softScroll += (scrollY - softScroll) * 0.12;
      var shift = Math.min(Math.max(softScroll, 0), 900) * 0.22;
      var fade = 1 - 0.55 * Math.min(1, Math.max(softScroll, 0) / 900);

      for (i = 0; i < buckets.length; i++) buckets[i].length = 0;
      near.length = 0;

      var px = pointer.ex;
      var py = pointer.ey;
      var R2 = 26000; /* ≈160px */

      for (k = 0; k < dots.length; k++) {
        d = dots[k];
        var x = d.x + Math.sin(t * d.sp + d.sd) * d.df;
        var y = d.y + Math.cos(t * d.sp * .78 + d.sd * 1.7) * d.df + shift * d.lvf;
        var a = d.a * (0.76 + 0.24 * Math.sin(t * d.sp * 1.5 + d.sd * 2.1 + (x + y) * 0.004)) * fade;
        var r = d.r;
        var acc = d.acc;

        /* 亮点：少量大颗粒，作为视线落点 */
        if (d.spark) {
          r *= 2.2;
          a *= 2.5;
          acc = true;
        }

        if (lens) {
          var dx = x - px;
          var dy = y - py;
          var d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            var dist = Math.sqrt(d2) || 1;
            var f = 1 - dist / 161;
            f = f * f;
            var push = f * 14 * pointer.glow;
            x += (dx / dist) * push;
            y += (dy / dist) * push;
            a += f * 0.40 * pointer.glow;
            r += f * 1.4 * pointer.glow;
            if (f > 0.4) acc = true;
            if (f > 0.08 && near.length < 96) near.push(x, y, f);
          }
        }

        var lvl = a < 0.08 ? 0 : a < 0.16 ? 1 : a < 0.3 ? 2 : 3;
        buckets[lvl * 2 + (acc ? 1 : 0)].push(x, y, r);
      }

      ctx.clearRect(0, 0, W, H);

      /* 朱红极光：跟随指针，离开后淡出 */
      if (pointer.glow > 0.02) {
        var R = 190;
        var gA = (isInk ? 0.075 : 0.15) * pointer.glow;
        var gr = ctx.createRadialGradient(px, py, 0, px, py, R);
        gr.addColorStop(0, 'rgba(' + colors.accent + ',' + gA.toFixed(3) + ')');
        gr.addColorStop(0.42, 'rgba(' + colors.accent + ',' + (gA * 0.34).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(' + colors.accent + ',0)');
        ctx.fillStyle = gr;
        ctx.fillRect(px - R, py - R, R * 2, R * 2);
      }

      /* 星链：每个点只连最近的邻居，避免交叉成一团乱线 */
      var n = near.length / 3;
      if (n > 1) {
        ctx.beginPath();
        var lines = 0;
        for (i = 0; i < n; i++) {
          var ax = near[i * 3];
          var ay = near[i * 3 + 1];
          var best = -1;
          var bestD = 5400;
          for (k = 0; k < n; k++) {
            if (k === i) continue;
            var qx = ax - near[k * 3];
            var qy = ay - near[k * 3 + 1];
            var dd = qx * qx + qy * qy;
            if (dd < bestD) {
              bestD = dd;
              best = k;
            }
          }
          if (best > i) {
            ctx.moveTo(ax, ay);
            ctx.lineTo(near[best * 3], near[best * 3 + 1]);
            lines++;
          }
        }
        if (lines) {
          ctx.strokeStyle = 'rgba(' + colors.accent + ',' + (0.24 * pointer.glow).toFixed(3) + ')';
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }

      /* 批量描点：8 次 fill 取代逐点 fill */
      for (m = 0; m < 8; m++) {
        var arr = buckets[m];
        if (!arr.length) continue;
        ctx.beginPath();
        for (i = 0; i < arr.length; i += 3) {
          ctx.moveTo(arr[i] + arr[i + 2], arr[i + 1]);
          ctx.arc(arr[i], arr[i + 1], arr[i + 2], 0, TAU);
        }
        ctx.fillStyle = 'rgba(' + ((m & 1) ? colors.accent : colors.ink) + ',' + LEVEL_ALPHA[m >> 1] + ')';
        ctx.fill();
      }
    }

    function renderStatic() {
      if (!W || !H) return;
      pointer.glow = 0;
      render(0);
    }

    function draw(ts) {
      rafId = visible ? window.requestAnimationFrame(draw) : null;
      if (!visible || ts - lastTs < frameGap) return;
      lastTs = ts;
      render(ts);
    }

    function startLoop() {
      if (rafId || reduceMotion) return;
      lastTs = 0;
      softScroll = scrollY;
      rafId = window.requestAnimationFrame(draw);
    }

    function stopLoop() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    readColors();
    sizeCanvas();
    window.__dotsRecolor = readColors;

    if (!reduceMotion) startLoop();
    else renderStatic();

    var hero = $('.hero');
    if (hero) {
      hero.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        var r = canvas.getBoundingClientRect();
        pointer.x = e.clientX - r.left;
        pointer.y = e.clientY - r.top;
        pointer.on = true;
      }, { passive: true });
      hero.addEventListener('pointerleave', function () {
        pointer.on = false;
      }, { passive: true });
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) startLoop();
        else stopLoop();
      }, { threshold: 0 }).observe(hero || canvas);
    }

    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden) stopLoop();
      else if (visible) startLoop();
    });

    var rz;
    window.addEventListener('resize', function () {
      window.clearTimeout(rz);
      rz = window.setTimeout(function () {
        sizeCanvas();
        if (reduceMotion) renderStatic();
      }, 180);
    });
  }

  /* ---------------------------------------------------------
     Card spotlight + reveal stagger
     --------------------------------------------------------- */
  var finePointer = false;
  try {
    finePointer = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  } catch (e) { finePointer = false; }

  if (finePointer) {
    $$('.pcard, .contact-card').forEach(function (card) {
      var rect = null;
      var raf = 0;
      var mx = 0;
      var my = 0;

      card.addEventListener('pointerenter', function () {
        rect = card.getBoundingClientRect();
      }, { passive: true });

      card.addEventListener('pointermove', function (e) {
        if (!rect) rect = card.getBoundingClientRect();
        mx = e.clientX - rect.left;
        my = e.clientY - rect.top;
        if (raf) return;
        raf = window.requestAnimationFrame(function () {
          raf = 0;
          card.style.setProperty('--mx', mx + 'px');
          card.style.setProperty('--my', my + 'px');
        });
      }, { passive: true });

      card.addEventListener('pointerleave', function () {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
        rect = null;
        card.style.removeProperty('--mx');
        card.style.removeProperty('--my');
      }, { passive: true });
    });
  }

  /* 时间线逐条级联，避免整块同时淡入 */
  $$('.tl-item').forEach(function (el, i) {
    el.style.setProperty('--d', (Math.min(i, 8) * 0.035).toFixed(3) + 's');
  });

  /* 横向文字带：离屏暂停动画，别让它在屏幕外空转 */
  var mqs = $$('.mq');
  if (mqs.length && 'IntersectionObserver' in window) {
    var mqIo = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var t = entries[i].target;
        if (entries[i].isIntersecting) t.classList.remove('mq-pause');
        else t.classList.add('mq-pause');
      }
    }, { threshold: 0 });
    mqs.forEach(function (el) { mqIo.observe(el); });
  }

  /* ---------------------------------------------------------
     Misc
     --------------------------------------------------------- */
  var yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  onScroll();
})();
