// Bundle separately from the game. One fixed synthetic view, no game state.
import * as THREE from 'three';
import { makeWalls, makePillar } from '../../src/districtEffects.js';

import { T } from '../../src/tuning.js';

async function run() {
  const renderer = new THREE.WebGLRenderer();
  const width = innerWidth, height = innerHeight;
  renderer.setSize(width, height);
  document.body.append(renderer.domElement);
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const camera = new THREE.PerspectiveCamera(62, width/height, .1, 2200);
  camera.position.set(0, 10, 0);
  const scene = new THREE.Scene();
  const walls = makeWalls();
  walls.forEach((wall,k) => {
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < 500; i++) {
      matrix.makeTranslation((i%20-9.5)*30, 0, -30*(1+Math.floor(i/20)) - 15*k);
      wall.setMatrixAt(i, matrix);
    }
    wall.count = 500;
    wall.instanceMatrix.needsUpdate = true;
    wall.computeBoundingSphere();
    scene.add(wall);
  });
  const pillars = Array.from({length:26}, (_,i) => {
    const p = makePillar(i<16 ? 'gun' : 'knife');
    p.position.set((i%13-6)*1.5,0,-40-15*Math.floor(i/13));
    scene.add(p);
    return p;
  });
  const aids = Array.from({length:T.repair.tools + T.repair.cases}, (_,i) => {
    const mesh = makePillar(i < T.repair.tools ? 'tool' : 'case');
    mesh.position.set((i-2)*1.5,0,-30);
    scene.add(mesh);
    return mesh;
  });
  const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
  const log = document.querySelector('pre');
  log.textContent = width+'×'+height+' / '+(ext ? 'GPUタイマー有効' : 'GPU時間は取得不可')+'\n';
  for (const [name,w,p,a] of [['空',0,0],['壁',1,0],['柱',0,1],['道具',0,0,1],['全部',1,1,1]]) {
    aids.forEach(o=>o.visible=!!a);
    walls.forEach(o=>o.visible=!!w);
    pillars.forEach(o=>o.visible=!!p);
    const frames = [], gpu = [];
    for (let i=0; i<34; i++) {
      await tick();
      const q = ext && gl.createQuery();
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
      const start = performance.now();
      renderer.render(scene,camera);
      if (q) gl.endQuery(ext.TIME_ELAPSED_EXT);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      if (i>=4) frames.push(performance.now()-start);
      if (q) {
        for (let n=0;n<10 && !gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE);n++) await tick();
        if (i>=4 && !gl.getParameter(ext.GPU_DISJOINT_EXT) && gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))
          gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
        gl.deleteQuery(q);
      }
    }
    const median = a => a.length ? a.sort((a,b)=>a-b)[Math.floor(a.length/2)].toFixed(2) : '—';
    const {calls,triangles} = renderer.info.render;
    log.textContent += name+' '+calls+' calls / '+triangles+' tris / 同期込 '+median(frames)+' ms / GPU '+median(gpu)+' ms\n';
  }
  log.dataset.done = 'true';
}
run().catch(e=>document.querySelector('pre').textContent = e.message);
