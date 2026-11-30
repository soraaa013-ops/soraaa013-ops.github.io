import {loadAtlas, poseTiles} from './atlas.js';

let coreReady;
export async function createRenderer(canvas) {
  const base = new URL('.', import.meta.url);
  const gl = canvas.getContext('webgl', {alpha:true, antialias:false, depth:false, stencil:false, premultipliedAlpha:true});
  if (!gl) throw Error('WebGL unavailable');
  coreReady ??= new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('cubism-core.min.js',base);
    script.onload=resolve;script.onerror=reject;
    document.head.append(script);
  }).catch(error=>{coreReady=null;throw error;});
  async function get(path) {
    const response = await fetch(new URL(path, base));
    if (!response.ok) throw Error('Missing model resource: ' + path);
    return response;
  }
  const modelData=get('sora.model3.json').then(r=>r.json()).then(({FileReferences})=>get(FileReferences.Moc)).then(r=>r.arrayBuffer());
  const [buffer,{image,layout}]=await Promise.all([modelData,loadAtlas(),coreReady]);
  const core = globalThis.Live2DCubismCore;
  const moc = core.Moc.fromArrayBuffer(buffer);
  const model = core.Model.fromMoc(moc);
  if (!model) throw Error('Unable to initialize Sora model');
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  attach(gl.VERTEX_SHADER, 'attribute vec2 pos, uv; uniform vec2 scale; varying vec2 tex; void main(){tex=uv;gl_Position=vec4(pos*scale,0.,1.);}');
  attach(gl.FRAGMENT_SHADER, `
    precision highp float;
    varying vec2 tex;
    uniform sampler2D atlas;
    uniform vec4 bodies, arms, patch;
    uniform vec2 fractions;
    uniform float atlasSize;
    void main() {
      vec2 q = tex - patch.xy;
      bool inside = all(greaterThanEqual(q, vec2(0.0))) && all(lessThan(q, patch.zw));
      vec4 origins = inside ? arms : bodies;
      vec2 pixel = inside ? clamp(q, vec2(0.5), patch.zw - 0.5) : tex;
      vec4 a = texture2D(atlas, (origins.xy + pixel) / atlasSize);
      vec4 b = texture2D(atlas, (origins.zw + pixel) / atlasSize);
      gl_FragColor = mix(a,b,inside ? fractions.y : fractions.x);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const {CanvasWidth,CanvasHeight,PixelsPerUnit} = model.canvasinfo;
  gl.uniform2f(gl.getUniformLocation(program,'scale'),2*PixelsPerUnit/CanvasWidth,2*PixelsPerUnit/CanvasHeight);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.uniform1f(gl.getUniformLocation(program,'atlasSize'),layout.size);
  gl.uniform4fv(gl.getUniformLocation(program,'patch'),layout.patch);
  const bodies=gl.getUniformLocation(program,'bodies'), arms=gl.getUniformLocation(program,'arms');
  const fractions=gl.getUniformLocation(program,'fractions');
  const pos = gl.getAttribLocation(program,'pos'), uv = gl.getAttribLocation(program,'uv');
  gl.enableVertexAttribArray(pos); gl.enableVertexAttribArray(uv);
  const d = model.drawables;
  function upload(target, values, usage) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target,buffer); gl.bufferData(target,values,usage);
    return buffer;
  }
  // Every cel has the same registered grid and triangle topology.
  const uv0=d.vertexUvs[0], local=new Float32Array(uv0.length);
  for (let k=0;k<local.length;k+=2) {
    local[k]=layout.portrait[0]*(uv0[k]-uv0[0])/(uv0.at(-2)-uv0[0]);
    local[k+1]=layout.portrait[1]*(uv0[k+1]-uv0[1])/(uv0.at(-1)-uv0[1]);
  }
  upload(gl.ARRAY_BUFFER,local,gl.STATIC_DRAW);
  gl.vertexAttribPointer(uv,2,gl.FLOAT,false,0,0);
  const positions=d.vertexPositions, indices=d.indices[0];
  upload(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  const vertices=upload(gl.ARRAY_BUFFER,positions[0],gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  const ids=model.parameters.ids;
  let width=0,height=0;
  return values => {
    const ratio = Math.min(devicePixelRatio || 1,2);
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)), h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if (w!==width || h!==height) {
      width=canvas.width=w;height=canvas.height=h;
      gl.viewport(0,0,w,h);
    }
    const parameters=model.parameters.values;
    for (let i=0;i<ids.length;i++) parameters[i]=values[ids[i]]??0;
    model.update();
    const tiles=poseTiles(layout,values.Position??values.Drawing);
    gl.uniform4fv(bodies,tiles.bodies);
    gl.uniform4fv(arms,tiles.arms);
    gl.uniform2f(fractions,tiles.bodyMix,tiles.armMix);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,positions[values.Drawing]);
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  };
}
