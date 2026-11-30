// Analyze musical events on the source clock. Render envelopes on the playback clock
// so slowing the tempo leaves the transients of the kit and strings intact.
async function loadKit() {
  const names=['kick','snare','ghost','hat','hat-soft','open'];
  const entries=await Promise.all(names.map(async name=>{
    const response=await fetch('kit/'+name+'.pcm');
    if(!response.ok)throw Error('鼓组音色未能加载，请刷新后重试。');
    const pcm=new Int16Array(await response.arrayBuffer());
    return [name,Float32Array.from(pcm,x=>x/32768)];
  }));
  return Object.fromEntries(entries);
}

function bassContour(mono) {
  // Two low-pass stages keep guitars and cymbals out of the period estimate.
  const decimated=new Float32Array(Math.ceil(mono.length/8));
  let a=0,b=0;
  for(let i=0;i<mono.length;i++){
    a+=.052*(mono[i]-a);b+=.052*(a-b);
    if(i%8===0)decimated[i/8]=b;
  }
  return decimated;
}
function bassAt(signal,sourceStart){
  const start=Math.floor(sourceStart/8),span=Math.min(205,signal.length-start-80);
  if(span<80)return null;
  const scores=new Float32Array(81);
  for(let lag=12;lag<=80;lag++){
    let dot=0,energy=1e-9;
    for(let n=0;n<span;n+=2){
      const a=signal[start+n],b=signal[start+n+lag];
      dot+=a*b;energy+=a*a+b*b;
    }
    scores[lag]=2*dot/energy;
  }
  const threshold=Math.max(.78,Math.max(...scores)*.94);
  for(let lag=14;lag<80;lag++){
    if(scores[lag]<threshold||scores[lag]<scores[lag-1]||scores[lag]<=scores[lag+1])continue;
    const pitch=Math.round(69+12*Math.log2(rate/(8*lag*440)));
    if(pitch>=28 && pitch<=54)return pitch;
  }
  return null;
}
function analyzeGrid(channels,bpm,offset){
  const len=channels[0].length,mono=new Float32Array(len);
  for(let i=0;i<len;i++)mono[i]=(channels[0][i]+channels.at(-1)[i])*.5;
  const bass=bassContour(mono),step=rate*15/bpm,first=Math.round(offset*rate);
  const re=new Float64Array(N),im=new Float64Array(N),prev=new Float64Array(N/2);
  const grid=[];
  for(let t=first;t<len;t+=step){
    const cell={chroma:new Float64Array(12),low:0,mid:0,high:0,level:0,bass:bassAt(bass,t+step*.15)};
    for(let frame=0;frame<3;frame++){
      const center=Math.round(t+step*(frame+.35)/3);
      spectrum(mono,center-N/2,re,im);
      let prior=0,peak=0;
      for(let k=2;k<N/2;k++){
        const mag=Math.hypot(re[k],im[k]);
        const diff=Math.max(0,Math.log1p(mag)-Math.log1p(prev[k]));
        if(k<17)cell.low+=diff;else if(k<180)cell.mid+=diff;else cell.high+=diff;
        if(k>10 && k<190 && peak>prior && peak>=mag){
          const shift=.5*(prior-mag)/(prior-2*peak+mag);
          const hz=(k-1+shift)*rate/N;
          const pc=Math.round(69+12*Math.log2(hz/440))%12;
          cell.chroma[pc]+=Math.sqrt(peak);
        }
        prev[k]=mag;prior=peak;peak=mag;
      }
    }
    const end=Math.min(len,Math.ceil(t+step));
    for(let i=Math.round(t);i<end;i+=4)cell.level+=mono[i]**2;
    cell.level=Math.sqrt(cell.level/Math.max(1,(end-t)/4));grid.push(cell);
  }
  // Compare attacks with their immediate neighbourhood to retain quiet sections.
  for(const band of ['low','mid','high']){
    const values=grid.map(cell=>cell[band]);
    grid.forEach((cell,i)=>{
      const from=Math.max(0,i-12),to=Math.min(values.length,i+13);
      const ordered=values.slice(from,to).sort((a,b)=>a-b);
      cell[band]=Math.min(3,values[i]/Math.max(.02,ordered[Math.floor(ordered.length*.55)]));
    });
  }
  return grid;
}
function harmony(grid,start){
  const bins=new Float64Array(12);
  for(const cell of grid.slice(start,start+8))cell.chroma.forEach((v,k)=>bins[k]+=v);
  let best=-Infinity,chosen;
  for(let root=0;root<12;root++)for(const third of [3,4]){
    const fifth=(root+7)%12,thirdPC=(root+third)%12;
    const score=bins[root]+.94*bins[thirdPC]+.82*bins[fifth]-.32*bins[(root+7-third)%12];
    if(score>best){best=score;chosen={root,third};}
  }
  return chosen;
}
function mixVoice(out,start,length,pan,sample){
  const left=Math.sqrt((1-pan)*.5),right=Math.sqrt((1+pan)*.5);
  const count=Math.min(length,out[0].length-start);
  for(let i=0;i<count;i++){
    const v=sample(i,i/rate);
    out[0][start+i]+=left*v;out[1][start+i]+=right*v;
  }
}
function drum(out,kit,voice,start,gain,pan,gate=Infinity){
  const sample=kit[voice],length=Math.min(sample.length,gate);
  mixVoice(out,start,length,pan,i=>sample[i]*gain*Math.min(1,(length-i)/80));
}
function stringBass(out,start,note,length,gain){
  const hz=440*2**((note-69)/12),omega=tau*hz;
  mixVoice(out,start,length,-.04,(i,t)=>{
    const phase=omega*t;
    const body=Math.sin(phase)+.56*Math.sin(2*phase)+.27*Math.sin(3*phase)+.12*Math.sin(4*phase);
    const pick=.24*Math.exp(-24*t)*Math.sin(6*phase);
    return gain*(body+pick)*Math.exp(-2.6*t)*Math.min(1,i/55,(length-i)/220);
  });
}
function keys(out,start,notes,length,short,dynamics){
  notes.forEach((note,n)=>{
    const delay=n*(short?24:50),hz=440*2**((note-69)/12);
    mixVoice(out,start+delay,length,short?.34:-.31,(i,t)=>{
      const phase=tau*hz*t,attack=Math.min(1,i/65,(length-i)/180);
      // Bell-like electric piano on long chords, a brighter muted clav on upstrokes.
      const mod=short?1.25:.85;
      const tone=Math.sin(phase+mod*Math.exp(-9*t)*Math.sin(2*phase))
        +.24*Math.sin(2*phase)+.10*Math.sin(3*phase);
      return dynamics*(short?.095:.14)*tone*Math.exp(-(short?11:3.4)*t)*attack;
    });
  });
}
function renderEnsemble(grid,kit,len,bpm,offset,speed){
  const out=[new Float32Array(Math.round(len/speed)),new Float32Array(Math.round(len/speed))];
  const step=rate*15/(bpm*speed),origin=offset*rate/speed;
  const loudest=grid.reduce((max,c)=>Math.max(max,c.level),0);
  let chord,lastBass=null;
  for(let i=0;i<grid.length;i++){
    const cell=grid[i],pos=i%16,start=Math.round(origin+i*step);
    if(i%8===0)chord=harmony(grid,i);
    if(cell.level<Math.max(.0008,loudest*.025)){lastBass=null;continue;}
    const dynamics=Math.min(1.12,.48+Math.sqrt(cell.level/Math.max(.001,loudest))*.67);
    const kick=pos===0||pos===8||(cell.low>1.48 && (pos%2===0||cell.low>2.15));
    const backbeat=pos===4||pos===12;
    if(kick)drum(out,kit,'kick',start,(pos%4===0?1:.76)*dynamics,0);
    if(backbeat)drum(out,kit,'snare',start,1.02*dynamics,.03);
    else if(pos%2===1 && cell.mid>1.6 && cell.high>1.28)
      drum(out,kit,'ghost',start,.36*dynamics,.09);
    if(pos%2===0||cell.high>1.65){
      const open=pos%8===6 && cell.high>1.1;
      const voice=open?'open':pos%4===0?'hat':'hat-soft';
      const gain=(pos%4===0?.51:pos%2===0?.36:.23)*dynamics;
      drum(out,kit,voice,start,gain,-.24,Math.round(step*(open?1.95:.95)));
    }
    const pitch=cell.bass??(36+chord.root);
    const bassHit=kick||pos%4===0||(pos%2===0 && pitch!==lastBass && cell.low>.85);
    if(bassHit){
      const next=grid[i+1],hold=next && next.level>.001 && next.low<1.5?1.82:.91;
      stringBass(out,start,pitch,Math.round(step*hold),.35*dynamics);lastBass=pitch;
    }
    // Invert the chords into one register so their movement stays behind the player.
    const notes=[chord.root,chord.root+chord.third,chord.root+7].map(p=>55+(p+5)%12);
    if(pos%8===0)keys(out,start,notes,Math.round(step*3.4),false,dynamics);
    else if(pos%4===2 && (cell.mid>.85||pos===6))
      keys(out,start,notes,Math.round(step*1.1),true,dynamics);
  }
  let peak=.01;
  for(let i=0;i<out[0].length;i++)peak=Math.max(peak,Math.abs(out[0][i]),Math.abs(out[1][i]));
  const gain=Math.min(2.4,1.38/peak);
  for(const ch of out)for(let i=0;i<ch.length;i++){
    ch[i]=Math.tanh(ch[i]*gain)*.98*Math.min(1,(ch.length-i)/150);
  }
  return out;
}
async function synthesize(channels,bpm,offset,speed){
  const kit=await loadKit();
  return renderEnsemble(analyzeGrid(channels,bpm,offset),kit,channels[0].length,bpm,offset,speed);
}
