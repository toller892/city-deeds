// A reflected camera draws the actual quay. Small travelling waves distort its projection.
const hdr = renderer.extensions.has('EXT_color_buffer_float'),
  half = hdr ? T.HalfFloatType : T.UnsignedByteType;
const reflection = new T.WebGLRenderTarget(512, 256, { type: half, depthBuffer: true }),
  mirCam = new T.PerspectiveCamera(),
  mirrorPV = new T.Matrix4();
const mirrorSurface = new T.Plane(v(0, 1, 0), -waterY);
function reflectCamera() {
  const eye = camera.position.clone(),
    dest = camera.getWorldDirection(v()).add(eye);
  eye.y = waterY * 2 - eye.y;
  dest.y = waterY * 2 - dest.y;
  mirCam.position.copy(eye);
  mirCam.up.set(0, -1, 0);
  mirCam.lookAt(dest);
  mirCam.projectionMatrix.copy(camera.projectionMatrix);
  mirCam.updateMatrixWorld();
  const plane = mirrorSurface.clone().applyMatrix4(mirCam.matrixWorldInverse),
    cp = new T.Vector4(...plane.normal.toArray(), plane.constant),
    pm = mirCam.projectionMatrix.elements;
  let q = new T.Vector4(Math.sign(cp.x) / pm[0], Math.sign(cp.y) / pm[5], -1, (1 + pm[10]) / pm[14]);
  cp.multiplyScalar(2 / cp.dot(q));
  pm[2] = cp.x;
  pm[6] = cp.y;
  pm[10] = cp.z + 1;
  pm[14] = cp.w;
  mirrorPV.multiplyMatrices(mirCam.projectionMatrix, mirCam.matrixWorldInverse);
  renderer.setRenderTarget(reflection);
  sea.visible = false;
  renderer.render(scene, mirCam);
  sea.visible = true;
}
const boatPos = new T.Vector3(),
  boatDir = new T.Vector2(),
  waveMap = tex(
    256,
    256,
    (g, w, h) => {
      const data = g.createImageData(w, h);
      for (let j = 0; j < data.data.length; j += 4) {
        data.data[j] = rnd() * 255;
        data.data[j + 1] = rnd() * 255;
        data.data[j + 2] = rnd() * 255;
        data.data[j + 3] = 255;
      }
      g.putImageData(data, 0, 0);
    },
    false,
  );
waveMap.wrapS = waveMap.wrapT = T.RepeatWrapping;
const waterM = new T.ShaderMaterial({
  uniforms: {
    uRefl: { value: reflection.texture },
    uMat: { value: mirrorPV },
    uRand: { value: waveMap },
    time: timestamp,
    night,
    boat: { value: boatPos },
    heading: { value: boatDir },
  },
  vertexShader: `varying vec3 wp;uniform mat4 uMat;varying vec4 clip;
void main(){wp=position;clip=uMat*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D uRefl,uRand;uniform float time,night;uniform vec3 boat;uniform vec2 heading;varying vec3 wp;varying vec4 clip;
void main(){
 vec2 p=wp.xz;float t=time;
 vec3 view=normalize(cameraPosition-wp);
 vec2 dir=normalize(vec2(.46,.85));
 mat2 spin=mat2(.78,.63,-.63,.78);
 vec2 samplePos=p*vec2(.016,.043);
 vec3 low=texture2D(uRand,p*.008+vec2(.004,.001)*t).rgb-.5;
 vec3 waves=texture2D(uRand,samplePos+low.xy*.002+vec2(.004,-.007)*t).rgb-.5;
 waves+=.63*(texture2D(uRand,spin*samplePos*1.84+vec2(-.006,.009)*t).rgb-.5);
 waves+=.35*(texture2D(uRand,spin*samplePos*3.38+vec2(-.006,-.008)*t).rgb-.5);
 waves+=low*.38;
 vec2 glass=clip.xy/clip.w*.5+.5;
 vec2 uv=glass+waves.xy*vec2(.009,.047)+low.xy*.012;
 vec3 ref=texture2D(uRefl,clamp(uv,.003,.997)).rgb;
 float glint=smoothstep(.28,.58,waves.z+.04*sin(p.x*.9+time*.35)+.1*low.y);
 float beads=pow(clamp(.6+waves.x,0.,1.),6.);
 float sw=exp(-pow(abs(p.x+1.-.16*p.y),2.)*.6);
 vec3 deep=mix(vec3(.003,.137,.125),vec3(.002,.034,.059),night);
 vec3 col=deep*(.91-waves.y*.65+.28*low.y+.05*sin(2.3*p.y+time*1.2));
 col+=vec3(.008,.12,.132)*smoothstep(-1.,10.,p.y)*(1.-night);
 col=mix(col,ref*vec3(.84,.96,1.),.155+.33*pow(1.-view.y,2.)+.064*low.y);
 col+=ref*ref*vec3(.053,.034,.017);
 col+=vec3(1.,.68,.22)*(glint*beads*(.75+5.*sw)+glint*sw*.17)*(1.-night*.66);
 vec2 a=p-boat.xz;float along=-dot(a,heading);float side=abs(dot(a,vec2(-heading.y,heading.x)));
 float foam=smoothstep(-1.78,-.85,along)*(1.-smoothstep(.5,4.8,along));
 float curl=abs(side-.66-.27*along+.074*sin(6.*along-t*5.)+waves.x*.26);
 float bow=1.-smoothstep(.012,.23,curl);
 col+=vec3(.7,.94,.91)*foam*(.41+.95*waves.y)*(bow+.25*(1.-smoothstep(.24,.92,side)))*(1.-.6*night);
 gl_FragColor=vec4(col,1.);
}`,
});
let waterV = [],
  waterI = [];
for (let i = 0; i <= 156; i++) {
  let z = mix(backZ - 0.25, front - 0.704, i / 156);
  for (let s of [-1, 1]) waterV.push(bank(z, s) + 0.014 * s, waterY, z);
  let a = i * 2;
  if (i) waterI.push(a - 2, a, a - 1, a - 1, a, a + 1);
}
const waterG = new T.BufferGeometry();
waterG.setAttribute('position', new T.Float32BufferAttribute(waterV, 3));
waterG.setIndex(waterI);
const sea = new T.Mesh(waterG, waterM);
scene.add(sea);
// Red river launch. The planked hull narrows continuously toward the bow.
const launch = new T.Group(),
  unit = new T.Group();
scene.add(launch);
for (let s of [-1, 1]) {
  for (let [lo, hi, t] of [
    [-0.23, 0.086, 0x2b2523],
    [0.086, 0.283, 0xab1c11],
    [0.283, 0.403, white],
    [0.403, 0.448, brass],
  ]) {
    let shell = ab(-1, 1, 26, (u) => [
      [s * 0.621 * (1 - pow(u, 6)) * (0.84 + 0.34 * lo), lo + 0.102 * u ** 4, 1.817 * u],
      [s * 0.621 * (1 - pow(u, 6)) * (0.84 + 0.34 * hi), hi + 0.102 * u ** 4, 1.817 * u],
    ]);
    strip(unit, shell, t, leafMat, s > 0);
  }
  const xt = s * 0.469;
  for (let j = -3; j <= 3; j++) {
    cube(unit, xt, 0.813, j * 0.346, 0.053, 0.839, 0.047, white);
    if (j !== 3) cube(unit, xt, 0.533, j * 0.346 + 0.165, 0.061, 0.149, 0.306, red);
  }
  for (let h of [0.446, 0.605, 1.13]) cube(unit, xt, h, 0, 0.079, 0.049, 2.69, gold, metals);
  for (let j = -1; j <= 1; j++) {
    cube(unit, s * 0.313, 0.572, j * 0.542, 0.202, 0.162, 0.331, 0x8c4727);
    oval(unit, s * 0.309, 0.846, j * 0.542, 0.107, 0.166, 0.129, pick([red, green, 0x815327]));
    oval(unit, s * 0.309, 1.002, j * 0.542, 0.092, 0.12, 0.094, 0xa9643c);
    oval(unit, s * 0.309, 1.068, j * 0.542, 0.114, 0.069, 0.121, ink);
  }
  for (let j of [-0.852, 0.822]) annulus(unit, xt * 1.26, 0.493, j, 0.126, 0.04, ink, normalMat, TAU, 0);
}
cube(unit, 0, 0.413, 0, 0.975, 0.082, 2.54, wood);
cube(unit, 0, 1.172, 0, 1.148, 0.106, 2.61, white);
cube(unit, 0, 1.238, 0, 1.063, 0.057, 2.562, red);
for (let j = 0; j < 7; j++) cube(unit, (j - 3) * 0.162, 1.274, 0, 0.018, 0.03, 2.42, brass, metals);
for (let s of [-1, 1]) {
  cube(unit, 0, 0.676, s * 1.073, 0.931, 0.489, 0.055, white);
  cube(unit, 0, 0.98, s * 1.074, 0.863, 0.287, 0.037, green, reflective);
}
post(unit, 0, 1.449, -0.887, 0.022, 0.022, 0.723, brass, 8, metals);
panel(unit, 0.299, 1.658, -0.887, 0.61, 0.308, material({ map: flagTex, side: T.DoubleSide }));
finish(launch);
const tourists = [];
for (let [x, z, h, col] of [
  [-2, 1, 0.489, red],
  [3, 1, 0.465, green],
  [-1, 1, 0.477, 0xa64b12],
]) {
  const person = CityHarbourMerchants.create(tourists.length + 2, { G: col, T: cream });
  person.body.scale.setScalar(h);
  scene.add(person.body);
  tourists.push(person);
}
function riverTraffic(t) {
  let theta = t * 0.145 + 1.117;
  const z = sin(theta) * 8.52 - 1.72,
    thetaR = sin(theta + PI * 0.5),
    x = riverX(z) - 0.64 + thetaR * 1.05;
  boatPos.set(x, waterY + 0.02 * sin(2.1 * t), z);
  boatDir.set((-0.32 + 0.18 * cos(z * 0.45)) * 8.52 * thetaR - 1.05 * sin(theta), 8.52 * thetaR).normalize();
  launch.position.copy(boatPos);
  launch.rotation.set(0.017 * sin(1.18 * t), Math.atan2(boatDir.x, boatDir.y), 0.034 * sin(t * 1.64), 'YXZ');
  for (let i = 0; i < flags.length; i++) {
    const p = flags[i].geometry.attributes.position;
    for (let j = 0; j <= 5; j++)
      for (let k = 0; k <= 16; k++) {
        const u = k / 16,
          v = j / 5,
          phase = TAU * u - t * 3.2 + i;
        p.setXYZ(
          j * 17 + k,
          1.66 * u,
          -0.846 * v - u * 0.159 + 0.071 * u * sin(phase + v),
          u * (0.25 * sin(phase) + 0.1 * sin(phase * 2.14 + v)),
        );
      }
    p.needsUpdate = true;
    flags[i].geometry.computeVertexNormals();
  }
  tourists.forEach(({ body, pose }, j) => {
    let u = (t * 0.035 + j * 0.344) % 1,
      xx = mix(-5.62, 5.62, j === 1 ? 1 - u : u);
    body.position.set(xx, 0, 0.256 * (j - 1));
    body.rotation.y = j === 1 ? -PI / 2 : PI / 2;
    pose(t, t * 7, true, false, 0.12, null, 0);
    body.position.y += br(xx) + 0.074;
    bg.localToWorld(body.position);
  });
}
