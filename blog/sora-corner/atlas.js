// The full drawings share a page with tightly cropped, registered arm in-betweens.
let loading;
export function loadAtlas() {
  if (!loading) {
    const image=new Image();
    image.src=new URL('gestures.webp',import.meta.url);
    loading=Promise.all([
      fetch(new URL('atlas.json',import.meta.url)).then(response=>{
        if (!response.ok) throw Error('Missing gesture layout');
        return response.json();
      }),image.decode()
    ]).then(([layout])=>({layout,image})).catch(error=>{loading=null;throw error;});
  }
  return loading;
}

export function poseTiles(layout,position) {
  const {portrait:[width,height],patch:[,,w,h],padding:p,steps,columns,count}=layout;
  const phase=Math.max(0,Math.min(count-1,position));
  const body=Math.floor(phase), t=phase-body, subframe=phase*steps;
  const start=Math.floor(subframe), end=Math.min(start+1,(count-1)*steps);
  const patchX=n=>p+(n%columns)*(w+2*p);
  const patchY=n=>height+3*p+Math.floor(n/columns)*(h+2*p);
  return {
    bodies:[p+body*(width+2*p),p,p+Math.min(body+1,count-1)*(width+2*p),p],
    arms:[patchX(start),patchY(start),patchX(end),patchY(end)],
    bodyMix:t*t*(3-2*t), armMix:subframe-start
  };
}

export async function createSoftwareRenderer(canvas) {
  const {layout,image}=await loadAtlas();
  const ctx=canvas.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  const [width,height]=layout.portrait, [x,y,w,h]=layout.patch;
  canvas.width=width;canvas.height=height;
  return values=>{
    const tiles=poseTiles(layout,values.Position??values.Drawing);
    function draw(offsets,mix,sx,sy,sw,sh) {
      ctx.clearRect(sx,sy,sw,sh);
      ctx.globalAlpha=1-mix;
      ctx.drawImage(image,offsets[0],offsets[1],sw,sh,sx,sy,sw,sh);
      if (mix>0) {
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha=mix;
        ctx.drawImage(image,offsets[2],offsets[3],sw,sh,sx,sy,sw,sh);
      }
      ctx.globalAlpha=1;
      ctx.globalCompositeOperation='source-over';
    }
    draw(tiles.bodies,tiles.bodyMix,0,0,width,height);
    draw(tiles.arms,tiles.armMix,x,y,w,h);
  };
}
