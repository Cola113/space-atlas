// Shared surface finishes in linear light. The reflected studio sky and
// warm rim are illustrative lighting, not a disk irradiance calculation.
vec3 scoutFinish(vec3 p, vec3 n, vec3 eye, int m) {
  n = normalize(n);
  if (dot(n, eye) < 0.) n = -n;
  vec3 base = vec3(.67,.765,.85);
  float metallic = .09, gloss = 56.;
  vec3 emission = vec3(0.);
  if (m == 0) {
    // Segmented ceramic panels. Coordinates are locked to the hull.
    float gap = min(abs(fract((p.x+.08)*4.1) - .5),abs(fract(p.z*6.25+.5) - .5));
    base *= .45 + .55*smoothstep(.003,.014,gap);
    // Local contact shadows under the nacelles, canopy, beacon and fins.
    vec3 q = vec3(p.x,p.y,abs(p.z));
    float fillet = length(vec2(max(0.,abs(q.x+.38)-.39),q.z-.362));
    float root = smoothstep(.015,.146,fillet);
    float cabin = length((q-vec3(.331,.14,0.))*vec3(.52,1.,1.));
    float beaconR = length((q-vec3(-.135,.20,0.)).xz);
    float ao = mix(.54,1.,max(root,smoothstep(.03,.098,p.y)));
    ao *= .52+.48*smoothstep(.144,.206,cabin);
    ao *= .57+.43*smoothstep(.127,.192,beaconR);
    base *= ao;
    float band = abs(p.z) - .69;
    if (abs(band)<.031 && p.x<-.22 && p.y<.075) base=vec3(1.,.31,.031);
    if (p.y<-.077) base *= .52;
  } else if (m == 1) {
    base=vec3(.027,.046,.077); metallic=.46; gloss=82.;
    base *= .54 + .46*step(.042,min(fract(p.x*18.),fract(p.z*18.)));
  } else if (m == 2) {
    base=vec3(.98,.49,.095); metallic=.83; gloss=105.;
  } else if (m == 3) {
    base=vec3(.31,.40,.52); metallic=.78; gloss=74.;
  } else if (m == 4) {
    base=vec3(.004,.049,.096); metallic=.66; gloss=138.;
    emission=vec3(.0,.012,.028);
  } else if (m == 5 || m == 8) {
    base=vec3(.13,.76,.98);
    emission=(m==8 ? vec3(.34,3.1,5.5) : vec3(.035,.93,1.67));
  } else if (m == 6) {
    vec2 uv=vec2(p.x+.81*abs(p.z),abs(p.z))*vec2(13.,14.);
    vec2 edge=abs(fract(uv)-.5);
    vec3 photovoltaic=mix(vec3(.013,.047,.13),vec3(.022,.086,.193),fract(uv.x+.5*uv.y));
    float busbar=smoothstep(.46,.492,abs(fract(uv.x*3.)-.5));
    base=mix(photovoltaic,vec3(.26,.46,.61),max(.19*busbar,smoothstep(.438,.486,max(edge.x,edge.y))));
    metallic=.42; gloss=117.;
  } else if (m == 7) {
    base=vec3(1.,.199,.016); metallic=.28;
  } else {
    base=vec3(.008,.016,.029); metallic=.38;
  }
  vec3 r=reflect(-eye,n);
  vec3 key=normalize(vec3(.48,.81,.37));
  vec3 rim=normalize(vec3(-.75,.38,-.52));
  vec3 bounce=normalize(vec3(.58,-.54,-.49));
  float edge=pow(clamp(1.-dot(eye,n),0.,1.),3.);
  float keyLight=max(0.,dot(n,key));
  float warm=max(.0,dot(n,rim));
  float fill=max(.0,dot(n,bounce));
  vec3 diffuse=base*(vec3(.085,.138,.21)+keyLight*vec3(.96,.92,.85)
      +warm*vec3(1.15,.54,.17)+fill*vec3(.30,.405,.63));
  vec3 reflected=mix(vec3(.046,.082,.135),vec3(.59,.81,1.02),max(0.,r.y));
  reflected+=vec3(1.9,.79,.23)*smoothstep(.0,.16,-r.y)*smoothstep(-.42,-.27,r.y);
  reflected+=vec3(1.,1.24,1.4)*smoothstep(.926,.98,abs(r.z+.14*r.x));
  vec3 f0=mix(vec3(.035),base,metallic);
  if (m==6) {
    reflected*=vec3(.13,.21,.39);
    edge*=.32;
  } else if (m==4) {
    // Narrow white studio lights over a deep blue, curved glass reflection.
    reflected+=vec3(2.1,1.6,1.15)*smoothstep(.96,1.,1.-abs(r.y+.33*r.z-.46));
    reflected+=vec3(.18,.55,1.52)*smoothstep(.54,.59,r.y);
    f0+=vec3(.022);
  }
  vec3 highlights=vec3(1.,.93,.84)*pow(max(0.,dot(r,key)),gloss)*3.
      +vec3(1.,.59,.25)*pow(max(0.,dot(r,rim)),gloss*.5)*2.6;
  if (m==6) highlights*=.18;
  float beacon=exp(-58.*dot(p-vec3(-.135,.266,0.),p-vec3(-.135,.266,0.)));
  return emission+diffuse*(1.-.55*metallic)+(mix(f0,vec3(.76),edge)*reflected
       +highlights*mix(f0,vec3(.84),.31))+vec3(.0,.27,.75)*beacon;
}
