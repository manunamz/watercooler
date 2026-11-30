/**
 * The renderer, the scene and the camera, and the ink outlines drawn over the coworkers and the
 * cooler. What's in the scene is up to the room (core/rooms.ts) and the features.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import type { Quality } from '../../shared/types';
import type { ScreenPoint } from './context';

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** The field of view the window's shape wants (wider on tall screens), before the player zooms. */
  fovBase: number;
  quality: Quality;
  setQuality(q: Quality): void;
  resize(): void;
  project(v: THREE.Vector3, out?: ScreenPoint): ScreenPoint;
  outline(o: THREE.Object3D): void;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // flat toon colors read truest without tone mapping (as in Agent Office)
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // ink outlines, drawn over the coworkers and the cooler only (the room stays clean)
  const effect = new OutlineEffect(renderer, { defaultThickness: 0.0035, defaultColor: [0.17, 0.18, 0.26] });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 400);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const stage: Stage = {
    canvas, renderer, scene, camera,
    fovBase: 58,
    quality: 'high',
    setQuality(q) {
      stage.quality = q;
      const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1);
      renderer.setPixelRatio(dpr);
      renderer.shadowMap.enabled = q !== 'low';
      stage.resize();
    },
    resize() {
      const w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the circle in frame on tall screens
      stage.fovBase = w / h < 0.8 ? 74 : w / h < 1.2 ? 66 : 58;
      camera.updateProjectionMatrix();
    },
    project(v, out = { x: 0, y: 0, visible: false }) {
      const p = v.clone().project(camera);
      out.visible = p.z < 1 && p.z > -1;
      out.x = (p.x * 0.5 + 0.5) * window.innerWidth;
      out.y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      out.behind = p.z >= 1;
      return out;
    },
    // OutlineEffect is typed as taking a scene, but any object it can traverse will do
    outline(o) { effect.renderOutline(o as THREE.Scene, camera); },
  };
  return stage;
}
