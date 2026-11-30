// Worker audio is decoded at 22050 Hz to keep full-song renders practical on a phone.
const rate = 22050;
const N = 2048;
const tau = 2 * Math.PI;
const windowFn = Float64Array.from({length:N}, (_,i) => Math.sin(Math.PI*(i+.5)/N));
const cos = Float64Array.from({length:N}, (_,i) => Math.cos(tau*i/N));
const sin = Float64Array.from({length:N}, (_,i) => Math.sin(tau*i/N));
function fft(re, im, inverse=false) {
  for (let i=1,j=0;i<N;i++) {
    let bit=N>>1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i<j) { [re[i],re[j]]=[re[j],re[i]]; [im[i],im[j]]=[im[j],im[i]]; }
  }
  for (let size=2;size<=N;size*=2) {
    const half=size/2;
    for (let base=0;base<N;base+=size) for (let j=0;j<half;j++) {
      const a=base+j,b=a+half,k=j*N/size;
      const w=(inverse?1:-1)*sin[k];
      const x=re[b]*cos[k]-im[b]*w,y=re[b]*w+im[b]*cos[k];
      re[b]=re[a]-x; im[b]=im[a]-y; re[a]+=x; im[a]+=y;
    }
  }
}
function spectrum(channel,start,re,im) {
  im.fill(0);
  for(let i=0;i<N;i++) re[i]=(channel[start+i]||0)*windowFn[i];
  fft(re,im);
}
function suppress(channels,side,amount,removed) {
  if(channels.length!==2) throw Error('原声模式需要立体声文件。单声道可使用合成器模式。');
  const len=channels[0].length, output=channels.map(()=>new Float32Array(len));
  const real=channels.map(()=>new Float64Array(N)),imag=channels.map(()=>new Float64Array(N));
  for(let start=-N/2;start<len;start+=N/2) {
    for(let ch=0;ch<2;ch++) spectrum(channels[ch],start,real[ch],imag[ch]);
    for(let i=0;i<N;i++) {
      const a=Math.hypot(real[0][i],imag[0][i]), b=Math.hypot(real[1][i],imag[1][i]);
      const dominance=(side==='left'?a-b:b-a)/(Math.max(a,b)+1e-9);
      const cut=amount*Math.max(0,dominance);
      const gain=removed?cut:1-cut;
      for(let ch=0;ch<2;ch++) {real[ch][i]*=gain;imag[ch][i]*=gain;}
    }
    for(let ch=0;ch<2;ch++) {
      fft(real[ch],imag[ch],true);
      for(let i=Math.max(0,-start);i<Math.min(N,len-start);i++)
        output[ch][start+i]+=real[ch][i]*windowFn[i]/N;
    }
  }
  return output;
}
// Align overlapping grains by normalized correlation; use the same offset for both channels.
function stretch(channels,speed) {
  if(speed===1) return channels;
  const input=channels[0],len=Math.round(input.length/speed),hop=512;
  const out=channels.map(()=>new Float32Array(len));
  for(let pos=0;pos<len;pos+=hop) {
    const expected=Math.floor(pos*speed);
    let start=expected,best=-Infinity;
    if(pos) for(let k=Math.max(0,expected-220);k<=Math.min(input.length-hop,expected+220);k+=4) {
      let dot=0,power=1e-12;
      for(let j=0;j<hop && pos+j<len;j+=8) {
        const v=input[k+j];dot+=v*out[0][pos+j];power+=v*v;
      }
      const score=dot/Math.sqrt(power);
      if(score>best){best=score;start=k;}
    }
    channels.forEach((src,ch)=>{
      for(let j=0;j<2*hop && pos+j<len;j++) {
        const mix=pos?Math.min(1,j/hop):1;
        out[ch][pos+j]=out[ch][pos+j]*(1-mix)+(src[start+j]||0)*mix;
      }
    });
  }
  return out;
}
function chordAt(channels,start,end) {
  const re=new Float64Array(N), im=new Float64Array(N),notes=new Float64Array(12);
  for(let t=start;t<end;t+=N) {
    const count=Math.min(N,end-t);
    for(let i=0;i<N;i++) re[i]=i<count?(channels[0][t+i]+channels.at(-1)[t+i])*.5*windowFn[i]:0;
    im.fill(0); fft(re,im);
    let prior=0,peak=0;
    for(let k=5;k<190;k++) {
      const next=Math.hypot(re[k],im[k]);
      if(peak>prior && peak>=next) {
        const hz=(k-1)*rate/N;
        const pc=Math.round(69+12*Math.log2(hz/440))%12;
        notes[pc]+=peak;
      }
      prior=peak;peak=next;
    }
  }
  let best=0,chord=null;
  for(let root=0;root<12;root++) for(const third of [3,4]) {
    const score=notes[root]+notes[(root+third)%12]+.85*notes[(root+7)%12];
    if(score>best){best=score;chord=[root,third];}
  }
  return chord;
}
function synthesize(channels,bpm,offset,speed) {
  const len=channels[0].length, beat=rate*60/bpm, first=Math.round(offset*rate);
  const out=new Float32Array(Math.round(len/speed));
  const wave=(midi,t)=>Math.sin(tau*440*2**((midi-69)/12)*t);
  let noise=1337;
  for(let n=0;first+n*beat<len;n+=2) {
    const start=Math.round(first+n*beat),end=Math.min(len,Math.round(first+(n+2)*beat));
    const chord=chordAt(channels,start,end);
    if(!chord) continue;
    const [root,third]=chord;
    for(let i=Math.round(start/speed);i<Math.min(out.length,Math.round(end/speed));i++) {
      const t=(i-start/speed)/rate,beatSec=beat/rate/speed;
      const bt=Math.max(0,t)%beatSec, snare=t>=beatSec;
      noise=(Math.imul(1664525,noise)+1013904223)>>>0;
      const hiss=noise/2147483648-1;
      const keys=(wave(60+root,t)+wave(60+root+third,t)+wave(60+root+7,t))*.09*Math.exp(-2*t)*Math.min(1,Math.max(0,t)*150);
      const bass=.23*wave(36+root,bt)*Math.exp(-4*bt)*Math.min(1,bt*150);
      const drum=snare?hiss*.22*Math.exp(-24*bt):.32*Math.sin(tau*(52*bt+.85*(1-Math.exp(-30*bt))))*Math.exp(-14*bt);
      out[i]=(keys+bass+drum)*Math.min(1,(end/speed-i)/100);
    }
  }
  return [out];
}
function encode(channels) {
  const count=channels.length,len=channels[0].length,bytes=len*count*2;
  const buf=new ArrayBuffer(44+bytes),d=new DataView(buf);
  function tag(i,s){for(let j=0;j<s.length;j++)d.setUint8(i+j,s.charCodeAt(j));}
  tag(0,'RIFF');d.setUint32(4,36+bytes,true);tag(8,'WAVE');tag(12,'fmt ');
  d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,count,true);
  d.setUint32(24,rate,true);d.setUint32(28,rate*count*2,true);d.setUint16(32,count*2,true);d.setUint16(34,16,true);
  tag(36,'data');d.setUint32(40,bytes,true);
  for(let i=0;i<len;i++)for(let c=0;c<count;c++)d.setInt16(44+2*(i*count+c),Math.round(32767*Math.max(-1,Math.min(1,channels[c][i]))),true);
  return buf;
}
self.onmessage=({data})=>{
  try {
    const {channels,mode,side,amount,bpm,offset,speed,removed}=data;
    const audio=mode==='pan'?stretch(suppress(channels,side,amount,removed),speed):synthesize(channels,bpm,offset,speed);
    const wav=encode(audio);self.postMessage({wav},[wav]);
  }catch(e){self.postMessage({error:e.message});}
};
