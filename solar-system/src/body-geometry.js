import * as THREE from 'three';

const decodedRadialGrids = new WeakMap();

function toBytes(raw) {
  return raw instanceof Uint8Array ? raw : Uint8Array.from(atob(raw), ch => ch.charCodeAt(0));
}

function radialGridValues(radialShape) {
  let values = decodedRadialGrids.get(radialShape);
  if (values) return values;
  const bytes = toBytes(radialShape.radiiU16);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.byteLength / 2;
  values = new Float32Array(count);
  for (let i = 0; i < count; i++) values[i] = view.getUint16(i * 2, true) / 65535;
  decodedRadialGrids.set(radialShape, values);
  return values;
}

function sampleRadialAtLatLon(radialShape, lat, lon) {
  const { width, height } = radialShape;
  const values = radialGridValues(radialShape);
  const clampedLat = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, lat));
  const fy = (clampedLat / Math.PI + 0.5) * (height - 1);
  const iy0 = Math.min(height - 2, Math.max(0, Math.floor(fy)));
  const iy1 = iy0 + 1;
  const ty = fy - iy0;
  const u = ((lon / (Math.PI * 2) + 0.5) % 1 + 1) % 1;
  const fx = u * width;
  const ix0 = Math.floor(fx) % width;
  const ix1 = (ix0 + 1) % width;
  const tx = fx - Math.floor(fx);
  const r00 = values[iy0 * width + ix0];
  const r01 = values[iy0 * width + ix1];
  const r10 = values[iy1 * width + ix0];
  const r11 = values[iy1 * width + ix1];
  return (r00 * (1 - tx) + r01 * tx) * (1 - ty) + (r10 * (1 - tx) + r11 * tx) * ty;
}

export function sampleRadialRadius(radialShape, x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  const nx = x / len, ny = y / len, nz = z / len;
  const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
  const lon = Math.atan2(-nz, nx);
  return sampleRadialAtLatLon(radialShape, lat, lon);
}

function radialPointAtLatLon(radialShape, lat, lon) {
  const r = sampleRadialAtLatLon(radialShape, lat, lon);
  const cl = Math.cos(lat);
  return [r * cl * Math.cos(lon), r * Math.sin(lat), -r * cl * Math.sin(lon)];
}

export function sampleRadialNormal(radialShape, x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  const nx = x / len, ny = y / len, nz = z / len;
  if (Math.abs(ny) > 0.9999) return [0, ny >= 0 ? 1 : -1, 0];
  const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
  const lon = Math.atan2(-nz, nx);
  const dLat = Math.PI / ((radialShape.height - 1) * 2);
  const dLon = (Math.PI * 2) / (radialShape.width * 2);
  const [ex, ey, ez] = radialPointAtLatLon(radialShape, lat, lon + dLon);
  const [wx, wy, wz] = radialPointAtLatLon(radialShape, lat, lon - dLon);
  const [px, py, pz] = radialPointAtLatLon(radialShape, Math.min(Math.PI / 2, lat + dLat), lon);
  const [sx, sy, sz] = radialPointAtLatLon(radialShape, Math.max(-Math.PI / 2, lat - dLat), lon);
  const ax = ex - wx, ay = ey - wy, az = ez - wz;
  const bx = px - sx, by = py - sy, bz = pz - sz;
  // East x North points outward in Three.js (+X=0E, +Y=+90N, -Z=90E).
  const vx = ay * bz - az * by;
  const vy = az * bx - ax * bz;
  const vz = ax * by - ay * bx;
  const nLen = Math.hypot(vx, vy, vz);
  if (nLen < 1e-10) return [nx, ny, nz];
  return [vx / nLen, vy / nLen, vz / nLen];
}

// Surface features must be placed with the same per-axis scaling or radial shape model
// the mesh uses, or markers float above or sink inside irregular terrain.
export function shapeSurfacePoint(body, point) {
  if (body.radialShape) {
    const len = point.length() || 1;
    const ux = point.x / len, uy = point.y / len, uz = point.z / len;
    const r = sampleRadialRadius(body.radialShape, ux, uy, uz);
    return point.set(ux * r, uy * r, uz * r);
  }
  const [sx, sy, sz] = body.shape || [1, 1, 1];
  return point.set(point.x * sx, point.y * sy, point.z * sz);
}

// The outward normal of the ellipsoid or radial PDS shape model.
// On a flattened or irregular globe this is not the radius vector, and a camera placed
// along the radius looks at the marker off-axis. Mutates `point`: pass a clone when kept.
export function shapeSurfaceNormal(body, point) {
  if (body.radialShape) {
    const [nx, ny, nz] = sampleRadialNormal(body.radialShape, point.x, point.y, point.z);
    return point.set(nx, ny, nz).normalize();
  }
  const [sx, sy, sz] = body.shape || [1, 1, 1];
  return point.set(point.x / (sx * sx), point.y / (sy * sy), point.z / (sz * sz)).normalize();
}

// The globe is a sphere moved by a linear map, so its normals are that map's inverse
// transpose applied to the sphere's own normals — not a per-face average. Recomputing
// them with `computeVertexNormals` is what put a meridian line on every shaped body: the
// sphere's texture seam is a duplicated column of vertices, and a per-face average gives
// those two columns different normals (up to three degrees apart, and degenerate at the
// poles, where the triangle fan collapses), so a crease runs pole to pole exactly where
// the texture wraps. The transform below depends only on the vertex, so the twins come
// out identical, and it is the exact ellipsoid normal rather than a faceted approximation.
//
// With the equatorial ridge the map is no longer linear: the ridge multiplies the
// equatorial components by m(y) = 1 + height * exp(-(y/width)²) before the same per-axis
// scaling. Its Jacobian is still diagonal except for one row, and the inverse transpose
// of that is the closed form worked out below, with m' = dm/dy.
export function createBodyGeometry(body, sphere) {
  if (body.plateMesh) {
    const { positionsI16, indicesU16 } = body.plateMesh;
    const coordinates = toBytes(positionsI16);
    const faces = toBytes(indicesU16);
    const positionView = new DataView(coordinates.buffer, coordinates.byteOffset, coordinates.byteLength);
    const indexView = new DataView(faces.buffer, faces.byteOffset, faces.byteLength);
    const positions = Float32Array.from({length:coordinates.byteLength / 2}, (_, i) => positionView.getInt16(i * 2, true) / 32767);
    const indices = Uint16Array.from({length:faces.byteLength / 2}, (_, i) => indexView.getUint16(i * 2, true));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
    geometry.computeVertexNormals();
    if (body.plateMesh.uvU16) {
      // The two polar projections have separate UV islands, one per lobe.
      const bytes = toBytes(body.plateMesh.uvU16);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const uv = geometry.attributes.uv.array;
      for (let i = 0; i < uv.length; i++) uv[i] = view.getUint16(2 * i, true) / 65535;
    } else if (body.id === 'eros') {
      // The DSK has no colour product. Use cylindrical longitude about the long
      // axis for the illustrative grain. Unwrap each triangle across the seam
      // *after* calculating shared vertex normals on the measured mesh.
      const unwrapped = geometry.toNonIndexed();
      geometry.dispose();
      const { position: points, uv } = unwrapped.attributes;
      for (let i = 0; i < points.count; i += 3) {
        const longitudes = [i, i + 1, i + 2].map(k => .5 + Math.atan2(points.getZ(k), points.getY(k)) / (2 * Math.PI));
        const seam = Math.max(...longitudes) - Math.min(...longitudes) > .5;
        longitudes.forEach((u, j) => uv.setXY(i + j, seam && u < .5 ? u + 1 : u, .5 + .5 * points.getX(i + j)));
      }
      unwrapped.computeBoundingSphere();
      return unwrapped;
    }
    geometry.computeBoundingSphere();
    return geometry;
  }
  if (body.radialShape) {
    const geometry = sphere.clone();
    const points = geometry.attributes.position;
    const normals = geometry.attributes.normal;
    for (let i = 0; i < points.count; i++) {
      const ux = points.getX(i), uy = points.getY(i), uz = points.getZ(i);
      const r = sampleRadialRadius(body.radialShape, ux, uy, uz);
      points.setXYZ(i, ux * r, uy * r, uz * r);
      const [nx, ny, nz] = sampleRadialNormal(body.radialShape, ux, uy, uz);
      normals.setXYZ(i, nx, ny, nz);
    }
    points.needsUpdate = true;
    normals.needsUpdate = true;
    geometry.computeBoundingSphere();
    return geometry;
  }
  if (!body.shape && !body.ridge) return sphere;
  const geometry = sphere.clone();
  const points = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const [sx, sy, sz] = body.shape || [1, 1, 1];
  const height = body.ridge?.height || 0, width = body.ridge?.width || 1;
  const normalization = 1 + height;
  for (let i = 0; i < points.count; i++) {
    const latitude = points.getY(i);
    const ridge = height ? height * Math.exp(-Math.pow(latitude / width, 2)) : 0;
    const equatorial = 1 + ridge;
    const slope = height ? -2 * latitude * ridge / (width * width) : 0;
    points.setXYZ(i, points.getX(i) * sx * equatorial / normalization,
      latitude * sy / normalization, points.getZ(i) * sz * equatorial / normalization);
    const nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i);
    // The unit sphere's normal is its position, so 1 - y² is nx² + nz².
    const vx = nx / (sx * equatorial);
    const vy = (ny - slope * (nx * nx + nz * nz) / equatorial) / sy;
    const vz = nz / (sz * equatorial);
    const length = Math.hypot(vx, vy, vz) || 1;
    normals.setXYZ(i, vx / length, vy / length, vz / length);
  }
  // The normals are written from the positions, so they have to be marked.
  normals.needsUpdate = true;
  geometry.computeBoundingSphere();
  return geometry;
}

export function createNarrowRing(body) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(body.radius * body.rings.inner, body.radius * body.rings.outer, 192),
    // A small display fill keeps the thin ring legible at grazing sunlight.
    new THREE.MeshStandardMaterial({color: '#c5c5bf', emissive: '#aabbb3', emissiveIntensity: .09,
      roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: .72, depthWrite: false}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.userData.bodyId = body.id;
  return ring;
}
