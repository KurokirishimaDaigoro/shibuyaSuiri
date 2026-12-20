import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// EffectComposer supplies physical pixels on add, resize and DPR changes.
export class SceneBloom extends UnrealBloomPass {
  constructor(size, touch) {
    super(size, .55, .45, 1);
    this.scale = touch ? .75 : 1;
    // Only mip zero has matching source and destination grids in both passes.
    // Linear filtering combines the taps at distances 1 and 2 on either side.
    const blur = this.separableBlurMaterials[0];
    const weights = blur.uniforms.gaussianCoefficients.value;
    if (weights.length === 3) {
      const [center, near, far] = weights;
      const pair = near + far;
      const total = center + 2 * pair;
      blur.fragmentShader = `
        varying vec2 vUv;
        uniform sampler2D colorTexture;
        uniform vec2 invSize, direction;
        void main() {
          vec2 offset = direction * invSize * ${1 + far / pair};
          vec3 sides = texture2D(colorTexture, vUv - offset).rgb
                     + texture2D(colorTexture, vUv + offset).rgb;
          vec3 middle = texture2D(colorTexture, vUv).rgb;
          gl_FragColor = vec4(middle * ${center / total} + sides * ${pair / total}, 1.);
        }`;
    }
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
