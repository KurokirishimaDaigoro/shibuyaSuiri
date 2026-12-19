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

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    // The first horizontal blur finishes reading the bright image before
    // the vertical blur writes to this same-sized target. Leave the unused
    // target unbound (no GPU storage) and preserve ownership for disposal.
    const original = this.renderTargetBright;
    this.renderTargetBright = this.renderTargetsVertical[0];
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      this.renderTargetBright = original;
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
