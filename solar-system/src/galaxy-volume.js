import * as THREE from 'three';
import densitySource from './galaxy-density.frag.glsl?raw';
import volumeSource from './galaxy-volume.frag.glsl?raw';
import { SUN_RADIUS_LY } from './galaxy-catalog.js';

export function createGalaxyVolume(renderer, scene, center, bar, winding, compact) {
  // Cache the face-on distribution only. The light path changes with the camera.
  const size = Math.min(compact ? 2048 : 4096, renderer.capabilities.maxTextureSize);
  const target = new THREE.WebGLRenderTarget(size,size,{
    depthBuffer:false, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter,
  });
  const geometry = new THREE.PlaneGeometry(2,2);
  const bake = new THREE.ShaderMaterial({
    uniforms: { bar:{value:bar}, winding:{value:winding}, sunRadius:{value:SUN_RADIUS_LY/1000} },
    vertexShader: `varying vec2 plane;
      void main() { plane = position.xy; gl_Position = vec4(position.xy,0.,1.); }`,
    fragmentShader:densitySource,
    depthTest:false, depthWrite:false,
  });
  const quad = new THREE.Mesh(geometry,bake);
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad,new THREE.Camera());
  renderer.setRenderTarget(previous);
  bake.dispose();

  const uniforms = {
    density:{value:target.texture}, eye:{value:new THREE.Vector3()}, bar:{value:bar},
    exposure:{value:1}, fidelity:{value:1}, pixelFootprint:{value:1},
  };
  quad.material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader:`varying vec3 ray;
      void main() {
        vec2 ndc = position.xy + projectionMatrix[2].xy;
        vec3 viewRay = vec3(ndc.x/projectionMatrix[0][0],ndc.y/projectionMatrix[1][1],-1.);
        ray = viewRay * mat3(viewMatrix);
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader:volumeSource,
    depthTest:false, depthWrite:false, transparent:true, blending:THREE.AdditiveBlending,
  });
  quad.renderOrder = -10;
  scene.add(quad);
  return {
    density: target.texture,
    update(camera, wide, moving) {
      uniforms.eye.value.copy(camera.position).sub(center).multiplyScalar(.001);
      uniforms.fidelity.value = moving ? .55 : 1.25;
      uniforms.exposure.value = .12+.88*wide;
      uniforms.pixelFootprint.value = size/124 * 2*Math.tan(camera.fov*Math.PI/360) / renderer.domElement.height;
    },
    dispose() { target.dispose(); },
  };
}
