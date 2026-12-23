import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Only rigid siblings on the same joint can share a draw. Weapons and headgear
// keep their own lifetimes. Materials and animation transforms stay per person.
export function compactGang(members) {
  const shared = new Map();
  for (const h of members) {
    for (const key of ['hips','lu','ru','lau','rau']) {
      const joint = h[key];
      const groups = new Map();
      for (const mesh of joint.children) {
        if (!mesh.isMesh) continue;
        if (!groups.has(mesh.material)) groups.set(mesh.material, []);
        groups.get(mesh.material).push(mesh);
      }
      let i = 0;
      for (const parts of groups.values()) {
        if (parts.length < 2) continue;
        const id = key + i++;
        if (!shared.has(id)) {
          const geometries = parts.map(m => {
            m.updateMatrix();
            return m.geometry.clone().applyMatrix4(m.matrix);
          });
          shared.set(id, mergeGeometries(geometries));
        }
        const [first, ...rest] = parts;
        first.geometry = shared.get(id);
        first.position.set(0,0,0);
        first.rotation.set(0,0,0);
        first.scale.setScalar(1);
        joint.remove(...rest);
      }
    }
  }
}
