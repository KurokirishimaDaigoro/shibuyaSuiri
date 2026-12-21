// Isolated WebGL pass, all eight gang members on screen, no weapons or mirrors.
const {chromium}=require('playwright');
const {buildSync}=require('esbuild');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await browser.newPage();
 const errors=[];
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await p.addScriptTag({content:buildSync({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
 import * as T from 'three';
 import {Gang} from './src/gang.js';
 import {Arrest} from './src/arrest.js';
 import {robotMesh} from './src/police.js';
 const scene=new T.Scene(), renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
 renderer.setSize(960,480);renderer.setClearColor(0x141d32);
 const camera=new T.OrthographicCamera(-3.2,3.2,3.2,0,.1,50);
 camera.position.z=10;
 scene.add(new T.HemisphereLight(0xffffff,0x91abff,1.7));
 const sun=new T.DirectionalLight(0xffeedb,3);
 sun.position.set(3,5,4);scene.add(sun);
 const game={scene,nearWalk:(x,z)=>[x,z],combat:{remove(){}}};
 const gang=new Gang(game);
 gang.vault.mesh.visible=gang.door.visible=false;
 gang.members.forEach((h,i)=>{h.root.visible=true;h.root.position.set((i-3.5)*.78,.65,0)});
 const render=()=>{renderer.render(scene,camera);return renderer.domElement.toDataURL()};
 const group=render(), {calls,triangles}=renderer.info.render;
 gang.hide();
 const police=robotMesh(), arrest=new Arrest(game).bots[0].mesh;
 scene.add(police);police.position.x=-1.3;arrest.position.x=1.3;arrest.visible=true;
 arrest.userData.visorM.color.setRGB(.5,3,8);
 police.rotation.y=arrest.rotation.y=-.35;
 const front=render();
 police.rotation.y=arrest.rotation.y=Math.PI+.35;
 const back=render();
 window.report={calls,triangles,group,front,back,
 different:police.userData.hips.children[0].material.color.getHex()!==arrest.userData.hips.children[0].material.color.getHex()};
 `}}).outputFiles[0].text});
 const r=await p.evaluate(()=>window.report);
 if(process.env.SHOTS)for(const name of ['front','back','group'])fs.writeFileSync(process.env.SHOTS+'/'+name+'.png',Buffer.from(r[name].split(',')[1],'base64'));
 console.log(r.calls,r.triangles,r.different);
 assert.deepEqual(errors,[]);assert.ok(r.different);assert.ok(r.calls<=144);
 }finally{await browser.close()}
})();
