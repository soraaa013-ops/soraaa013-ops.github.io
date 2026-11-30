// Run against the local blog preview. Frames always come from its production renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const [mode, url, output] = process.argv.slice(2);
const runtime = path.resolve(__dirname, '../../blog/sora-corner');
const cels = ['guard','temple','cheek','lift','collar','offer','touch'];
const browserOptions = {args:['--enable-unsafe-swiftshader']};
if (process.env.CHROME_BIN) browserOptions.executablePath = process.env.CHROME_BIN;

async function verifyFiles(page, files) {
  for (const file of files) {
    const response = await page.request.get(new URL('sora-corner/'+file, url).href);
    assert.equal(response.ok(), true, file);
    assert.ok((await response.body()).equals(fs.readFileSync(path.join(runtime,file))), 'Stale preview: '+file);
  }
}

async function modelFrames(browser) {
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('.sora-stage.is-live').waitFor();
  await verifyFiles(page,['motion.js','renderer.js','sora.model3.json','sora.moc3','atlas.js','atlas.json','gestures.webp']);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:260px;height:460px';
    document.body.append(canvas);
    const base = new URL('./sora-corner/',location.href);
    const render = await (await import(new URL('renderer.js',base))).createRenderer(canvas);
    const {motionPlayer} = await import(new URL('motion.js',base));
    const core = Live2DCubismCore;
    const buffer = await (await fetch(new URL('sora.moc3',base))).arrayBuffer();
    const model = core.Model.fromMoc(core.Moc.fromArrayBuffer(buffer));
    const d = model.drawables;
    const neutral = Array.from(d.vertexPositions, array => array.slice());
    const areas = (xy,a,b,c) => (xy[b]-xy[a])*(xy[c+1]-xy[a+1])-(xy[b+1]-xy[a+1])*(xy[c]-xy[a]);
    let player, clock, action;
    window.smallestAreaRatio = 1;
    window.startStrip = () => { player=motionPlayer(); clock=0; action=null; window.seen=new Set(); };
    window.snapshot = (values) => {
      model.parameters.ids.forEach((id,i)=>model.parameters.values[i]=values[id]??0);
      model.update();
      const visible=Array.from(d.opacities, (value,i)=>value>.001?i:-1).filter(i=>i>=0);
      if (visible.length!==1 || d.opacities[visible[0]]<.999) throw Error('Double contour or transparent body: '+Array.from(d.opacities)+' at '+JSON.stringify(values));
      const i=visible[0], xy=d.vertexPositions[i], ids=d.indices[i];
      for(let j=0;j<ids.length;j+=3){
        const a=2*ids[j], b=2*ids[j+1], c=2*ids[j+2];
        const ratio=areas(xy,a,b,c)/areas(neutral[i],a,b,c);
        if (!(ratio>.16)) throw Error('Folded or collapsed triangle in '+d.ids[i]+' at '+j+' ('+ratio+')');
        window.smallestAreaRatio=Math.min(window.smallestAreaRatio,ratio);
      }
      render(values);
      return canvas.toDataURL();
    };
    window.frameAt = (name,frame) => {
      const age=frame/24;
      const kind=name==='interrupt' ? (frame<13?'guard':'reach') : name;
      const localAge=name==='interrupt' && frame>=13 ? (frame-13)/24 : age;
      if (kind!==action) {player.start(); action=kind;}
      let v;
      for(let sub=0;sub<3;sub++){
        const dt=frame===0?0:1/72;clock+=dt;
        v=player.step(kind,Math.max(0,localAge-(2-sub)*dt),clock,0,0,dt,false);
      }
      seen.add(v.Drawing);
      return window.snapshot(v);
    };
  });
  function save(file, data) {
    fs.writeFileSync(path.join(output,file),Buffer.from(data.split(',')[1],'base64'));
  }
  for (const [i,name] of cels.entries()) {
    save('key-'+name+'.png',await page.evaluate(i=>snapshot({Drawing:i}),i));
    // Sample simultaneous expression and contact extremes on every silhouette.
    for (const sign of [-1,1]) await page.evaluate(([i,s])=>{
      snapshot({Drawing:i, Travel:s, Breath:s, Chin:s, HairFollow:s, Gaze:s, Blink:1, Smile:1, Brows:s, AimX:s, AimY:s});
    },[i,sign]);
  }
  // Cross both the old cel cuts and the new subframe boundaries at nearly the same phase.
  for (let i=1;i<12;i++) {
    const phase=i/2;
    for(const [tag,offset] of [['a',-.001],['b',.001]]) {
      save('cut-'+i+tag+'.png',await page.evaluate(p=>snapshot({Position:p,Drawing:Math.round(p)}),phase+offset));
    }
  }
  const visited = {};
  for (const [name,length] of [['guard',49],['reach',36],['interrupt',50]]) {
    fs.mkdirSync(path.join(output,name),{recursive:true});
    await page.evaluate(()=>startStrip());
    for(let i=0;i<length;i++) save(name+'/'+String(i).padStart(2,'0')+'.png',await page.evaluate(([n,f])=>frameAt(n,f),[name,i]));
    visited[name]=await page.evaluate(()=>Array.from(seen).sort());
    const required=name==='guard'?[0,1,2,3,4]:name==='reach'?[4,5,6]:[2,3,4,5,6];
    assert.ok(required.every(id=>visited[name].includes(id)),'Missing poses in '+name);
  }
  const stats={minimumAreaRatio:await page.evaluate(()=>smallestAreaRatio),visited};
  fs.writeFileSync(path.join(output,'geometry.json'),JSON.stringify(stats));
  await page.close();
}

async function widgetFrames(browser) {
  for(const [label,width,color,motion,webgl] of [
    ['desktop',1280,'light','no-preference',true],['phone',375,'dark','no-preference',true],
    ['reduced',375,'light','reduce',true],['fallback',1280,'dark','no-preference',false],
    ['static',375,'dark','reduce',false]
  ]) {
    const page=await browser.newPage({viewport:{width,height:800},colorScheme:color,reducedMotion:motion,hasTouch:width===375});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    if(!webgl) await page.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        return type==='webgl'?null:original.call(this,type,...args);
      };
    });
    await page.clock.install({time:new Date('2025-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'));
    await page.goto(url,{waitUntil:'networkidle'});
    const stage=page.locator('.sora-stage');
    if(webgl) await page.locator('.sora-stage.is-live').waitFor();
    await verifyFiles(page,['widget.js','rest.webp','reach.webp','guard.webp','offer.webp','lift.webp','temple.webp','cheek.webp','widget.css']);
    const r=await stage.boundingBox();
    assert.ok(r.x>=0 && r.x+r.width<=width && r.y+r.height<=800,label+' '+JSON.stringify(r));
    const tap=()=>width===375 ? page.touchscreen.tap(r.x+r.width*.48,r.y+r.height*.4) : page.mouse.click(r.x+r.width*.48,r.y+r.height*.4);
    await tap(); await tap();
    await page.clock.runFor(530);
    assert.equal(await stage.getAttribute('data-action'),'guard');
    await tap();
    await page.clock.runFor(480);
    assert.equal(await stage.getAttribute('data-action'),'reach');
    if(!webgl && motion!=='reduce') await page.locator('.is-software').waitFor();
    if(!webgl && motion==='reduce'){
      const expected='reach.webp';
      assert.equal(await stage.locator('img').evaluate(async img=>{await img.decode();return img.src.split('/').pop();}),expected);
    }
    await page.screenshot({path:path.join(output,label+'.png'),clip:{x:width-265,y:395,width:265,height:405}});
    await page.mouse.move(0,0);
    await page.clock.runFor(1050);
    assert.equal(await stage.getAttribute('data-action'),'smile');
    assert.deepEqual(errors,[]);
    await page.close();
  }
}

(async()=>{
  if(!['model','widget'].includes(mode) || !url.endsWith('/') || !output) throw Error('Expected model|widget BLOG_URL/ FRAME_DIRECTORY');
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch(browserOptions);
  try { await (mode==='model'?modelFrames:widgetFrames)(browser); } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
