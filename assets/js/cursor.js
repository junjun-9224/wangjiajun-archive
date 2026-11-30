/* ============================================================
   自定义光标
   - 仅在「有精确指针 + 可悬停」的设备启用，触屏保持系统行为
   - 圆点即时跟随，圆环带阻尼跟随，形成层次
   - 悬停可交互元素时圆环放大并显示动作词
   - prefers-reduced-motion：不接管，保留系统指针
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var docEl = doc.documentElement;
  var mq = window.matchMedia ? window.matchMedia.bind(window) : null;
  if (!mq) return;

  var fine = false, reduced = false;
  try {
    fine = mq('(hover: hover) and (pointer: fine)').matches;
    reduced = mq('(prefers-reduced-motion: reduce)').matches;
  } catch (e) { return; }
  if (!fine || reduced) return;

  var HOT = 'a, button, summary, .pcard, .tl-item, .honor, .pillar, .skill, .pipe-step, .mq, .citem';
  var DARK = '.contact, .mq-dark';

  var dot = doc.createElement('div');
  dot.className = 'cur cur-dot';
  dot.setAttribute('aria-hidden', 'true');

  var ring = doc.createElement('div');
  ring.className = 'cur cur-ring';
  ring.setAttribute('aria-hidden', 'true');
  var hole = doc.createElement('i');
  var lbl = doc.createElement('span');
  lbl.className = 'cur-lbl';
  ring.appendChild(hole);
  ring.appendChild(lbl);

  doc.body.appendChild(ring);
  doc.body.appendChild(dot);
  docEl.classList.add('cur-on');

  var mx = -200, my = -200;
  var dx = -200, dy = -200;
  var rx = -200, ry = -200;
  var raf = 0;
  var live = false;

  function paint() {
    var t = 'translate3d(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px,0) translate(-50%,-50%)';
    dot.style.transform = t;
    ring.style.transform = 'translate3d(' + rx.toFixed(2) + 'px,' + ry.toFixed(2) + 'px,0) translate(-50%,-50%)';
  }
  paint();

  function tick() {
    dx += (mx - dx) * 0.42;
    dy += (my - dy) * 0.42;
    rx += (mx - rx) * 0.17;
    ry += (my - ry) * 0.17;
    paint();
    if (Math.abs(mx - rx) > 0.15 || Math.abs(my - ry) > 0.15) {
      raf = window.requestAnimationFrame(tick);
    } else {
      raf = 0;
      dx = rx = mx;
      dy = ry = my;
      paint();
    }
  }

  function show() {
    if (live) return;
    live = true;
    docEl.classList.add('cur-live');
  }
  function hide() {
    if (!live) return;
    live = false;
    docEl.classList.remove('cur-live', 'cur-hot', 'cur-press');
  }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    mx = e.clientX;
    my = e.clientY;
    if (!live) {
      dx = rx = mx;
      dy = ry = my;
      show();
    }
    if (!raf) raf = window.requestAnimationFrame(tick);
  }, { passive: true });

  doc.addEventListener('mouseout', function (e) {
    if (!e.relatedTarget) hide();
  }, { passive: true });
  window.addEventListener('blur', hide);

  function labelOf(el) {
    if (el.getAttribute) {
      var own = el.getAttribute('data-cur');
      if (own) return own;
    }
    if (el.matches('.pcard, .tl-item')) return '展开';
    if (el.matches('#mailBtn')) return '复制';
    if (el.matches('a[href^="http"], a[href^="mailto"]')) return '跳转';
    return '';
  }

  doc.addEventListener('pointerover', function (e) {
    var t = e.target;
    if (!t || t.nodeType !== 1 || !t.closest) return;

    var hit = t.closest(HOT);
    docEl.classList.toggle('cur-hot', !!hit);

    if (hit) {
      var text = labelOf(hit);
      if (text) {
        lbl.textContent = text;
        ring.classList.add('has-lbl');
      } else {
        ring.classList.remove('has-lbl');
      }
    } else {
      ring.classList.remove('has-lbl');
    }

    docEl.classList.toggle('cur-dark', !!t.closest(DARK));
  }, { passive: true });

  doc.addEventListener('pointerdown', function () {
    docEl.classList.add('cur-press');
  }, { passive: true });
  doc.addEventListener('pointerup', function () {
    docEl.classList.remove('cur-press');
  }, { passive: true });
  doc.addEventListener('pointercancel', function () {
    docEl.classList.remove('cur-press');
  }, { passive: true });

  /* 失焦/切页时收掉，避免残影 */
  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) hide();
  });
})();
