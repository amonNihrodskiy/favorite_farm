/* script.js — полная версия */

/* ══════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════ */
function setupCanvas(canvas, w, h) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = w * dpr;
  canvas.height = h * dpr;
  // Keep CSS fill via 100% — only set px if not inside a game-screen
  if (!canvas.closest('.game-screen')) {
    canvas.style.width  = w + 'px';
    canvas.style.height = h + 'px';
  }
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return { ctx, w, h, dpr };
}

function eventPos(e, canvas) {
  const rect = canvas.getBoundingClientRect();
  const src  = e.touches ? e.touches[0] : e;
  return { x: src.clientX - rect.left, y: src.clientY - rect.top };
}

function onTap(el, fn) {
  el.addEventListener('click', fn);
  el.addEventListener('touchstart', e => { e.preventDefault(); fn(e); }, { passive: false });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y); ctx.quadraticCurveTo(x+w,y,x+w,y+r);
  ctx.lineTo(x+w,y+h-r); ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  ctx.lineTo(x+r,y+h); ctx.quadraticCurveTo(x,y+h,x,y+h-r);
  ctx.lineTo(x,y+r); ctx.quadraticCurveTo(x,y,x+r,y); ctx.closePath();
}

/* ══════════════════════════════════════════════════
   STATE & STORAGE
══════════════════════════════════════════════════ */
const LS = 'vika_v3';
function getState()  { try { return JSON.parse(localStorage.getItem(LS)||'{}'); } catch { return {}; } }
function setState(s) { localStorage.setItem(LS, JSON.stringify(s)); }

// Runtime state
let seedsInInventory    = 0;
let collectedFlowers    = []; // {word,hue} ready for bouquet
let savedBouquets       = []; // [{flowers:[{hue}], id}] persisted
let letterUnlocked      = false;
let firstToastShown     = { stars:false, garden:false, bouquet:false };

function loadState() {
  const s = getState();
  seedsInInventory = s.seeds  || 0;
  savedBouquets    = s.bouquets || [];
  letterUnlocked   = s.letterUnlocked || false;
  firstToastShown  = s.firstToast || { stars:false, garden:false, bouquet:false };
  collectedFlowers = []; // runtime only
}

function saveState() {
  const s = getState();
  s.seeds          = seedsInInventory;
  s.bouquets       = savedBouquets;
  s.letterUnlocked = letterUnlocked;
  s.firstToast     = firstToastShown;
  setState(s);
}

/* ══════════════════════════════════════════════════
   NAVIGATION
══════════════════════════════════════════════════ */
const SCREENS = ['stars','garden','bouquet'];
let currentScreen = 0;
let transitioning = false;

function panelW() { return document.getElementById('screen-main').offsetWidth  || window.innerWidth;  }
function panelH() { return document.getElementById('screen-main').offsetHeight || window.innerHeight; }

function updateNav() {
  const btnL = document.getElementById('navLeft');
  const btnR = document.getElementById('navRight');
  const lblL = document.getElementById('navLeftLabel');
  const lblR = document.getElementById('navRightLabel');
  const icoL = document.getElementById('navLeftIcon');
  const icoR = document.getElementById('navRightIcon');

  // ── LEFT button ──
  if (currentScreen === 0) {
    // Stars: no back button at all
    btnL.classList.remove('visible');
    btnL.disabled = true;
  } else {
    btnL.classList.add('visible');
    btnL.disabled = false;
    if (currentScreen === 1) {
      if (icoL) icoL.textContent = '✦';
      if (lblL) lblL.textContent = 'небо';
    } else {
      if (icoL) icoL.textContent = '✦';
      if (lblL) lblL.textContent = 'сад';
    }
  }

  // ── RIGHT button ──
  if (currentScreen === 0) {
    // Unlocked after first full round of 10 stars (firstToastShown.stars means user hit 10 once)
    const everUnlocked = firstToastShown.stars || savedBouquets.length > 0;
    btnR.classList.toggle('visible', everUnlocked);
    btnR.disabled = !everUnlocked;
    if (icoR) icoR.textContent = '🌱';
    if (lblR) lblR.textContent = 'в сад';
  } else if (currentScreen === 1) {
    btnR.classList.add('visible');
    const canGo = collectedFlowers.length >= 10;
    btnR.disabled = !canGo;
    if (icoR) icoR.textContent = '💐';
    if (lblR) lblR.textContent = canGo ? 'букет' : `собрать
${collectedFlowers.length}/10`;
  } else {
    // Bouquet — no right button
    btnR.classList.remove('visible');
    btnR.disabled = true;
  }

  // dots
  const dotsEl = document.getElementById('topNavDots');
  dotsEl.innerHTML = '';
  SCREENS.forEach((_, i) => {
    const d = document.createElement('div');
    d.className = 'nav-dot' + (i === currentScreen ? ' active' : (i < currentScreen ? ' done' : ''));
    dotsEl.appendChild(d);
  });

  document.getElementById('letterTab').style.display = letterUnlocked ? 'block' : 'none';
}

function navigateTo(idx, direction) {
  if (transitioning || idx < 0 || idx >= SCREENS.length) return;
  if (idx === currentScreen) return;

  const fromName = SCREENS[currentScreen];
  const toName   = SCREENS[idx];

  // Check permission
  // Garden: needs seeds OR user has been there before
  if (toName === 'garden' && seedsInInventory < 1 && savedBouquets.length === 0) return;
  if (toName === 'bouquet' && collectedFlowers.length < 10) return;

  // Pause current game RAF
  pauseScreen(fromName);

  const needSunMoon = (fromName === 'stars' && toName === 'garden') ||
                      (fromName === 'garden' && toName === 'stars');

  if (needSunMoon) {
    animateTransition(fromName, toName, () => {
      currentScreen = idx;
      resumeScreen(toName);
      updateNav();
    });
  } else {
    currentScreen = idx;
    resumeScreen(toName);
    updateNav();
  }
}

function pauseScreen(name) {
  if (name === 'stars'  && starsRAF)   { cancelAnimationFrame(starsRAF);   starsRAF   = null; }
  if (name === 'garden' && gardenRAF)  { cancelAnimationFrame(gardenRAF);  gardenRAF  = null; }
  if (name === 'bouquet'&& bouquetRAF) { cancelAnimationFrame(bouquetRAF); bouquetRAF = null; }
}

function resumeScreen(name) {
  document.querySelectorAll('.game-screen').forEach(s => {
    s.style.opacity = '0';
    s.style.pointerEvents = 'none';
  });
  const el = document.getElementById('gs-' + name);
  el.style.opacity = '1';
  el.style.pointerEvents = 'all';
  // Nav arrow style: dark on light garden bg
  const main = document.getElementById('screen-main');
  main.classList.toggle('garden-nav', name === 'garden');
  if (name === 'stars')   { startStars(); const h=document.getElementById('starsHint'); if(h&&!firstToastShown.stars) h.style.opacity='1'; }
  if (name === 'garden')  {
    startGarden();
    if(flowers.length===0){
      ['hintSeed','hintWater','hintSickle'].forEach(id=>{
        const h=document.getElementById(id); if(h) h.classList.remove('hidden');
      });
    }
  }
  if (name === 'bouquet') startBouquet();
  updateNav();
}

/* ══════════════════════════════════════════════════
   TRANSITION ANIMATION (sun/moon)
══════════════════════════════════════════════════ */
let transCtx, transW, transH;

function animateTransition(from, to, onDone) {
  transitioning = true;
  // Hide current screen immediately so it's not visible under overlay
  document.querySelectorAll('.game-screen').forEach(s => {
    s.style.opacity = '0';
    s.style.pointerEvents = 'none';
  });
  const canvas = document.getElementById('transCanvas');
  const W = panelW(), H = panelH();
  const s = setupCanvas(canvas, W, H);
  transCtx = s.ctx; transW = s.w; transH = s.h;
  canvas.style.pointerEvents = 'none';

  const toGarden = to === 'garden';
  let t = 0;
  const DURATION = 90; // frames

  function step() {
    t++;
    const p = t / DURATION; // 0→1
    transCtx.clearRect(0, 0, transW, transH);

    if (toGarden) {
      // Moon sets (left), Sun rises (right)
      // Sky transitions dark→dawn→light
      const sky = transCtx.createLinearGradient(0,0,0,transH);
      const dawn = p < 0.5 ? p * 2 : 1;
      sky.addColorStop(0, `rgb(${Math.round(lerp(11,180,dawn))},${Math.round(lerp(9,210,dawn))},${Math.round(lerp(24,240,dawn))})`);
      sky.addColorStop(1, `rgb(${Math.round(lerp(30,245,dawn))},${Math.round(lerp(20,230,dawn))},${Math.round(lerp(60,220,dawn))})`);
      transCtx.fillStyle = sky;
      transCtx.fillRect(0,0,transW,transH);

      // Moon goes down-left
      const moonX = lerp(transW*0.2, -60, p);
      const moonY = lerp(transH*0.15, transH*0.7, p);
      drawMoonShape(transCtx, moonX, moonY, 22, 1-p);

      // Sun rises from bottom-right
      const sunX = lerp(transW*1.1, transW*0.78, p);
      const sunY = lerp(transH*1.1, transH*0.12, p);
      drawSunShape(transCtx, sunX, sunY, p);

    } else {
      // Sun sets, Moon rises
      const sky = transCtx.createLinearGradient(0,0,0,transH);
      const dusk = p < 0.5 ? p * 2 : 1;
      sky.addColorStop(0, `rgb(${Math.round(lerp(180,11,dusk))},${Math.round(lerp(210,9,dusk))},${Math.round(lerp(240,24,dusk))})`);
      sky.addColorStop(1, `rgb(${Math.round(lerp(245,30,dusk))},${Math.round(lerp(230,20,dusk))},${Math.round(lerp(220,60,dusk))})`);
      transCtx.fillStyle = sky;
      transCtx.fillRect(0,0,transW,transH);

      const sunX = lerp(transW*0.78, transW*1.1, p);
      const sunY = lerp(transH*0.12, transH*1.1, p);
      drawSunShape(transCtx, sunX, sunY, 1-p);

      const moonX = lerp(-60, transW*0.15, p);
      const moonY = lerp(transH*0.7, transH*0.12, p);
      drawMoonShape(transCtx, moonX, moonY, 22, p);
    }

    if (t < DURATION) {
      requestAnimationFrame(step);
    } else {
      transCtx.clearRect(0,0,transW,transH);
      transitioning = false;
      onDone();
    }
  }
  requestAnimationFrame(step);
}

function lerp(a, b, t) { return a + (b - a) * Math.min(1, Math.max(0, t)); }

function drawMoonShape(ctx, x, y, r, alpha) {
  if (alpha <= 0) return;
  const glow = ctx.createRadialGradient(x,y,0,x,y,r*2.5);
  glow.addColorStop(0, `rgba(255,248,220,${alpha*.4})`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x,y,r*2.5,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle = `rgba(255,252,230,${alpha*.8})`; ctx.fill();
}

function drawSunShape(ctx, x, y, alpha) {
  if (alpha <= 0) return;
  const r = 28;
  // rays
  for (let i = 0; i < 12; i++) {
    const a = i/12*Math.PI*2;
    ctx.beginPath();
    ctx.moveTo(x+Math.cos(a)*(r+4), y+Math.sin(a)*(r+4));
    ctx.lineTo(x+Math.cos(a)*(r+18), y+Math.sin(a)*(r+18));
    ctx.strokeStyle = `rgba(255,230,80,${alpha*.5})`; ctx.lineWidth = 2; ctx.stroke();
  }
  const glow = ctx.createRadialGradient(x,y,0,x,y,r*3);
  glow.addColorStop(0, `rgba(255,240,100,${alpha*.5})`);
  glow.addColorStop(.4, `rgba(255,200,50,${alpha*.2})`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x,y,r*3,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle = `rgba(255,235,100,${alpha*.9})`; ctx.fill();
}

/* ══════════════════════════════════════════════════
   TOAST (one-time only)
══════════════════════════════════════════════════ */
let toastTimer = null;
function showToastOnce(key, emoji, title, sub, btnText, onOk) {
  if (firstToastShown[key]) { onOk && onOk(); return; }
  firstToastShown[key] = true;
  saveState();
  showToastRaw(emoji, title, sub, btnText, onOk);
}

function showToastRaw(emoji, title, sub, btnText, onOk) {
  let toast = document.getElementById('gameToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'gameToast'; toast.className = 'game-toast';
    toast.innerHTML = `<div class="game-toast-card">
      <div class="game-toast-emoji"></div>
      <div class="game-toast-title"></div>
      <div class="game-toast-sub"></div>
      <button class="btn-next-game"></button>
    </div>`;
    document.getElementById('screen-main').appendChild(toast);
  }
  toast.querySelector('.game-toast-emoji').textContent = emoji;
  toast.querySelector('.game-toast-title').textContent = title;
  toast.querySelector('.game-toast-sub').textContent   = sub;
  const btn = toast.querySelector('.btn-next-game');
  btn.textContent = btnText;
  btn.onclick = () => { toast.classList.remove('show'); onOk && onOk(); };
  toast.classList.add('show');
}

/* ══════════════════════════════════════════════════
   DRAW HELPERS
══════════════════════════════════════════════════ */
function drawCornerBadge(ctx, W, H, current, total, label, dark) {
  const pad=16, r=38;
  const cx=W-pad-r, cy=H-pad-r;
  ctx.beginPath(); ctx.arc(cx,cy,r+5,0,Math.PI*2);
  ctx.fillStyle = dark?'rgba(0,0,0,0.45)':'rgba(255,255,255,0.5)'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx,cy,r,-Math.PI/2,Math.PI*1.5);
  ctx.strokeStyle = dark?'rgba(255,255,255,0.1)':'rgba(180,140,180,0.2)';
  ctx.lineWidth=5; ctx.stroke();
  if (current>0) {
    ctx.beginPath(); ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+(current/total)*Math.PI*2);
    ctx.strokeStyle = dark?'rgba(210,170,255,0.9)':'rgba(176,96,128,0.85)';
    ctx.lineWidth=5; ctx.lineCap='round'; ctx.stroke();
  }
  ctx.font=`bold ${Math.floor(r*.46)}px 'JetBrains Mono',monospace`;
  ctx.fillStyle = dark?'rgba(230,215,255,0.95)':'rgba(80,50,70,0.9)';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(`${current}/${total}`,cx,cy);
  ctx.font=`${Math.floor(r*.25)}px 'JetBrains Mono',monospace`;
  ctx.fillStyle = dark?'rgba(180,160,220,0.55)':'rgba(130,100,120,0.6)';
  ctx.fillText(label,cx,cy+r*.6);
  ctx.textBaseline='alphabetic';
}

function drawLeafN(ctx, x, y, sway, grow, dir, style) {
  const s=style||0;
  const lx=dir*(s===2?16+grow*7:s===3?28+grow*14:22+grow*10);
  const ly=s===1?-14*grow:s===3?-8*grow:-10*grow;
  ctx.beginPath(); ctx.moveTo(x,y);
  ctx.quadraticCurveTo(x+lx*.55,y+ly,x+lx,y+ly*.5);
  ctx.quadraticCurveTo(x+lx*(s===2?.4:.3),y+(s===1?4:s===3?2:5)*grow,x,y);
  const hue=s===1?110:s===3?130:120;
  ctx.fillStyle=`hsla(${hue},${45+grow*15}%,${38+grow*12}%,${.4+grow*.3})`; ctx.fill();
}

function drawPeonyAt(ctx, cx, cy, bt, hue, petals, t, sway, scale) {
  const sc = scale||1;
  const r = (16+bt*20)*sc;
  for (let layer=0; layer<3; layer++) {
    const lr=r*(.5+layer*.25), cnt=petals-layer*2;
    const rot=(t||0)*.07*(layer%2?1:-1)+(sway||0)*.25+layer*.5;
    for (let i=0;i<cnt;i++) {
      const a=i/cnt*Math.PI*2+rot;
      const px=cx+Math.cos(a)*lr*.6, py=cy+Math.sin(a)*lr*.6;
      const pr=lr*.6;
      const pg=ctx.createRadialGradient(px,py,0,px,py,pr);
      pg.addColorStop(0,`hsla(${hue+layer*14},${48+layer*7}%,${66+layer*7}%,${bt*.9})`);
      pg.addColorStop(.7,`hsla(${hue+layer*8},${42+layer*7}%,${56+layer*7}%,${bt*.6})`);
      pg.addColorStop(1,'transparent');
      ctx.beginPath(); ctx.arc(px,py,pr,0,Math.PI*2);
      ctx.fillStyle=pg; ctx.fill();
    }
  }
  for (let i=0;i<6;i++) {
    const a=i/6*Math.PI*2+(t||0)*.2;
    ctx.beginPath();
    ctx.arc(cx+Math.cos(a)*r*.2,cy+Math.sin(a)*r*.2,r*.17,0,Math.PI*2);
    ctx.fillStyle=`hsla(${hue-18},60%,83%,${bt*.82})`; ctx.fill();
  }
  const cg=ctx.createRadialGradient(cx,cy,0,cx,cy,r*.14);
  cg.addColorStop(0,`rgba(255,245,190,${bt})`); cg.addColorStop(1,`rgba(250,220,150,${bt*.6})`);
  ctx.beginPath(); ctx.arc(cx,cy,r*.14,0,Math.PI*2); ctx.fillStyle=cg; ctx.fill();
  if (bt>.8) {
    for (let i=0;i<6;i++) {
      const a=i/6*Math.PI*2+(t||0)*.5, sr=r+Math.sin((t||0)*2+i)*4*sc;
      ctx.beginPath(); ctx.arc(cx+Math.cos(a)*sr,cy+Math.sin(a)*sr,1.5*sc,0,Math.PI*2);
      ctx.fillStyle=`rgba(255,240,180,${(bt-.8)/.2*.75})`; ctx.fill();
    }
  }
}

function drawCloud(ctx, cx, cy, alpha) {
  // Dark stormy cloud — not a white fluffy one
  const puffs=[{x:0,y:0,r:24},{x:-22,y:7,r:17},{x:22,y:7,r:17},{x:-11,y:-9,r:15},{x:11,y:-9,r:15}];
  // Dark grey-blue fill
  puffs.forEach(p => {
    const g=ctx.createRadialGradient(cx+p.x,cy+p.y,0,cx+p.x,cy+p.y,p.r);
    g.addColorStop(0,`rgba(45,52,85,${alpha*.92})`);
    g.addColorStop(.6,`rgba(38,44,72,${alpha*.85})`);
    g.addColorStop(1,`rgba(28,32,58,${alpha*.4})`);
    ctx.beginPath(); ctx.arc(cx+p.x,cy+p.y,p.r,0,Math.PI*2);
    ctx.fillStyle=g; ctx.fill();
  });
  // Dark belly
  ctx.beginPath();
  ctx.ellipse(cx, cy+14, 30, 12, 0, 0, Math.PI);
  ctx.fillStyle=`rgba(28,30,55,${alpha*.7})`; ctx.fill();
  // Lightning hint
  ctx.beginPath();
  ctx.moveTo(cx+4,cy+8); ctx.lineTo(cx-2,cy+18); ctx.lineTo(cx+3,cy+18); ctx.lineTo(cx-3,cy+28);
  ctx.strokeStyle=`rgba(200,210,255,${alpha*.6})`; ctx.lineWidth=2; ctx.lineJoin='round'; ctx.stroke();
}

/* ══════════════════════════════════════════════════
   GAME 1 — STARS
══════════════════════════════════════════════════ */
const STAR_WORDS_GOOD = [
  'Йо',
  'котёнок',
  'солнышко',
  'маленькая',
  'умничка',
  'зайчик',
  'булочка',
  'пирожочек',
  'котёночек',
  'звёздочка',
  'принцесса',
  'красотка',
  'красавица',
  'чудо',
  'писечка',
  'сокровище',
  'радость',
  'счастье',
  'солнышко',
  'цветочек',
  'пушинка',
  'очаровашка',
  'милашка',
  'обаяшка',
  'ангелочек',
  'звёздочка',
  'мечта',
  'любимка'
];
const STAR_WORDS_NOISE = ['понедельник','дождь','автобус','кофе','работа','экзамен','ключи','носки','зонтик','суббота','лифт','трамвай','очередь','дедлайн','собрание','счёт','понедельник','пробки'];
const NEED_CATCH = 10;

let starsArr=[], starsFound=0, starsRunning=false;
let caughtWords=[];
let starsCtx, starsW, starsH, starsRAF;

function startStars() {
  const canvas = document.getElementById('starsCanvas');
  if (!canvas) return;
  const W=panelW(), H=panelH();
  const s=setupCanvas(canvas,W,H);
  starsCtx=s.ctx; starsW=s.w; starsH=s.h;
  if (!starsArr.length) { starsFound=0; buildStars(); }
  starsRunning=true;
  canvas.removeEventListener('click',onStarTap);
  canvas.removeEventListener('touchstart',onStarTap);
  onTap(canvas,onStarTap);
  animStars._bg=null;
  if (starsRAF) cancelAnimationFrame(starsRAF);
  animStars();
}

function buildStars() {
  starsArr=[];
  const pool=[...STAR_WORDS_GOOD,...STAR_WORDS_GOOD,...STAR_WORDS_NOISE,...STAR_WORDS_NOISE];
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
  pool.forEach(w=>{
    const good=STAR_WORDS_GOOD.includes(w);
    starsArr.push({
      x:Math.random()*starsW*.85+starsW*.075,
      y:Math.random()*starsH*.8+starsH*.05,
      vx:(Math.random()-.5)*.5, vy:(Math.random()-.5)*.4,
      word:w, good, r:good?Math.random()*2+5:Math.random()*1.5+3,
      caught:false, burst:0, wobble:Math.random()*Math.PI*2,
      twinkle:Math.random()*Math.PI*2, badHit:0,
    });
  });
}

function onStarTap(e) {
  if (!starsRunning) return;
  const canvas=document.getElementById('starsCanvas');
  const {x:mx,y:my}=eventPos(e,canvas);
  for (const s of starsArr) {
    if (s.caught) continue;
    const dx=mx-s.x, dy=my-s.y;
    if (dx*dx+dy*dy<44*44) {
      if (s.good) {
        s.caught=true; s.burst=1; starsFound++;
        caughtWords.push(s.word);
        // Hide hint after first catch
        if(starsFound===1){ const h=document.getElementById('starsHint'); if(h) h.style.opacity='0'; }
        // Each caught star = 1 seed immediately
        seedsInInventory++;
        saveState();
        updateNav();
        updateStarHUD();
        if (starsFound>=NEED_CATCH) {
          starsRunning=false;
          starsFound=0;
          // reset for next round
          setTimeout(()=>{
            buildStars();
            starsRunning=true;
          },800);
          if (!firstToastShown.stars) {
            firstToastShown.stars=true; saveState();
            showToastRaw('🌱',`+${NEED_CATCH} семян собрано`,'нажми "в сад" чтобы перейти в сад','понятно', ()=>{ updateNav(); pulseNavArrow('right'); });
          } else {
            pulseNavArrow('right');
          }
          updateNav();
        }
      } else {
        s.vx+=(Math.random()-.5)*4; s.vy+=(Math.random()-.5)*4; s.badHit=0.8;
      }
      break;
    }
  }
}

function updateStarHUD() {
  // drawn on canvas in animStars
}

function animStars() {
  if (!starsCtx) return;
  const grad=starsCtx.createLinearGradient(0,0,0,starsH);
  grad.addColorStop(0,'#080612'); grad.addColorStop(.5,'#120d20'); grad.addColorStop(1,'#1e1430');
  starsCtx.fillStyle=grad; starsCtx.fillRect(0,0,starsW,starsH);

  if (!animStars._bg) {
    animStars._bg=Array.from({length:160},()=>({
      x:Math.random()*starsW,y:Math.random()*starsH*.9,
      r:Math.random()*.8+.15,a:Math.random()*.4+.08,ph:Math.random()*Math.PI*2}));
  }
  const t=Date.now()/1000;
  for (const bg of animStars._bg) {
    const a=bg.a*(.55+.45*Math.sin(t*.7+bg.ph));
    starsCtx.beginPath(); starsCtx.arc(bg.x,bg.y,bg.r,0,Math.PI*2);
    starsCtx.fillStyle=`rgba(220,210,255,${a})`; starsCtx.fill();
  }

  // Moon
  const mx=starsW*.15, my=starsH*.13;
  const mg=starsCtx.createRadialGradient(mx,my,0,mx,my,55);
  mg.addColorStop(0,'rgba(255,248,220,.5)'); mg.addColorStop(1,'transparent');
  starsCtx.fillStyle=mg; starsCtx.beginPath(); starsCtx.arc(mx,my,55,0,Math.PI*2); starsCtx.fill();
  starsCtx.beginPath(); starsCtx.arc(mx,my,20,0,Math.PI*2);
  starsCtx.fillStyle='rgba(255,252,235,.7)'; starsCtx.fill();

  for (const s of starsArr) {
    if (s.caught&&s.burst<=0) continue;
    if (!s.caught) {
      s.x+=s.vx; s.y+=s.vy; s.wobble+=.018; s.twinkle+=.04;
      if(s.x<20)s.vx=Math.abs(s.vx); if(s.x>starsW-20)s.vx=-Math.abs(s.vx);
      if(s.y<30)s.vy=Math.abs(s.vy); if(s.y>starsH-30)s.vy=-Math.abs(s.vy);
      if(s.badHit>0) s.badHit-=.05;
    }
    if(s.burst>0){s.burst-=.035; if(s.burst<0)s.burst=0;}
    const wobY=s.caught?0:Math.sin(s.wobble)*2.5;
    const twink=0.7+0.3*Math.sin(s.twinkle||0);

    if(s.good&&!s.caught){
      const gr=starsCtx.createRadialGradient(s.x,s.y+wobY,0,s.x,s.y+wobY,28);
      gr.addColorStop(0,'rgba(210,170,255,0.28)'); gr.addColorStop(1,'transparent');
      starsCtx.beginPath(); starsCtx.arc(s.x,s.y+wobY,28,0,Math.PI*2);
      starsCtx.fillStyle=gr; starsCtx.fill();
      // 4-point star
      starsCtx.save(); starsCtx.translate(s.x,s.y+wobY);
      starsCtx.beginPath();
      for(let i=0;i<8;i++){const a=i/8*Math.PI*2-Math.PI/2;const r=i%2===0?s.r*1.8:s.r*.7;i===0?starsCtx.moveTo(Math.cos(a)*r,Math.sin(a)*r):starsCtx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
      starsCtx.closePath(); starsCtx.fillStyle=`rgba(210,185,255,${twink*.9})`; starsCtx.fill();
      starsCtx.restore();
    }
    if(s.burst>0){
      for(let i=0;i<8;i++){const a=i/8*Math.PI*2;const br=(1-s.burst)*40+s.r;starsCtx.beginPath();starsCtx.arc(s.x+Math.cos(a)*br,s.y+Math.sin(a)*br,2,0,Math.PI*2);starsCtx.fillStyle=`rgba(240,180,220,${s.burst*.8})`;starsCtx.fill();}
      starsCtx.beginPath();starsCtx.arc(s.x,s.y,(1-s.burst)*50+s.r,0,Math.PI*2);
      starsCtx.strokeStyle=`rgba(230,170,210,${s.burst*.7})`;starsCtx.lineWidth=2;starsCtx.stroke();
    }
    if(!s.good&&!s.caught){
      starsCtx.beginPath(); starsCtx.arc(s.x,s.y+wobY,s.r,0,Math.PI*2);
      starsCtx.fillStyle=s.badHit>0?`rgba(220,120,120,${s.badHit*.6})`:`rgba(110,100,130,.22)`;
      starsCtx.fill();
    }
    starsCtx.font=s.good?`italic 15px 'Cormorant Garamond',serif`:`12px 'Cormorant Garamond',serif`;
    starsCtx.textAlign='center';
    starsCtx.fillStyle=s.caught?`rgba(230,180,210,${s.burst*.8})`:s.good?`rgba(230,215,255,${twink*.95})`:s.badHit>0?`rgba(220,150,130,${s.badHit*.7})`:`rgba(130,120,150,.25)`;
    starsCtx.fillText(s.word,s.x,s.y+wobY-(s.r+10));
  }

  // HUD — only caught badge
  drawCornerBadge(starsCtx,starsW,starsH,starsFound,NEED_CATCH,'поймано',true);

  starsRAF=requestAnimationFrame(animStars);
}

/* ══════════════════════════════════════════════════
   GAME 2 — GARDEN
══════════════════════════════════════════════════ */
const MAX_FLOWERS = 10;

let flowers=[], gardenCtx, gardenW, gardenH, gardenRAF;
let gardenParticles=[], gardenClouds=[];
let activeTool='seed';
let sickleAnim=null;

function startGarden() {
  const canvas=document.getElementById('gardenCanvas');
  if (!canvas) return;
  const W=panelW(), H=panelH();
  const s=setupCanvas(canvas,W,H);
  gardenCtx=s.ctx; gardenW=s.w; gardenH=s.h;
  // don't reset flowers on resize
  if (!canvas._inited) {
    flowers=[]; gardenParticles=[]; gardenClouds=[];
    activeTool='seed'; sickleAnim=null;
    canvas._inited=true;
  }
  canvas._gardenH=H;

  canvas.removeEventListener('click',gardenTap);
  canvas.removeEventListener('touchstart',gardenTap);
  onTap(canvas,gardenTap);
  animGarden._bg=null;
  if (gardenRAF) cancelAnimationFrame(gardenRAF);
  animGarden();
}

function resetGarden() {
  const canvas=document.getElementById('gardenCanvas');
  if (canvas) canvas._inited=false;
  flowers=[]; gardenParticles=[]; gardenClouds=[]; sickleAnim=null;
  caughtWords=[]; // reset caught words when garden resets for new bouquet
}

function gardenTap(e) {
  const canvas=document.getElementById('gardenCanvas');
  const {x,y}=eventPos(e,canvas);
  const groundY=gardenH*.78;

  // Inventory hit test
  const inv=gardenCtx._inv||{};
  for (const btn of (inv.buttons||[])) {
    if (!btn.locked&&x>=btn.x&&x<=btn.x+btn.w&&y>=btn.y&&y<=btn.y+btn.h) {
      activeTool=btn.id; return;
    }
  }

  if (activeTool==='seed') {
    if (seedsInInventory<=0||y<groundY-8) return;
    const tooClose=flowers.some(f=>!f.cut&&Math.abs(f.x-x)<38);
    if (tooClose) return;
    const plantedCount = flowers.filter(f=>!f.cut).length;
    const word = caughtWords[plantedCount] || STAR_WORDS_GOOD[plantedCount % STAR_WORDS_GOOD.length];
    // Hide seed hint after first plant
    if(flowers.length===0){ const h=document.getElementById('hintSeed'); if(h) h.classList.add('hidden'); }
    flowers.push({x,groundY,word,grow:0,_lastT:0,
      sway:Math.random()*Math.PI*2,swayS:.01+Math.random()*.006,
      bloom:false,bloomT:0,watered:false,cut:false,
      hue:270+Math.floor(Math.random()*110),
      petalCount:9+Math.floor(Math.random()*4),
      stemCurve:(Math.random()-.5)*.35,
      leafStyle:Math.floor(Math.random()*4),
      stemThick:1.5+Math.random()*1.5,
      heightMult:.78+Math.random()*.44,
    });
    seedsInInventory--;
    saveState();
    updateNav();
    for(let i=0;i<8;i++) gardenParticles.push({x,y:groundY,vx:(Math.random()-.5)*3,vy:-Math.random()*3-1,life:1,col:'rgba(180,220,120,'});
    return;
  }

  if (activeTool==='cloud') {
    for (const f of flowers) {
      if (f.watered||f.cut) continue;
      const tx=f._topX!==undefined?f._topX:f.x;
      const ty=f._topY!==undefined?f._topY:f.groundY-gardenH*.22*.3;
      if (Math.abs(x-tx)<55&&y>ty-60&&y<f.groundY+10) {
        f.watered=true;
        spawnCloud(tx,ty-45);
        setTimeout(()=>{f.bloom=true;},400);
        // Hide water hint after first watering
        (function(){const h=document.getElementById('hintWater');if(h)h.classList.add('hidden');})();
        return;
      }
    }
    return;
  }

  if (activeTool==='sickle') {
    for (let fi=0;fi<flowers.length;fi++) {
      const f=flowers[fi];
      if (f.cut||f.cutting||!f.bloom||f.bloomT<.4) continue;
      const tx=f._topX!==undefined?f._topX:f.x;
      const ty=f._topY!==undefined?f._topY:f.groundY-gardenH*.22;
      if (Math.abs(x-tx)<58&&y>ty-65&&y<f.groundY) {
        f.cutting=true; // lock immediately to prevent double-tap
        // Hide sickle hint after first cut
        (function(){const h=document.getElementById('hintSickle');if(h)h.classList.add('hidden');})();
        const stemCutY=f.groundY-(f._h||gardenH*.22)*.35;
        sickleAnim={x:tx-45,y:stemCutY,progress:0,flowerIdx:fi};
        setTimeout(()=>{
          if (!flowers[fi]) return;
          flowers[fi].cut=true;
          flowers[fi].cutting=false;
          collectedFlowers.push({word:f.word,hue:f.hue});
          sickleAnim=null;
          for(let i=0;i<16;i++) gardenParticles.push({x:tx,y:ty,vx:(Math.random()-.5)*6,vy:-Math.random()*5-1,life:1,col:`hsla(${f.hue},65%,75%,`});
          updateNav();
          if (collectedFlowers.length>=MAX_FLOWERS && !firstToastShown.garden) {
            firstToastShown.garden=true; saveState();
            showToastRaw('💐','10 пионов собрано','нажми "букет" чтобы составить букет','понятно', null);
          }
          pulseNavArrow('right');
        },420);
        return;
      }
    }
  }
}

function spawnCloud(cx,cy) {
  gardenClouds.push({cx,cy,life:1,age:0,
    drops:Array.from({length:18},()=>({x:cx+(Math.random()-.5)*60,y:cy+10,vy:1.5+Math.random()*2,life:1,delay:Math.random()*.4}))});
}

function animGarden() {
  if (!gardenCtx) return;
  gardenCtx.clearRect(0,0,gardenW,gardenH);
  const t=Date.now()/1000;
  const groundY=gardenH*.78;

  // Daytime sky
  const sky=gardenCtx.createLinearGradient(0,0,0,groundY);
  sky.addColorStop(0,'#87CEEB'); sky.addColorStop(.5,'#b8e4f5'); sky.addColorStop(1,'#dff4ff');
  gardenCtx.fillStyle=sky; gardenCtx.fillRect(0,0,gardenW,groundY);
  gardenCtx.fillStyle='#dff4ff'; gardenCtx.fillRect(0,groundY,gardenW,gardenH-groundY);

  // Sun
  const sx=gardenW*.82, sy=gardenH*.1;
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2+t*.15;gardenCtx.beginPath();gardenCtx.moveTo(sx+Math.cos(a)*26,sy+Math.sin(a)*26);gardenCtx.lineTo(sx+Math.cos(a)*44,sy+Math.sin(a)*44);gardenCtx.strokeStyle='rgba(255,220,60,0.55)';gardenCtx.lineWidth=2;gardenCtx.stroke();}
  const sg=gardenCtx.createRadialGradient(sx,sy,0,sx,sy,60);
  sg.addColorStop(0,'rgba(255,240,80,.45)'); sg.addColorStop(1,'transparent');
  gardenCtx.fillStyle=sg; gardenCtx.beginPath(); gardenCtx.arc(sx,sy,60,0,Math.PI*2); gardenCtx.fill();
  gardenCtx.beginPath(); gardenCtx.arc(sx,sy,22,0,Math.PI*2);
  gardenCtx.fillStyle='rgba(255,235,80,.9)'; gardenCtx.fill();

  // No decorative clouds — they look confusing with the watering mechanic

  // Ground
  const gnd=gardenCtx.createLinearGradient(0,groundY-6,0,gardenH);
  gnd.addColorStop(0,'rgba(80,150,55,.9)'); gnd.addColorStop(.1,'rgba(65,120,42,.75)');
  gnd.addColorStop(.35,'rgba(100,75,45,.7)'); gnd.addColorStop(1,'rgba(70,50,30,.6)');
  gardenCtx.fillStyle=gnd; gardenCtx.fillRect(0,groundY-6,gardenW,gardenH-groundY+6);
  for(let gx=4;gx<gardenW;gx+=12){
    const gh=7+Math.sin(gx*.38+t*.55)*2+3,gsw=Math.sin(gx*.22+t*.38)*2.2;
    gardenCtx.beginPath();gardenCtx.moveTo(gx,groundY-2);
    gardenCtx.quadraticCurveTo(gx+gsw,groundY-gh*.5,gx+gsw*1.3,groundY-gh);
    gardenCtx.strokeStyle='rgba(55,130,45,.6)';gardenCtx.lineWidth=1;gardenCtx.stroke();
  }

  // Clouds (watering)
  for(let ci=gardenClouds.length-1;ci>=0;ci--){
    const cl=gardenClouds[ci];
    cl.age+=.018; if(cl.age>1) cl.life=Math.max(0,cl.life-.025);
    if(cl.life<=0){gardenClouds.splice(ci,1);continue;}
    drawCloud(gardenCtx,cl.cx,cl.cy,cl.life);
    for(const d of cl.drops){
      if(cl.age<d.delay) continue; d.y+=d.vy*2.2; d.life-=.025; if(d.life<=0) continue;
      gardenCtx.beginPath();gardenCtx.moveTo(d.x,d.y);gardenCtx.lineTo(d.x,d.y+7);
      gardenCtx.strokeStyle=`rgba(100,180,240,${d.life*cl.life*.8})`;gardenCtx.lineWidth=1.5;gardenCtx.stroke();
    }
  }

  // Particles
  for(let i=gardenParticles.length-1;i>=0;i--){
    const p=gardenParticles[i];
    p.x+=p.vx;p.y+=p.vy;p.vy+=.09;p.life-=.04;
    if(p.life<=0){gardenParticles.splice(i,1);continue;}
    gardenCtx.beginPath();gardenCtx.arc(p.x,p.y,3*p.life,0,Math.PI*2);
    gardenCtx.fillStyle=p.col+p.life*.9+')';gardenCtx.fill();
  }

  // Sickle anim
  if(sickleAnim){
    sickleAnim.progress=Math.min(1,sickleAnim.progress+.06);
    const p=sickleAnim.progress;
    const ex=sickleAnim.x+p*90, ey=sickleAnim.y+Math.sin(p*Math.PI)*(-22);
    gardenCtx.beginPath();gardenCtx.moveTo(sickleAnim.x,sickleAnim.y);
    gardenCtx.quadraticCurveTo(sickleAnim.x+45,sickleAnim.y-28,ex,ey);
    gardenCtx.strokeStyle=`rgba(255,220,80,${(1-p)*.9})`;gardenCtx.lineWidth=3;gardenCtx.lineCap='round';gardenCtx.stroke();
    gardenCtx.save();gardenCtx.translate(ex,ey);gardenCtx.rotate(p*Math.PI*.8-.3);
    gardenCtx.beginPath();gardenCtx.arc(0,0,14,-Math.PI*.1,Math.PI*.7);
    gardenCtx.strokeStyle=`rgba(240,210,70,${(1-p)*.95})`;gardenCtx.lineWidth=4;gardenCtx.lineCap='round';gardenCtx.stroke();
    gardenCtx.restore();
  }

  // Flowers
  for(const f of flowers){
    f.sway+=f.swayS;
    if(f.cut) continue;
    const now_=Date.now(); if(!f._lastT)f._lastT=now_;
    const dt_=Math.min((now_-f._lastT)/16.67,3); f._lastT=now_;
    if(f.grow<1) f.grow=Math.min(1,f.grow+.03*dt_);
    if(f.bloom&&f.bloomT<1) f.bloomT=Math.min(1,f.bloomT+.028*dt_);

    const maxH=gardenH*.22*(f.heightMult||1), h=maxH*f.grow;
    const curve=f.stemCurve||0;
    const sw=Math.sin(f.sway)*(3+f.grow*4);
    const topX=f.x+sw*.4+curve*h, topY=f.groundY-h;
    f._topX=topX; f._topY=topY; f._h=h;

    // Stem gradient
    const g_=gardenCtx.createLinearGradient(f.x,f.groundY,topX,topY);
    g_.addColorStop(0,'rgba(55,115,40,.8)'); g_.addColorStop(1,'rgba(85,160,60,.65)');
    gardenCtx.beginPath();gardenCtx.moveTo(f.x,f.groundY);
    gardenCtx.quadraticCurveTo(f.x+sw*.2+curve*h*.5,f.groundY-h*.5,topX,topY);
    gardenCtx.strokeStyle=g_;gardenCtx.lineWidth=(f.stemThick||2)+f.grow*1.2;gardenCtx.stroke();

    const ls=f.leafStyle||0;
    if(f.grow>.15){ drawLeafN(gardenCtx,f.x+sw*.15,f.groundY-h*.28,f.sway,f.grow,1,ls); if(ls!==1) drawLeafN(gardenCtx,f.x+sw*.15,f.groundY-h*.28,-f.sway,f.grow,-1,ls); }
    if(f.grow>.4&&ls!==3){ drawLeafN(gardenCtx,topX-sw*.1,topY+h*.25,f.sway,f.grow*.8,1,ls); if(ls<2) drawLeafN(gardenCtx,topX-sw*.1,topY+h*.25,-f.sway,f.grow*.8,-1,ls); }

    // Hints
    if(activeTool==='cloud'&&!f.watered){
      gardenCtx.globalAlpha=.3+Math.sin(t*2.5+f.x)*.22;
      gardenCtx.font='14px serif';gardenCtx.textAlign='center';gardenCtx.fillText('💧',topX,topY-20);gardenCtx.globalAlpha=1;
    }
    if(activeTool==='sickle'&&f.bloom&&f.bloomT>.4){
      gardenCtx.globalAlpha=.35+Math.sin(t*2+f.x)*.22;
      gardenCtx.font='14px serif';gardenCtx.textAlign='center';gardenCtx.fillText('🌙',topX,topY-26);gardenCtx.globalAlpha=1;
    }

    // Bud / bloom
    if(f.grow>.3&&!f.bloom){
      const bR=5+f.grow*8;
      gardenCtx.beginPath();gardenCtx.arc(topX,topY,bR,0,Math.PI*2);
      gardenCtx.fillStyle=`hsla(${f.hue},45%,70%,${.7+f.grow*.2})`;gardenCtx.fill();
      gardenCtx.beginPath();gardenCtx.arc(topX,topY,bR*.52,0,Math.PI*2);
      gardenCtx.fillStyle=`hsla(${f.hue-15},55%,80%,.8)`;gardenCtx.fill();
    }
    if(f.bloom){
      const glowR=42+f.bloomT*28+Math.sin(t*1.5+f.x)*4;
      const glow=gardenCtx.createRadialGradient(topX,topY,0,topX,topY,glowR);
      glow.addColorStop(0,`hsla(${f.hue+20},80%,75%,${f.bloomT*.3})`);
      glow.addColorStop(.5,`hsla(${f.hue},70%,65%,${f.bloomT*.12})`);
      glow.addColorStop(1,'transparent');
      gardenCtx.beginPath();gardenCtx.arc(topX,topY,glowR,0,Math.PI*2);gardenCtx.fillStyle=glow;gardenCtx.fill();
      drawPeonyAt(gardenCtx,topX,topY,f.bloomT,f.hue,f.petalCount,t,f.sway,1);
    }
    // Label above — higher when not bloomed
    if(f.grow>.2){
      const lOff=f.bloom ? f.bloomT*36+18 : 28+f.grow*12;
      gardenCtx.font=`italic ${11+f.grow*2}px 'Cormorant Garamond',serif`;
      gardenCtx.fillStyle=`rgba(60,40,30,${.55+f.grow*.35})`;
      gardenCtx.textAlign='center'; gardenCtx.fillText(f.word,topX,topY-lOff);
    }
  }

  // Inventory
  drawGardenInventory(gardenCtx,gardenW,gardenH);
  // Collected badge (bottom left)
  if(collectedFlowers.length>0){
    drawCornerBadge(gardenCtx,gardenW,gardenH,collectedFlowers.length,MAX_FLOWERS,'собрано',false);
  }

  gardenRAF=requestAnimationFrame(animGarden);
}

function drawGardenInventory(ctx,W,H) {
  const iw=86,pad=10,btnH=72,btnW=iw-14,gap=7;
  const ix=W-iw-pad, iy=H*.05;
  const tools=[
    {id:'seed',  icon:'🌱', label:'СЕМЕНА',  count:seedsInInventory, hideIfZero:true},
    {id:'cloud', icon:'🌧️', label:'ПОЛИТЬ',  count:null, darkIcon:true},
    {id:'sickle',icon:'🌙', label:'СЕРП',    count:null},
  ];
  const visible=tools.filter(tl=>!(tl.hideIfZero&&tl.count===0));

  // +collected block at bottom
  const hasCollected = collectedFlowers.length>0;
  const totalH=visible.length*(btnH+gap)+(hasCollected?(btnH+gap):0)+10;

  roundRect(ctx,ix,iy,iw,totalH,16);
  ctx.fillStyle='rgba(255,255,255,0.65)';ctx.fill();
  ctx.strokeStyle='rgba(160,120,140,0.22)';ctx.lineWidth=1;ctx.stroke();

  const buttons=[];
  visible.forEach((tool,i)=>{
    const ty=iy+7+i*(btnH+gap);
    const bx=ix+7;
    const isActive=activeTool===tool.id;
    const isLocked=(tool.id==='cloud'&&!flowers.some(f=>!f.watered&&!f.cut&&f.grow>.2))
                  ||(tool.id==='sickle'&&!flowers.some(f=>f.bloom&&!f.cut&&f.bloomT>.4));
    buttons.push({id:tool.id,x:bx,y:ty,w:btnW,h:btnH,locked:isLocked});
    roundRect(ctx,bx,ty,btnW,btnH,11);
    if(isActive){
      ctx.fillStyle='rgba(176,96,128,0.18)';ctx.fill();
      ctx.strokeStyle='rgba(176,96,128,0.55)';ctx.lineWidth=2;ctx.stroke();
    } else {
      ctx.fillStyle=isLocked?'rgba(0,0,0,0.05)':'rgba(255,255,255,0.6)';ctx.fill();
      ctx.strokeStyle=isLocked?'rgba(0,0,0,0.08)':'rgba(160,120,130,0.2)';ctx.lineWidth=1;ctx.stroke();
    }
    ctx.globalAlpha=isLocked?.22:1;
    // Cloud gets darker bg so it's visible
    if(tool.id==='cloud'&&!isActive&&!isLocked){
      roundRect(ctx,bx,ty,btnW,btnH,11);
      ctx.fillStyle='rgba(80,100,140,0.12)';ctx.fill();
    }
    ctx.font=`${btnH*.38}px serif`;ctx.textAlign='center';
    // Draw cloud manually if locked or invisible
    if(tool.id==='cloud'){
      const cx2=bx+btnW/2, cy2=ty+btnH*.42;
      const cr=btnH*.115;
      // Dark storm cloud
      const cloudCol=isLocked?'rgba(70,75,100,0.45)':isActive?'rgba(40,50,110,0.85)':'rgba(45,55,115,0.78)';
      ctx.fillStyle=cloudCol;
      // main cloud puffs
      [[0,0,cr*1.3],[cr*-1,cr*.3,cr*.95],[cr,cr*.3,cr*.95],[cr*-1.8,cr*.7,cr*.75],[cr*1.8,cr*.7,cr*.75],[0,cr*.8,cr*1.5]].forEach(([ox,oy,r])=>{
        ctx.beginPath();ctx.arc(cx2+ox,cy2+oy,r,0,Math.PI*2);ctx.fill();
      });
      // darker belly
      ctx.fillStyle=isLocked?'rgba(50,55,80,0.3)':'rgba(30,35,85,0.45)';
      ctx.beginPath();ctx.arc(cx2,cy2+cr*.8,cr*1.5,0,Math.PI);ctx.fill();
      // rain streaks
      if(!isLocked){
        ctx.strokeStyle=isActive?'rgba(100,140,255,0.9)':'rgba(80,110,220,0.7)';
        ctx.lineWidth=1.5;ctx.lineCap='round';
        [[-10,cy2+cr*2.2,-8,cy2+cr*3.2],[-2,cy2+cr*2.4,0,cy2+cr*3.5],[8,cy2+cr*2.1,6,cy2+cr*3.1]].forEach(([x1,y1,x2,y2])=>{
          ctx.beginPath();ctx.moveTo(cx2+x1,y1);ctx.lineTo(cx2+x2,y2);ctx.stroke();
        });
      }
    } else {
      ctx.fillText(tool.icon,bx+btnW/2,ty+btnH*.52);
    }
    ctx.font=`bold 8px 'JetBrains Mono',monospace`;
    ctx.fillStyle=isActive?'rgba(140,50,80,.9)':'rgba(90,60,70,.6)';
    ctx.fillText(tool.label,bx+btnW/2,ty+btnH*.83);
    if(tool.count!==null){
      const bx2=bx+btnW-12,by2=ty+8;
      ctx.beginPath();ctx.arc(bx2,by2,9,0,Math.PI*2);
      ctx.fillStyle='rgba(176,96,128,.9)';ctx.fill();
      ctx.font=`bold 9px 'JetBrains Mono',monospace`;
      ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(tool.count,bx2,by2);ctx.textBaseline='alphabetic';
    }
    ctx.globalAlpha=1;
  });

  // Collected flowers block
  if(hasCollected){
    const ci=visible.length;
    const ty=iy+7+ci*(btnH+gap);
    const bx=ix+7;
    roundRect(ctx,bx,ty,btnW,btnH,11);
    ctx.fillStyle='rgba(220,180,220,0.2)';ctx.fill();
    ctx.strokeStyle='rgba(180,120,160,0.3)';ctx.lineWidth=1;ctx.stroke();
    ctx.font=`${btnH*.38}px serif`;ctx.textAlign='center';
    ctx.globalAlpha=1;
    ctx.fillText('🌸',bx+btnW/2,ty+btnH*.52);
    ctx.font=`bold 8px 'JetBrains Mono',monospace`;
    ctx.fillStyle='rgba(130,70,100,.7)';
    ctx.fillText('СОБРАНО',bx+btnW/2,ty+btnH*.83);
    // badge
    const bx2=bx+btnW-12, by2=ty+8;
    ctx.beginPath();ctx.arc(bx2,by2,9,0,Math.PI*2);
    ctx.fillStyle='rgba(176,96,128,.9)';ctx.fill();
    ctx.font=`bold 9px 'JetBrains Mono',monospace`;
    ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(collectedFlowers.length,bx2,by2);ctx.textBaseline='alphabetic';
  }

  ctx._inv={buttons};
}

/* ══════════════════════════════════════════════════
   GAME 3 — BOUQUET
══════════════════════════════════════════════════ */
let bouquetCtx, bouquetW, bouquetH, bouquetRAF;
let bouquetViewIdx = -1; // -1 = latest

function startBouquet() {
  const canvas=document.getElementById('bouquetCanvas');
  if(!canvas) return;
  const W=panelW(),H=panelH();
  const s=setupCanvas(canvas,W,H);
  bouquetCtx=s.ctx; bouquetW=s.w; bouquetH=s.h;
  canvas.removeEventListener('click', onBouquetTap);
  canvas.removeEventListener('touchstart', onBouquetTap);
  onTap(canvas, onBouquetTap);
  if(bouquetRAF) cancelAnimationFrame(bouquetRAF);
  if(collectedFlowers.length>=MAX_FLOWERS) assembleBouquet();
  else animBouquetGallery();
}

function onBouquetTap(e) {
  const canvas=document.getElementById('bouquetCanvas');
  const {x,y}=eventPos(e,canvas);
  const ctx=bouquetCtx;
  if(!ctx) return;
  // Letter button
  if(ctx._bqLetter){
    const b=ctx._bqLetter;
    if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h){
      document.getElementById('letterPanel').classList.add('open');
      return;
    }
  }
  // Prev bouquet
  if(ctx._bqPrev){
    const b=ctx._bqPrev;
    if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h){
      const cur=bouquetViewIdx<0?savedBouquets.length-1:bouquetViewIdx;
      bouquetViewIdx=Math.max(0,cur-1);
      // No animation reset when browsing — only for new bouquets
      return;
    }
  }
  // Next bouquet
  if(ctx._bqNext){
    const b=ctx._bqNext;
    if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h){
      const cur=bouquetViewIdx<0?savedBouquets.length-1:bouquetViewIdx;
      const nxt=cur+1;
      bouquetViewIdx=nxt>=savedBouquets.length-1?-1:nxt;
      return;
    }
  }
}

/* Build one bouquet from collectedFlowers, save it */
function assembleBouquet() {
  const flowers10=collectedFlowers.splice(0,MAX_FLOWERS);
  const bouquet={id:Date.now(),flowers:flowers10.map(f=>({hue:f.hue,word:f.word}))};
  savedBouquets.push(bouquet);
  bouquetAnimT=0; // restart fly-in
  bouquetViewIdx=-1; // show latest
  saveState();
  resetGarden();
  updateNav();

  // Unlock letter — only show the tab button, no auto-popup
  if(!letterUnlocked){
    letterUnlocked=true; saveState();
    document.getElementById('letterTab').style.display='block';
    updateNav();
  }
  animBouquetGallery();
}

let bouquetAnimT = 0; // fly-in progress for latest bouquet

function animBouquetGallery() {
  if(!bouquetCtx) return;
  const t=Date.now()/1000;
  // Advance fly-in
  if(bouquetAnimT<1) bouquetAnimT=Math.min(1,bouquetAnimT+.012);
  bouquetCtx.clearRect(0,0,bouquetW,bouquetH);

  // Light pastel background
  // Clean pastel gradient — no blobs
  const sky=bouquetCtx.createLinearGradient(0,0,0,bouquetH);
  sky.addColorStop(0,'#ede6f8'); sky.addColorStop(.6,'#f5e8f2'); sky.addColorStop(1,'#f0e4f5');
  bouquetCtx.fillStyle=sky; bouquetCtx.fillRect(0,0,bouquetW,bouquetH);

  if(savedBouquets.length===0){
    bouquetCtx.font=`italic 20px 'Cormorant Garamond',serif`;
    bouquetCtx.fillStyle='rgba(140,100,150,.55)';bouquetCtx.textAlign='center';
    bouquetCtx.fillText('собери 10 пионов в саду',bouquetW/2,bouquetH/2);
  } else {
    // Show currently viewed bouquet
    const viewIdx = bouquetViewIdx<0 ? savedBouquets.length-1 : bouquetViewIdx;
    const viewing = savedBouquets[viewIdx];
    // Only animate the very latest bouquet when it first appears
    const isLatest = viewIdx===savedBouquets.length-1;
    const animT = isLatest ? bouquetAnimT : 1;
    drawFullBouquet(bouquetCtx,bouquetW/2,bouquetH*.44,viewing.flowers,t,animT);
  }

  // If collecting
  if(collectedFlowers.length>0&&collectedFlowers.length<MAX_FLOWERS){
    drawCornerBadge(bouquetCtx,bouquetW,bouquetH,collectedFlowers.length,MAX_FLOWERS,'для букета',true);
  }

  // Bouquet nav (prev/next) + letter button
  if(savedBouquets.length>0) drawBouquetUI(bouquetCtx, bouquetW, bouquetH, t);

  bouquetRAF=requestAnimationFrame(animBouquetGallery);
}

function drawBouquetUI(ctx, W, H, t) {
  // Prev/Next bouquet arrows if more than 1
  const idx = bouquetViewIdx < 0 ? savedBouquets.length-1 : bouquetViewIdx;
  if(savedBouquets.length>1){
    const arrowY=H*.88;
    // Prev
    if(idx>0){
      drawUIBtn(ctx, W/2-60, arrowY, '‹', 'предыдущий', t);
      ctx._bqPrev={x:W/2-90,y:arrowY-22,w:80,h:44};
    } else ctx._bqPrev=null;
    // Next
    if(idx<savedBouquets.length-1){
      drawUIBtn(ctx, W/2+60, arrowY, '›', 'следующий', t);
      ctx._bqNext={x:W/2+10,y:arrowY-22,w:80,h:44};
    } else ctx._bqNext=null;
  }

  // Letter button (if unlocked)
  if(letterUnlocked){
    drawUIBtn(ctx, W*.85, H*.1, '✉', 'письмо', t);
    ctx._bqLetter={x:W*.85-40,y:H*.1-22,w:80,h:44};
  }

  // Index dots
  if(savedBouquets.length>1){
    const total=savedBouquets.length;
    const spacing=14, startX=W/2-(total-1)*spacing/2;
    for(let i=0;i<total;i++){
      ctx.beginPath(); ctx.arc(startX+i*spacing, H*.82, i===idx?5:3.5, 0, Math.PI*2);
      ctx.fillStyle=i===idx?'rgba(150,100,180,.85)':'rgba(180,150,200,.35)'; ctx.fill();
    }
  }
}

function drawUIBtn(ctx, x, y, icon, label, t) {
  const w=84, h=46, r=14;
  roundRect(ctx, x-w/2, y-h/2, w, h, r);
  ctx.fillStyle='rgba(255,255,255,.7)'; ctx.fill();
  ctx.strokeStyle='rgba(180,140,200,.4)'; ctx.lineWidth=1.5; ctx.stroke();
  ctx.font=`20px serif`; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillStyle='rgba(120,80,150,.85)'; ctx.fillText(icon, x, y-4);
  ctx.font=`9px 'JetBrains Mono',monospace`; ctx.textBaseline='alphabetic';
  ctx.fillStyle='rgba(130,90,150,.6)'; ctx.fillText(label, x, y+h/2-5);
}

/* Draw a beautiful bouquet — proper bunch shape, not balloon cluster */
function drawFullBouquet(ctx, cx, cy, flowerArr, t, animT) {
  const n=flowerArr.length;
  const at=animT===undefined?1:animT; // 0→1 fly-in progress
  const seed=(flowerArr.reduce((a,f)=>a+f.hue,0)%100)/100;
  const ribHue=flowerArr[0].hue+30;

  // Hand grip point
  const gripY=cy+110;
  const gripX=cx;

  // Layout varies by seed — 4 different bunch shapes
  const positions=[];
  const shape=Math.floor(seed*4);
  if(shape===0){
    // Pyramid: 2-3-4-1
    [[2,55,115],[3,70,165],[4,65,215],[1,0,255]].forEach(([cnt,spread,upY])=>{
      Array.from({length:cnt},(_,k)=>(k-(cnt-1)/2)).forEach(k=>positions.push({x:cx+k*spread,y:gripY-upY+Math.abs(k)*7}));
    });
  } else if(shape===1){
    // Round dome: inner 4, outer 6
    [0,1,2,3].forEach(i=>{const a=i/4*Math.PI*2;positions.push({x:cx+Math.cos(a)*32,y:gripY-160+Math.sin(a)*22});});
    [0,1,2,3,4,5].forEach(i=>{const a=i/6*Math.PI*2;positions.push({x:cx+Math.cos(a)*65,y:gripY-160+Math.sin(a)*40});});
  } else if(shape===2){
    // Wide flat: 4-4-2
    [-1.5,-0.5,0.5,1.5].forEach(k=>positions.push({x:cx+k*48,y:gripY-105+Math.abs(k)*5}));
    [-1.5,-0.5,0.5,1.5].forEach(k=>positions.push({x:cx+k*38,y:gripY-165+Math.abs(k)*6}));
    [-0.5,0.5].forEach(k=>positions.push({x:cx+k*28,y:gripY-218}));
  } else {
    // Loose natural: scattered 3-3-4
    [-1,0,1].forEach(k=>positions.push({x:cx+k*55+(seed*20-10),y:gripY-105+Math.abs(k)*10}));
    [-1,0,1].forEach(k=>positions.push({x:cx+k*48+(seed*15-8),y:gripY-168+Math.abs(k)*8}));
    [-1.5,-0.5,0.5,1.5].forEach(k=>positions.push({x:cx+k*40+(seed*10-5),y:gripY-222+Math.abs(k)*9}));
  }

  // Fly-in: flowers start from grip and spread to positions
  const drawPositions=positions.map(p=>({
    x:lerp(gripX,p.x,at),
    y:lerp(gripY,p.y,at),
  }));

  // Wrapper / kraft paper cone
  ctx.save();
  const coneH=120*at, coneW=100*at;
  ctx.beginPath();
  ctx.moveTo(gripX,gripY+10);
  ctx.lineTo(gripX-coneW/2,gripY-coneH*.3);
  ctx.quadraticCurveTo(gripX-coneW/2,gripY-coneH*.6,gripX-coneW/2+15,gripY-coneH*.7);
  ctx.lineTo(gripX+coneW/2-15,gripY-coneH*.7);
  ctx.quadraticCurveTo(gripX+coneW/2,gripY-coneH*.6,gripX+coneW/2,gripY-coneH*.3);
  ctx.closePath();
  const cg=ctx.createLinearGradient(gripX-coneW/2,gripY,gripX+coneW/2,gripY);
  cg.addColorStop(0,`hsla(${ribHue-10},45%,72%,${.65*at})`);
  cg.addColorStop(.5,`hsla(${ribHue},50%,80%,${.7*at})`);
  cg.addColorStop(1,`hsla(${ribHue+10},45%,70%,${.6*at})`);
  ctx.fillStyle=cg;ctx.fill();
  ctx.strokeStyle=`hsla(${ribHue-5},40%,60%,${.4*at})`;ctx.lineWidth=1;ctx.stroke();
  ctx.restore();

  // Stems from grip to each flower position
  flowerArr.forEach((f,i)=>{
    const dp=drawPositions[i]||drawPositions[0];
    const midX=lerp(gripX,dp.x,.4);
    const midY=lerp(gripY,dp.y,.5)-20*at;
    ctx.beginPath();ctx.moveTo(gripX,gripY-15*at);
    ctx.quadraticCurveTo(midX,midY,dp.x,dp.y);
    ctx.strokeStyle=`rgba(55,120,40,${.55*at})`;ctx.lineWidth=2;ctx.stroke();
  });

  // Ribbon band around stems
  if(at>.3){
    const ra=Math.min(1,(at-.3)/.3);
    const bw=18*ra,bh=10*ra;
    ctx.beginPath();ctx.ellipse(gripX,gripY-15,bw*3,bh,0,0,Math.PI*2);
    ctx.fillStyle=`hsla(${ribHue},60%,70%,${.6*ra})`;ctx.fill();
    // bow loops
    [-1,1].forEach(dir=>{
      ctx.beginPath();
      ctx.moveTo(gripX,gripY-15);
      ctx.quadraticCurveTo(gripX+dir*32,gripY-40,gripX+dir*22,gripY-10);
      ctx.quadraticCurveTo(gripX+dir*5,gripY-5,gripX,gripY-15);
      ctx.fillStyle=`hsla(${ribHue},58%,68%,${.65*ra})`;ctx.fill();
    });
  }

  // Flowers — draw back rows first (painter order)
  const order=[...flowerArr.map((f,i)=>({...f,i,row:i<3?2:i<7?1:0}))];
  order.sort((a,b)=>b.row-a.row);
  order.forEach(f=>{
    const dp=drawPositions[f.i]||drawPositions[0];
    if(at<0.05) return;
    const dist=Math.abs(f.i-n/2);
    const scale=(0.9+f.i*.01-dist*.03)*at;
    const bloom=Math.min(1,at*1.4);
    // soft glow
    const gr=ctx.createRadialGradient(dp.x,dp.y,0,dp.x,dp.y,40*scale);
    gr.addColorStop(0,`hsla(${f.hue+15},80%,78%,${.2*bloom})`);gr.addColorStop(1,'transparent');
    ctx.beginPath();ctx.arc(dp.x,dp.y,40*scale,0,Math.PI*2);ctx.fillStyle=gr;ctx.fill();
    drawPeonyAt(ctx,dp.x,dp.y,bloom,f.hue,10,t,seed*Math.PI+f.i*.5,scale);
  });

  // Label
  if(at>.8){
    const la=Math.min(1,(at-.8)/.2);
    ctx.save();
    ctx.textAlign='center';
    // Line 1 — big, dark, stroked for contrast
    ctx.font=`italic 24px 'Cormorant Garamond',serif`;
    ctx.strokeStyle=`rgba(255,245,255,${.7*la})`;
    ctx.lineWidth=4; ctx.lineJoin='round';
    ctx.strokeText('Букет звёздных пионов', cx, gripY+42);
    ctx.fillStyle=`rgba(72,35,90,${.95*la})`;
    ctx.fillText('Букет звёздных пионов', cx, gripY+42);
    // Line 2 — smaller but still dark
    ctx.font=`italic 16px 'Cormorant Garamond',serif`;
    ctx.strokeStyle=`rgba(255,245,255,${.6*la})`;
    ctx.lineWidth=3;
    ctx.strokeText('для лучшей девочки в мире', cx, gripY+64);
    ctx.fillStyle=`rgba(100,55,120,${.82*la})`;
    ctx.fillText('для лучшей девочки в мире', cx, gripY+64);
    ctx.restore();
  }
}

function drawMiniPeony(ctx, cx, cy, flowerArr, t) {
  ctx.beginPath();ctx.arc(cx,cy,22,0,Math.PI*2);
  ctx.fillStyle='rgba(255,255,255,.05)';ctx.fill();
  ctx.strokeStyle='rgba(200,160,220,.2)';ctx.lineWidth=1;ctx.stroke();
  const f=flowerArr[Math.floor(flowerArr.length/2)];
  drawPeonyAt(ctx,cx,cy,.85,f.hue,8,t,cx*.01,.55);
}

/* ══════════════════════════════════════════════════
   ENTRY POINT
══════════════════════════════════════════════════ */

function pulseNavArrow(dir) {
  const btn = document.getElementById(dir === 'right' ? 'navRight' : 'navLeft');
  if (!btn) return;
  btn.classList.remove('pulse');
  void btn.offsetWidth; // reflow
  btn.classList.add('pulse');
  setTimeout(() => btn.classList.remove('pulse'), 2000);
}

function enterSite() {
  document.getElementById('screen-intro').classList.remove('active');
  document.getElementById('screen-main').classList.add('active');
  document.querySelectorAll('.game-screen').forEach(s=>s.style.opacity='0');
  currentScreen=0;
  resumeScreen('stars');
  updateNav();
}

window.addEventListener('DOMContentLoaded',()=>{
  loadState();
  document.getElementById('screen-intro').classList.add('active');
  document.getElementById('btnEnter').addEventListener('click',enterSite);
  document.addEventListener('keydown',e=>{
    if(document.getElementById('screen-intro').classList.contains('active')&&(e.key==='Enter'||e.key===' '))enterSite();
  });
  document.getElementById('navLeft').addEventListener('click',()=>navigateTo(currentScreen-1,-1));
  document.getElementById('navRight').addEventListener('click',()=>navigateTo(currentScreen+1,1));
  document.getElementById('letterTab').addEventListener('click',()=>{
    document.getElementById('letterPanel').classList.add('open');
  });
  document.getElementById('btnCloseLetter').addEventListener('click',()=>{
    document.getElementById('letterPanel').classList.remove('open');
  });
  document.getElementById('btnCloseFirstLetter').addEventListener('click',()=>{
    document.getElementById('firstLetterOverlay').classList.remove('open');
  });

  // Resize
  let resizeT=null;
  window.addEventListener('resize',()=>{
    clearTimeout(resizeT);
    resizeT=setTimeout(()=>{
      const name=SCREENS[currentScreen];
      if(name==='stars'){
        const c=document.getElementById('starsCanvas');
        const ss=setupCanvas(c,panelW(),panelH());
        starsCtx=ss.ctx;starsW=ss.w;starsH=ss.h;animStars._bg=null;
        starsArr.forEach(s=>{s.x=Math.min(s.x,starsW-20);s.y=Math.min(s.y,starsH-20);});
      } else if(name==='garden'){
        const c=document.getElementById('gardenCanvas');
        const ss=setupCanvas(c,panelW(),panelH());
        gardenCtx=ss.ctx;gardenW=ss.w;gardenH=ss.h;animGarden._bg=null;
        flowers.forEach(f=>{f.groundY=gardenH*.78;});
      } else if(name==='bouquet'){
        startBouquet();
      }
    },250);
  });
});
