const el=id=>document.getElementById(id);
let sourceUrl='', resultUrl='', worker=null, generation=0;
function resetResult(){
  generation++;
  if(worker){worker.terminate();worker=null;}
  el('result').pause();el('result').removeAttribute('src');el('result').load();
  el('result').hidden=true;el('save').hidden=true;el('save').removeAttribute('href');
  if(resultUrl)URL.revokeObjectURL(resultUrl);
  resultUrl='';
  el('make').disabled=!el('file').files.length;
  el('status').textContent=el('make').disabled?'等待选择原曲。':'可以生成伴奏。';
}
el('file').onchange=()=>{
  resetResult();
  const file=el('file').files[0],audio=el('original');
  audio.pause();audio.removeAttribute('src');
  if(sourceUrl)URL.revokeObjectURL(sourceUrl);
  sourceUrl=file?URL.createObjectURL(file):'';
  if(file)audio.src=sourceUrl;
  audio.hidden=!file;
};
for(const id of ['mode','speed','side','amount','bpm','offset','removed'])el(id).oninput=()=>{
  el('pan').hidden=el('mode').value!=='pan';el('synth').hidden=!el('pan').hidden;el('removedLabel').hidden=el('pan').hidden;
  resetResult();
};
el('make').onclick=async()=>{
  resetResult();
  const version=generation,file=el('file').files[0],mode=el('mode').value;
  el('make').disabled=true;
  function finish(message){
    if(version!==generation)return;
    worker?.terminate();worker=null;
    el('make').disabled=false;el('status').textContent=message;
  }
  try{
    const bpm=el('bpm').valueAsNumber,offset=el('offset').valueAsNumber;
    if(mode==='synth' && !(bpm>=40 && bpm<=240 && offset>=0))throw Error('请检查原曲 BPM 和第一拍位置。');
    el('status').textContent='正在读取原曲…';
    const sampleRate=mode==='pan'?44100:22050;
    const context=new OfflineAudioContext(2,1,sampleRate);
    const buffer=await context.decodeAudioData(await file.arrayBuffer());
    if(version!==generation)return;
    if(mode==='synth' && offset>=buffer.duration)throw Error('第一拍位置超出了音频时长。');
    if(buffer.numberOfChannels>2)throw Error('请选择单声道或立体声混音。');
    const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).slice());
    const speed=Number(el('speed').value),removed=mode==='pan' && el('removed').checked;
    el('status').textContent='正在本机制作伴奏…';
    worker=new Worker('engine.js?rate='+sampleRate);
    worker.onerror=()=>finish('制作中断，请重试或用较短的片段试听。');
    worker.onmessage=({data})=>{
      if(version!==generation)return;
      if(data.error){finish(data.error);return;}
      resultUrl=URL.createObjectURL(new Blob([data.wav],{type:'audio/wav'}));
      el('result').src=resultUrl;el('result').hidden=false;
      el('save').href=resultUrl;el('save').download=file.name.replace(/\.[^.]+$/,'')+'-'+(removed?'压低部分':mode==='pan'?'原声伴奏':'合成器伴奏')+'-'+speed.toFixed(1)+'x.wav';
      el('save').hidden=false;finish('已完成，可以试听或下载。');
    };
    worker.postMessage({channels,mode,speed,bpm,offset,removed,side:el('side').value,amount:Number(el('amount').value)},channels.map(c=>c.buffer));
  }catch(e){finish(e.name==='EncodingError'?'浏览器无法解码此文件，请尝试 WAV 或 MP3。':e.message);}
};

// Switching versions should never layer two soundtracks.
document.addEventListener('play',event=>{
  if(event.target instanceof HTMLAudioElement){
    for(const audio of document.querySelectorAll('audio')){
      if(audio!==event.target) audio.pause();
    }
  }
},true);
