import {createRenderer} from './renderer.js';

const widget = document.querySelector('.sora-corner');
const stage = widget.querySelector('.sora-stage');
const line = widget.querySelector('.sora-line');
const tools = widget.querySelector('.sora-tools');
const show = widget.querySelector('.sora-show');
const rhythm = widget.querySelector('.sora-beat');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let closed = false;
try { closed = sessionStorage.getItem('sora-corner') === 'closed'; } catch {}
let render, loading, failed = false, frame = 0, last = 0, clock = 0;
let look = 0, target = 0, hair = 0, nextBlink = 2.4;
let action = 'idle', age = 0, lastPoke = -Infinity, pokes = 0, lastBeat = 0;
let lineTimer, stillTimer, audio;
const lengths = {idle:0, tilt:1.55, cuff:1.7, dodge:2.1, beat:1.65};
const resting = {Tilt:0, Blink:0, Gaze:0, Ponytail:0, Sleeve:0, Breath:0};
const canvas = stage.querySelector('canvas');
const replies = {
  tilt:['嗯？发带歪了吗？','这边？我看看。'],
  cuff:['袖口翻进去了……等我折一下。','好啦，这回两边一样长了。'],
  dodge:['又来！这次我往这边躲。','猜错了，我刚才往另一边躲了。'],
};
const turns = {tilt:0,cuff:0,dodge:0};
const clamp = n => Math.max(-1, Math.min(1,n));

function say(text) {
  clearTimeout(lineTimer);
  line.textContent = text;
  line.hidden = false;
  lineTimer = setTimeout(() => { line.hidden = true; }, 3000);
}

function pose() {
  const v = {...resting};
  const envelope = Math.sin(Math.PI*Math.min(1,age/(lengths[action] || 1))) ** 2;
  const side = action === 'dodge' && turns.dodge % 2 === 0 ? -1 : 1;
  v.Gaze = look;
  v.Tilt = look*.25 + Math.sin(clock*.96)*.07;
  v.Breath = Math.sin(clock*2.25)*.7;
  v.Ponytail = hair + Math.sin(clock*1.65)*.16;
  v.Blink = Math.max(0,1-Math.abs(clock-nextBlink)/.14);
  if (action === 'tilt') {
    v.Tilt += envelope*.9;
    v.Blink = Math.max(v.Blink,envelope*.88);
    v.Ponytail -= envelope*.65;
  } else if (action === 'cuff') {
    v.Sleeve = envelope*(.7+.3*Math.sin(age*13));
    v.Tilt -= envelope*.68;
    v.Gaze = -envelope;
  } else if (action === 'dodge') {
    v.Tilt += side*envelope*Math.cos(age*4.3);
    v.Ponytail += side*envelope*Math.sin(age*8);
    v.Sleeve = envelope;
    v.Blink = Math.max(v.Blink,envelope*.85);
  } else if (action === 'beat') {
    const beat = Math.cos(age*2*Math.PI/.42);
    v.Sleeve = envelope*beat;
    v.Tilt += envelope*beat*.5;
    v.Breath = envelope*beat;
  }
  for (const id in v) v[id]=clamp(v[id]);
  render?.(v);
}

function tick(now) {
  if (!last || now-last>=32) {
    const dt = last ? Math.min(now-last,90)/1000 : 0;
    clock += dt; age += dt; last = now;
    if (age>=lengths[action]) action='idle';
    if (clock>nextBlink+.16) nextBlink=clock+2.7+Math.random()*2;
    look += (target-look)*(1-Math.exp(-dt*6));
    hair += (-look*.42-hair)*(1-Math.exp(-dt*3));
    pose();
  }
  frame=requestAnimationFrame(tick);
}
function still() {
  return reduce.matches || !document.documentElement.classList.contains('motion-running');
}
function sync() {
  cancelAnimationFrame(frame); last=0;
  if (closed || document.hidden) return;
  if (!render) return;
  pose();
  if (!still()) frame=requestAnimationFrame(tick);
}
async function load() {
  if (render || loading || failed) return;
  loading=true;
  try {
    render=await createRenderer(canvas);
    stage.classList.add('is-live');
    sync();
  } catch (error) {
    failed=true;
    console.warn('Sora model unavailable',error);
  } finally { loading=false; }
}
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  cancelAnimationFrame(frame);
  render=null;
  stage.classList.remove('is-live');
});
canvas.addEventListener('webglcontextrestored', () => { failed=false; load(); });
function visibility() {
  stage.hidden=tools.hidden=closed; show.hidden=!closed;
  if (closed) { line.hidden=true; action='idle'; }
  else load();
  sync();
}
function fold(value) {
  closed=value;
  try {sessionStorage.setItem('sora-corner',value?'closed':'open');} catch {}
  visibility();
  (closed?show:stage).focus({preventScroll:true});
}
function react(name, message) {
  action=name; age=0;
  if (name in turns) {
    message=replies[name][turns[name]%replies[name].length]; turns[name]++;
  }
  say(message);
  if (still()) {
    age=lengths[name]/2; pose(); clearTimeout(stillTimer);
    stillTimer=setTimeout(()=>{action='idle';pose();},700);
  } else if (!render) {
    stage.animate([{transform:'rotate(0)'},{transform:'rotate('+({tilt:5,cuff:-2,dodge:-7,beat:3}[name])+'deg)'},{transform:'rotate(0)'}],{duration:480});
  }
}
stage.addEventListener('click',event=>{
  const now=performance.now();
  pokes = now-lastPoke<1250 ? pokes+1 : 1;
  lastPoke=now;
  const rect=stage.getBoundingClientRect();
  const y=event.detail ? (event.clientY-rect.top)/rect.height : .25;
  if (pokes>=3) {pokes=0;react('dodge');}
  else react(y<.43?'tilt':'cuff');
});
document.addEventListener('pointermove',event=>{
  if (closed || still()) return;
  const rect=stage.getBoundingClientRect();
  target=clamp((event.clientX-rect.left-rect.width*.5)/(innerWidth*.38));
},{passive:true});
rhythm.addEventListener('click',()=>{
  const now=performance.now(), interval=now-lastBeat; lastBeat=now;
  react('beat',interval>250 && interval<1500 ? '跟上了，约 '+Math.round(60000/interval)+' BPM。':'一、二……再点一下，我跟你的拍子。');
  const Audio=window.AudioContext||window.webkitAudioContext;
  if (!Audio) return;
  audio ||= new Audio();
  audio.resume().then(()=>{
    [392,494].forEach((hz,i)=>{
      const note=audio.createOscillator(), gain=audio.createGain(), at=audio.currentTime+i*.21;
      note.type='triangle';note.frequency.value=hz;
      gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.055,at+.008);
      gain.gain.exponentialRampToValueAtTime(.0001,at+.25);
      note.connect(gain).connect(audio.destination);note.start(at);note.stop(at+.26);
      note.onended=()=>{note.disconnect();gain.disconnect();};
    });
  }).catch(()=>{});
});
widget.querySelector('.sora-hide').addEventListener('click',()=>fold(true));
show.addEventListener('click',()=>fold(false));
document.addEventListener('visibilitychange',sync);
reduce.addEventListener('change',sync);
new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
new ResizeObserver(()=>{if (!closed && still()) pose();}).observe(stage);
widget.hidden=false;
visibility();
