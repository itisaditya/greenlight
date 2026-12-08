// Greenlight's buddy: an experiment. A small green light with eyes that hatches out of the panel's counts,
// refuses to come out for Noise, flies to the post you tap and cheers when you apply.
// Off unless you tap the green light next to "Greenlight". No library: one SVG, moved and scaled with the
// browser's own animation engine (transform and opacity only), so the graphics chip does the work and LinkedIn's
// page never re-lays out. Nothing runs while it is asleep or out of sight.
(function () {
  if (globalThis.GreenlightBuddy) return;
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const POP = 'cubic-bezier(.34,1.56,.64,1)';     // overshoots a little, then settles: a pop
  const SETTLE = 'cubic-bezier(.2,.8,.2,1)';
  const live = new Set();                          // creatures on screen, for eye tracking
  let layer = null;

  function stage() {
    if (layer?.isConnected) return layer;
    layer = document.createElement('div');
    layer.className = 'gl-buddy-layer';
    document.documentElement.append(layer);
    return layer;
  }

  const SVG = `<svg viewBox="0 0 48 48" aria-hidden="true">
<defs>
<radialGradient id="gl-b-body" cx="38%" cy="30%" r="72%"><stop offset="0" stop-color="#b6f7cf"/><stop offset=".42" stop-color="#43d184"/><stop offset="1" stop-color="#14844a"/></radialGradient>
<radialGradient id="gl-b-glow"><stop offset="0" stop-color="#34c472" stop-opacity=".5"/><stop offset="1" stop-color="#34c472" stop-opacity="0"/></radialGradient>
</defs>
<ellipse class="gl-b-shadow" cx="24" cy="44.5" rx="11" ry="2.2" fill="#10241a" opacity=".18"/>
<circle cx="24" cy="27" r="23" fill="url(#gl-b-glow)"/>
<g class="gl-b-bod">
<ellipse cx="24" cy="28" rx="17" ry="16.5" fill="#fff" opacity=".92"/>
<ellipse cx="24" cy="28" rx="15.5" ry="15" fill="url(#gl-b-body)"/>
<ellipse cx="18" cy="20.5" rx="4.6" ry="2.6" fill="#fff" opacity=".6" transform="rotate(-28 18 20.5)"/>
<g class="gl-b-look"><g class="gl-b-blink">
<g class="gl-b-eyes"><ellipse cx="19" cy="28" rx="2.4" ry="3.2" fill="#10241a"/><ellipse cx="29" cy="28" rx="2.4" ry="3.2" fill="#10241a"/>
<circle cx="19.8" cy="26.8" r=".85" fill="#fff"/><circle cx="29.8" cy="26.8" r=".85" fill="#fff"/></g>
<g class="gl-b-happy" opacity="0"><path d="M16.4 28.6 Q19 25.2 21.6 28.6" fill="none" stroke="#10241a" stroke-width="1.8" stroke-linecap="round"/><path d="M26.4 28.6 Q29 25.2 31.6 28.6" fill="none" stroke="#10241a" stroke-width="1.8" stroke-linecap="round"/></g>
</g></g>
<ellipse cx="14.6" cy="33" rx="2.5" ry="1.4" fill="#ff8fa3" opacity=".5"/><ellipse cx="33.4" cy="33" rx="2.5" ry="1.4" fill="#ff8fa3" opacity=".5"/>
<path class="gl-b-mouth" d="M21.6 33.4 Q24 35.6 26.4 33.4" fill="none" stroke="#10241a" stroke-width="1.3" stroke-linecap="round"/>
<g class="gl-b-lids" opacity="0"><path d="M15.8 26.2 H22.2" stroke="#10241a" stroke-width="1.7" stroke-linecap="round"/><path d="M25.8 26.2 H32.2" stroke="#10241a" stroke-width="1.7" stroke-linecap="round"/></g>
</g></svg>`;

  // One creature. Its anchor is the bottom middle (its feet), so it can stand on things.
  function creature(size) {
    const c = document.createElement('div');
    c.className = 'gl-b';
    c.style.width = c.style.height = size + 'px';
    c.innerHTML = SVG;
    c.size = size;
    c.q = s => c.querySelector(s);
    stage().append(c);
    live.add(c);
    return c;
  }
  function drop(c) { live.delete(c); c.remove(); }
  const at = (c, x, y, sx = 1, sy = sx, r = 0) =>
    `translate(${x - c.size / 2}px, ${y - c.size}px) rotate(${r}deg) scale(${sx}, ${sy})`;
  const play = (el, frames, ms, easing = 'linear', fill = 'forwards') => el.animate(frames, { duration: ms, easing, fill }).finished.catch(() => {});
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function blink(c, times = 1) {
    const f = [{ transform: 'scaleY(1)' }, { transform: 'scaleY(.1)', offset: .5 }, { transform: 'scaleY(1)' }];
    let p = Promise.resolve();
    for (let i = 0; i < times; i++) p = p.then(() => play(c.q('.gl-b-blink'), f, 150, 'ease-in-out', 'none')).then(() => wait(90));
    return p;
  }
  function happy(c, on) {
    c.q('.gl-b-eyes').setAttribute('opacity', on ? 0 : 1);
    c.q('.gl-b-happy').setAttribute('opacity', on ? 1 : 0);
  }
  function look(c, dx, dy, ms = 180) {
    return play(c.q('.gl-b-look'), [{ transform: `translate(${dx}px, ${dy}px)` }], ms, SETTLE);
  }
  const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

  // ---------- The count cracks ----------
  // A zig-zag crack draws itself across the badge, the badge shivers, then splits in two halves that fall away.
  function crack(badge, deep) {
    const { r } = centre(badge);
    const box = document.createElement('div');
    box.className = 'gl-b-crack';
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = r.width, h = r.height;
    const d = deep ? `M${w * .5} 0 L${w * .38} ${h * .3} L${w * .6} ${h * .48} L${w * .42} ${h * .7} L${w * .55} ${h}`
      : `M${w * .5} 0 L${w * .4} ${h * .3} L${w * .58} ${h * .5}`;
    box.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg>`;
    stage().append(box);
    const path = box.querySelector('path');
    return {
      box,
      draw: () => Promise.all([
        play(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 220, 'ease-out'),
        play(badge, [{ transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0)' }], 380, 'ease-in-out', 'none'),
      ]),
      heal: () => play(path, [{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }], 200, 'ease-in').then(() => box.remove()),
    };
  }
  function split(badge) {
    const { r } = centre(badge);
    const halves = [-1, 1].map(side => {
      const half = badge.cloneNode(true);
      half.className = badge.className + ' gl-b-half';
      Object.assign(half.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
        clipPath: side < 0 ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)', background: getComputedStyle(badge).backgroundColor, color: getComputedStyle(badge).color });
      stage().append(half);
      play(half, [
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: `translate(${side * 5}px,-3px) rotate(${side * 18}deg)`, opacity: 1, offset: .25 },
        { transform: `translate(${side * 11}px,16px) rotate(${side * 70}deg)`, opacity: 0 },
      ], 560, 'cubic-bezier(.3,0,.7,1)').then(() => half.remove());
      return half;
    });
    badge.style.opacity = '0';
    return halves;
  }
  function mend(badge) {
    badge.style.opacity = '';
    return play(badge, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: .6 }, { transform: 'scale(1)', opacity: 1 }], 340, SETTLE, 'none');
  }

  let busy = false;   // one show at a time
  async function show(fn) { if (calm || busy) return; busy = true; try { await fn(); } finally { busy = false; } }

  // ---------- Hatch: the count cracks open and the buddy pops out, looks at your list, dives back in ----------
  function hatch(badge) {
    return show(async () => {
      const { x, y: cy, r } = centre(badge);
      const y = cy - r.height / 2 + 6;             // stands on top of the count
      const c = creature(36);
      c.style.transform = at(c, x, y + 8, .2);
      c.style.opacity = '0';
      const k = crack(badge, true);
      await k.draw();
      split(badge);
      k.box.remove();
      c.style.opacity = '1';
      await play(c, [
        { transform: at(c, x, y + 8, .2, .2) },
        { transform: at(c, x, y - 18, .82, 1.28), offset: .38 },
        { transform: at(c, x, y - 24, 1.04, .96), offset: .58 },
        { transform: at(c, x, y - 6, 1.2, .8), offset: .82 },
        { transform: at(c, x, y - 6, .96, 1.05), offset: .92 },
        { transform: at(c, x, y - 6) },
      ], 720, 'linear');
      await blink(c, 2);
      await look(c, 0, 2.2);                     // looks down at your list
      happy(c, true);
      await play(c, [{ transform: at(c, x, y - 6) }, { transform: at(c, x, y - 14, .95, 1.06) }, { transform: at(c, x, y - 6, 1.1, .9) }, { transform: at(c, x, y - 6) }], 380, 'ease-in-out');
      await wait(380);
      happy(c, false);
      await play(c, [
        { transform: at(c, x, y - 6) },
        { transform: at(c, x, y - 2, 1.18, .82), offset: .25 },           // crouch
        { transform: at(c, x, y - 16, .86, 1.2), offset: .55 },           // spring up
        { transform: at(c, x, y + 10, .2, .3), opacity: 0 },              // dive into the count
      ], 460, 'ease-in');
      drop(c);
      await mend(badge);
    });
  }

  // ---------- Refuse: for Noise it peeks out, shakes its head and goes back. For an empty tab it looks around. ----------
  function refuse(badge, why) {
    return show(async () => {
      const { x, y } = centre(badge);
      const k = crack(badge, false);
      await k.draw();
      const S = 32, c = creature(S);
      c.style.clipPath = 'inset(-20px -20px 9px -20px)';        // everything below the crack line stays hidden
      const down = y + S + 9, up = y + 9;                     // feet below the line: only the top half shows
      c.style.transform = at(c, x, down);
      await play(c, [{ transform: at(c, x, down, .9, 1.1) }, { transform: at(c, x, up - 2, .94, 1.08), offset: .7 }, { transform: at(c, x, up) }], 340, POP);
      if (why === 'no') {
        c.q('.gl-b-lids').setAttribute('opacity', 1);                                   // half-closed, unimpressed
        play(c.q('.gl-b-blink'), [{ transform: 'translateY(1.2px) scaleY(.55)' }], 160, 'ease-out');
        c.q('.gl-b-mouth').setAttribute('d', 'M21.8 34 L26.2 34');
        await wait(160);
        await play(c, [0, -16, 15, -13, 9, -4, 0].map(a => ({ transform: at(c, x, up, 1, 1, a) })), 640, 'ease-in-out');
        await wait(120);
      } else {
        await look(c, -2.6, 0, 220); await wait(260);
        await look(c, 2.6, 0, 280); await wait(260);
        await look(c, 0, 0, 160); await blink(c);
      }
      await play(c, [{ transform: at(c, x, up) }, { transform: at(c, x, up - 3, .92, 1.1), offset: .3 }, { transform: at(c, x, down, .9, 1.1) }], 260, 'ease-in');
      drop(c);
      await k.heal();
    });
  }

  // ---------- A new opening arrives: the count shivers and the buddy peeks out, happy ----------
  let lastPeek = 0;
  function peek(badge) {
    if (Date.now() - lastPeek < 6000) return Promise.resolve();
    lastPeek = Date.now();
    return show(async () => {
      const { x, y } = centre(badge);
      const S = 28, c = creature(S);
      c.style.clipPath = 'inset(-20px -20px 8px -20px)';
      const down = y + S + 8, up = y + 8;
      happy(c, true);
      await play(c, [{ transform: at(c, x, down) }, { transform: at(c, x, up - 2, .94, 1.08), offset: .7 }, { transform: at(c, x, up) }], 300, POP);
      await wait(560);
      await play(c, [{ transform: at(c, x, up) }, { transform: at(c, x, down) }], 220, 'ease-in');
      drop(c);
    });
  }

    // ---------- Fly: from the card you tapped to its post, in an arc, and sit on the post's line ----------
  async function settled(el, ms = 1200) {
    let last = null, still = 0;
    const end = performance.now() + ms;
    while (performance.now() < end) {
      await new Promise(r => requestAnimationFrame(r));
      const t = el.getBoundingClientRect().top;
      still = last !== null && Math.abs(t - last) < .5 ? still + 1 : 0;
      last = t;
      if (still >= 3) break;
    }
  }
  function fly(from, line) {
    return show(async () => {
      if (!line?.isConnected) return;
      const a = centre(from);
      const c = creature(28);
      happy(c, true);
      const sx = a.r.right - 30, sy = a.r.top + a.r.height / 2 + 10;
      await play(c, [{ transform: at(c, sx, sy, .2) }, { transform: at(c, sx, sy, 1.1, .9), offset: .7 }, { transform: at(c, sx, sy) }], 260, POP);
      await settled(line);                                   // wait for the feed to finish its smooth scroll
      line.classList.add('gl-b-perch');                     // our own line makes room on its right; nothing of LinkedIn's is covered
      const b = line.getBoundingClientRect();
      const ex = b.right - 30, ey = b.top + 31;             // stands at the end of the line's first row
      happy(c, false);
      await play(c, [{ transform: at(c, sx, sy) }, { transform: at(c, sx, sy + 2, 1.2, .8) }], 120, 'ease-out');   // crouch
      const lift = Math.max(70, Math.hypot(ex - sx, ey - sy) * .32);
      const ease = t => .5 - Math.cos(Math.PI * t) / 2;
      const frames = [];
      for (let i = 0; i <= 16; i++) {
        const t = ease(i / 16);
        const x = sx + (ex - sx) * t, y = sy + (ey - sy) * t - lift * 4 * t * (1 - t);
        const stretch = 1 + .16 * Math.sin(Math.PI * i / 16);
        frames.push({ transform: at(c, x, y, 2 - stretch, stretch, (ex > sx ? 1 : -1) * 14 * (1 - 2 * i / 16)) });
      }
      await play(c, frames, 640, 'linear');
      await play(c, [{ transform: at(c, ex, ey, 1.24, .78) }, { transform: at(c, ex, ey, .94, 1.06), offset: .6 }, { transform: at(c, ex, ey) }], 260, SETTLE);
      // Now it lives on the post, so it scrolls with it.
      const lb = line.getBoundingClientRect();
      c.getAnimations().forEach(x => x.cancel());
      c.style.transform = '';
      Object.assign(c.style, { position: 'absolute', left: (ex - lb.left - c.size / 2) + 'px', top: (ey - lb.top - c.size) + 'px' });
      line.append(c);
      sit(c);
    });
  }
  // Sitting: breathes, blinks now and then, looks at the post, giggles when you point at it, leaves when tapped or after a while.
  function sit(c) {
    c.classList.add('gl-b-sit');
    look(c, -1.6, 1.8, 400);
    let gone = false;
    const blinker = setInterval(() => { if (!c.isConnected) clearInterval(blinker); else blink(c, Math.random() < .3 ? 2 : 1); }, 2600);
    c.onpointerenter = () => play(c.q('.gl-b-bod'), [{ transform: 'scale(1)' }, { transform: 'scale(1.12,.86)' }, { transform: 'scale(.95,1.06)' }, { transform: 'scale(1)' }], 300, 'ease-out', 'none');
    const leave = async () => {
      if (gone) return; gone = true; clearInterval(blinker); clearTimeout(timer);
      happy(c, true);
      await play(c, [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(2px) scale(1.15,.85)', offset: .2 }, { transform: 'translateY(-18px) scale(.9,1.12)', offset: .6 }, { transform: 'translateY(-22px) scale(0)', opacity: 0 }], 420, 'ease-in');
      const home = c.parentElement;
      sparkle(c.getBoundingClientRect());
      live.delete(c); c.remove();
      home?.classList.remove('gl-b-perch');
    };
    c.onclick = e => { e.preventDefault(); e.stopPropagation(); leave(); };
    const timer = setTimeout(leave, 7000);
  }

  // ---------- Cheer: you tapped Apply. It pops out of the button, hops twice with happy eyes, and bursts. ----------
  function cheer(button) {
    return show(async () => {
      const { x, r } = centre(button);
      const y = r.top + 2;
      const c = creature(30);
      happy(c, true);
      await play(c, [{ transform: at(c, x, y + 10, .2) }, { transform: at(c, x, y - 16, .86, 1.2), offset: .5 }, { transform: at(c, x, y - 4, 1.16, .84), offset: .82 }, { transform: at(c, x, y - 4) }], 420, 'ease-out');
      for (const h of [22, 14]) {
        await play(c, [{ transform: at(c, x, y - 4, 1.14, .86) }, { transform: at(c, x, y - 4 - h, .9, 1.12), offset: .45 }, { transform: at(c, x, y - 4, 1.14, .86), offset: .9 }, { transform: at(c, x, y - 4) }], 320, 'ease-in-out');
      }
      sparkle(c.getBoundingClientRect());
      await play(c, [{ transform: at(c, x, y - 4), opacity: 1 }, { transform: at(c, x, y - 10, 0), opacity: 0 }], 180, 'ease-in');
      drop(c);
    });
  }
  function sparkle(r) {
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < 8; i++) {
      const s = document.createElement('i');
      s.className = 'gl-b-spark';
      s.style.left = cx + 'px'; s.style.top = cy + 'px';
      stage().append(s);
      const a = i / 8 * Math.PI * 2 + Math.random() * .3, d = 22 + Math.random() * 12;
      play(s, [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.2)`, opacity: 0 }], 520, 'cubic-bezier(.15,.7,.3,1)').then(() => s.remove());
    }
  }

  // ---------- Waking up and going to sleep (the green light next to "Greenlight") ----------
  function wake(mark) {
    return show(async () => {
      const { x, r } = centre(mark);
      const y = r.top + r.height / 2;
      const c = creature(28);
      await play(c, [{ transform: at(c, x, y + 8, .2) }, { transform: at(c, x, y - 22, .86, 1.2), offset: .55 }, { transform: at(c, x, y - 12, 1.14, .86), offset: .85 }, { transform: at(c, x, y - 12) }], 520, 'ease-out');
      await blink(c, 2);
      await play(c, [0, -10, 10, -8, 0].map(a => ({ transform: at(c, x, y - 12, 1, 1, a) })), 560, 'ease-in-out');   // a wave
      happy(c, true); await wait(320);
      await play(c, [{ transform: at(c, x, y - 12) }, { transform: at(c, x, y + 6, .2), opacity: 0 }], 260, 'ease-in');
      drop(c);
    });
  }
  function sleep(mark) {
    return show(async () => {
      const { x, r } = centre(mark);
      const y = r.top + r.height / 2;
      const c = creature(28);
      await play(c, [{ transform: at(c, x, y + 8, .2) }, { transform: at(c, x, y - 12) }], 300, POP);
      await play(c.q('.gl-b-blink'), [{ transform: 'scaleY(1)' }, { transform: 'scaleY(.12)' }], 700, 'ease-in');   // eyes close
      await play(c, [{ transform: at(c, x, y - 12) }, { transform: at(c, x, y + 6, .3), opacity: 0 }], 420, 'ease-in');
      drop(c);
    });
  }

  // ---------- Eyes follow your pointer while a buddy is on screen ----------
  let raf = 0, px = 0, py = 0;
  addEventListener('pointermove', e => {
    if (!live.size) return;
    px = e.clientX; py = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      for (const c of live) {
        if (c.getAnimations().length && !c.classList.contains('gl-b-sit')) continue;
        const r = c.getBoundingClientRect();
        const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height * .55);
        const d = Math.hypot(dx, dy) || 1;
        if (d > 420) continue;
        c.q('.gl-b-look').getAnimations().forEach(x => x.cancel());
        c.q('.gl-b-look').style.transform = `translate(${(dx / d * 2.2).toFixed(2)}px, ${(dy / d * 1.8).toFixed(2)}px)`;
      }
    });
  }, { passive: true });

  globalThis.GreenlightBuddy = { hatch, refuse, peek, fly, cheer, wake, sleep, calm };
})();
