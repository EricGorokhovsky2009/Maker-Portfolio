import * as THREE from './vendor/three.module.min.js';

// The homepage uses the same SolidCraft meshes, placement matrices and fasteners
// as the assembly guide. The guide's decoder uses the globals THREE and DATA.
export async function createDeck(stage) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.domElement.className = 'model';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, 1, 1, 5000);
  const rig = new THREE.Group();
  scene.add(rig);
  const loader = new THREE.TextureLoader();
  const [data, face] = await Promise.all([
    fetch('assets/models/deck.json').then(r => r.json()),
    loader.loadAsync('assets/img/gradient-deck/library.webp')
  ]);
  Object.assign(window, { THREE, DATA: data });
  face.colorSpace = THREE.SRGBColorSpace;
  // Keep the fine launcher type legible during steep rotations.
  face.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  face.minFilter = THREE.LinearMipmapNearestFilter;
  face.needsUpdate = true;
  const hardware = [];
  const outlines = [];
  const light = (c, w, x,y,z) => {
    const key = new THREE.DirectionalLight(c, w);
    key.position.set(x,y,z);
    scene.add(key);
    return key;
  };
  scene.add(new THREE.HemisphereLight(0xfff0e3, 0x8a654e, 1.2));
  light(0xfffdfa, 2.6, -2, 4, 4);
  light(0xff6418, 6.4, -3, -3, -2);
  const rim = light(0xffce99, 4.2, 3, 1, -.7);
  light(0xcbd6ff, 5.4, 0, 2, -3);

  for (const def of data.parts) {
    const { mesh, id, printed, glass } = def;
    const isCap = id.endsWith('-cap');
    const mat = new THREE.MeshStandardMaterial({
      color: printed ? 0x27292e : glass ? 0x111114 : def.color,
      roughness: glass ? .18 : printed ? .42 : .58,
      metalness: def.metal ? .55 : .16, polygonOffset: true,
      polygonOffsetFactor: 1, polygonOffsetUnits: 1
    });
    let obj;
    if (def.boxes) {
      obj = new THREE.Group();
      for (const [x,y,z,w,h,d,color] of data.boxes) {
        const ic = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), new THREE.MeshStandardMaterial({color}));
        ic.position.set(x,y,z); obj.add(ic);
      }
    } else if (id === 'nano') {
      obj = new THREE.Mesh(new THREE.BoxGeometry(...def.size), mat);
    } else if (data.prims[mesh]) {
      obj = window.screwGroup(data.prims[mesh], mat);
    } else {
      const shape = window.meshGeo(mesh);
      obj = new THREE.Mesh(shape, mat);
      if (printed || glass || isCap || id.endsWith('-body')) {
        const line = new THREE.LineSegments(new THREE.EdgesGeometry(shape, 34),
          new THREE.LineBasicMaterial({ color: printed ? 0xffe3c8 : 0xf8f5df,
            transparent: true, depthWrite: false }));
        outlines.push(line);
        obj.add(line);
      }
      if (id === 'screen-active-area') {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(154.88,86.72), new THREE.MeshBasicMaterial({ map: face }));
        panel.position.set(0,1.02,.08);
        obj.add(panel);
      }
    }
    if (def.m) {
      obj.matrixAutoUpdate = false;
      obj.matrix.set(...def.m,0,0,0,1);
    }
    const group = new THREE.Group();
    group.add(obj);
    rig.add(group);
    const side = def.grp.endsWith('L') ? -1 : def.grp.endsWith('R') ? 1 : 0;
    const lift = id.startsWith('btn-') ? 42 : def.stick ? 26 :
      def.grp.startsWith('cover') ? -56 : def.grp === 'screen' ? 39 :
      id.startsWith('screws-') ? -24 : id === 'tray' ? -21 : 0;
    const offset = new THREE.Vector3(38 * side, 0, lift);
    if (id.includes('screws-pod-') && id.endsWith('-tray')) offset.x = id.includes('-l-') ? -15 : 15;
    const owner=def.stick ? (side<0?0:1) : id.startsWith('btn-') ? ('XY'.includes(id[4])?6:7)
      : def.grp==='screen' ? 2 : def.grp.startsWith('cover') ? (side<0?8:9) : side<0?3:5;
    hardware.push({group,offset,owner});
  }
  let w, h;
  function resize() {
    w = stage.clientWidth; h = stage.clientHeight;
    // Hold resolution steady during motion. Supersample 1x screens and
    // respect high-density mobile displays within a bounded render target.
    const density = Math.min(3, Math.max(1.5, devicePixelRatio));
    renderer.setPixelRatio(Math.max(1, Math.min(density, Math.sqrt(6500000 / (w*h)))));
    renderer.setSize(w,h,false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  const mix = THREE.MathUtils.lerp;
  const point = new THREE.Vector3();
  // Cursor destinations are projected from real part positions on every frame.
  const targets = [];
  function draw(p, enter, mx, my, time, assembled) {
    const short = w <= 760 && innerHeight<=510 && innerWidth>innerHeight;
    const portrait = (w <= 760 && !short) || w<=h;
    const sway = Math.sin(time / 1900);
    const spread=assembled.map((placed,i)=>
      (.16+1.05*(1-placed))*(1-p)+Math.sin(p*Math.PI)*(1.08+.19*Math.sin((p*2+i*.16)*Math.PI)));
    const width = Math.min(w * (portrait ? .82 : short ? .46 : .54), h * (portrait ? .81 : .84));
    const size = width * (1 - .12 * (1 - enter) - Math.sin(p * Math.PI) * .18);
    camera.position.z = 310 * h / (size * .5172);
    camera.setViewOffset(w,h, portrait ? 0 : -w * p * (short ? .225 : .18),
      h * (portrait ? mix(-.038,.137,p) : mix(-.101,0,p)), w,h);
    rig.rotation.order = 'ZXY';
    rig.rotation.set(-.49 + my * .12 - .3 * Math.sin(p * Math.PI) - .207 * (1 - enter),
      .27 + mx * .20 - .4 * p + (1 - enter) * .385, .39 + .012 * sway - .48 * p + mx * .045);
    rig.position.y = sway * 1.4;
    rim.position.z = .3 + mx;
    for (const { group, offset, owner } of hardware) group.position.copy(offset).multiplyScalar(spread[owner]);
    for (const line of outlines) {
      line.material.opacity = .17 + .66 * (1 - enter) + .32 * Math.sin(Math.PI * p);
    }
    renderer.render(scene, camera);
    for (const [i, coords] of [
      [-127-38*spread[0],24,10+26*spread[0]],[127+38*spread[1],-27,10+26*spread[1]],
      [-87,49,39*spread[2]],[-145-38*spread[3],-25,0],[88,-48,39*spread[2]],[148+38*spread[5],-6,0],
      [127+38*spread[6],38.5,2.3+42*spread[6]],[127+38*spread[7],11.5,2.3+42*spread[7]],
      [-139-38*spread[8],-50,-36-56*spread[8]],[139+38*spread[9],-50,-36-56*spread[9]]
    ].entries()) {
      point.set(...coords).applyMatrix4(rig.matrixWorld).project(camera);
      targets[i] = { x: (1 + point.x)*w/2, y: (1 - point.y)*h/2 };
    }
    return targets;
  }
  stage.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', () => stage.classList.remove('model-ready'));
  return {draw, resize};
}
