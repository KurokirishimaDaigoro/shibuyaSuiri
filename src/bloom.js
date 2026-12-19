import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// EffectComposer supplies physical pixels on add, resize and DPR changes.
export class SceneBloom extends UnrealBloomPass {
  constructor(size, touch) {
    super(size, .55, .45, 1);
    this.scale = touch ? .75 : 1;
    // Only fullscreen quads are drawn into these intermediates.
    for (const target of [this.renderTargetBright, ...this.renderTargetsHorizontal, ...this.renderTargetsVertical]) {
      target.depthBuffer = false;
    }
  }

  dispose() {
    // Three r170 omits the luminosity filter from UnrealBloomPass.dispose().
    this.materialHighPassFilter.dispose();
    super.dispose();
  }

  setSize(width, height) {
    super.setSize(Math.max(1, width * this.scale), Math.max(1, height * this.scale));
  }
}
