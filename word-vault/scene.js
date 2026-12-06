/* The Word Vault: the 3D study, built with three.js (r128).
   Exposes window.VaultScene: init(canvas, labels, onPick), update(state), view(mode), open(), reset(). */
(function(){
"use strict";
const VS=window.VaultScene={ok:false,init(){return false},update(){},view(){},open(){return Promise.resolve()},reset(){}};
if(!window.THREE)return;
const T=window.THREE;
const KEYS=["lib","lab","clock","power","desk"];
const RC={lib:0xb8603f,lab:0x3fa395,clock:0xd39b3c,power:0x6d93dd,desk:0xc9a26a};
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
let R,scene,cam,canvas,labelsEl,onPick,W=1,H=1,last=0,t0=performance.now();
const pickables=[],O={},ray=new T.Raycaster(),ptr=new T.Vector2();
let mode="hub",yaw=0,yawMax=.1,hovered=null,tw=null,st={done:{},letters:{},lit:0,labels:{}};
const hubP=new T.Vector3(),hubT=new T.Vector3();
const cur={p:new T.Vector3(0,1.7,3),t:new T.Vector3(0,1.2,-3.6),ox:0,oy:0};
const anim={door:0,doorGoal:0,wheel:0,wheelGoal:0,lit:0,glow:0,glowGoal:0};
let vaultParts=null,bookSpecial=null,bulbs=[],bulbLight=null,liquids=[],exitLight=null,exitMat=null,pend=null,hands=null,paper=null,paperText=null,lampLight=null,lampMat=null;

// ---------- textures ----------
function rnd(seed){let s=seed%2147483647;if(s<=0)s+=2147483646;return()=>(s=s*16807%2147483647)/2147483647}
function cnv(w,h,draw,srgb=true){const c=document.createElement("canvas");c.width=w;c.height=h;draw(c.getContext("2d"),w,h);const t=new T.CanvasTexture(c);if(srgb)t.encoding=T.sRGBEncoding;t.anisotropy=4;return t}
function rep(t,x,y){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(x,y);return t}
function wood(base,joint,seed,planks){return cnv(512,512,(g,w,h)=>{const r=rnd(seed);g.fillStyle=base;g.fillRect(0,0,w,h);const ph=h/planks;
 for(let p=0;p<planks;p++){const y0=p*ph;g.fillStyle=`rgba(0,0,0,${r()*.22})`;g.fillRect(0,y0,w,ph);
  for(let i=0;i<46;i++){g.strokeStyle=`rgba(${r()<.55?"0,0,0":"255,225,190"},${.03+r()*.08})`;g.lineWidth=.5+r()*1.6;g.beginPath();const yy=y0+r()*ph,a=r()*6,f=.004+r()*.02;for(let x=0;x<=w;x+=8)g.lineTo(x,yy+Math.sin(x*f+a)*ph*.14);g.stroke()}
  g.fillStyle=joint;g.fillRect(0,y0,w,2);g.fillRect(r()*w,y0,2,ph)}})}
function plaster(base,seed){return cnv(512,512,(g,w,h)=>{const r=rnd(seed);g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<2600;i++){g.fillStyle=`rgba(${r()<.5?"0,0,0":"255,250,240"},${r()*.045})`;g.beginPath();g.arc(r()*w,r()*h,2+r()*34,0,7);g.fill()}})}
function brushed(base){return cnv(512,512,(g,w,h)=>{const r=rnd(9);g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<900;i++){g.strokeStyle=`rgba(${r()<.5?"0,0,0":"255,255,255"},${r()*.09})`;g.lineWidth=1;g.beginPath();const a=r()*7;g.arc(w/2,h/2,r()*w*.5,a,a+.6+r()*2.4);g.stroke()}})}
function face(){return cnv(512,512,(g)=>{g.fillStyle="#e8dfcb";g.beginPath();g.arc(256,256,252,0,7);g.fill();const r=rnd(3);for(let i=0;i<500;i++){g.fillStyle=`rgba(90,70,40,${r()*.05})`;g.beginPath();g.arc(r()*512,r()*512,2+r()*20,0,7);g.fill()}
 g.strokeStyle="#2a241c";g.lineWidth=5;g.beginPath();g.arc(256,256,238,0,7);g.stroke();g.lineWidth=2;g.beginPath();g.arc(256,256,196,0,7);g.stroke();
 const N=["XII","I","II","III","IIII","V","VI","VII","VIII","IX","X","XI"];g.fillStyle="#2a241c";g.font="600 46px Georgia,serif";g.textAlign="center";g.textBaseline="middle";
 N.forEach((n,i)=>{const a=i*Math.PI/6;g.save();g.translate(256+160*Math.sin(a),256-160*Math.cos(a));g.rotate(a);g.fillText(n,0,0);g.restore()});
 for(let i=0;i<60;i++){const a=i*Math.PI/30,o=i%5?226:232;g.lineWidth=i%5?2:5;g.beginPath();g.moveTo(256+206*Math.sin(a),256-206*Math.cos(a));g.lineTo(256+o*Math.sin(a),256-o*Math.cos(a));g.stroke()}})}
function plate(l){return cnv(128,128,(g)=>{const gr=g.createRadialGradient(54,48,6,64,64,64);gr.addColorStop(0,"#3a3127");gr.addColorStop(1,"#14110d");g.fillStyle=gr;g.fillRect(0,0,128,128);g.fillStyle="#f1dc9f";g.font="700 92px 'Barlow Condensed',Arial Narrow,Arial,sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(l,64,70)})}
function hazard(){return cnv(256,64,(g,w,h)=>{g.fillStyle="#d9b630";g.fillRect(0,0,w,h);g.fillStyle="#141414";for(let x=-64;x<w;x+=40){g.beginPath();g.moveTo(x,h);g.lineTo(x+20,h);g.lineTo(x+52,0);g.lineTo(x+32,0);g.fill()}})}
function gauge(){return cnv(256,256,(g)=>{g.fillStyle="#ece6d8";g.beginPath();g.arc(128,128,124,0,7);g.fill();g.strokeStyle="#222";g.lineWidth=3;for(let i=0;i<=10;i++){const a=-2.3+i*.46;g.beginPath();g.moveTo(128+96*Math.cos(a-1.57),128+96*Math.sin(a-1.57));g.lineTo(128+110*Math.cos(a-1.57),128+110*Math.sin(a-1.57));g.stroke()}g.fillStyle="#b32a1f";g.fillRect(150,40,0,0);g.font="600 26px Arial";g.fillStyle="#222";g.textAlign="center";g.fillText("VOLTS",128,180)})}
function rug(){return cnv(512,512,(g,w,h)=>{const r=rnd(5);g.fillStyle="#5a1f1a";g.fillRect(0,0,w,h);g.strokeStyle="#c2a36a";g.lineWidth=10;g.strokeRect(26,26,w-52,h-52);g.strokeStyle="#1f2a36";g.lineWidth=22;g.strokeRect(54,54,w-108,h-108);g.fillStyle="#7a3a26";for(let i=0;i<9;i++){g.beginPath();g.arc(w/2,h/2,190-i*20,0,7);g.strokeStyle=i%2?"#2a3542":"#8a4a2c";g.lineWidth=6;g.stroke()}for(let i=0;i<9000;i++){g.fillStyle=`rgba(${r()<.5?"0,0,0":"255,230,200"},${r()*.07})`;g.fillRect(r()*w,r()*h,2,2)}})}

// ---------- helpers ----------
const std=o=>new T.MeshStandardMaterial(o);
function mesh(geo,mat,parent,x=0,y=0,z=0,cast=true){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m}
const box=(w,h,d,mat,p,x,y,z,c)=>mesh(new T.BoxGeometry(w,h,d),mat,p,x,y,z,c);
function tag(group,k){group.traverse(o=>{if(o.isMesh){o.userData.k=k;pickables.push(o)}})}
function led(parent,x,y,z){const m=mesh(new T.SphereGeometry(.022,16,12),std({color:0x220806,emissive:0xff3b1f,emissiveIntensity:1.4,roughness:.3}),parent,x,y,z,false);return m}

function build(){
 scene=new T.Scene();scene.background=new T.Color(0x0b0a09);scene.fog=new T.Fog(0x0b0a09,9,24);
 // soft studio reflections for metal and glass
 const env=new T.Scene();env.add(new T.Mesh(new T.BoxGeometry(20,10,20),new T.MeshBasicMaterial({color:0x2a2622,side:T.BackSide})));
 const soft=(c,x,y,z,w,h,ry=0,rx=0)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.set(rx,ry,0);env.add(m)};
 soft(0xfff1dc,0,4.9,0,8,6,0,Math.PI/2);soft(0x9fb4c8,-9.9,2,0,6,4,Math.PI/2);soft(0xffd9a8,9.9,1.5,2,5,3,-Math.PI/2);soft(0x3a3530,0,-4.9,0,20,20,0,-Math.PI/2);
 const pm=new T.PMREMGenerator(R);scene.environment=pm.fromScene(env,.04).texture;pm.dispose();
 const M={
  floor:std({map:rep(wood("#4a3324","#1c120c",11,6),3,6),roughness:.5,envMapIntensity:.6}),
  wall:std({map:rep(plaster("#5b554d",4),2,1),roughness:.95,envMapIntensity:.3}),
  panel:std({map:rep(wood("#3a2618","#160d08",21,3),3,1),roughness:.55,envMapIntensity:.6}),
  dark:std({map:wood("#2e1d12","#120b06",31,8),roughness:.5,envMapIntensity:.7}),
  steel:std({color:0x8a9098,metalness:.92,roughness:.34,map:brushed("#a3a8af")}),
  gun:std({color:0x30343a,metalness:.85,roughness:.42}),
  brass:std({color:0xc9a35a,metalness:1,roughness:.26}),
  chrome:std({color:0xd8dce2,metalness:1,roughness:.12}),
  black:std({color:0x111111,roughness:.55}),
  paint:std({color:0x4e5964,metalness:.55,roughness:.5}),
  glass:std({color:0xdff3f7,roughness:.04,metalness:0,transparent:true,opacity:.2,depthWrite:false,envMapIntensity:1.6}),
  slate:std({color:0x1b1d1f,roughness:.35,metalness:.1})};
 // room shell (no front wall: the floor and walls run on into the dark)
 const room=new T.Group();scene.add(room);
 const floor=mesh(new T.PlaneGeometry(12,22),M.floor,room,0,0,7,false);floor.rotation.x=-Math.PI/2;
 const ceil=mesh(new T.PlaneGeometry(12,22),std({color:0x141210,roughness:1}),room,0,3.6,7,false);ceil.rotation.x=Math.PI/2;
 [-1,1].forEach(s=>{const w=mesh(new T.PlaneGeometry(22,3.6),M.wall,room,s*4.6,1.8,7,false);w.rotation.y=-s*Math.PI/2;box(.05,1,22,M.panel,room,s*4.57,.5,7,false);box(.08,.06,22,M.dark,room,s*4.55,1.02,7,false)});
 // back wall around a square opening for the vault
 const hole=1.1;
 mesh(new T.PlaneGeometry(4.6-hole,3.6),M.wall,room,-(hole+(4.6-hole)/2),1.8,-4,false);
 mesh(new T.PlaneGeometry(4.6-hole,3.6),M.wall,room,(hole+(4.6-hole)/2),1.8,-4,false);
 mesh(new T.PlaneGeometry(hole*2,3.6-(1.35+hole)),M.wall,room,0,(1.35+hole)+(3.6-1.35-hole)/2,-4,false);
 mesh(new T.PlaneGeometry(hole*2,1.35-hole),M.wall,room,0,(1.35-hole)/2,-4,false);
 [-1,1].forEach(s=>{box(4.6-1.25,1,.05,M.panel,room,s*(1.25+(4.6-1.25)/2),.5,-3.97,false);box(4.6-1.25,.06,.08,M.dark,room,s*(1.25+(4.6-1.25)/2),1.02,-3.95,false)});
 // the passage behind the vault, lit when it opens
 exitMat=new T.MeshBasicMaterial({color:0x000000,side:T.BackSide});
 const tun=mesh(new T.BoxGeometry(2.3,2.3,3),exitMat,room,0,1.35,-5.55,false);tun.receiveShadow=false;
 exitLight=new T.PointLight(0xfff0d8,0,9,2);exitLight.position.set(0,1.4,-4.6);room.add(exitLight);
 const rg=mesh(new T.PlaneGeometry(3.4,2.4),std({map:rug(),roughness:.95}),room,-.1,.006,-1.55,false);rg.rotation.x=-Math.PI/2;
 // lights
 scene.add(new T.HemisphereLight(0xb9c3cf,0x2a1f16,.35));
 const key=new T.SpotLight(0xffe3bd,2.4,16,.62,.55,1.4);key.position.set(.2,3.45,1.6);key.target.position.set(0,1.1,-3.8);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.0004;key.shadow.camera.near=.5;key.shadow.camera.far=14;scene.add(key,key.target);
 [[-2.45,2.2],[2.35,2.2]].forEach(([x])=>{const s=new T.SpotLight(0xffd6a0,1.3,7,.45,.7,1.5);s.position.set(x*.8,3.5,-1.6);s.target.position.set(x,1.2,-3.9);scene.add(s,s.target)});
 const pend=new T.PointLight(0xffc98a,.9,9,2);pend.position.set(0,2.75,-1.2);scene.add(pend);
 const shade=mesh(new T.CylinderGeometry(.08,.32,.24,32,1,true),std({color:0x1d1a17,metalness:.7,roughness:.4,side:T.DoubleSide}),room,0,2.95,-1.2,false);
 mesh(new T.SphereGeometry(.06,16,12),new T.MeshBasicMaterial({color:0xfff2d6}),room,0,2.86,-1.2,false);
 box(.01,.55,.01,M.black,room,0,3.33,-1.2,false);shade.receiveShadow=false;
 buildVault(M);buildShelf(M);buildClock(M);buildLab(M);buildPower(M);buildDesk(M);
}

function buildVault(M){
 const g=new T.Group();g.position.set(0,1.35,-3.93);scene.add(g);
 const sh=new T.Shape();sh.moveTo(-1.2,-1.2);sh.lineTo(1.2,-1.2);sh.lineTo(1.2,1.2);sh.lineTo(-1.2,1.2);sh.lineTo(-1.2,-1.2);
 const hp=new T.Path();hp.absarc(0,0,1.0,0,Math.PI*2,true);sh.holes.push(hp);
 const fr=mesh(new T.ExtrudeGeometry(sh,{depth:.12,bevelEnabled:true,bevelThickness:.02,bevelSize:.02,bevelSegments:2,curveSegments:64}),M.gun,g,0,0,-.06);
 for(let i=0;i<4;i++){const a=Math.PI/4+i*Math.PI/2;mesh(new T.CylinderGeometry(.035,.035,.03,20),M.chrome,g,1.08*Math.cos(a)*1.32/1.08,1.08*Math.sin(a)*1.32/1.08,.08).rotation.x=Math.PI/2}
 const ring=mesh(new T.TorusGeometry(1.02,.045,20,96),M.steel,g,0,0,.08);
 const pivot=new T.Group();pivot.position.set(-.99,0,0);g.add(pivot);
 const door=new T.Group();door.position.set(.99,0,0);pivot.add(door);
 const d=mesh(new T.CylinderGeometry(.97,.97,.2,96),M.steel,door,0,0,.06);d.rotation.x=Math.PI/2;
 mesh(new T.TorusGeometry(.8,.018,12,96),M.gun,door,0,0,.16);mesh(new T.TorusGeometry(.32,.012,12,64),M.gun,door,0,0,.16);
 for(let i=0;i<24;i++){const a=i/24*Math.PI*2;const b=mesh(new T.CylinderGeometry(.022,.022,.02,12),M.chrome,door,.89*Math.cos(a),.89*Math.sin(a),.165);b.rotation.x=Math.PI/2}
 [[-.99,.55],[-.99,-.55]].forEach(([x,y])=>{mesh(new T.CylinderGeometry(.05,.05,.24,24),M.chrome,g,x,y,.12)});
 const wheel=new T.Group();wheel.position.set(0,0,.17);door.add(wheel);
 mesh(new T.CylinderGeometry(.12,.12,.08,40),M.brass,wheel,0,0,.04).rotation.x=Math.PI/2;
 mesh(new T.TorusGeometry(.27,.022,14,64),M.chrome,wheel,0,0,.12);
 for(let i=0;i<4;i++){const a=Math.PI/4+i*Math.PI/2;const sp=mesh(new T.CylinderGeometry(.016,.016,.34,12),M.chrome,wheel,.17*Math.cos(a),.17*Math.sin(a),.11);sp.rotation.z=a-Math.PI/2;mesh(new T.SphereGeometry(.034,16,12),M.chrome,wheel,.36*Math.cos(a),.36*Math.sin(a),.11)}
 const ORDER=[0,2,4,1,3];// keys sit in a star pattern, so reading the door clockwise never spells the answer
 const slots=KEYS.map((k,i)=>{const a=Math.PI/2-ORDER[i]*Math.PI*2/KEYS.length,x=.56*Math.cos(a),y=.56*Math.sin(a);
  const rim=mesh(new T.TorusGeometry(.085,.016,12,48),std({color:0x8a7444,metalness:1,roughness:.3,emissive:0x000000}),door,x,y,.165);
  const hole=mesh(new T.CircleGeometry(.075,32),std({color:0x050505,roughness:.9}),door,x,y,.163,false);
  const kh=mesh(new T.CircleGeometry(.02,16),std({color:0x000000}),door,x,y+.012,.164,false);
  const pl=mesh(new T.CircleGeometry(.074,32),std({color:0xffffff,roughness:.4,metalness:.3}),door,x,y,.166,false);pl.visible=false;
  return{rim,hole,kh,pl,letter:""}});
 vaultParts={g,pivot,wheel,slots};
 O.vault={anchor:new T.Vector3(0,2.55,-3.8),view:{p:new T.Vector3(0,1.42,-.95),t:new T.Vector3(0,1.35,-3.9)}};
 tag(g,"vault");
}

function buildShelf(M){
 const g=new T.Group();g.position.set(-2.5,0,-3.77);scene.add(g);
 const Wd=1.44,Ht=2.32,D=.42;
 box(.05,Ht,D,M.dark,g,-Wd/2,Ht/2,0);box(.05,Ht,D,M.dark,g,Wd/2,Ht/2,0);box(Wd+.1,.06,D+.04,M.dark,g,0,Ht,0.01);box(Wd,.02,D,M.dark,g,0,Ht/2,-D/2+.01,false);
 box(Wd+.06,.12,D,M.dark,g,0,.06,0);
 const levels=[.12,.57,1.02,1.47,1.92];levels.slice(1).forEach(y=>box(Wd,.035,D-.02,M.dark,g,0,y-.0175,0));
 const r=rnd(42),pal=[0x5a1f1b,0x2c3a2e,0x1f2a3a,0x6b4a2b,0x3a2a20,0x7a6a4a,0x4b1e2e,0x23313b,0x6e5a36,0x2d2420];
 const items=[];levels.forEach((y,li)=>{let x=-Wd/2+.04;while(x<Wd/2-.06){const t=.028+r()*.04,h=.24+r()*.13,dd=.2+r()*.06;if(r()<.08){x+=.05+r()*.07;continue}if(li===3&&!bookSpecial&&x>.1){x+=t+.004;bookSpecial={x,y,t,h};x+=.06;continue}items.push({x:x+t/2,y:y+h/2,z:.07-(.26-dd)/2,t,h,dd,lean:r()<.06?(r()-.5)*.25:0,c:pal[Math.floor(r()*pal.length)]});x+=t+.003}});
 const im=new T.InstancedMesh(new T.BoxGeometry(1,1,1),std({roughness:.72,envMapIntensity:.5}),items.length);im.castShadow=im.receiveShadow=true;
 const o=new T.Object3D(),c=new T.Color();items.forEach((b,i)=>{o.position.set(b.x,b.y,b.z);o.rotation.set(0,0,b.lean);o.scale.set(b.t,b.h,b.dd);o.updateMatrix();im.setMatrixAt(i,o.matrix);c.setHex(b.c).offsetHSL(0,0,(r()-.5)*.06);im.setColorAt(i,c)});g.add(im);
 const sb=bookSpecial;const piv=new T.Group();piv.position.set(sb.x,sb.y,.17);g.add(piv);
 const bk=box(.05,.34,.24,std({color:0x3b1512,roughness:.5}),piv,0,.17,-.12);[.06,.28].forEach(y=>box(.052,.012,.242,M.brass,piv,0,y,-.12,false));
 bookSpecial=piv;
 led(g,0,Ht+.06,.2).name="led";
 O.lib={g,led:g.getObjectByName("led"),anchor:new T.Vector3(-2.5,2.6,-3.55),view:{p:new T.Vector3(-2.2,1.45,-1.15),t:new T.Vector3(-2.5,1.25,-3.75)}};
 tag(g,"lib");
}

function buildClock(M){
 const g=new T.Group();g.position.set(2.4,0,-3.75);scene.add(g);
 box(.64,.56,.42,M.dark,g,0,.28,0);box(.7,.05,.46,M.dark,g,0,.58,0);
 box(.46,1.12,.34,M.dark,g,0,1.16,0);
 box(.68,.68,.44,M.dark,g,0,2.06,0);box(.74,.07,.48,M.dark,g,0,2.43,0);
 const crown=mesh(new T.CylinderGeometry(.3,.3,.46,32,1,false,0,Math.PI),M.dark,g,0,2.46,0);crown.rotation.set(0,Math.PI/2,Math.PI/2);crown.scale.set(1,1,.45);
 mesh(new T.SphereGeometry(.04,16,12),M.brass,g,0,2.66,.0);
 const dial=mesh(new T.CircleGeometry(.25,64),std({map:face(),roughness:.6}),g,0,2.06,.222,false);
 mesh(new T.TorusGeometry(.255,.016,12,64),M.brass,g,0,2.06,.224);
 const hc=new T.Group();hc.position.set(0,2.06,.232);g.add(hc);
 const hh=new T.Group(),mh=new T.Group();hc.add(hh,mh);
 box(.022,.13,.006,M.black,hh,0,.055,0,false);box(.014,.2,.006,M.black,mh,0,.085,.006,false);mesh(new T.SphereGeometry(.014,12,8),M.brass,hc,0,0,.01);hands={hh,mh};
 mesh(new T.PlaneGeometry(.3,.78),M.glass,g,0,1.2,.172,false);box(.34,.03,.02,M.brass,g,0,1.6,.172,false);box(.34,.03,.02,M.brass,g,0,.8,.172,false);
 pend=new T.Group();pend.position.set(0,1.64,.07);g.add(pend);
 box(.01,.6,.01,M.brass,pend,0,-.3,0,false);const bob=mesh(new T.CylinderGeometry(.07,.07,.015,32),M.brass,pend,0,-.64,0,false);bob.rotation.x=Math.PI/2;
 const l=led(g,0,2.5,.24);
 O.clock={g,led:l,anchor:new T.Vector3(2.4,2.95,-3.6),view:{p:new T.Vector3(2.05,1.85,-1.35),t:new T.Vector3(2.4,1.7,-3.75)}};
 tag(g,"clock");
}

function lathe(pts,mat,p,x,y,z){return mesh(new T.LatheGeometry(pts.map(([a,b])=>new T.Vector2(a,b)),40),mat,p,x,y,z,false)}
function buildLab(M){
 const g=new T.Group();g.position.set(-1.6,0,-1.75);g.rotation.y=.32;scene.add(g);
 box(1.42,.05,.72,M.slate,g,0,.9,0);box(1.36,.1,.66,M.dark,g,0,.82,0);
 [[-.64,-.3],[.64,-.3],[-.64,.3],[.64,.3]].forEach(([x,z])=>mesh(new T.CylinderGeometry(.022,.022,.78,12),M.chrome,g,x,.39,z));
 box(1.3,.02,.6,M.dark,g,0,.22,0);
 const cols=[0x2d7fc4,0xc98a22,0x3e8f4e,0xa3262a,0x7a5bc0];
 const erl=[[0,0],[.085,0],[.09,.012],[.03,.16],[.028,.2],[.034,.21],[.034,.22],[0,.22]];
 const liq=[[0,.004],[.082,.004],[.06,.07],[0,.07]];
 [[-.45,.95,.05,0],[-.22,.95,-.12,1],[.05,.95,.12,2]].forEach(([x,y,z,i])=>{const m=std({color:cols[i],emissive:cols[i],emissiveIntensity:.25,roughness:.2,transparent:true,opacity:.85});liquids.push(m);lathe(liq,m,g,x,y-.02,z);lathe(erl,M.glass,g,x,y-.025,z)});
 // round flask on a ring stand
 mesh(new T.CylinderGeometry(.008,.008,.5,8),M.chrome,g,.42,1.17,-.18);box(.18,.015,.12,M.gun,g,.42,.93,-.18);mesh(new T.TorusGeometry(.07,.006,8,24),M.chrome,g,.36,1.1,-.18).rotation.x=Math.PI/2;
 mesh(new T.SphereGeometry(.085,24,16),M.glass,g,.36,1.17,-.18,false);mesh(new T.CylinderGeometry(.022,.022,.14,16,1,true),M.glass,g,.36,1.3,-.18,false);
 const lm=std({color:cols[3],emissive:cols[3],emissiveIntensity:.25,roughness:.2,transparent:true,opacity:.85});liquids.push(lm);
 mesh(new T.SphereGeometry(.078,24,12,0,Math.PI*2,Math.PI*.55,Math.PI*.45),lm,g,.36,1.17,-.18,false);
 // test-tube rack
 box(.34,.02,.08,M.dark,g,.36,1.04,.2);box(.34,.02,.08,M.dark,g,.36,.94,.2);[-.16,.16].forEach(x=>box(.02,.12,.08,M.dark,g,.36+x,.99,.2));
 for(let i=0;i<5;i++){const x=.24+i*.06;mesh(new T.CylinderGeometry(.013,.013,.18,12,1,true),M.glass,g,x,1.03,.2,false);const tm=std({color:cols[i],emissive:cols[i],emissiveIntensity:.25,roughness:.2});liquids.push(tm);mesh(new T.CylinderGeometry(.011,.011,.06+i*.012,12),tm,g,x,.97+(i*.006),.2,false)}
 box(.24,.02,.32,std({color:0xd9d0bc,roughness:.9}),g,-.4,.935,.2);box(.25,.022,.33,std({color:0x3b2a1e,roughness:.7}),g,-.4,.925,.2);
 const l=led(g,0,.93,.37);
 O.lab={g,led:l,anchor:new T.Vector3(-1.6,1.3,-1.6),view:{p:new T.Vector3(-1.05,1.75,.3),t:new T.Vector3(-1.6,.98,-1.75)}};
 tag(g,"lab");
}

function buildPower(M){
 const g=new T.Group();g.position.set(1.65,0,-1.85);g.rotation.y=-.34;scene.add(g);
 [[-.34,-.16],[.34,-.16],[-.34,.16],[.34,.16]].forEach(([x,z])=>box(.05,.3,.05,M.gun,g,x,.15,z));
 box(.84,1.12,.44,M.paint,g,0,.86,0);box(.74,.98,.02,std({color:0x58636e,metalness:.55,roughness:.45}),g,0,.84,.225);
 box(.02,.2,.03,M.chrome,g,.32,.84,.24);
 const bm=[];for(let i=0;i<4;i++){const x=-.255+i*.17;mesh(new T.CylinderGeometry(.034,.03,.05,20),M.chrome,g,x,1.2,.255).rotation.x=Math.PI/2;
  const m=std({color:0xe8e0c8,roughness:.12,transparent:true,opacity:.75,emissive:0xffa940,emissiveIntensity:0});bm.push(m);mesh(new T.SphereGeometry(.052,24,16),m,g,x,1.2,.31,false)}
 bulbs=bm;bulbLight=new T.PointLight(0xffb050,0,2.6,2);bulbLight.position.set(0,1.25,.55);g.add(bulbLight);
 const gm=mesh(new T.CircleGeometry(.1,48),std({map:gauge(),roughness:.5}),g,-.18,.86,.237,false);mesh(new T.TorusGeometry(.104,.012,10,48),M.chrome,g,-.18,.86,.238);
 const lev=new T.Group();lev.position.set(.16,.84,.25);g.add(lev);box(.1,.16,.04,M.gun,lev,0,0,0);const arm=mesh(new T.CylinderGeometry(.012,.012,.2,10),M.chrome,lev,0,.06,.07);arm.rotation.x=.9;mesh(new T.SphereGeometry(.03,16,12),std({color:0x9c2219,roughness:.35}),lev,0,.13,.15);
 const hz=mesh(new T.PlaneGeometry(.5,.08),std({map:hazard(),roughness:.6}),g,0,.48,.237,false);
 const path=new T.CatmullRomCurve3([new T.Vector3(.25,1.42,-.1),new T.Vector3(.3,2.4,-.25),new T.Vector3(.4,3.6,-.4)]);mesh(new T.TubeGeometry(path,24,.025,8),M.gun,g);
 box(.86,.04,.46,M.gun,g,0,1.44,0);
 const l=led(g,.33,1.34,.24);
 O.power={g,led:l,anchor:new T.Vector3(1.65,1.55,-1.75),view:{p:new T.Vector3(1.15,1.6,.35),t:new T.Vector3(1.65,1.05,-1.85)}};
 tag(g,"power");
}

function paperTex(text){return cnv(512,640,(g,w,h)=>{g.fillStyle="#efe7d4";g.fillRect(0,0,w,h);const r=rnd(77);for(let i=0;i<300;i++){g.fillStyle=`rgba(120,100,60,${r()*.04})`;g.beginPath();g.arc(r()*w,r()*h,2+r()*24,0,7);g.fill()}
 g.fillStyle="#2a231a";g.font="26px 'Special Elite','Courier New',monospace";const words=String(text||"").split(/\s+/).filter(Boolean),lines=[];let ln="";
 words.forEach(x=>{const t=ln?ln+" "+x:x;if(g.measureText(t).width>w-80&&ln){lines.push(ln);ln=x}else ln=t});if(ln)lines.push(ln);
 lines.slice(0,17).forEach((l,i)=>g.fillText(l,40,70+i*32))})}
function buildDesk(M){
 const g=new T.Group();g.position.set(-3.55,0,-2.3);g.rotation.y=.62;scene.add(g);
 const top=box(1.2,.05,.62,M.dark,g,0,.76,0);
 [[-.56,-.27],[.56,-.27],[-.56,.27],[.56,.27]].forEach(([x,z])=>box(.05,.74,.05,M.dark,g,x,.37,z));
 box(.36,.16,.56,M.dark,g,.4,.64,0);box(.12,.016,.012,M.brass,g,.4,.64,.285,false);
 box(1.1,.04,.02,M.dark,g,0,.7,-.28);
 // typewriter
 const tw=new T.Group();tw.position.set(-.08,.785,.04);g.add(tw);
 const body=std({color:0x15171a,metalness:.4,roughness:.35});
 box(.46,.07,.34,body,tw,0,.035,0);
 const slope=box(.44,.05,.2,body,tw,0,.1,-.02);slope.rotation.x=-.32;
 box(.44,.09,.1,body,tw,0,.13,-.14);
 const platen=mesh(new T.CylinderGeometry(.035,.035,.5,24),std({color:0x0c0c0c,roughness:.6}),tw,0,.2,-.16);platen.rotation.z=Math.PI/2;
 [-.26,.26].forEach(x=>{const k=mesh(new T.CylinderGeometry(.03,.03,.02,20),M.chrome,tw,x,.2,-.16);k.rotation.z=Math.PI/2});
 const lever=mesh(new T.CylinderGeometry(.006,.006,.12,8),M.chrome,tw,-.3,.22,-.12);lever.rotation.z=1.2;
 const keyMat=std({color:0xe9e2cf,roughness:.4}),rim=std({color:0x9aa0a6,metalness:1,roughness:.3});
 for(let row=0;row<3;row++)for(let c=0;c<9-row%2;c++){const x=-.17+c*.042+(row%2)*.021,z=.12-row*.045,y=.075+row*.016;
  mesh(new T.CylinderGeometry(.015,.015,.012,14),keyMat,tw,x,y+.006,z,false);mesh(new T.TorusGeometry(.015,.003,6,16),rim,tw,x,y+.012,z,false).rotation.x=Math.PI/2}
 box(.22,.012,.04,keyMat,tw,0,.07,.16,false);
 paper=new T.MeshStandardMaterial({map:paperTex(""),roughness:.9,side:T.DoubleSide});
 const sheet=mesh(new T.PlaneGeometry(.26,.32),paper,tw,0,.34,-.19,false);sheet.rotation.x=-.18;
 // banker's lamp
 const lamp=new T.Group();lamp.position.set(.38,.785,-.12);g.add(lamp);
 mesh(new T.CylinderGeometry(.07,.08,.02,24),M.brass,lamp,0,.01,0);mesh(new T.CylinderGeometry(.008,.008,.26,10),M.brass,lamp,0,.14,0);
 lampMat=std({color:0x1f5a35,metalness:.3,roughness:.25,emissive:0x0a2a14,emissiveIntensity:.4,side:T.DoubleSide});
 const shade=mesh(new T.CylinderGeometry(.075,.075,.26,24,1,true,0,Math.PI),lampMat,lamp,0,.29,.03,false);shade.rotation.set(0,0,Math.PI/2);[-.13,.13].forEach(x=>{const cap=mesh(new T.CircleGeometry(.075,24,0,Math.PI),lampMat,lamp,x,.29,.03,false);cap.rotation.y=Math.PI/2});
 lampLight=new T.PointLight(0xffd59a,.35,2.2,2);lampLight.position.set(0,.22,.05);lamp.add(lampLight);
 // ink pot and paper stack
 mesh(new T.CylinderGeometry(.03,.035,.05,16),std({color:0x101a2a,roughness:.1,metalness:.2}),g,.12,.81,-.18);
 for(let i=0;i<6;i++)box(.2,.004,.27,std({color:i%2?0xe8e0cc:0xdcd3bd,roughness:.95}),g,-.42+((i*37)%7-3)*.003,.787+i*.004,-.1,false);
 const l=led(g,-.5,.79,.29);
 O.desk={g,led:l,anchor:new T.Vector3(-3.55,1.45,-2.25),view:{p:new T.Vector3(-2.75,1.58,-1.1),t:new T.Vector3(-3.55,.92,-2.3)}};
 tag(g,"desk");
}

// ---------- camera ----------
function portrait(){return W/H<.95}
function layout(){
 W=innerWidth;H=innerHeight;R.setSize(W,H,false);cam.aspect=W/H;cam.fov=portrait()?60:46;cam.updateProjectionMatrix();
 const vf=cam.fov*Math.PI/180,hf=2*Math.atan(Math.tan(vf/2)*cam.aspect),d=4.25/Math.tan(hf/2),z=Math.min(3.9,Math.max(1.7,-3.7+d));
 hubP.set(-.6,1.62+(z-1.5)*.08,z);hubT.set(-.6,1.2,-3.7);yawMax=W/H<.8?.42:W/H<1.3?.22:.06;yaw=Math.max(-yawMax,Math.min(yawMax,yaw));
 if(!tw)goTo(mode,true);
}
function goal(m){
 if(m==="hub"){const dir=hubT.clone().sub(hubP).applyAxisAngle(new T.Vector3(0,1,0),yaw);return{p:hubP.clone(),t:hubP.clone().add(dir),ox:0,oy:0}}
 const v=O[m].view,p=v.p.clone(),t=v.t.clone();
 if(portrait()){p.sub(t).multiplyScalar(1.35).add(t);return{p,t,ox:0,oy:.27}}
 const pw=Math.min(560,W*.46)/W;p.sub(t).multiplyScalar(1+pw*.4).add(t);return{p,t,ox:pw/2,oy:0}
}
function goTo(m,now){const g=goal(m);if(now||reduce){cur.p.copy(g.p);cur.t.copy(g.t);cur.ox=g.ox;cur.oy=g.oy;tw=null;return}
 tw={k:0,d:1.15,p0:cur.p.clone(),t0:cur.t.clone(),ox0:cur.ox,oy0:cur.oy,g}}
const ease=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;

// ---------- input ----------
let down=null;
function hit(e){const r=canvas.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,cam);const h=ray.intersectObjects(pickables,false)[0];return h?h.object.userData.k:null}
function bindInput(){
 canvas.addEventListener("pointerdown",e=>{down={x:e.clientX,y:e.clientY,t:performance.now(),yaw}});
 addEventListener("pointermove",e=>{if(mode!=="hub")return;
  if(down){const dx=e.clientX-down.x;if(Math.abs(dx)>4){yaw=Math.max(-yawMax,Math.min(yawMax,down.yaw+dx*.004))}return}
  if(e.target!==canvas||e.pointerType!=="mouse"){setHover(null);return}const k=hit(e);setHover(k&&k!=="vault"?k:k==="vault"&&st.ready?"vault":null)});
 addEventListener("pointerup",e=>{const d=down;down=null;if(!d||mode!=="hub"||e.target!==canvas)return;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<8&&performance.now()-d.t<700){const k=hit(e);if(k&&onPick)onPick(k)}});
 addEventListener("pointercancel",()=>{down=null});
}
function setHover(k){if(hovered===k)return;hovered=k;canvas.style.cursor=k?"pointer":"";labelsEl.querySelectorAll(".tag3d").forEach(b=>b.classList.toggle("hot",b.dataset.k===k))}

// ---------- labels ----------
const v3=new T.Vector3();
function labels(){
 const show=mode==="hub"&&!tw;labelsEl.classList.toggle("off",!show);if(!show)return;
 const bar=document.querySelector(".bar"),hud=document.querySelector(".hud"),top=bar?bar.getBoundingClientRect().bottom+6:0,bot=hud?hud.getBoundingClientRect().top-4:H;
 labelsEl.querySelectorAll(".tag3d").forEach(b=>{const o=O[b.dataset.k];if(!o)return;v3.copy(o.anchor).project(cam);const bw=b.offsetWidth||120,bh=b.offsetHeight||50;let x=(v3.x+1)/2*W,y=(1-v3.y)/2*H;x=Math.min(W-6-bw/2,Math.max(6+bw/2,x));y=Math.max(top+bh,y);const vis=v3.z<1&&Math.abs(v3.x)<1.05&&Math.abs(v3.y)<1.05&&y<=bot;b.style.visibility=vis?"":"hidden";b.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`})
}

// ---------- frame ----------
function frame(now){
 requestAnimationFrame(frame);if(document.hidden)return;
 const t=(now-t0)/1000,dt=Math.min(.05,(now-last)/1000||0);last=now;
 if(tw){tw.k=Math.min(1,tw.k+dt/tw.d);const e=ease(tw.k),g=tw.g;cur.p.lerpVectors(tw.p0,g.p,e);cur.t.lerpVectors(tw.t0,g.t,e);cur.ox=tw.ox0+(g.ox-tw.ox0)*e;cur.oy=tw.oy0+(g.oy-tw.oy0)*e;if(tw.k>=1)tw=null}
 else if(mode==="hub"){const g=goal("hub");cur.p.lerp(g.p,.12);cur.t.lerp(g.t,.12)}
 cam.position.copy(cur.p);cam.lookAt(cur.t);
 if(cur.ox||cur.oy)cam.setViewOffset(W,H,cur.ox*W,cur.oy*H,W,H);else cam.clearViewOffset();
 const sm=k=>1-Math.pow(.001,dt*k);
 if(pend&&!reduce)pend.rotation.z=.11*Math.sin(t*Math.PI);
 if(hands){const d=new Date(),spin=st.done.clock&&!reduce?t*2:0;hands.mh.rotation.z=-(d.getMinutes()/60)*Math.PI*2-spin*3;hands.hh.rotation.z=-((d.getHours()%12)/12+d.getMinutes()/720)*Math.PI*2-spin*.25}
 anim.lit+=(st.lit-anim.lit)*sm(4);bulbs.forEach((m,i)=>{const on=Math.max(0,Math.min(1,anim.lit-i));m.emissiveIntensity=on*2.4;m.opacity=.75+on*.25});if(bulbLight)bulbLight.intensity=anim.lit*.35;
 if(lampLight){lampLight.intensity=st.done.desk?1.1:.35;lampMat.emissiveIntensity=st.done.desk?1.2:.4}
 liquids.forEach((m,i)=>{m.emissiveIntensity=(st.done.lab?.7:.22)+(st.done.lab&&!reduce?.15*Math.sin(t*3+i):0)});
 if(bookSpecial)bookSpecial.rotation.x+=((st.done.lib?-.42:0)-bookSpecial.rotation.x)*sm(3);
 KEYS.forEach(k=>{const o=O[k];if(o&&o.led){o.led.material.emissive.setHex(st.done[k]?0x3cff8a:0xff3b1f);o.led.material.emissiveIntensity=st.done[k]?1.6:1.1+(reduce?0:.4*Math.sin(t*4))}});
 if(vaultParts){anim.wheel+=(anim.wheelGoal-anim.wheel)*sm(1.6);vaultParts.wheel.rotation.z=-anim.wheel;anim.door+=(anim.doorGoal-anim.door)*sm(1.3);vaultParts.pivot.rotation.y=-anim.door;
  anim.glow+=(anim.glowGoal-anim.glow)*sm(1.2);exitLight.intensity=anim.glow*3.2;exitMat.color.setScalar(anim.glow*.95);
  vaultParts.slots.forEach((s,i)=>{if(st.ready&&!reduce&&anim.doorGoal===0){s.rim.material.emissiveIntensity=.9+.5*Math.sin(t*3+i)}})}
 R.render(scene,cam);labels();
}

// ---------- API ----------
VS.init=function(cv,lab,pick){
 try{canvas=cv;labelsEl=lab;onPick=pick;
  R=new T.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  R.setPixelRatio(Math.min(devicePixelRatio||1,1.75));R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.05;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
  cam=new T.PerspectiveCamera(46,1,.05,60);build();
  labelsEl.innerHTML=KEYS.concat("vault").map(k=>`<button class="tag3d" data-act="${k==="vault"?"vault":"door"}" data-k="${k}" style="visibility:hidden"><b></b><span></span></button>`).join("");
  layout();addEventListener("resize",layout);bindInput();requestAnimationFrame(frame);VS.ok=true;return true}
 catch(e){console.warn("3D scene unavailable",e);VS.ok=false;return false}
};
VS.update=function(s){if(!VS.ok)return;st=s;
 const pt=String(s.paper||"").slice(0,700);if(paper&&pt!==paperText){paperText=pt;clearTimeout(VS._pt);VS._pt=setTimeout(()=>{const old=paper.map;paper.map=paperTex(paperText);paper.needsUpdate=true;if(old)old.dispose()},250)}
 vaultParts.slots.forEach((sl,i)=>{const k=KEYS[i],l=s.letters[k]||"",on=!!s.done[k];
  if(on&&sl.letter!==l){sl.pl.material.map=plate(l);sl.pl.material.emissive=new T.Color(0xffffff);sl.pl.material.emissiveMap=sl.pl.material.map;sl.pl.material.emissiveIntensity=.35;sl.pl.material.needsUpdate=true;sl.letter=l}
  sl.pl.visible=on;sl.hole.visible=sl.kh.visible=!on;sl.rim.material.emissive.setHex(on?RC[k]:0);sl.rim.material.emissiveIntensity=on?.9:0});
 labelsEl.querySelectorAll(".tag3d").forEach(b=>{const L=s.labels[b.dataset.k];if(!L){b.hidden=true;return}b.hidden=false;b.querySelector("b").textContent=L.n;b.querySelector("span").textContent=L.sub;b.classList.toggle("done",!!L.done)});
};
VS.view=function(m){if(!VS.ok)return;if(m!=="hub"&&!O[m])m="hub";mode=m;setHover(null);goTo(m)};
VS.open=function(){if(!VS.ok)return Promise.resolve();anim.wheelGoal+=Math.PI*4;
 return new Promise(res=>{setTimeout(()=>{anim.doorGoal=1.75;anim.glowGoal=1},reduce?0:1100);setTimeout(res,reduce?300:2900)})};
VS.reset=function(){anim.doorGoal=0;anim.glowGoal=0;anim.wheelGoal=0;anim.wheel=0;anim.door=0;anim.glow=0};
})();
