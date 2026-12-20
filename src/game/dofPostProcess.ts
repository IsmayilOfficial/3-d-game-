import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const DEPTH_GAUSSIAN_DOF_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DEPTH_GAUSSIAN_HORIZ_FRAGMENT = /* glsl */ `
  #include <packing>

  uniform sampler2D tDiffuse;
  uniform sampler2D tSceneColor;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uFocusDistance;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform float uBlurStrength;

  varying vec2 vUv;

  float sampleBackgroundCoc(vec2 uv) {
    float rawDepth = texture2D(tDepth, clamp(uv, 0.0, 1.0)).x;
    if (rawDepth >= 0.9999) {
      return 1.0;
    }
    float viewDist = -perspectiveDepthToViewZ(rawDepth, uCameraNear, uCameraFar);
    float behindFocus = max(0.0, viewDist - uFocusDistance);
    // Keep foreground hero car and immediate road surface razor-sharp (~2.2 m focus envelope)
    return smoothstep(2.2, 16.0, behindFocus);
  }

  void accumTap(
    vec2 uv,
    float baseWeight,
    inout vec3 accum,
    inout float totalWeight
  ) {
    vec2 clampedUv = clamp(uv, 0.0, 1.0);
    float coc = sampleBackgroundCoc(clampedUv);
    float w = baseWeight * (0.12 + 0.88 * coc);
    accum += texture2D(tSceneColor, clampedUv).rgb * w;
    totalWeight += w;
  }

  void main() {
    float centerCoc = sampleBackgroundCoc(vUv) * uBlurStrength;
    vec4 centerColor = texture2D(tSceneColor, vUv);

    if (centerCoc <= 0.002) {
      gl_FragColor = centerColor;
      return;
    }

    vec2 texel = vec2(1.0 / max(1.0, uResolution.x), 0.0);
    float spread = (0.4 + 2.1 * uBlurStrength) * centerCoc;

    vec3 accum = centerColor.rgb;
    float totalWeight = 1.0;

    accumTap(vUv + texel * (1.0 * spread), 0.928706, accum, totalWeight);
    accumTap(vUv - texel * (1.0 * spread), 0.928706, accum, totalWeight);
    accumTap(vUv + texel * (2.0 * spread), 0.743892, accum, totalWeight);
    accumTap(vUv - texel * (2.0 * spread), 0.743892, accum, totalWeight);
    accumTap(vUv + texel * (3.0 * spread), 0.513928, accum, totalWeight);
    accumTap(vUv - texel * (3.0 * spread), 0.513928, accum, totalWeight);
    accumTap(vUv + texel * (4.0 * spread), 0.306233, accum, totalWeight);
    accumTap(vUv - texel * (4.0 * spread), 0.306233, accum, totalWeight);
    accumTap(vUv + texel * (5.0 * spread), 0.157379, accum, totalWeight);
    accumTap(vUv - texel * (5.0 * spread), 0.157379, accum, totalWeight);

    gl_FragColor = vec4(accum / max(0.0001, totalWeight), centerColor.a);
  }
`;

const DEPTH_GAUSSIAN_VERT_FRAGMENT = /* glsl */ `
  #include <packing>

  uniform sampler2D tDiffuse;
  uniform sampler2D tSceneColor;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uFocusDistance;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform float uBlurStrength;
  uniform float uVignette;

  varying vec2 vUv;

  float sampleBackgroundCoc(vec2 uv) {
    float rawDepth = texture2D(tDepth, clamp(uv, 0.0, 1.0)).x;
    if (rawDepth >= 0.9999) {
      return 1.0;
    }
    float viewDist = -perspectiveDepthToViewZ(rawDepth, uCameraNear, uCameraFar);
    float behindFocus = max(0.0, viewDist - uFocusDistance);
    return smoothstep(2.2, 16.0, behindFocus);
  }

  void accumTap(
    vec2 uv,
    float baseWeight,
    inout vec3 accum,
    inout float totalWeight
  ) {
    vec2 clampedUv = clamp(uv, 0.0, 1.0);
    float coc = sampleBackgroundCoc(clampedUv);
    float w = baseWeight * (0.12 + 0.88 * coc);
    accum += texture2D(tDiffuse, clampedUv).rgb * w;
    totalWeight += w;
  }

  vec3 applyVignette(vec3 rgb, vec2 uv) {
    if (uVignette <= 0.5) return rgb;
    vec2 centered = uv - 0.5;
    float dist = length(centered * vec2(1.18, 1.05));
    float factor = 1.0 - smoothstep(0.36, 0.86, dist) * 0.72;
    return rgb * factor;
  }

  void main() {
    float centerCoc = sampleBackgroundCoc(vUv) * uBlurStrength;
    vec4 sharpColor = texture2D(tSceneColor, vUv);

    if (centerCoc <= 0.002) {
      gl_FragColor = vec4(applyVignette(sharpColor.rgb, vUv), sharpColor.a);
      return;
    }

    vec2 texel = vec2(0.0, 1.0 / max(1.0, uResolution.y));
    float spread = (0.4 + 2.1 * uBlurStrength) * centerCoc;

    vec3 accum = texture2D(tDiffuse, vUv).rgb;
    float totalWeight = 1.0;

    accumTap(vUv + texel * (1.0 * spread), 0.928706, accum, totalWeight);
    accumTap(vUv - texel * (1.0 * spread), 0.928706, accum, totalWeight);
    accumTap(vUv + texel * (2.0 * spread), 0.743892, accum, totalWeight);
    accumTap(vUv - texel * (2.0 * spread), 0.743892, accum, totalWeight);
    accumTap(vUv + texel * (3.0 * spread), 0.513928, accum, totalWeight);
    accumTap(vUv - texel * (3.0 * spread), 0.513928, accum, totalWeight);
    accumTap(vUv + texel * (4.0 * spread), 0.306233, accum, totalWeight);
    accumTap(vUv - texel * (4.0 * spread), 0.306233, accum, totalWeight);
    accumTap(vUv + texel * (5.0 * spread), 0.157379, accum, totalWeight);
    accumTap(vUv - texel * (5.0 * spread), 0.157379, accum, totalWeight);

    vec3 blurred = accum / max(0.0001, totalWeight);
    float blend = smoothstep(0.0, 0.25, centerCoc);
    vec3 finalRgb = applyVignette(mix(sharpColor.rgb, blurred, blend), vUv);
    gl_FragColor = vec4(finalRgb, sharpColor.a);
  }
`;

/**
 * Lazy-initialized two-pass separable Gaussian blur Depth of Field composer.
 * Only executes when Photo Mode Depth of Field > 0, keeping gameplay zero-overhead.
 */
export class DofPostProcessor {
  private composer: EffectComposer | null = null;
  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private depthTexture: THREE.DepthTexture | null = null;
  private horizPass: ShaderPass | null = null;
  private vertPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;

  private width = 1280;
  private height = 720;
  private pixelRatio = 1;

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.pixelRatio = Math.max(1, pixelRatio);

    const drawW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const drawH = Math.max(1, Math.floor(this.height * this.pixelRatio));

    if (this.sceneTarget) {
      this.sceneTarget.setSize(drawW, drawH);
    }
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(this.width, this.height);
    }
    if (this.horizPass) {
      this.horizPass.uniforms.uResolution.value.set(drawW, drawH);
    }
    if (this.vertPass) {
      this.vertPass.uniforms.uResolution.value.set(drawW, drawH);
    }
  }

  private ensureInitialized(renderer: THREE.WebGLRenderer): void {
    if (this.composer) return;

    const drawW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const drawH = Math.max(1, Math.floor(this.height * this.pixelRatio));

    this.depthTexture = new THREE.DepthTexture(drawW, drawH);
    this.depthTexture.minFilter = THREE.NearestFilter;
    this.depthTexture.magFilter = THREE.NearestFilter;

    this.sceneTarget = new THREE.WebGLRenderTarget(drawW, drawH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      depthTexture: this.depthTexture,
    });

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);

    this.horizPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        tSceneColor: { value: this.sceneTarget.texture },
        tDepth: { value: this.depthTexture },
        uResolution: { value: new THREE.Vector2(drawW, drawH) },
        uFocusDistance: { value: 9.0 },
        uCameraNear: { value: 0.2 },
        uCameraFar: { value: 420 },
        uBlurStrength: { value: 0.0 },
      },
      vertexShader: DEPTH_GAUSSIAN_DOF_VERTEX,
      fragmentShader: DEPTH_GAUSSIAN_HORIZ_FRAGMENT,
    });

    this.vertPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        tSceneColor: { value: this.sceneTarget.texture },
        tDepth: { value: this.depthTexture },
        uResolution: { value: new THREE.Vector2(drawW, drawH) },
        uFocusDistance: { value: 9.0 },
        uCameraNear: { value: 0.2 },
        uCameraFar: { value: 420 },
        uBlurStrength: { value: 0.0 },
        uVignette: { value: 0.0 },
      },
      vertexShader: DEPTH_GAUSSIAN_DOF_VERTEX,
      fragmentShader: DEPTH_GAUSSIAN_VERT_FRAGMENT,
    });

    this.outputPass = new OutputPass();

    this.composer.addPass(this.horizPass);
    this.composer.addPass(this.vertPass);
    this.composer.addPass(this.outputPass);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    focusDistance: number,
    blurStrength: number,
    vignetteEnabled = false,
  ): void {
    this.ensureInitialized(renderer);
    if (!this.composer || !this.sceneTarget || !this.horizPass || !this.vertPass) return;

    const clampedBlur = THREE.MathUtils.clamp(blurStrength, 0, 1);
    this.horizPass.enabled = clampedBlur > 0.001;

    this.horizPass.uniforms.uFocusDistance.value = focusDistance;
    this.horizPass.uniforms.uCameraNear.value = camera.near;
    this.horizPass.uniforms.uCameraFar.value = camera.far;
    this.horizPass.uniforms.uBlurStrength.value = clampedBlur;

    this.vertPass.uniforms.uFocusDistance.value = focusDistance;
    this.vertPass.uniforms.uCameraNear.value = camera.near;
    this.vertPass.uniforms.uCameraFar.value = camera.far;
    this.vertPass.uniforms.uBlurStrength.value = clampedBlur;
    this.vertPass.uniforms.uVignette.value = vignetteEnabled ? 1.0 : 0.0;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);

    this.composer.render();
  }

  public dispose(): void {
    this.horizPass?.dispose();
    this.vertPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.sceneTarget?.dispose();
    this.depthTexture?.dispose();
    this.horizPass = null;
    this.vertPass = null;
    this.outputPass = null;
    this.composer = null;
    this.sceneTarget = null;
    this.depthTexture = null;
  }
}
