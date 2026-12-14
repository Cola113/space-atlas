import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { scoutSurface } from '../src/rendering/Scout';
import { packScout } from '../src/rendering/ScoutBVH';

test('the flight and model viewer share one solid, bounded spacecraft', () => {
  const hull = scoutSurface();
  assert.equal(hull, scoutSurface());
  hull.computeBoundingBox();
  const {min,max} = hull.boundingBox!;
  assert.ok(min.x < -.85 && max.x > .9 && min.y < -.20 && max.y > .30);
  assert.ok(min.z < -.90 && max.z > .90);
  const p = hull.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    // The shader and the inverse-radius cull use origin-centred bounds.
    assert.ok(v.fromBufferAttribute(p,i).lengthSq() < 1.61);
  }
});

test('stackless ray traversal preserves the mesh, materials and subtree bounds', () => {
  const hull = scoutSurface();
  const p = hull.getAttribute('position'), n = hull.getAttribute('normal');
  const m = hull.getAttribute('finish'), ix = hull.index!;
  const tree = packScout(hull);
  const data = tree.image.data as Float32Array;
  assert.equal(tree.image.width, 512);
  assert.ok(Number.isInteger(data[3]) && 4*data[3] <= data.length);
  const expected = new Map<string,number>();
  function key(a: Vector3, ab: Vector3, ac: Vector3, material: number) {
    return [...a,...ab,...ac,material].map(Math.fround).join(',');
  }
  const vertex = (i: number) => new Vector3().fromBufferAttribute(p,i);
  for (let j = 0; j < ix.count; j += 3) {
    const i = ix.getX(j), a = vertex(i);
    const ab = vertex(ix.getX(j+1)).sub(a), ac = vertex(ix.getX(j+2)).sub(a);
    if (ab.clone().cross(ac).lengthSq() < 1e-20) continue;
    const label = key(a,ab,ac,m.getX(i));
    expected.set(label,(expected.get(label) ?? 0)+1);
    assert.ok(Number.isFinite(n.getX(i)));
  }
  const read = (i: number) => new Vector3().fromArray(data,4*i);
  const checkBounds = (min: Vector3, max: Vector3, v: Vector3) => {
    assert.ok(v.x >= min.x && v.y >= min.y && v.z >= min.z);
    assert.ok(v.x <= max.x && v.y <= max.y && v.z <= max.z);
  };
  let checked = 0;
  function check(index: number, parentMin: Vector3, parentMax: Vector3): number {
    const min = read(index), max = read(index+1);
    checkBounds(parentMin,parentMax,min); checkBounds(parentMin,parentMax,max);
    const next = data[4*index+3], count = data[4*index+7];
    assert.ok(next > index+2 && next <= data[3]);
    assert.ok(Number.isInteger(count) && count >= 0 && count <= 6);
    index += 2;
    if (!count) {
      index = check(index,min,max);
      index = check(index,min,max);
    }
    for (let j = 0; j < count; j++, index += 6) {
      const a = read(index), ab = read(index+1), ac = read(index+2);
      checkBounds(min,max,a);
      checkBounds(min,max,ab.clone().add(a));
      checkBounds(min,max,ac.clone().add(a));
      const label = key(a,ab,ac,data[4*index+3]);
      const matches = expected.get(label);
      assert.ok(matches);
      if (matches === 1) expected.delete(label);
      else expected.set(label,matches-1);
      for (let k = 3; k <= 5; k++) assert.ok(Math.abs(read(index+k).length()-1) < 1e-5);
      checked++;
    }
    assert.equal(index,next);
    return next;
  }
  check(0,new Vector3(-2,-2,-2),new Vector3(2,2,2));
  assert.equal(expected.size,0);
  assert.ok(checked > 1000);
  tree.dispose();
});
