// Six dotted strings share a slow carrier wave. Each pluck sends two damped pulses.
function mountStrings(field) {
  const canvas = field.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const button = field.querySelector('button');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let width = 0, height = 0;
  let phase = 0, lastFrame = 0, frame = 0, visible = false;
  let paused = reduced.matches;
  let lastPluck = -1;
  let pulses = [];
  field.hidden = false;

  function draw() {
    ctx.clearRect(0, 0, width, height);
    const count = Math.max(16, Math.floor(width / 5));
    const amplitude = Math.min(height * .125, width * .05);
    for (let string = 0; string < 6; string++) {
      ctx.fillStyle = dark.matches ? '#92dfd1' : '#17695f';
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const envelope = Math.sin(Math.PI * t);
        let wave = Math.sin(t * 9 - phase + string * .58)
                 + .52 * Math.sin(t * 17 + phase * .8 - string * .36);
        let energy = 0;
        for (const pulse of pulses) {
          const age = phase - pulse.time;
          const distance = Math.abs(t - pulse.x);
          const front = (distance - age * .52) / .12;
          const weight = Math.exp(-front * front - age * 2 - Math.abs(string - pulse.string) * .45);
          wave += weight * 2.8 * Math.cos(front * 3.4);
          energy += weight;
        }
        const x = 3 + t * (width - 6);
        const y = height * (.29 + string * .084) + wave * amplitude * envelope;
        ctx.globalAlpha = Math.min(1, .26 + .48 * envelope + .035 * string + energy);
        ctx.beginPath();
        ctx.arc(x, y, 1 + .43 * envelope + Math.min(energy, 1), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    if (!lastFrame || now - lastFrame >= 1000 / 32) {
      if (lastFrame) phase += Math.min(now - lastFrame, 80) / 1000;
      lastFrame = now;
      pulses = pulses.filter(pulse => phase - pulse.time < 2);
      draw();
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    lastFrame = 0;
    button.textContent = paused ? '▶' : 'Ⅱ';
    const label = paused ? '播放粒子动画' : '暂停粒子动画';
    button.setAttribute('aria-label', label);
    button.title = label;
    if (visible && !document.hidden && !paused) frame = requestAnimationFrame(tick);
  }

  function pluck(event) {
    if (paused || (event.type === 'pointermove' && phase - lastPluck < .14)) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / width;
    const string = Math.max(0, Math.min(5, ((event.clientY - rect.top) / height - .29) / .084));
    pulses = pulses.slice(-5);
    pulses.push({ x, string, time: phase });
    lastPluck = phase;
  }

  new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    draw();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(field);
  canvas.addEventListener('pointerdown', pluck);
  canvas.addEventListener('pointermove', pluck);
  button.addEventListener('click', () => { paused = !paused; sync(); });
  reduced.addEventListener('change', () => { paused = reduced.matches; sync(); });
  dark.addEventListener('change', draw);
  document.addEventListener('visibilitychange', sync);
  sync();
}

mountStrings(document.querySelector('.strings'));
