import { DataTexture, FloatType, NearestFilter, RGBAFormat, Vector3, type BufferGeometry } from 'three';

// Threaded bounding-volume hierarchy. Each node has min/escape and max/count.
// Six texels per indexed triangle: A, B-A, C-A and the three shading normals.
// The texture contains geometry only, never a projected image of the craft.
export function packScout(geometry: BufferGeometry) {
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
  const finish = geometry.getAttribute('finish'), ix = geometry.getIndex()!;
  const points = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
  const faces = [];
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i), b = ix.getX(i+1), c = ix.getX(i+2);
    const ab = points[b].clone().sub(points[a]), ac = points[c].clone().sub(points[a]);
    if (ab.clone().cross(ac).lengthSq() < 1e-20) continue;
    const centre = points[a].clone().add(points[b]).add(points[c]).multiplyScalar(1/3);
    faces.push({a,b,c,ab,ac,centre});
  }
  type Face = (typeof faces)[number];
  const data: number[] = [];
  const vec = (p: Vector3, w = 0) => data.push(p.x,p.y,p.z,w);
  const normal = (i: number) => data.push(n.getX(i),n.getY(i),n.getZ(i),0);
  function node(list: Face[]) {
    const low = new Vector3(Infinity,Infinity,Infinity);
    const high = new Vector3(-Infinity,-Infinity,-Infinity);
    for (const {a,b,c} of list) {
      low.min(points[a]).min(points[b]).min(points[c]);
      high.max(points[a]).max(points[b]).max(points[c]);
    }
    const escape = data.length + 3;
    const leaf = list.length <= 6;
    vec(low.addScalar(-.00001)); vec(high.addScalar(.00001), leaf ? list.length : 0);
    if (leaf) {
      for (const {a,b,c,ab,ac} of list) {
        vec(points[a], finish.getX(a)); vec(ab); vec(ac);
        normal(a); normal(b); normal(c);
      }
    } else {
      const d = high.sub(low);
      const axis = d.x > d.y ? d.x > d.z ? 'x' : 'z' : d.y > d.z ? 'y' : 'z';
      list.sort((a,b) => a.centre[axis] - b.centre[axis]);
      const mid = list.length >> 1;
      node(list.slice(0,mid)); node(list.slice(mid));
    }
    data[escape] = data.length / 4;
  }
  node(faces);
  const width = 512, height = Math.ceil(data.length / (width * 4));
  const pixels = new Float32Array(width * height * 4);
  pixels.set(data);
  const texture = new DataTexture(pixels,width,height,RGBAFormat,FloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
