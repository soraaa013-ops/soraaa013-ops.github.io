import {login,logout,managing,save,mediaPath} from './storage.js';
const el=id=>document.getElementById(id);
let records=[],head='',selected=null,afterLogin=null,busy=false;
function status(text){el('status').textContent=text;}
function node(tag,text,className){
  const element=document.createElement(tag);element.textContent=text;
  if(className)element.className=className;
  return element;
}
function render(){
  const query=el('search').value.trim().toLowerCase();
  const matches=records.filter(r=>(r.title+' '+r.version+' '+r.speed+'x').toLowerCase().includes(query));
  el('count').textContent=query?'找到 '+matches.length+' 条伴奏':'共 '+records.length+' 条伴奏';
  el('account').textContent=managing()?'退出管理':'管理曲库';
  const list=el('list');list.replaceChildren();
  if(!matches.length){list.append(node('p',query?'没有找到匹配的伴奏。':'曲库为空，可以新增第一条伴奏。'));return;}
  for(const r of matches){
    const card=document.createElement('article');
    const meta=[r.version,r.speed+' 倍',r.duration?Math.round(r.duration)+' 秒':''].filter(Boolean).join(' · ');
    card.append(node('h2',r.title),node('p',meta,'meta'));
    const player=document.createElement('audio');player.controls=true;player.preload='none';
    player.src=mediaPath(r,head);player.setAttribute('aria-label','试听 '+r.title+' '+meta);
    const actions=node('div','','actions'),download=node('a','下载音频');
    download.href=player.src;download.download=r.title+'-'+(r.version||'伴奏')+'-'+r.speed+'x.'+r.file.split('.').pop();
    if(head)download.onclick=async event=>{
      event.preventDefault();
      try{
        const response=await fetch(download.href);
        if(!response.ok)throw Error('音频暂不可用，请稍后重试。');
        const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');
        link.href=url;link.download=download.download;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      }catch(e){status(e.message);}
    };
    actions.append(download);
    for(const [name,action] of [['编辑',()=>edit(r)],['删除',()=>remove(r)]]){
      const btn=node('button',name);btn.onclick=()=>authorize(action);actions.append(btn);
    }
    card.append(player,actions);list.append(card);
  }
}
function openDialog(id){
  const dialog=el(id);dialog.querySelector('.error').textContent='';dialog.showModal();
}
function authorize(action){
  if(managing())action();
  else{afterLogin=action;openDialog('auth');}
}
function edit(record){
  selected=record;el('edit').reset();el('edit-title').textContent=record?'编辑伴奏':'新增伴奏';
  el('title').value=record?.title||'';el('version').value=record?.version||'';el('speed').value=record?.speed??1;
  el('file').required=!record;el('file-label').textContent=record?'替换音频（可选）':'音频文件';openDialog('editor');
}
function remove(record){
  selected=record;el('target').textContent=[record.title,record.version,record.speed+' 倍'].filter(Boolean).join(' · ');
  openDialog('confirm');
}
function submit(id,operation){
  const form=el(id);form.onsubmit=async event=>{
    event.preventDefault();if(busy)return;busy=true;
    const buttons=form.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
    const error=form.querySelector('.error');error.textContent='正在处理…';
    try{await operation();}catch(e){error.textContent=e.message;}
    finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  };
}
submit('login',async()=>{
  const snapshot=await login(el('token').value.trim());
  el('token').value='';records=snapshot.records;head=snapshot.head;
  el('auth').close();render();status('已进入管理模式。');afterLogin?.();afterLogin=null;
});
function duration(file){
  return new Promise((resolve,reject)=>{
    const audio=document.createElement('audio'),url=URL.createObjectURL(file);
    function done(value){clearTimeout(timer);URL.revokeObjectURL(url);value?resolve(value):reject(Error('无法读取音频时长，请更换可播放的文件。'));}
    const timer=setTimeout(()=>done(0),20000);
    audio.onloadedmetadata=()=>done(Number.isFinite(audio.duration)?audio.duration:0);
    audio.onerror=()=>done(0);audio.preload='metadata';audio.src=url;
  });
}
async function persist(record,file,dialog){
  const next=await save(selected,record,file);records=next.records;head=next.head;
  el(dialog).close();render();status('已保存。公开页面将在站点发布完成后更新。');
}
submit('edit',async()=>{
  const file=el('file').files[0],title=el('title').value.trim();
  if(!title)throw Error('请输入曲名。');
  const record={...selected,id:selected?.id||crypto.randomUUID(),title,version:el('version').value.trim(),speed:el('speed').valueAsNumber};
  if(file){
    const ext=file.name.split('.').pop().toLowerCase();
    if(!['mp3','wav','m4a','aac','flac','ogg','opus'].includes(ext))throw Error('请选择支持的音频格式。');
    if(file.size>25*1024*1024)throw Error('单个文件最多 25 MB。');
    record.duration=await duration(file);record.file='uploads/'+crypto.randomUUID()+'.'+ext;
  }
  await persist(record,file,'editor');
});
submit('remove',()=>persist(null,null,'confirm'));
el('search').oninput=render;
el('add').onclick=()=>authorize(()=>edit(null));
el('account').onclick=()=>{
  if(managing()){logout();location.reload();}else authorize(()=>{});
};
for(const button of document.querySelectorAll('[data-close]'))button.onclick=()=>button.closest('dialog').close();
for(const dialog of document.querySelectorAll('dialog'))dialog.oncancel=event=>{if(busy)event.preventDefault();};
el('auth').addEventListener('close',()=>{el('token').value='';});
document.addEventListener('play',event=>{
  for(const audio of document.querySelectorAll('audio'))if(audio!==event.target)audio.pause();
},true);
try{
  const res=await fetch('library.json',{cache:'no-cache'});if(!res.ok)throw Error();
  records=await res.json();render();
}catch{status('曲库加载失败，请刷新重试。');}
