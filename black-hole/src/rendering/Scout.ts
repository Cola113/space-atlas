import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Euler, Float32BufferAttribute,
  SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Horizon survey craft. +X is forward, +Y dorsal, +Z starboard. The same
// indexed surface is used for the close view and bent-ray intersections.
const ceramic = 0, keel = 1, gold = 2, alloy = 3, glass = 4, blue = 5, cells = 6, orange = 7, lamp = 8, black = 9;
type Point = [number, number, number];
type Ring = [x: number, halfHeight: number, halfWidth: number, y: number];
const halfPi = Math.PI / 2;
const axial: Point = [0, 0, -halfPi];

function loft(rings: Ring[], sides = 24, power = .84) {
  const xyz: number[] = [], ix: number[] = [];
  const rounded = (v: number) => Math.sign(v) * Math.abs(v) ** power;
  for (const [i, [x, h, w, y]] of rings.entries()) {
    for (let j = 0; j < sides; j++) {
      const a = 2 * Math.PI * j / sides;
      xyz.push(x, y + rounded(Math.cos(a)) * h, rounded(Math.sin(a)) * w);
      if (!i) continue;
      const k = (i - 1) * sides + j;
      const n = (i - 1) * sides + (j + 1) % sides;
      ix.push(k, n, k + sides, n, n + sides, k + sides);
    }
  }
  // Close the two end rings. Oblique rays in the magnifier and a near-
  // edge-on view in the disk must not see through the ends of a panel.
  const tip = (rings.length-1)*sides;
  for (let j=1;j<sides-1;j++) ix.push(0,j+1,j, tip,tip+j,tip+j+1);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

let surface: BufferGeometry | undefined;
export function scoutSurface() {
  return surface ??= createScoutGeometry();
}

export function createScoutGeometry() {
  const xyz: number[] = [], normals: number[] = [], finish: number[] = [], indices: number[] = [];
  function add(g: BufferGeometry, id: number, centre: Point = [0,0,0], angle: Point = [0,0,0]) {
    const rotation = new Euler(...angle);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    const v = new Vector3();
    const base = xyz.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyEuler(rotation);
      xyz.push(v.x + centre[0], v.y + centre[1], v.z + centre[2]);
      v.fromBufferAttribute(n, i).applyEuler(rotation);
      normals.push(v.x, v.y, v.z);
      finish.push(id);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) indices.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) indices.push(base + i);
    g.dispose();
  }
  const box = (size: Point, at: Point, id: number, rot: Point = [0,0,0], bevel = 0) =>
    add(bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new BoxGeometry(...size), id, at, rot);
  const drum = (at: Point, r: number, length: number, id: number, front = r, rot = axial, segments = 24) =>
    add(new CylinderGeometry(front, r, length, segments), id, at, rot);
  const trim = (at: Point, r: number, width: number, id: number, rot: Point = [0,halfPi,0]) =>
    add(new TorusGeometry(r, width, 6, 24), id, at, rot);
  const dome = (at: Point, size: Point, id: number) =>
    add(new SphereGeometry(1, 22, 12).scale(...size), id, at);

  // Layered ceramic pressure hull with an upswept nose, ventral heatshield,
  // and a continuous dark gasket under the panoramic flight deck.
  add(loft([[-.766,.022,.019,0],[-.752,.168,.192,0],[-.58,.198,.229,.005],
    [-.38,.203,.246,.002],[.04,.195,.238,0],[.32,.162,.206,-.006],
    [.58,.131,.177,-.019],[.78,.103,.132,-.045],[.918,.058,.064,-.05],[.958,.015,.017,-.044]]), ceramic);
  add(loft([[-.761,.08,.18,-.093],[-.54,.109,.221,-.103],[-.1,.10,.231,-.106],
    [.49,.08,.18,-.088],[.82,.048,.104,-.095],[.948,.014,.024,-.056]]), keel);
  add(loft([[.857,.077,.098,-.048],[.921,.062,.066,-.05],[.977,.038,.036,-.045],[.992,.003,.003,-.043]]), orange);
  add(loft([[.062,.081,.14,.136],[.163,.151,.17,.110],[.297,.168,.178,.100],
    [.484,.14,.151,.076],[.649,.069,.108,.052],[.699,.011,.063,.063]]), keel);
  add(loft([[.101,.046,.124,.171],[.16,.132,.143,.125],[.24,.181,.166,.110],
    [.30,.185,.169,.115],[.43,.166,.155,.098],[.525,.143,.137,.076],
    [.63,.102,.108,.061],[.702,.036,.065,.063]]), glass);
  add(loft([[.22,.185,.171,.11],[.238,.19,.173,.11]]), alloy);
  add(loft([[.478,.162,.155,.089],[.489,.161,.154,.086]]), alloy);
  add(loft([[-.579,.204,.237,.005],[-.504,.209,.243,.005]]), orange);
  add(loft([[-.501,.206,.239,.005],[-.489,.206,.243,.005]]), gold);
  add(loft([[-.754,.166,.191,0],[-.711,.185,.207,.002]]), alloy);

  // Dorsal signal lantern, docking frame and belly instruments.
  drum([-.135,.194,0],.134,.052,keel,.134,[0,0,0]);
  drum([-.135,.225,0],.111,.029,gold,.116,[0,0,0]);
  trim([-.135,.244,0],.098,.012,alloy,[halfPi,0,0]);
  dome([-.135,.246,0],[.087,.082,.087],lamp);
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * i / 4;
    drum([-.135 + .122 * Math.cos(a),.22,.122 * Math.sin(a)],.006,.011,alloy,.006,[0,0,0],6);
  }
  box([.27,.035,.158],[-.46,-.209,0],alloy,[0,0,0],.012);
  box([.218,.012,.109],[-.46,-.229,0],keel);
  for (let i=0;i<5;i++) box([.018,.009,.095],[-.542+i*.041,-.236,0],alloy);
  for (const [x, r] of [[.33,.095],[-.03,.076]]) {
    drum([x,-.18,0],r,.067,alloy,r,[0,0,0]);
    drum([x,-.219,0],r*.76,.018,black,r*.76,[0,0,0]);
    trim([x,-.228,0],r*.62,.003,gold,[halfPi,0,0]);
    dome([x,-.226,0],[r*.53,r*.31,r*.53],glass);
  }

  // Swept lifting surfaces. Cross-sections follow the span instead of
  // clipping a plane with an alpha image. Ailerons and fins are solids.
  for (const side of [-1,1]) {
    const z = (d: number) => side * d;
    // Sweep by moving each foil cross-section back along the hull.
    function foil(stations: [number,number,number,number,number][], mat: number) {
      const geo = loft(stations.map(([s,x0,x1,h,y]) => [s,h,(x1-x0)/2,y]), 16, .47);
      geo.rotateY(-side * halfPi);
      const p = geo.getAttribute('position');
      for (let i=0;i<p.count;i++) {
        const [,x0,x1] = stations[Math.floor(i/16)];
        p.setX(i,p.getX(i)+(x0+x1)/2);
      }
      geo.computeVertexNormals();
      add(geo,mat);
    }
    foil([[.12,-.67,.51,.088,-.018],[.34,-.718,.205,.063,-.036],
      [.61,-.73,-.142,.044,-.035],[.87,-.682,-.47,.029,.004],[.942,-.632,-.574,.015,.026]], ceramic);
    foil([[.302,-.635,.091,.007,.028],[.615,-.656,-.264,.009,.006],[.824,-.623,-.506,.008,.024]], cells);
    foil([[.312,.146,.197,.008,.019],[.61,-.218,-.168,.008,-.001],[.872,-.528,-.489,.005,.026]], orange);
    foil([[.195,-.653,.333,.017,-.096],[.601,-.683,-.171,.012,-.077],[.873,-.644,-.492,.009,-.022]], keel);
    // Engine shoulders, sensor pods, dorsal stabilisers.
    add(loft([[-.803,.098,.097,.013],[-.688,.114,.115,.019],[-.41,.111,.108,.023],
      [-.16,.094,.09,.012],[.064,.053,.061,.004],[.143,.006,.012,0]],18),ceramic,[0,0,z(.365)]);
    box([.38,.086,.12],[-.488,.105,z(.356)],alloy,[0,0,0],.029);
    for (let i=0;i<5;i++) box([.027,.019,.089],[-.61+i*.054,.149,z(.356)],keel,[0,0,-.20]);
    drum([-.804,.015,z(.365)],.109,.09,keel,.104);
    drum([-.859,.015,z(.365)],.103,.06,alloy,.096);
    drum([-.896,.015,z(.365)],.091,.026,black);
    trim([-.904,.015,z(.365)],.092,.009,gold);
    trim([-.909,.015,z(.365)],.062,.007,blue);
    drum([-.911,.015,z(.365)],.04,.006,keel);
    const fin = loft([[0,.026,.214,0],[.209,.019,.129,.008],[.302,.012,.062,.017]], 12, .48);
    const points = fin.getAttribute('position');
    for (let i=0;i<points.count;i++) {
      const span = points.getX(i), h = points.getY(i), chord = points.getZ(i);
      points.setXYZ(i,-.545 + chord - .49*span,.08+.9*span,z(.404+.43*span+h));
    }
    fin.computeVertexNormals(); add(fin,ceramic);
    box([.134,.03,.034],[-.69,.348,z(.546)],orange,[side*.37,0,0],.009);
    drum([-.611,.027,z(.922)],.025,.165,alloy,.016,axial,12);
    dome([-.521,.027,z(.922)],[.027,.016,.016],side > 0 ? blue : orange);
    // Heat exchangers, lateral scan lights and inset ceramic hatches.
    box([.219,.076,.041],[-.257,.027,z(.24)],keel,[0,0,0],.012);
    for (let j=0;j<5;j++) box([.012,.057,.011],[-.343+j*.043,.027,z(.263)],alloy,[0,0,-.16]);
    // Louvered thermal panels, repeated on each wing shoulder.
    box([.195,.025,.072],[-.121,.099,z(.36)],keel,[0,0,-.17],.008);
    for (let i=0;i<4;i++) box([.019,.009,.052],[-.187+.042*i,.124-.007*i,z(.36)],alloy,[0,0,-.15]);
    box([.175,.025,.028],[.536,.010,z(.178)],alloy,[0,side*.154,0],.006);
    box([.125,.013,.031],[.543,.010,z(.178)],keel,[0,side*.154,0]);
    box([.22,.038,.031],[.222,.032,z(.219)],keel,[0,side*.112,0],.008);
    box([.174,.013,.038],[.217,.032,z(.219)],blue,[0,side*.112,0]);
    box([.118,.025,.073],[-.337,.2,z(.079)],alloy,[0,0,0],.006);
    box([.078,.014,.054],[-.337,.214,z(.079)],gold);
  }

  // Aft fairing and nested, unlit engine bells. The blue rings are guide
  // lights, not an exhaust jet: this is an unpowered geodesic experiment.
  drum([-.763,0,0],.169,.072,keel);
  drum([-.829,0,0],.157,.089,alloy,.145);
  drum([-.881,0,0],.143,.037,black);
  trim([-.894,0,0],.146,.012,gold);
  trim([-.90,0,0],.105,.009,blue);
  drum([-.906,0,0],.069,.016,keel);
  for (let i=0;i<12;i++) {
    const a = Math.PI*i/6;
    box([.029,.041,.013],[-.899,.126*Math.cos(a),.126*Math.sin(a)],alloy,[a,0,0]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('finish',new Float32BufferAttribute(finish,1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
