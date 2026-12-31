import * as THREE from 'three/webgpu';
import { dot, float, fog, hash, mix, pass, positionWorld, screenCoordinate, screenUV, smoothstep, time, uniform, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { clamp } from '../core/math';
import type { Theme } from './themes';

/** Renderer, post effects, fog, resizing and adaptive resolution. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.5, 140);
  readonly renderer: THREE.WebGPURenderer;
  private hazeLow = new THREE.Color();
  private hazeHigh = new THREE.Color();
  private base!: Theme;
  private tmp = new THREE.Color();
  private pipeline!: THREE.RenderPipeline;
  private scale = 1;
  private slow = 0;
  private fast = 0;
  private avg = 1 / 60;
  /** Phones and tablets draw fewer pixels, to stay smooth and cool. */
  private maxRatio = matchMedia('(pointer: coarse)').matches ? 1.5 : 1.75;

  constructor(private readonly host: HTMLElement, forceWebGL = false) {
    this.renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;

    const low = uniform(this.hazeLow), high = uniform(this.hazeHigh);
    // Haze is brightest low in the trees and thickens with depth, not camera distance.
    const depth = positionWorld.z.negate().sub(3).div(44).clamp(0, 1).pow(0.62);
    const height = positionWorld.y.sub(1).div(positionWorld.z.negate().max(0).mul(0.34).add(9)).clamp(0, 1).pow(0.75);
    this.scene.fogNode = fog(mix(low, high, height), depth);
    this.scene.backgroundNode = mix(low, high, float(0.7).sub(screenUV.y).div(0.62).clamp(0, 1).pow(0.75));
  }

  setTheme(t: Theme) {
    this.base = t;
    this.light(0, 0);
  }

  /** `dawn` moves the whole sky toward white-gold; `flash` is lightning. */
  light(dawn: number, flash: number) {
    this.hazeLow.set(this.base.hazeLow).lerp(this.tmp.setRGB(1, 0.86, 0.62), dawn).lerp(this.tmp.setRGB(0.75, 0.85, 1), flash * 0.7);
    this.hazeHigh.set(this.base.hazeHigh).lerp(this.tmp.setRGB(0.86, 0.6, 0.34), dawn).lerp(this.tmp.setRGB(0.4, 0.5, 0.66), flash * 0.8);
    this.renderer.toneMappingExposure = 1.35 + dawn * 0.35 + flash * 0.25;
  }

  async init() {
    await this.renderer.init();
    this.host.appendChild(this.renderer.domElement);
    const scenePass = pass(this.scene, this.camera, { samples: 4 });
    const image = scenePass.getTextureNode('output');
    const glow = bloom(image, 0.55, 0.6, 0.85);
    // Near black and white, so that firelight is the one colour left. Only strongly
    // warm light keeps it: the lantern, embers, amber shadows and the red scarf.
    const grade = (c: typeof image.rgb) => {
      const grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
      const warmth = c.r.sub(c.b).div(c.r.add(0.001)).clamp(0, 1);
      const colour = mix(vec3(grey), c, mix(float(0.1), float(0.9), smoothstep(0.5, 0.85, warmth).mul(smoothstep(0.02, 0.14, c.r))));
      // Deeper blacks, so the foreground reads as silhouette against the mist.
      return colour.mul(mix(float(0.7), float(1), smoothstep(0, 0.42, grey)));
    };
    const centre = screenUV.sub(0.5);
    const vignette = float(1).sub(centre.dot(centre).mul(1.45)).clamp(0, 1);
    const grain = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1873)).add(time.mul(60).floor().mul(37))).sub(0.5).mul(0.022);
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputNode = vec4(grade(image.rgb.add(glow.rgb)).mul(vignette).add(grain.mul(vignette)).max(0), 1);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.host);
  }

  get backend() { return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.maxRatio) * this.scale);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Lowers resolution when frames run long, and raises it again when there is room. */
  private adapt(dt: number) {
    if (dt <= 0 || dt >= 0.1) return;
    this.avg += (dt - this.avg) * 0.05;
    this.slow = this.avg > 1 / 48 ? this.slow + dt : 0;
    this.fast = this.avg < 1 / 57 ? this.fast + dt : 0;
    const next = this.slow > 1.2 ? this.scale - 0.12 : this.fast > 8 ? this.scale + 0.06 : this.scale;
    if (next !== this.scale) {
      this.slow = this.fast = 0;
      const s = clamp(next, 0.5, 1);
      if (s !== this.scale) { this.scale = s; this.resize(); }
    }
  }

  render(dt: number) {
    this.adapt(dt);
    this.pipeline.render();
  }
}
