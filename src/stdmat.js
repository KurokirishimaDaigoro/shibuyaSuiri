// 標準マテリアルに「街明かりのライトマップ」と自前フォグ色を足す
import * as THREE from 'three';
import { U } from './shaders.js';

export function cityStd(params, lmScale = 1) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLightMap = U.uLightMap; sh.uniforms.uR = U.uR; sh.uniforms.uNeon = U.uNeon; sh.uniforms.uAmbC = U.uAmb;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCityW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 cw=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        cw=instanceMatrix*cw;
        #endif
        vCityW=(modelMatrix*cw).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCityW; uniform sampler2D uLightMap; uniform float uR, uNeon; uniform vec3 uAmbC;')
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb*(texture2D(uLightMap,(vCityW.xz+uR)/(2.*uR)).rgb*uNeon*${lmScale.toFixed(2)}*exp(-max(vCityW.y,0.)/9.) + uAmbC*.6);
        #include <opaque_fragment>`);
  };
  return m;
}
