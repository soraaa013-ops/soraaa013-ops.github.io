const repo='soraaa013-ops/soraaa013-ops.github.io';
const catalog='practice/library.json';
let credential='';
export function logout(){credential='';}
export function managing(){return Boolean(credential);}
async function api(path,method='GET',body){
  const response=await fetch('https://api.github.com/repos/'+repo+path,{
    method,cache:'no-store',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+credential,
    ...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  if(!response.ok){
    if(response.status===401)throw Error('令牌无效或已过期。请退出管理后重新登录。');
    if(response.status===403)throw Error('操作被拒绝。请检查令牌的仓库权限和 GitHub API 用量。');
    if([409,422].includes(response.status))throw Error('未能保存。曲库可能已发生变动，请刷新后重试。');
    throw Error('GitHub 请求失败（'+response.status+'）。');
  }
  return response.json();
}
async function snapshot(){
  const head=await api('/commits/main');
  const file=await api('/contents/'+catalog+'?ref='+head.sha);
  const bytes=Uint8Array.from(atob(file.content),c=>c.charCodeAt(0));
  return {records:JSON.parse(new TextDecoder().decode(bytes)),head:head.sha,tree:head.commit.tree.sha};
}
export async function login(token){
  credential=token;
  try{
    const metadata=await api('');
    if(!metadata.permissions?.push)throw Error('当前账号没有主页仓库的写权限。');
    return await snapshot();
  }catch(error){logout();throw error;}
}
export function mediaPath(record,head){
  return head?'https://raw.githubusercontent.com/'+repo+'/'+head+'/practice/'+record.file:record.file;
}
function encoded(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(Error('无法读取音频文件。'));
    reader.readAsDataURL(file);
  });
}
export async function save(original,record,file){
  const state=await snapshot();
  const id=(original||record).id;
  const index=state.records.findIndex(item=>item.id===id);
  if(JSON.stringify(state.records[index])!==JSON.stringify(original??undefined)){
    throw Error('这条伴奏已被修改，请刷新页面后再编辑。');
  }
  const tree=[];
  function entry(path,value){tree.push({path,mode:'100644',type:'blob',...value});}
  if(file){
    const blob=await api('/git/blobs','POST',{content:await encoded(file),encoding:'base64'});
    entry('practice/'+record.file,{sha:blob.sha});
  }
  if(original && original.file!==record?.file && !state.records.some(r=>r.id!==id && r.file===original.file)){
    if(!/^(samples|uploads)\/[\w.-]+$/.test(original.file))throw Error('无效的音频路径。');
    entry('practice/'+original.file,{sha:null});
  }
  if(record){
    if(index<0)state.records.unshift(record);else state.records[index]=record;
  }else state.records.splice(index,1);
  entry(catalog,{content:JSON.stringify(state.records,null,2)+'\n'});
  const nextTree=await api('/git/trees','POST',{base_tree:state.tree,tree});
  const commit=await api('/git/commits','POST',{message:'Update practice library: '+id,tree:nextTree.sha,parents:[state.head]});
  await api('/git/refs/heads/main','PATCH',{sha:commit.sha,force:false});
  return {records:state.records,head:commit.sha};
}
