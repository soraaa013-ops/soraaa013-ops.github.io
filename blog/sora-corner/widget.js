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
let look = 0, target = 0, nextBlink = 2.4;
let action = 'idle', started = 0, lastPoke = -Infinity, pokes = 0, lastBeat = 0;
let lineTimer, actionTimer, contactTimer, audio;
let outside = false, autoRelease = false, round = 0;
let contact = {x:.52,y:.45};
const canvas = stage.querySelector('canvas');
const fallback = stage.querySelector('img');
const ripple = document.createElement('span');
ripple.className = 'sora-contact';
ripple.setAttribute('aria-hidden','true');
stage.append(ripple);
const clamp = n => Math.max(-1, Math.min(1,n));
function ease(n) {
  const t=Math.max(0, Math.min(1,n));
  return t*t*(3-2*t);
}
function setAction(name) {
  action=name;
  stage.dataset.action=name;
  started=performance.now();
  const key=name==='guard'||name==='reach'?name:'rest';
  fallback.src=new URL(key+'.webp',import.meta.url).href;
  pose();
}
function cancelSequence() {
  clearTimeout(actionTimer);
  clearTimeout(contactTimer);
  ripple.getAnimations().forEach(a=>a.cancel());
}
function say(text) {
  clearTimeout(lineTimer);
  line.textContent = text;
  line.hidden = false;
  lineTimer = setTimeout(() => { line.hidden = true; }, 3000);
}

function pose() {
  const age=(performance.now()-started)/1000;
  const v={Gaze:look, Breath:Math.sin(clock*2)*.55,
           Blink:Math.max(0,1-Math.abs(clock-nextBlink)/.13)};
  if (action==='notice') {
    v.Gaze=look+(target-look)*ease(age/.14);
    v.Blink=0;
  } else if (action==='guard' || action==='reach') {
    const guard=action==='guard';
    const duration=guard?1.65:1.05;
    const inOut=still()?1:ease(age/(guard ? .14 : .09))*(1-ease((age-duration+.14)/.14));
    v.Pose=(guard?-1:1)*inOut;
    if (guard) v.GuardHand=still()?.7:ease(age/.38)*(1-ease((age-.85)/.5));
    else v.TapHand=still()?1:ease((age-.10)/.16)*(1-ease((age-.38)/.32));
  } else if (action==='smile') {
    v.Smile=still()?1:ease(age/.16)*(1-ease((age-1.3)/.5));
    v.Blink=Math.max(v.Blink,v.Smile*.24);
  } else if (action==='beat') {
    const beat=Math.cos(age*2*Math.PI/.42);
    v.Sleeve=still()?.65:Math.sin(Math.PI*Math.min(1,age/1.65))**2*beat;
  }
  for (const id in v) v[id]=clamp(v[id]);
  render?.(v);
}

function tick(now) {
  if (!last || now-last>=32) {
    const dt = last ? Math.min(now-last,90)/1000 : 0;
    clock += dt; last = now;
    if (clock>nextBlink+.16) nextBlink=clock+2.7+Math.random()*2;
    look += (target-look)*(1-Math.exp(-dt*6));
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
  contactTimer=setTimeout(()=>{
    ripple.style.left=contact.x*100+'%';
    ripple.style.top=contact.y*100+'%';
    if (!still()) ripple.animate([
      {opacity:.95,transform:'translate(-50%,-50%) scale(.3)'},
      {opacity:0,transform:'translate(-50%,-50%) scale(2.5)'}
    ],{duration:380});
  },240);
  actionTimer=setTimeout(()=>{
    setAction('waiting');
    if (outside || autoRelease) finishRound();
  },1050);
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
    actionTimer=setTimeout(()=>setAction('idle'),1650);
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
