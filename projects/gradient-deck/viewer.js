// Mesh dimensions and transforms use the SolidCraft assembly's millimeters.
(() => {
  const $ = id => document.getElementById(id);
  const canvas = $('c'), stage = $('stage');
  const embedded = document.documentElement.classList.contains('embed');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1,1,1,-1,1,4000);
  const vector = (...args) => new THREE.Vector3(...args);
  const steps = $('steps');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  } catch {
    const still = new Image();
    still.alt = 'Six printed case parts';
    still.src = '../../assets/img/gradient-deck/enclosure.webp';
    still.style.cssText = 'height:100%;object-fit:contain';
    stage.replaceChildren(still);
    $('replay').hidden = true;
  }
  const key = new THREE.DirectionalLight(0xfff4de,2.25);
  const rim = new THREE.DirectionalLight(0xdeefff,2);
  scene.add(new THREE.HemisphereLight(0xf5faff,0xb6becd,1.55),key,rim);
  const pieces = [];
  let frameId = 0;
  function queue() {
    if (renderer && !frameId) frameId = requestAnimationFrame(draw);
  }
  function loadParts(definitions) {
    for (const def of definitions) {
      const {id,mesh,color,metal,glass} = def;
      const material = new THREE.MeshStandardMaterial({color, roughness:glass ? .18 : .57, metalness:metal ? .43 : .06});
      let obj;
      if (id === 'nano') {
        // Arduino Nano A000005 front photo from the existing build guide.
        // https://store.arduino.cc/products/arduino-nano
        const [w,h,d] = def.size;
        obj = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
        const photo = new THREE.TextureLoader().load('../../assets/img/gradient-deck/nano.webp',queue);
        photo.colorSpace = THREE.SRGBColorSpace;
        const face = new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:photo}));
        face.position.z = d/2+.02;
        obj.add(face);
      } else if (def.boxes) {
        obj = new THREE.Group();
        for (const [x,y,z,w,h,d,tint] of DATA.boxes) {
          const chip = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:tint}));
          chip.position.set(x,y,z);
          obj.add(chip);
        }
      } else if (DATA.prims[mesh]) {
        obj = (id.startsWith('screws-') ? screwGroup : primGroup)(DATA.prims[mesh],material);
      } else {
        const geo = meshGeo(mesh);
        obj = new THREE.Mesh(geo,material);
        if (def.printed) {
          const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo,35),
            new THREE.LineBasicMaterial({color:0xa7b5c1,transparent:true,opacity:.39}));
          obj.add(edges);
        }
        if (id === 'screen-active-area') {
          const image = new THREE.TextureLoader().load('../../assets/img/gradient-deck/launcher.webp',queue);
          image.colorSpace = THREE.SRGBColorSpace;
          image.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
          const face = new THREE.Mesh(new THREE.PlaneGeometry(154.88,86.72),new THREE.MeshBasicMaterial({map:image}));
          face.position.set(0,1.02,.08);
          obj.add(face);
        }
      }
      if (def.m) {
        obj.matrixAutoUpdate = false;
        obj.matrix.set(...def.m,0,0,0,1);
      }
      const node = new THREE.Group();
      node.add(obj);
      scene.add(node);
      const bounds = new THREE.Box3().setFromObject(node);
      const corners = [];
      for (const x of [bounds.min.x,bounds.max.x])
        for (const y of [bounds.min.y,bounds.max.y])
          for (const z of [bounds.min.z,bounds.max.z]) corners.push(vector(x,y,z));
      pieces.push({def,node,corners,offset:vector()});
    }
  }
  // Retain the lighter STEP envelopes until a reader inspects the boards.
  let boardState = 'simple';
  async function showDetail() {
    if (!renderer || boardState !== 'simple') return;
    boardState = 'loading';
    try {
      const response = await fetch('board.json');
      if (!response.ok) throw new Error(response.status);
      const data = await response.json();
      Object.assign(DATA.meshes,data.meshes);
      loadParts(data.parts);
      boardState = 'detailed';
      layout(); queue();
    } catch {
      // Leave the lightweight model in place on a slow or offline connection.
      boardState = 'simple';
    }
  }
  // Yaw and pitch for each close-up. Use a rear view for the retainer and covers.
  const angles = {all:[-.30,-.78],boards:[.37,-.48],screen:[.63,-.83],stick:[-1.07,-.48],buttons:[2.33,.31],back:[2.56,.72]};
  let group = 'all', level = .83, goal = level, step = 0;
  let yaw, pitch, zoom, targetYaw, targetPitch, timer = 0;
  function reset(snap = false) {
    const [y,p] = embedded ? angles[group] : [
      [-.34,-.45],[-.12,.28],[3.5,.37],[3.5,.37],[3.5,.37],[2.75,.39],
      [-.43,-.74],[2.76,.44],[-.24,.35],[-.4,-.64],[3.55,.48],[-.4,-.53]
    ][step];
    targetYaw = y;
    targetPitch = p;
    if (snap || yaw === undefined) { yaw = y; pitch = p; }
    zoom = 1;
  }
  function offset(d) {
    const id = d.id, side = d.grp === 'podR' || d.grp === 'coverR' ? 1 : -1;
    if (!embedded && step === 1) {
      const layout = {tray:[-81,69,0],'pod-l-shell':[200,69,0],'pod-r-shell':[21,69,0],
        'pod-l-cover':[15,-65,20],'pod-r-cover':[-151,-65,20],'button-plate':[-54,-88,0]};
      return layout[id];
    }
    if (!embedded && step === 6 && (d.grp === 'podL' || d.grp === 'podR')) return [side*66,0,0];
    if (!embedded && step > 0 && step !== 11 && d.at !== step) return [0,0,0];
    if (id === 'nano') return group === 'boards' ? [28,0,23] : [0,0,28];
    if (group === 'boards') return [-10,0,0];
    if (d.grp === 'screen') return [0,0,group === 'screen' ? 118 : 135];
    if (id === 'screws-screen') return [0,0,-52];
    if (d.grp === 'tray') return [0,0,0];
    const x = group === 'all' || group === 'back' ? side*51 : 0;
    if (id.includes('cover')) return [embedded || step !== 7 ? x : 0,0,id.startsWith('screws') ? -128 : -86];
    if (embedded && group === 'all' && id.endsWith('button-plate'))
      return [x+75,0,id.startsWith('screws') ? -94 : -50];
    if (id === 'button-plate') return [x,0,group === 'buttons' ? -109 : -56];
    if (id === 'screws-button-plate') return [x,0,group === 'buttons' ? -165 : -76];
    if (d.btn) return [x,0,group === 'all' && embedded ? 0 : -41];
    if (d.stick) return [x,0,group === 'stick' ? -100 : (group === 'all' && embedded ? 0 : -43)];
    return [x,0,0];
  }
  function visible(d) {
    const {id,grp} = d;
    if (id === 'driver-board' && boardState === 'detailed') return false;
    if (group === 'boards') return id.startsWith('driver-') || id === 'nano';
    if (!embedded) {
      if (step === 1) return d.printed;
      if (step === 5) return grp === 'podL';
      return step === 0 || d.at <= step;
    }
    if (group === 'screen') return grp === 'screen' || id === 'tray' || id === 'screws-screen';
    if (group === 'stick') return grp === 'podL';
    if (group === 'buttons') return grp === 'podR' && !d.stick;
    if (group === 'back') return grp !== 'screen' && id !== 'screws-screen';
    return true;
  }
  function layout() {
    for (const {def,node,offset:move} of pieces) {
      node.visible = !!visible(def);
      if (node.visible) move.set(...offset(def));
    }
  }
  function draw(now) {
    frameId = 0;
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(width*ratio) || canvas.height !== Math.floor(height*ratio))
      renderer.setSize(width,height,false);
    const blend = reduced.matches ? 1 : 1 - Math.exp(-Math.min(40,now-timer)/145);
    timer = now;
    const turn = Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
    yaw += turn*blend;
    pitch += (targetPitch-pitch)*blend;
    level += (goal-level)*blend;
    const normal = vector(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
    const right = vector(0,1,0).cross(normal).normalize();
    const up = normal.clone().cross(right);
    const bounds = new THREE.Box2();
    const pos = vector(), projected = new THREE.Vector2();
    // Fit the actual extents after projecting every visible part into camera space.
    for (const piece of pieces) {
      if (!piece.node.visible) continue;
      piece.node.position.copy(piece.offset).multiplyScalar(level);
      // Rotate the driver board to show the ESP32 side alongside the Nano.
      const driver = group === 'boards' && piece.def.id.startsWith('driver-');
      // Spin about the board's own center instead of the assembly's origin.
      piece.node.rotation.y = driver ? Math.PI : 0;
      if (driver) piece.node.position.z -= 28;
      for (const point of piece.corners) {
        pos.copy(point);
        if (piece.node.rotation.y) { pos.x *= -1; pos.z *= -1; }
        pos.add(piece.node.position);
        bounds.expandByPoint(projected.set(pos.dot(right),pos.dot(up)));
      }
    }
    const size = bounds.getSize(new THREE.Vector2()), center = bounds.getCenter(new THREE.Vector2());
    const header = 48;
    const span = Math.max(size.x/.92, size.y*width/(height-header)/.92) / zoom;
    const focus = right.clone().multiplyScalar(center.x).addScaledVector(up,center.y+span*header/width/2);
    camera.position.copy(focus).addScaledVector(normal,1100);
    camera.lookAt(focus);
    camera.left = -span/2; camera.right = span/2;
    camera.top = span*height/width/2; camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    key.position.copy(normal).multiplyScalar(260).addScaledVector(up,330).addScaledVector(right,-150);
    rim.position.copy(normal).multiplyScalar(-120).addScaledVector(up,240).addScaledVector(right,320);
    renderer.render(scene,camera);
    if (Math.max(Math.abs(goal-level),Math.abs(turn),Math.abs(targetPitch-pitch))>.0008) queue();
  }
  function view(action) {
    if (action==='reset') reset();
    else zoom = THREE.MathUtils.clamp(zoom*(action==='in' ? 1.25 : .8),.6,2.5);
    queue();
  }
  function select(part, amount, smooth) {
    if (!(part in angles)) return;
    if (part === 'boards') showDetail();
    if (group !== part) { group = part; reset(); layout(); if (smooth && amount>0) level = 0; }
    goal = amount;
    if (!smooth) level = amount;
    queue();
  }
  function reveal() {
    if (!embedded || reduced.matches || group !== 'all' || goal !== .83) return;
    level = 0;
    pitch = -.22;
    yaw = -.05;
    queue();
  }
  function setStep(index, replay = false) {
    step = THREE.MathUtils.clamp(index,0,DATA.steps.length-1);
    const s = DATA.steps[step];
    if (step >= 9) showDetail();
    steps.value = step;
    $('title').textContent = s.title;
    $('text').textContent = s.text;
    $('need').replaceChildren(...s.need.map(name => {
      const item = document.createElement('span'); item.textContent = name; return item;
    }));
    $('prev').disabled = step === 0;
    $('next').disabled = step === DATA.steps.length-1;
    $('replay').hidden = !renderer || reduced.matches;
    const url = new URL(location.href);
    url.searchParams.set('step',step);
    history.replaceState(null,'',url);
    level = replay || step > 1 ? 1 : 0;
    goal = step === 1 ? 1 : 0;
    if (step === 1) level = 0;
    reset(true); layout(); queue();
  }
  if (renderer) {
    loadParts(DATA.parts); reset(true); layout();
    let drag;
    canvas.onpointerdown = e => {
      if (drag) return;
      canvas.setPointerCapture(e.pointerId);
      drag = {x:e.clientX,y:e.clientY,id:e.pointerId};
    };
    canvas.onlostpointercapture = () => drag = null;
    canvas.onpointermove = e => {
      if (drag?.id !== e.pointerId) return;
      yaw = targetYaw = yaw - (e.clientX-drag.x)*.011;
      pitch = targetPitch = THREE.MathUtils.clamp(pitch + (e.clientY-drag.y)*.011,-1.48,1.48);
      drag.x = e.clientX; drag.y = e.clientY; queue();
    };
    canvas.onkeydown = e => {
      if (['+','=','-'].includes(e.key)) view(e.key === '-' ? 'out' : 'in');
      else if (e.key === 'ArrowLeft') targetYaw -= .17;
      else if (e.key === 'ArrowRight') targetYaw += .17;
      else if (e.key === 'ArrowUp') targetPitch = Math.min(1.48,targetPitch+.17);
      else if (e.key === 'ArrowDown') targetPitch = Math.max(-1.48,targetPitch-.17);
      else return;
      e.preventDefault();queue();
    };
    new ResizeObserver(queue).observe(stage);
    window.deckModel = {view,select,reveal};
  }
  if (!embedded) {
    DATA.steps.forEach((s,i) => steps.add(new Option(i ? i+' · '+s.title : 'Overview',i)));
    steps.onchange = () => setStep(Number(steps.value));
    $('prev').onclick = () => setStep(step-1);
    $('next').onclick = () => setStep(step+1);
    $('replay').onclick = () => setStep(step,true);
    document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => view(button.dataset.view));
    const first = Number(new URLSearchParams(location.search).get('step') || location.hash.slice(1));
    setStep(Number.isInteger(first) ? first : 0);
  }
})();
