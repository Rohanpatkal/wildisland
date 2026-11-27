import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';

/**
 * Wraps the Three.js Scene, PerspectiveCamera, and WebGLRenderer.
 */
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(GAME_SETTINGS.world.skyColor);
    this.scene.fog = new THREE.Fog(
      GAME_SETTINGS.world.skyColor,
      GAME_SETTINGS.world.fogNear,
      GAME_SETTINGS.world.fogFar
    );

    const width = window.innerWidth;
    const height = window.innerHeight;

    const { distance, defaultPitch, targetHeight } = GAME_SETTINGS.camera;
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 550);
    this.camera.position.set(
      0,
      targetHeight + Math.sin(defaultPitch) * distance,
      Math.cos(defaultPitch) * distance
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
  }
}
