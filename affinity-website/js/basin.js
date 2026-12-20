// World units are metres. Distance along the flight is negative world Z.
async function createBasin(canvas) {
  const T = THREE;
  const V = T.Vector3;
  const {sin,cos,PI,abs,pow,max,min} = Math;
  const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
  const loader = new T.TextureLoader();
  const [desert, clouds, rock, globe] = await Promise.all(
    ['basin','sky','rock','earth'].map(name=>loader.loadAsync('/assets/basin/'+name+'.jpg'))
  );
  desert.wrapS=clouds.wrapS=T.MirroredRepeatWrapping;
  const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:false});
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(44,.1,.12,700);
  camera.layers.enable(1);
  const mirror = new T.PerspectiveCamera();
  const reflection = new T.WebGLRenderTarget(1,1);
  const time = { value:0 };
  const mesh = (geo,mat,parent=scene)=>{
    const m=new T.Mesh(geo,mat);
    parent.add(m);
    return m;
  };
  const vertexShader = `
    varying vec3 P,N;
    void main(){
      P=(modelMatrix*vec4(position,1.)).xyz;
      N=normalize(mat3(modelMatrix)*normal);
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`;
  function shader(fragment,uniforms={}) {
    return new T.ShaderMaterial({vertexShader,side:T.DoubleSide,
      uniforms:{time,desert:{value:desert},sky:{value:clouds},...uniforms},
      fragmentShader:`
        varying vec3 P,N;
        uniform float time;
        uniform sampler2D desert,sky;
        const vec3 sunlight=vec3(.28,.34,-.89);
        `+fragment});
  }

  // The distant horizon stays at infinity. All near relief casts shadows.
  const dome=mesh(new T.SphereGeometry(500,48,24),shader(`
    void main(){
      vec3 d=normalize(P-cameraPosition);
      vec2 uv=vec2(.5,.53)+d.xy/max(.72,-d.z)*vec2(.665,1.18);
      vec3 a=texture2D(desert,vec2(uv.x,max(.534,uv.y))).rgb;
      vec3 plainColor=texture2D(desert,vec2(uv.x,.537+abs(uv.y-.534)*.31)).rgb;
      a=mix(plainColor,a,smoothstep(.525,.546,uv.y));
      vec3 b=texture2D(sky,uv).rgb;
      float edge=smoothstep(.45,.63,abs(uv.x-.5));
      vec3 skyColor=mix(a,b,edge*smoothstep(.55,.83,uv.y));
      skyColor=mix(skyColor,vec3(.82,.54,.59),smoothstep(.971,1.015,uv.y));
      skyColor=mix(skyColor,vec3(.55,.31,.41),smoothstep(1.12,1.93,uv.y));
      gl_FragColor=vec4(skyColor,1.);
    }`));
  dome.material.depthWrite=false;
  dome.renderOrder=-10;
  scene.fog=new T.FogExp2(0xffa786,.0044);
  const sun=new T.DirectionalLight(0xffe4bd,1.72);
  sun.position.set(65,78,-147);
  sun.target.position.set(0,0,-100);
  scene.add(sun,sun.target,new T.HemisphereLight(0xffe1ee,0xff8e69,1.06));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-98,right:98,top:108,bottom:-108,near:.5,far:270});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.normalBias=.055;
  sun.shadow.bias=-.00013;
  rock.wrapS=rock.wrapT=T.RepeatWrapping;
  rock.anisotropy=4;
  const sandstone=new T.MeshLambertMaterial({map:rock,side:T.DoubleSide,vertexColors:true});
  const channel=d=>4.2*sin((d-64)*.094)+1.8*sin(d*.165);
  // Layered sediment, weathered cap rock and the lower talus slope have
  // different frequencies. Generate continuous banks all the way to the plain.
  function ground(x,d){
    const r=abs(x-channel(d));
    const crag=sin(.87*d+.73*sin(2*d))+ .42*cos(2.6*d)+.21*sin(6*d+.35*x);
    const neck=smooth(39,78,d)*(1-smooth(123,153,d));
    const width= 6+(1-neck)*25+2*sin(d*.26)+crag;
    const rise=r-width;
    const mesa= (1+10*neck+3.2*sin(.11*d+x*.047)+1.5*sin(d*.32)+crag*.64)
      *smooth(50,109,d)*(1-smooth(134,167,d));
    const slope=.23*smooth(-3,5,rise)+.63*smooth(4,6.5,rise)+.14*smooth(6,10,rise);
    const base=smooth(40,59,d)*1.22-.72+smooth(12,32,abs(x))*1.1;
    const shore=.8*smooth(.32,.48,abs(x)/max(.3,d)-.12*sin(d*2.4)-.03*cos(x*9))*(1-smooth(2,8,d));
    const cut=1-.95*smooth(14,26,abs(x))*(1-smooth(140,155,d));
    const ridge=9*smooth(201,233,d)*(1-smooth(233,274,d))*(.79+.12*sin(.24*x)+.08*cos(.56*x)+.06*sin(d*.38));

    return shore+base+ridge+max(0,mesa)*slope*cut + (.16+neck*.37)*sin(.39*x+.2*d)*cos(.46*d)
      +.053*sin(x*2.3+d)*sin(d*3.1)+.024*sin(x*9.2-d*3);
  }
  function range(side){
    const cols=124,rows=520,geo=new T.PlaneGeometry(1,1,cols,rows);
    const {position,uv}=geo.attributes;
    const tint=[];
    for(let j=0;j<=rows;j++){
      const d=-6+j*221/rows+max(0,j-477)**2*.115;
      let length=0,prev;
      for(let i=0;i<=cols;i++){
        const x=side*(i*.235+max(0,i-94)**2*(.053+.14*smooth(150,209,d)));
        const y=ground(x,d),k=j*(cols+1)+i;
        const wash=.75+.13*smooth(.4,5,y)+.065*sin(4*y+.13*d)+.04*sin(15*y);
        const px=x+side*.18*sin(6*y+.4*d)*smooth(1,5,y);
        position.setXYZ(k,px,y,-d);
        if(i)length+=Math.hypot(y-prev,.235);
        prev=y;
        uv.setXY(k,d/10,(abs(x)*.73+y*.88+length*.16)/9);
        tint.push(wash, wash*.89, wash*.95);
      }
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(tint,3));
    geo.computeVertexNormals();
    if(side>0) {
      const index=geo.index.array;
      for(let k=0;k<index.length;k+=3)[index[k],index[k+1]]=[index[k+1],index[k]];
      geo.computeVertexNormals();
    }
    const land=mesh(geo,sandstone);
    land.receiveShadow=land.castShadow=true;
  }
  range(1); range(-1);
  let seed=247;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const stone=new T.IcosahedronGeometry(1,1);
  const corners=stone.attributes.position;
  for(let i=0;i<corners.count;i++){
    const a=corners.getX(i),b=corners.getY(i),c=corners.getZ(i);
    const k=1+.14*sin(12*a+6*c)*cos(9*b);
    corners.setXYZ(i,a*k,b*k,c*k);
  }
  stone.computeVertexNormals();
  const rocks=new T.InstancedMesh(stone,new T.MeshLambertMaterial({map:rock,side:T.DoubleSide}),2400);
  const dummy=new T.Object3D();
  for(let i=0;i<rocks.count;i++){
    const near=i<550;
    const d=near?1.5+rand()*4.8:8+rand()*182;
    const x=near?(i%2?1:-1)*d*(.44+rand()*.31): (rand()-.5)*64;
    const y=ground(x,d);
    const size=(.04+pow(rand(),5)*.85)*(near?.061:y>1?1.28:.32);
    dummy.position.set(x,y,-d);
    dummy.scale.set(size,size*(.34+rand()*.65),size*.86);
    dummy.rotation.set(rand()*.4,rand()*6,.2*rand());
    dummy.updateMatrix();
    rocks.setMatrixAt(i,dummy.matrix);
    rocks.setColorAt(i,near?new T.Color(1.3,1.85,2.22):new T.Color().setScalar(.65+rand()*.65));
  }
  rocks.castShadow=rocks.receiveShadow=true;
  scene.add(rocks);

  // Candy red metal, environment reflections and a tight clearcoat sun lobe.
  const lacquer=shader(`
    void main(){
      if(cameraPosition.y<0. && P.y<0.) discard;
      vec3 v=normalize(cameraPosition-P), n=normalize(N);
      vec3 r=reflect(-v,n);
      float f=pow(1.-abs(dot(v,n)),3.);
      float u=.5+atan(r.x,-r.z)/6.283185;
      vec2 uv=vec2(u*4.,clamp(.53+r.y*.69,.015,.99));
      vec3 env=texture2D(desert,uv).rgb;
      float rim=smoothstep(-.025,.04,r.y);
      float band=smoothstep(.06,.42,abs(r.y));
      float light=.54+.46*dot(n,normalize(sunlight));
      vec3 col=vec3(.23,.012,.004)*light + pow(env,vec3(2.2))*vec3(.81,.105,.038)*(.46+.5*rim+.19*band);
      col+=vec3(.075,.004,.0)*band;
      col+=f*vec3(.72,.39,.29);
      float spec=max(0.,dot(r,normalize(sunlight)));
      float strip=max(0.,dot(r,normalize(vec3(-.7,.65,.32))));
      col+=vec3(1.,.85,.6)*(pow(spec,360.)*3.+pow(spec,35.)*.55+pow(strip,540.)*2.+pow(strip,46.)*.33);
      float catchLight=max(0.,dot(r,normalize(vec3(.32,.82,.42))));
      col+=vec3(1.,.87,.71)*(pow(catchLight,300.)*2.4+pow(catchLight,26.)*.37);
      vec2 delta=vec2(r.x-.57,r.y-.53);
      float shine=max(0.,dot(r,normalize(vec3(.57,.53,.63))));
      float flare=exp(-13.*length(delta))*exp(-140.*min(abs(delta.x),abs(delta.y)))*step(.0,r.z);
      col+=vec3(1.,.92,.72)*(2.8*pow(shine,720.)+.44*pow(shine,46.)+flare);
      float bounce=pow(max(0.,dot(r,normalize(vec3(.32,-.27,-.65)))),6.);
      col+=vec3(.62,.081,.014)*bounce;
      col+=vec3(.22,.035,.012)*smoothstep(.06,.35,-r.y);
      col+=vec3(.18,.025,.006)*smoothstep(.3,.68,env.g);
      gl_FragColor=vec4(col,1.);
    }`);
  class Trefoil extends T.Curve {
    getPoint(t,out=new V()){
      const a=PI*2*t;
      return out.set(1.155*(sin(a)+2*sin(2*a)),2*cos(2*a)-cos(a)-.5,.83*sin(3*a));
    }
  }
  const knot=mesh(new T.TubeGeometry(new Trefoil(),320,.564,64,true),lacquer);
  knot.scale.setScalar(1.21);
  // Small diffraction blooms track the specular points on the actual tube.
  const flareMap=document.createElement('canvas');
  flareMap.width=flareMap.height=128;
  const pen=flareMap.getContext('2d');
  pen.translate(64,64);
  const glow=pen.createRadialGradient(0,0,0,0,0,63);
  glow.addColorStop(0,'white');
  glow.addColorStop(.085,'#ffefcbda');
  glow.addColorStop(.31,'#ff9c5244');
  glow.addColorStop(1,'#ff702000');
  pen.fillStyle=glow;
  pen.fillRect(-64,-64,128,128);
  for(let i=0;i<3;i++){
    pen.rotate(Math.PI/3);
    pen.fillStyle='#fff7da';
    pen.beginPath();
    pen.moveTo(-59,0);pen.lineTo(0,-1.85);pen.lineTo(59,0);pen.lineTo(0,1.85);
    pen.fill();
  }
  const sparkle=new T.CanvasTexture(flareMap);
  const flares=[.06,.35,.66,.88].map((u,i)=>{
    const glint=new T.Sprite(new T.SpriteMaterial({map:sparkle,blending:T.AdditiveBlending,
      transparent:true,depthWrite:false,rotation:.29}));
    glint.scale.setScalar([1.09,.82,1.35,.74][i]);
    knot.add(glint);
    return {u,glint};
  });
  const tubePoints=knot.geometry.attributes.position;
  const tubeNormals=knot.geometry.attributes.normal;
  const eye=new V(),half=new V(),normal=new V(),sample=new V();
  const light=new V(.48,.58,-.36).normalize();
  function highlights(seconds){
    knot.updateMatrixWorld();
    eye.copy(camera.position).sub(knot.position).normalize();
    half.copy(light).add(eye).normalize();
    for(const {u,glint} of flares){
      let score=-2;
      for(let j=Math.round(320*u)-22;j<Math.round(320*u)+22;j+=2){
        for(let k=0;k<64;k+=2){
          const idx=((320+j)%320)*65+k;
          normal.fromBufferAttribute(tubeNormals,idx).applyQuaternion(knot.quaternion);
          const fit=normal.dot(half);
          if(fit<=score||normal.dot(eye)<.22)continue;
          score=fit;
          sample.fromBufferAttribute(tubePoints,idx);
          glint.position.copy(sample);
        }
      }
      glint.material.opacity=(.72+.24*sin(seconds*1.5+u*16))*smooth(.86,.99,score);
    }
  }

  const water=mesh(new T.PlaneGeometry(170,120),shader(`
    uniform sampler2D mirror;
    uniform vec2 viewport;
    float hash(vec2 p){return fract(sin(dot(mod(p,256.),vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec2 uv=gl_FragCoord.xy/viewport;
      vec2 p=P.xz;
      vec3 v=normalize(cameraPosition-P);
      float calm=smoothstep(.01,.23,v.y);
      float waves=(noise(p*vec2(2.,16.)+time*.37)-.5)*.75+
        (noise(p*vec2(7.,57.)-time*.64)-.5)*.34+.16*sin(31.*p.y+2.*p.x+time);
      vec2 shift=vec2(waves*.014,(waves+noise(p*vec2(3.,26.)+.4*time)-.5)*.021)*(.16+.84*calm);
      vec3 c=texture2D(mirror,vec2(uv.x,1.-uv.y)+shift).rgb;
      vec3 tint=mix(vec3(1.,.55,.41),vec3(.51,.092,.05),calm);
      c=mix(c*vec3(1.,.88,.79),tint,.13+.32*calm);
      float glint=dot(reflect(-v,normalize(vec3(.08*waves,1.,.21*waves))),normalize(sunlight));
      c+=vec3(1.,.77,.49)*pow(max(0.,glint),920.)*.66;
      float ripple=sin(96.*p.y+noise(p*vec2(4.,12.)+.48*time)*6.+time);
      c+=vec3(1.,.6,.4)*(.024*ripple+.042*waves)*calm;
      c*=1.-.32*smoothstep(.25,.69,v.y);
      gl_FragColor=vec4(c,1.);
    }`,{mirror:{value:reflection.texture},viewport:{value:new T.Vector2()}}));
  water.rotation.x=-PI/2;
  water.position.z=-30;
  // One central strip fans out toward three destinations.
  function ribbon(branch) {
    const start=branch?104:52;
    const geo=new T.PlaneGeometry(1,1,1,340);
    const pos=geo.attributes.position;
    for(let j=0;j<=340;j++){
      const d=start+(183-start)*j/340;
      const split=smooth(104,170,d);
      const x=channel(d)*(1-split)+branch*11*split;
      const roll=sin(d*.26)*1.25;
      for(let i=0;i<2;i++){
        const offset=(i-.5)*(branch?.53:1.1);
        pos.setXYZ(2*j+i,x+cos(roll)*offset,(2.55+sin(d*.2)*1.04+sin(roll)*offset)*smooth(52,62,d),-d);
      }
    }
    geo.computeVertexNormals();
    const strip=mesh(geo,lacquer);
    strip.castShadow=true;
    // Reflections in the lake are limited to the visible basin.
    strip.layers.set(1);
  }
  [-1,0,1].forEach(ribbon);
  const plain=new T.Group();
  scene.add(plain);
  plain.position.z=-187;
  const basic=color=>new T.MeshStandardMaterial({color,roughness:.68});
  function box(x,y,z,w,h,d,color,parent=plain){
    const m=mesh(new T.BoxGeometry(w,h,d),basic(color),parent);
    m.position.set(x,y,z);
    m.castShadow=m.receiveShadow=true;
    return m;
  }
  for(const x of [-11,0,11]){
    const base=mesh(new T.CylinderGeometry(4.2,4.6,1.4,72),new T.MeshStandardMaterial({map:rock}),plain);
    base.position.set(x,.85,0);
    base.receiveShadow=true;
  }
  const earth=mesh(new T.SphereGeometry(3.6,96,64),new T.MeshPhongMaterial({map:globe,emissiveMap:globe,emissive:0x888888,shininess:14}),plain);
  earth.position.set(0,5.8,0);
  earth.rotation.z=.18;
  const symbol=mesh(knot.geometry,lacquer,plain);
  symbol.position.set(-11,5.5,0);
  const room=new T.Group();
  plain.add(room);
  room.position.set(11,1.56,0);
  room.rotation.y=-.28;
  box(0,.1,0,7,.2,5,0xae6841,room);
  box(0,2.5,-2.4,7,5,.18,0xfbe8ce,room);
  box(-3.4,2.5,0,.18,5,5,0xe4c49c,room);
  box(0,.65,-1,4,.85,1.65,0xe6cda7,room);
  box(0,1.29,-1.7,4,1.1,.36,0xf1dabf,room);
  for(const x of [-1.85,1.85])box(x,1,-1,.32,.85,1.6,0xf2dfba,room);
  for(const x of [-1.12,0,1.12])box(x,1.45,-1.32,1.05,.8,.28,x?0xe9dbce:0x847738,room).rotation.x=-.18;
  box(0,.24,1,4.8,.06,2.6,0xd7b88a,room);
  box(0,.85,1,2.2,.16,1.15,0x96522c,room);
  for(const x of [-.9,.9])box(x,.55,1,.1,.66,.9,0x502a1b,room);
  box(-.6,3.35,-2.23,2.8,1.65,.1,0x63381d,room);
  box(-.6,3.35,-2.15,2.65,1.51,.08,0xcd8765,room);
  for(let i=0;i<5;i++)box(2.6,.35+i*.85,-2,1.35,.09,.58,0x793f26,room);
  for(let i=0;i<18;i++)box(2.1+i%5*.21,.65+Math.floor(i/5)*.85,-2,.18,.56,.34,rand()>.55?0xc98d56:0x647056,room);

  // Recessed window trim, a suspended pendant and an indoor tree.
  const wood=0x532b1c;
  for(const x of [-2.2,-.93,.34])box(x,3.36,-2.08,.06,1.51,.05,wood,room);
  box(-.93,3.35,-2.11,2.45,1.42,.06,0xffd9aa,room);
  box(-.93,3.31,-2.04,2.56,.06,.09,wood,room);
  box(.45,4.53,-.42,.035,1,.035,wood,room);
  mesh(new T.CylinderGeometry(.33,.64,.48,36),basic(0x502719),room).position.set(.45,3.94,-.42);
  mesh(new T.CylinderGeometry(.38,.27,.63,18),basic(0xd3976c),room).position.set(-2.66,.5,-.44);
  box(-2.66,1.4,-.44,.07,1.85,.07,wood,room);
  for(let i=0;i<18;i++){
    const leaf=mesh(stone,basic(i%2?0x6a762e:0x395022),room);
    leaf.position.set(-2.66+rand()*.77-.38,1.63+rand(),-.85+rand()*.83);
    leaf.scale.set(.32,.135,.21);
    leaf.rotation.z=rand()-.5;
  }

  // Diffuse contact shadows remain attached as the three plinths rise.
  for (const x of [-11,0,11]) {
    const contact=mesh(new T.PlaneGeometry(8.3,8.3),shader(`
      void main(){
        float d=length(P.xz-vec2(${x.toFixed(1)},-187.));
        gl_FragColor=vec4(.14,.018,.008,.72*(1.-smoothstep(.6,4.1,d)));
      }`),plain);
    contact.material.transparent=true;
    contact.material.depthWrite=false;
    contact.rotation.x=-PI/2;
    contact.position.set(x,1.56,0);
  }
  // Survey returns trace the open side of the room.
  const returns=[];
  for(let i=0;i<31;i++) for(let j=0;j<31;j++){
    returns.push(3.48,i*.16+.16,j*.16-2.4);
    if(i<11) returns.push(3.48-i*.16,5,j*.16-2.4);
  }
  const points=new T.BufferGeometry();
  points.setAttribute('position',new T.Float32BufferAttribute(returns,3));
  const scan=new T.Points(points,new T.PointsMaterial({
    color:0xffefce,transparent:true,size:.054,blending:T.AdditiveBlending,depthWrite:false
  }));
  room.add(scan);
  const clip=[new T.Plane(new V(0,1,0),-.006)];
  const route=new T.CatmullRomCurve3([
    [0,.86,0],[.08,.9,4],[.32,1,13],[.62,1.24,23],[.6,2.25,39],
    [-2,3.6,56],[.5,5.8,69],[4.3,8,80],[1,13,94],[-3,18,107],
    [-4,19,121],[.2,17,134],[2,13,145],[1,9,155],[0,7,162]
  ].map(([x,y,d])=>new V(x,y,-d)));
  const point=new V(),look=new V();
  let aspect=0,lastReflection=-1;
  function resize(w,h){
    aspect=w/h;
    const ratio=min(devicePixelRatio,1.8,Math.sqrt(3300000/(w*h)));
    renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false);
    reflection.setSize(Math.round(w*ratio*.72),Math.round(h*ratio*.72));
    water.material.uniforms.viewport.value.set(canvas.width,canvas.height);
    camera.aspect=aspect;
    lastReflection=-1;
  }
  function draw(p,seconds){
    time.value=seconds;
    const t=p*p*(3-2*p);
    route.getPoint(t,point);
    camera.position.copy(point);
    const d=-point.z;
    const exit=smooth(120,162,d);
    const fov=Math.max(.422, .276/min(1,aspect))*(1-exit)+max(.422,.684/aspect)*exit;
    camera.fov=2*Math.atan(fov)*180/PI;
    camera.updateProjectionMatrix();
    route.getPoint(min(1,t+.075),look);
    const slope=.023+.79*smooth(46,108,d)*(1-smooth(119,151,d))+.085*exit;
    camera.lookAt(point.x+(look.x-point.x)*smooth(30,68,d)*(1-exit),point.y-12*slope,point.z-12);
    dome.position.copy(point);
    knot.position.set(0,4.6+2.35*smooth(11,23,d)+.04*sin(seconds*.8),-22);
    knot.rotation.set(.21*smooth(2,22,d),.33*smooth(0,22,d)+.025*sin(seconds*.65),0);
    plain.position.y=-12*(1-smooth(100,124,d));
    if(d<24) highlights(seconds);
    symbol.rotation.y=.26*sin(seconds*.47);
    scan.material.opacity=.77+.19*sin(seconds*2);
    earth.rotation.y=-.76+.32*sin(seconds*.14);
    water.visible=d<57;
    if(water.visible && (p!==lastReflection || seconds-lastMirrorTime>.065)){
      mirror.copy(camera);
      mirror.layers.set(0);
      mirror.position.y=-point.y;
      mirror.lookAt(point.x+(look.x-point.x)*smooth(30,68,d),-point.y+12*slope,point.z-12);
      water.visible=false;
      renderer.clippingPlanes=clip;
      renderer.setRenderTarget(reflection);
      renderer.render(scene,mirror);
      renderer.setRenderTarget(null);
      renderer.clippingPlanes=[];
      water.visible=true;
      lastReflection=p;
      lastMirrorTime=seconds;
    }
    renderer.render(scene,camera);
  }
  let lastMirrorTime=-1;
  return {draw,resize,dispose(){
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
    sun.shadow.map?.dispose();
    [sparkle,rock,desert,clouds,globe,reflection,renderer].forEach(x=>x.dispose());
  }};
}
