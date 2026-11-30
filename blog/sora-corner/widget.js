import {createSoftwareRenderer} from './atlas.js';
import {createRenderer} from './renderer.js';
import {motionPlayer, duration} from './motion.js';
const player=motionPlayer();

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
let look = 0, target = 0, nextBlink = 2.4;
let action = 'idle', started = 0, lastPoke = -Infinity, pokes = 0, lastBeat = 0;
let lineTimer, actionTimer, audio, hit=false;
let outside = false, autoRelease = false, round = 0;
let contact = {x:.52,y:.45};
const canvas = stage.querySelector('canvas');
const fallback = stage.querySelector('img');
const ripple = document.createElement('span');
ripple.className = 'sora-contact';
ripple.setAttribute('aria-hidden','true');
stage.append(ripple);
const clamp = n => Math.max(-1, Math.min(1,n));
function setAction(name) {
  player.start();
  action=name;
  stage.dataset.action=name;
  started=performance.now();
  sync();
}
const celNames = ['guard','temple','cheek','lift','rest','offer','reach'];
const celUrls = celNames.map(name => new URL(name+'.webp',import.meta.url).href);
let software, softwareLoad;
function loadSoftware() {
  if (softwareLoad || still()) return;
  const surface=document.createElement('canvas');
  surface.className='sora-software';
  surface.setAttribute('aria-hidden','true');
  softwareLoad=createSoftwareRenderer(surface).then(draw=>{
    stage.insertBefore(surface,ripple);
    software=draw;
    sync();
  }).catch(()=>{}); // The small individual portraits also work without a canvas.
}
function cancelSequence() {
  clearTimeout(actionTimer);
  hit=false;
  ripple.getAnimations().forEach(a=>a.cancel());
}
function say(text) {
  clearTimeout(lineTimer);
  line.textContent = text;
  line.hidden = false;
  lineTimer = setTimeout(() => { line.hidden = true; }, 3000);
}

function pose(dt=0) {
  const age=(performance.now()-started)/1000;
  const blink=Math.max(0,1-Math.abs(clock-nextBlink)/.13);
  const values=player.step(action,age,clock,action==='notice'?target:look,blink,dt,still(),contact);
  if (render) render(values);
  else if (software && !still()) software(values);
  else if (fallback.src!==celUrls[values.Drawing]) fallback.src=celUrls[values.Drawing];
  if(action==='reach' && !hit && values.Extend>.89) {
    hit=true;
    ripple.style.left=(249+8*values.AimX)/520*100+'%';
    ripple.style.top=(396+10*values.AimY)/920*100+'%';
    if (!still()) ripple.animate([
      {opacity:.95,transform:'translate(-50%,-50%) scale(.3)'},
      {opacity:0,transform:'translate(-50%,-50%) scale(2.5)'}
    ],{duration:380});
  }
}

function tick(now) {
  if (!last || action!=='idle' || now-last >= 32) {
    const dt = last ? Math.min(now-last,90)/1000 : 0;
    clock += dt; last = now;
    if (clock>nextBlink+.16) nextBlink=clock+2.7+Math.random()*2;
    look += (target-look)*(1-Math.exp(-dt*6));
    pose(dt);
  }
  frame=requestAnimationFrame(tick);
}
function still() {
  return reduce.matches || !document.documentElement.classList.contains('motion-running');
}
function sync() {
  cancelAnimationFrame(frame);
  if (closed || document.hidden) { last=0; return; }
  if (!render && !still() && (failed || action!=='idle')) loadSoftware();
  stage.classList.toggle('is-software',Boolean(!render && software && !still()));
  last=performance.now();
  pose();
  if (!still() && (render || ['guard','reach','beat'].includes(action))) frame=requestAnimationFrame(tick);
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
    sync();
    console.warn('Sora model unavailable',error);
  } finally { loading=false; }
}
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  cancelAnimationFrame(frame);
  render=null;
  stage.classList.remove('is-live');
  failed=true;
  sync();
});
canvas.addEventListener('webglcontextrestored', () => { failed=false; load(); });
function visibility() {
  stage.hidden=tools.hidden=closed; show.hidden=!closed;
  if (closed) { cancelSequence(); line.hidden=true; pokes=0; setAction('idle'); }
  else load();
  sync();
}
function fold(value) {
  closed=value;
  try {sessionStorage.setItem('sora-corner',value?'closed':'open');} catch {}
  visibility();
  (closed?show:stage).focus({preventScroll:true});
}
function finishRound() {
  if (action!=='waiting') return;
  setAction('smile');
  say(round%2?'这次是我先碰到你的。':'这次也算我的。想好再来哦。');
  actionTimer=setTimeout(()=>setAction('idle'),1850);
}

function tapBack() {
  setAction('reach');
  line.hidden=true;
  round++;
  actionTimer=setTimeout(()=>{
    setAction('waiting');
    if (outside || autoRelease) finishRound();
  },duration.reach*1000);
}

stage.addEventListener('pointerleave',()=>{outside=true;finishRound();});
stage.addEventListener('pointerenter',()=>{outside=false;});
let lastPointer='mouse';
stage.addEventListener('pointerdown',e=>{lastPointer=e.pointerType;});
stage.addEventListener('click',event=>{
  if (action==='reach') return;
  if (action==='waiting') { finishRound(); return; }
  cancelSequence();
  const now=performance.now();
  pokes=now-lastPoke<3800?pokes+1:1;
  lastPoke=now;
  const rect=stage.getBoundingClientRect();
  contact=event.detail?{x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height}:{x:.53,y:.44};
  autoRelease=!event.detail || lastPointer==='touch';
  target=clamp((contact.x-.5)*3);
  if (pokes===1) {
    line.hidden=true;
    setAction('notice');
    actionTimer=setTimeout(()=>setAction('idle'),900);
  } else if (pokes===2) {
    setAction('guard');
    say(contact.y<.43?'……这个结，我早上打了两次。':'袖口给你看。发带归我。');
    actionTimer=setTimeout(()=>setAction('idle'),duration.guard*1000);
  } else {
    pokes=0;
    tapBack();
  }
});
document.addEventListener('pointermove',event=>{
  if (closed || still()) return;
  const rect=stage.getBoundingClientRect();
  target=clamp((event.clientX-rect.left-rect.width*.52)/(rect.width*.48));
},{passive:true});
rhythm.addEventListener('click',()=>{
  const now=performance.now(), interval=now-lastBeat; lastBeat=now;
  cancelSequence(); pokes=0; setAction('beat');
  actionTimer=setTimeout(()=>setAction('idle'),1650);
  say(interval>250 && interval<1500 ? '跟上了，约 '+Math.round(60000/interval)+' BPM。':'一、二……再点一下，我跟你的拍子。');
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
