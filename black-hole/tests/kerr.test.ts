import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blackbodyColors } from '../src/simulation/blackbody';
import { diskProfile } from '../src/simulation/disk-profile';
import { criticalShadow, kerrRadii, massUnits } from '../src/simulation/kerr';
import { TimelikeGeodesic } from '../src/simulation/Probe';

const close = (actual: number, expected: number, tolerance = 1e-12) =>
  assert.ok(Math.abs(actual-expected) < tolerance, `${actual} differs from ${expected}`);

test('Kerr radii match independently solved marginal-stability and photon equations', () => {
  // scipy brentq roots of r²−6r+8a√r−3a² and r²−3r±2a√r in M units.
  for (const [a, h, isco, pro, retro] of [
    [0, 1, 3, 1.5, 1.5],
    [.5, .9330127018922193, 2.116501264765413, 1.1736481776669305, 1.7660444431189768],
    [.94, .6705872210923198, 1.0117965523502022, .7126221343513619, 1.9731830387415492],
    [.998, .5316069612585582, .6184853275875913, .5369546288399749, 1.9991109464239725],
  ]) {
    const r = kerrRadii(a);
    close(r.horizon,h);close(r.isco,isco);close(r.prograde,pro);close(r.retrograde,retro);
  }
  close(kerrRadii(1e-8).isco,3,1e-7);
});

test('equatorial far-field Kerr shadow shifts and flattens on the prograde edge', () => {
  close(criticalShadow(0, 0)[0], 2.598076211353316);
  close(criticalShadow(0, Math.PI)[0], -2.598076211353316);
  const a = .998, radii = kerrRadii(a);
  const left = criticalShadow(a,radii.prograde)[0], right = criticalShadow(a,radii.retrograde)[0];
  const height = 2*Math.max(...Array.from({length:1000},(_,i)=>
    criticalShadow(a,radii.prograde+(radii.retrograde-radii.prograde)*i/999)[1]));
  assert.ok(left > -1.1 && left < -1 && right > 3.49);
  assert.ok((right-left)/height > .85 && (right-left)/height < .92);
});

test('Kerr equatorial probes conserve the radial energy constraint and drag zero-Lz orbits', () => {
  for (const a of [.5,.94,.998]) {
    const orbit=new TimelikeGeodesic('radial',a);
    const e=orbit.energy;
    let last=orbit.read();
    for(let i=0;i<160&&!orbit.arrived;i++) {
      orbit.advance(.13);
      const current=orbit.read(),r=2*current.radius;
      const radial=((e*(r*r+a*a))**2-(r*r-2*r+a*a)*(r*r+(a*e)**2))/r**4;
      close(current.radialVelocity**2,radial,5e-8);
      assert.ok(current.angle>last.angle);
      assert.equal(orbit.energy,e);assert.equal(orbit.angularMomentum,0);
      last=current;
    }
    const isco=new TimelikeGeodesic('isco',a);
    isco.advance(20);
    close(isco.read().radius,kerrRadii(a).isco,1e-9);
  }
});

test('mass scales use the nominal solar gravitational parameter', () => {
  const ten=massUnits('stellar'),galactic=massUnits('sgr'),m87=massUnits('m87');
  close(ten.km,29.532500762,1e-8);
  close(ten.seconds,9.8509819e-5,1e-10);
  close(galactic.km,1.2698975327e7,.004);
  close(galactic.seconds,42.3592225,.0001);
  close(m87.km,1.9196125495e10,6);
  close(m87.seconds,64031.382,.1);
});

test('disk flux vanishes at ISCO, peaks outside and has a cooler outer edge', () => {
  for(const a of [0,.94,.998]){
    const profile=diskProfile(a);
    assert.equal(profile[0],0);assert.ok(profile[1]>0&&profile[1]<.18);
    assert.ok(profile.indexOf(1)>2 && profile.indexOf(1)<profile.length/2);
    assert.ok(profile.at(-1)!<.2);
  }
  const color=blackbodyColors();
  assert.ok(color[0]>color[1]&&color[1]>color[2],'Cool blackbody must be warm');
  assert.ok(color.at(-2)!>color.at(-4)!,'Hot blackbody must be blue weighted');
});
