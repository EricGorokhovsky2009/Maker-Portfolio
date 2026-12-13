import * as THREE from './vendor/three.module.min.js';
import '../projects/gradient-deck/geometry.js?v=8b38fb0864';

// Keep model decoding, material compilation and GPU work off the text and
// pointer animation thread. Only one pose can be outstanding at a time.
let render;
self.onmessage = async ({data}) => {
  try {
    if (data.canvas) {
      const {canvas,bytes,screen} = data;
      canvas.addEventListener('webglcontextlost', () => postMessage({lost:true}));
      const bitmap = await createImageBitmap(screen,{imageOrientation:'flipY',premultiplyAlpha:'none'});
      render = createDeck(canvas, JSON.parse(new TextDecoder().decode(bytes)), new THREE.Texture(bitmap));
      postMessage({ready:true});
    } else {
      const {size,pose} = data;
      postMessage({targets:render(size,...pose)});
    }
  } catch (error) {
    postMessage({lost:true, reason:error.message});
  }
};

function createDeck(canvas,data,face) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference:'low-power' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, 1, 1, 5000);
  const rig = new THREE.Group();
  scene.add(rig);
  Object.assign(self, { THREE, DATA: data });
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
      obj = self.screwGroup(data.prims[mesh], mat);
    } else {
      const shape = self.meshGeo(mesh);
      obj = new THREE.Mesh(shape, mat);
      if (printed || glass || isCap || id.endsWith('-body')) {
        const line = new THREE.LineSegments(shape.userData.outline,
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
  let w,h,ratio;
  function resize(width,height,dpr) {
    if (width===w && height===h && ratio===dpr) return;
    w=width; h=height; ratio=dpr;
    // Hold resolution steady during motion. Supersample 1x screens and
    // respect high-density mobile displays within a bounded render target.
    const density = Math.min(3, Math.max(1.5,dpr));
    renderer.setPixelRatio(Math.max(1, Math.min(density, Math.sqrt(6500000 / (w*h)))));
    renderer.setSize(w,h,false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const mix = THREE.MathUtils.lerp;
  const point = new THREE.Vector3();
  // Cursor destinations are projected from real part positions on every frame.
  const targets = [];
  function draw(viewport,enter,mx,my,time,assembled) {
    resize(...viewport);
    const sway = Math.sin(time / 1900);
    const spread=assembled.map(placed=>1.28*(1-placed));
    const size=Math.min(w*.92,h*1.42)*mix(.78,1,enter);
    camera.position.z = 310 * h / (size * .5172);
    rig.rotation.order = 'ZXY';
    rig.rotation.set(-.46 + my*.18 - .38*(1-enter),
      -.19 + mx*.31 + (1-enter)*.54, -.116 + .012*sway + .41*(1-enter) + mx*.06);
    rig.position.y = sway * 1.4;
    rim.position.z = .3 + mx;
    for (const { group, offset, owner } of hardware) group.position.copy(offset).multiplyScalar(spread[owner]);
    for (const line of outlines) {
      line.material.opacity = .17 + .66 * (1 - enter);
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
  return draw;
}
