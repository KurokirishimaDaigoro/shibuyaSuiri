import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// EffectComposer supplies physical pixels on add, resize and DPR changes.
export class SceneBloom extends UnrealBloomPass {
  constructor(size, touch) {
    super(size, .55, .45, 1);
    this.scale = touch ? .75 : 1;
    this.separableBlurMaterials.forEach((blur, mip) => {
      const weights = blur.uniforms.gaussianCoefficients.value;
      if (weights.length % 2 === 0) return;
      // Adjacent taps can share a linear sample on matching texel grids.
      // Horizontal passes after mip zero downsample, so keep the original there.
      const paired = pairedBlur(weights);
      if (mip === 0) {
        blur.fragmentShader = `
          varying vec2 vUv;
          uniform sampler2D colorTexture;
          uniform vec2 invSize, direction;
          void main() { ${paired} }`;
      } else {
        blur.fragmentShader = blur.fragmentShader.replace('void main() {', `
          void main() {
            if (direction.y == 1.0) {
              ${paired}
              return;
            }`);
      }
    });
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

function pairedBlur(weights) {
  const total = weights[0] + 2 * weights.slice(1).reduce((sum, w) => sum + w, 0);
  let code = `vec3 result = texture2D(colorTexture, vUv).rgb * ${weights[0] / total};`;
  for (let i = 1; i < weights.length; i += 2) {
    const pair = weights[i] + weights[i + 1];
    code += `
      vec2 offset${i} = direction * invSize * ${i + weights[i + 1] / pair};
      result += (texture2D(colorTexture, vUv - offset${i}).rgb
               + texture2D(colorTexture, vUv + offset${i}).rgb) * ${pair / total};`;
  }
  return code + 'gl_FragColor = vec4(result, 1.0);';
}
