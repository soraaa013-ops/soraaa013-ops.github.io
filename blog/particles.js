// Keep the constellation in viewport coordinates so scrolling never moves hit targets.
function mountBackdrop() {
  const canvas = document.querySelector('.backdrop canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const button = document.querySelector('.motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const theme = matchMedia('(prefers-color-scheme: dark)');
  let override;
  try { override = sessionStorage.getItem('blog-motion'); } catch {}
  let paused = override ? override === 'paused' : reduced.matches;
  let width, height, reach, points = [];
  let frame = 0, previous = 0, pointer = null;

  const strokes = Array.from({length: 16}, () => []);

  function line(a, b, radius, strength) {
    const dx = a.x - b.x, dy = a.y - b.y;
    const distance = dx * dx + dy * dy;
    if (distance > radius * radius) return;
    const opacity = strength * (1 - distance / (radius * radius));
    const bucket = Math.round(opacity * 20);
    if (bucket) strokes[bucket].push(a.x, a.y, b.x, b.y);
  }

  function draw(dt) {
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = theme.matches ? '#9cd7ff' : '#486789';
    ctx.lineWidth = .85;
    for (const p of points) {
      p.x += dt * p.vx;
      p.y += dt * p.vy;
      if (p.x < -8) p.x = width + 8;
      if (p.x > width + 8) p.x = -8;
      if (p.y < -8) p.y = height + 8;
      if (p.y > height + 8) p.y = -8;
    }
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      for (let j = i + 1; j < points.length; j++) line(p, points[j], reach, .39);
      if (pointer) line(p, pointer, reach * 1.35, .75);
    }
    for (let i=1; i<strokes.length; i++) {
      const lines=strokes[i];
      if (!lines.length) continue;
      ctx.globalAlpha=i/20;
      ctx.beginPath();
      for (let j=0; j<lines.length; j+=4) {
        ctx.moveTo(lines[j],lines[j+1]);
        ctx.lineTo(lines[j+2],lines[j+3]);
      }
      ctx.stroke();
      lines.length=0;
    }
    ctx.globalAlpha = .68;
    ctx.fillStyle = theme.matches ? '#cce9ff' : '#365a79';
    ctx.beginPath();
    for (const p of points) {
      ctx.moveTo(p.x+p.size,p.y);
      ctx.arc(p.x,p.y,p.size,0,Math.PI*2);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(24, Math.min(115, Math.round(width * height / 10000)));
    reach = Math.min(190, Math.sqrt(width * height / count) * 1.42);
    points = Array.from({length: count}, () => ({
      x: Math.random() * width, y: Math.random() * height,
      vx: Math.random() * 14 - 7, vy: Math.random() * 14 - 7,
      size: .8 + Math.random() * 1.25
    }));
    draw(0);
  }

  function tick(now) {
    if (!previous || now - previous >= 32) {
      draw(previous ? Math.min(now - previous, 80) / 1000 : 0);
      previous = now;
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    previous = 0;
    pointer = null;
    document.documentElement.classList.toggle('motion-running', !paused && !document.hidden);
    button.textContent = paused ? '播放动效' : '暂停动效';
    if (width) draw(0);
    if (!paused && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function track(e) { if (!paused) pointer = {x: e.clientX, y: e.clientY}; }
  window.addEventListener('pointermove', track, {passive:true});
  window.addEventListener('pointerdown', track, {passive:true});
  window.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') pointer = null; });
  window.addEventListener('pointercancel', () => { pointer = null; });
  window.addEventListener('pointerout', e => { if (!e.relatedTarget) pointer = null; });
  button.addEventListener('click', () => {
    paused = !paused;
    try { sessionStorage.setItem('blog-motion', paused ? 'paused' : 'running'); } catch {}
    sync();
  });
  reduced.addEventListener('change', () => {
    paused = reduced.matches;
    try { sessionStorage.removeItem('blog-motion'); } catch {}
    sync();
  });
  theme.addEventListener('change', () => draw(0));
  document.addEventListener('visibilitychange', sync);
  new ResizeObserver(resize).observe(canvas);
  button.hidden = false;
  resize();
  sync();
}
mountBackdrop();
