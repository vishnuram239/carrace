/* Adventure Car Quest - minimal adventure racing hybrid
 * Plain ES6, no build step. Single file logic for clarity.
 */
(function(){
  if(window.__CAR_GAME_DIAG){ window.__CAR_GAME_DIAG.started = true; }
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const hudTime = document.getElementById('time');
  const hudSpeed = document.getElementById('speed');
  const hudItems = document.getElementById('items');
  const hudLap = document.getElementById('lap');
  const hudBest = document.getElementById('best');
  const msgEl = document.getElementById('msg');
  const restartBtn = document.getElementById('restartBtn');
  const nextBtn = document.getElementById('nextBtn');
  const fsBtn = document.getElementById('fsBtn');

  // Basic pseudo-random helper
  const rand = (min,max)=>Math.random()*(max-min)+min;

  const keys = {}; window.addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true; if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(e.key.toLowerCase())) e.preventDefault();});
  window.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;});

  restartBtn.onclick = ()=> loadLevel(currentLevelIndex);
  nextBtn.onclick = ()=> { if (nextBtn.disabled) return; currentLevelIndex = (currentLevelIndex+1)%levels.length; loadLevel(currentLevelIndex); };
  fsBtn.onclick = toggleFullscreen;

  function toggleFullscreen(){
    const doc = document;
    if(!doc.fullscreenElement){
      doc.documentElement.requestFullscreen?.();
      fsBtn.textContent='Exit FS';
    } else {
      doc.exitFullscreen?.();
      fsBtn.textContent='Fullscreen';
    }
  }

  document.addEventListener('fullscreenchange',()=>{
    if(!document.fullscreenElement){ fsBtn.textContent='Fullscreen'; }
    resize();
  });

  window.addEventListener('resize', resize);
  function resize(){
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(1,0,0,1,0,0);
    ctx.scale(dpr,dpr);
  }
  resize();

  // F key to toggle fullscreen
  window.addEventListener('keydown', e=>{
    if(e.key.toLowerCase()==='f'){
      toggleFullscreen();
    }
  });

  const LEVEL_COLORS = ['#25475f','#2d5f49','#5f4a2d'];

  // Level definitions - can expand
  const levels = [
    { name:'Tutorial Circuit', seed:1, artifacts:0, size: {w:2200,h:1600}, laps:3 },
    { name:'Forest Raceway', seed:2, artifacts:0, size: {w:2600,h:1900}, laps:3 },
    { name:'Desert Loop', seed:3, artifacts:0, size: {w:3000,h:2200}, laps:3 }
  ];
  let currentLevelIndex = 0;

  const state = { t:0, dt:0, last:0, artifactsCollected:0, finished:false };

  // Camera
  const cam = { x:0, y:0, lerp:0.12, zoom:1 };

  // Player car
  const car = { x:0,y:0,vx:0,vy:0,angle:0,speed:0, maxSpeed: 470, accel: 340, friction: 0.985, turnRate: 2.8, size:20, items:0, drift:0 };

  // Skid marks
  const skids = [];
  const MAX_SKIDS = 800;

  // Entities
  let artifacts = [];
  let exitGate = null;

  function seededRandom(seed) { // deterministic simple LCG
    let s = seed % 2147483647; if (s<=0) s+=2147483646;
    return ()=> (s = s * 16807 % 2147483647) / 2147483647;
  }

  function buildLevel(def){
    const rnd = seededRandom(def.seed);
    artifacts = []; // racing mode: no artifacts needed unless future collectibles
    exitGate = { x: def.size.w - 200, y: def.size.h/2 - 120, w:140, h:240, open:true }; // open acts as finish line zone for lap counting
    car.x = 200; car.y = def.size.h/2; car.vx=car.vy=0; car.angle=0; car.speed=0; car.items=0; car.drift=0;
    state.artifactsCollected=0; state.finished=false; state.t=0; state.last=performance.now();
    nextBtn.disabled = true; msg('');
    hudItems.textContent = 'Artifacts: 0/0';
    race.lap = 1; race.totalLaps = def.laps; race.lapStartTime = performance.now(); race.bestLap = race.bestLap||null; race.crossed = false; hudLap.textContent = `Lap ${race.lap}/${race.totalLaps}`;
  }

  function loadLevel(i){ currentLevelIndex=i; buildLevel(levels[i]); }

  function msg(s){ msgEl.textContent = s; }

  const race = { lap:1,totalLaps:3,lapStartTime:0,bestLap:null,crossed:false };

  function update(dt){
    if(state.finished) return;
    const up = keys['arrowup']||keys['w'];
    const down = keys['arrowdown']||keys['s'];
    const left = keys['arrowleft']||keys['a'];
    const right = keys['arrowright']||keys['d'];
    const restart = keys['r'];
    if(restart){ loadLevel(currentLevelIndex); return; }

    // Car physics with acceleration curve and lateral friction
    const forward = Math.cos(car.angle)*car.vx + Math.sin(car.angle)*car.vy; // projection (not used heavily yet)

    // Accel / brake
    if(up) car.speed += car.accel*dt;
    if(down) car.speed -= car.accel*1.2*dt; // stronger brake
    if(!up && !down) car.speed *= car.friction;
    car.speed = Math.max(Math.min(car.speed, car.maxSpeed), -car.maxSpeed*0.35);
    if(Math.abs(car.speed) < 1) car.speed = 0;

    // Turning scaled by speed (less at low speeds)
    const speedFactor = Math.min(1, Math.abs(car.speed)/car.maxSpeed);
    let turnScale = (0.6 + 0.4*speedFactor);
    if(left) car.angle -= car.turnRate * turnScale * dt;
    if(right) car.angle += car.turnRate * turnScale * dt;

    // Desired velocity along heading
    const targetVx = Math.cos(car.angle) * car.speed;
    const targetVy = Math.sin(car.angle) * car.speed;
    // Current velocity components
    const lateralVx = car.vx - targetVx;
    const lateralVy = car.vy - targetVy;
    const lateralMag = Math.hypot(lateralVx,lateralVy);
    const lateralDirX = lateralMag? lateralVx/lateralMag:0;
    const lateralDirY = lateralMag? lateralVy/lateralMag:0;

    // Lateral friction (simulate grip)
    const grip = 6.5; // higher = less drift
    const reduce = Math.min(1, grip * dt);
    car.vx = targetVx + lateralVx * (1 - reduce);
    car.vy = targetVy + lateralVy * (1 - reduce);

    // Drift factor for effects
    car.drift = lateralMag / (car.maxSpeed*0.6);
    if(car.drift > 1) car.drift = 1;

    // Integrate
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Bounds (soft clamp with bounce)
    const lvl = levels[currentLevelIndex];
    if(car.x < car.size){ car.x=car.size; car.speed*=-0.4; }
    if(car.y < car.size){ car.y=car.size; car.speed*=-0.4; }
    if(car.x > lvl.size.w - car.size){ car.x=lvl.size.w - car.size; car.speed*=-0.4; }
    if(car.y > lvl.size.h - car.size){ car.y=lvl.size.h - car.size; car.speed*=-0.4; }

    // Lap / finish line detection (finish zone acts as line); use center crossing logic
    const inFinishZone = car.x > exitGate.x && car.x < exitGate.x+exitGate.w && car.y>exitGate.y && car.y<exitGate.y+exitGate.h;
    if(inFinishZone){
      if(!race.crossed){
        race.crossed = true;
        // Completed a lap except for very first spawn
        if(state.t > 1){
          const now = performance.now();
            const lapTime = (now - race.lapStartTime)/1000;
            if(!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
            hudBest.textContent = 'Best: ' + race.bestLap.toFixed(2)+'s';
            race.lap++;
            if(race.lap > race.totalLaps){ finish(); }
            else { hudLap.textContent = `Lap ${race.lap}/${race.totalLaps}`; race.lapStartTime = now; msg(`Lap ${race.lap-1} time: ${lapTime.toFixed(2)}s`); }
        }
      }
    } else {
      race.crossed = false;
    }

    // Skid marks (add if drifting)
    if(car.drift > 0.25 && car.speed>80){
      skids.push({x:car.x, y:car.y, a:0.25+car.drift*0.4, life:1});
      if(skids.length>MAX_SKIDS) skids.splice(0, skids.length-MAX_SKIDS);
    }

    // Camera follow
    cam.x += ((car.x - canvas.width/2) - cam.x) * cam.lerp;
    cam.y += ((car.y - canvas.height/2) - cam.y) * cam.lerp;
    cam.x = Math.max(0, Math.min(cam.x, lvl.size.w - canvas.width));
    cam.y = Math.max(0, Math.min(cam.y, lvl.size.h - canvas.height));
  }

  function finish(){
    state.finished = true;
    msg('Race Complete! (Press R to restart or Next Level)');
    nextBtn.disabled = false;
  }

  function render(){
    const lvl = levels[currentLevelIndex];
    ctx.clearRect(0,0,canvas.width,canvas.height);

    // Parallax background simple gradient tiles
    ctx.fillStyle = LEVEL_COLORS[currentLevelIndex % LEVEL_COLORS.length];
    ctx.fillRect(0,0,canvas.width,canvas.height);

    ctx.save();
    ctx.translate(-cam.x, -cam.y);

    // Ground decoration (simple noise rectangles cached by seed)
    drawGround(lvl);

    // Finish / lap zone (visual)
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#66ffa8';
    ctx.fillRect(exitGate.x, exitGate.y, exitGate.w, exitGate.h);
    ctx.restore();

    // Skid marks
    ctx.save();
    for(const s of skids){
      ctx.globalAlpha = s.a * s.life;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 6, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();

    // Car
    ctx.save();
    ctx.translate(car.x,car.y);
    ctx.rotate(car.angle);
    // Car body shading based on drift
    const driftColor = Math.floor(car.drift*180);
    ctx.fillStyle = `rgb(${200+driftColor/3},${220-driftColor/2},${255-driftColor})`;
    ctx.fillRect(-car.size,-car.size*0.6,car.size*2,car.size*1.2);
    ctx.fillStyle = '#222'; // cockpit
    ctx.fillRect(car.size*0.2,-car.size*0.35,car.size*0.7,car.size*0.7);
    if(car.drift>0.35){
      ctx.fillStyle='rgba(255,255,255,0.5)';
      ctx.fillRect(-car.size,-car.size*0.6,car.size*0.4,car.size*1.2);
    }
    ctx.restore();

    ctx.restore();
  }

  // Simple deterministic ground pattern per seed stored in cache
  const groundCache = new Map();
  function drawGround(lvl){
    const key = lvl.seed;
    if(!groundCache.has(key)){
      const off = document.createElement('canvas'); off.width=lvl.size.w; off.height=lvl.size.h; const g=off.getContext('2d');
      g.fillStyle = '#1a2630'; g.fillRect(0,0,off.width,off.height);
      const r = seededRandom(lvl.seed+999);
      for(let i=0;i<2200;i++){
        const x=r()*off.width, y=r()*off.height, w=r()*60+20, h=r()*60+20;
        g.fillStyle = `rgba(255,255,255,${0.02*r()*0.6})`;
        g.fillRect(x,y,w,h);
      }
      groundCache.set(key, off);
    }
    ctx.drawImage(groundCache.get(key),0,0);
  }

  function loop(ts){
    state.dt = (ts - state.last)/1000; state.last = ts; state.t += state.dt;
    hudTime.textContent = 'Time: ' + state.t.toFixed(1) + 's';
    hudSpeed.textContent = 'Speed: ' + Math.round(Math.abs(car.speed)*0.36) + ' km/h'; // px/s *0.36 approximate
    // Fade skid marks
    for(const s of skids){ s.life -= state.dt*0.25; }
    for(let i=skids.length-1;i>=0;i--){ if(skids[i].life<=0) skids.splice(i,1); }
    update(state.dt);
    render();
    requestAnimationFrame(loop);
  }

  loadLevel(currentLevelIndex);
  requestAnimationFrame(loop);
})();
