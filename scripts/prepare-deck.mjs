// Bake the visible CAD edges once. Keep the original vertex numbers so
// each grip only needs a small index buffer in addition to the solid mesh.
import { readFile, writeFile } from 'node:fs/promises';
import { BufferAttribute, BufferGeometry, EdgesGeometry } from '../js/vendor/three.module.min.js';

const path = new URL('../assets/models/deck.json', import.meta.url);
const data = JSON.parse(await readFile(path,'utf8'));
const decode = value => Uint8Array.from(Buffer.from(value,'base64')).buffer;
for (const part of data.parts) {
  const { mesh, id } = part, m = data.meshes[mesh];
  if (!m || !(part.printed || part.glass || id.endsWith('-cap') || id.endsWith('-body'))) continue;
  const q = new Uint16Array(decode(m.q));
  const indices = new (m.big ? Uint32Array : Uint16Array)(decode(m.i));
  const xyz = Float32Array.from(q,(v,k)=>v*m.s[k%3]+m.o[k%3]);
  const shape = new BufferGeometry();
  shape.setAttribute('position',new BufferAttribute(xyz,3));
  shape.setIndex(new BufferAttribute(indices,1));
  const edges = new EdgesGeometry(shape,34).getAttribute('position').array;
  const key = (a,i) => a[i]+','+a[i+1]+','+a[i+2];
  const vertex = new Map();
  for (let i=0; i<xyz.length; i+=3) vertex.set(key(xyz,i),i/3);
  const lines = new indices.constructor(edges.length/3);
  for (let i=0; i<edges.length; i+=3) {
    const index = vertex.get(key(edges,i));
    if (index===undefined) throw new Error('Unmatched edge in '+mesh);
    lines[i/3] = index;
  }
  m.edges = Buffer.from(lines.buffer).toString('base64');
}
await writeFile(path,JSON.stringify(data));
