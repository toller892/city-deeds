// Render to a linear colour buffer once, then apply depth-aware miniature focus,
// contact shading and a little optical diffusion to the brilliant brass highlights.
const sky = new T.Mesh(
  new T.SphereGeometry(68, 32, 20),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { night },
    vertexShader: `varying vec3 pp;void main(){pp=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float night;varying vec3 pp;
 float noise(vec2 k){return fract(sin(dot(k,vec2(57.002,39.121)))*32715.12);}
 void main(){vec3 look=normalize(pp);vec2 d=look.xy;
 float hot=smoothstep(-.46,.35,d.x)*.91+.1;
 vec3 a=mix(vec3(.105,.038,.018),vec3(1.55,.635,.168),hot);
 a+=vec3(.48,.31,.10)*exp(-abs(d.y+.17)*15.);
 a*=.7+.3*cos(d.x*21.+sin(d.y*4.)+sin(d.x*6.));
 vec3 col=mix(a,vec3(.009,.021,.051)+vec3(.06,.066,.094)*hot,night);
 for(int i=0;i<3;i++){
 float n=float(i)+1.;vec2 p=d*vec2(13.,13.)*n+vec2(1.8,n*1.328);
 vec2 cell=floor(p);vec2 rel=fract(p)-.5;
 float r=noise(cell);float b=length(rel+.33*(vec2(noise(cell+6.),r)-.5));
 float v=(1.-smoothstep(.085,.291,b))*smoothstep(.56,.84,r);
 col+=v*vec3(1.,.52,.14)*(.24+hot)*(.29+.46*night);
 }
 gl_FragColor=vec4(col,1.);}`,
  }),
);
sky.renderOrder = 100;
scene.add(sky);
const glowMap = tex(128, 128, (g, w, h) => {
  let r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let [l, a] of [
    [0, 1],
    [0.09, 0.71],
    [0.26, 0.33],
    [0.54, 0.107],
    [1, 0],
  ])
    r.addColorStop(l, 'rgba(255,255,255,' + a + ')');
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
});
const glowMat = new T.SpriteMaterial({
  map: glowMap,
  color: 0xffa63b,
  blending: T.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  opacity: 0.47,
});
for (let [p, k] of flares) {
  const m = new T.Sprite(glowMat);
  m.position.copy(p);
  m.position.z += 0.218;
  m.scale.setScalar(k * 1.59);
  riverBlock.add(m);
}
const pollen = new Float32Array(405);
for (let j = 0; j < 405; j++) pollen[j] = (rnd() - 0.5) * [36, 10, 24][j % 3] + (j % 3 === 1 ? 5 : 0);
let dustGeo = new T.BufferGeometry();
dustGeo.setAttribute('position', new T.BufferAttribute(pollen, 3));
let dust = new T.Points(
  dustGeo,
  new T.PointsMaterial({
    color: 0xffca77,
    map: glowMap,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
    size: 0.217,
    blending: T.AdditiveBlending,
  }),
);
scene.add(dust);
const pass = new T.Scene(),
  ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
const postMat = new T.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: {
    src: { value: null },
    depthTex: { value: null },
    inv: { value: new T.Vector2() },
    dof: { value: 1 },
    focus: { value: 34 },
    zrange: { value: new T.Vector2(camera.near, camera.far) },
    night,
  },
  vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `varying vec2 st;uniform sampler2D src,depthTex;uniform vec2 inv,zrange;uniform float focus,night,dof;
 float z(vec2 q){return zrange.x*zrange.y/(zrange.y-texture2D(depthTex,q).x*(zrange.y-zrange.x));}
 float rand(vec2 x){return fract(52.982*fract(dot(x,vec2(.06711056,.00583715))));}
 void main(){
 vec2 uv=st;
 float dep=z(uv),dd=dep/focus;
 float u=rand(gl_FragCoord.xy);
 float radius=dof*min(5.,5.*smoothstep(1.21,1.65,dd)+2.9*(1.-smoothstep(.48,.72,dd)));
 float ao=0.;float bloom=0.;
 vec3 raw=texture2D(src,uv).rgb;vec3 blur=vec3(0.);
 vec2 a=vec2(sin(u*6.283),cos(u*6.283));float den=0.;
 for(int i=0;i<12;i++){
 float t=(float(i)+.55)/12.;
 a=mat2(-.737,-.676,.676,-.737)*a;
 float d=dep-z(uv+a*inv*(1.+t*clamp(620./dep,8.,25.)));
 ao+=smoothstep(.034,.3,d)*(1.-smoothstep(.44,2.,d))*(1.13-.59*t);
 vec3 sampleCol=texture2D(src,uv+a*inv*(.45+sqrt(t)*radius/inv.y/760.)).rgb;
 float w=1.+.51*min(4.,dot(sampleCol,vec3(.23,.63,.14)));
 den+=w;blur+=sampleCol*w;
 bloom+=max(0.,texture2D(src,uv+a*inv*(1.+t*13.)).r-1.31);
 }
 vec3 col=mix(raw,blur/den,clamp(.09+radius,0.,1.));
 col*=1.-min(.45,ao*.081);
 col+=vec3(1.,.611,.18)*bloom*.008;
 col+=vec3(.001,.0015,.002);
 col*=mix(vec3(1.03,.998,.984),vec3(.985,1.,1.08),night);
 col*=1.04-.44*dot((uv-.5)*vec2(1.,1.18),(uv-.5)*vec2(1.,1.18));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb+=vec3((u-.5)*.015);
 }`,
});
pass.add(new T.Mesh(new T.PlaneGeometry(2, 2), postMat));
let frame,
  scale = 1;
function resize() {
  let w = innerWidth,
    h = innerHeight,
    ratio = min(devicePixelRatio * 1.13, 1.72, Math.sqrt(2950000 / w / h)) * scale;
  renderer.setSize(Math.floor(w * ratio), Math.floor(h * ratio), false);
  w = renderer.domElement.width;
  h = renderer.domElement.height;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (frame) frame.dispose();
  const msaa = scale < 0.74 ? 0 : min(4, renderer.capabilities.maxSamples);
  frame = new T.WebGLRenderTarget(w, h, {
    depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType),
    type: half,
    samples: msaa,
  });
  postMat.uniforms.src.value = frame.texture;
  postMat.uniforms.depthTex.value = frame.depthTexture;
  postMat.uniforms.inv.value.set(1 / w, 1 / h);
  reflection.setSize(Math.floor(w * 0.48), Math.floor(h * 0.48));
  mirrorAge = 100;
}
let mirrorAge = 100;
function paint(t, need) {
  dust.position.x = 0.48 * sin(0.47 * t);
  dust.position.y = 0.52 * sin(t * 0.76);
  dust.rotation.z = 0.06 * sin(t * 0.57);
  if (sea.visible && (need || mirrorAge > 0.154)) {
    reflectCamera();
    mirrorAge = 0;
  }
  renderer.setRenderTarget(frame);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(pass, ortho);
}
