function b64(s, T) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); }
const geoCache = {};
function meshGeo(id) {
  if (geoCache[id]) return geoCache[id];
  const m = DATA.meshes[id], q = b64(m.q, Uint16Array), idx = b64(m.i, m.big ? Uint32Array : Uint16Array);
  const pos = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) pos[i] = q[i] * m.s[i % 3] + m.o[i % 3];
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const indexed = g;
  g = g.toNonIndexed(); g.computeVertexNormals();
  if (m.edges) {
    const outline = new THREE.BufferGeometry();
    outline.setAttribute('position', indexed.getAttribute('position'));
    outline.setIndex(new THREE.BufferAttribute(b64(m.edges, m.big ? Uint32Array : Uint16Array),1));
    g.userData.outline = outline;
  }
  return geoCache[id] = g;
}
const screwCache = new Map();
function screwGroup(list, mat) {
  const group = new THREE.Group();
  for (let i = 0; i < list.length; i += 2) {
    const [head, shank] = list.slice(i, i + 2);
    const axis = 'XYZ'.indexOf(head.axis);
    const sign = shank.base[axis] > head.base[axis] ? 1 : -1;
    const length = shank.h;
    const key = [head.d, head.h, shank.d, length].join('/');
    if (!screwCache.has(key)) {
      const shapes = [];
      const radius = head.d / 2;
      const socket = 1.42;
      const wall = new THREE.Shape();
      wall.absarc(0, 0, radius, 0, Math.PI * 2);
      const hex = new THREE.Path();
      for (let n = 0; n <= 6; n++) {
        const a = n * Math.PI / 3;
        if (n === 0) hex.moveTo(socket * Math.cos(a), socket * Math.sin(a));
        else hex.lineTo(socket * Math.cos(a), socket * Math.sin(a));
      }
      wall.holes.push(hex);
      const top = new THREE.ExtrudeGeometry(wall, { depth: head.h - .6, bevelEnabled: false, curveSegments: 20 });
      top.translate(0, 0, -head.h);
      shapes.push(top);
      const disk = new THREE.CylinderGeometry(radius, radius, .6, 40);
      disk.rotateX(Math.PI / 2);
      disk.translate(0, 0, -.3);
      shapes.push(disk);
      const profile = [new THREE.Vector2(0, 0), new THREE.Vector2(1.22, 0)];
      for (let z = .16; z < length - .36; z += .5) {
        profile.push(new THREE.Vector2(shank.d / 2, z), new THREE.Vector2(1.22, z + .16));
      }
      profile.push(new THREE.Vector2(1.04, length), new THREE.Vector2(0, length));
      const threads = new THREE.LatheGeometry(profile, 22);
      threads.rotateX(Math.PI / 2);
      shapes.push(threads);
      screwCache.set(key, shapes);
    }
    const screw = new THREE.Group();
    for (const shape of screwCache.get(key)) screw.add(new THREE.Mesh(shape, mat));
    const direction = new THREE.Vector3().setComponent(axis, sign);
    const seat = head.base.slice();
    if (sign > 0) seat[axis] += head.h;
    screw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
    screw.position.set(...seat);
    group.add(screw);
  }
  return group;
}
function primGroup(list, mat) {
  const grp = new THREE.Group();
  for (const p of list) {
    let m;
    if (p.t === 'cyl') {
      m = new THREE.Mesh(new THREE.CylinderGeometry(p.d / 2, p.d / 2, p.h, p.seg || 20), mat);
      const c = p.base.slice(); const ai = 'XYZ'.indexOf(p.axis); c[ai] += p.h / 2;
      m.position.set(c[0], c[1], c[2]);
      if (p.axis === 'X') m.rotation.z = Math.PI / 2; else if (p.axis === 'Z') m.rotation.x = Math.PI / 2;
    } else {
      m = new THREE.Mesh(new THREE.BoxGeometry(p.s[0], p.s[1], p.s[2]), mat);
      m.position.set(p.c[0], p.c[1], p.c[2]);
    }
    grp.add(m);
  }
  return grp;
}


// The homepage loads this decoder as a worker module. The assembly guide
// loads it as a classic script and supplies its own embedded CAD data.
if (typeof document === 'undefined') Object.assign(self,{meshGeo, screwGroup});
