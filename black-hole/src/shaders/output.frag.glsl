uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomAmount;
uniform float uExposure;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 c=max(vec3(0.),(texture(uScene,vUv).rgb+texture(uBloom,vUv).rgb*uBloomAmount)*uExposure);
  vec3 color=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  // Linear HDR through every preceding pass. Encode sRGB once here.
  outColor=vec4(mix(color*12.92,1.055*pow(color,vec3(1./2.4))-.055,step(vec3(.0031308),color)),1.);
}
