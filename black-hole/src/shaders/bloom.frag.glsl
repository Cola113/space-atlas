uniform sampler2D uSource;
uniform sampler2D uCoarser;
uniform vec2 uTexel;
uniform float uThreshold;
uniform bool uUpsample;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 h=uTexel*.5;
  vec3 a=texture(uSource,vUv+vec2(-h.x,-h.y)).rgb;
  vec3 b=texture(uSource,vUv+vec2(-h.x,h.y)).rgb;
  vec3 c=texture(uSource,vUv+vec2(h.x,-h.y)).rgb;
  vec3 d=texture(uSource,vUv+h).rgb;
  vec3 result=(a+b+c+d+4.*texture(uSource,vUv).rgb)/8.;
  if (uThreshold>0.) {
    float brightness=max(max(result.r,result.g),result.b);
    float excess=max(0.,brightness-uThreshold);
    result*=excess/max(.08,brightness);
  }
  if(uUpsample) result=result*.58+texture(uCoarser,vUv).rgb*.42;
  outColor=vec4(result,1.);
}
