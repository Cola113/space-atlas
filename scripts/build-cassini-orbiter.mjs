// Usage: node scripts/build-cassini-orbiter.mjs /path/to/Cassini-Huygens-B.glb
// https://science.nasa.gov/3d-resources/cassini-huygens-b/
// NASA/JPL/Solar System Simulator, Michael Oberle. Orbiter only.
// Convert the original's 306 grey Draco meshes into one draw call. The
// palette is illustrative. No run-time Draco worker or network dependency.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const source=await readFile(process.argv[2]);
assert.equal(createHash('sha256').update(source).digest('hex'),
  '4d344d9cacc2558f88744dcc2493cb47590905baf539e12d98cb05db652788f7');
const end=20+source.readUInt32LE(12);
const gltf=JSON.parse(source.subarray(20,end));
assert.ok(gltf.nodes.every(n=>!(n.matrix || n.translation || n.rotation || n.scale)));
const binary=source.subarray(end+8);
// Three ships the standalone UMD decoder under an ESM package boundary.
const umd=await readFile(new URL(import.meta.resolve('three/addons/libs/draco/draco_decoder.js')),'utf8');
const draco=await runInNewContext(umd+'\nDracoDecoderModule()', {console,setTimeout});
const decoder=new draco.Decoder();
const positions=[], normals=[], colours=[], triangles=[];

function paint(mesh) {
  if([163,166,169,135,138,141,144,147,150,154,160].includes(mesh))return 0xe8e5dd;
  if([12,13,116,119,122,125,128,131].includes(mesh))return 0xdee4e6;
  if([16,64,70,73,76,99,114].includes(mesh))return 0x75614c;
  if([6,7,10,14,22,26,28,45,51,100,130,136].includes(mesh))return 0xd8903a;
  return [0x393e47,0x5e6165,0xd9ab61,0xbfc3be,0x30353d,0x926639,0x666058][mesh%7];
}
for (const node of gltf.nodes) {
  const [part]=gltf.meshes[node.mesh].primitives;
  const ext=part.extensions.KHR_draco_mesh_compression;
  const {byteOffset:offset=0,byteLength:size}=gltf.bufferViews[ext.bufferView];
  const bytes=new Int8Array(binary.buffer,binary.byteOffset+offset,size);
  const input=new draco.DecoderBuffer(), mesh=new draco.Mesh();
  input.Init(bytes,size);
  const status=decoder.DecodeBufferToMesh(input,mesh);
  assert.ok(status.ok() && mesh.num_points()===gltf.accessors[part.attributes.POSITION].count);
  const first=positions.length/3;
  for(const [key,array,range] of [['POSITION',positions,512],['NORMAL',normals,127]]) {
    const attribute=decoder.GetAttributeByUniqueId(mesh,ext.attributes[key]);
    const values=new draco.DracoFloat32Array();
    decoder.GetAttributeFloatForAllPoints(mesh,attribute,values);
    for(let i=0;i<values.size();i++) array.push(Math.round(values.GetValue(i)*range));
    draco.destroy(values);
  }
  // Smooth the faceted reflector on its existing paraboloid. The two skins
  // retain every original vertex, triangle and attachment; only the shading
  // normals change. Local coordinates here are the model's, not kilometres.
  if(node.mesh===163 || node.mesh===169) {
    for(let i=first*3;i<positions.length;i+=3){
      const x=-(positions[i]/512+.27)*.071;
      const y=-(positions[i+1]/512-.46)*.071;
      const f=(node.mesh===163?127:-127)/Math.hypot(x,y,1);
      normals[i]=Math.round(f*x);normals[i+1]=Math.round(f*y);normals[i+2]=Math.round(f);
    }
  }
  const colour=paint(node.mesh);
  for(let i=0;i<mesh.num_points();i++)colours.push(colour>>16,(colour>>8)&255,colour&255);
  const face=new draco.DracoInt32Array();
  for(let i=0;i<mesh.num_faces();i++){
    decoder.GetFaceFromMesh(mesh,i,face);
    for(let j=0;j<3;j++)triangles.push(first+face.GetValue(j));
  }
  for(const resource of [face,mesh,input])draco.destroy(resource);
}
draco.destroy(decoder);
const n=positions.length/3;
assert.ok(n<65536 && positions.every(v=>Math.abs(v)<32768));
const parts=[new Uint32Array([n]),new Int16Array(positions),new Int8Array(normals),
  new Uint8Array(colours),new Uint16Array(triangles)];
const output=Buffer.concat(parts.map(data=>Buffer.from(data.buffer)));
await writeFile(new URL('../solar-system/src/missions/cassini-b.bin',import.meta.url),output);
console.log(n, 'vertices,', triangles.length/3, 'triangles,', output.length, 'bytes');
