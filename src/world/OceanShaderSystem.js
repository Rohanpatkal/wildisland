/**
 * GPU vertex wave shader for WildLand's ocean mesh (via Material.onBeforeCompile),
 * preserving Three.js lighting/shadows/fog/vertexColors with a full CPU fallback path.
 */
export class OceanShaderSystem {
  /**
   * @param {THREE.Mesh | null} oceanMesh
   * @param {Float32Array | null} oceanBaseY
   * @param {{ forceCpuFallback?: boolean }} [options]
   */
  constructor(oceanMesh, oceanBaseY = null, { forceCpuFallback = false } = {}) {
    this.oceanMesh = oceanMesh || null;
    this.oceanBaseY = oceanBaseY || null;
    this.uniforms = {
      uOceanTime: { value: 0 },
    };
    this.useGpuShader = false;

    if (!forceCpuFallback && this.oceanMesh?.material) {
      this._attachGpuShader(this.oceanMesh.material);
    }
  }

  _attachGpuShader(material) {
    try {
      const uniformsRef = this.uniforms;
      material.customProgramCacheKey = () => 'wildland_ocean_swell_v1';
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uOceanTime = uniformsRef.uOceanTime;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nuniform float uOceanTime;'
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float oceanDist = length(transformed.xz);
            if (oceanDist < 110.0) {
              float oceanSwell = sin(oceanDist * 0.25 - uOceanTime * 1.6) * 0.06
                               + cos(transformed.x * 0.14 + transformed.z * 0.14 + uOceanTime * 1.1) * 0.04;
              transformed.y += oceanSwell;
            }`
          );
      };
      material.needsUpdate = true;
      this.useGpuShader = true;
    } catch {
      this.useGpuShader = false;
    }
  }

  /**
   * Advances wave animation on GPU (zero JS loops) or falls back to CPU vertex swell.
   * @param {number} elapsed - Elapsed time in seconds.
   * @param {boolean} [reducedMotion=false]
   * @param {boolean} [forceCpu=false]
   */
  update(elapsed, reducedMotion = false, forceCpu = false) {
    if (this.useGpuShader && !forceCpu) {
      this.uniforms.uOceanTime.value = reducedMotion ? 0 : elapsed;
      return;
    }

    if (reducedMotion || !this.oceanMesh || !this.oceanBaseY) return;
    const posAttr = this.oceanMesh.geometry?.attributes?.position;
    if (!posAttr) return;

    for (let i = 0; i < posAttr.count; i += 1) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const dist = Math.hypot(x, z);
      if (dist < 110) {
        const swell =
          Math.sin(dist * 0.25 - elapsed * 1.6) * 0.06 +
          Math.cos(x * 0.14 + z * 0.14 + elapsed * 1.1) * 0.04;
        posAttr.setY(i, this.oceanBaseY[i] + swell);
      }
    }
    posAttr.needsUpdate = true;
  }

  dispose() {
    if (this.oceanMesh?.material) {
      this.oceanMesh.material.onBeforeCompile = () => {};
    }
    this.oceanMesh = null;
    this.oceanBaseY = null;
  }
}
