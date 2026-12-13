/* Waterfront scenery for the WebGL harbour. All geometry and textures are local,
   so the downloadable game uses the same materials as the hosted one. */
(() => {
  'use strict';
  const T = globalThis.THREE;
  if (!T) return;

  // The board is a flat, octagonal basin. Project its shoreline from a reflected
  // camera, then ripple the projection in world space so the light stays anchored
  // to shop fronts as the director pans. Reuse the capture between camera moves.
  function lagoon({ renderer, scene, camera, normal, sea, quay }) {
    const mirror = new T.PerspectiveCamera();
    const reflected = new T.Matrix4().makeScale(1, -1, 1);
    reflected.setPosition(0, sea * 2, 0);
    const flipY = new T.Matrix4().makeScale(1, -1, 1);
    const hdr = renderer.extensions.has('EXT_color_buffer_float');
    const buffer = new T.WebGLRenderTarget(1, 1, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType, depthBuffer: true,
    });
    const u = {
      reflection: { value: buffer.texture }, projection: { value: new T.Matrix4() },
      waves: { value: normal }, time: { value: 0 }, quay: { value: quay },
      night: { value: 0 }, wet: { value: 0 }, strength: { value: 0 },
    };
    const material = new T.ShaderMaterial({
      uniforms: u,
      vertexShader: `
        varying vec3 vWorld;
        varying vec4 vMirror;
        uniform mat4 projection;
        void main() {
          vec4 p = modelMatrix * vec4(position, 1.);
          vWorld = p.xyz;
          vMirror = projection * p;
          gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      fragmentShader: `
        uniform sampler2D reflection;
        uniform sampler2D waves;
        uniform float night, wet, time, quay, strength;
        varying vec3 vWorld;
        varying vec4 vMirror;
        void main() {
          vec2 p = vWorld.xz;
          vec2 grid = abs(p);
          float edge = quay - max(max(grid.x, grid.y), (grid.x + grid.y) * .70710678);
          float shore = min(edge - .36, length(p - vec2(-12.,8.)) - 12.1);
          vec3 eye = normalize(cameraPosition - vWorld);
          vec2 sway = vec2(time * .013, -time * .009);
          mat2 tilt = mat2(.8, .6, -.6, .8);
          vec2 curl = vec2(sin(p.y*.24+time*.23),cos(p.x*.18-time*.31));
          p += .93*curl + .47*sin(p.yx*.41+p*.27);
          vec2 a = texture2D(waves, tilt * p * .036 + sway).rg - .5;
          vec2 b = texture2D(waves, p.yx * .071 - sway * 1.4 + a * .032).rg - .5;
          vec2 c = texture2D(waves, tilt * p.yx * .148 + sway * 1.7).rg - .5;
          vec2 r = (a + b.yx * .62 + c * .28) * (1. + .65 * wet);
          float swell = sin(p.x * .48 + sin(p.y * .35) + time * .55) * .5
                      + sin(dot(p,vec2(.15,.32)) - time * .5) * .5;
          float shallow = exp(-max(shore, 0.) * .095);
          float foam = 1. - smoothstep(.02, .27, abs(shore - .24 + r.x * .58 + swell * .1));
          float refractLight = clamp(.52 + swell * .17 + r.x * 1.18 + r.y * .65, 0., 1.);
          vec3 deep = mix(vec3(.005,.127,.195), vec3(.01,.276,.29), refractLight);
          vec3 tint = mix(deep, vec3(.068,.54,.412), shallow * .73);
          tint = mix(tint, vec3(.027,.155,.183), wet * .78);
          tint *= 1. - .86 * night;
          vec2 uv = vMirror.xy / max(.01,vMirror.w) * .5 + .5;
          vec2 d = r * vec2(.026,.061) * clamp(125. / max(vMirror.w, 8.), .45, 1.4);
          float inside = smoothstep(.0, .045, min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
          vec2 lookup = clamp(uv+d, .004, .996);
          vec2 offset = vec2(.0014, .002);
          vec3 reflected = texture2D(reflection, lookup).rgb * .5
                         + (texture2D(reflection, lookup-offset).rgb + texture2D(reflection, lookup+offset).rgb) * .25;
          vec3 sky = mix(vec3(.31,.59,.79),vec3(.065,.131,.21),night);
          vec3 light = mix(sky, min(reflected,vec3(1.48)), inside * strength);
          float fresnel = pow(1.-max(eye.y,0.), 3.);
          float gloss = clamp(.18 + fresnel * .42 + shallow * .15 + night * .12, .16, .78);
          vec3 colour = mix(tint,light,gloss);
          colour *= .63 + .37 * smoothstep(.0,1.65,shore);
          vec3 n = normalize(vec3(r.x * .95,1.,r.y * 1.2));
          vec3 sun = normalize(vec3(-.56,.72,.72));
          vec3 halfDir = normalize(eye + sun);
          float sparkle = pow(max(0.,dot(n,halfDir)),380.);
          float ripples = smoothstep(.13,.28,r.x + r.y * .52) * (.33 + .67 * shallow);
          colour += vec3(1.,.91,.70) * sparkle * (1.-night) * (1.-wet) * .64;
          colour += vec3(.45,.81,.77) * (foam * (.26+.3*refractLight) + ripples*.18) * (1.-.72*night);
          gl_FragColor = vec4(colour,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const surface = new T.Mesh(new T.CircleGeometry(quay / Math.cos(Math.PI/8) + 2, 80).rotateX(-Math.PI / 2), material);
    surface.position.y = sea;
    surface.name = 'tidal-basin';
    let last = -Infinity;
    const previous = new T.Matrix4();
    const projection = new T.Matrix4();
    function update({ env, ambient, quality, dirty, reduced, moving }) {
      u.night.value = env.night;
      u.wet.value = env.rain;
      u.time.value = ambient;
      if (quality === 0) {
        u.strength.value = 0;
        return;
      }
      camera.updateMatrixWorld();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const changed = !previous.equals(projection);
      const now = performance.now();
      const gap = quality === 2 ? 105 : 200;
      if (!dirty && !reduced && moving && now - last < gap) return;
      if (!dirty && !changed && (reduced || now - last < 560)) return;
      const width = quality === 2 ? 864 : 512;
      buffer.setSize(width, Math.max(192, Math.round(width / camera.aspect)));
      mirror.matrixWorld.multiplyMatrices(reflected, camera.matrixWorld).multiply(flipY);
      mirror.matrixWorld.decompose(mirror.position, mirror.quaternion, mirror.scale);
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.projectionMatrix.elements[9] *= -1;
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
      u.projection.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      // Reuse the main shadow map. Never render the water into its own texture.
      const oldTarget = renderer.getRenderTarget();
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      surface.visible = false;
      try {
        renderer.setRenderTarget(buffer);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(oldTarget);
        renderer.shadowMap.autoUpdate = auto;
        surface.visible = true;
      }
      previous.copy(projection);
      last = now;
      u.strength.value = 1;
    }
    function dispose() {
      buffer.dispose();
      surface.geometry.dispose();
      material.dispose();
    }
    return { surface, update, dispose };
  }

  // Batch by primitive and sector, with per-instance colours. The outer city
  // is scenery only and never competes with a playable tile for pointer hits.
  function scenery({ layout, hash, at, ground, canvasTexture, sea, quality, bulb, tiles }) {
    const group = new T.Group();
    group.name = 'straits-old-town';
    const solid = new T.MeshStandardMaterial({ roughness: .86 });
    const leaves = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .91, vertexColors: true });
    const batch = (geo, material = solid) => ({ geo, material, transforms: [], colours: [] });
    const blocks = batch(new T.BoxGeometry(1,1,1));
    const drums = batch(new T.CylinderGeometry(.45,.5,1,10));
    const balls = batch(new T.IcosahedronGeometry(1,1));
    const bush = batch(new T.IcosahedronGeometry(1,0));
    const hip = batch(new T.ConeGeometry(.707,1,4).rotateY(Math.PI/4));
    const trunk = batch(new T.CylinderGeometry(.11,.205,1,7).translate(0,.5,0));
    const m = new T.Object3D();
    const add = (set, colour, x,y,z, w,h,d, yaw=0, pitch=0, roll=0) => {
      m.position.set(x,y,z);
      m.scale.set(w,h,d);
      m.rotation.set(pitch,yaw,roll,'YXZ');
      m.updateMatrix();
      set.transforms.push(m.matrix.clone());
      set.colours.push(new T.Color(colour));
    };
    function assemble(set, cast=true) {
      if (!set.transforms.length) return;
      // Avoid drawing the invisible half of the city on every street close-up.
      if (set.transforms.length>95 && !set.sector) {
        const sectors = Array.from({length:8},()=>({...batch(set.geo,set.material),sector:true}));
        set.transforms.forEach((matrix,i)=>{
          const e=matrix.elements;
          const zone=sectors[Math.round(Math.atan2(e[14],e[12])*4/Math.PI+8)%8];
          zone.transforms.push(matrix);
          zone.colours.push(set.colours[i]);
        });
        for (const zone of sectors) assemble(zone,cast);
        return;
      }
      const mesh = new T.InstancedMesh(set.geo, set.material, set.transforms.length);
      set.transforms.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, set.colours[i]);
      });
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Soft soil shadows keep the small models grounded, including on low quality.
    const shade=canvasTexture('garden-shade',64,64,(g,w,h)=>{
      const t=g.createRadialGradient(32,32,0,32,32,32);
      t.addColorStop(0,'#142319cc');t.addColorStop(.48,'#16201876');t.addColorStop(1,'#19231c00');
      g.fillStyle=t;g.fillRect(0,0,w,h);
    });
    const shadows = batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({
      map:shade,transparent:true,opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
    }));
    // Curved, split palm leaves with a pale central rib and darker tips.
    function palmGeometry() {
      const pts = [], colours = [], indices = [];
      const segments = quality ? 8 : 5;
      for (let i=0;i<12;i++) {
        const yaw = i * 2.39996;
        const len = 2.6 + hash(i,95) * 1.4;
        const height = i < 5 ? 1.85 : .78;
        const tail = i < 5 ? 1.05 : 1.92;
        const start = pts.length / 3;
        for (let j=0;j<=segments;j++) {
          const t = j/segments;
          const width = (.035 + Math.sin(Math.PI*t)**.72 * .46) * (j%2 ? 1 : .76);
          const drop = height * Math.sin(t * 2.32) - tail * t*t;
          for (const side of [-1,0,1]) {
            const reach = len * t + Math.abs(side) * width * .39;
            const cross = side * width;
            pts.push(Math.cos(yaw)*reach - Math.sin(yaw)*cross, drop - Math.abs(side)*width*.55,
                     Math.sin(yaw)*reach + Math.cos(yaw)*cross);
            const shade = (side ? .76 : 1) * (.68 + .32*Math.sin(t*2.9));
            colours.push(shade, shade, shade*.94);
          }
          if (j) for(let side=0;side<2;side++) {
            const k = start + j*3 + side;
            indices.push(k-3,k,k+1,k-3,k+1,k-2);
          }
        }
      }
      const geom = new T.BufferGeometry();
      geom.setAttribute('position',new T.Float32BufferAttribute(pts,3));
      geom.setAttribute('color',new T.Float32BufferAttribute(colours,3));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      return geom;
    }
    const palms = batch(palmGeometry(),leaves);
    const windows = batch(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({
      color:'#37616a', emissive:'#ffab4e',emissiveIntensity:0,
    }));
    group.userData.windows=windows.material;
    function palm(x,y,z,h,k) {
      const angle = hash(k,43)*Math.PI*2, lean = .09 + hash(k,47)*.16;
      const reach = Math.sin(lean)*h;
      const size = .65 + h*.045;
      add(trunk, '#866644',x,y-.1,z, size,h,size,angle,lean);
      add(palms, k%2?'#62a64d':'#43894e',x+Math.sin(angle)*reach,y+Math.cos(lean)*h-.1,z+Math.cos(angle)*reach,
          size,size*.88,size,angle);
    }
    const canopy = ['#237759','#478d56','#609942','#1c7051','#519d5e','#82a946'];
    function tree(x,y,z,size,k,distant=false) {
      add(trunk,'#664c35',x,y-.2,z, size*.88,size*1.6,size*.88);
      if(!distant) add(shadows,'#ffffff',x,.027,z,size*3.2,1,size*2.6,k);
      const layers = distant ? 3 : quality ? 5 : 3;
      for(let j=0;j<layers;j++) {
        const phi=j*2.4+hash(k,72)*6;
        const l=j===0 ? 0 : size*.54;
        const radius=size*(j===0 ? .82 : .49+hash(k,j,37)*.23);
        const tint=canopy[(k+(j===0?2:0))%canopy.length];
        add(j===0 && !distant ? balls : bush,tint,x+Math.sin(phi)*l,y+size*(j===0?2.05:1.52+hash(k,j,73)*.34),
          z+Math.cos(phi)*l,radius,radius*(j===0?.88:.95),radius,phi);
      }
    }
    // The first band follows the street precisely. Beyond it, the trees sit
    // on the actual height field, so the slopes stay planted in every view.
    for (const f of layout.frames) {
      for (let j=0;j<3;j++) {
        const k = f.index*3+j;
        const [x,z]=at(f, (hash(k,151)-.5)*9, -8-hash(k,152)*5);
        if (j === 0 && f.index%3!==1) palm(x,0,z,7+hash(k,153)*5,k);
        else tree(x,0,z,1.12+hash(k,154)*1.75,k);
      }
      const [px,pz]=at(f,4.82,-2.35);
      const [gx,gz]=at(f,0,-2.9);
      add(shadows,'#ffffff',gx,.019,gz,14,1,12,Math.atan2(f.ix,f.iy));
      if(f.index%3===0 || f.index%7===1) palm(px,0,pz,6.5+hash(f.index,203)*3.7,f.index+277);
    }
    const r0=layout.outer / Math.cos(Math.PI/8);
    const plantCount=quality ? 680 : 325;
    for(let k=0;k<plantCount;k++) {
      const a=hash(k,100)*Math.PI*2;
      const r=r0+12+hash(k,105)**1.4*88;
      if(Math.sin(a*16+r*.11)+Math.cos(a*23-r*.21)<-.88) continue;
      const x=r*Math.cos(a), z=r*Math.sin(a), y=ground(a,r);
      if(k%7===0) palm(x,y,z,7+hash(k,35)*7,k);
      else tree(x,y,z,1.45+hash(k,106)*3.5,k,true);
    }
    // Staggered back streets of narrow, painted shop houses. Window recesses,
    // sunshades and overhanging roofs remain legible from the overview camera.
    const limewash = ['#e6c987','#e7a88d','#f4e2ba','#85bdb2','#f7ecc9','#e0a56e','#b6d2c7'];
    const roof = ['#b55537','#b94931','#7b9390','#a34c36','#cc7347'];
    const white = '#fff1cf';
    for(let side=0;side<8;side++) {
      const f=layout.frames[side*layout.per+Math.floor(layout.per/2)];
      const yaw=Math.atan2(f.ix,f.iy);
      const street = (u,v,y,w,h,d,tint,pitch=0) => {
        const [x,z] = at(f,u,v);
        add(blocks,tint,x,y,z,w,h,d,yaw,pitch);
      };
      for(let row=0;row<2;row++) {
        for(let j=0;j<12;j++) {
          const k = side*24+row*12+j;
          if(hash(k,143)<.22 || j===4 && !row && !side) continue;
          const u=(j-6)*8.1+row*2;
          const v=-20-row*16-hash(k,144)*3;
          const h=4.2+hash(k,145)*5.2+row*2;
          const w=6.2+hash(k,146)*1.6;
          const [x,z]=at(f,u,v);
          const y=ground(Math.atan2(z,x),Math.hypot(x,z));
          street(u,v,y+h*.5-.4,w,h+.8,7.6,limewash[k%limewash.length]);
          for(const dir of [-1,1]) street(u,v+dir*2,y+h+.72,w+.45,.32,4.55,roof[k%5],dir*.39);
          street(u,v+3.85,y+h-.22,w+.18,.3,.32,white);
          street(u,v+3.91,y+h-2.63,w+.1,.2,.32,white);
          for (const dx of [-1,0,1]) {
            const win=u+dx*w*.31;
            street(win,v+3.86,y+h-1.47,1.18,1.78,.16,k%2?'#275d54':'#395b65');
            if(hash(k,dx,287)>.49) {
              const [wx,wz] = at(f,win,v+3.95);
              add(windows,'#ffffff',wx,y+h-1.47,wz,.87,1.46,.06,yaw);
              street(win,v+4,y+h-1.47,.085,1.56,.08,'#3e5a50');
            }
            street(win,v+3.98,y+h-.57,1.42,.15,.37,white);
            street(u+dx*w*.31,v+3.98,y+h-2.32,1.4,.16,.32,white);
          }
        }
      }
    }
    // A civic clock tower anchors the jetty, with an open belfry and glazed cap.
    const face=canvasTexture('jetty-clock',256,256,(g,w,h)=>{
      g.translate(w/2,h/2);
      g.fillStyle='#fff5d7';g.beginPath();g.arc(0,0,127,0,Math.PI*2);g.fill();
      g.fillStyle='#274449';
      for(let k=0;k<60;k++) {g.fillRect(k%5?-1:-4,-116,k%5?2:8,k%5?7:22);g.rotate(Math.PI/30);}
      g.strokeStyle='#233e42';g.lineWidth=9;g.lineCap='round';
      g.beginPath();g.moveTo(-39,-48);g.lineTo(0,0);g.lineTo(67,-36);g.stroke();
    });
    const dial = new T.MeshStandardMaterial({map:face,roughness:.6,emissive:'#ffcf89',emissiveIntensity:.2});
    const [cx,cz] = at(layout.frames[2],-2,-18);
    const tower = (y,w,h,col) => add(blocks,col,cx,y,cz,w,h,w);
    tower(6.5,5.0,13,white);
    tower(14.9,4.6,4.4,'#f1ca8d');
    for(const y of [1,8.2,12.65,17.2,19.8])tower(y,5.65,.43,white);
    for(const sx of [-1,1]) for(const sz of [-1,1]) {
      add(blocks,'#e0ac6a',cx+sx*2.35,6.5,cz+sz*2.35,.47,13,.47);
      add(drums,white,cx+sx*1.91,18.45,cz+sz*1.91,.52,2.7,.52);
    }
    for(let i=0;i<4;i++) {
      const yaw = Math.PI*.5*i;
      const dx=Math.sin(yaw),dz=Math.cos(yaw);
      for (const n of [-1,1]) {
        add(blocks,'#426b61',cx+dx*2.53+dz*n*.88,10.4,cz+dz*2.53-dx*n*.88,.92,2.75,.07,yaw);
      }
      const disc = new T.Mesh(new T.CircleGeometry(1.5,36),dial);
      disc.rotation.y=yaw;
      disc.position.set(cx+dx*2.38,14.92,cz+dz*2.38);
      const rim = new T.Mesh(new T.TorusGeometry(1.57,.12,6,32), solid);
      rim.rotation.y=yaw;rim.position.copy(disc.position);
      group.add(disc,rim);
    }
    add(hip,'#278477',cx,21.35,cz,6.8,3.08,6.8);
    add(drums,'#a86e33',cx,23.45,cz,.19,1.8,.19);
    add(balls,'#efb146',cx,24.3,cz,.36,.46,.36);
    // The island is low enough to keep sight lines across the playing surface.
    for(let i=0;i<76;i++){
      const a=i*Math.PI/38, r=10.2+hash(i,326)*2.26;
      if(Math.sin(a)>.95 || Math.sin(a*5)+Math.cos(a*7)>.56)continue;
      const size=.28+hash(i,48)*1.5;
      add(bush,i%2?'#958168':'#b19e80',-12+Math.cos(a)*r,sea+.28,8+Math.sin(a)*r,size,size*.8,size*1.23,a);
    }
    for(let i=0;i<140;i++){
      const a=i*Math.PI/70, r=5+hash(i,517)*4;
      const x=-12+Math.cos(a)*r, z=8+Math.sin(a)*r;
      if(z>8 && Math.abs(x+13)<1.38)continue;
      const y=sea+4.28-(r-5)*.64;
      const size=.4+hash(i,519)*.95;
      add(i%5?bush:balls,canopy[i%6],x,y,z,size,size*.83,size*1.18,a);
      if(i%5===1)add(bush,i%2?'#ed7184':'#ffc24a',x,y+size*.75,z,.25,.23,.28,a);
    }
    for(const [x,z,h] of [[-18,6,7.2],[-17,4,8.4],[-18,11,5.6],[-12,1,7],[-6,8,5],[-8,13,4.2]]){
      palm(x,sea+2.36,z,h,Math.round(h*26));
    }
    // Tile numbers are printed on enamel plates set into the quay. All use
    // one atlas and one draw call, even in a 20-player game.
    const cols = layout.per, rows = 8;
    const atlas = canvasTexture('quay-' + layout.count,cols*192,rows*96,(g,w,h)=>{
      g.textAlign='center'; g.textBaseline='middle'; g.font='bold 72px sans-serif';
      for(const f of layout.frames) {
        const x=f.slot*192, y=f.side*96;
        g.fillStyle='#122d32';g.fillRect(x,y,192,96);
        g.strokeStyle='#f9d592';g.lineWidth=4;g.strokeRect(x+6,y+6,180,84);
        g.fillStyle='#ffedba';g.fillText(String(f.index).padStart(2,'0'),x+96,y+52);
        for(const u of [23,169]) {g.beginPath();g.arc(x+u,y+48,5,0,Math.PI*2);g.fill();}
      }
    });
    const plates = [], texcoords = [];
    const tyres = batch(new T.TorusGeometry(.412,.125,6,16));
    const lamps = batch(new T.CylinderGeometry(.21,.155,.48,8),bulb);
    const halos = [];
    const bronze = '#ae7948', iron = '#193439';
    for(const f of layout.frames) {
      const yaw=Math.atan2(f.ix,f.iy);
      const i=f.index, dock=tiles[i]?.dock;
      const pos=(u,v,h)=>{const [x,z]=at(f,u,v);return [x,h,z];};
      const kerb=layout.apo-layout.quay;
      const u0=f.slot===0 ? -5+kerb*Math.tan(Math.PI/8) : -5;
      const u1=f.slot===layout.per-1 ? 5-kerb*Math.tan(Math.PI/8) : 5;
      const length=u1-u0, mid=(u1+u0)/2;
      const stoneCount=Math.round(length/1.28);
      for(let j=0;j<stoneCount;j++){
        const u = u0 + (j+.5)*length/stoneCount;
        add(blocks,j%3?'#bfa887':'#d5c1a0',...pos(u,kerb-.12,.12),length/stoneCount-.036,.23,1,yaw);
      }
      add(blocks,'#493d36',...pos(mid,kerb+.4,-1.26),length,.33,.06,yaw);
      if(dock) {
        for(const side of [-1,1])for(const gap of [.8,13.3])halos.push(...pos(side*1.65,kerb+gap,1.01));
      } else {
        for (const [a,b] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
          plates.push(...pos(mid+(a-.5)*1.56,kerb+.436,-1.035+b*.78));
          texcoords.push((f.slot+.01+a*.98)/cols,1-(f.side+.99-b*.98)/rows);
        }
        for (const sign of [-1,1]) {
          const u=mid+sign*length*.32;
          add(tyres,'#283035',...pos(u,kerb+.55,-.84),1,1,1,yaw);
          add(blocks,bronze,...pos(u,kerb+.52,-.1),.07,.57,.08,yaw);
        }
      }
      // Cast-iron posts, brass collars and a four-sided tin hood.
      if(f.slot!==layout.per-1) {
        const origin=pos(4.6,kerb-.65,0);
        const post=(set,c,y,w,h,d=w)=>add(set,c,origin[0],y,origin[2],w,h,d,yaw);
        post(drums,iron,.3,.38,.6);
        post(drums,iron,1.9,.135,2.8);
        for(const y of [.21,.6,3.09])post(drums,bronze,y,.29,.085);
        post(drums,iron,3.22,.54,.12);
        post(lamps,'#ffedcc',3.51,1,1);
        halos.push(origin[0],3.51,origin[2]);
        post(hip,iron,3.88,.73,.31);
        post(bush,bronze,4.08,.075,.13);
      }
      // Bougainvillea at the arcade edge, behind the pawn lane.
      if (i%3!==0 || dock) {
        const u = i%2 ? -4.1 : 4.08, v=1.66;
        add(shadows,'#ffffff',...pos(u,v,.029),2.42,1,1.43,yaw);
        add(blocks,'#985036',...pos(u,v,.285),1.26,.55,.72,yaw);
        add(blocks,'#d99366',...pos(u,v,.53),1.39,.13,.81,yaw);
        add(blocks,'#472e28',...pos(u,v,.6),1.26,.055,.72,yaw);
        for(let n=0;n<7;n++) {
          const du=(hash(i,n,31)-.5)*1.18, dv=(hash(i,n,32)-.5)*.52;
          const h=.7+hash(i,n,33)*.31;
          add(bush,canopy[(i+n)%6],...pos(u+du,v+dv,h),.34,.33,.28,n);
          if(n%2 || !quality)continue;
          add(bush,i%2?'#ef517d':'#ffd048',...pos(u+du,v+dv+.14,h+.21),.18,.16,.17,n);
        }
      }
    }
    const boards = new T.BufferGeometry();
    boards.setAttribute('position',new T.Float32BufferAttribute(plates,3));
    boards.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2));
    group.add(new T.Mesh(boards,new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide})));
    // A single batch of depth-tested light halos. Size follows distance, and
    // an occluded bulb disappears behind the same walls as the physical lamp.
    const lights = new T.BufferGeometry();
    lights.setAttribute('position',new T.Float32BufferAttribute(halos,3));
    const glow = new T.ShaderMaterial({
      uniforms:{intensity:{value:0}, screenHeight:{value:1000}},
      transparent:true, depthWrite:false, blending:T.AdditiveBlending,
      vertexShader:`
        uniform float screenHeight;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          p.z+=.32;
          gl_Position=projectionMatrix*p;
          gl_PointSize=clamp(screenHeight*2.7/(-p.z),3.,180.);
        }`,
      fragmentShader:`
        uniform float intensity;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          float a=pow(max(1.-r,0.),3.)*.64+exp(-r*13.);
          gl_FragColor=vec4(1.,.57,.21,a*intensity);
        }`,
    });
    group.userData.glow=glow;
    group.add(new T.Points(lights,glow));
    assemble(shadows,false);
    assemble(windows,false);
    assemble(lamps,false);
    for (const set of [blocks,drums,balls,bush,hip,trunk,palms,tyres]) assemble(set);
    // Cached canvases and the shared street bulb belong to the host.
    group.userData.release=()=>{
      const geometries=new Set(), materials=new Set();
      group.traverse(obj=>{
        if(obj.isInstancedMesh)obj.dispose();
        if(obj.geometry)geometries.add(obj.geometry);
        if(obj.material && obj.material!==bulb)materials.add(obj.material);
      });
      geometries.forEach(geo=>geo.dispose());
      materials.forEach(material=>material.dispose());
    };
    return group;
  }

  globalThis.CityHarbourScenery = { lagoon, scenery };
})();
