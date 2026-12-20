import {progress,bend,tint} from './journey'
import * as T from 'three'
import coast from '../data/coastal-karnataka.json'

const V=T.Vector3, tone={safe:0x72dda9,warning:0xffbf5c,critical:0xff6666}
const shore=coast.features[0].geometry.coordinates[0].map(([x,y])=>[(x-74.86)*9.74,(13.25-y)*10])
function edge(z){
 let min=20
 for(let i=1;i<shore.length;i++){
  const [a,b]=shore[i-1], [c,d]=shore[i]
  if((b>z)!==(d>z)) min=Math.min(min,a+(c-a)*(z-b)/(d-b))
 }
 return min===20?z*.27-1:min
}
function relief(x,z,d){
 const wave=(k)=>Math.sin(k*x+Math.cos(z*k*.71))*Math.cos(z*k+.55*Math.sin(x*k*1.6))
 return .035+Math.min(1,Math.max(0,d*.8))*(.14+.08*wave(2)+.04*wave(5)+.022*wave(12)+.012*wave(28)+Math.min(1,Math.max(0,(d-2.7)*.49))*(.77+.49*wave(1.8)+.2*wave(4)+.085*wave(11)))
}
function ground(scene,mobile){
 const n=mobile?160:300, m=mobile?240:480
 const geo=new T.PlaneGeometry(1,1,n,m),pos=geo.attributes.position
 for(let j=0;j<=m;j++){
  const z=(j/m-.5)*20, e=edge(z),smooth=(edge(z-.14)+edge(z+.14)+edge(z-.07)+edge(z+.07)+2*e)/6
  for(let i=0;i<=n;i++){
   const d=i/n*13,x=smooth+d+(e-smooth)*Math.exp(-d*3)
   pos.setXYZ(j*(n+1)+i,x,relief(x,z,d),z)
  }
 }
 geo.computeVertexNormals()
 const vertexShader=`varying vec3 p,N; varying vec2 v;
 void main(){p=position;N=normal;v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
 const daylight={value:0}
 const fragmentShader=`uniform float day;varying vec3 p,N;varying vec2 v;
 float line(float x){return 1.-smoothstep(0.,max(.001,fwidth(x)),abs(fract(x-.5)-.5));}
 void main(){
 float shade=dot(normalize(N),normalize(vec3(-.7,.7,-.45)));
 vec3 rock=vec3(.085,.119,.138)+vec3(.12,.155,.17)*shade;
 rock+=line(p.y*10.)*.075+line(v.x*22.)*.025;
 rock+=.024*max(line(p.x),line(p.z));
 rock+=vec3(.32,.65,.67)*exp(-v.x*620.);
 float fade=1.-smoothstep(4.9,9.,length(p.xz));
 rock=mix(rock,vec3(.46,.58,.54)+rock*1.2,day);
 gl_FragColor=vec4(mix(mix(vec3(.035,.045,.055),vec3(.19,.43,.54),day),rock,fade),1.);}`
 scene.add(new T.Mesh(geo,new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{day:daylight}})))
 const grid=new T.GridHelper(40,80,0x476876,0x476876)
 grid.material.transparent=true;grid.material.opacity=.17;scene.add(grid)
 for(const offset of [0,.08,.18,.34,.56, .86,1.25]){
  const points=Array.from({length:m+1},(_,i)=>{const z=(i/m-.5)*20;return new V(edge(z)-offset,.01,z)})
  scene.add(new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0x91d9df,transparent:true,opacity:offset?.17/(1+offset):.7})))
 }
 return daylight
}
export function mount(el,facilities,state,hover){
 const canvas=document.createElement('canvas')
 const context=canvas.getContext('webgl2',{antialias:true,alpha:false})
 if(!context)throw Error('WebGL unavailable')
 const renderer=new T.WebGLRenderer({canvas,context,antialias:true})
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.1,80)
 scene.background=new T.Color(0x0b131a)
 const mobile=el.clientWidth<720
 const daylight=ground(scene,mobile)
 const sun=new T.DirectionalLight(0xfff7df,2.8)
 sun.position.set(-4,8,-3);scene.add(sun,new T.HemisphereLight(0xcceeff,0x526477,1.55))
 const positions=new Map(), blocks=[], dots=[], pads=[], windows=[], shadows=[]
 for(const f of facilities){
  const x=(f.lng-74.86)*9.74,z=(13.25-f.lat)*10,y=relief(x,z,x-edge(z))
  const k=f.id===1?1.85:f.type==='Urban Big'?1.25:f.type==='Rural'?.78:1
  const p=new V(x,y,z)
  positions.set(f.id,p)
  function box(a,b,c,w,h,l,color){blocks.push([x+a*k,y+b*k,z+c*k,w*k,h*k,l*k,color])}
  box(0,.018,0,.27,.04,.23,0x495a63)
  box(0,.095,0,.19,.16,.088,0x297b95)
  box(-.045,.08,0,.078,.12,.19,0x235977)
  box(.05,.194,0,.074,.04,.075,0x85eaff)
  for(const b of [.083,.126]) box(0,b,0,.193,.017,.092,0x405964)
  box(.05,.217,0,.05,.006,.014,tone[f.status])
  box(.05,.217,0,.014,.006,.05,tone[f.status])
  const c=tone[f.status],r=f.status==='safe'?.042:.069
  dots.push([x,y+.31*k,z,r,r,r,c])
  pads.push([x,y+.046,z,.155*k,.155*k,.155*k,c])
  shadows.push([x+.04,y+.025,z,.205*k,.002,.185*k,0x020609])
  for(const level of [.083,.126]){
   for(const side of [-1,1]){
    for(let j=-3;j<=3;j++){
     if(j===-2||j===-1||!((j+level*1000+f.id)%5))continue
     windows.push([x+j*.026*k,y+level*k,z+side*.047*k,.017*k,.013*k,.004*k,0xbfffff])
    }
    windows.push([x+side*.097*k,y+level*k,z,.004*k,.011*k,.074*k,0x66efff])
   }
  }
  windows.push([x,y+.176*k,z,.19*k,.005*k,.089*k,0x7cf5ff])
 }
 function batch(geometry,material,items){
  const mesh=new T.InstancedMesh(geometry,material,items.length),obj=new T.Object3D()
  items.forEach(([x,y,z,a,b,c,color],i)=>{
   obj.position.set(x,y,z);obj.scale.set(a,b,c);obj.updateMatrix()
   mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(color))
  })
  mesh.computeBoundingSphere();scene.add(mesh);return mesh
 }
 batch(new T.BoxGeometry(),new T.MeshBasicMaterial(),windows)
 const buildings=batch(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.35,transparent:true,opacity:.87,emissive:0x002236}),blocks)
 const markers=batch(new T.SphereGeometry(1,10,7),new T.MeshBasicMaterial(),dots)
 batch(new T.SphereGeometry(1,10,5),new T.MeshBasicMaterial({transparent:true,opacity:.63}),shadows)
 const ring=()=>new T.RingGeometry(.9,1,40).rotateX(-Math.PI/2)
 const bases=batch(ring(),new T.MeshBasicMaterial(),pads)
 const pulses=batch(ring(),new T.MeshBasicMaterial({transparent:true}),pads)
 const zone=new T.Mesh(new T.RingGeometry(.98,1,96).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({color:0xffc163,transparent:true,opacity:.65,depthWrite:false,depthTest:false}))
 zone.renderOrder=1
 scene.add(zone)
 let shown,elapsed=0
 const ripple=new T.Matrix4(),scale=new V()
 function paint(list){
  if(list===shown)return
  shown=list
  const center=list.find(f=>f.radius)
  zone.visible=!!center
  if(center){
   zone.position.copy(positions.get(center.id))
   zone.scale.setScalar(center.radius*10/111)
  }
  list.forEach((f,i)=>{
   const color=new T.Color(f.tint||tone[f.status])
   if(f.twin){
    const stride=blocks.length/facilities.length
    const strength=f.status==='critical'?.94:f.status==='warning'?.68:.28
    for(let j=0;j<stride-2;j++){
     const index=i*stride+j
     buildings.setColorAt(index,new T.Color(blocks[index][6]).lerp(color,strength))
    }
   }
   const r=f.status==='safe'?.042:.069
   markers.setMatrixAt(i,ripple.makeScale(r,r,r).setPosition(...dots[i].slice(0,3)))
   markers.setColorAt(i,color);bases.setColorAt(i,color);pulses.setColorAt(i,color)
   if(f.status==='safe')pulses.setMatrixAt(i,ripple.makeScale(0,0,0))
   for(let j=blocks.length/facilities.length-2;j<blocks.length/facilities.length;j++)buildings.setColorAt(i*blocks.length/facilities.length+j,color)
  })
  for(const mesh of [markers,bases,pulses,buildings])mesh.instanceColor.needsUpdate=true
  markers.instanceMatrix.needsUpdate=true
  pulses.instanceMatrix.needsUpdate=true
 }
 const focus=new T.Mesh(ring(),new T.MeshBasicMaterial({color:0xffffff}))
 focus.scale.setScalar(.28);scene.add(focus)
 const routes=new T.Group();scene.add(routes)
 const dispose=root=>root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
 let visible=true
 const visibility=new IntersectionObserver(([entry])=>visible=entry.isIntersecting)
 visibility.observe(el)
 let paths=[],previous,raf,last=0,width,height,drag,dx=0,dy=0,angle=1.06,pitch=.86,span=14,zoom=1,turn=0,tilt=0,target=new V(),lastFocus
 function updateRoutes(list,day){
  dispose(routes);routes.clear()
  paths=list.map(([a,b,spill,trip,preview],i)=>{
   const start=positions.get(a).clone(),end=positions.get(b).clone()
   start.y+=.21;end.y+=.21
   const mid=start.clone().lerp(end,.5);mid.y+=.4+start.distanceTo(end)*.32
   if(trip){
    mid.x-=(end.z-start.z)*bend(trip)
    mid.z+=(end.x-start.x)*bend(trip)
    mid.y=(mid.y+start.y)*.5
   }
   const curve=trip?new T.CurvePath():new T.QuadraticBezierCurve3(start,mid,end)
   if(trip){
    curve.add(new T.LineCurve3(start,mid))
    curve.add(new T.LineCurve3(mid,end))
   }
   const relief=spill&&zone.visible
   const referral=spill&&shown[0]?.twin
   const color=relief?0x73f3ff:trip?tint(trip):spill?(day?0xb14505:0xff9265):(day?0x00637a:0x87ece7)
   routes.add(new T.Mesh(new T.TubeGeometry(curve,36,trip||relief||preview||referral ? .022 : .009,4,false),new T.MeshBasicMaterial({color,transparent:true,opacity:.77})))
   const dot=new T.Group()
   function part(x,y,z,w,h,d,c){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color:c}))
    mesh.position.set(x,y,z);dot.add(mesh)
   }
   part(0,0,-.03,.096,.087,.132,trip?color:spill?0xffffff:0x4ce4ed)
   part(0,-.009,.07,.088,.069,.061,0xeaffff)
   part(0,.001,.102,.079,.026,.004,0x154663)
   part(0,.033,.063,.068,.015,.021,spill?0xff4646:0x078aab)
   if(spill){
    part(0,.046,-.03,.021,.006,.075,0xe42138)
    part(0,.046,-.03,.073,.006,.021,0xe42138)
   }
   for(const z of [-.06,.065])part(0,-.041,z,.104,.03,.032,0x102533)
   if(trip||relief||preview)dot.scale.setScalar(relief?1.4:2)
   routes.add(dot);return {dot,curve,i,trip,aim:new V()}
  })
 }
 let dirty=true,previousFrame
 function resize(){
  dirty=true
  width=el.clientWidth;height=el.clientHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio,width<700?1.25:1.65))
  renderer.setSize(width,height,false)
 }
 const observer=new ResizeObserver(resize);observer.observe(el);resize()
 function frame(t){
  raf=requestAnimationFrame(frame)
  if(!visible||document.hidden||!width||!height||t-last<(mobile?32:16))return
  if(!state.current.paused)elapsed+=Math.min(50,t-last)
  last=t
  const s=state.current, still=s.paused,lerp=still?1:.095
  if(still&&!dirty&&previousFrame?.paused&&s.id===previousFrame.id&&s.day===previousFrame.day&&
     s.wide===previousFrame.wide&&s.routes===previousFrame.routes&&s.hospitals===previousFrame.hospitals)return
  dirty=false
  previousFrame=s
  const changed=daylight.value!==Number(s.day)
  daylight.value=Number(s.day)
  scene.background.set(s.day?0x306e89:0x0b131a)
  sun.intensity=s.day?4:2.8
  paint(s.hospitals)
  if(changed||s.routes!==previous){previous=s.routes;updateRoutes(previous,s.day)}
  const point=positions.get(s.id)
  if(lastFocus!==s.id){zoom=1;lastFocus=s.id}
  focus.visible=!!point
  if(point)focus.position.copy(point).y+=.075
  const tracked=!point&&s.routes[0]?.[4]&&paths[0].curve
  target.lerp(point||(tracked?tracked.getPoint(.5):new V(0,.1,0)),lerp)
  const desired=tracked?Math.max(3.5,(tracked.getLength()+1)*Math.max(1,height/width)):point?(s.wide?7:3.8):Math.max(9.4,(width<600?12.6:10.7)*height/width)
  span+=(desired/zoom-span)*lerp
  angle+=(1.06+turn+(still?0:dx)-angle)*lerp
  pitch+=(.86+tilt+(still?0:dy)-pitch)*lerp
  const half=span*width/height/2
  Object.assign(camera,{left:-half,right:half,top:span/2,bottom:-span/2})
  camera.position.set(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch)).multiplyScalar(20).add(target)
  camera.lookAt(target);camera.updateProjectionMatrix()
  const phase=still?.4:(elapsed%2400)/2400
  pulses.material.opacity=.92*(1-phase*phase)
  s.hospitals.forEach((f,i)=>{
   if(f.status==='safe')return
   bases.getMatrixAt(i,ripple)
   pulses.setMatrixAt(i,ripple.scale(scale.setScalar(1.08+phase*(f.status==='critical'?2.3:1.4))))
  })
  pulses.instanceMatrix.needsUpdate=true
  paths.forEach(({curve,dot,i,aim,trip})=>{
   const u=trip?progress(trip):(i*.17+elapsed/5800+.1)%1
   curve.getPoint(u,dot.position)
   curve.getTangent(u,aim)
   dot.lookAt(aim.add(dot.position))
  })
  renderer.render(scene,camera)
 }
 function pick(e){
  const rect=canvas.getBoundingClientRect()
  let closest=null,dist=19
  for(const f of state.current.hospitals){
   const p=positions.get(f.id).clone();p.y+=.18;p.project(camera)
   const d=Math.hypot((p.x+1)*width/2-e.clientX+rect.left,(1-p.y)*height/2-e.clientY+rect.top)
   if(d<dist){closest=f;dist=d}
  }
  return closest
 }
 canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY,turn,tilt];canvas.setPointerCapture(e.pointerId)}
 canvas.onpointermove=e=>{
  if(drag){dirty=true;turn=drag[2]+(drag[0]-e.clientX)*.006;tilt=T.MathUtils.clamp(drag[3]+(e.clientY-drag[1])*.004,-.38,.52);hover(null);return}
  const f=pick(e);canvas.style.cursor=f?'pointer':'grab'
  dx=(e.offsetX/width-.5)*.11;dy=(e.offsetY/height-.5)*.07
  hover(f?{f,x:Math.max(110,Math.min(width-110,e.offsetX)),y:Math.max(150,e.offsetY)}:null)
 }
 canvas.onpointerup=e=>{if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6){const f=pick(e);if(f)state.current.select(f.id)}drag=null;hover(null)}
 canvas.onpointercancel=()=>drag=null
 canvas.onpointerleave=()=>{dx=dy=0;hover(null)}
 canvas.onwebglcontextlost=()=>state.current.fail()
 el.append(canvas);raf=requestAnimationFrame(frame)
 return {control(action){
  dirty=true
  if(action==='reset'){zoom=1;turn=tilt=dx=dy=0}
  else if(action==='rotate')turn+=Math.PI/6
  else zoom=T.MathUtils.clamp(zoom*action,.7,3.6)
 },destroy(){cancelAnimationFrame(raf);observer.disconnect();visibility.disconnect();dispose(scene);renderer.dispose();canvas.remove()}}
}

