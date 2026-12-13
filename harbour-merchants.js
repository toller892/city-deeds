/* All-local merchant figures. +Z is forward. Each rigid part is baked into one
   vertex-coloured mesh; a seat reuses its articulated model across new games. */
(() => {
  'use strict';
  const T = globalThis.THREE;
  if (!T) return;
  const pi = Math.PI, tau = pi*2;
  // Headwear, tailoring, complexion, hair, accent and personal details.
  const wardrobe = [
    ['captain','uniform',1,0,'#ed5741',''],
    ['boater','vest',2,1,'#ed833a','specs moustache'],
    ['hibiscus','kebaya',0,0,'#ff526c','earrings'],
    ['songkok','tunic',3,0,'#f8ae36','beard'],
    ['kerchief','apron',2,1,'#f45745','earrings'],
    ['bob','uniform',1,2,'#ffab64','specs'],
    ['flatcap','vest',2,3,'#ecac41','moustache'],
    ['hibiscus','kebaya',1,1,'#dc386b','specs earrings'],
    ['scarf','tunic',3,0,'#f4b449','brooch'],
    ['boater','apron',2,3,'#ee7a4c','beard'],
    ['flatcap','tunic',3,0,'#a6dcd0','specs'],
    ['bob','apron',0,1,'#fac54b','earrings'],
    ['scarf','kebaya',2,1,'#fc697e','specs'],
    ['kerchief','vest',3,0,'#188f94','moustache'],
    ['kerchief','uniform',1,2,'#e8454a',''],
    ['captain','vest',2,3,'#ffb13b','beard'],
    ['hibiscus','apron',1,0,'#fff7d2','earrings'],
    ['boater','kebaya',3,1,'#ffbb28','earrings'],
    ['songkok','vest',1,3,'#e89447','specs moustache'],
    ['flatcap','uniform',2,0,'#ee6143','beard']
  ];
  const tones=['#ffd0a2','#f5b480','#d88a54','#a65e3c'];
  const locks=['#291e25','#482921','#6d3728','#585055'];
  const gold='#ffcb53', ivory='#fff3d7', ink='#202132', leather='#513030';
  const material = new T.MeshStandardMaterial({vertexColors:true,roughness:.68,metalness:.025});
  const bead = new T.SphereGeometry(1,10,7);
  const oval = new T.SphereGeometry(1,18,12);
  const rim = new T.TorusGeometry(1,.085,6,24);
  const box = new T.BoxGeometry();
  const tube = new T.CylinderGeometry(1,1,1,24);
  const v = new T.Vector3(), transform = new T.Object3D(), normal = new T.Matrix3();
  const palette = new Map();
  function colour(key) {
    if (!palette.has(key)) palette.set(key,new T.Color(key));
    return palette.get(key);
  }
  // Revolved profiles give hats, cheeks and hems rounded edges even in close-up.
  function profile(rows,depth=1,segments=24) {
    const geo=new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(r,y)),segments);
    geo.scale(1,1,depth);
    return geo;
  }
  // Use one indexed buffer for all the details attached to the same joint.
  class Part {
    constructor() { this.p=[]; this.n=[]; this.rgb=[]; this.idx=[]; }
    add(geo,c,x,y,z,w=1,h=1,d=1,rx=0,ry=0,rz=0) {
      const {position,normal:src}=geo.attributes, start=this.p.length/3;
      transform.position.set(x,y,z);
      transform.scale.set(w,h,d);
      transform.rotation.set(rx,ry,rz,'YXZ');
      transform.updateMatrix();
      normal.getNormalMatrix(transform.matrix);
      const tint=colour(c);
      for(let i=0;i<position.count;i++) {
        v.fromBufferAttribute(position,i).applyMatrix4(transform.matrix);
        this.p.push(v.x,v.y,v.z);
        v.fromBufferAttribute(src,i).applyMatrix3(normal).normalize();
        this.n.push(v.x,v.y,v.z);
        const ao=.92+.08*v.y;
        this.rgb.push(tint.r*ao,tint.g*ao,tint.b*ao);
      }
      for(let i=0;i<geo.index.count;i++)this.idx.push(start+geo.index.getX(i));
    }
    ball(c,x,y,z,w,h=w,d=w,rx=0,ry=0,rz=0) {
      this.add(w>.28?oval:bead,c,x,y,z,w,h,d,rx,ry,rz);
    }
    band(c,x,y,z,w,h,d,rz=0) {
      this.add(tube,c,x,y,z,w,h,d,0,0,rz);
    }
    line(c,r,...points) {
      const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
      this.add(new T.TubeGeometry(path,Math.max(6,points.length*2),r,6,false),c,0,0,0);
    }
    finish(parent,name,x=0,y=0,z=0) {
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
      geo.setIndex(this.idx);
      const mesh=new T.Mesh(geo,material);
      mesh.name=name;
      mesh.position.set(x,y,z);
      mesh.castShadow=mesh.receiveShadow=true;
      parent.add(mesh);
      return mesh;
    }
  }
  const headShape=profile([[0,-.465],[.23,-.45],[.385,-.396],[.484,-.297],[.53,-.168],[.544,.02],[.536,.155],[.49,.287],[.385,.391],[.215,.461],[0,.487]],.935,32);
  const coatShape=profile([[0,0],[.296,0],[.339,.033],[.345,.097],[.31,.28],[.346,.49],[.33,.55],[.274,.598],[.16,.627],[0,.635]],.77);
  const skirtShape=profile([[0,0],[.357,0],[.385,.035],[.382,.084],[.311,.435],[0,.455]],.78);
  const hatCrown=profile([[0,0],[.5,.005],[.557,.039],[.564,.132],[.525,.188],[.439,.221],[.234,.232],[0,.235]],.97);
  const brim=profile([[0,-.026],[.53,-.029],[.666,-.02],[.689,.008],[.679,.025],[.41,.054],[0,.055]],.97);
  const shoe=profile([[0,0],[.128,0],[.15,.022],[.151,.078],[.144,.12],[.118,.16],[0,.18]],1.48,16);
  const cap=profile([[0,0],[.5,0],[.548,.031],[.55,.093],[.487,.167],[.38,.217],[.175,.266],[0,.266]],.98);
  const scarf=profile([[0,0],[.397,0],[.476,.08],[.447,.145],[.23,.212],[0,.232]],.87);

  function flower(part,x,y,z,c,size) {
    for(let i=0;i<5;i++){
      const a=i*tau/5;
      part.ball(c,x+size*.53*Math.sin(a),y+size*.53*Math.cos(a),z,
        size*.42,size*.58,size*.29,0,0,-a);
    }
    part.ball(gold,x,y,z+size*.26,size*.29);
  }

  function hairAndHat(h,hat,hair,cloth,light,accent) {
    // Hair at the nape, temples and side-swept fringe.
    h.ball(hair,0,.039,-.109,.573,.498,.465);
    const hatOn=['boater','captain','kerchief','songkok','flatcap'].includes(hat);
    h.ball(hair,0,hatOn ? .257 : .324,-.005,.545,hatOn ? .196 : .273,.509);
    for(const s of [-1,1]){
      h.ball(hair,s*.469,.139,.13,.111,.23,.189,-.25,0,s*.205);
      h.ball(hair,s*.388,.289,.274,.132,.189,.127,0,0,s*.53);
    }
    h.ball(hair,-.114,hatOn ? .31 : .337,.406,.342,.115,.119,-.05,.12,.319);
    h.ball(hair,.26,.335,.357,.224,.095,.112,.04,.49,-.48);
    if (hat==='captain') {
      h.add(hatCrown,ivory,0,.409,0,1.118,1.02,1.04,-.06);
      h.add(hatCrown,ink,0,.34,.002,1.014,.59,1.01);
      h.ball(ink,0,.344,.418,.466,.055,.289,.095);
      h.line(gold,.016,[-.41,.39,.388],[-.23,.376,.497],[0,.365,.54],[.23,.376,.497],[.41,.39,.388]);
      h.ball('#14334a',0,.483,.558,.114,.114,.025);
      h.add(rim,gold,0,.483,.578,.108,.108,.11);
      // Little brass anchor.
      h.add(rim,gold,0,.526,.592,.019,.019,.025);
      h.add(box,gold,0,.485,.593,.018,.092,.012);
      h.add(box,gold,0,.503,.593,.071,.014,.012);
      h.line(gold,.009,[-.058,.467,.594],[-.035,.445,.595],[0,.428,.595],[.035,.445,.595],[.058,.467,.594]);
    } else if(hat==='boater') {
      h.add(brim,'#e5ad58',0,.364,.013,1.025,1,1.04,.008,0,.055);
      h.add(hatCrown,'#ffcf79',0,.404,0,.942,1.24,.937,0,0,.055);
      h.band(cloth,0,.469,0,.541,.111,.526,.055);
      h.band(accent,0,.498,0,.546,.019,.535,.055);
    } else if(hat==='songkok'){
      h.add(hatCrown,'#212638',0,.315,-.015,1.006,1.51,.962,0,0,-.067);
      h.band('#383344',0,.38,0,.56,.064,.52,-.067);
      h.add(box,gold,.298,.43,.448,.074,.074,.02,0,.4,.78);
    } else if(hat==='flatcap'){
      h.ball(leather,0,.291,.405,.434,.051,.266,.167);
      h.add(cap,cloth,-.016,.273,.019,1.133,1.185,1.14,.099,0,.045);
      h.ball(accent,-.024,.59,-.04,.061,.035,.061);
      h.add(box,light,.308,.38,.494,.092,.092,.021,0,.39,.58);
    } else if(hat==='scarf'){
      h.ball(cloth,0,.076,-.15,.638,.592,.584);
      for (const s of [-1,1]) {
        h.ball(cloth,s*.503,-.076,.13,.126,.493,.259,0,0,s*.05);
        h.ball(cloth,s*.283,.345,.334,.366,.175,.196,.03,s*.47,-s*.443);
      }
      h.add(scarf,cloth,0,-.59,-.012,1,1.05,1.03);
      h.line(light,.024,[-.46,-.295,.247],[-.316,-.487,.315],[.03,-.527,.38],[.416,-.385,.288]);
      flower(h,.39,-.42,.34,accent,.105);
    } else if(hat==='kerchief'){
      h.add(cap,cloth,0,.296,-.012,1.07,1.073,1.056,-.05);
      h.band(accent,0,.318,0,.58,.134,.563);
      h.band(ivory,0,.318,0,.587,.023,.571);
      h.ball(accent,-.54,.285,.084,.109);
      h.ball(accent,-.663,.35,.049,.145,.062,.065,0,0,.5);
      h.ball(accent,-.61,.147,.029,.076,.18,.076,0,0,-.41);
    } else {
      if (hat==='hibiscus') {
        h.ball(hair,-.096,.46,-.358,.336,.295,.295);
        h.ball(hair,-.095,.523,-.402,.286,.259,.26);
        h.line(gold,.024,[-.397,.611,-.301],[-.124,.454,-.138],[.218,.677,-.178]);
        h.ball(gold,.218,.677,-.178,.05);
        h.ball('#4d8c4d',.5,.451,.318,.054,.126,.034,0,0,-.62);
        flower(h,.421,.339,.367,accent,.164);
        flower(h,.522,.21,.258,ivory,.093);
      } else {
        for (const s of [-1,1]) h.ball(hair,s*.462,-.037,-.059,.163,.421,.326,0,0,s*.16);
        h.ball(hair,0,-.084,-.285,.534,.41,.352);
        h.line(accent,.039,[-.544,.21,.172],[-.394,.486,.184],[0,.58,.182],[.417,.478,.15],[.55,.165,.13]);
        flower(h,-.474,.291,.305,accent,.115);
      }
    }
  }

  function portrait(parent,look) {
    const {skin,hair,accent,cloth,light,hat,details}=look;
    const h=new Part(), eyes=new Part();
    h.add(headShape,skin,0,0,0);
    const blush=colour(skin).clone().lerp(colour('#ec5743'),.39).getHex();
    for(const s of [-1,1]){
      h.ball(skin,s*.528,-.093,-.004,.093,.132,.099);
      h.ball(blush,s*.562,-.089,.069,.043,.067,.026);
      if(details.includes('earrings'))h.ball(gold,s*.564,-.203,.064,.048,.063,.047);
      h.ball(blush,s*.326,-.176,.395,.088,.037,.018,0,s*.647);
      const x=s*.216;
      eyes.ball('#28191f',x,0,.459,.054,.087,.026,0,s*.375);
      eyes.ball('#69412d',x,-.038,.473,.034,.028,.012,0,s*.375);
      eyes.ball('#fff9e8',x-.011,.034,.485+s*.004,.017,.021,.009);
      h.line(hair,.019,[s*.139,.113,.492],[s*.218,.144,.465],[s*.304,.121,.426]);
      if(details.includes('specs')){
        h.add(rim,'#39262a',x,-.054,.489,.151,.143,.16,0,.345*s);
        h.line('#39262a',.014,[s*.36,-.04,.444],[s*.487,-.015,.279],[s*.547,-.023,.048]);
      }
    }
    if(details.includes('specs'))h.line('#39262a',.015,[-.074,-.037,.538],[0,-.019,.55],[.074,-.037,.538]);
    h.ball(skin,0,-.13,.498,.05,.041,.044);
    if(details.includes('beard'))h.ball(hair,0,-.353,.246,.311,.144,.17);
    if(details.includes('moustache')||details.includes('beard')){
      for(const s of [-1,1])h.ball(hair,s*.074,-.214,.475,.107,.042,.034,0,s*.12,-s*.29);
    } else {
      h.line('#87352c',.014,[-.089,-.236,.472],[-.047,-.261,.468],[0,-.268,.467],[.047,-.261,.468],[.089,-.236,.472]);
    }
    hairAndHat(h,hat,hair,cloth,light,accent);
    const head=h.finish(parent,'head',0,1.802,0);
    const gaze=eyes.finish(head,'eyes',0,-.059,0);
    return {head,gaze};
  }

  function costume(parent,look) {
    const {suit,cloth,light,accent,skin}=look;
    const top=new Part();
    const uniform=suit==='uniform', vest=suit==='vest', dress=suit==='kebaya';
    const edge=uniform||vest?gold:light;
    top.add(coatShape,cloth,0,.624,0);
    top.band(skin,0,1.284,0,.143,.235,.136);
    top.band(edge,0,.677,0,.364,.047,.285);
    top.band('#322633',0,.74,0,.358,.061,.277);
    top.add(box,gold,0,.74,.283,.114,.073,.018);
    if (dress||suit==='tunic') {
      top.add(skirtShape,dress?cloth:'#363149',0,.373,0);
      top.band(accent,0,.445,0,.404,.055,.316);
      for(let i=0;i<14;i++){
        const a=i*tau/14;
        top.add(box,edge,.376*Math.sin(a),.523,.294*Math.cos(a),.056,.056,.02,0,a,pi*.25);
      }
      for(const s of [-1,1]) {
        top.line(edge,.022,[.195*s,1.234,.125],[.111*s,1.116,.258],[0,1.021,.26],[.172*s,.771,.23]);
        flower(top,s*.199,.967,.212,accent,.068);
      }
    } else if(suit==='apron') {
      top.add(box,ivory,0,.936,.261,.384,.314,.042);
      for(const s of [-1,1])top.line(ivory,.035,[s*.151,1.075,.257],[s*.189,1.23,.132],[s*.172,1.235,-.144]);
      top.band(ivory,0,.816,0,.337,.075,.257);
      top.add(box,'#ac6746',0,.858,.286,.224,.087,.021);
      flower(top,0,1.003,.305,cloth,.071);
    } else {
      top.ball(ivory,0,1.159,.202,.155,.159,.063);
      for (const s of [-1,1]) {
        top.add(box,light,s*.126,1.133,.253,.081,.293,.02,0,0,-s*.559);
        top.ball(gold,s*.321,1.194,.004,.113,.054,.132);
        for(const y of [.845,.959])top.ball(edge,s*.099,y,.244,.029);
      }
      top.ball(accent,0,1.123,.28,.058);
      if(vest){
        for(const s of [-1,1])top.ball(accent,s*.073,1.127,.278,.074,.058,.03,0,0,s*.19);
        top.line(gold,.011,[.042,.903,.255],[.167,.844,.227],[.275,.92,.137]);
      }else{
        top.add(box,accent,0,1.041,.269,.08,.153,.025);
        top.add(box,ivory,.2,1.041,.226,.093,.046,.026,0,.55);
      }
    }
    top.band(uniform||vest?ivory:light,0,1.26,0,.217,.081,.191);
    if(!uniform&&!vest)top.ball(gold,0,1.14,.254,.047);
    return top.finish(parent,'jacket');
  }

  function limbs(parent,look,s) {
    const {suit,cloth,light,skin}=look;
    const sleeve=suit==='vest'?ivory:cloth;
    const a=new Part(), hand=new Part(), leg=new Part(), boot=new Part();
    a.ball(sleeve,0,-.105,0,.123,.182,.128);
    a.band(sleeve,0,-.19,0,.115,.151,.117);
    const upper=a.finish(parent,'sleeve',s*.355,1.124,0);
    hand.ball(sleeve,0,-.066,0,.11,.162,.112);
    hand.band(suit==='uniform'?gold:light,0,-.156,0,.108,.061,.11);
    hand.ball(skin,0,-.262,.008,.108,.133,.103);
    hand.ball(skin,-s*.065,-.237,.077,.052,.064,.051);
    const lower=hand.finish(upper,'cuff',0,-.246,0);
    const pants=suit==='vest'?'#5c3c33':'#26304a';
    leg.ball(pants,0,-.107,0,.141,.209,.138);
    const thigh=leg.finish(parent,'thigh',s*.163,.657,0);
    boot.band(pants,0,-.09,0,.122,.258,.126);
    boot.band(light,0,-.181,0,.126,.05,.132);
    boot.add(shoe,leather,0,-.366,.058);
    boot.band('#281d28',0,-.351,.059,.149,.051,.215);
    boot.add(box,'#be8b56',0,-.235,.205,.127,.031,.025);
    const shin=boot.finish(thigh,'boot',0,-.264,0);
    return {s,upper,lower,thigh,shin};
  }

  function create(index,colors) {
    const [hat,suit,tone,hue,accent,details]=wardrobe[index%wardrobe.length];
    const cloth=colour(colors.G).clone().lerp(colour(colors.T),.065).getHex();
    const look={hat,suit,accent,details,cloth,skin:tones[tone],hair:locks[hue],light:colors.T};
    const body=new T.Group();
    body.name='merchant';
    const jacket=costume(body,look);
    const {head,gaze}=portrait(jacket,look);
    const joints=[-1,1].map(side=>limbs(body,look,side));
    const phase=index*2.39996;
    // Positive X rotation sends a downward limb backwards. The two arms counter
    // the opposite legs. Keep the sole of the support foot close to the ground.
    function pose(time,step,moving,quiet,lookAt,action,progress) {
      const breath=quiet?0:Math.sin(time*2.7+phase);
      const stride=moving&&!quiet?Math.sin(step):0;
      const wave=action==='buy'||action==='upgrade'||action==='bonus';
      const sigh=action==='penalty'||action==='fee'||action==='bankruptcy';
      const weight=quiet||!action?0:Math.sin(pi*Math.min(1,progress));
      body.position.y=.013+(moving ? .046*stride*stride : 0);
      jacket.position.y=.013*breath;
      jacket.rotation.y=.14*stride;
      head.rotation.y=lookAt+.04*breath;
      head.rotation.z=.035*Math.sin(phase)+.033*stride+(wave ? .085*weight : 0);
      head.rotation.x=-.087+.024*breath+(sigh ? .43*weight : 0);
      const blink=(time+index*1.672)%(3.2+index%5*.31);
      gaze.scale.y=quiet?1:Math.min(1,.07+Math.abs(blink-.13)*14);
      for(const {s,upper,lower,thigh,shin} of joints){
        const swing=stride*s, lift=moving?Math.max(0,s*Math.cos(step)):0;
        thigh.rotation.x=-.64*swing-.26*lift;
        shin.rotation.x=.71*lift+.06;
        upper.rotation.x=.57*swing-.059;
        upper.rotation.z=s*(.145+.038*breath);
        lower.rotation.x=moving?-.56:-.206;
        if(wave&&s===1) {
          upper.rotation.z+=weight*1.49;
          upper.rotation.x-=weight*.39;
          lower.rotation.z=weight*(.89+.3*Math.sin(progress*9*pi));
        } else lower.rotation.z=0;
        upper.position.y=1.124+jacket.position.y;
      }
    }
    return {body,pose};
  }
  globalThis.CityHarbourMerchants={create};
})();
