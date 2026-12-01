const el=id=>document.getElementById(id);
let records=[];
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
  const list=el('list');list.replaceChildren();
  if (!matches.length) {
    list.append(node('p', query ? '没有找到匹配的伴奏。' : '曲库暂无伴奏。'));
    if (query) {
      const clear = node('button', '清除搜索');
      clear.onclick = () => {
        el('search').value = '';
        updateSearch();
        el('search').focus();
      };
      list.append(clear);
    }
    return;
  }
  for(const r of matches){
    const card=document.createElement('article');
    const meta=[r.version,r.speed+' 倍',r.duration?Math.round(r.duration)+' 秒':''].filter(Boolean).join(' · ');
    card.append(node('h2',r.title),node('p',meta,'meta'));
    const player=document.createElement('audio');player.controls=true;player.preload='none';
    player.src=r.file;player.setAttribute('aria-label','试听 '+r.title+' '+meta);
    const actions=node('div','','actions'),download=node('a','下载音频');
    download.href=player.src;download.download=r.title+'-'+(r.version||'伴奏')+'-'+r.speed+'x.'+r.file.split('.').pop();
    actions.append(download);
    if(r.midi){
      const score=node('a','下载可编辑 MIDI');
      score.href=r.midi;score.download=r.title+'-音频转录草稿.mid';actions.append(score);
    }
    card.append(player,actions);list.append(card);
  }
}
el('search').value=new URLSearchParams(location.search).get('q')||'';
function updateSearch() {
  const url = new URL(location.href);
  const value = el('search').value.trim();
  if (value) url.searchParams.set('q', value);
  else url.searchParams.delete('q');
  history.replaceState(null, '', url);
  render();
}
el('search').oninput = updateSearch;
document.addEventListener('play',event=>{
  for(const audio of document.querySelectorAll('audio'))if(audio!==event.target)audio.pause();
},true);
try{
  const res=await fetch('library.json',{cache:'no-cache'});if(!res.ok)throw Error();
  records=await res.json();render();
}catch{status('曲库加载失败，请刷新重试。');}
