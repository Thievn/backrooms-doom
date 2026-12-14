import * as THREE from 'three';

const vert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const frag = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform vec2 resolution;
  uniform float time;
  uniform float exposure;
  uniform float grain;
  uniform float vignette;
  uniform float aberration;
  uniform float warp;
  uniform float damage;
  uniform float sanity;
  uniform vec3 grade;
  varying vec2 vUv;

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec2 uv = vUv;
    float wobble = warp * sin(uv.y * 42.0 + time * 7.0);
    uv.x += wobble;
    uv.y += warp * 0.35 * sin(uv.x * 18.0 - time * 3.0);
    vec2 off = (uv - 0.5) * aberration;
    float r = texture2D(tDiffuse, uv + off).r;
    float g = texture2D(tDiffuse, uv).g;
    float b = texture2D(tDiffuse, uv - off).b;
    vec3 color = vec3(r, g, b);
    color *= exposure * grade;
    color = aces(color);
    float vig = smoothstep(0.25, 1.12, length((vUv - 0.5) * vec2(1.2, 1.05)));
    color *= mix(1.0, 1.0 - vignette, vig);
    color = mix(color, vec3(0.55, 0.02, 0.015), damage * 0.55);
    float scan = sin(vUv.y * resolution.y * 3.14159) * 0.012 * (0.4 + sanity);
    color -= scan;
    float n = hash(vUv * resolution + fract(time) * 17.13) - 0.5;
    color += n * grain;
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export function createPost(renderer) {
  const rt = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    colorSpace: THREE.LinearSRGBColorSpace,
  });
  rt.texture.minFilter = THREE.LinearFilter;
  rt.texture.magFilter = THREE.LinearFilter;
  rt.texture.generateMipmaps = false;
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const uniforms = {
    tDiffuse: { value: rt.texture },
    resolution: { value: new THREE.Vector2(2, 2) },
    time: { value: 0 },
    exposure: { value: 1.12 },
    grain: { value: 0.045 },
    vignette: { value: 0.62 },
    aberration: { value: 0.0012 },
    warp: { value: 0 },
    damage: { value: 0 },
    sanity: { value: 0 },
    grade: { value: new THREE.Vector3(1.05, 1.01, 0.9) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);

  return {
    uniforms,
    setSize(w, h) {
      rt.setSize(w, h);
      uniforms.resolution.value.set(w, h);
    },
    render(world, worldCamera) {
      renderer.setRenderTarget(rt);
      renderer.render(world, worldCamera);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    dispose() {
      rt.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
