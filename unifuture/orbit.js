(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const nodes = [
    { id: 'education', name: 'Контингент', x: .16, y: .22, pin: [-.66, -.36], color: '#81dbff' },
    { id: 'finance', name: 'Финансы', x: .845, y: .30, pin: [.90, -.12], color: '#92a7ff' },
    { id: 'staff', name: 'Кадры', x: .115, y: .73, pin: [-.73, .37], color: '#aabaef' },
    { id: 'research', name: 'Наука', x: .80, y: .82, pin: [.44, .57], color: '#bf9bff' }
  ];

  // The frame is a deformed toroidal surface. Precompute its engraved mesh in model space.
  const rings = 116, steps = 38;
  const model = [], faces = [];
  for (let i = 0; i < rings; i++) {
    const u = i * TAU / rings;
    for (let j = 0; j < steps; j++) {
      const v = j * TAU / steps;
      const twist = u + .10 * Math.sin(v - 2 * u);
      const tube = .294 * (1 + .18 * Math.sin(2 * twist + .55) + .07 * Math.cos(3 * twist));
      const radius = .692 + .026 * Math.cos(3 * twist + .4) + tube * Math.cos(v);
      model.push([radius * Math.cos(twist), radius * Math.sin(twist),
        tube * 1.16 * Math.sin(v) + .111 * Math.sin(2 * twist - .37)]);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < steps; j++) {
      const next = (i + 1) % rings;
      faces.push([i * steps + j, next * steps + j, next * steps + (j + 1) % steps,
        i * steps + (j + 1) % steps, i, j]);
    }
  }

  window.mountOrbit = function mountOrbit(element, onSelect) {
    if (!element) throw new Error('Для карты нужен контейнер');
    const scene = document.createElement('div');
    scene.className = 'uf-orbits';
    scene.setAttribute('role','group');
    scene.setAttribute('aria-label','Интерактивная карта направлений академии');
    element.replaceChildren(scene);
    const canvas = document.createElement('canvas');
    canvas.className = 'uf-orbits__art';
    canvas.setAttribute('aria-hidden','true');
    scene.append(canvas);
    const ctx = canvas.getContext('2d');
    const surface = document.createElement('canvas'), mesh = surface.getContext('2d');
    const shimmer = document.createElement('canvas'), halo = shimmer.getContext('2d');
    const points = model.map(() => [0,0,0]);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let motionWanted = true, motion = !reduced.matches, visible = true, active = '', hover = '', live = true;
    let pointerX = 0, pointerY = 0, x = 0, y = 0, time = 0, frame = 0, last = 0;
    let width = 0, height = 0, dpr = 1, cx = 0, cy = 0, size = 0;
    let meshX = 999, meshY = 999, meshAt = -999;
    let observer, viewObserver;
    const buttons = nodes.map(node => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'uf-orbits__node';
      button.textContent = node.name;
      button.dataset.orbit = node.id;
      button.setAttribute('aria-pressed', 'false');
      button.style.setProperty('--node-ink',node.color);
      button.style.left = (node.x * 100) + '%'; button.style.top = (node.y * 100) + '%';
      button.addEventListener('click', () => { setActive(node.id); if (onSelect) onSelect(node.id); });
      const emphasize = () => { hover = node.id; requestFrame(); };
      const restore = () => { hover = ''; requestFrame(); };
      button.addEventListener('pointerenter', emphasize); button.addEventListener('pointerleave',restore);
      button.addEventListener('focus',emphasize); button.addEventListener('blur',restore);
      scene.append(button);
      return button;
    });
    function setActive(id) {
      active = nodes.some(n => n.id === id) ? id : '';
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(nodes[i].id === active)));
      requestFrame();
    }
    function setMotion(value) {
      motionWanted = Boolean(value);
      motion = motionWanted && !reduced.matches;
      if (!motion) { x = y = pointerX = pointerY = 0; meshX = 999; }
      requestFrame();
    }
    function resize() {
      const rect = scene.getBoundingClientRect();
      width = rect.width; height = rect.height;
      if (width <= 0 || height <= 0) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const layer of [canvas,surface,shimmer]) {
        layer.width = Math.round(width * dpr); layer.height = Math.round(height * dpr);
      }
      cx = width * .50; cy = height * .50;
      size = Math.min(width * .35, height * .438);
      meshX = 999; requestFrame();
    }
    function updatePointer(event) {
      if (!motion || event.pointerType === 'touch') return;
      const box = scene.getBoundingClientRect();
      pointerX = Math.max(-1, Math.min(1, (event.clientX - box.left) * 2 / box.width - 1));
      pointerY = Math.max(-1, Math.min(1, (event.clientY - box.top) * 2 / box.height - 1));
      requestFrame();
    }
    scene.addEventListener('pointermove', updatePointer);
    scene.addEventListener('pointerleave', () => { pointerX = pointerY = 0; requestFrame(); });
    function drawSurface() {
      meshX = x; meshY = y; meshAt = time;
      const ax = .88 + y * .13 + .045 * Math.sin(time *.23);
      const az = -.38 + x * .095 + .022 * Math.sin(time *.19);
      const phase = .21 + .085 * Math.sin(time * .14) + x * .09;
      const c1=Math.cos(phase), s1=Math.sin(phase), c2=Math.cos(ax), s2=Math.sin(ax), c3=Math.cos(az), s3=Math.sin(az);
      mesh.setTransform(dpr,0,0,dpr,0,0); mesh.clearRect(0,0,width,height);
      for (let i=0;i<model.length;i++) {
        const [a,b,c]=model[i], h=a*c1-b*s1, k=a*s1+b*c1;
        const v=k*c2-c*s2, z=k*s2+c*c2;
        const pt=points[i], perspective= 1/(1-z*.088);
        pt[0]=cx+(h*c3-v*s3)*size*perspective;
        pt[1]=cy+(h*s3+v*c3)*size*perspective; pt[2]=z;
      }
      const visibleFaces=[];
      for (const f of faces) {
        const a=points[f[0]], b=points[f[1]], d=points[f[3]];
        const bx=(b[0]-a[0])/size, by=(b[1]-a[1])/size, bz=b[2]-a[2];
        const dx=(d[0]-a[0])/size, dy=(d[1]-a[1])/size, dz=d[2]-a[2];
        const nz=bx*dy-by*dx;
        if(nz < -.00003) continue;
        const nx=by*dz-bz*dy, ny=bz*dx-bx*dz, norm=Math.hypot(nx,ny,nz)||1;
        visibleFaces.push({f, z:(a[2]+b[2]+d[2])/3, nx:nx/norm, ny:ny/norm, nz:nz/norm});
      }
      visibleFaces.sort((a,b)=>a.z-b.z);
      mesh.lineJoin='round'; mesh.lineCap='round';
      for(const {f,nx,ny,nz,z} of visibleFaces) {
        const a=points[f[0]],b=points[f[1]],c=points[f[2]],d=points[f[3]];
        const lit=Math.max(0, -.40*nx-.67*ny+.55*nz);
        const pearl=Math.pow(Math.max(0,-.31*nx-.54*ny+.785*nz),10);
        const rim=Math.max(0,1-Math.max(0,nz))**2.0;
        const bounce=Math.pow(Math.max(0,.70*nx+.29*ny+.65*nz),10);
        const side=Math.max(0,Math.min(1,.5 + (a[0]-cx)/size *.46 + z*.15));
        const wave=.5+.5*Math.cos((f[4]/rings*TAU+f[5]/steps*TAU*.5)*3.0);
        const light=.12+.48*lit+.53*pearl+.46*rim;
        const rr=10+light*(43+side*49)+pearl*32+bounce*88;
        const gg=16+light*(98-side*57)+pearl*59+bounce*30;
        const bb=37+light*(119+side*34)+pearl*25+bounce*83;
        mesh.fillStyle='rgb('+Math.round(rr)+','+Math.round(gg)+','+Math.round(bb)+')';
        mesh.beginPath(); mesh.moveTo(a[0],a[1]);mesh.lineTo(b[0],b[1]);mesh.lineTo(c[0],c[1]);mesh.lineTo(d[0],d[1]);mesh.closePath();mesh.fill();
        const wire=Math.min(1,.19+.42*lit+.38*rim+.61*pearl+.34*bounce+wave*.105);
        mesh.strokeStyle='rgba('+Math.round(100+side*83+pearl*32)+','+Math.round(208-side*74+pearl*30)+',255,'+wire.toFixed(2)+')';
        mesh.lineWidth=.68+pearl*.46;mesh.beginPath();mesh.moveTo(a[0],a[1]);mesh.lineTo(d[0],d[1]);mesh.stroke();
        if (f[5]%5===0) {
          mesh.strokeStyle='rgba(166,195,255,'+(.065+rim*.09).toFixed(2)+')';
          mesh.lineWidth=.55;mesh.beginPath();mesh.moveTo(a[0],a[1]);mesh.lineTo(b[0],b[1]);mesh.stroke();
        }
      }
      halo.setTransform(dpr,0,0,dpr,0,0);
      halo.clearRect(0,0,width,height);
      halo.save();halo.globalAlpha=.27;halo.filter='blur(8px)';halo.drawImage(surface,0,0,width,height);halo.restore();
      halo.drawImage(surface,0,0,width,height);
    }
    function ellipse(rx,ry,angle,color,dashed=false) {
      ctx.setLineDash(dashed ? [2,6] : []);
      ctx.strokeStyle=color;ctx.lineWidth=.8;
      ctx.beginPath();ctx.ellipse(cx+x*2,cy+y*2,rx,ry,angle,0,TAU);ctx.stroke();ctx.setLineDash([]);
    }
    function render() {
      if (!ctx || !mesh || !halo || !width || !height) return;
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
      const haze=ctx.createRadialGradient(cx,cy,1,cx,cy,size*1.52);
      haze.addColorStop(0,'rgba(49,62,151,.21)'); haze.addColorStop(.58,'rgba(64,58,139,.095)'); haze.addColorStop(1,'rgba(45,51,116,0)');
      ctx.fillStyle=haze;ctx.fillRect(0,0,width,height);
      // Sparse fixed stars use integer hashes, never a new random pattern per paint.
      for(let i=1;i<=88;i++){
        const sx=((i*3413)%977)/977*width, sy=((i*i*31 + i*2017)%991)/991*height;
        ctx.fillStyle=i%7===0?'#99baff86':'#92abdc3b';
        const r=i%7===0?1.5:.85;ctx.fillRect(sx+x*(i%3),sy+y*(i%4),r,r);
      }
      ellipse(size*1.34,size*.89,-.30,'#8baaff34');
      ellipse(size*1.43,size*.94,-.30,'#839ce72e',true);
      ellipse(size*1.41,size*.36,.32,'#849ddb25');
      if(Math.abs(x-meshX)>.026 || Math.abs(y-meshY)>.026 || time-meshAt>.13) drawSurface();
      ctx.drawImage(shimmer,0,0,width,height);
      for(const [i,n] of nodes.entries()) {
        const focus=n.id===hover || n.id===active, lift=motion && n.id===hover ? -2 : 0;
        const mx=x*(i%2===0?3:-3), my=y*2+lift;
        buttons[i].style.setProperty('--node-x',mx.toFixed(2)+'px');buttons[i].style.setProperty('--node-y',my.toFixed(2)+'px');
        const px=cx+size*n.pin[0]+x*3,py=cy+size*n.pin[1]+y*2;
        const endX=width*n.x+mx,endY=height*n.y+my,direction=endX>px?1:-1;
        ctx.lineWidth=focus?1.1:.7;ctx.strokeStyle=n.color+(focus?'96':'53');
        const knee=px+direction*Math.min(Math.abs(endX-px)*.6,22);
        ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(knee,py);ctx.lineTo(endX,endY);ctx.stroke();
        ctx.beginPath();ctx.fillStyle=n.color;ctx.arc(px,py,focus?2.3:1.75,0,TAU);ctx.fill();
        if(focus){ctx.beginPath();ctx.strokeStyle=n.color+'75';ctx.arc(px,py,5,0,TAU);ctx.stroke();}
      }
    }
    function tick(now) {
      frame=0;if(!live||!visible||document.hidden)return;
      const elapsed=last?Math.min(75,now-last):16;last=now;
      if(motion){time+=elapsed*.001;const ease=1-Math.exp(-elapsed*.008);x+=(pointerX-x)*ease;y+=(pointerY-y)*ease;}
      render();
      if(motion) requestFrame();
    }
    function requestFrame(){if(!frame&&live&&visible&&!document.hidden) frame=requestAnimationFrame(tick);}
    function visibility(){last=0;requestFrame();}
    function preference(){setMotion(motionWanted);}
    document.addEventListener('visibilitychange',visibility);
    reduced.addEventListener('change',preference);
    if('ResizeObserver' in window){observer=new ResizeObserver(resize);observer.observe(scene);}
    else window.addEventListener('resize',resize);
    if('IntersectionObserver' in window){viewObserver=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;last=0;requestFrame();});viewObserver.observe(scene);}
    resize();
    return {setActive,setMotion,destroy(){
      live=false;cancelAnimationFrame(frame);observer?.disconnect();viewObserver?.disconnect();
      reduced.removeEventListener('change',preference);document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('resize',resize);scene.remove();
    }};
  };
})();
