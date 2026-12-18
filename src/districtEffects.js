import * as THREE from 'three';

export function makeWalls() {
    const wallMat = (r, g, b) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Vector3(r, g, b) }, t: { value: 0 } },
      vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform vec3 c; uniform float t; varying vec2 vU; varying vec3 vW; void main(){ float h=clamp(vW.y/22.,0.,1.); float band=.55+.45*sin(vW.y*1.6-t*3.); float edge=smoothstep(.0,.06,vU.x)*(1.-smoothstep(.94,1.,vU.x)); gl_FragColor=vec4(c*(1.-h)*(1.-h)*band*edge*.32,1.); }' });
    return [wallMat(2.4, .15, .1), wallMat(2.4, 1.1, .1)].map(m => { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(30, 22, .3).translate(0, 11, 0), m, 500); im.count = 0; im.layers.enableAll(); return im; });
}

const pillarGeometry = new THREE.CylinderGeometry(.22, .3, 7, 10, 1, true).translate(0, 3.5, 0);
const aidGeometry = new THREE.CylinderGeometry(.24, .32, 9, 10, 1, true).translate(0, 4.5, 0);
const colors = { gun: [.25, 1.6, 2.2], knife: [2.2, .35, 1.3], tool: [1.7, .7, .1], case: [.56, 1.04, .11] }; // 部品ケースは緑が目に明るく見えるので、明るさ（輝度）を工具セットにそろえる
const materials = new Map();
export function makePillar(kind) {
  if (!materials.has(kind)) {
    materials.set(kind, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Vector3(...colors[kind]) } },
      vertexShader: 'varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; varying float vY; void main(){ gl_FragColor=vec4(c*pow(1.-vY,2.)*.35,1.); }'
    }));
  }
  return new THREE.Mesh(kind === 'tool' || kind === 'case' ? aidGeometry : pillarGeometry, materials.get(kind));
}
