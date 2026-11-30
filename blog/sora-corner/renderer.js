// Cubism Core evaluates our authored mesh keys. This model has one atlas and unclipped gesture meshes.
export async function createRenderer(canvas) {
  const base = new URL('.', import.meta.url);
  const script = document.createElement('script');
  script.src = new URL('cubism-core.min.js', base);
  await new Promise((resolve, reject) => {
    script.onload = resolve; script.onerror = reject;
    document.head.append(script);
  });
  async function get(path) {
    const response = await fetch(new URL(path, base));
    if (!response.ok) throw Error('Missing model resource: ' + path);
    return response;
  }
  const {FileReferences: files} = await (await get('sora.model3.json')).json();
  const bitmap = new Image();
  bitmap.src = new URL(files.Textures[0], base);
  const [buffer] = await Promise.all([get(files.Moc).then(r => r.arrayBuffer()), bitmap.decode()]);
  const core = globalThis.Live2DCubismCore;
  const moc = core.Moc.fromArrayBuffer(buffer);
  const model = core.Model.fromMoc(moc);
  if (!model) throw Error('Unable to initialize Sora model');
  const gl = canvas.getContext('webgl', {alpha:true, antialias:true, premultipliedAlpha:true});
  if (!gl) throw Error('WebGL unavailable');
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  attach(gl.VERTEX_SHADER, 'attribute vec2 pos, uv; uniform vec2 scale; varying vec2 tex; void main(){tex=uv;gl_Position=vec4(pos*scale,0.,1.);}');
  attach(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 tex; uniform sampler2D atlas; uniform float opacity; void main(){gl_FragColor=texture2D(atlas,tex)*opacity;}');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const {CanvasWidth,CanvasHeight,PixelsPerUnit} = model.canvasinfo;
  gl.uniform2f(gl.getUniformLocation(program,'scale'),2*PixelsPerUnit/CanvasWidth,2*PixelsPerUnit/CanvasHeight);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const opacity = gl.getUniformLocation(program,'opacity');
  const pos = gl.getAttribLocation(program,'pos'), uv = gl.getAttribLocation(program,'uv');
  gl.enableVertexAttribArray(pos); gl.enableVertexAttribArray(uv);
  const d = model.drawables;
  function upload(target, values, usage) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target,buffer); gl.bufferData(target,values,usage);
    return buffer;
  }
  const meshes = Array.from(d.ids, (_, i) => ({
    i, pos:upload(gl.ARRAY_BUFFER,d.vertexPositions[i],gl.DYNAMIC_DRAW),
    uv:upload(gl.ARRAY_BUFFER,d.vertexUvs[i],gl.STATIC_DRAW),
    index:upload(gl.ELEMENT_ARRAY_BUFFER,d.indices[i],gl.STATIC_DRAW)
  })).sort((a,b)=>d.renderOrders[a.i]-d.renderOrders[b.i]);
  return values => {
    const ratio = Math.min(devicePixelRatio || 1,2);
    const width = Math.max(1,Math.round(canvas.clientWidth*ratio));
    const height = Math.max(1,Math.round(canvas.clientHeight*ratio));
    if (canvas.width !== width || canvas.height !== height) {canvas.width=width;canvas.height=height;}
    gl.viewport(0,0,width,height);
    for (const [i,id] of model.parameters.ids.entries()) model.parameters.values[i]=values[id] ?? 0;
    model.update();
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const mesh of meshes) {
      if (d.opacities[mesh.i] <= .001) continue;
      gl.uniform1f(opacity,d.opacities[mesh.i]);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.pos);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,d.vertexPositions[mesh.i]);
      gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.uv);
      gl.vertexAttribPointer(uv,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);
      gl.drawElements(gl.TRIANGLES,d.indices[mesh.i].length,gl.UNSIGNED_SHORT,0);
    }
  };
}
