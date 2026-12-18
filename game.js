'use strict';
const $=id=>document.getElementById(id), canvas=$('game'), ctx=canvas.getContext('2d');
// Larger sector goals restore substantial flight time as combat abilities get stronger.
const levelTarget=()=>flightMode==='survival'?45:Math.round((7200+(level-1)*3600)*flightModes[flightMode].goal);
const levelEarned=()=>flightMode==='survival'?time:Math.max(0,score-stageStartScore);
const defaultMode=()=>typeof matchMedia==='function'&&matchMedia('(hover: hover) and (pointer: fine)').matches?'pc':'iphone';
let mode='iphone',activePointer=null,dragStart=0,shipStart=0,canvasLeft=0,lastMouseClientX=null;
let lastTouchClientX=null;
const TOUCH_GAIN=1.15;
// Mobile fire placement is independent of steering and saved across launches.
let fireSide='left';
try{const savedSide=localStorage.getItem('neon-drift-fire-side');if(savedSide==='right'||savedSide==='left')fireSide=savedSide}catch{}
function fireSideUI(){
  document.body.classList.toggle('fire-left',fireSide==='left');
  const b=$('fire-side');b.textContent='FIRE: '+fireSide.toUpperCase();
  b.setAttribute('aria-pressed',String(fireSide==='left'));
  b.setAttribute('aria-label','Fire button on '+fireSide+'; tap to switch sides');
}
$('fire-side').addEventListener('click',()=>{fireSide=fireSide==='left'?'right':'left';try{localStorage.setItem('neon-drift-fire-side',fireSide)}catch{}fireSideUI()});fireSideUI();
let sceneDirty=true,lastDrawnState='',hudCountdown=0;
const spriteCache=new Map(),labelWidths=new Map();
// Resolution is independent of world/steering coordinates. Never resize the game world to improve FPS.
const PIXEL_BUDGETS=[1000000,650000,420000],SPRITE_SCALE=2;
let stableWindows=0,recoveryDelay=10;
let graphicsMode='ultra',qualityStep=0,perfElapsed=0,perfFrames=0,slowWindows=0,measuredFPS=null;
const presets=['auto','low','standard','high','ultra'];
try{const saved=localStorage.getItem('neon-drift-graphics');if(presets.includes(saved))graphicsMode=saved}catch{}
function presetName(){return graphicsMode[0].toUpperCase()+graphicsMode.slice(1)}
let w=360,h=520,dpr=1,state='ready',score=0,lives=3,best=0,x=180,target=180,time=0,spawn=0,starSpawn=0,invuln=0,objects=[],particles=[],last=0,dragging=false,keys={},toastTime=0;
try{best=Math.max(0,Number(localStorage.getItem('neon-drift-best'))||0)}catch{} $('best').textContent=best.toLocaleString();
// Audio is created only by Play / Resume / the sound button: never on page load.
let audioCtx=null,audioMaster=null,muted=false,activeAudioVoices=0;
const MAX_AUDIO_VOICES=32;
try{muted=localStorage.getItem('neon-drift-muted')==='true'}catch{}
function soundUI(){$('sound').textContent=muted?'SOUND OFF':'SOUND ON';$('sound').setAttribute('aria-pressed',String(muted));$('sound').setAttribute('aria-label',muted?'Enable sound effects':'Mute sound effects')}
function audioGate(){if(audioMaster&&audioCtx){audioMaster.gain.cancelScheduledValues(audioCtx.currentTime);audioMaster.gain.setValueAtTime(!muted&&!document.hidden&&(state==='playing'||state==='over'||state==='intermission'||state==='docking'||state==='launching')?.24:0,audioCtx.currentTime)}}
function unlockAudio(){if(muted)return;try{if(!audioCtx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;audioCtx=new AC();audioMaster=audioCtx.createGain();audioMaster.connect(audioCtx.destination)}if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});audioGate()}catch{}}
const soundNotes={gear:[[117,58,.29,0,.45],[340,124,.14,.16,.28]],boost:[[80,440,1,0,.35],[128,960,.86,.11,.18]],bay:[[280,450,.15,0,.15],[540,760,.2,.17,.14]],dock:[[330,180,.32,0,.13],[420,260,.38,.18,.11],[660,880,.12,.65,.14]],launch:[[180,520,.35,0,.16],[420,1050,.42,.22,.16]],intercept:[[880,260,.07,0,.085]],vortex:[[240,55,.55,0,.24],[600,125,.38,.08,.16]],phoenix:[[180,540,.30,0,.22],[480,960,.36,.12,.16]],charged:[[520,780,.10,0,.17],[780,1170,.14,.12,.21]],super:[[180,840,.38,0,.32],[95,58,.45,0,.25],[400,1100,.45,.1,.18]],warp:[[145,470,.28,0,.18],[330,660,.32,.07,.16]],boss:[[145,95,.23,0,.26],[95,62,.35,.28,.26],[180,100,.24,.58,.18]],atomic:[[90,40,.5,0,.35],[440,880,.25,.08,.2],[880,1320,.25,.25,.15]],shot:[[620,160,.075,0,.12]],pickup:[[660,880,.09,0,.25],[880,1320,.14,.08,.22]],star:[[1100,1500,.06,0,.16]],hit:[[140,45,.2,0,.4]],rock:[[190,65,.09,0,.18]],level:[[523,523,.1,0,.25],[659,659,.1,.1,.25],[784,1046,.2,.2,.25]],over:[[440,330,.16,0,.25],[330,220,.16,.15,.25],[220,80,.3,.3,.25]]};
function sfx(kind){if(muted||!audioCtx||audioCtx.state!=='running'||document.hidden||state==='paused'||state==='ready')return;try{for(const [from,to,duration,delay,volume] of soundNotes[kind]||[]){if(activeAudioVoices>=MAX_AUDIO_VOICES)break;const osc=audioCtx.createOscillator(),gain=audioCtx.createGain(),at=audioCtx.currentTime+delay;osc.type=kind==='hit'||kind==='rock'?'triangle':'sine';osc.frequency.setValueAtTime(from,at);osc.frequency.exponentialRampToValueAtTime(to,at+duration);gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(volume,at+.008);gain.gain.exponentialRampToValueAtTime(.0001,at+duration);osc.connect(gain);gain.connect(audioMaster);osc.start(at);osc.stop(at+duration+.02);activeAudioVoices++;osc.onended=()=>{activeAudioVoices=Math.max(0,activeAudioVoices-1);osc.disconnect();gain.disconnect()}}}catch{}}
$('sound').addEventListener('click',()=>{muted=!muted;try{localStorage.setItem('neon-drift-muted',String(muted))}catch{}soundUI();if(!muted)unlockAudio();audioGate()});soundUI();
const deviceMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
let motionChoice='Full';
try{const stored=localStorage.getItem('nd-motion');if(['Full','Gentle','System'].includes(stored))motionChoice=stored}catch{}
let reducedMotion=motionChoice==='Gentle'||(motionChoice==='System'&&deviceMotion);
function cycleMotion(){
 motionChoice=({System:'Full',Full:'Gentle',Gentle:'System'})[motionChoice];
 reducedMotion=motionChoice==='Gentle'||(motionChoice==='System'&&deviceMotion);
 try{localStorage.setItem('nd-motion',motionChoice)}catch{}
 sceneDirty=true;renderHomeSettings()
}
// Cinematic docking is the default. Saved flight and docking choices take priority.
let dockingCinematics=true;
try{dockingCinematics=localStorage.getItem('neon-drift-docking-cinematics')!=='off'}catch{}
// Independent save so older pilot profiles and flight records stay intact.
const fleetKey='nd-fleet-28',formations=['Delta','Wide','Spearhead'],mods=[
 ['Capacitors','4% faster weapon fire per rank',140],
 ['Reactor','5% extra super charge per rank',160],
 ['Escort tanks','5 extra seconds per wingman per rank',100],
 ['Shield coils','1 extra second per shield pickup per rank',120]
];
const fleet={credits:0,ranks:[0,0,0,0],formation:0,completed:0,mode:dockingCinematics?'Cinematic':'Instant'};
let storageOK=true,contract=null,sectorPay=0,serviced=false;
try{
 const f=JSON.parse(localStorage.getItem(fleetKey)||'{}');
 for(const k of ['credits','completed','formation'])if(Number.isSafeInteger(f[k])&&f[k]>=0)fleet[k]=f[k];
 fleet.formation%=3;fleet.ranks=fleet.ranks.map((_,i)=>[1,2,3].includes(f.ranks?.[i])?f.ranks[i]:0);
 if(['Cinematic','Quick','Instant'].includes(f.mode))fleet.mode=f.mode;
}catch{storageOK=false}
dockingCinematics=fleet.mode!=='Instant';
function storeFleet(){try{localStorage.setItem(fleetKey,JSON.stringify(fleet));storageOK=true}catch{storageOK=false}}
function newMission(){
 const goals=[['stars',10,'Collect 10 stars'],['rocks',12,'Break 12 rocks'],['guns',3,'Catch 3 weapons'],['invaders',4,'Destroy 4 fighters'],['bosses',1,'Defeat the flagship']];
 const [key,goal,title]=goals[(level-1)%5];
 contract={key,goal,title,start:runStats[key],done:false};sectorPay=0;serviced=false;
}
function missionText(){
 if(!contract)return '';
 const m=contract;
 return m.done?'✓ '+m.title+' · +50 CR':m.title+' · '+Math.min(m.goal,runStats[m.key]-m.start)+'/'+m.goal;
}
function checkMission(){
 if(!contract||contract.done||runStats[contract.key]-contract.start<contract.goal)return;
 contract.done=true;fleet.completed++;fleet.credits+=50;sectorPay+=50;storeFleet();notify('MISSION COMPLETE · +50 CR');sfx('charged')
}
function paySector(){
 checkMission();const amount=level%5===0?200:100;fleet.credits+=amount;sectorPay+=amount;storeFleet()
}
function dockButton(){
 const b=$('engineering');if(b)b.textContent='Engineering · '+fleet.credits+' CR · '+formations[fleet.formation]+' ›';
}
function renderEngineering(){
 $('panel-title').textContent='Fleet engineering';
 $('panel-sub').textContent=fleet.credits+' CR available · '+fleet.completed+' missions completed'+(storageOK?'':' · Storage unavailable, session only');
 const tile=(key,title,detail,disabled=false,on=false)=>'<button class="command-tile" data-shop="'+key+'" '+(disabled?'disabled':'')+' style="'+(on?'border-color:#86f8db;background:#123439':'')+'"><span><strong>'+title+'</strong><small>'+detail+'</small></span></button>';
 const dock=state==='intermission';
 $('panel-content').innerHTML=(contract&&['intermission','paused'].includes(state)?'<h3>'+missionText()+'</h3>':'')+
 (dock?tile('repair','Deck repair · 60 CR',flightMode==='iron'?'Unavailable in Iron Flight':serviced?'Repair complete':lives>=maxLives()?'Shields full':'Restore one shield now · once per stop',serviced||fleet.credits<60||lives>=maxLives()||flightMode==='iron'):'')+
 '<h3>Wing formation</h3><div class="command-grid">'+formations.map((name,i)=>tile('f'+i,name,['Balanced cover','Cover both flanks','Focus forward fire'][i],false,i===fleet.formation)).join('')+
 '</div><h3>Permanent fleet upgrades</h3><div class="command-grid">'+mods.map(([name,desc,base],i)=>{
 const rank=fleet.ranks[i],price=base*(rank+1);
 return tile(i,name+' · '+rank+'/3',desc+' · '+(rank===3?'MAX':'Buy for '+price+' CR'),rank===3||price>fleet.credits)
 }).join('')+'</div><p style="line-height:1.5;color:#b5ccdf">Earn 100 CR per sector or 200 CR per flagship sector. Optional missions award 50 CR. Upgrades apply to every fighter on this device.</p>'
}
$('panel-content').addEventListener('click',e=>{
 const b=e.target.closest('[data-shop]');if(!b||b.disabled||modalKind!=='engineering')return;
 const key=b.dataset.shop;
 if(key==='repair'){
  if(state!=='intermission'||lives>=maxLives()||flightMode==='iron'||serviced||fleet.credits<60)return;
  fleet.credits-=60;lives++;serviced=true;hud();
  $('dock-status').querySelector('small').textContent='Repair complete · '+lives+'/'+maxLives()+' shields';
  if(lives===maxLives()){
    upgradeOffers=upgradeOffers.filter(o=>o.id!=='repair');
    if(!upgradeOffers.length)upgradeOffers.push({id:'reserve',icon:'⬡',name:'Reserve shield',desc:'Start with 5 seconds of protection'});
    if(selectedUpgrade==='repair')selectedUpgrade='';renderUpgradeOffers()
  }
 }else if(key[0]==='f')fleet.formation=Number(key[1]);
 else{
  const i=Number(key),price=mods[i][2]*(fleet.ranks[i]+1);if(fleet.ranks[i]>=3||price>fleet.credits)return;
  fleet.credits-=price;fleet.ranks[i]++;
  if(i===2)for(const a of wingmen)a.ttl+=5
 }
 storeFleet();dockButton();renderEngineering();sfx('pickup')
});
function showWarship(b,c){
 const k=b.kind,wide=Math.min(138,w*.21),color=['#493d76','#216088','#853c40','#375c50'][k];
 for(const s of [-1,1]){
  ctx.save();ctx.scale(s,1);
  const engine=b.engines.find(e=>e.dx*s>0),live=engine.hp>0;
  const path=(fill,...pts)=>{ctx.fillStyle=fill;ctx.beginPath();for(const [a,y] of pts)ctx.lineTo(a,y);ctx.closePath();ctx.fill();ctx.strokeStyle='#adcee55c';ctx.stroke()};
  const z=Math.abs(engine.dx),sweep=[-12,16,-22,4][k];
  path(color,[0,-27],[33,-35],[z,sweep-14],[z,sweep+12],[50,18],[0,26]);
  path('#1c2337',[6,-24],[30,-28],[z-8,sweep-7],[47,10],[21,14]);
  path('#91a7c2',[16,-23],[28,-29],[59,-14],[30,-16]);
  for(let j=0;j<6;j++){ctx.fillStyle=j%3?c:'#fff4b5';ctx.fillRect(25+5*j,-6+2*Math.sin(j),3,3)}
  if(live){
   ctx.translate(z,0);
   path(color,[-17,-19],[0,-29],[17,-17],[14,13],[5,20],[-14,13]);
   ctx.fillStyle='#09172b';ctx.fillRect(-10,-16,20,26);
   for(let j=0;j<3;j++){ctx.fillStyle=engine.hp>j?c:'#3c3d46';ctx.fillRect(-7,3-j*8,14,5)}
   ctx.fillStyle='#ffb872';ctx.fillRect(-6,14,12,5);
  }else{ctx.fillStyle='#080f1a';ctx.fillRect(z-12,-12,23,22);ctx.fillStyle='#ff8956';ctx.fillRect(z-10,-3,10,3)}
  ctx.restore()
 }
 const r=18+2*Math.sin(b.t*3);
 ctx.fillStyle='#0a1828';ctx.beginPath();ctx.arc(0,0,22,0,7);ctx.fill();
 ctx.strokeStyle=c;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.stroke();
 ctx.fillStyle=c;ctx.beginPath();ctx.arc(0,0,10,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.fillRect(-4,-4,8,8);
}
function disableEngine(e,damage){
 e.hp=Math.max(0,e.hp-damage);burst(boss.x+e.dx,boss.y,boss.type.color,6);
 if(!e.hp){impact(boss.x+e.dx,boss.y,'#ffa465',52);sfx('rock');notify('ENGINE DOWN · FLAGSHIP SLOWED');bossDamage(3)}
}

function toggleDockingCinematics(){fleet.mode=({Cinematic:'Quick',Quick:'Instant',Instant:'Cinematic'})[fleet.mode];dockingCinematics=fleet.mode!=='Instant';storeFleet();try{localStorage.setItem('neon-drift-docking-cinematics',dockingCinematics?'on':'off')}catch{}}
const displayStyles=['modern','retro','classic'],displayNames={modern:'Modern',retro:'Retro',classic:'Classic CRT'};
let displayStyle='modern';try{const saved=localStorage.getItem('neon-drift-display-style');displayStyle=displayStyles.includes(saved)?saved:localStorage.getItem('neon-drift-crt')==='true'?'retro':'modern'}catch{}
function crtUI(){document.body.classList.toggle('crt',displayStyle!=='modern');document.body.classList.toggle('crt-retro',displayStyle==='retro');document.body.classList.toggle('crt-classic',displayStyle==='classic');const b=$('crt');b.textContent=displayStyle==='modern'?'CRT OFF':displayStyle==='retro'?'RETRO':'CRT MAX';b.setAttribute('aria-pressed',String(displayStyle!=='modern'));b.setAttribute('aria-label','Display style: '+displayNames[displayStyle]+'. Tap to cycle.');b.title='Display: '+displayNames[displayStyle]+' · tap to cycle'}
$('crt').addEventListener('click',()=>{displayStyle=displayStyles[(displayStyles.indexOf(displayStyle)+1)%displayStyles.length];try{localStorage.setItem('neon-drift-display-style',displayStyle);localStorage.setItem('neon-drift-crt',String(displayStyle!=='modern'))}catch{}crtUI()});crtUI();
const stars=Array.from({length:65},()=>({x:Math.random(),y:Math.random(),s:Math.random()*1.4+.4,v:Math.random()*.8+.3})),lowStars=stars.slice(0,25);
function resize(){
  const r=canvas.getBoundingClientRect(),oldLeft=canvasLeft;canvasLeft=r.left;
  if(r.width<=0||r.height<=0)return;
  const old=w,oldH=h;w=r.width;h=r.height;
  syncBacking();
  if(old!==w||oldH!==h){
    x=Math.max(18,Math.min(w-18,x/old*w));target=Math.max(18,Math.min(w-18,target/old*w));
    for(const o of objects){o.x=o.x/old*w;o.y=o.y/oldH*h}
    for(const b of bullets){b.x=b.x/old*w;b.y=b.y/oldH*h}
    for(const e of enemyShots){e.x=e.x/old*w;e.y=e.y/oldH*h}
    for(const d of supportDrones){d.x=d.x/old*w;d.y=d.y/oldH*h}
    for(const o of objects)if(o.lockX!=null)o.lockX=o.lockX/old*w;else if(o.mark!=null)o.mark=o.mark/old*w;resetFX();if(boss){boss.x=boss.x/old*w;boss.aim=boss.aim/old*w;boss.lanes=boss.lanes.map(lane=>lane/old*w);boss.y=Math.min(110,h*.3)}
    // A mobile drag uses incremental CSS-pixel deltas; keep capture through viewport reflow.
    if(mode!=='iphone'){activePointer=null;dragging=false;}sceneDirty=true;
  }
  // Keep the PC ship aligned with the real pointer if the HUD or viewport reflows.
  if(mode==='pc'&&state==='playing'&&activePointer===null&&lastMouseClientX!==null&&(old!==w||oldLeft!==canvasLeft))target=mouseTarget(lastMouseClientX);
}
function syncBacking(){
  const budget=qualityStep?PIXEL_BUDGETS[qualityStep]:({low:420000,standard:750000,auto:1000000,high:1450000,ultra:2100000})[graphicsMode];
  const scale=Math.max(.30,Math.min(devicePixelRatio||1,graphicsMode==='ultra'?2:1.5,Math.sqrt(budget/(w*h))));
  const pw=Math.max(1,Math.round(w*scale)),ph=Math.max(1,Math.round(h*scale));
  if(canvas.width!==pw||canvas.height!==ph||dpr!==scale){
    dpr=scale;if(canvas.width!==pw)canvas.width=pw;if(canvas.height!==ph)canvas.height=ph;
    // Exact backing dimensions keep pointer and game-space positions aligned, even below 1x.
    ctx.setTransform(pw/w,0,0,ph/h,0,0);sceneDirty=true;
  }
}
function graphicsUI(){
  const label='FX '+graphicsMode.toUpperCase()+(measuredFPS===null?'':' · '+measuredFPS+' FPS');
  hudText('graphics',label);
  $('graphics').removeAttribute('aria-pressed');
  hudAttr('graphics','title',presetName()+' · '+Math.round(dpr*100)+'% render scale · tap to change quality');
}
function resetPerfWindow(){stableWindows=0;perfElapsed=perfFrames=slowWindows=0;measuredFPS=null}
function trackPerformance(elapsed){
  if(!(elapsed>0))return;
  perfElapsed+=elapsed;perfFrames++;
  if(perfElapsed<1.25)return;
  measuredFPS=Math.round(perfFrames/perfElapsed);
  slowWindows=measuredFPS<45?slowWindows+1:0;
  if(graphicsMode!=='low'&&qualityStep<PIXEL_BUDGETS.length-1&&slowWindows>=2){
    qualityStep++;slowWindows=stableWindows=0;syncBacking();
  }else if(qualityStep>0){
    stableWindows=measuredFPS>=55?stableWindows+1:0;
    if(stableWindows>=recoveryDelay){
      qualityStep--;stableWindows=0;recoveryDelay=Math.min(48,recoveryDelay*2);syncBacking()
    }
  }
  perfElapsed=perfFrames=0;graphicsUI();
}
$('graphics').addEventListener('click',()=>{
  graphicsMode=presets[(presets.indexOf(graphicsMode)+1)%presets.length];qualityStep=0;recoveryDelay=10;resetPerfWindow();
  try{localStorage.setItem('neon-drift-graphics',graphicsMode)}catch{}
  syncBacking();graphicsUI();
});
new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize',resize,{passive:true});
const shipY=()=>h-Math.min(54,h*.16);
const guns={pulse:{name:'PULSE',label:'P',color:'#94f2e5',interval:.38},rapid:{name:'RAPID',label:'R',color:'#ffe090',interval:.13},spread:{name:'SPREAD',label:'W',color:'#c8a7ff',interval:.52},
  five:{name:'STARBURST',label:'5',color:'#ff9dcf',interval:.52},
  missile:{name:'HOMING',label:'H',color:'#ffad6c',interval:.46},
  laser:{name:'LASER',label:'L',color:'#ff728f',interval:.14},
  lightning:{name:'LIGHTNING',label:'Z',color:'#a8d8ff',interval:.48},
  drone:{name:'DRONES',label:'D',color:'#c4ffa0',interval:.34}
};
const boosts={atomic:{name:'ATOMIC',label:'A',color:'#ffe87b'},shield:{name:'SHIELD',label:'S',color:'#7cdbff'},slow:{name:'SLOW',label:'T',color:'#9db3ff'},magnet:{name:'MAGNET',label:'M',color:'#ffb2df'},wingman:{name:'WINGMAN',label:'W+',color:'#a6ffe7'},attackDrone:{name:'ATTACK DRONE',label:'D+',color:'#83d8ff'},defenseDrone:{name:'DEFENSE DRONE',label:'D◆',color:'#b9a2ff'},salvageDrone:{name:'SALVAGE DRONE',label:'D★',color:'#ffe19a'},overdrive:{name:'OVERDRIVE',label:'O+',color:'#ffad79'},wingBeacon:{name:'FLEET BEACON',label:'W★',color:'#8dffd0'}};
let level=1,gun='',gunTime=0,fireTime=0,shieldTime=0,slowTime=0,magnetTime=0,pickupSpawn=2,pickupIndex=0,bullets=[];
let boss=null,bossDefeated=false,enemyShots=[],gunPickups=0,shipTier=0;
const legendary=['five','missile','laser','lightning','drone'];
const ships=[
  {id:'scout',name:'Scout',color:'#83f2e4',mark:'I',points:0,bosses:0,desc:'Balanced original fighter.'},
  {id:'interceptor',name:'Interceptor',color:'#ffb46e',mark:'II',points:3000,bosses:0,desc:'40% faster steering response.',steer:.4},
  {id:'aegis',name:'Aegis',color:'#93caff',mark:'III',points:7500,bosses:0,desc:'Shield pickups last 4 seconds longer.',shield:4},
  {id:'wraith',name:'Wraith',color:'#c4a2ff',mark:'IV',points:15000,bosses:0,desc:'Weapons last 3 seconds longer.',duration:3},
  {id:'nova',name:'Nova',color:'#ffe084',mark:'V',points:30000,bosses:0,desc:'15% quicker firing and +1 boss damage.',rate:.15,damage:1},
  {id:'titan',name:'Titan',color:'#b8ff85',mark:'VI',points:0,bosses:5,desc:'Weapons last 2s longer; shields last 3s longer.',duration:2,shield:3},
  {id:'phantom',name:'Phantom',color:'#ff83d1',mark:'VII',points:45000,bosses:0,desc:'30% faster steering and 10% quicker firing.',steer:.30,rate:.10},
  {id:'valkyrie',name:'Valkyrie',color:'#73b8ff',mark:'VIII',points:75000,bosses:0,desc:'Weapons last 4s longer; shields last 2s longer.',duration:4,shield:2},
  {id:'eclipse',name:'Eclipse',color:'#ff937b',mark:'IX',points:110000,bosses:0,desc:'20% quicker firing and +1 boss damage.',rate:.20,damage:1},
  {id:'leviathan',name:'Leviathan',color:'#c6f7aa',mark:'X',points:0,bosses:10,desc:'Shields last 5s longer and +2 boss damage.',shield:5,damage:2},
  {id:'spectre',name:'Spectre',color:'#88ffe9',mark:'XI',points:140000,bosses:0,desc:'45% faster steering and 20% quicker firing.',steer:.45,rate:.20},
  {id:'aurora',name:'Aurora',color:'#f6b4ff',mark:'XII',points:180000,bosses:0,desc:'25% faster superweapon charging; weapons last 2s longer.',charge:.25,duration:2},
  {id:'sentinel',name:'Sentinel',color:'#ffce86',mark:'XIII',points:0,bosses:15,desc:'Shields last 6s longer and +2 boss damage.',shield:6,damage:2},
  {id:'hyperion',name:'Hyperion',color:'#b3caff',mark:'XIV',points:250000,bosses:0,desc:'25% quicker firing and +2 boss damage.',rate:.25,damage:2},
  {"id":"starrebel","name":"Star Rebel","mark":"XV","color":"#dfe7f0","accent":"#e95063","detail":"#ffc76f","theme":"Space-opera rebel fighter","points":12000,"bosses":0,"desc":"Four-wing attack craft. 15% faster firing.","rate":0.15},
  {"id":"ionfang","name":"Ion Fang","mark":"XVI","color":"#657b97","accent":"#293447","detail":"#67eaff","theme":"Space-opera twin-panel interceptor","points":28000,"bosses":0,"desc":"Twin ion panels. 35% faster steering and 10% faster firing.","steer":0.35,"rate":0.1},
  {"id":"starvoyager","name":"Star Voyager","mark":"XVII","color":"#c5d5e4","accent":"#5898f0","detail":"#ef646f","theme":"Starship exploration cruiser","points":50000,"bosses":0,"desc":"Saucer and twin warp nacelles. Weapons last 3s longer; +15% super charge.","duration":3,"charge":0.15},
  {"id":"nightvigil","name":"Night Vigil","mark":"XVIII","color":"#59637c","accent":"#242c40","detail":"#f8dd73","theme":"Gothic night vigilante","points":90000,"bosses":0,"desc":"Bat-wing stealth fighter. 40% faster steering.","steer":0.4},
  {"id":"solarguardian","name":"Solar Guardian","mark":"XIX","color":"#387be5","accent":"#f14e64","detail":"#ffe277","theme":"Red-caped solar hero","points":150000,"bosses":0,"desc":"Solar-powered defender. +1 boss damage; 20% faster super charge.","damage":1,"charge":0.2},
  {"id":"webweaver","name":"Web Weaver","mark":"XX","color":"#e94b68","accent":"#375fca","detail":"#edfaff","theme":"Red-and-blue web-slinger","points":220000,"bosses":0,"desc":"Agile web-wing fighter. 30% faster steering; 20% faster firing.","steer":0.3,"rate":0.2},
  {"id":"gammaforce","name":"Gamma Force","mark":"XXI","color":"#95df58","accent":"#7549b5","detail":"#eaffaa","theme":"Gamma-powered green powerhouse","points":0,"bosses":20,"desc":"Heavy gamma armor. Shields last 6s longer; +2 boss damage.","shield":6,"damage":2}
];
// Distinct original pixel-art hulls; the collision radius stays the same.
const shipPixels={
  scout:['000010000','000111000','000111000','001111100','011111110','111111111','111000111'],
  interceptor:['000010000','000111000','000111000','100111001','111111111','011111110','001000100'],
  aegis:['001111100','011111110','111111111','111111111','111111111','011111110','001101100'],
  wraith:['100010001','110111011','011111110','001111100','011111110','111111111','110000011'],
  nova:['000010000','100111001','110111011','111111111','111111111','011111110','010101010'],
  titan:['011010110','111111111','110111011','111111111','111111111','111111111','101000101'],
  phantom:['100010001','100111001','110111011','011111110','001111100','011010110','100000001'],
  valkyrie:['000010000','010111010','010111010','110111011','111111111','101111101','100101001'],
  eclipse:['001010100','011111110','110111011','111111111','011111110','001111100','001010100'],
  leviathan:['010010010','111111111','111111111','110111011','111111111','011111110','110010011'],
  spectre:['100010001','100111001','101111101','111111111','011111110','001111100','010010010'],
  aurora:['000010000','010111010','110111011','101111101','111111111','011111110','010010010'],
  sentinel:['010111010','111111111','111111111','101111101','111111111','110111011','110000011'],
  hyperion:['100010001','110111011','111111111','011111110','111111111','101111101','101010101']
};
const themedHullArt={"starrebel":["000010000","a0011100a","a001b100a","1a01110a1","11a111a11","a0011100a","a0100010a"],"ionfang":["aa00000aa","a1001001a","a101b101a","a1111111a","a1011101a","a1000001a","aa00000aa"],"starvoyager":["001111100","0111b1110","111bbb111","011111110","a0011100a","b0001000b","a0000000a"],"nightvigil":["a0001000a","aa01110aa","aaa1b1aaa","1aa111aa1","1111b1111","010111010","000101000"],"solarguardian":["000010000","000111000","0011b1100","a0111110a","aa11b11aa","aaa111aaa","aa01010aa"],"webweaver":["a0001000a","0a01b10a0","00a111a00","aab111baa","0a11111a0","a0011100a","001000100"],"gammaforce":["011010110","111111111","11a1b1a11","111111111","a1111111a","aa11111aa","a1100011a"]};
for(const [id,rows] of Object.entries(themedHullArt))shipPixels[id]=rows.map(row=>row.replace(/[ab]/g,'1'));
function shipPanelColor(ship,pixels,row,col,color,cos){
  const token=themedHullArt[ship?.id]?.[row]?.[col];
  if(ship?.theme&&cos.paint==='stock'&&cos.pattern==='plain'){if(token==='a')return ship.accent;if(token==='b')return ship.detail;}
  return panelColor(pixels,row,col,color,cos.pattern);
}
// Flight art is painted once per loadout. Coordinates stay in game units.
function facet(c,col,...pts){
 c.beginPath();for(const [a,b] of pts)c.lineTo(a,b);c.closePath();c.fillStyle=col;c.fill()
}
function lens(c,a,b,r,col,ratio=1){
 c.beginPath();c.ellipse(a,b,r,r*ratio,0,0,7);c.fillStyle=col;c.fill()
}
function bloom(c,a,b,r,col){
 const g=c.createRadialGradient(a,b,0,a,b,r);g.addColorStop(0,col);g.addColorStop(1,'transparent');lens(c,a,b,r,g)
}
function alloy(c,x1,y1,x2,y2,...colors){
 const g=c.createLinearGradient(x1,y1,x2,y2);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
}
function finishCoat(c,cos,paint){
 switch(cos.finish){
 case 'chrome':return alloy(c,0,-14,0,18,'#eaffff','#415279','#f9ffff',paint,'#354765');
 case 'aurora':return alloy(c,0,-18,0,16,'#79ffdf',paint,'#9356ff','#ff9fda');
 case 'lava':return alloy(c,0,-12,0,18,'#39112a','#ff5126','#ffe483','#a71324','#270f19');
 default:return paint
 }
}
function fitSide(c,cos,paint,span,tier,p){
 const metal=alloy(c,12,0,26,0,'#284061','#d1e2ff','#4a657c',paint);
 const r=cos.cannon,arm=cos.armor;
 if(tier>=2||arm!=='stock'){
  c.save();c.translate(tier===2?(1-p)*9:0,0);
  facet(c,arm==='crystal'?'#997bfa':arm==='carbon'?'#232e42':metal,[9,-10],[17,-3],[16,12],[10,15]);
  facet(c,arm==='crystal'?'#95fff7':paint,[10,-7],[15,-2],[11,10]);
  if(arm==='carbon')for(let j=0;j<5;j++){c.fillStyle='#526379';c.fillRect(12,j*2,3,.8)}
  if(arm==='titanium')for(let j=0;j<3;j++){c.fillStyle='#efffff';c.fillRect(14,j*4,1,1)}
  c.restore()
 }
 if(r!=='stock'||tier>0){
  c.save();c.translate(span-2,0);
  const tip=-(r==='rail'?24:r==='rotary'?17:13)-(tier===3?5*p:0)+(tier>0?12*(1-p):0);
  c.fillStyle='#152036';c.fillRect(-2.8,tip,5.6,12-tip);
  c.fillStyle=paint;c.fillRect(-1.7,tip+2,3.4,10-tip);
  if(r==='plasma'){bloom(c,0,tip,8,'#43caff');lens(c,0,tip,3,'#baffff')}
  else for(const off of r==='rotary'?[-2,0,2]:r==='rail'?[-2,2]:[0]){
   c.fillStyle='#c5d7eb';c.fillRect(off-.7,tip-2,1.4,9);
   c.fillStyle=r==='rail'?'#ff596a':'#ffda95';c.fillRect(off-.8,tip-3,1.6,2)
  }
  c.restore()
 }
 if(cos.engines==='quad'||tier>=2){
  const k=tier===2&&cos.engines!=='quad'?p:1;
  c.save();c.translate(14,13);c.scale(k,k);
  facet(c,metal,[-3,-7],[3,-4],[3,5],[-3,5]);c.fillStyle='#b1ffff';c.fillRect(-2,4,4,2);c.restore()
 }
 if(cos.engines==='turbine'){lens(c,8,13,5,'#899cb8');lens(c,8,13,4,'#0e1b30');lens(c,8,13,2,'#ffdd8c')}
 if(cos.engines==='ion'){c.fillStyle='#77cfff';for(let i=0;i<3;i++)c.fillRect(5,10+i*3,6,1.6)}
 if(cos.wear==='scorch'){lens(c,11,6,4,'#27171bc9');facet(c,'#ff6f42',[9,3],[13,8],[11,7])}
 if(cos.wear==='exposed'){c.fillStyle='#13101d';c.fillRect(6,1,5,9);for(let j=0;j<3;j++){c.fillStyle=['#ffa95a','#99caff','#ffe3ae'][j];c.fillRect(6,2+j*3,4,1)}}
}
function crest(c,cos){
 if(cos.decal==='stock')return;
 c.save();c.translate(0,8);lens(c,0,0,4.5,'#101626');
 if(cos.decal==='bolt')facet(c,'#ffef60',[0,-4],[3,-4],[0,-.5],[2,-.5],[-2,4],[-1,.5],[-3,.5]);
 if(cos.decal==='racer'){c.fillStyle='white';c.textAlign='center';c.font='bold 6px monospace';c.fillText('07',0,2)}
 if(cos.decal==='skull'){lens(c,0,-1,3,'#fff');c.fillStyle='#fff';c.fillRect(-1.7,0,3.4,3);for(const s of [-1,1])lens(c,s*1.3,-1,.87,'#161321')}
 c.restore()
}
function fighter(c,sh,cos,paint,tier=0,weapon='',p=1){
 const i=ships.findIndex(item=>item.id===sh.id),id=sh.id,pat=cos.pattern,trim=patternOptions[pat][1],glass=cockpitOptions[cos.cockpit][1];
 let [span,tip,tail,nose,body]=[[21,9,16,23,5],[17,4,18,26,4],[22,-6,12,17,8],[23,13,18,24,4],[20,-9,15,23,6],[22,-6,17,18,9],[21,12,20,21,5],[19,-12,12,25,5],[23,0,18,18,7],[24,-8,16,19,9],[17,12,17,27,4],[22,7,19,24,6],[22,-12,16,17,8],[24,8,17,25,7],[23,3,12,26,4],[19,-16,17,14,8],[19,-4,21,21,6],[25,-9,15,16,6],[21,12,20,24,6],[22,-12,13,22,5],[23,-7,17,17,9]][i];
 const spread=tier===1?p:tier?1:0;
 if(cos.wings==='swept'){span=25;tip=14;tail=23}
 if(cos.wings==='fold'){span=16+spread*7;tip=-15+spread*14;tail=13}
 if(cos.wings==='blade'){span=26;tip=-20;tail=8}
 if(cos.wings==='double'){span=24;tip=5;tail=19}
 span+=spread*3;
 const coat=finishCoat(c,cos,paint);
 const edge=pat.endsWith('trim')?trim:sh.detail||'#cefaff',accent=pat==='plain'&&cos.paint==='stock'?sh.accent||'#39577e':'#21395d';
 const metal=alloy(c,-body,0,body,0,'#192944','#819aba','#f4ffff',paint,'#192743');
 bloom(c,0,3,32,paint+'58');
 for(const sign of [-1,1]){
  c.save();c.scale(sign,1);
  if(cos.wings==='double'||tier===3){
   const ext=cos.wings==='double'?1:p;
   facet(c,coat,[5,-10],[10+span*.7*ext,-17*ext],[10+span*.67*ext,-9*ext],[8,0]);
   facet(c,edge,[10,-10],[10+span*.7*ext,-17*ext],[10+span*.68*ext,-15*ext])
  }
  if(cos.wings==='fold')facet(c,trim,[8,3],[span,-20],[span-2,3],[10,10]);
  const plate=pat==='split'&&sign<0?trim:paint;
  const fin=alloy(c,6,-6,span,tail,'#e5fbff',plate,plate,'#1a2c51');
  const wing=[[3,-13],[span-4,tip],[span,tip-3],[span,tail],[13,tail-3],[5,17]];
  facet(c,'#101d38',...wing);c.strokeStyle=edge;c.lineWidth=.85;c.stroke();
  facet(c,fin,[4,-12],[span-1,tip],[span-2,tail-3],[9,10]);
  facet(c,accent,[7,-5],[span-2,tip+3],[span-3,tail-3],[12,9]);
  facet(c,cos.finish==='stock'?plate:coat,[8,0],[span-4,tail-5],[9,8]);
  if(id==='webweaver'||id==='nightvigil')for(let j=0;j<3;j++)facet(c,j===1?accent:plate,[10+j*4,6],[14+j*4,2],[16+j*4,17-j*2]);
  if(pat==='tiger'||pat==='camo')for(let j=0;j<3;j++)facet(c,trim,[10+j*3,1+j],[13+j*3,3+j],[11+j*3,10+j],[pat==='camo'?9+j*3:11+j*3,8]);
  if(weapon||id==='starrebel'||id==='ionfang'){
   const z=span-2,k=tier===3?-16:Math.min(tip-4,-6);
   c.fillStyle=alloy(c,z-2,0,z+2,0,'#1d3048','#e5faff','#334365');c.fillRect(z-2,k,4,tail-k);
   c.fillStyle=weapon?guns[weapon].color:edge;c.fillRect(z-1,k-2,2,8)
  }
  if(tier>=2&&p===1){facet(c,tier===3?'#ffcd59':'#b9ceff',[12,-10],[16,2],[16,18],[11,14]);c.fillStyle='#18243f';c.fillRect(13,3,2,9)}
  facet(c,'#0a1830',[5,-6],[11,-3],[12,16],[4,18]);
  facet(c,alloy(c,4,0,11,0,'#485777','#eefaff',plate,'#23374a'),[4,-2],[8,-11],[11,2],[10,14],[5,14]);
  for(let j=0;j<3;j++){c.fillStyle='#162838';c.fillRect(6,5+2*j,4,1)}
  c.fillStyle=cos.trail==='none'?'#8296ae':'#eaffff';c.fillRect(5,15,5,2);
  fitSide(c,cos,paint,span,tier,p);
  c.restore()
 }
 if(id==='starvoyager'){lens(c,0,-10,14,metal,.8);lens(c,0,-10,10,accent,.72)}
 facet(c,cos.finish==='stock'?metal:coat,[0,-nose],[-body,1],[-body+2,14],[0,18],[body-2,14],[body,1]);c.strokeStyle='#d5f6ff';c.lineWidth=.6;c.stroke();
 facet(c,pat==='stripe'?trim:paint,[0,-nose+1],[2,10],[0,15],[-2,10]);
 c.save();
 if(cos.glass==='wide')c.scale(1.9,.8);
 if(cos.glass==='bubble')c.scale(1.45,.91);
 if(cos.glass==='stealth'){c.scale(.72,1.26);facet(c,'#314263',[0,-17],[9,1],[-9,1])}
 lens(c,0,-4,4.5,'#061733',1.96);lens(c,0,-5,3.35,alloy(c,-2,-9,3,1,'white',glass,'#126397','#061936'),2.1);
 facet(c,'#ffffffcd',[-2,-6],[0,-11],[-1,0]);c.restore();facet(c,edge,[-3,5],[0,7],[3,5],[0,11]);crest(c,cos)
}
const previewArt=new Map();
function shipArt(sh){
 const cos=cosmeticsFor(sh.id),key=sh.id+JSON.stringify(cos);
 if(!previewArt.has(key)){
  const surface=document.createElement('canvas');surface.width=surface.height=192;
  const c=surface.getContext('2d');c.setTransform(3,0,0,3,96,103);
  fighter(c,sh,cos,hullPaint(sh));
  if(previewArt.size>=48)previewArt.delete(previewArt.keys().next().value);
  previewArt.set(key,surface.toDataURL())
 }
 return '<img class="mini-ship" alt="" src="'+previewArt.get(key)+'">'
}
function paintRock(c,r,col){
 c.save();c.scale(r,r);let seed=127*r;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const rim=[],inner=[];
 for(let j=0;j<13;j++){
  const a=j*2*Math.PI/13,d=.81+rand()*.21,f=.43+rand()*.26;
  rim.push([d*Math.cos(a),d*Math.sin(a)]);inner.push([f*Math.cos(a+.17)-.09,f*Math.sin(a+.17)-.1])
 }
 bloom(c,0,0,1.48,col+'cb');facet(c,'#332f4c',...rim);c.strokeStyle=col;c.lineWidth=.16;c.stroke();
 const tones=['#15192e','#27233d','#44384e','#665369','#886e7d','#bb969b','#f5d6c1'];
 for(let j=0;j<13;j++){
  const k=(j+1)%13,l=Math.max(0,Math.min(5,Math.floor(2.6-2*(rim[j][0]+rim[j][1])+rand())));
  facet(c,tones[l],rim[j],rim[k],inner[j]);facet(c,tones[Math.max(0,l-1)],inner[j],rim[k],inner[k]);
  facet(c,tones[2+Math.floor(rand()*3)],inner[j],inner[k],[-.15,-.2])
 }
 for(const [a,b,d] of [[-.29,-.28,.28],[.32,.18,.19],[-.21,.41,.11],[.34,-.39,.09]]){
  lens(c,a,b+.05,d,'#dac0c884',.82);lens(c,a,b,d,alloy(c,a,b-d,a,b+d,'#100f22','#524257'),.83);
  lens(c,a-.02,b-.02,d*.61,'#120f2277',.72)
 }
 for(let j=0;j<28;j++){const a=rand()*6.28,d=rand()*.85;lens(c,d*Math.cos(a),d*Math.sin(a),.012+rand()*.04,j%3?'#201d3066':'#fff1c699')}
 facet(c,col,rim[10],inner[10],[.05,-.02],[.23,-.38],inner[11]);bloom(c,.15,-.42,.29,col);c.restore()
}
function paintInvader(c,v){
 const col=({sniper:'#ffae62',medic:'#78ffc1',hunter:'#ff6387',diver:'#f6da80',splitter:'#8ce8ff',drone:'#c7f8ff',raider:'#ff83c8',gunship:'#ffac70',miniboss:'#ff6e85',convoy:'#ffbf78',phantom:'#d5a5ff',elite:'#ffe29a'})[v]||'#a6ff89';
 const tank=['gunship','miniboss','convoy','splitter'].includes(v),blade=['hunter','raider','diver','phantom'].includes(v);
 c.save();if(v==='drone')c.scale(.58,.58);if(v==='medic')c.scale(.86,.86);
 bloom(c,0,0,30,col+'68');
 for(const s of [-1,1]){
  c.save();c.scale(s,1);const z=tank?23:v==='elite'?22:17;
  facet(c,alloy(c,2,-14,z,12,'#182139',col,'#405072','#110f28'),[0,-9],[z-6,tank?-20:-10],[z,blade?-16:-5],[z-2,tank?16:8],[z-6,blade?6:15],[6,4],[0,13]);
  c.strokeStyle=col;c.lineWidth=1;c.stroke();
  facet(c,'#141330',[5,-2],[z-2,blade?-10:-4],[z-5,10],[z-6,2]);
  facet(c,col,[4,-5],[z-4,-7],[10,-2]);
  if(tank){c.fillStyle='#13172d';c.fillRect(11,-12,8,26);for(let j=0;j<4;j++){c.fillStyle=col;c.fillRect(12,-10+j*4,6,2)}c.fillRect(13,9,4,10)}
  if(v==='splitter'||v==='convoy')lens(c,15,0,4,col,1.65);
  if(v==='elite'||v==='miniboss')facet(c,col,[3,-7],[8,-20],[11,-7]);
  c.restore()
 }
 facet(c,'#16122d',[-8,-5],[0,-15],[8,-5],[6,7],[0,v==='sniper'?21:15],[-6,7]);c.strokeStyle=col;c.stroke();
 bloom(c,0,0,10,col);lens(c,0,0,5,col,.78);lens(c,0,0,2,'white',1.55);
 if(v==='medic'){c.fillStyle='#083a34';c.fillRect(-7,-7,14,14);c.fillStyle=col;c.fillRect(-6,-2,12,4);c.fillRect(-2,-6,4,12)}
 c.restore()
}
function paintStar(c,r){
 bloom(c,0,0,r*2.3,'#ffad2abb');
 const q=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5,d=i%2?r*.48:r*1.1;return [Math.sin(a)*d,-Math.cos(a)*d]});
 facet(c,'#fff9be',...q);c.lineWidth=1;c.strokeStyle='#fff2a6';c.stroke();
 for(let i=0;i<10;i++)facet(c,['#ffb026','#fffad1','#f69a17','#fff08c'][i%4],[0,0],q[i],q[(i+1)%10]);
 lens(c,0,0,1.9,'white')
}
function paintPickup(c,p){
 bloom(c,0,0,31,p.color+'99');lens(c,0,0,18,alloy(c,-10,-18,8,16,'#516688','#0f182c','#101027'));c.lineWidth=1.6;c.strokeStyle=p.color;c.stroke();
 for(let i=0;i<4;i++){c.rotate(Math.PI/2);facet(c,p.color,[-5,-19],[0,-22],[5,-19]);c.fillStyle='#fff';c.fillRect(-2,-20,4,1)}
 c.fillStyle=p.color;c.font='900 20px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(p.label,0,1)
}
function plasma(c,b){
 const r=b.r,col=b.color;
 bloom(c,0,0,r+6,col);
 c.lineCap='round';c.lineWidth=r*1.45;c.strokeStyle=alloy(c,0,-5,0,13,col,col,'transparent');
 c.beginPath();c.moveTo(0,-4);c.lineTo(0,12);c.stroke();
 lens(c,0,-2,r*.52,'#ffffff',1.68);
 if(b.homing)lens(c,0,7,1.7,'#dbe8ff')
}
function fieldGlass(c){
 const g=c.createRadialGradient(0,0,12,0,0,31);g.addColorStop(0,'#41ccff00');g.addColorStop(.84,'#44b5ff40');g.addColorStop(1,'#a1faffbb');lens(c,0,0,31,g);
 c.lineWidth=1;c.strokeStyle='#80dfff';c.stroke();c.clip();
 for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
  const a=i*10.4+(j%2)*5.2,b=j*9;if(Math.hypot(a,b)<21)continue;
  c.beginPath();for(let n=0;n<6;n++)c.lineTo(a+6*Math.sin(n*Math.PI/3),b+6*Math.cos(n*Math.PI/3));c.closePath();c.strokeStyle='#a4eaff57';c.lineWidth=.5;c.stroke()
 }
}
// Precompute a turbulent spiral in disk coordinates. Reuse it for both
// sides of the disk and the bent image behind the event horizon.
let gasDisk;
function bakeGas(){
 if(gasDisk)return;
 const n=512,s=document.createElement('canvas');s.width=s.height=n;
 const c=s.getContext('2d'),im=c.createImageData(n,n),data=im.data;
 let seed=4729;
 const noise=new Float32Array(65536);
 for(let i=0;i<noise.length;i++){seed=seed*16807%2147483647;noise[i]=seed/2147483647}
 function sample(u,v){
  const i=Math.floor(u),j=Math.floor(v),x=u-i,y=v-j;
  const a=(j&255)<<8,b=((j+1)&255)<<8,l=i&255,k=(i+1)&255;
  return (noise[a+l]*(1-x)+noise[a+k]*x)*(1-y)+(noise[b+l]*(1-x)+noise[b+k]*x)*y
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const u=x/256-1,v=y/256-1,d=Math.sqrt(u*u+v*v);
  if(d>1||d<.163)continue;
  const twist=-6.2*Math.log(d),co=Math.cos(twist),si=Math.sin(twist);
  const a=u*co-v*si,b=u*si+v*co;
  const mist=sample(a*7,b*7),eddy=sample(a*22+mist,b*22+mist);
  const streak=d*172+5*mist+1.4*eddy+sample(u*7,v*7)*2;
  const fine=sample(streak,a*10+b*7),grit=sample(a*95,b*95);
  const arm=.5+.5*Math.sin(Math.atan2(b,a)*3+mist*2);
  const light=(.65*mist+.55*arm+.68*eddy+.54*fine+.26*grit);
  const f=Math.max(0,1-d),heat=Math.min(1,f*f*1.6+.36*arm+.22*fine);
  const density=Math.min(1,Math.max(0,(light-.8)*1.28)*f*f*2.1)*Math.min(1,(d-.163)*18);
  const k=4*(y*n+x);
  data[k]=76+145*heat+45*fine;data[k+1]=35+110*heat*heat+95*grit*fine;
  data[k+2]=245+50*arm;data[k+3]=density*245;
 }
 c.putImageData(im,0,0);gasDisk=s
}
function singularity(r){
 bakeGas();
 const elapsed=Math.max(0,superChoice.duration-superTime);
 const t=elapsed*(reducedMotion?.39:1);
 const grow=reducedMotion?1:Math.min(1,t/.32,superTime/.35);
 const size=r/100*(.08+.92*grow*(2-grow));
 ctx.save();ctx.rotate(-.31+(reducedMotion?0:.11*Math.sin(t*2)));ctx.scale(size,size);
 function layer(radius,tilt,rate,opacity,phase){
  ctx.save();ctx.scale(1,tilt);ctx.rotate(phase+t*rate);ctx.globalAlpha=opacity;
  ctx.drawImage(gasDisk,-radius,-radius,2*radius,2*radius);ctx.restore()
 }
 ctx.globalCompositeOperation='source-over';
 bloom(ctx,0,0,88,'#7033db90');
 layer(111,.53,1.25,.83,0);
 layer(83,.51,2.15,.51,2);
 // Gas streams accelerate toward the center, even at low graphics quality.
 const strands=graphicsMode==='low'||qualityStep===2?16:34;
 for(let i=0;i<strands;i++){
  const u=(i*.618034+t*(.40+.036*(i%5)))%1;
  const light=Math.sin(Math.PI*u),width=i%4===0?1.6:.8;
  const tint=['#ffe19c','#90eeff','#fcafff','#ffc0a5'][i%4];
  let ax,ay;
  ctx.beginPath();
  for(let j=0;j<=10;j++){
   const q=Math.max(0,u-(10-j)*.0055);
   const theta=i*1.794+q*3.1+6*q*q,d=108-q*89;
   ax=d*Math.cos(theta);ay=d*.52*Math.sin(theta);
   ctx.lineTo(ax,ay)
  }
  ctx.globalAlpha=light*.83;ctx.strokeStyle=tint;ctx.lineWidth=width;ctx.stroke();
  if(i%3===0){bloom(ctx,ax,ay,4,tint);lens(ctx,ax,ay,1.2,'#fff')}
 }
 ctx.globalAlpha=1;
 // The far side appears above and below the shadow.
 layer(58,.97,2.8,.34,1);
 layer(40,1,4,.42,3);
 const ring=ctx.createRadialGradient(0,0,17,0,0,39);
 for(const [stop,col] of [[0,'#ffab70'],[.055,'#fffaff'],[.13,'#ff933b'],[.26,'#fa542898'],[.54,'#a649fb45'],[1,'#542cf000']])ring.addColorStop(stop,col);
 ctx.globalCompositeOperation='source-over';lens(ctx,0,0,39,ring);
 ctx.globalCompositeOperation='source-over';lens(ctx,0,0,17.4,'#02010b');
 ctx.strokeStyle='#fff4de';ctx.lineWidth=.72;ctx.stroke();
 ctx.globalCompositeOperation='source-over';
 // The near edge crosses in front of the shadow.
 ctx.save();ctx.beginPath();ctx.rect(-110,0,220,70);ctx.clip();
 layer(96,.32,1.75,.49,1.4);
 layer(61,.33,3.3,.71,2);
 ctx.restore();
 if(fullFX()){
  for(let i=0;i<85;i++){
   const q=(i*.618034+t*(.31+.025*(i%5)))%1,d=95-75*q,a=i*2.4+2*q+4*q*q;
   ctx.beginPath();ctx.ellipse(0,0,d,d*.52,0,a,a+.025+.16*q*q);
   ctx.globalAlpha=Math.sin(q*Math.PI)*.72;ctx.strokeStyle=i%4?'#e6ceff':'#69eaff';ctx.lineWidth=.36+(i%3)*.19;ctx.stroke()
  }
 }
 ctx.restore()
}
function railBeam(radius,color){
 ctx.save();const y=shipY()-19;
 ctx.fillStyle=alloy(ctx,x-radius,0,x+radius,0,'transparent',color+'88','#fff',color+'88','transparent');ctx.fillRect(x-radius,0,2*radius,y);
 ctx.fillStyle='white';ctx.fillRect(x-radius*.1,0,radius*.2,y);bloom(ctx,x,y,radius*1.55,color);ctx.restore()
}
function paintPod(c,col){
 bloom(c,0,0,17,col+'77');
 for(const sign of [-1,1]){
  c.save();c.scale(sign,1);
  facet(c,alloy(c,5,-8,10,10,'white',col,'#294465'),[3,-4],[9,-9],[12,2],[8,9],[5,6]);
  facet(c,'#17253e',[8,-4],[10,3],[7,6]);
  lens(c,8,9,1.6,col,1.6);c.restore()
 }
 lens(c,0,0,7,'#07172a');c.strokeStyle=col;c.lineWidth=1.5;c.stroke();
 lens(c,0,-1,4,col);lens(c,-1,-2,2,'white')
}
const rarityColors={Common:'#95efb3',Rare:'#83cdff',Epic:'#d6aaff',Legendary:'#ffcf65',Mythic:'#ff899f'};
const prototypes=[
 ['ghost','Ghost Protocol','Epic','Phase through a hit for 2s. Recharges in 26s.','◈'],
 ['chain','Chain Reaction','Rare','Kills damage up to two nearby enemies.','✧'],
 ['mirror','Mirror Squadron','Legendary','Two holograms echo your fire every 1.4s.','◇'],
 ['well','Black Hole Cannon','Mythic','Launch a gravity well every 12s.','◉'],
 ['nano','Nanobot Swarm','Epic','Restore a lost shield every 38s while damaged.','✣'],
 ['revenge','Revenge Core','Rare','Losing a shield blasts nearby enemies and shots.','✹'],
 ['tesla','Tesla Wings','Legendary','Arc electricity through up to 3 nearby targets every 5s.','ϟ'],
 ['predator','Predator Missiles','Epic','Hunt up to 3 targets every 6s.','➤']
].map(([id,name,rarity,desc,icon])=>({id,name,rarity,desc,icon,cap:1}));
function discovery(){
 const pool=prototypes.filter(p=>!runUpgrades[p.id]&&(p.id!=='nano'||maxLives()>1));
 const weight=p=>({Rare:24,Epic:12,Legendary:5,Mythic:1})[p.rarity];
 let ticket=Math.random()*pool.reduce((sum,p)=>sum+weight(p),0);
 return pool.find(p=>(ticket-=weight(p))<0)
}
let tech={},transformLeft=0;
function clearTech(){
 tech={ghost:0,phase:0,nano:0,mirror:0,predator:3,well:5,tesla:2,arcs:[],orb:null,echo:0};
 transformLeft=0
}
function sparkLink(a,b,o,col){
 if(tech.arcs.length<18)tech.arcs.push({a,b,x:o.x,y:o.y,col,ttl:.26})
}
function chainBurst(o){
 if(!runUpgrades.chain||tech.chaining||o.fragment)return;
 tech.chaining=true;
 for(const target of objects.filter(z=>hostile(z)&&!z.grace&&Math.hypot(o.x-z.x,o.y-z.y)<86).slice(0,2)){
  sparkLink(o.x,o.y,target,'#ffcb7f');hitHostile(target,1)
 }
 tech.chaining=false
}
function ghostGuard(){
 if(tech.phase>0)return true;
 if(!runUpgrades.ghost||tech.ghost>0||invuln>0)return false;
 tech.ghost=26;tech.phase=2;sfx('warp');notify('GHOST · PHASE SHIFT');return true
}
function revengeBlast(){
 if(!runUpgrades.revenge)return;
 impact(x,shipY(),'#ff699e',155);
 enemyShots.forEach(e=>{if(Math.hypot(x-e.x,shipY()-e.y)<160)e.dead=true});
 for(const o of objects.slice())if(hostile(o)&&Math.hypot(x-o.x,shipY()-o.y)<160)hitHostile(o,3)
}
function mirrorVolley(){
 if(!runUpgrades.mirror||tech.mirror>0||bullets.length>175)return;
 tech.mirror=1.4;tech.echo=.56;
 for(const s of [-1,1]){
  const px=x+54*s;if(px<8||px>w-8)continue;
  bullets.push({x:px,y:shipY()-19,vx:0,vy:-440,r:4,color:'#caafff',damage:1})
 }
}
function techTick(dt){
 transformLeft=Math.max(0,transformLeft-dt);
 const u=runUpgrades;
 for(const key of ['ghost','phase','mirror','predator','tesla','well','echo'])tech[key]=Math.max(0,tech[key]-dt);
 if(tech.arcs.length)tech.arcs=tech.arcs.filter(a=>(a.ttl-=dt)>0);
 if(u.nano&&lives<maxLives()){
  tech.nano+=dt;
  if(tech.nano>=38){tech.nano=0;lives++;notify('NANOBOTS · +1 SHIELD');burst(x,shipY(),'#8bffca',20);sfx('level')}
 }else tech.nano=0;
 if(u.predator&&!tech.predator||u.tesla&&!tech.tesla){
  const dist=o=>Math.hypot(o.x-x,o.y-shipY());
  const targets=objects.filter(o=>hostile(o)&&o.y>0&&o.y<shipY()&&!o.grace).sort((a,b)=>dist(a)-dist(b));
  if(u.predator&&!tech.predator){
   if(boss?.hp>0)targets.push(boss);
   tech.predator=targets.length?6:.25;
   for(const [j,o] of targets.slice(0,3).entries())if(bullets.length<180)bullets.push({x,y:shipY()-19,vx:(j-1)*125,vy:-325,r:5,color:'#ff9456',homing:true,lock:o,damage:2})
  }
  if(u.tesla&&!tech.tesla){
   let a=x,b=shipY();tech.tesla=.25;
   for(const o of targets.filter(o=>o!==boss&&dist(o)<240).slice(0,3)){
    if(o.dead)continue;
    sparkLink(a,b,o,'#91edff');a=o.x;b=o.y;hitHostile(o,2);tech.tesla=5
   }
  }
 }
 if(u.well&&!tech.well){tech.well=12;tech.orb={x,y:shipY()-28,t:0}}
 const orb=tech.orb;
 if(orb){
  orb.t+=dt;orb.y=Math.max(h*.34,orb.y-dt*340);
  for(const o of objects.slice())if(hostile(o)&&Math.hypot(o.x-orb.x,o.y-orb.y)<130){
   o.x+=(orb.x-o.x)*dt*4;o.y+=(orb.y-o.y)*dt*4;
   if(Math.hypot(o.x-orb.x,o.y-orb.y)<23)hitHostile(o,4)
  }
  if(orb.t>=2.8){impact(orb.x,orb.y,'#c39aff',74);tech.orb=null}
 }
}
function techArt(){
 if(inBonus()||!tech.arcs)return;
 ctx.save();
 if(tech.phase>0){arcStroke(x,shipY(),36,time,5.2,'#9ceaff',2);bloom(ctx,x,shipY(),44,'#7ddcff99')}
 if(tech.echo>0)for(const s of [-1,1]){
  const px=x+s*54;if(px<8||px>w-8)continue;
  ctx.save();ctx.globalAlpha=tech.echo;ctx.translate(px,shipY());ctx.scale(.81,.81);
  fighter(ctx,activeShip,flightCosmetics,'#c197ff',shipTier);ctx.restore()
 }
 for(const a of tech.arcs){
  ctx.globalAlpha=Math.min(1,a.ttl*6);ctx.strokeStyle=a.col;ctx.lineWidth=2;ctx.beginPath();
  for(let j=0;j<=10;j++)ctx.lineTo(a.a+(a.x-a.a)*j/10+(j%2?Math.sin(j*8)*6:0),a.b+(a.y-a.b)*j/10);
  ctx.stroke()
 }
 ctx.globalAlpha=1;
 if(tech.orb){
  const o=tech.orb;ctx.save();ctx.translate(o.x,o.y);ctx.rotate(-.42);ctx.scale(1,.65);
  bloom(ctx,0,0,56,'#bc77ff');lens(ctx,0,0,15,'#080519');
  for(let j=0;j<5;j++)arcStroke(0,0,16+4*j,j+o.t*(reducedMotion?1:5),3.8,j%2?'#ce9bff':'#ffe9bd',2);
  ctx.restore()
 }
 if(tech.nano>32)for(let j=0;j<6;j++)lens(ctx,x+Math.cos(j+time*2)*34,shipY()+Math.sin(j+time*2)*28,2,'#75ffd0');
 ctx.restore()
}
const upgrades=[
  {id:'rate',icon:'⚡',name:'Overclock',desc:'15% faster weapon fire',cap:3},
  {id:'thrust',icon:'➤',name:'Thrusters',desc:'25% faster steering',cap:3},
  {id:'damage',icon:'✧',name:'Heavy power',desc:'+1 damage per boss hit',cap:3},
  {id:'duration',icon:'◷',name:'Power cells',desc:'+3s on gun pickups',cap:3},
  {id:'shield',icon:'⬡',name:'Capacitor',desc:'+3s on shield pickups',cap:3},
  {id:'salvage',icon:'★',name:'Star collector',desc:'+10 points per star',cap:3},
  {id:'defense',icon:'◎',name:'Point defense',desc:'+3px projectile interception radius',cap:3},
  {id:'reactor',icon:'⚡',name:'Reactor tuning',desc:'+10% superweapon charge gain',cap:3},
  {id:'squadron',icon:'✦',name:'Squadron reinforcement',desc:'Recruit an escort if space permits; +10s wingman duration per rank',cap:3},
  {id:'dronebay',icon:'✣',name:'Drone bay',desc:'Deploy an attack drone; +6s support drone duration per rank',cap:3},
  {id:'repair',icon:'♥',name:'Field repair',desc:'Restore one lost shield',cap:99}
];
const superWeapons=[
 {id:'quantum',recharge:{easy:1,medium:1.4,hard:1.9},name:'Quantum Beam',short:'QUANTUM',icon:'✷',color:'#69e8ff',duration:3.5,desc:'Sweep a broad, continuous energy beam across meteors, enemy fighters and boss weapons.'},
 {id:'emp',recharge:{easy:1.15,medium:1.55,hard:2.1},name:'EMP Blast',short:'EMP',icon:'◎',color:'#ae9fff',duration:5,desc:'Clear hostile fire instantly, disable enemy and boss attacks, and slow the field for five seconds.'},
 {id:'armada',recharge:{easy:1.2,medium:1.7,hard:2.3},name:'Drone Armada',short:'ARMADA',icon:'✦',color:'#b7ff91',duration:7,desc:'Command five escort drones that launch guided fire alongside your normal weapon for seven seconds.'},
 {id:'vortex',recharge:{easy:1.5,medium:2.25,hard:3},name:'Singularity Vortex',short:'VORTEX',icon:'◉',color:'#cb91ff',duration:6,desc:'A 6-second black hole pulls meteors, fighters and enemy fire from the entire battlefield. The final collapse clears remaining hazards and damages the boss.'},
 {id:'phoenix',recharge:{easy:1.4,medium:2,hard:2.7},name:'Phoenix Protocol',short:'PHOENIX',icon:'✹',color:'#ffad63',duration:8,desc:'Ignite an energy shield around your ship. Become invulnerable and destroy nearby hazards and hostile shots on contact.'}
];
const flightModes={
 classic:{name:'Classic',icon:'✧',goal:1,lives:3,desc:'The original campaign. Full-length levels, three shields and a boss every five levels.'},
 blitz:{name:'Blitz',icon:'⚡',goal:.5,lives:3,desc:'Half-length levels, three shields and quicker boss encounters. All pickups and upgrades remain available.'},
 iron:{name:'Iron Flight',icon:'⬡',goal:1,lives:1,desc:'One life. Full-length campaign, temporary shield pickups still work, but field repairs are unavailable.'},
 survival:{name:'Survival',icon:'∞',goal:1,lives:3,desc:'Endless 45-second combat waves, automatic upgrades and a boss every fifth wave. Survive as long as you can.'}
};
// Difficulty is independent of game mode. Sectors 1–8 retain their previous balance.
const difficulties={
 easy:{name:'Easy',icon:'◇',score:1,speed:1,spawn:1,shotSpeed:1,fire:1,bossHp:1,pickup:5,atomic:1334,duration:1,wing:1,desc:'1× score · Standard early sectors; light reinforcements and splitting asteroids from sector 9.'},
 medium:{name:'Medium',icon:'◈',score:1.5,speed:1.12,spawn:.90,shotSpeed:1.15,fire:.87,bossHp:1.20,pickup:6.5,atomic:2000,duration:.90,wing:1.20,desc:'1.5× score · Faster enemies and fewer pickups; stronger assault waves from sector 9.'},
 hard:{name:'Hard',icon:'✦',score:2,speed:1.25,spawn:.80,shotSpeed:1.30,fire:.75,bossHp:1.40,pickup:8,atomic:3000,duration:.80,wing:1.45,desc:'2× score · Scarce pickups and strong bosses; dense assault waves and asteroid fragments from sector 9.'}
};
let difficulty='easy',recordDifficulty='easy';
const tuning=()=>difficulties[difficulty];
// All modes share the escalating enemy roster from sector 9, with distinct intensity.
const lateProfiles={easy:{density:.16,speed:.12,split:.28,count:2,interval:13,min:8,hp:2,fire:.12},medium:{density:.33,speed:.25,split:.55,count:3,interval:9,min:5,hp:3,fire:.23},hard:{density:.48,speed:.40,split:.80,count:4,interval:6.5,min:3.8,hp:4,fire:.32}};
function lateThreat(n=level,diff=difficulty){
  const p=lateProfiles[diff],r=n<9?0:Math.min(1,.35+(n-9)*.065);
  return {r,spawn:1-p.density*r,speed:1+p.speed*r,split:p.split*r,count:p.count,interval:p.interval-(p.interval-p.min)*r,hp:p.hp,fire:1-p.fire*r};
}
// Arcade patterns replace existing reinforcement slots, not extra stacked waves.
const arcadeProfiles={easy:{diveRange:48,diveTime:1.35,rest:4},medium:{diveRange:76,diveTime:1.15,rest:3},hard:{diveRange:105,diveTime:1,rest:2.5}};
let lateClock=7,lateWave=0;
function arcadePattern(n){return ['raider','diver','gunship','splitter','raider','diver'][(n-1)%6]}
function arcadeMove(o,dt){if(tacticalMove(o,dt))return true;
  if(o.variant==='drone'){
    o.x+=o.vx*dt;if(o.x<o.r||o.x>w-o.r){o.x=Math.max(o.r,Math.min(w-o.r,o.x));o.vx*=-1}return true;
  }
  if(o.variant!=='diver')return false;
  const p=arcadeProfiles[difficulty];
  // One telegraphed pass; never homes indefinitely or charges all the way to the pilot.
  if(o.divePhase===0&&o.y>=Math.min(75,h*.16)){
    o.divePhase=1;o.diveClock=.75;o.diveFrom=o.x;
    o.diveTo=Math.max(18,Math.min(w-18,o.x+Math.max(-p.diveRange,Math.min(p.diveRange,x-o.x))));
  }
  if(o.divePhase===1){o.diveClock-=dt;if(o.diveClock<=0){o.divePhase=2;o.diveClock=0}}
  else if(o.divePhase===2){o.diveClock=Math.min(p.diveTime,o.diveClock+dt);const q=o.diveClock/p.diveTime;o.x=o.diveFrom+(o.diveTo-o.diveFrom)*Math.sin(q*Math.PI/2);o.y+=o.speed*.12*dt;if(q>=1)o.divePhase=3;}
  return true;
}
function releaseDrones(o){
  if(o.variant!=='splitter'||o.y<0||o.y>h*.72||objects.filter(a=>hostile(a)&&a.variant==='drone').length>4)return;
  for(const sign of [-1,1])objects.push({kind:'invader',variant:'drone',x:Math.max(12,Math.min(w-12,o.x+sign*15)),y:o.y-8,r:10,speed:o.speed*.85,angle:0,fireAt:Infinity,hp:1,grace:.35,vx:sign*(difficulty==='easy'?45:difficulty==='medium'?65:85)});
  burst(o.x,o.y,'#8ce8ff',10);
}
function lateAssault(dt,speed,t){
  if(!t.r||boss)return;
  if((lateClock-=dt)>0)return;
  lateClock=t.interval;
  // Let dense invasion/meteor events finish instead of stacking special formations.
  if(eventKind==='invasion'||eventKind==='meteor'||vortexActive()){lateClock=3;return;}
  const cap=Math.min(38,Math.max(12,Math.floor(w/24)));
  const room=cap-objects.filter(hostile).length;if(room<=0)return;
  const pattern=arcadePattern(++lateWave),heavy=pattern==='gunship',splitter=pattern==='splitter';
  if(lateWave%4===0)lateClock+=arcadeProfiles[difficulty].rest;
  const count=Math.min(room,heavy||splitter?Math.max(1,t.count-1):t.count);
  const gap=Math.min(48,(w-64)/Math.max(1,count-1));
  const half=gap*(count-1)/2,center=Math.max(26+half,Math.min(w-26-half,w*(.18+Math.random()*.64)));
  const direction=lateWave%2?1:-1;
  for(let i=0;i<count;i++){
    const role=i===0&&pattern==='raider'?(lateWave%6===1?'sniper':'hunter'):i===0&&heavy&&count>1?'medic':i===0&&pattern==='diver'&&lateWave%6===0&&count>1?'medic':'';
    const gunship=heavy&&i===Math.floor(count/2),carrier=splitter&&i===Math.floor(count/2),diver=pattern==='diver',escort=lateWave%6===0&&i===1,hp=gunship?t.hp:carrier||escort?2:1;
    objects.push({kind:'invader',variant:role||(gunship?'gunship':carrier?'splitter':diver?'diver':'raider'),x:center+(i-(count-1)/2)*gap,y:-32-i*(diver?40:25),r:gunship?23:carrier?19:15,speed:speed*(role==='medic'?.43:role==='sniper'?.62:gunship?.43:carrier?.48:diver?.65:.72),angle:i*.5,fireAt:role||diver||carrier?Infinity:1.15+i*.35,hp,maxHp:gunship||carrier||escort?hp:undefined,strafe:direction,divePhase:0});
  }
}
function splitAsteroid(o){
  if(!o.fracture||o.fragment||o.y<0||o.y>h)return;
  const count=o.fracture;
  // One generation only; fragments fan out, can be shot, and never reproduce.
  for(let i=0;i<count;i++){
    const spread=count===2?(i?1:-1):i-1;
    objects.push({kind:'rock',fragment:true,x:Math.max(10,Math.min(w-10,o.x+spread*10)),y:o.y-3,r:9+i%2*2,speed:o.speed*(.70+i*.12),vx:spread*(75+level*1.5),angle:o.angle+i,grace:.22,hp:1});
  }
  burst(o.x,o.y,'#ffd4a0',12);
}
let flightMode='classic';
const maxLives=()=>flightModes[flightMode].lives;
const emptyStats=()=>({rocks:0,stars:0,bosses:0,invaders:0,guns:0,legendaries:0,events:0,clears:0,superUses:0,wormholes:0,bonusStars:0,intercepts:0,wingmen:0,minibosses:0,convoys:0,supportDrones:0,droneStars:0,droneIntercepts:0,comboRewards:0});
const profileKey='neon-drift-evolution-v1';
const paintOptions={stock:['Factory',null],ice:['Glacier','#9feeff'],ember:['Solar flare','#ff8856'],royal:['Royal violet','#bb91ff'],rose:['Cyber pink','#ff70bd'],gold:['Gold alloy','#ffe08a'],jade:['Emerald','#83ffc0'],ghost:['Ghost white','#e7f1ff'],midnight:['Midnight blue','#5d8cff'],chrome:['Liquid chrome','#b9cadb'],crimson:['Crimson racer','#f44a68'],obsidian:['Obsidian','#53637e'],mint:['Mint frost','#baffdc'],copper:['Copper forge','#d98c63'],ultra:['Ultraviolet','#806aff'],acid:['Acid lime','#b9f85a'],pearl:['Lunar pearl','#fce3f5'],teal:['Deep ocean','#28b8bf']};
const trailOptions={stock:['Factory flame',null],plasma:['Plasma blue','#51d8ff'],sun:['Solar fire','#ff9b54'],nova:['Magenta nova','#ff6bc9'],ion:['Ion green','#8affae'],prism:['Prismatic','#c9a0ff'],none:['Stealth (off)',null],comet:['Comet tail','#f9eaff'],pulse:['Pulse rings','#ad8bff'],frost:['Cryo mist','#c5faff'],crimson:['Crimson jets','#ff526e'],twin:['Twin lasers','#f7f078']};
const auraOptions={none:['None',null],halo:['Halo','#91eaff'],orbit:['Twin orbit','#bd94ff'],grid:['Hex field','#ffd18a'],spark:['Star sparks','#ff90dc'],crown:['Nova crown','#ffcc80'],radar:['Radar sweep','#71ffd1'],diamond:['Diamond lattice','#7fbbff'],eclipse:['Eclipse ring','#c8a1ff'],rune:['Runic circle','#e8f5a0']};
const patternOptions={plain:['Factory panels','#aabbd1'],stripe:['Racing stripe','#f1fbff'],tiger:['Tiger stripes','#252d44'],split:['Split tone','#141e35'],camo:['Digital camo','#687e91'],goldtrim:['Gold trim','#ffe094'],neontrim:['Neon trim','#65ffe2']};
const cockpitOptions={stock:['Factory cyan','#b9faff'],ruby:['Ruby red','#ff6b84'],amber:['Amber gold','#ffd070'],violet:['Amethyst','#c6a5ff'],emerald:['Emerald','#83ffd0'],ice:['Arctic white','#effaff'],pink:['Hot pink','#ff8bda'],blue:['Electric blue','#5fa5ff']};
const fittings={
 wings:{stock:['Original',null],swept:['Swept','#9cc5ff'],fold:['Folding','#ffc175'],double:['Double','#a5fff3'],blade:['Blade','#eeacff']},
 engines:{stock:['Twin',null],quad:['Quad','#9cfcff'],turbine:['Turbine','#afbddd'],ion:['Ion','#80acff']},
 cannon:{stock:['Standard',null],rotary:['Rotary','#e2b775'],plasma:['Plasma','#96f9ff'],rail:['Railguns','#ff8f96']},
 armor:{stock:['Standard',null],titanium:['Titanium','#b9cbe4'],carbon:['Carbon','#546076'],crystal:['Crystal','#af83ff']},
 glass:{stock:['Classic',null],bubble:['Bubble','#97e3ff'],stealth:['Stealth','#786b9a'],wide:['Panoramic','#cdffed']},
 finish:{stock:['Satin',null],chrome:['Chrome','#d2ebff'],aurora:['Iridescent','#b088ff'],lava:['Molten lava','#ff6936']},
 decal:{stock:['Clean',null],skull:['Skull','#ffe7ce'],bolt:['Lightning','#fff15a'],racer:['Racing 07','#fff']},
 wear:{stock:['Pristine',null],scorch:['Scorched','#9a6959'],exposed:['Exposed','#ff864e']}
};
const partTitles={wings:'Wing geometry',engines:'Engines',cannon:'Cannons',armor:'Armor plating',glass:'Canopy',finish:'Hull finish',decal:'Decals',wear:'Battle wear'};
function blueprintSlots(){
 try{
  const a=JSON.parse(localStorage.getItem('nd-designs-'+profile.selected));
  return Array.from({length:3},(_,i)=>a?.[i]?cleanCosmetics(a[i]):null)
 }catch{return [null,null,null]}
}
function slotsUI(){
 $('blueprints').innerHTML=blueprintSlots().map((v,i)=>'<div><button type="button" data-load="'+i+'" '+(v?'':'disabled')+'> '+(v?'Load ':'Empty ')+(i+1)+'</button><button type="button" data-save="'+i+'">'+(v?'Replace':'Save')+'</button></div>').join('')
}
function studioAction(el){
 const slots=blueprintSlots(),id=profile.selected;
 let next,label;
 if(el.hasAttribute('data-save')){
  const i=Number(el.dataset.save);
  if(slots[i]&&!confirm('Replace design '+(i+1)+' for this ship?'))return;
  slots[i]=cosmeticsFor(id);
  try{localStorage.setItem('nd-designs-'+id,JSON.stringify(slots));slotsUI();label='Saved design '+(i+1)}
  catch{label='Storage unavailable'}
 }else{
  if(el.hasAttribute('data-load')){
   next=slots[Number(el.dataset.load)];if(!next)return;label='Loaded design '+(Number(el.dataset.load)+1)
  }else{
   next={};for(const [k,v] of Object.entries(cosmeticGroups)){
    const ids=Object.keys(v);next[k]=ids[Math.floor(Math.random()*ids.length)]
   }
   label='Random design'
  }
  profile.cosmetics[id]=next;persistProfile();
  for(const b of $('studio').querySelectorAll('[data-cosmetic]')){
   const on=next[b.dataset.cosmetic]===b.dataset.style;
   b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))
  }
  paintStudio(0)
 }
 $('studio-selection').textContent=label
}
const cosmeticGroups={...fittings,paint:paintOptions,trail:trailOptions,aura:auraOptions,pattern:patternOptions,cockpit:cockpitOptions};
function cleanCosmetics(c={}){c=c||{};const defaults={paint:'stock',trail:'stock',aura:'none',pattern:'plain',cockpit:'stock'};return Object.fromEntries(Object.entries(cosmeticGroups).map(([k,opts])=>[k,Object.hasOwn(opts,c[k])?c[k]:(defaults[k]||'stock')]))}
function panelColor(pixels,row,col,base,pattern){const edge=col===0||col===8||pixels[row][col-1]!=='1'||pixels[row][col+1]!=='1'||row===0||pixels[row-1][col]!=='1';switch(pattern){case 'stripe':return col===4?'#f1fbff':base;case 'tiger':return (row+Math.abs(col-4))%3===0?'#252d44':base;case 'split':return col<4?'#26334e':base;case 'camo':return (row*3+col*5)%7<2?'#687e91':(row+col)%5===0?'#293e55':base;case 'goldtrim':return edge?'#ffe094':base;case 'neontrim':return edge?'#65ffe2':base;default:return base}}
function cosmeticsFor(id){return cleanCosmetics(profile.cosmetics[id]||{})}
function hullPaint(sh){return paintOptions[cosmeticsFor(sh.id).paint][1]||sh.color}
let hullKey='',flightCosmetics=cleanCosmetics(),wingmen=[],wingSpawn=18,encounterClock=24,encounterIndex=0;
function resetFleet(){supportDrones=[];supportClock=12*tuning().wing;supportIndex=0;overdriveTime=0;wingmen=[];wingSpawn=18*tuning().wing;encounterClock=24;encounterIndex=0;flightCosmetics=cosmeticsFor(activeShip.id);hullKey=JSON.stringify(flightCosmetics)}
// Formation slots belong to individual wingmen for their entire flight.
// Expiring or refreshing a wingman never reorders the other escorts.
function wingDuration(){return 35+fleet.ranks[2]*5+10*(runUpgrades.squadron||0)}
function reinforce(){
  const duration=wingDuration();
  if(wingmen.length<3){const slot=[0,1,2].find(id=>!wingmen.some(a=>a.slot===id));wingmen.push({ttl:duration,clock:0,slot})}
  else{const shortest=wingmen.reduce((a,b)=>b.ttl<a.ttl?b:a);shortest.ttl=Math.max(shortest.ttl,duration)}
  runStats.wingmen++;notify('WINGMEN · '+wingmen.length+'/3 · '+duration+'s REINFORCEMENT');sfx('charged')
}
function wingPositions(){
  const step=Math.min([43,90,25][fleet.formation],Math.max(20,(w-36)/4)),y=shipY();
  return wingmen.map(a=>{
    const dx=a.slot===0?-step:a.slot===1?step:0;
    const px=Math.max(12,Math.min(w-12,x+dx));
    // Compress the lateral gap at the edge, lifting the escort slightly so it
    // never has to cross the player or cover the player sprite.
    const edgeLift=a.slot===2?0:Math.max(0,step-Math.abs(px-x))*.65;
    return {x:px,y:Math.max(12,y-(a.slot===2?66:24+edgeLift))};
  });
}
// Independent, temporary support units. They are not the gun pickup or Armada.
const supportTypes={attackDrone:{short:'ATK',duration:24,color:'#83d8ff'},defenseDrone:{short:'DEF',duration:24,color:'#b9a2ff'},salvageDrone:{short:'SAL',duration:24,color:'#ffe19a'}};
let supportDrones=[],supportClock=12,supportIndex=0,overdriveTime=0;
const droneDuration=type=>Math.round(supportTypes[type].duration*tuning().duration)+6*(runUpgrades.dronebay||0);
function deployDrone(type){
  if(!supportTypes[type])return;
  const ttl=droneDuration(type),same=supportDrones.find(d=>d.type===type);
  if(same){same.ttl=Math.max(same.ttl,ttl)}else{
    if(supportDrones.length>=2)supportDrones.splice(supportDrones.indexOf(supportDrones.reduce((a,b)=>a.ttl<b.ttl?a:b)),1);
    supportDrones.push({type,ttl,x,y:Math.max(16,shipY()-55),phase:Math.random()*6.28,clock:.25,aim:0,flash:0});
  }
  runStats.supportDrones++;notify(boosts[type].name+' · '+ttl+'s');sfx('charged');
}
function droneTarget(d,filter){let result=null,bestDist=Infinity;for(const o of objects){if(!filter(o)||o.dead||o.y<12||o.y>h-12)continue;const dist=(o.x-d.x)**2+(o.y-d.y)**2;if(dist<bestDist){bestDist=dist;result=o}}return result}
function supportTick(dt,speed){
  overdriveTime=Math.max(0,overdriveTime-dt);
  supportDrones=supportDrones.filter(d=>(d.ttl-=dt)>0);
  for(const d of supportDrones){
    d.phase+=dt*1.45;d.flash=Math.max(0,d.flash-dt);d.clock-=dt;
    const attack=d.type==='attackDrone',defense=d.type==='defenseDrone';
    let goal=attack?droneTarget(d,o=>hostile(o)&&o.y<shipY()-18):defense?null:droneTarget(d,o=>o.kind==='star');
    if(attack&&boss&&boss.hp>0)goal=boss;
    let gx=x+Math.cos(d.phase)*Math.min(w*.26,105),gy=shipY()-65+Math.sin(d.phase)*28;
    if(goal){gx=goal.x+Math.cos(d.phase)*32;gy=goal.y+(attack?65:0)}
    gx=Math.max(14,Math.min(w-14,gx));gy=Math.max(16,Math.min(shipY()-24,gy));
    const dx=gx-d.x,dy=gy-d.y,dist=Math.hypot(dx,dy),step=Math.min(dist,(attack?195:defense?230:215)*dt);
    if(dist>0){d.x+=dx/dist*step;d.y+=dy/dist*step}d.x=Math.max(12,Math.min(w-12,d.x));d.y=Math.max(12,Math.min(h-12,d.y));
    if(attack&&goal&&d.clock<=0&&bullets.length<180){const ax=goal.x-d.x,ay=goal.y-d.y,range=Math.hypot(ax,ay);if(range>4&&range<Math.max(260,h*.6)){d.aim=Math.atan2(ax,-ay);bullets.push({x:d.x,y:d.y,vx:ax/range*340,vy:ay/range*340,r:3,color:supportTypes[d.type].color,damage:1});d.clock=1.1;d.flash=.14}}
    else if(defense&&d.clock<=0){let closest=null,range=115;for(const e of enemyShots){if(e.dead)continue;const r=Math.hypot(e.x-d.x,e.y-d.y);if(r<range){closest=e;range=r}}if(closest&&interceptShot(closest)){runStats.droneIntercepts++;d.aim=Math.atan2(closest.x-d.x,d.y-closest.y);d.flash=.2;d.clock=1.35}}
    else if(!attack&&!defense&&goal&&d.clock<=0&&Math.hypot(goal.x-d.x,goal.y-d.y)<25){goal.dead=true;award('stars');runStats.droneStars++;burst(goal.x,goal.y,'#ffe19a',8);sfx('star');d.clock=.35;d.flash=.2}
  }
  if(!boss&&(supportClock-=dt)<=0){
    supportClock=30*tuning().wing;
    if(!objects.some(o=>!o.dead&&o.kind==='pickup'&&(supportTypes[o.type]||o.type==='wingBeacon'||o.type==='overdrive'))){
      const sequence=['attackDrone','defenseDrone','salvageDrone','overdrive','wingBeacon'];const type=sequence[supportIndex++%sequence.length];
      objects.push({kind:'pickup',type,x:Math.max(24,Math.min(w-24,x+(Math.random()-.5)*w*.32)),y:-24,r:18,speed:Math.min(92,speed*.75),angle:0});
    }
  }
}
function fleetTick(dt,speed){
  wingmen=wingmen.filter(a=>(a.ttl-=dt)>0);const positions=wingPositions();
  wingmen.forEach((a,i)=>{if((a.clock-=dt)<=0){a.clock=.85+a.slot*.1;if(bullets.length<180){const p=positions[i];bullets.push({x:p.x,y:p.y-10,vx:0,vy:-390,r:3,color:'#a6ffe7',homing:false,damage:1})}}});
  if(!boss&&(wingSpawn-=dt)<=0){wingSpawn=27*tuning().wing;if(!objects.some(o=>!o.dead&&o.type==='wingman'))objects.push({kind:'pickup',type:'wingman',x:Math.max(24,Math.min(w-24,x+(Math.random()-.5)*w*.35)),y:-24,r:18,speed:Math.min(95,speed*.8),angle:0})}
  if(boss||(encounterClock-=dt)>0||objects.some(o=>!o.dead&&(o.variant==='miniboss'||o.variant==='convoy')))return;
  encounterClock=32;const mini=encounterIndex++%2===0,cx=Math.max(32,Math.min(w-32,w*(.25+Math.random()*.5)));
  objects.push({kind:'invader',variant:mini?'miniboss':'convoy',x:cx,y:-32,r:mini?25:22,speed:Math.min(62,speed*.43),angle:0,fireAt:mini?1.5:Infinity,hp:mini?7+Math.min(5,Math.floor(level/3)):4,maxHp:mini?7+Math.min(5,Math.floor(level/3)):4});
  if(!mini)for(const sign of [-1,1])objects.push({kind:'invader',variant:'patrol',x:Math.max(18,Math.min(w-18,cx+sign*46)),y:-45,r:13,speed:Math.min(62,speed*.43),angle:0,fireAt:2,hp:1});
  notify(mini?'WARNING · MINI-BOSS INBOUND':'CARGO CONVOY · DESTROY FOR SALVAGE');sfx('boss');
}
function encounterReward(o){
  if(o.variant==='miniboss'){runStats.minibosses++;addBonusPoints(350);notify('MINI-BOSS DESTROYED · +'+pointText(350)+' BONUS');sfx('atomic')}
  if(o.variant==='convoy'){runStats.convoys++;addBonusPoints(250);objects.push({kind:'pickup',type:'wingman',x:o.x,y:o.y,r:18,speed:80,angle:0});notify('CONVOY SALVAGE · +'+pointText(250)+' · WINGMAN');sfx('charged')}
}

function readProfile(){
  const blank={peak:0,highest:0,runs:0,selected:'scout',superChoice:'quantum',flightMode:'classic',difficulty:'easy',peakCombo:0,scores:[],modeScores:{blitz:[],iron:[],survival:[]},difficultyScores:{medium:{classic:[],blitz:[],iron:[],survival:[]},hard:{classic:[],blitz:[],iron:[],survival:[]}},cosmetics:{},stats:emptyStats(),achievements:[]};
  try{
    const old=JSON.parse(localStorage.getItem(profileKey)||'null');if(!old||typeof old!=='object')return blank;
    const int=n=>Math.max(0,Math.floor(Number(n)||0));
    for(const key of ['peak','highest','runs','peakCombo'])blank[key]=int(old[key]);
    for(const key of Object.keys(blank.stats))blank.stats[key]=int(old.stats?.[key]);
    blank.selected=ships.some(sh=>sh.id===old.selected)?old.selected:'scout';blank.superChoice=superWeapons.some(a=>a.id===old.superChoice)?old.superChoice:'quantum';
    const cleanScores=arr=>Array.isArray(arr)?arr.filter(r=>r&&Number.isFinite(r.score)&&r.score>=0).map(r=>({score:int(r.score),level:int(r.level),ship:ships.find(sh=>sh.name===r.ship)?.name||'Scout'})).sort((a,b)=>b.score-a.score).slice(0,10):[];
    blank.scores=cleanScores(old.scores);for(const id of ['blitz','iron','survival'])blank.modeScores[id]=cleanScores(old.modeScores?.[id]);
    for(const sh of ships){const c=old.cosmetics?.[sh.id];if(c)blank.cosmetics[sh.id]=cleanCosmetics(c)}
    if(Object.hasOwn(flightModes,old.flightMode))blank.flightMode=old.flightMode;
    if(Object.hasOwn(difficulties,old.difficulty))blank.difficulty=old.difficulty;
    for(const d of ['medium','hard'])for(const m of Object.keys(flightModes))blank.difficultyScores[d][m]=cleanScores(old.difficultyScores?.[d]?.[m]);
    if(Array.isArray(old.achievements))blank.achievements=old.achievements.filter(a=>typeof a==='string');
  }catch{}
  return blank;
}
let profile=readProfile(),runStats=emptyStats(),flushedStats=emptyStats(),runUpgrades={},upgradeOffers=[],selectedUpgrade='',activeShip=ships[0],modalKind='',runRecorded=false;
let homeNavigation=false,setupStep=-1,setupFromHome=false;
const setupSteps=["Difficulty","Game mode","Ship","Superweapon","Review"];
flightMode=profile.flightMode;difficulty=profile.difficulty;recordDifficulty=difficulty;
const modeScores=(id=flightMode,diff=difficulty)=>diff==='easy'?(id==='classic'?profile.scores:profile.modeScores[id]):profile.difficultyScores[diff][id];
const modeBest=()=>difficulty==='easy'&&flightMode==='classic'?Math.max(best,modeScores()[0]?.score||0):(modeScores()[0]?.score||0);
let eventKind='',eventTime=0,eventCountdown=19,invaderSpawn=0,beamTime=0,lightningLinks=[];
let superChoice=superWeapons.find(a=>a.id===profile.superChoice)||superWeapons[0],superCharge=0,superTime=0,superFireClock=0;
let comboCount=0,comboTime=0,runPeakCombo=0;
let vortexX=.5,vortexY=.4,vortexFlash=0;
// Visual core size is independent of the battlefield-wide gravitational pull.
const vortexRadius=()=>Math.min(205,Math.max(75,Math.min(w,h)*.42));
const vortexActive=()=>superChoice.id==='vortex'&&superTime>0;
function pullToVortex(o,center,dt,captureRadius){
  // Angular motion preserves the original radial capture speed.
  const dx=o.x-center.x,dy=o.y-center.y,fall=Math.exp(-4.5*dt);
  const spin=dt*(reducedMotion?.72:2.6+3.6/(1+Math.hypot(dx,dy)/65));
  const co=Math.cos(spin),si=Math.sin(spin);
  const nx=center.x+fall*(dx*co-dy*si),ny=center.y+fall*(dy*co+dx*si);
  if(nx<0||ny<0||nx>w||ny>h){o.x=center.x+dx*fall;o.y=center.y+dy*fall}
  else{o.x=nx;o.y=ny}
  return Math.hypot(o.x-center.x,o.y-center.y)<=captureRadius;
}
const vortexWaveRadius=center=>Math.hypot(Math.max(center.x,w-center.x),Math.max(center.y,h-center.y))+40;
const vortexCenter=()=>({x:vortexX*w,y:vortexY*h});
const phoenixActive=()=>superChoice.id==='phoenix'&&superTime>0;
const COMBO_TTL=8,BONUS_DURATION=14;
let portalCountdown=36,portalUsed=false,portalTries=0,bonusTime=0,bonusSpawn=0,bonusWave=0,bonusScore=0,bonusCaught=0,savedFlight=null;
const inBonus=()=>savedFlight!==null;
function comboMultiplier(n=comboCount){return n>=25?3:n>=10?2:n>=5?1.5:1}
function resetCombo(){comboCount=comboTime=0}
const superRechargeCost=(weapon=superChoice,diff=difficulty)=>weapon.recharge[diff];
function chargeSuper(amount){if(superTime>0||inBonus())return;const prev=superCharge;superCharge=Math.min(100,superCharge+amount*(1+.05*fleet.ranks[1]+(activeShip.charge||0)+.10*(runUpgrades.reactor||0))/superRechargeCost());if(prev<100&&superCharge>=100){notify('SUPERWEAPON READY · '+(mode==='pc'?'SPACE':'TAP FIRE'));sfx('charged')}}
function resetCombat(){resetFX();fusion='';fusionLeft=gravityLeft=novaLeft=0;superChoice=superWeapons.find(a=>a.id===profile.superChoice)||superWeapons[0];superCharge=superTime=superFireClock=0;vortexFlash=0;resetCombo();runPeakCombo=0;savedFlight=null;bonusTime=bonusScore=bonusCaught=0;document.body.classList.toggle('wormhole-active',false);resetPortal()}
function resetPortal(){transit=null;portalCountdown=36+Math.random()*15;portalUsed=false;portalTries=0}
function superEnabled(){return state==='playing'&&!boss?.intro&&boss?.fall==null&&!modalKind&&!inBonus()&&superCharge>=100&&superTime<=0}
// Warm the texture off the active combat path.
if(window.requestIdleCallback)window.requestIdleCallback(bakeGas);
else setTimeout(bakeGas,350);
function activateSuper(){
  if(!superEnabled())return false;if(boss?.fall!=null)return false;superCharge=0;superTime=superChoice.duration;superFireClock=0;runStats.superUses++;
  if(superChoice.id==='emp'){for(const e of enemyShots)burst(e.x,e.y,'#b3a7ff',3);enemyShots=[];if(boss){boss.warning=false;boss.attack=Math.max(boss.attack,1.4)}}
  if(superChoice.id==='vortex'){vortexX=x/w;vortexY=.40;vortexFlash=0}
  burst(x,shipY(),superChoice.color,35);notify(superChoice.id==='vortex'?'SINGULARITY VORTEX · FULL FIELD':superChoice.name.toUpperCase()+' ACTIVATED');sfx(superChoice.id==='vortex'?'vortex':superChoice.id==='phoenix'?'phoenix':'super');hud();return true;
}
function empActive(){return superChoice.id==='emp'&&superTime>0}
function superTick(dt){
  vortexFlash=Math.max(0,vortexFlash-dt);
  if(superTime<=0)return;
  if(superChoice.id==='vortex'){
    const center=vortexCenter();
    for(const o of objects)if(hostile(o)&&pullToVortex(o,center,dt,25+o.r*.5))hitHostile(o,99,true);
    for(const e of enemyShots)if(!e.dead&&pullToVortex(e,center,dt,25)){e.dead=true;burst(e.x,e.y,'#cb91ff',3)}
  }else if(phoenixActive()){
    for(const o of objects)if(hostile(o)&&Math.hypot(o.x-x,o.y-shipY())<42+o.r)hitHostile(o,99,true);
    for(const e of enemyShots)if(!e.dead&&Math.hypot(e.x-x,e.y-shipY())<42+e.r){e.dead=true;burst(e.x,e.y,'#ffad63',4)}
  }
  if(superTime<=dt){if(superChoice.id==='vortex')collapseVortex();superTime=0;return;}
  superTime-=dt;
  if((superFireClock-=dt)>0)return;
  if(superChoice.id==='quantum'){
    superFireClock=.18;const range=30;
    interceptBeam(x,shipY()+8,range);
    for(const o of objects)if(hostile(o)&&o.y<shipY()+8&&Math.abs(o.x-x)<o.r+range)hitHostile(o,2);
    if(boss&&boss.hp>0){for(const t of boss.turrets)if(t.hp>0&&Math.abs(boss.x+t.dx-x)<range+14)damageTurret(t,1);if(Math.abs(boss.x-x)<48+range)bossDamage(1)}
  }else if(superChoice.id==='armada'){
    superFireClock=.42;for(const offset of [-54,-27,0,27,54])if(bullets.length<180){const px=Math.max(18,Math.min(w-18,x+offset));bullets.push({x:px,y:shipY()-18,vx:offset*.8,vy:-430,r:4,color:'#b7ff91',homing:true,damage:1})}
    sfx('shot');
  }
}
function collapseVortex(){
  const center=vortexCenter();
  for(const o of objects)if(hostile(o))hitHostile(o,99,true);
  for(const e of enemyShots)e.dead=true;
  // Bosses resist capture; retain the original collapse damage, now at any position.
  if(boss&&boss.hp>0){for(const t of boss.turrets)if(t.hp>0)damageTurret(t,2);bossDamage(8)}
  vortexFlash=.45;burst(center.x,center.y,'#cb91ff',40);sfx('vortex');notify('SINGULARITY COLLAPSE');
}
function portalTick(dt){
  if(boss||portalUsed||portalTries>=2||objects.some(o=>!o.dead&&o.kind==='portal'))return;
  if((portalCountdown-=dt)>0)return;
  portalTries++;portalCountdown=32;
  objects.push({kind:'portal',gate:gateFor(level,portalTries),x:Math.max(32,Math.min(w-32,x+(Math.random()-.5)*Math.min(300,w*.5))),y:-38,r:25,speed:84,angle:0});
  notify('WORMHOLE DETECTED · CATCH THE PORTAL');sfx('charged');
}
function enterWormhole(portal){
  if(boss||inBonus()||portalUsed||state!=='playing')return false;
  startTransit(portal);resetFX();portalUsed=true;portal.dead=true;resetCombo();closeSectorBanner();sectorWarp=0;
  savedFlight={objects:objects.filter(o=>!o.dead&&o.kind!=='portal'),bullets,enemyShots,particles,w,h};
  objects=[];bullets=[];enemyShots=[];particles=[];
  bonusTime=BONUS_DURATION;bonusSpawn=.05;bonusWave=0;bonusScore=bonusCaught=0;
  runStats.wormholes++;document.body.classList.toggle('wormhole-active',true);
  $('toast').textContent='';toastTime=0;sfx('warp');hud();return true;
}
function bonusAward(points){bonusScore+=addBonusPoints(points)}
function leaveWormhole(){
  if(!savedFlight)return;const flight=savedFlight;
  const scale=(arr)=>{if(flight.w!==w||flight.h!==h)for(const o of arr){o.x*=w/flight.w;o.y*=h/flight.h}return arr};
  objects=scale(flight.objects);bullets=scale(flight.bullets);enemyShots=scale(flight.enemyShots);particles=scale(flight.particles);
  bonusAward(250);savedFlight=null;bonusTime=0;invuln=Math.max(invuln,2);sectorWarp=reducedMotion?0:1.1;
  document.body.classList.toggle('wormhole-active',false);checkpoint();notify('BONUS COMPLETE · +'+bonusScore.toLocaleString()+' POINTS');sfx('level');hud();
}
function tickWormhole(dt){
  if(travelTick(dt))return;
  if(keys.ArrowLeft||keys.ArrowRight)lastMouseClientX=null;if(keys.ArrowLeft)target-=dt*Math.max(340,w*.85)*steeringFactor();if(keys.ArrowRight)target+=dt*Math.max(340,w*.85)*steeringFactor();
  target=Math.max(18,Math.min(w-18,target));x+=(target-x)*Math.min(1,dt*20*steeringFactor());
  bonusTime=Math.max(0,bonusTime-dt);
  if((bonusSpawn-=dt)<=0&&bonusTime>Math.min(3,h/260)){
    bonusSpawn=.47;bonusWave++;
    // Alternating clusters stay in reach on both narrow and wide arenas.
    const center=Math.max(40,Math.min(w-40,x+Math.sin(bonusWave*1.37)*Math.min(140,w*.37)));
    for(let j=-1;j<=1;j++)objects.push({kind:'star',x:Math.max(18,Math.min(w-18,center+j*37)),y:-18-Math.abs(j)*28,r:12,speed:Math.max(190,h*.61),angle:0});
  }
  for(const o of objects){o.y+=o.speed*dt;o.angle+=dt;if(Math.hypot(o.x-x,o.y-shipY())<o.r+16){o.dead=true;bonusCaught++;runStats.stars++;runStats.bonusStars++;bonusAward(100);sfx('star');burst(o.x,o.y,'#ffdc80',12)}}
  objects=objects.filter(o=>!o.dead&&o.y<h+30);
  if(bonusTime<=0){transit.stage='out';transit.elapsed=0;sfx('warp');hud();return}
  if((hudCountdown-=dt)<=0)hud()
}

const events={
  stars:{name:'STAR SHOWER',desc:'More stars incoming',color:'#ffe7a0'},
  meteor:{name:'METEOR STORM',desc:'Dodge the asteroid rush',color:'#ff9dbb'},
  invasion:{name:'INVADER ALERT',desc:'Destroy enemy scouts',color:'#c4ffa0'},
  double:{name:'DOUBLE POINTS',desc:'All regular points ×2',color:'#bca5ff'}
};
const achievements=[
  {id:'first',name:'First flight',desc:'Finish a run',test:()=>profile.runs>=1},
  {id:'clear',name:'Orbit breaker',desc:'Clear a level',test:()=>totalStat('clears')>=1},
  {id:'boss',name:'Boss hunter',desc:'Defeat a boss',test:()=>totalStat('bosses')>=1},
  {id:'rocks',name:'Meteor breaker',desc:'Destroy 100 meteors',test:()=>totalStat('rocks')>=100},
  {id:'stars',name:'Stargazer',desc:'Collect 200 stars',test:()=>totalStat('stars')>=200},
  {id:'legend',name:'Legendary pilot',desc:'Collect 10 legendary weapons',test:()=>totalStat('legendaries')>=10},
  {id:'evolved',name:'Star commander',desc:'Fully evolve a ship',test:()=>shipTier===3},
  {id:'score',name:'High flyer',desc:'Reach 10,000 points',test:()=>Math.max(best,profile.peak,score)>=10000},
  {id:'events',name:'Event horizon',desc:'Survive 10 random events',test:()=>totalStat('events')>=10},
  {id:'titan',name:'Titan slayer',desc:'Defeat 5 bosses',test:()=>totalStat('bosses')>=5},
  {id:'super',name:'Power unleashed',desc:'Activate a superweapon',test:()=>totalStat('superUses')>=1},
  {id:'combo25',name:'Unstoppable',desc:'Chain 25 combat kills',test:()=>Math.max(profile.peakCombo,runPeakCombo)>=25},
  {id:'wormhole',name:'Beyond the horizon',desc:'Enter a wormhole bonus stage',test:()=>totalStat('wormholes')>=1},
  {id:'intercept50',name:'Point defense',desc:'Intercept 50 enemy shots',test:()=>totalStat('intercepts')>=50},
  {id:'intercept250',name:'Bullet breaker',desc:'Intercept 250 enemy shots',test:()=>totalStat('intercepts')>=250},
  {id:'fleet10',name:'Squadron leader',desc:'Recruit 10 wingmen',test:()=>totalStat('wingmen')>=10},
  {id:'mini10',name:'Commander hunter',desc:'Defeat 10 mini-bosses',test:()=>totalStat('minibosses')>=10},
  {id:'convoy10',name:'Salvage ace',desc:'Destroy 10 convoys',test:()=>totalStat('convoys')>=10},
  {id:'drone10',name:'Drone commander',desc:'Deploy 10 support drones',test:()=>totalStat('supportDrones')>=10},
  {id:'droneSalvage50',name:'Star recovery',desc:'Recover 50 stars with salvage drones',test:()=>totalStat('droneStars')>=50},
  {id:'droneDefense25',name:'Guardian angel',desc:'Intercept 25 shots with defense drones',test:()=>totalStat('droneIntercepts')>=25},
  {id:'streakRewards10',name:'Arcade ace',desc:'Earn 10 streak rewards',test:()=>totalStat('comboRewards')>=10}

];
function persistProfile(){try{localStorage.setItem(profileKey,JSON.stringify(profile))}catch{}}
function totalStat(key){return profile.stats[key]+runStats[key]-flushedStats[key]}
function shipUnlocked(ship){return Math.max(best,profile.peak,score)>=ship.points&&totalStat('bosses')>=ship.bosses}
function updateUnlocks(){
  let changed=false;
  for(const a of achievements)if(!profile.achievements.includes(a.id)&&a.test()){profile.achievements.push(a.id);changed=true}
  if(changed)persistProfile();
}
function checkpoint(){
  profile.peak=Math.max(profile.peak,Math.floor(score),best);
  profile.highest=Math.max(profile.highest,level);profile.peakCombo=Math.max(profile.peakCombo,runPeakCombo);
  for(const key of Object.keys(runStats)){profile.stats[key]+=Math.max(0,runStats[key]-flushedStats[key]);flushedStats[key]=runStats[key]}
  updateUnlocks();persistProfile();
}
function scoreMultiplier(){return eventKind==='double'?2:1}
// Bonus score is not sector progress; the same accounting already protects wormhole progression.
// All earned points receive the difficulty bonus. Atomic uses the original (pre-difficulty)
// scoring stream, including existing combo/event bonuses. Level progress uses base points only.
let atomicScore=0;
function difficultyPoints(points){return points*tuning().score}
function addFlightPoints(points,base=points){const earned=difficultyPoints(points);score+=earned;atomicScore+=points;stageStartScore+=earned-base;return earned}
function addBonusPoints(points){return addFlightPoints(points,0)}
function pointText(points){return Math.floor(difficultyPoints(points)).toLocaleString()}
function award(kind,count=1){
  const base={rocks:20,stars:50+10*(runUpgrades.salvage||0),invaders:60}[kind];
  if(!count)return 0;
  let earned=0;
  if(kind==='rocks'||kind==='invaders'){
    const previous=comboMultiplier(),previousCount=comboCount;let points=0;
    for(let i=0;i<count;i++){comboCount++;points+=base*comboMultiplier()}
    comboTime=COMBO_TTL;runPeakCombo=Math.max(runPeakCombo,comboCount);
    earned=addFlightPoints(points*scoreMultiplier(),base*count);chargeSuper(count*(kind==='rocks'?8:14));
    if(comboMultiplier()>previous){notify('COMBO '+comboCount+' · ×'+comboMultiplier()+' COMBAT POINTS');sfx('charged')}
    for(const [threshold,reward] of [[15,150],[30,300],[50,500]])if(previousCount<threshold&&comboCount>=threshold){const bonus=difficultyPoints(reward);score+=bonus;stageStartScore+=bonus;runStats.comboRewards++;notify('STREAK REWARD · '+threshold+' KILLS · +'+pointText(reward));sfx('charged')}
  }else{earned=addFlightPoints(base*count*scoreMultiplier(),base*count);chargeSuper(count*2)}
  runStats[kind]+=count;return earned;

}
function resetEvolution(){
  clearTech();resetCombat();runStats=emptyStats();flushedStats=emptyStats();runUpgrades={};upgradeOffers=[];selectedUpgrade='';runRecorded=false;
  activeShip=ships.find(sh=>sh.id===profile.selected&&shipUnlocked(sh))||ships[0];
  resetFleet();resetEvents();eventCountdown=19+Math.random()*7;beamTime=0;lightningLinks=[];
  $('upgrade-area').hidden=true;$('play').disabled=false;$('hangar').hidden=true;$('super-select').hidden=true;$('game-mode').hidden=true;
}
function resetEvents(){eventKind='';eventTime=0;eventCountdown=20+Math.random()*15;invaderSpawn=0}
function startEvent(kind){
  if(boss||state!=='playing'||!events[kind])return;
  eventKind=kind;eventTime=10;invaderSpawn=.3;
  notify(events[kind].name+' · '+events[kind].desc);sfx('level');
}
function updateEvents(dt){
  if(boss)return;
  if(eventKind){
    eventTime=Math.max(0,eventTime-dt);
    if(eventTime===0){eventKind='';runStats.events++;eventCountdown=22+Math.random()*15;updateUnlocks()}
  }else if((eventCountdown-=dt)<=0){
    const types=Object.keys(events);startEvent(types[Math.floor(Math.random()*types.length)]);
  }
}
function chooseUpgrade(id){
  if(state!=='intermission'||!upgradeOffers.some(u=>u.id===id))return;
  selectedUpgrade=id;renderUpgradeOffers();$('play').scrollIntoView({block:'nearest'});
}
function prepareUpgrades(){
  selectedUpgrade='';
  const candidates=upgrades.filter(u=>u.id==='repair'?lives<maxLives():(runUpgrades[u.id]||0)<u.cap);
  // Shuffle without changing the shared upgrade definitions.
  for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]]}
  upgradeOffers=candidates.slice(0,3);
  if(lives<maxLives()&&!upgradeOffers.some(u=>u.id==='repair'))upgradeOffers[upgradeOffers.length-1]=upgrades.find(u=>u.id==='repair');
  // Always offer the squadron upgrade until it reaches rank 3. Keep emergency repairs available.
  const squad=candidates.find(u=>u.id==='squadron');
  if(squad&&!upgradeOffers.some(u=>u.id==='squadron')){const i=upgradeOffers.findLastIndex(u=>u.id!=='repair');if(i>=0)upgradeOffers[i]=squad;else upgradeOffers.push(squad)}
  const special=discovery();
  if(special){
    if(upgradeOffers.length<3)upgradeOffers.unshift(special);
    else upgradeOffers[upgradeOffers.findIndex(u=>!['repair','squadron'].includes(u.id))]=special
  }
  if(!upgradeOffers.length)upgradeOffers=[{id:'reserve',icon:'⬡',name:'Reserve shield',desc:'Begin the next stage with 5s shield protection'}];
  $('upgrade-area').hidden=false;renderUpgradeOffers();
}
function grade(u){return u.rarity||(['dronebay','squadron','reactor','damage'].includes(u.id)?'Rare':'Common')}
function renderUpgradeOffers(){
  $('upgrade-choices').innerHTML=upgradeOffers.map(u=>'<button type="button" style="--grade:'+rarityColors[grade(u)]+'" class="upgrade-option'+(selectedUpgrade===u.id?' chosen':'')+'" data-upgrade="'+u.id+'" aria-pressed="'+(selectedUpgrade===u.id)+'"><span class="upgrade-icon">'+u.icon+'</span><span><b><span class="grade">'+grade(u)+'</span> '+u.name+'</b><small>'+u.desc+(u.cap>1&&u.id!=='repair'?' · '+(runUpgrades[u.id]||0)+'/'+u.cap:'')+'</small></span><span class="upgrade-check">'+(selectedUpgrade===u.id?'✓':'›')+'</span></button>').join('');
  $('play').disabled=!selectedUpgrade;
}
function applyUpgrade(){
  if(!selectedUpgrade)return;
  if(selectedUpgrade==='repair')lives=Math.min(maxLives(),lives+1);
  else if(selectedUpgrade==='reserve')shieldTime=Math.max(shieldTime,5);
  else if(selectedUpgrade==='squadron'){
    runUpgrades.squadron=Math.min(3,(runUpgrades.squadron||0)+1);
    for(const wing of wingmen)wing.ttl=Math.min(wingDuration(),wing.ttl+10);
    if(wingmen.length<3)reinforce();else notify('SQUADRON REINFORCED · +10s');
  }else if(selectedUpgrade==='dronebay'){runUpgrades.dronebay=Math.min(3,(runUpgrades.dronebay||0)+1);for(const d of supportDrones)d.ttl=Math.min(droneDuration(d.type),d.ttl+6);deployDrone('attackDrone')}else runUpgrades[selectedUpgrade]=(runUpgrades[selectedUpgrade]||0)+1;
  selectedUpgrade='';upgradeOffers=[];$('upgrade-area').hidden=true;$('play').disabled=false;
}
function gunInterval(){const reduction=.04*fleet.ranks[0]+.15*(runUpgrades.rate||0)+(activeShip.rate||0);return (fusion?(fusion==='swarm'?.34:fusion==='fan'?.29:.18):gun?guns[gun].interval:.3)*Math.max(.45,1-reduction)*(overdriveTime>0?.72:1)}
function damageBonus(){return (runUpgrades.damage||0)+(activeShip.damage||0)}
function steeringFactor(){return 1+.25*(runUpgrades.thrust||0)+(activeShip.steer||0)}
function showPanel(kind){
  if(state==='docking'||state==='launching')return;
  if(['hangar','customize','super','mode'].includes(kind)&&state!=='ready'&&state!=='over')return;
  if(kind==='home'&&state==='intermission')return;
  $('setup-nav').hidden=true;$('flight-panel').classList.remove('setup-active');$('panel-kicker').textContent='NEON DRIFT / PILOT PROFILE';
  if(modalKind==='home'&&kind!=='home')homeNavigation=true;
  if(kind==='home')homeNavigation=false;
  if(state==='playing')pause();
  modalKind=kind;$('flight-panel').hidden=false;
  if(kind==='records')recordDifficulty=difficulty;
  if(kind==='engineering')renderEngineering();else if(kind==='guide')renderGuide();else if(kind==='home')renderHome();else if(kind==='settings')renderHomeSettings();else if(kind==='customize')renderCustomize();else if(kind==='hangar')renderHangar();else if(kind==='super')renderSuper();else if(kind==='mode')renderModes();else if(kind==='restart'||kind==='home-exit')renderRestart();else renderRecords();
  const close=$('panel-close');close.querySelector('.panel-close-label').textContent=homeNavigation||setupStep>=0?'Back ':'Close ';close.setAttribute('aria-label',setupStep>=0?'Back to flight setup':homeNavigation?'Back to Command Center':'Close panel');
  $('flight-panel').querySelector('.flight-dialog').scrollTop=0;
  $('flight-panel').querySelector('.panel-scroll').scrollTop=0;
  $('panel-close').focus({preventScroll:true});
}
function closePanel(restoreFocus=true){
  const previous=modalKind;
  if(restoreFocus!==false&&setupStep>=0){if(previous==='customize'){openSetupStep(2);return;}if(previous==='setup'){cancelSetup();return;}}
  $('setup-nav').hidden=true;$('flight-panel').classList.remove('setup-active');$('panel-kicker').textContent='NEON DRIFT / PILOT PROFILE';
  if(restoreFocus!==false&&homeNavigation&&previous!=='home'){showPanel('home');return;}
  modalKind='';homeNavigation=false;$('flight-panel').hidden=true;
  if(restoreFocus!==false)$(previous==='restart'?'restart-run':previous==='records'?'records':'home-menu').focus({preventScroll:true});
}
function renderHome(){
  const live=state==='paused',ship=live?activeShip:(ships.find(sh=>sh.id===profile.selected)||ships[0]),cos=cosmeticsFor(ship.id),weapon=superWeapons.find(v=>v.id===profile.superChoice)||superWeapons[0];
  $('panel-title').textContent='Command Center';
  $('panel-sub').textContent=live?'Your flight is paused. Resume whenever you are ready, or end this flight to change its loadout.':'Prepare your next flight. Everything is in one place.';
  const tile=(id,icon,label,detail,locked=false)=>'<button type="button" class="command-tile" data-home="'+id+'" '+(locked?'disabled':'')+'><span class="command-icon" aria-hidden="true">'+icon+'</span><span><strong>'+label+'</strong><small>'+detail+'</small></span><span aria-hidden="true">'+(locked?'🔒':'›')+'</span></button>';
  $('panel-content').innerHTML='<div class="command-summary"><div class="command-ship">'+shipArt(ship)+'</div><div><small>ACTIVE FIGHTER</small><strong>'+ship.name+' · MK '+ship.mark+'</strong><span>'+weapon.name+' · '+flightModes[flightMode].name+' · '+tuning().name+'</span><span>'+paintOptions[cos.paint][0]+' / '+trailOptions[cos.trail][0]+'</span></div></div>'+(live?'<button type="button" class="primary command-launch" data-home="launch">Resume flight <span>→</span></button>':'')+'<div class="command-grid">'+tile('hangar','✧','Hangar',ships.filter(shipUnlocked).length+' of '+ships.length+' ships unlocked',live)+tile('customize','◈','Customize','Paint · armor · cockpit · effects',live)+tile('super','✷','Superweapon',weapon.name,live)+tile('mode','⚑','Mode &amp; difficulty',flightModes[flightMode].name+' · '+tuning().name,live)+tile('records','▤','Flight records',modeBest().toLocaleString()+' personal best')+tile('engineering','⚙','Fleet engineering',fleet.credits+' CR · '+formations[fleet.formation])+tile('guide','✦','Combat guide','Weapon combinations · enemy tactics')+tile('settings','⚙','Settings','Sound · graphics · controls')+'</div>'+(live?'<button class="hangar-link command-end" type="button" data-home="home-exit">END FLIGHT &amp; RETURN TO COMMAND CENTER</button>':'<button type="button" class="primary command-launch prepare-flight" data-home="setup">Prepare next flight <span>→</span></button>');
}
function renderHomeSettings(){
  $('panel-title').textContent='Flight settings';$('panel-sub').textContent='These preferences are saved on this device.';
  const toggle=(id,label,value)=>'<button class="command-tile" type="button" data-setting="'+id+'"><span><strong>'+label+'</strong><small>'+value+'</small></span><span>›</span></button>';
  $('panel-content').innerHTML='<div class="command-grid">'+toggle('sound','Sound',muted?'Off':'On')+toggle('crt','Display style',displayNames[displayStyle])+toggle('graphics','Graphics',presetName()+(qualityStep?' · temporarily reduced':'')+' · tap to cycle')+toggle('fire-side','Fire button',fireSide==='left'?'Left':'Right')+toggle('motion','Flight motion',motionChoice+(motionChoice==='System'?(deviceMotion?' (Gentle)':' (Full)'):'')+' · tap to cycle')+toggle('dock-cinematics','Docking animations',fleet.mode+' · tap to cycle')+'</div>';
}

function renderRestart(){
  const leaving=modalKind==='home-exit';
  $('panel-title').textContent=leaving?'End this flight?':'Start a new game?';
  $('panel-sub').textContent='Your current flight will end and its score will be saved to Flight records. '+(leaving?'Return to Command Center to prepare your next flight.':'Choose your next difficulty, mode, ship and superweapon before launching.')+' Unlocked ships, achievements and settings stay saved.';
  $('panel-content').innerHTML='<div class="restart-actions"><button type="button" class="primary" id="confirm-restart">'+(leaving?'End flight &amp; return':'Start new game')+' <span>→</span></button><button type="button" class="hangar-link" id="cancel-restart">Cancel — keep current flight</button></div>';
}
function requestRestart(){if(!modalKind&&(state==='paused'||state==='intermission'))showPanel('restart')}
function restartFlight(){if(!['restart','home-exit'].includes(modalKind)||(state!=='paused'&&state!=='intermission'))return;const leaving=modalKind==='home-exit';closePanel(false);end();document.body.classList.toggle('intermission',false);if(leaving){showPanel('home')}else{beginSetup(false);}}

// 2.3.2: show the exact milestones used by the unlock gate.
function fleetProgress(){
  const peak=Math.max(0,Math.floor(Math.max(best,profile.peak,score))),bosses=Math.max(0,totalStat('bosses'));
  return {peak,bosses,unlocked:ships.filter(shipUnlocked).length,
    nextScore:ships.filter(sh=>sh.points>peak).sort((a,b)=>a.points-b.points)[0],
    nextBoss:ships.filter(sh=>sh.bosses>bosses).sort((a,b)=>a.bosses-b.bosses)[0]};
}
function fleetMeter(current,target){
  const pct=target>0?Math.max(0,Math.min(100,100*current/target)):100;
  return '<span class="fleet-meter" aria-hidden="true"><i style="width:'+pct.toFixed(2)+'%"></i></span>';
}
function fleetRequirement(current,target,unit){
  const left=Math.max(0,target-current),remainingUnit=left===1?(unit==='boss wins'?'boss win':'point'):unit;
  return '<span class="fleet-requirement"><span class="fleet-numbers">'+current.toLocaleString()+' / '+target.toLocaleString()+' '+unit+'</span>'+fleetMeter(current,target)+'<small>'+(left?left.toLocaleString()+' more '+remainingUnit:'Requirement met ✓')+'</small></span>';
}
function fleetSummary(p){
  const milestone=(label,current,next,key,unit)=>'<div class="fleet-stat"><small>'+label+'</small><strong>'+current.toLocaleString()+'</strong>'+(next?'<span class="fleet-next">Next: '+next.name+'</span>'+fleetRequirement(current,next[key],unit):'<span class="fleet-next">All '+(key==='points'?'score':'boss')+' ships unlocked ✓</span>')+'</div>';
  return '<section class="fleet-summary" aria-label="Fleet unlock progress"><div class="fleet-summary-head"><strong>FLEET PROGRESS</strong><span>'+p.unlocked+' / '+ships.length+' unlocked</span></div>'+fleetMeter(p.unlocked,ships.length)+'<div class="fleet-stat-grid">'+milestone('BEST SCORE · ALL MODES',p.peak,p.nextScore,'points','points')+milestone('LIFETIME BOSS WINS',p.bosses,p.nextBoss,'bosses','boss wins')+'</div><small class="fleet-explain">Unlocks are automatic. Score milestones use your highest single-flight score; boss wins accumulate across flights.</small></section>';
}
function renderHangar(){
  const p=fleetProgress();
  $('panel-title').textContent='Choose your ship';$('panel-sub').textContent='Select an unlocked fighter or check the progress toward your next ship. Customize its appearance whenever you like.';
  $('panel-content').innerHTML=fleetSummary(p)+'<button class="hangar-link custom-open" type="button" id="custom-open">✧ CUSTOMIZE '+(ships.find(sh=>sh.id===profile.selected)||ships[0]).name.toUpperCase()+'</button>'+[false,true].map(themed=>'<h3 class="fleet-group-heading">'+(themed?'Inspired fleet · 7 special fighters':'Original fleet · 14 fighters')+'</h3><div class="ship-grid">'+ships.filter(sh=>Boolean(sh.theme)===themed).map(sh=>{
    const open=shipUnlocked(sh),sel=sh.id===profile.selected;
    const req=sh.points?fleetRequirement(p.peak,sh.points,'points'):sh.bosses?fleetRequirement(p.bosses,sh.bosses,'boss wins'):'';
    return '<button type="button" class="ship-choice'+(sel?' selected':'')+'" data-ship="'+sh.id+'" '+(!open?'disabled':'')+' aria-pressed="'+sel+'">'+shipArt(sh)+'<span class="ship-title">'+sh.name+' <small>MK '+sh.mark+'</small></span>'+(sh.theme?'<span class="ship-theme">'+sh.theme+'</span>':'')+'<span class="ship-desc">'+sh.desc+'</span><span class="ship-unlock">'+(open?(sel?'✓ SELECTED':'✓ UNLOCKED · SELECT'):'🔒 LOCKED')+'</span>'+(!open?req:'')+'</button>'
  }).join('')+'</div>').join('');
}
function renderCustomize(){
  const sh=ships.find(v=>v.id===profile.selected)||ships[0],c=cosmeticsFor(sh.id);
  $('panel-title').textContent='Customize · '+sh.name;$('panel-sub').textContent='';
  previewTier=0;
  const group=(key,opts,title)=>'<h3 id="cos-'+key+'">'+title+' <small>'+Object.keys(opts).length+'</small></h3><div class="cosmetic-grid">'+Object.entries(opts).map(([id,[name,col]])=>'<button type="button" class="cosmetic-choice'+(c[key]===id?' selected':'')+'" data-cosmetic="'+key+'" data-style="'+id+'" aria-pressed="'+(c[key]===id)+'"><i style="--swatch:'+(col||sh.color)+'"></i><span>'+name+'</span>'+'</button>').join('')+'</div>';
  $('panel-content').innerHTML='<div id="studio"><div class="studio-head"><canvas id="studio-ship" width="360" height="360" role="img" aria-label="Ship preview"></canvas><div class="studio-readout"><strong id="studio-selection" aria-live="polite"></strong><small>Preview evolution</small><div id="studio-stages">'+['I','II','III','IV'].map((n,i)=>'<button type="button" data-stage="'+i+'" aria-pressed="'+(i===0)+'">'+n+'</button>').join('')+'</div></div></div><div class="cosmetic-nav" aria-label="Customization categories">'+[['plans','Designs'],['wings','Parts'],['paint','Paint'],['trail','Exhaust'],['aura','Aura']].map(([id,name])=>'<button type="button" data-cosjump="'+id+'">'+name+'</button>').join('')+'</div><div class="studio-options"><h3 id="cos-plans">My designs</h3><button type="button" id="shuffle-design" class="hangar-link">⚄ Randomize design</button><div id="blueprints"></div><div class="design-note">Changes apply instantly to this ship. Save a favorite before shuffling.</div>'+Object.entries(fittings).map(([k,v])=>group(k,v,partTitles[k])).join('')+group('paint',paintOptions,'Hull paint')+group('pattern',patternOptions,'Armor patterns')+group('cockpit',cockpitOptions,'Cockpit lighting')+group('trail',trailOptions,'Engine trails')+group('aura',auraOptions,'Energy effects')+'<button class="hangar-link custom-open" type="button" id="custom-back">← BACK TO HANGAR</button></div></div>';
  slotsUI();
  $('studio-selection').textContent=paintOptions[c.paint][0]+' · '+trailOptions[c.trail][0];
  paintStudio(0)
}
let previewTier=0,studioTime=0;
function paintStudio(t){
 const surface=$('studio-ship');
 if(!surface||modalKind!=='customize')return;
 const sh=ships.find(v=>v.id===profile.selected)||ships[0],cos=cosmeticsFor(sh.id);
 const c=surface.getContext('2d');
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,360,360);
 c.setTransform(3.52,0,0,3.52,180,164);
 paintAura(c,cos,t,true);paintJets(c,cos,sh,previewTier,0,t);
 fighter(c,sh,cos,hullPaint(sh),previewTier)
}

function selectCosmetic(key,id){if(modalKind!=='customize')return;const opts=cosmeticGroups[key];if(!opts||!Object.hasOwn(opts,id))return;const c=cosmeticsFor(profile.selected);c[key]=id;profile.cosmetics[profile.selected]=c;persistProfile();for(const button of $('studio').querySelectorAll('[data-cosmetic="'+key+'"]')){
 const active=button.dataset.style===id;
 button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active))
}
$('studio-selection').textContent=opts[id][0];paintStudio(0)}

function selectShip(id){
  const ship=ships.find(sh=>sh.id===id);
  if(!ship||!shipUnlocked(ship)||(modalKind!=='hangar'&&!(modalKind==='setup'&&setupStep===2)))return;
  profile.selected=id;persistProfile();$('hangar').textContent='HANGAR · '+ship.name.toUpperCase();if(modalKind==='setup')refreshSetup();else renderHangar();
}
function renderSuper(){
  $('panel-title').textContent='Superweapon loadout';$('panel-sub').textContent='Choose one superweapon. Destroy enemies and collect stars to charge it. Recharge effort shown for your selected difficulty: '+tuning().name+'. Higher effort means more combat to reach 100%.';
  $('panel-content').innerHTML='<div class="super-grid">'+superWeapons.map(a=>'<button type="button" class="super-choice'+(profile.superChoice===a.id?' selected':'')+'" data-super="'+a.id+'" aria-pressed="'+(profile.superChoice===a.id)+'" style="--weapon-color:'+a.color+'"><span class="weapon-icon">'+a.icon+'</span><strong>'+a.name+'</strong><small>'+a.desc+'</small><span class="weapon-duration">'+a.duration+'s ACTIVE · '+superRechargeCost(a)+'× CHARGE EFFORT · '+(profile.superChoice===a.id?'SELECTED ✓':'SELECT')+'</span></button>').join('')+'</div>';
}
function selectSuper(id){const a=superWeapons.find(v=>v.id===id);if(!a||(modalKind!=='super'&&!(modalKind==='setup'&&setupStep===3)))return;profile.superChoice=id;superChoice=a;persistProfile();updateSuperMenu();if(modalKind==='setup')refreshSetup();else renderSuper();hudSuper()}
function updateSuperMenu(){$('super-select').textContent='SUPER · '+superChoice.short}
function updateModeMenu(){
  $('game-mode').textContent='MODE · '+flightModes[flightMode].name.toUpperCase();
  $('game-mode').setAttribute('aria-label','Game mode: '+flightModes[flightMode].name);
  $('best').textContent=modeBest().toLocaleString();
  $('hint').innerHTML='STARS +'+pointText(50)+' · ROCKS +'+pointText(20)+' · SURVIVAL +'+difficultyPoints(5)+'/SEC<br/>COMBOS AND DIFFICULTY BOOST SCORE, NOT LEVEL PROGRESS';
  if(state==='ready'){
    nextAtomicScore=tuning().atomic;
    activeShip=ships.find(sh=>sh.id===profile.selected&&shipUnlocked(sh))||ships[0];lives=maxLives();$('eyebrow').textContent='OVERDRIVE · '+flightModes[flightMode].name.toUpperCase()+' · '+tuning().name.toUpperCase();
    $('message').innerHTML='Charge superweapons, chain kills and discover wormholes.<br/>Earn '+levelTarget().toLocaleString()+(flightMode==='survival'?' seconds per wave.':' base points to clear level 1.')+'<br/><span class="touch-copy">Rest your thumb below. Slide to steer.</span><span class="mouse-copy">Move your mouse anywhere on the page to steer. No clicking needed.</span>';
    hud();
  }
}
function difficultyChoices(selected,attr){return '<div class="difficulty-tabs" role="group" aria-label="Difficulty">'+Object.entries(difficulties).map(([id,d])=>'<button type="button" class="difficulty-tab'+(selected===id?' selected':'')+'" '+attr+'="'+id+'" aria-pressed="'+(selected===id)+'"><span>'+d.icon+'</span> '+d.name+'</button>').join('')+'</div>'}
function renderModes(){
  $('panel-title').textContent='Mode & difficulty';$('panel-sub').textContent='Choose your difficulty and game mode for the next flight. Score bonuses count toward ship unlocks, not sector goals or Atomic charge. Each combination has its own scores.';
  $('panel-content').innerHTML='<h3>Difficulty</h3>'+difficultyChoices(difficulty,'data-difficulty')+'<p class="difficulty-desc">'+tuning().desc+'</p><h3>Game mode</h3><div class="challenge-grid">'+Object.entries(flightModes).map(([id,m])=>'<button type="button" class="challenge-choice'+(flightMode===id?' selected':'')+'" data-challenge="'+id+'" aria-pressed="'+(flightMode===id)+'"><span>'+m.icon+'</span><div><strong>'+m.name+'</strong><small>'+m.desc+'</small><b>'+(flightMode===id?'SELECTED ✓':'SELECT')+'</b></div></button>').join('')+'</div>';
}
function selectMode(id){if((modalKind!=='mode'&&!(modalKind==='setup'&&setupStep===1))||!Object.hasOwn(flightModes,id)||(state!=='ready'&&state!=='over'))return;flightMode=id;profile.flightMode=id;persistProfile();updateModeMenu();if(modalKind==='setup')refreshSetup();else renderModes()}
function selectDifficulty(id){if((modalKind!=='mode'&&!(modalKind==='setup'&&setupStep===0))||!Object.hasOwn(difficulties,id)||(state!=='ready'&&state!=='over'))return;difficulty=id;profile.difficulty=id;persistProfile();updateModeMenu();if(modalKind==='setup')refreshSetup();else renderModes()}
// 2.3.0: required preflight sequence, with saved defaults and explicit review.
function beginSetup(fromHome=false){
  if(state!=='ready'&&state!=='over')return;
  setupFromHome=fromHome;homeNavigation=false;openSetupStep(0);
}
function openSetupStep(step){
  if(state!=='ready'&&state!=='over')return;
  setupStep=Math.max(0,Math.min(setupSteps.length-1,step));modalKind='setup';
  $('flight-panel').hidden=false;$('flight-panel').classList.add('setup-active');
  $('setup-nav').hidden=false;renderSetup();
  const scroll=$('flight-panel').querySelector('.panel-scroll');scroll.scrollTop=0;
  $('setup-next').focus({preventScroll:true});
}
function refreshSetup(){const scroll=$('flight-panel').querySelector('.panel-scroll'),pos=scroll.scrollTop;renderSetup();scroll.scrollTop=pos;}
function renderSetup(){
  const sh=ships.find(v=>v.id===profile.selected&&shipUnlocked(v))||ships[0];
  const weapon=superWeapons.find(v=>v.id===profile.superChoice)||superWeapons[0];
  const c=cosmeticsFor(sh.id);
  $('panel-kicker').textContent='PREFLIGHT / STEP '+(setupStep+1)+' OF '+setupSteps.length;
  const stepBar='<div class="setup-progress" aria-label="Setup progress">'+setupSteps.map((name,i)=>'<span class="'+(i===setupStep?'current':i<setupStep?'complete':'')+'" '+(i===setupStep?'aria-current="step"':'')+'><b>'+(i<setupStep?'✓':i+1)+'</b><small>'+name+'</small></span>').join('')+'</div>';
  if(setupStep===0){
    $('panel-title').textContent='Choose difficulty';$('panel-sub').textContent='Easy retains the original enemy and pickup balance. Medium and Hard earn 1.5× and 2× points but have slower superweapon recharge. Sector goals and Atomic charge use points before the difficulty bonus.';
    $('panel-content').innerHTML='<div class="challenge-grid setup-difficulties">'+Object.entries(difficulties).map(([id,d])=>'<button type="button" class="challenge-choice'+(difficulty===id?' selected':'')+'" data-difficulty="'+id+'" aria-pressed="'+(difficulty===id)+'"><span>'+d.icon+'</span><div><strong>'+d.name+'</strong><small>'+d.desc+'</small><b>'+(difficulty===id?'SELECTED ✓':'SELECT')+'</b></div></button>').join('')+'</div>';
  }else if(setupStep===1){
    $('panel-title').textContent='Choose game mode';$('panel-sub').textContent='Select a campaign or challenge. Difficulty: '+tuning().name+'.';
    $('panel-content').innerHTML='<div class="challenge-grid">'+Object.entries(flightModes).map(([id,m])=>'<button type="button" class="challenge-choice'+(flightMode===id?' selected':'')+'" data-challenge="'+id+'" aria-pressed="'+(flightMode===id)+'"><span>'+m.icon+'</span><div><strong>'+m.name+'</strong><small>'+m.desc+'</small><b>'+(flightMode===id?'SELECTED ✓':'SELECT')+'</b></div></button>').join('')+'</div>';
  }else if(setupStep===2){renderHangar();$('panel-sub').textContent='Choose an unlocked fighter. Customize its paint, armor, cockpit and effects if you like.';}
  else if(setupStep===3){renderSuper();}
  else{
    $('panel-title').textContent='Ready for launch';$('panel-sub').textContent='Review your flight configuration. Launch only when you are ready.';
    const item=(i,label,value)=>'<button type="button" class="command-tile setup-review-tile" data-setup-edit="'+i+'"><span><small>'+label+'</small><strong>'+value+'</strong></span><span>Edit ›</span></button>';
    $('panel-content').innerHTML='<div class="command-summary"><div class="command-ship">'+shipArt(sh)+'</div><div><small>FLIGHT CONFIGURATION</small><strong>'+sh.name+' · MK '+sh.mark+'</strong><span>'+paintOptions[c.paint][0]+' · '+trailOptions[c.trail][0]+'</span></div></div><div class="command-grid">'+item(0,'Difficulty',tuning().name+' · '+tuning().score+'× score')+item(1,'Game mode',flightModes[flightMode].name)+item(2,'Fighter',sh.name)+item(3,'Superweapon',weapon.name+' · '+superRechargeCost(weapon)+'× charge effort')+'</div><p class="setup-note">Starting shields: '+maxLives()+' · Records tracked separately for '+flightModes[flightMode].name+' / '+tuning().name+'.</p><div class="mission-brief"><strong>FIRST MISSION · '+alienFactions[0].name.toUpperCase()+'</strong><span>'+alienFactions[0].brief+' Target: '+alienFactions[0].commander+' (Level 5).</span></div>';
  }
  $('panel-content').innerHTML=stepBar+$('panel-content').innerHTML;
  $('setup-back').textContent=setupStep===0?'Cancel':'← Back';
  $('setup-next').textContent=setupStep===4?'Launch game →':'Continue →';
  const close=$('panel-close');close.querySelector('.panel-close-label').textContent='Close ';close.setAttribute('aria-label','Cancel flight setup');
}
function cancelSetup(){const fromHome=setupFromHome;setupStep=-1;setupFromHome=false;closePanel(false);if(fromHome)showPanel('home');else $('play').focus({preventScroll:true});}
function setupNext(){
  if(modalKind!=='setup'||(state!=='ready'&&state!=='over'))return;
  if(setupStep<4){openSetupStep(setupStep+1);return;}
  setupStep=-1;setupFromHome=false;closePanel(false);start();unlockAudio();if(sectorWarp>0)sfx('warp');
}
$('setup-back').addEventListener('click',()=>{if(modalKind!=='setup')return;if(setupStep>0)openSetupStep(setupStep-1);else cancelSetup()});
$('setup-next').addEventListener('click',setupNext);
$('panel-content').addEventListener('click',e=>{const edit=e.target.closest('[data-setup-edit]');if(edit&&modalKind==='setup'&&setupStep===4)openSetupStep(Number(edit.dataset.setupEdit))});
function renderRecords(){
  updateUnlocks();
  $('panel-title').textContent='Flight records';$('panel-sub').textContent='Saved on this device. Lifetime stats are shared; leaderboards are separated by mode and difficulty. Previous records are preserved under Easy.';
  const metrics=[['Highest score reached',Math.max(best,profile.peak,Math.floor(score)).toLocaleString()],['Highest level',Math.max(profile.highest,state==='ready'?0:level)],['Bosses defeated',totalStat('bosses')],['Meteors destroyed',totalStat('rocks')],['Stars collected',totalStat('stars')],['Enemy scouts destroyed',totalStat('invaders')],['Legendary pickups',totalStat('legendaries')],['Runs completed',profile.runs],['Superweapons fired',totalStat('superUses')],['Best kill streak',Math.max(profile.peakCombo,runPeakCombo)],['Wormholes entered',totalStat('wormholes')],['Bonus stars',totalStat('bonusStars')],['Shots intercepted',totalStat('intercepts')],['Wingmen recruited',totalStat('wingmen')],['Mini-bosses defeated',totalStat('minibosses')],['Convoys destroyed',totalStat('convoys')],['Support drones deployed',totalStat('supportDrones')],['Drone stars recovered',totalStat('droneStars')],['Drone interceptions',totalStat('droneIntercepts')],['Streak rewards',totalStat('comboRewards')]];
  $('panel-content').innerHTML='<div class="record-grid">'+metrics.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div><h3>Difficulty records</h3>'+difficultyChoices(recordDifficulty,'data-record-difficulty')+Object.entries(flightModes).map(([id,m])=>'<h3>'+m.name+' · '+difficulties[recordDifficulty].name+' · Top 10</h3>'+(modeScores(id,recordDifficulty).length?'<ol class="score-list">'+modeScores(id,recordDifficulty).map(r=>'<li><strong>'+r.score.toLocaleString()+'</strong><span>Level '+r.level+' · '+r.ship+'</span></li>').join('')+'</ol>':'<p class="empty-note">Finish a run to add it to this leaderboard.</p>')).join('')+'<h3>Achievements · '+profile.achievements.length+'/'+achievements.length+'</h3><div class="achievement-grid">'+achievements.map(a=>{const has=profile.achievements.includes(a.id);return '<div class="achievement '+(has?'earned':'')+'"><span>'+(has?'✦':'◇')+'</span><div><b>'+a.name+'</b><small>'+a.desc+'</small></div></div>'}).join('')+'</div>';
}
function recordRun(){
  if(runRecorded)return;
  runRecorded=true;profile.runs++;const list=modeScores();list.push({score:Math.floor(score),level,ship:activeShip.name});
  list.sort((a,b)=>b.score-a.score);list.splice(10);checkpoint();
}
$('upgrade-choices').addEventListener('click',e=>{const button=e.target.closest('[data-upgrade]');if(button)chooseUpgrade(button.dataset.upgrade)});
$('hangar').addEventListener('click',()=>showPanel('hangar'));$('super-select').addEventListener('click',()=>showPanel('super'));$('super-fire').addEventListener('click',()=>{if(activateSuper())unlockAudio()});
$('records').addEventListener('click',()=>showPanel('records'));$('game-mode').addEventListener('click',()=>showPanel('mode'));
$('panel-close').addEventListener('click',closePanel);
$('restart-run').addEventListener('click',requestRestart);
$('home-menu').addEventListener('click',()=>showPanel('home'));
$('panel-content').addEventListener('click',e=>{
  const choice=e.target.closest('[data-home]');
  if(choice&&modalKind==='home'&&!choice.disabled){const dest=choice.dataset.home;if(dest==='launch'&&state==='paused'){closePanel(false);$('play').click()}else if(dest==='setup')beginSetup(true);else showPanel(dest);return;}
  const setting=e.target.closest('[data-setting]');if(setting&&modalKind==='settings'){if(setting.dataset.setting==='motion')cycleMotion();else if(setting.dataset.setting==='dock-cinematics'){toggleDockingCinematics();renderHomeSettings();}else if(['sound','crt','graphics','fire-side'].includes(setting.dataset.setting)){$(setting.dataset.setting).click();renderHomeSettings();}}
});
$('panel-content').addEventListener('click',e=>{if(e.target.closest('#confirm-restart'))restartFlight();else if(e.target.closest('#cancel-restart'))closePanel()});
$('flight-panel').addEventListener('click',e=>{if(e.target===$('flight-panel'))closePanel()});
$('panel-content').addEventListener('click',e=>{const button=e.target.closest('[data-ship]');if(button)selectShip(button.dataset.ship);const weapon=e.target.closest('[data-super]');if(weapon)selectSuper(weapon.dataset.super);const challenge=e.target.closest('[data-challenge]');if(challenge)selectMode(challenge.dataset.challenge);const diff=e.target.closest('[data-difficulty]');if(diff)selectDifficulty(diff.dataset.difficulty);const rd=e.target.closest('[data-record-difficulty]');if(rd&&modalKind==='records'&&Object.hasOwn(difficulties,rd.dataset.recordDifficulty)){recordDifficulty=rd.dataset.recordDifficulty;renderRecords()}if(e.target.closest('#custom-open'))showPanel('customize');if(e.target.closest('#custom-back')){if(setupStep>=0)openSetupStep(2);else showPanel('hangar');}const custom=e.target.closest('[data-cosmetic]');if(custom)selectCosmetic(custom.dataset.cosmetic,custom.dataset.style);const plan=e.target.closest('[data-save],[data-load],#shuffle-design');if(plan&&modalKind==='customize')studioAction(plan);const stage=e.target.closest('[data-stage]');if(stage&&modalKind==='customize'){
 previewTier=Number(stage.dataset.stage);
 for(const el of $('studio-stages').children)el.setAttribute('aria-pressed',String(el===stage));
 paintStudio(0)
}const jump=e.target.closest('[data-cosjump]');if(jump&&modalKind==='customize'){const list=$('studio').querySelector('.studio-options');list.scrollTop=$('cos-'+jump.dataset.cosjump).offsetTop-4}});
$('hangar').textContent='HANGAR · '+(ships.find(sh=>sh.id===profile.selected)||ships[0]).name.toUpperCase();

updateSuperMenu();
const tierNames=['SCOUT','WING RAIDER','TWIN ENGINE','STAR COMMANDER'];
const bossTypes=[
 {name:'UFO COMMANDER',color:'#d69bff',pattern:'fan',hint:'DODGE THE AIMED SALVO'},
 {name:'PRISM SENTINEL',color:'#65e8ff',pattern:'lanes',hint:'DODGE THE GOLD LANES'},
 {name:'DREADNOUGHT',color:'#ff8d79',pattern:'barrage',hint:'AVOID THE FIVE-WAY BARRAGE'},
 {name:'VOID HYDRA',color:'#b8ff85',pattern:'cross',hint:'WATCH THE CROSSING SHOTS'}
];
// Campaign flavor follows the existing five-sector boss cadence. No combat tuning changes.
const alienFactions=[
 {name:"Vek’tar Legion",commander:'Warlord Krazek',brief:'Break the invasion fleet.',orders:['Break the outer defense.','Clear the scout screen.','Cut through the blockade.','Open a path to the flagship.','Destroy the Legion flagship.']},
 {name:'Prism Dominion',commander:'Queen Veyra',brief:'Shatter the crystal fleet.',orders:['Enter Dominion territory.','Break the patrol line.','Clear the defense corridor.','Close in on the royal fleet.','Destroy the royal flagship.']},
 {name:'Iron Swarm',commander:'Admiral Draxx',brief:'Stop the armored armada.',orders:['Intercept the Swarm.','Break their escort line.','Clear the supply route.','Reach the command carrier.','Destroy the armored flagship.']},
 {name:'Void Collective',commander:'Overlord Nyx',brief:'Drive back the Void fleet.',orders:['Enter the Void front.','Clear the first defense.','Break the enemy screen.','Reach the Void command fleet.','Destroy the final flagship.']}
];
function campaignAt(n){const block=Math.floor((n-1)/5),stage=(n-1)%5;const faction=alienFactions[block%alienFactions.length];return {faction,stage,bossLevel:(block+1)*5,shipClass:bossTypes[block%bossTypes.length].name,order:faction.orders[stage]};}
function evolveShip(){gunPickups++;const next=gunPickups>=9?3:gunPickups>=5?2:gunPickups>=2?1:0;if(next>shipTier){shipTier=next;transformLeft=reducedMotion?0:shipTier===3?1.8:1.15;notify('SHIP EVOLVED · '+tierNames[shipTier]);sfx('level')}}
function startBoss(){
  const maxHp=Math.round(Math.min(80,36+8*(Math.floor(level/5)-1))*tuning().bossHp),kind=(Math.floor(level/5)-1)%bossTypes.length,type=bossTypes[kind];
  const entryLength=fleet.mode==='Instant'?0:fleet.mode==='Quick'?1:2.4;boss={entryLength,intro:entryLength,engines:[-1,1].map(sign=>({dx:sign*Math.min(134,Math.max(95,w*.24)),hp:3})),x:w/2,y:Math.min(110,h*.3),hp:maxHp,maxHp,t:0,attack:3,warning:false,aim:x,pattern:0,kind,type,commander:campaignAt(level).faction.commander,lanes:[],phase:1,turrets:[],reinforce:5};
  closeSectorBanner();sectorWarp=0;resetEvents();objects=objects.filter(o=>o.kind!=='rock'&&o.kind!=='invader'&&o.kind!=='portal');bullets=[];enemyShots=[];fireTime=0;invuln=Math.max(invuln,2);
  if(entryLength){toastTime=0;$('toast').textContent=''}else notify('BREAK OUTER ENGINES TO SLOW '+boss.commander.toUpperCase());sfx('boss');
}
function damageTurret(t,damage){if(!boss||t.hp<=0)return;const old=t.hp;t.hp=Math.max(0,t.hp-damage);chargeSuper((old-t.hp)*3);burst(boss.x+t.dx,boss.y+6,boss.type.color,t.hp?5:22);if(!t.hp){if(boss.turrets.every(v=>v.hp<=0)){
 boss.warning=false;boss.attack=Math.max(boss.attack,3.5);notify('TURRETS DOWN · VOLLEY INTERRUPTED')
 }else notify('ONE TURRET LEFT · BREAK IT TO INTERRUPT FIRE');sfx('atomic')}}
function bossDamage(damage){
  if(!boss||boss.hp<=0)return;const old=boss.hp;boss.hp=Math.max(0,boss.hp-damage);chargeSuper((old-boss.hp)*2);burst(boss.x,boss.y,boss.type.color,4);
  if(boss.hp>0){const phase=boss.hp/boss.maxHp<=.33?3:boss.hp/boss.maxHp<=.67?2:1;if(phase>boss.phase){if(boss.phase===1)boss.turrets=[{dx:-62,hp:4,maxHp:4},{dx:62,hp:4,maxHp:4}];boss.phase=phase;boss.attack=Math.max(1.6,boss.attack);boss.warning=false;notify(phase===2?'PHASE 2 · BREAK BOTH TURRETS TO DELAY FIRE':'FINAL PHASE · CORE OVERLOAD');sfx('boss')}}
  if(boss.hp===0){impact(boss.x,boss.y,'#ffd581',85);bossDefeated=true;if(dockingCinematics){boss.fall=0;boss.warning=false;wake=[];notify(boss.commander.toUpperCase()+' DEFEATED')}enemyShots=[];for(const o of objects)if(o.kind==='invader')o.dead=true;addFlightPoints(1000);runStats.bosses++;if(totalStat('bosses')===5)notify('TITAN UNLOCKED · HANGAR');if(totalStat('bosses')===10)notify('LEVIATHAN UNLOCKED · HANGAR');burst(boss.x,boss.y,'#ffe49b',28);sfx('atomic');updateUnlocks()}
}
function updateBoss(dt){
  if(!boss||boss.hp<=0||empActive())return;boss.t+=dt;
  const type=boss.type.pattern;
  const reach=Math.min(134,Math.max(95,w*.24));
  boss.engines.forEach((e,i)=>e.dx=(i?1:-1)*reach);
  boss.travel=(boss.travel||0)+dt*(.6+.2*boss.engines.filter(e=>e.hp).length);
  boss.x=w*.5+Math.max(0,Math.min(w*(type==='cross'?.25:.31),w/2-reach-20))*Math.sin(boss.travel*(type==='cross'?1.05:type==='lanes'?.48:.65));
  boss.y=Math.min(110,h*.3);boss.attack-=dt/tuning().fire;
  if(boss.phase>=2&&(boss.reinforce-=dt)<=0){boss.reinforce=boss.phase===3?8:11;const side=boss.pattern%2?-1:1;if(objects.filter(o=>o.kind==='invader').length<3)objects.push({kind:'invader',variant:'patrol',x:Math.max(22,Math.min(w-22,boss.x+side*76)),y:boss.y+25,r:13,speed:100,angle:0,fireAt:1.8,hp:1})}
  if(!boss.warning&&boss.attack<=.95){
    boss.warning=true;boss.aim=x;
    if(type==='lanes')boss.lanes=(boss.pattern%2?[.15,.5,.85]:[.32,.68]).map(f=>w*f);
  }
  if(boss.attack<=0){
    const speed=(125+Math.min(level*2,35))*tuning().shotSpeed,dy=Math.max(80,shipY()-boss.y),base=Math.atan2(boss.aim-boss.x,dy);
    const launch=(sx,a,v=speed)=>{if(enemyShots.length<120)enemyShots.push({x:sx,y:boss.y+20,vx:Math.sin(a)*v,vy:Math.cos(a)*v,r:7})};
    if(type==='lanes'){for(const lane of boss.lanes)launch(lane,0,speed*1.15)}
    else if(type==='cross'){for(const offset of [-30,30]){const aim=Math.atan2(boss.aim-(boss.x+offset),dy);for(const a of [-.22,.22])launch(boss.x+offset,aim+a,speed)}}
    else {const fan=type==='barrage'?[-.42,-.21,0,.21,.42]:boss.pattern%2?[-.25,0,.25]:[-.12,.12];for(const a of fan)launch(boss.x,base+a);}
    if(boss.phase>=2){for(const t of boss.turrets)if(t.hp>0){const tx=boss.x+t.dx;launch(tx,Math.atan2(boss.aim-tx,dy),speed*.88)}}
    if(boss.phase===3){launch(boss.x,base-.36,speed*1.15);launch(boss.x,base+.36,speed*1.15)}
    boss.pattern++;boss.warning=false;boss.attack=(type==='barrage'?2.55:type==='cross'?2.4:2.7)*(boss.phase===3?.78:boss.phase===2?.9:1);
  }
}
function drawBoss(){
  if(!boss||(boss.hp<=0&&boss.fall==null))return;ctx.save();breach(boss);if(boss.fall!=null){ctx.globalAlpha=Math.max(0,1-boss.fall**3);ctx.translate(boss.x,boss.y+boss.fall*32);ctx.rotate(boss.fall*.38);ctx.translate(-boss.x,-boss.y)}const c=boss.type.color,k=boss.kind;
  if(boss.warning){
    ctx.strokeStyle='#ffcd7799';ctx.lineWidth=2;ctx.setLineDash([5,7]);
    for(const lane of k===1?boss.lanes:[boss.aim]){ctx.beginPath();ctx.moveTo(k===1?lane:boss.x,boss.y+20);ctx.lineTo(lane,shipY());ctx.stroke();ctx.fillStyle='#ffdb9c';ctx.fillRect(lane-16,shipY()+28,32,3)}
    for(const t of boss.turrets)if(t.hp>0){ctx.beginPath();ctx.moveTo(boss.x+t.dx,boss.y+17);ctx.lineTo(boss.aim,shipY());ctx.stroke()}
    ctx.setLineDash([]);
  }
  ctx.translate(boss.x,boss.y);
  showWarship(boss,c);titanSystems(boss,c);
  if(boss.phase>=2){for(const t of boss.turrets){ctx.strokeStyle=t.hp?c:'#665367';ctx.lineWidth=2;ctx.fillStyle=t.hp?'#202d48':'#211f2e';ctx.fillRect(t.dx-13,-10,26,32);ctx.strokeRect(t.dx-13,-10,26,32);if(t.hp){ctx.fillStyle='#ffd99b';ctx.fillRect(t.dx-5,-5,10,19);ctx.fillStyle='#181c32';ctx.fillRect(t.dx-14,-20,28,4);ctx.fillStyle=c;ctx.fillRect(t.dx-14,-20,28*t.hp/t.maxHp,4)}else{ctx.fillStyle='#726078';ctx.fillRect(t.dx-8,1,16,5)}}}
  if(boss.phase===3){ctx.strokeStyle='#ff9d71';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,Math.min(43,29+4*Math.sin(boss.t*4)),0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff0c6';ctx.fillRect(-6,-6,12,12)}
  ctx.restore();
}
// Sector backgrounds are original static vector art: no expensive live gradients.
const themes=[
 {name:'NEON ORBIT',top:'#0c112b',bottom:'#152f3a',accent:'#99f2e6',rock:'#f589b3',star:'#b8ecff',art:'orbit',brief:'Training orbit · collect weapons, stars and shields.',hazard:'Standard meteor field'},
 {name:'VIOLET NEBULA',top:'#160c30',bottom:'#40214a',accent:'#d9b4ff',rock:'#ffb48a',star:'#e6caff',art:'nebula',brief:'Phantom scouts weave through the violet clouds.',hazard:'Phantom scouts'},
 {name:'SOLAR DUNES',top:'#25120e',bottom:'#4c3020',accent:'#ffd58c',rock:'#ff9870',star:'#ffe1a3',art:'solar',brief:'Shoot volatile meteors to trigger chain explosions.',hazard:'Volatile meteors'},
 {name:'DEEP BLUE',top:'#07152c',bottom:'#123957',accent:'#8cddff',rock:'#8fe6ff',star:'#9cdfff',art:'ice',brief:'Armored ice meteors take two hits before shattering.',hazard:'Armored ice'},
 {name:'CRIMSON RIFT',top:'#210e24',bottom:'#492336',accent:'#ffa8a1',rock:'#d2a7ff',star:'#ffe6c5',art:'rift',brief:'The gravity rift bends meteors and enemy fire inward.',hazard:'Gravity rift'},
 {name:'EMERALD BELT',top:'#0a1e20',bottom:'#153e35',accent:'#b7f5a4',rock:'#ff9cc4',star:'#b5f7e5',art:'belt',brief:'Enemy patrols attack in formation. Watch for armored elites.',hazard:'Hostile patrols'}
];
let sectorSpawn=5,sectorBannerTime=0,sectorWarp=0,gravityPulse=0,sectorSpecialIndex=0;
function sectorIndex(){return (level-1)%themes.length}
function openSector(){newMission();lateClock=6;lateWave=0;sectorSpawn=6;sectorSpecialIndex=0;gravityPulse=0;sectorWarp=reducedMotion?0:1.5;sectorBannerTime=4;
  const mission=campaignAt(level);
  $('sector-banner-faction').textContent='SECTOR '+level+' · '+mission.faction.name.toUpperCase();
  $('sector-banner-name').textContent=theme().name;
  $('sector-banner-brief').textContent=contract.title+' · Optional +50 CR';
  $('sector-banner-target').textContent=(mission.stage===4?'BOSS SECTOR · ':'TARGET · ')+mission.faction.commander.toUpperCase()+(mission.stage===4?'':' · LEVEL '+mission.bossLevel);
  $('sector-banner').hidden=false;
  sfx('warp');
}
function closeSectorBanner(){sectorBannerTime=0;$('sector-banner').hidden=true}
function sectorTick(dt,worldDt,speed){
  sectorBannerTime=Math.max(0,sectorBannerTime-dt);if(!sectorBannerTime&&!$('sector-banner').hidden)$('sector-banner').hidden=true;
  sectorWarp=Math.max(0,sectorWarp-dt);
  if(boss)return;
  const si=sectorIndex();if(si===0)return;
  if(si===4){
    gravityPulse=(gravityPulse+worldDt)%8;
    if(gravityPulse>4.5){const center=w*(.5+.18*Math.sin(time*.7));for(const o of objects){if(o.kind==='rock'||o.kind==='invader')o.x+=(center-o.x)*Math.min(.035,worldDt*.75)}for(const e of enemyShots)e.vx+=Math.max(-80,Math.min(80,(center-e.x)*.35))*worldDt}
  }
  if((sectorSpawn-=worldDt/tuning().spawn)>0)return;
  const cx=Math.max(34,Math.min(w-34,24+Math.random()*(w-48)));
  if(si===1){sectorSpawn=7.5;objects.push({kind:'invader',variant:'phantom',x:cx,y:-24,r:15,speed:speed*.82,angle:0,fireAt:1.7,hp:1})}
  else if(si===2){sectorSpawn=6.5;objects.push({kind:'rock',variant:'volatile',x:cx,y:-27,r:19,speed:speed*.9,angle:0,hp:1})}
  else if(si===3){sectorSpawn=6.5;objects.push({kind:'rock',variant:'ice',x:cx,y:-30,r:22,speed:speed*.83,angle:0,hp:2})}
  else if(si===4){sectorSpawn=8;objects.push({kind:'rock',variant:'rift',x:cx,y:-25,r:16,speed:speed*1.05,angle:0,hp:1})}
  else {sectorSpawn=9;const elite=++sectorSpecialIndex%3===0,count=elite?1:3;for(let i=0;i<count;i++){const dx=(i-(count-1)/2)*42;objects.push({kind:'invader',variant:elite?'elite':'patrol',x:Math.max(22,Math.min(w-22,cx+dx)),y:-30-i*19,r:elite?20:13,speed:speed*.72,angle:i*.65,fireAt:1.5+i*.4,hp:elite?3:1})}}
}
function hostile(o){return !o.dead&&(o.kind==='rock'||o.kind==='invader')}
function hitHostile(o,damage=1,force=false){
  if(!hostile(o)||(!force&&o.grace>0))return false;
  o.hp=Math.max(0,(o.hp||1)-damage);
  if(o.hp>0&&!force){burst(o.x,o.y,o.variant==='ice'?'#a7edff':'#d9ffa0',5);return false}
  o.dead=true;if(!force)chainBurst(o);if(o.fragment||o.variant==='drone')addBonusPoints(5);else award(o.kind==='rock'?'rocks':'invaders');encounterReward(o);if(!force){splitAsteroid(o);releaseDrones(o);}if(o.variant==='elite'){addBonusPoints(120);notify('ELITE DESTROYED · +'+pointText(120)+' BONUS')}
  const c=o.variant==='volatile'?'#ffac64':o.variant==='ice'?'#a7edff':o.variant==='elite'?'#d9ffa0':'#f49dca';
  impact(o.x,o.y,c,o.r*(o.variant==='miniboss'?3:1.65));burst(o.x,o.y,c,o.variant?18:10);
  if(o.variant==='volatile'&&!force){const range=95;for(const nearby of objects){if(hostile(nearby)&&Math.hypot(nearby.x-o.x,nearby.y-o.y)<range){nearby.dead=true;if(nearby.fragment||nearby.variant==='drone')addBonusPoints(5);else award(nearby.kind==='rock'?'rocks':'invaders');encounterReward(nearby);if(nearby.variant==='elite')addBonusPoints(120);burst(nearby.x,nearby.y,c,8)}}sfx('atomic');notify('VOLATILE CHAIN REACTION')}
  return true
}
const ATOMIC_INTERVAL=1334; // legacy Easy threshold
const nextAtomicMilestone=()=> (Math.floor(atomicScore/tuning().atomic)+1)*tuning().atomic;
let nextAtomicScore=tuning().atomic,atomicReady=false,atomicPull=0,blastTime=0,stageStartScore=0,stageTotalStart=0,atomicStars=0,atomicStarPoints=0;
// Separate visual addresses from the six gameplay hazard patterns.
const atlas=new Map();
function systemAt(n){
 if(n<=6)return themes[n-1];
 if(atlas.has(n))return atlas.get(n);
 let seed=(Math.imul(n,2654435761)>>>0);
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const hue=(n*137.508+12*rand())%360;
 const rgb=(a)=>[0,4,2].map(k=>Math.round(48+207*Math.max(0,Math.min(1,Math.abs((k+a/60)%6-3)-1))));
 const hex=arr=>'#'+arr.map(v=>v.toString(16).padStart(2,'0')).join('');
 const rock=rgb(hue),sky=rgb((hue+35+rand()*165)%360);
 const accent=hex(rock.map(v=>Math.round(135+v*.47)));
 const names=['KESTREL','THALOS','IONA','VESTA','TALON','NIX','HALCYON','CIRRUS','ORPHEUS','SOLACE','EMBER','LYRA','VEGA','ATLAS','ERIS','TETHYS','NOVA','DRACO','MIRA','ZENITH','CORVUS','AETHER','KAIROS','CAELUM'];
 const k=n-7;
 const name=names[k%24]+' '+['REACH','VALE','GATE','CROWN','SEA','VEIL','DAWN','DEEP'][Math.floor(k/24)%8]+(k>=192?' '+(1+Math.floor(k/192)):'');
 const sys={...themes[(n-1)%6],name,accent,art:null,sky,rockRGB:rock,
   radius:.21+rand()*.135,latitude:.23+rand()*.23,offset:.17+rand()*.18,
   tilt:(rand()-.5)*1.3,rings:n%3!==2,banded:n%4===0||n%4===3,
   colors:[hex(rock),hex(sky)],seed};
 if(atlas.size>=3)atlas.delete(atlas.keys().next().value);
 atlas.set(n,sys);return sys
}
function setSky(sys){
 document.body.style.setProperty('--sector-art','none');
 if(sys.art&&!sys.backdrop){
  const img=new Image();sys.backdrop=img;img.src=sys.art+'.webp'
 }
}
function buildPlanet(sys){
 // Local noise never consumes the gameplay RNG. Bake terrain and nebula once per level.
 let seed=sys.seed;
 const table=new Float32Array(65536);
 for(let i=0;i<table.length;i++)table[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
 function noise(x,y){
  const a=Math.floor(x),b=Math.floor(y),i=a&255,j=(a+1)&255,u=(b&255)*256,v=((b+1)&255)*256;
  let p=x-a,q=y-b;p*=p*(3-2*p);q*=q*(3-2*q);
  return (table[u+i]*(1-p)+table[u+j]*p)*(1-q)+(table[v+i]*(1-p)+table[v+j]*p)*q
 }
 function fb(x,y){return noise(x,y)*.5+noise(x*2.1,y*2.1)*.26+noise(x*5,y*5)*.14+noise(x*12,y*12)*.07+noise(x*34,y*34)*.03}
 function texture(width,height,surface){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d'),im=c.createImageData(width,height),data=im.data;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
   const k=4*(i+j*width),x=2*i/width-1,y=2*j/height-1,d=x*x+y*y;
   if(surface&&d>1)continue;
   let power,white=0,base=0;
   if(!surface){
    const m=fb(x*4+2*noise(x*3,y*3),y*3+sys.tilt*x*4);
    power=Math.max(0,m-.22)**2*.63*(1-.32*y);base=.014;
   }else{
    const z=Math.sqrt(1-d),v=fb(x*4+z,y*4),f=fb(x*7+v*4,(y+.065*v)*(sys.banded?68:7));
    const sun=Math.max(0,-.75*x-.61*y+.2*z),edge=(1-z)**4;
    const terrain=sys.banded?f:f>.52?.72+v*.48:.19+v*.23;
    power=terrain*sun*.64+edge*(.28+sun*.51)+.024;
    white=(Math.max(0,f-.53)*1.6+.15*edge)*sun;
   }
   for(let b=0;b<3;b++)data[k+b]=(b===2?12:2+2*b)+255*(base+white)+(surface?sys.rockRGB:sys.sky)[b]*power;
   data[k+3]=255
  }
  c.putImageData(im,0,0);return canvas
 }
 sys.skyFrame=texture(640,360,false);sys.disk=texture(400,400,true)
}
function drawSystem(sys,side){
 if(!sys.disk)buildPlanet(sys);
 const fit=Math.max(w/640,h/360),r=Math.min(w,h)*sys.radius*.61;
 ctx.drawImage(sys.skyFrame,(w-640*fit)/2,(h-360*fit)/2,640*fit,360*fit);
 ctx.translate(w*(.5-side*sys.offset),h*sys.latitude*.82);
 ctx.scale(-side*r/100,r/100);
 const color=sys.colors[0];
 bloom(ctx,0,0,138,color+'89');
 function arc(front){
  if(!sys.rings)return;
  ctx.save();ctx.rotate(sys.tilt);
  for(let j=0;j<34;j++){
   if(j===9||j===10||j===25)continue;
   const a=116+j*2;
   ctx.strokeStyle=j%7===0?'#edfaff69':color+(j%3?'55':'25');
   ctx.lineWidth=1.6;ctx.beginPath();ctx.ellipse(0,0,a,a*(.17+sys.radius*.36),0,front?0:Math.PI,front?Math.PI:2*Math.PI);ctx.stroke()
  }
  ctx.restore()
 }
 arc(false);ctx.drawImage(sys.disk,-100,-100,200,200);arc(true)
}
function queueSky(n){
 if(n<=6)return;
 const sys=systemAt(n);
 if(sys.disk)return;
 setTimeout(()=>{
  if(!sys.disk&&level+1===n&&state==='intermission')buildPlanet(sys)
 },60)
}

const theme=()=>systemAt(level);
function applyTheme(){const t=theme();document.body.style.setProperty('--space-top',t.top);document.body.style.setProperty('--space-bottom',t.bottom);document.body.style.setProperty('--accent',t.accent);setSky(t);$('theme-name').textContent=t.name;hudText('sector-hazard',t.hazard.toUpperCase());sceneDirty=true}
function atomic(){
  // Bank all existing stars before the blast can clear any objects or finish the sector.
  atomicStars=0;
  for(const o of objects){if(!o.dead&&o.kind==='star'){o.dead=true;atomicStars++;burst(o.x,o.y,'#ffe49b',4)}}
  atomicStarPoints=award('stars',atomicStars);
  enemyShots=[];if(boss)bossDamage(Math.max(1,Math.floor(boss.maxHp*.2)));
  let rocks=0;
  for(const o of objects){if(o.dead)continue;if(o.kind==='rock'){o.dead=true;if(o.fragment)addBonusPoints(5);else rocks++}else if(o.kind==='invader'){o.dead=true;if(o.variant==='drone')addBonusPoints(5);else award('invaders');encounterReward(o);if(o.variant==='elite')addBonusPoints(120)}}
  award('rocks',rocks);atomicReady=false;atomicPull=6;magnetTime=Math.max(magnetTime,6);blastTime=1;nextAtomicScore=nextAtomicMilestone();burst(x,shipY(),'#ffe87b',32);sfx('atomic');
  notify('ATOMIC · '+atomicStars+' STARS COLLECTED · +'+Math.floor(atomicStarPoints).toLocaleString()+' STAR PTS');hud();
}
function checkAtomic(){if(!atomicReady&&atomicScore>=nextAtomicScore){atomicReady=true;nextAtomicScore=nextAtomicMilestone();notify('ATOMIC UNLOCKED · CATCH A')}if(atomicReady&&!objects.some(o=>!o.dead&&o.kind==='pickup'&&o.type==='atomic'))objects.push({kind:'pickup',type:'atomic',x:Math.max(24,Math.min(w-24,x)),y:-24,r:20,speed:100,angle:0})}
// Between-sector cinematics use the existing canvas and frame clock. Gameplay is frozen.
const DOCK_APPROACH_SECONDS=8,DOCK_LAUNCH_SECONDS=8,DOCK_SKIP_DELAY=.65;
let dockCue=0,dockElapsed=0,dockOrigin=.5,dockDuration=DOCK_APPROACH_SECONDS;
function finishLevel(){
  if(state!=='playing')return;
  resetCombo();addFlightPoints(100);paySector();runStats.clears++;checkpoint();resetEvents();closeSectorBanner();
  keys={};dragging=false;activePointer=null;lastTouchClientX=null;lastMouseClientX=null;
  document.body.classList.toggle('intermission',true);$('pause').disabled=true;$('toast').textContent='';toastTime=0;
  dockOrigin=Math.max(0,Math.min(1,x/w));
  $('overlay').style.display='none';
  if(!dockingCinematics){openUpgradeBay();return;}
  startDockTransition('docking');hud();
}
function startDockTransition(kind){
  state=kind;dockCue=0;dockElapsed=0;dockDuration=fleet.mode==='Quick'?3:kind==='docking'?DOCK_APPROACH_SECONDS:DOCK_LAUNCH_SECONDS;
  $('dock-skip').disabled=true;$('dock-progress').style.width='0%';
  $('overlay').style.display='none';$('dock-transition').hidden=false;
  $('dock-phase').textContent=kind==='docking'?'SECTOR '+level+' CLEARED · AUTO DOCK':'CLEAR FOR LAUNCH · SECTOR '+(level+1);
  $('dock-caption').textContent=kind==='docking'?'Carrier approach · landing lights active':'Bay doors open · engines online';
  $('dock-skip').textContent=kind==='docking'?'Skip docking →':'Skip launch →';
  $('records').disabled=true;sceneDirty=true;audioGate();sfx(kind==='docking'?'dock':'launch');
}
function openUpgradeBay(){
  state='intermission';$('dock-transition').hidden=true;$('records').disabled=false;
  document.body.classList.toggle('intermission',true);
  const nextTheme=systemAt(level+1);queueSky(level+1);
  overlay('Docked.<br><em>Upgrade bay</em>',(bossDefeated?campaignAt(level).faction.commander+' defeated · ':'')+'Sector '+level+' · +'+sectorPay+' CR total · '+(contract.done?'Mission complete':missionText())+'\nNext: '+nextTheme.name+' · '+campaignAt(level+1).faction.name,'Launch level '+(level+1),'CARRIER COMMAND · FLIGHT SERVICE');
  $('dock-status').innerHTML='<div class="dock-ship">'+shipArt(activeShip)+'</div><div><strong>'+activeShip.name+' · MK '+activeShip.mark+'</strong><small>Evolution '+['I','II','III','IV'][shipTier]+' · '+lives+'/'+maxLives()+' shields · Wingmen '+wingmen.length+'/3 · Drones '+supportDrones.length+'/2</small><small>'+superChoice.name+' · '+Math.floor(superCharge)+'% charged · '+flightModes[flightMode].name+'</small></div>';
  $('dock-status').hidden=false;
  const bay=document.createElement('button');bay.id='engineering';bay.className='hangar-link';bay.style.cssText='grid-column:1/-1;min-height:40px;width:100%;color:#ffe6a0;font-size:14px';bay.onclick=()=>showPanel('engineering');$('dock-status').append(bay);dockButton();prepareUpgrades();audioGate();sfx('level');sceneDirty=true;hud();
}
function beginLaunch(){
  if(state!=='intermission'||!selectedUpgrade||modalKind)return;
  if(!dockingCinematics){nextLevel();return;}
  $('dock-status').hidden=true;startDockTransition('launching');
}
function finishDockTransition(){
  if(state!=='docking'&&state!=='launching')return;
  const phase=state;$('dock-transition').hidden=true;$('records').disabled=false;
  if(phase==='docking')openUpgradeBay();else{nextLevel();}
}
function tickDock(dt){
  if(state!=='docking'&&state!=='launching')return;
  dockElapsed=Math.min(dockDuration,dockElapsed+Math.max(0,dt));
  const p=dockElapsed/dockDuration,arriving=state==='docking';
  if(!arriving&&p>.56)setSky(systemAt(level+1));
  $('dock-skip').disabled=dockElapsed<DOCK_SKIP_DELAY;
  const cues=arriving?['Carrier 07 · approach authorized','Bay doors open · line up','Landing gear down','Touchdown · clamps engaged','Service crew online']:['Service arms clear','Ignition · gear retracting','Launching from bay 07','Hyperspace transit','Sector '+(level+1)+' ahead'];
  const stage=(arriving?[.14,.38,.81,.93]:[.12,.33,.62,.87]).filter(q=>p>=q).length;
  if(stage!==dockCue){dockCue=stage;if(stage>0)sfx((arriving?['','bay','gear','gear','bay']:['','gear','boost','bay','warp'])[stage])}
  hudText('dock-caption',cues[stage]);
  $('dock-progress').style.width=(p*100).toFixed(1)+'%';
  if(dockElapsed>=dockDuration)finishDockTransition();
}
function skipDockTransition(){if(dockElapsed>=DOCK_SKIP_DELAY)finishDockTransition();}
$('dock-skip').addEventListener('click',skipDockTransition);

function advanceSurvival(){paySector();runStats.clears++;addFlightPoints(100);checkpoint();const choices=upgrades.filter(u=>u.id!=='repair'&&(runUpgrades[u.id]||0)<u.cap);if(lives<maxLives()&&level%3===0)selectedUpgrade='repair';else selectedUpgrade=choices.length?choices[(level-1)%choices.length].id:'reserve';if(level%3===0)selectedUpgrade=discovery()?.id||selectedUpgrade;const name=[...upgrades,...prototypes].find(u=>u.id===selectedUpgrade)?.name||'Reserve shield';const steering={x,target,keys,activePointer,dragging,lastMouseClientX,lastTouchClientX};nextLevel();({x,target,keys,activePointer,dragging,lastMouseClientX,lastTouchClientX}=steering);notify('WAVE '+level+' · '+name.toUpperCase());}
function nextLevel(){const repairTime=tech.nano;clearTech();tech.nano=repairTime;resetFX();$('dock-transition').hidden=true;$('dock-status').hidden=true;$('records').disabled=false;vortexFlash=0;$('restart-run').hidden=true;resetPortal();applyUpgrade();resetEvents();beamTime=0;lightningLinks=[];boss=null;bossDefeated=false;enemyShots=[];level++;time=0;encounterClock=Math.min(encounterClock,18);stageStartScore=stageTotalStart=score;objects=[];bullets=[];particles=[];blastTime=0;spawn=1.5;starSpawn=.5;pickupSpawn=Math.max(1,pickupSpawn);invuln=2;keys={};activePointer=null;dragging=false;lastMouseClientX=null;x=target=w/2;for(const d of supportDrones){d.x=x;d.y=Math.max(16,shipY()-55)}state='playing';document.body.classList.toggle('intermission',false);$('overlay').style.display='none';$('pause').disabled=false;$('pause').textContent='II';$('pause').setAttribute('aria-label','Pause game');applyTheme();openSector();audioGate();hud()}
function notify(text){$('toast').textContent=text;toastTime=1.6}
function collect(type){
  const mix=fusionFor(type);if(type==='atomic'){atomic();if(mix)combine(mix);return}sfx('pickup');
  if(guns[type]){fusion='';fusionLeft=beamTime=0;lightningLinks=[];gun=type;gunTime=Math.round(12*tuning().duration)+3*(runUpgrades.duration||0)+(activeShip.duration||0);fireTime=0;runStats.guns++;if(legendary.includes(type))runStats.legendaries++;notify(guns[type].name+' · '+gunTime+'s');evolveShip();updateUnlocks()}
  else if(type==='wingman'){reinforce()}
  else if(supportTypes[type]){deployDrone(type)}
  else if(type==='wingBeacon'){if(wingmen.length<3)reinforce();for(const wing of wingmen)wing.ttl=Math.max(wing.ttl,wingDuration());notify('FLEET BEACON · ESCORTS REFRESHED')}
  else if(type==='overdrive'){overdriveTime=Math.round(8*tuning().duration);if(!gun){gun='pulse';fireTime=0}gunTime=Math.max(gunTime,overdriveTime);notify('OVERDRIVE · '+overdriveTime+'s · FASTER FIRE')}
  else if(type==='shield'){shieldTime=fleet.ranks[3]+Math.round(10*tuning().duration)+3*(runUpgrades.shield||0)+(activeShip.shield||0);notify('SHIELD · '+shieldTime+'s')}
  else if(type==='slow'){slowTime=Math.round(8*tuning().duration);notify('SLOW MOTION · '+slowTime+'s')}
  else{magnetTime=Math.round(10*tuning().duration);notify('STAR MAGNET · '+magnetTime+'s')}
  if(mix)combine(mix);burst(x,shipY(),(guns[type]||boosts[type]).color,20);
}
const HOSTILE_SHOT_COLOR='#ff355d';
function segmentDistanceSq(ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy;
  const t=den?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/den)):0;
  const x=ax+dx*t,y=ay+dy*t;return x*x+y*y;
}
function interceptShot(e){
  if(e.dead)return false;
  e.dead=true;runStats.intercepts++;addBonusPoints(10);chargeSuper(1);
  burst(e.x,e.y,HOSTILE_SHOT_COLOR,5);sfx('intercept');
  if(runStats.intercepts===1||runStats.intercepts%10===0)notify('INTERCEPTED · +'+pointText(10)+' BONUS');
  return true;
}
function interceptBullet(b,bx,by){
  if(b.dead)return false;
  let hit=null,bestDistance=Infinity;
  for(const e of enemyShots){
    if(e.dead)continue;
    const r=b.r+e.r+3*(runUpgrades.defense||0);
    const ax=bx-(e.prevX??e.x),ay=by-(e.prevY??e.y),dx=b.x-e.x,dy=b.y-e.y;
    if(Math.min(ax,dx)>r||Math.max(ax,dx)<-r||Math.min(ay,dy)>r||Math.max(ay,dy)<-r)continue;
    if(segmentDistanceSq(ax,ay,dx,dy)<=r*r){const d=(e.x-bx)**2+(e.y-by)**2;if(d<bestDistance){hit=e;bestDistance=d}}
  }
  if(!hit)return false;
  b.dead=true;return interceptShot(hit);
}
function interceptBeam(px,py,range){
  const extra=3*(runUpgrades.defense||0);
  for(const e of enemyShots)if(!e.dead&&e.y>=0&&e.y<py+e.r&&Math.abs(e.x-px)<=e.r+range+extra)interceptShot(e);
}
function interceptLightning(){
  const extra=3*(runUpgrades.defense||0);
  for(const e of enemyShots){if(e.dead)continue;const r=e.r+4+extra;
    for(const [ax,ay,bx,by] of lightningLinks)if(segmentDistanceSq(ax-e.x,ay-e.y,bx-e.x,by-e.y)<=r*r){interceptShot(e);break}
  }
}
function fire(){
  mirrorVolley();sfx('shot');const c=(guns[gun]||guns.pulse).color,py=shipY()-23;
  const bullet=(px,angle=0,homing=false)=>bullets.push({x:px,y:py,vx:Math.sin(angle)*430,vy:-Math.cos(angle)*430,r:gun==='rapid'?3:4,color:c,homing,damage:1+damageBonus()});
  if(fusion){fireFusion(py);return}
  if(gun==='laser'){
    beamTime=.17;
    interceptBeam(x,py,7);
    for(const o of objects)if(!o.dead&&(o.kind==='rock'||o.kind==='invader')&&Math.abs(o.x-x)<o.r+7&&o.y<py){hitHostile(o,1+damageBonus())}
    if(boss&&boss.hp>0){for(const e of boss.engines)if(e.hp&&Math.abs(boss.x+e.dx-x)<18)disableEngine(e,1+damageBonus());const turret=boss.turrets.find(t=>t.hp>0&&Math.abs(boss.x+t.dx-x)<15);if(turret)damageTurret(turret,1+damageBonus());else if(Math.abs(boss.x-x)<55)bossDamage(1+damageBonus())}
  }else if(gun==='lightning'){
    let px=x,y=py;const candidates=objects.filter(o=>!o.dead&&(o.kind==='rock'||o.kind==='invader')&&o.y<py).sort((a,b)=>Math.hypot(a.x-x,a.y-py)-Math.hypot(b.x-x,b.y-py)).slice(0,3);
    lightningLinks=[];beamTime=.18;
    if(boss&&boss.hp>0&&Math.abs(boss.x-x)<Math.max(90,w*.12)){lightningLinks.push([px,y,boss.x,boss.y]);bossDamage(2+damageBonus())}
    for(const o of candidates){if(Math.hypot(o.x-px,o.y-y)>Math.max(240,h*.65))continue;lightningLinks.push([px,y,o.x,o.y]);px=o.x;y=o.y;hitHostile(o,1+damageBonus())}
    if(!lightningLinks.length)bullet(x);else interceptLightning();
  }else if(gun==='missile'){bullet(x-7,-.14,true);bullet(x+7,.14,true)}
  else if(gun==='drone'){bullet(x);bullet(x-27,-.04);bullet(x+27,.04)}
  else{const angles=gun==='five'?[-.43,-.22,0,.22,.43]:gun==='spread'?[-.27,0,.27]:[0];for(const a of angles)bullet(x,a)}
}
function guideMissile(b,dt){
  if(!b.homing)return;
  let candidate=b.lock&&!b.lock.dead&&b.lock.y<b.y?b.lock:(boss&&boss.hp>0&&boss.y<b.y?boss:null);
  if(!candidate){let nearest=Infinity;for(const o of objects){
    if(o.dead||(o.kind!=='rock'&&o.kind!=='invader')||o.y>=b.y-8)continue;
    const dx=o.x-b.x,dy=o.y-b.y,d=dx*dx+dy*dy;if(d<nearest){nearest=d;candidate=o}
  }}
  if(!candidate)return;const dx=candidate.x-b.x,dy=candidate.y-b.y,d=Math.max(1,Math.hypot(dx,dy)),blend=Math.min(1,dt*7);b.vx+=(dx/d*430-b.vx)*blend;b.vy+=(dy/d*430-b.vy)*blend;
}

function hudText(id,value){const node=$(id);if(node.textContent!==value)node.textContent=value}
function hudAttr(id,name,value){const node=$(id);if(!node.getAttribute||node.getAttribute(name)!==value)node.setAttribute(name,value)}
function hudWidth(id,value){const node=$(id);if(node.style.width!==value)node.style.width=value}
function hudSuper(){
  const pct=Math.floor(superCharge);const active=superTime>0,ready=superEnabled(),isBonus=inBonus();
  hudText('super-name',superChoice.name.toUpperCase());hudWidth('super-fill',pct+'%');hudAttr('super-meter','aria-valuenow',String(pct));
  hudText('super-percent',active?Math.ceil(superTime)+'s ACTIVE':pct+'%');
  const fire=$('super-fire');if(fire.disabled!==!ready)fire.disabled=!ready;fire.classList?.toggle('charged',ready);
  hudText('super-fire',active?'ACTIVE':ready?'FIRE!'+(mode==='pc'?' · SPACE':''):mode==='pc'?'SPACE':'FIRE');
  hudText('combo-count',comboCount?comboCount+' KILLS':'NO STREAK');hudText('combo-mult','×'+comboMultiplier());hudWidth('combo-fill',Math.round(comboTime/COMBO_TTL*100)+'%');
  $('combo-mult').classList?.toggle('boosted',comboMultiplier()>1);
  if($('bonus-banner').hidden===isBonus)$('bonus-banner').hidden=!isBonus;
  if(isBonus){
    const stage=transit.stage;
    hudText('bonus-guide',stage==='bonus'?'COLLECT STARS · SAFE ZONE':stage==='in'?'ENTERING WORMHOLE':'RETURN TO SECTOR '+level);
    hudText('bonus-clock',stage==='bonus'?Math.ceil(bonusTime)+'s':stage==='in'?'IN':'OUT');hudText('bonus-points','+'+bonusScore.toLocaleString()+' PTS · '+bonusCaught+' STARS')}
}
function hud(){
  hudCountdown=.1;hudSuper();if(state==='playing'){checkMission();if(contract)hudText('sector-hazard',missionText())}
  const bossAlive=!!boss&&boss.hp>0,tierGoal=[2,5,9][shipTier];
  document.body.classList.toggle('boss-active',bossAlive);
  hudText('ship-status',activeShip.name.toUpperCase()+' · EVOLUTION '+['I','II','III','IV'][shipTier]+(shipTier?' · '+tierNames[shipTier]:'')+(tierGoal?' · GUNS '+gunPickups+'/'+tierGoal:' · FULLY EVOLVED')+(Object.keys(runUpgrades).length?' · '+Object.values(runUpgrades).reduce((a,b)=>a+b,0)+' UPGRADES':''));
  if($('boss-panel').hidden!==!bossAlive)$('boss-panel').hidden=!bossAlive;
  if(boss){const hp=boss.hp/boss.maxHp*100;hudText('boss-name',boss.commander.toUpperCase()+' · PHASE '+boss.phase+'/3');hudWidth('boss-health',hp+'%');hudAttr('boss-meter','aria-valuenow',String(Math.round(hp)));hudText('boss-health-text',boss.hp+' / '+boss.maxHp);hudAttr('boss-name','title',boss.type.name+' · '+campaignAt(level).faction.name);hudText('boss-warning',boss.warning?'LOCK ON · MOVE AWAY FROM GOLD LINE(S)':(boss.phase===3?'CORE OVERLOAD · KEEP MOVING':boss.phase===2?'TARGET SIDE WEAPONS OR CORE':boss.type.hint)+' · AUTO-FIRE')}
  const earned=levelEarned(),goal=levelTarget(),progress=Math.min(earned/goal,1),nearEnd=!boss&&progress>=.9-1e-10&&!['intermission','docking','launching','over'].includes(state);
  document.body.classList.toggle('near-finish',nearEnd);
  hudText('finish-cue',bossAlive?'BOSS FIGHT':nearEnd?'ALMOST THERE!':['intermission','docking','launching'].includes(state)?'COMPLETE!':'');
  hudAttr('level-meter','aria-valuenow',String(Math.floor(progress*100)));
  hudAttr('level-meter','aria-valuetext',Math.floor(earned)+' of '+goal+(flightMode==='survival'?' seconds in wave':' base level points (bonus score excluded)')+(nearEnd?', almost there':''));
  hudText('atomic-status',atomicPull>0?'ATOMIC '+Math.ceil(atomicPull)+'s'+(atomicStars?' · '+atomicStars+'★ +'+Math.floor(atomicStarPoints).toLocaleString():''):atomicReady?'ATOMIC READY · CATCH A':difficulty==='easy'?'ATOMIC AT '+nextAtomicScore.toLocaleString()+' PTS':'ATOMIC IN '+Math.max(0,Math.ceil(nextAtomicScore-atomicScore)).toLocaleString()+' BASE PTS');
  hudText('level',(flightMode==='survival'?'WAVE ':'LEVEL ')+level+(difficulty==='easy'?'':' · '+(difficulty==='medium'?'M':'H')));
  hudWidth('progress',(Math.round(progress*10000)/100)+'%');
  hudText('next',bossAlive?'BOSS':flightMode==='survival'?Math.min(Math.floor(earned),goal)+' / '+goal+'s':Math.min(Math.floor(earned),goal).toLocaleString()+' / '+goal.toLocaleString());
  $('power-status').classList?.toggle('event-active',!!eventKind);
  const active=[];if(fusion)active.push(fusionNames[fusion]+' '+Math.ceil(fusionLeft)+'s');if(gravityLeft)active.push('GRAVITY SHIELD '+Math.ceil(gravityLeft)+'s');if(wingmen.length)active.push('WINGMEN '+wingmen.length+'/3');if(supportDrones.length)active.push('ALLY '+supportDrones.map(d=>supportTypes[d.type].short+' '+Math.ceil(d.ttl)+'s').join(' / '));if(overdriveTime>0)active.push('OVERDRIVE '+Math.ceil(overdriveTime)+'s');if(eventKind)active.push(events[eventKind].name+' '+Math.ceil(eventTime)+'s');if(gunTime>0&&!fusion)active.push(guns[gun].name+' '+Math.ceil(gunTime)+'s');if(shieldTime>0)active.push('SHIELD '+Math.ceil(shieldTime)+'s');if(slowTime>0)active.push('SLOW '+Math.ceil(slowTime)+'s');if(magnetTime>0)active.push('MAGNET '+Math.ceil(magnetTime)+'s');
  hudText('power-status',inBonus()?'WORMHOLE · +'+pointText(100)+' PER STAR · COMBAT FROZEN':active.join(' · ')||(bossAlive?'AUTO-FIRE ON · STEER UNDER BOSS TO HIT':contract?missionText():theme().hazard+' · Catch a gun to auto-fire'));
  hudText('score',Math.floor(score).toLocaleString());hudText('score-label',difficulty==='easy'?'SCORE':'SCORE ×'+tuning().score);hudText('lives',Array.from({length:maxLives()},(_,i)=>i<lives?'◆':'◇').join(' '));hudAttr('lives','aria-label',lives+' shields');
}
function start(){$('dock-transition').hidden=true;$('dock-status').hidden=true;$('records').disabled=false;$('restart-run').hidden=true;resetEvolution();boss=null;bossDefeated=false;enemyShots=[];gunPickups=0;shipTier=0;nextAtomicScore=tuning().atomic;atomicReady=false;atomicScore=atomicStars=atomicStarPoints=atomicPull=blastTime=stageStartScore=stageTotalStart=0;document.body.classList.toggle('intermission',false);level=1;applyTheme();gun='';gunTime=fireTime=shieldTime=slowTime=magnetTime=0;pickupSpawn=1;pickupIndex=0;bullets=[];keys={};dragging=false;activePointer=null;toastTime=0;score=0;lives=maxLives();$('best').textContent=modeBest().toLocaleString();time=0;spawn=.8;starSpawn=.4;objects=[];particles=[];invuln=0;lastMouseClientX=null;x=target=w/2;state='playing';$('overlay').style.display='none';$('pause').disabled=false;$('pause').textContent='II';$('pause').setAttribute('aria-label','Pause game');$('toast').textContent='';openSector();audioGate();hud()}
function overlay(title,message,button,tag){$('dock-status').hidden=true;$('restart-run').hidden=state!=='paused'&&state!=='intermission';$('home-menu').hidden=!['ready','over','paused'].includes(state);$('hangar').hidden=true;$('super-select').hidden=true;$('game-mode').hidden=true;$('upgrade-area').hidden=true;$('play').disabled=false;$('title').innerHTML=title;$('message').textContent=message;$('play').innerHTML=button+' <span>→</span>';$('eyebrow').textContent=tag;$('overlay').style.display='flex'}
function pause(){if(state==='playing'){closeSectorBanner();state='paused';hudSuper();audioGate();keys={};dragging=false;activePointer=null;lastMouseClientX=null;overlay('Take a<br><em>breather.</em>','Your flight is right where you left it.','Keep flying','FLIGHT PAUSED');$('pause').textContent='▶';$('pause').setAttribute('aria-label','Resume game')}else if(state==='paused'){state='playing';hudSuper();audioGate();$('overlay').style.display='none';$('pause').textContent='II';$('pause').setAttribute('aria-label','Pause game')}}
function finishRun(){score=Math.floor(score);const record=score>modeBest();recordRun();if(record&&flightMode==='classic'&&difficulty==='easy'){best=score;try{localStorage.setItem('neon-drift-best',String(best))}catch{}}$('best').textContent=modeBest().toLocaleString();return record}
function end(){closeSectorBanner();$('toast').textContent='';toastTime=0;state='over';sfx('over');const record=finishRun();overlay('Nice<br><em>flight.</em>',score.toLocaleString()+' points · Level '+level+' · '+runStats.bosses+' bosses. '+(record?'A new personal best!':'Prepare your next flight.'),'Set up next flight',record?'NEW PERSONAL BEST':'FLIGHT COMPLETE');$('pause').disabled=true;hud()}
$('play').addEventListener('click',()=>{if(modalKind||state==='docking'||state==='launching'||state==='intermission'&&!selectedUpgrade)return;if(state==='ready'||state==='over'){beginSetup(false);return;}if(state!=='intermission'&&state!=='paused')return;state==='intermission'?beginLaunch():pause();const needsWarp=sectorWarp>0&&(!audioCtx||audioCtx.state!=='running');unlockAudio();if(needsWarp)sfx('warp')});$('pause').addEventListener('click',()=>{pause();if(state==='playing')unlockAudio()});
// Pointer events touch only a number: no forced style calculation or layout read.
function mouseTarget(clientX){return Math.max(18,Math.min(w-18,clientX-canvasLeft))}
function steer(e){if(Number.isFinite(e.clientX)){lastMouseClientX=e.clientX;target=mouseTarget(e.clientX)}}
function desktopHover(e){if(state==='playing'&&!modalKind&&mode==='pc'&&activePointer===null)steer(e)}
const controls=$('controls');
function setMode(next){if(next!==mode&&state==='playing')pause();mode=next;lastMouseClientX=null;lastTouchClientX=null;activePointer=null;dragging=false;keys={};document.body.classList.toggle('mode-pc',mode==='pc');document.body.classList.toggle('mode-iphone',mode==='iphone');$('mode-iphone').setAttribute('aria-pressed',String(mode==='iphone'));$('mode-pc').setAttribute('aria-pressed',String(mode==='pc'));$('mode-hint').textContent=mode==='iphone'?'Drag anywhere · no jump':'Mouse follows anywhere on page';hudSuper();requestAnimationFrame(resize)}
$('mode-iphone').addEventListener('click',()=>setMode('iphone'));$('mode-pc').addEventListener('click',()=>setMode('pc'));
controls.addEventListener('pointerdown',e=>{if(state!=='playing'||modalKind||e.target.closest('button')||activePointer!==null)return;if(mode==='pc'&&e.pointerType==='mouse'){steer(e);return}activePointer=e.pointerId;lastMouseClientX=null;dragging=true;dragStart=e.clientX;shipStart=x;if(mode==='iphone'){lastTouchClientX=e.clientX;target=x;}try{controls.setPointerCapture(e.pointerId)}catch{}});
// Mobile browser zoom is not part of flight controls. Cancel only zoom gestures;
// ordinary taps, two-thumb fire, pointer capture and vertical menu scrolling remain native.
const touchScreen=()=>mode==='iphone'||(typeof matchMedia==='function'&&matchMedia('(any-pointer: coarse)').matches);
function cancelPageGesture(e){if(touchScreen()&&e.cancelable)e.preventDefault()}
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,cancelPageGesture,{capture:true,passive:false});
document.addEventListener('touchmove',e=>{if(e.touches.length>1)cancelPageGesture(e)},{capture:true,passive:false});
// Desktop hover belongs to the whole viewport, not just the canvas/steering box.
window.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')desktopHover(e)}, {capture:true,passive:true});
// Native mousemove also covers compatibility events when pointer events are interrupted.
window.addEventListener('mousemove',e=>{if(!e.sourceCapabilities?.firesTouchEvents)desktopHover(e)}, {capture:true,passive:true});
// Mobile: use incremental movement rather than a fixed touchdown anchor.
// Reversing at the edge responds immediately; a second finger can tap FIRE.
// The viewport listener also covers a failed pointer capture without layout reads.
window.addEventListener('pointermove',e=>{
  if(mode!=='iphone'||state!=='playing'||modalKind||!dragging||e.pointerId!==activePointer||!Number.isFinite(e.clientX))return;
  if(lastTouchClientX!==null)target=Math.max(18,Math.min(w-18,target+(e.clientX-lastTouchClientX)*TOUCH_GAIN));
  lastTouchClientX=e.clientX;
},{capture:true,passive:true});
controls.addEventListener('pointermove',e=>{if(mode==='iphone'||state!=='playing'||modalKind)return;if(dragging&&e.pointerId===activePointer)target=Math.max(18,Math.min(w-18,shipStart+e.clientX-dragStart))});
function releasePointer(e){if(e.pointerId===activePointer){activePointer=null;dragging=false;lastTouchClientX=null}}
controls.addEventListener('pointerup',releasePointer);controls.addEventListener('pointercancel',releasePointer);controls.addEventListener('lostpointercapture',releasePointer);
window.addEventListener('pointerup',releasePointer,{capture:true,passive:true});window.addEventListener('pointercancel',releasePointer,{capture:true,passive:true});
window.addEventListener('keydown',e=>{if(modalKind){if(e.key==='Escape'){e.preventDefault();closePanel()}else if(e.key==='Tab'){const buttons=[...$('flight-panel').querySelectorAll('button:not(:disabled)')];if(buttons.length){const i=buttons.indexOf(document.activeElement);if(i===-1||(!e.shiftKey&&i===buttons.length-1)||(e.shiftKey&&i===0)){e.preventDefault();buttons[e.shiftKey?buttons.length-1:0].focus()}}}return}if((state==='docking'||state==='launching')&&e.key==='Escape'){e.preventDefault();if(!e.repeat)skipDockTransition();return}if(e.key===' '&&state==='playing'){e.preventDefault();if(!e.repeat)activateSuper();return}if(e.key===' '&&e.target?.closest?.('button'))return;if(['ArrowLeft','ArrowRight',' ','Escape'].includes(e.key)){e.preventDefault();if((e.key===' '||e.key==='Escape')&&!e.repeat)pause();keys[e.key]=true}});window.addEventListener('keyup',e=>keys[e.key]=false);window.addEventListener('blur',()=>{if(state==='playing')pause()});document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='playing')pause();audioGate()});
function burst(px,py,color,n){if(reducedMotion)n=Math.min(n,5);else if(graphicsMode==='low'||qualityStep===2)n=Math.min(n,8);n=Math.min(n,Math.max(0,512-particles.length));for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=40+Math.random()*120;particles.push({x:px,y:py,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.6,color})}}
function update(dt){
if(state!=='playing')return;if(boss?.intro>0){boss.intro=Math.max(0,boss.intro-dt);if(!boss.intro){sfx('boost');notify('BREAK OUTER ENGINES TO SLOW '+boss.commander.toUpperCase())}return}
if(boss?.fall!=null){destroyFlagship(dt);return}if(inBonus()){tickWormhole(dt);return}
comboTime=Math.max(0,comboTime-dt);if(!comboTime)resetCombo();
time+=dt;updateEvents(dt);addFlightPoints(dt*5*scoreMultiplier(),dt*5);beamTime=Math.max(0,beamTime-dt);atomicPull=Math.max(0,atomicPull-dt);blastTime=Math.max(0,blastTime-dt);checkAtomic();
invuln=Math.max(0,invuln-dt);gunTime=Math.max(0,gunTime-dt);shieldTime=Math.max(0,shieldTime-dt);slowTime=Math.max(0,slowTime-dt);magnetTime=Math.max(0,magnetTime-dt);if(gunTime===0)gun='';
if(keys.ArrowLeft||keys.ArrowRight)lastMouseClientX=null;if(keys.ArrowLeft)target-=dt*Math.max(340,w*.85)*steeringFactor();if(keys.ArrowRight)target+=dt*Math.max(340,w*.85)*steeringFactor();target=Math.max(18,Math.min(w-18,target));x+=(target-x)*Math.min(1,dt*20*steeringFactor());
combatClock(dt);techTick(dt);superTick(dt);portalTick(dt);
const worldDt=dt*(empActive()?.4:slowTime>0?.48:1), threat=lateThreat(), baseSpeed=(95+Math.min((level-1)*18,flightMode==='survival'?250:135))*tuning().speed, speed=baseSpeed*threat.speed;spawn-=worldDt;starSpawn-=worldDt;pickupSpawn-=dt;sectorTick(dt,worldDt,speed);fleetTick(dt,speed);supportTick(dt,speed);lateAssault(worldDt,speed,threat);
if(!boss&&spawn<=0){spawn=Math.max(flightMode==='survival'?.22:.36,.85-(level-1)*.055)/Math.min(2.3,Math.max(1,w/500))*(eventKind==='meteor'?.56:1)*tuning().spawn*threat.spawn;const split=threat.r>0&&Math.random()<threat.split;objects.push({kind:'rock',x:split?30+Math.random()*(w-60):24+Math.random()*(w-48),y:split?-34:-30,r:split?26+Math.random()*3:13+Math.random()*9,speed:speed*(.85+Math.random()*.25),angle:Math.random()*7,fracture:split?(difficulty==='easy'?2:difficulty==='medium'?(Math.random()<.5?2:3):3):0,hp:split?2:1})}
if(starSpawn<=0){starSpawn=1.15/Math.min(1.6,Math.max(1,w/500))*(eventKind==='stars'?.34:1);objects.push({kind:'star',x:20+Math.random()*(w-40),y:-20,r:10,speed:baseSpeed*.85,angle:0})}
if(pickupSpawn<=0){const sequence=['pulse','shield','rapid','missile','slow','spread','laser','lightning','magnet','shield','five','slow','magnet','drone'];const type=sequence[pickupIndex++%sequence.length];pickupSpawn=tuning().pickup;objects.push({kind:'pickup',type,x:Math.max(24,Math.min(w-24,x+(Math.random()-.5)*w*.4)),y:-24,r:18,speed:Math.min(95,speed*.8),angle:0})}
if(eventKind==='invasion'&&!boss&&(invaderSpawn-=dt)<=0){invaderSpawn=2.1*tuning().spawn;objects.push({kind:'invader',x:35+Math.random()*(w-70),y:-25,r:14,speed:speed*.70,angle:0,fireAt:1.8})}
if(gun||boss&&boss.hp>0){fireTime-=dt;if(fireTime<=0){fire();fireTime=gunInterval()}}
updateBoss(worldDt);for(const e of enemyShots){e.age=(e.age||0)+worldDt;if(e.dead||e.age>30){e.dead=true;continue}e.prevX=e.x;e.prevY=e.y;if(!vortexActive()){e.x+=e.vx*worldDt;e.y+=e.vy*worldDt;}}
for(const b of bullets){b.age=(b.age||0)+dt;if(b.age>12){b.dead=true;continue}const bx=b.x,by=b.y;guideMissile(b,dt);b.x+=b.vx*dt;b.y+=b.vy*dt;if(interceptBullet(b,bx,by))continue;if(boss&&boss.hp>0){const pod=boss.engines.find(t=>t.hp>0&&Math.abs(b.x-boss.x-t.dx)<17+b.r&&Math.abs(b.y-boss.y)<23+b.r);if(pod){b.dead=true;disableEngine(pod,b.damage||1);continue}const turret=boss.turrets.find(t=>t.hp>0&&Math.abs(b.x-boss.x-t.dx)<14+b.r&&Math.abs(b.y-boss.y-6)<17+b.r);if(turret){b.dead=true;damageTurret(turret,b.damage||1);continue}if(Math.abs(b.x-boss.x)<48+b.r&&Math.abs(b.y-boss.y)<24+b.r){b.dead=true;bossDamage(b.damage||1);continue}}for(const o of objects){if((o.kind==='rock'||o.kind==='invader')&&!o.dead&&!(o.grace>0)&&Math.hypot(b.x-o.x,b.y-o.y)<o.r+b.r){b.dead=true;const core=o.variant==='gunship'&&Math.abs(b.x-o.x)<7;hitHostile(o,(b.damage||1)+(core?1:0));sfx('rock');break}}}bullets=bullets.filter(b=>!b.dead&&b.y>-30&&b.y<h+40&&b.x>-30&&b.x<w+30);
if(beamTime>0&&!fusion&&gun==='laser')interceptBeam(x,shipY()-23,7);
if(superTime>0&&superChoice.id==='quantum')interceptBeam(x,shipY()+8,30);
for(const e of enemyShots){if(e.dead)continue;if(gravityLeft>0&&Math.hypot(e.x-x,e.y-shipY())<e.r+57){interceptShot(e);impact(x,shipY(),'#89ffd0',60,true);continue}if(Math.hypot(e.x-x,e.y-shipY())<e.r+11){if(shieldTime>0||phoenixActive()){impact(x,shipY(),'#9cfaff',47,true);e.dead=true;burst(e.x,e.y,phoenixActive()?'#ffad63':'#7cdbff',6)}else if(ghostGuard()){e.dead=true}else if(invuln<=0){e.dead=true;lives--;if(lives>0)revengeBlast();impact(x,shipY(),'#ff7295',42,true);resetCombo();invuln=1.5;sfx('hit');burst(x,shipY(),'#ff7caa',16);if(lives<=0){end();return}}}}enemyShots=enemyShots.filter(e=>!e.dead&&e.y>-50&&e.y<h+30&&e.x>-30&&e.x<w+30);
for(const o of objects){if(o.dead)continue;if(!(vortexActive()&&hostile(o))){o.y+=o.speed*worldDt;if(o.fragment){o.x+=o.vx*worldDt;if(o.x<o.r||o.x>w-o.r){o.x=Math.max(o.r,Math.min(w-o.r,o.x));o.vx*=-1}}}if(o.grace>0)o.grace=Math.max(0,o.grace-worldDt);o.angle+=worldDt;if(o.kind==='invader'){
  if(!vortexActive()&&!arcadeMove(o,worldDt))o.x=Math.max(18,Math.min(w-18,o.x+Math.sin(o.angle*(o.variant==='phantom'?3.5:o.variant==='raider'?4:2.5))*worldDt*(o.variant==='raider'?125*(o.strafe||1):o.variant==='gunship'?27:o.variant==='phantom'?94:o.variant==='elite'?20:42)));
  if(!empActive())o.fireAt-=worldDt/(tuning().fire*threat.fire);
  if(!empActive()&&o.fireAt<=0&&o.y>50&&o.y<shipY()-110){const a=Math.atan2(x-o.x,shipY()-o.y);for(const spread of (o.variant==='gunship'?(difficulty==='hard'?[-.42,-.21,0,.21,.42]:[-.30,0,.30]):(o.variant==='elite'||o.variant==='miniboss')?[-.24,0,.24]:[0]))if(enemyShots.length<120)enemyShots.push({x:o.x,y:o.y+10,vx:Math.sin(a+spread)*125*tuning().shotSpeed*threat.speed,vy:Math.cos(a+spread)*125*tuning().shotSpeed*threat.speed,r:6});o.fireAt=o.variant==='gunship'?2.1:o.variant==='raider'?1.8:o.variant==='convoy'?Infinity:o.variant==='miniboss'?1.6:o.variant==='phantom'?2.6:o.variant==='elite'?2.2:3}
}if(o.kind==='star'&&magnetTime>0&&(atomicPull>0||gravityLeft>0||Math.hypot(o.x-x,o.y-shipY())<190)){o.x+=(x-o.x)*Math.min(1,dt*5);o.y+=(shipY()-o.y)*Math.min(1,dt*5)}
if(!(o.grace>0)&&Math.hypot(o.x-x,o.y-shipY())<o.r+(o.kind==='pickup'?18:11)){if(o.kind==='star'){o.dead=true;award('stars');sfx('star');burst(o.x,o.y,'#ffe49b',14)}else if(o.kind==='pickup'){o.dead=true;collect(o.type)}else if(o.kind==='portal'){if(enterWormhole(o))return}else if(shieldTime>0||phoenixActive()){impact(x,shipY(),'#9cfaff',47,true);hitHostile(o,99,true);burst(o.x,o.y,phoenixActive()?'#ffad63':'#7cdbff',6)}else if(!ghostGuard()&&invuln<=0){o.dead=true;lives--;if(lives>0)revengeBlast();impact(x,shipY(),'#ff7295',42,true);resetCombo();sfx('hit');invuln=1.5;burst(x,shipY(),'#ff7caa',22);if(lives===0){end();break}}}}
objects=objects.filter(o=>!o.dead&&o.y<h+40);
if(state==='playing'){
  // Save newly crossed unlock milestones even if the tab closes later.
  if(ships.some(sh=>sh.points>Math.max(best,profile.peak)&&score>=sh.points)){profile.peak=Math.floor(score);checkpoint();notify('NEW SHIP UNLOCKED · HANGAR')}
}
if(state==='playing'&&boss?.fall==null&&levelEarned()>=levelTarget()){if(level%5===0&&!bossDefeated){if(!boss){startBoss();hud()}}else if(flightMode==='survival'){advanceSurvival();return}else{finishLevel();return}}if((hudCountdown-=dt)<=0)hud();}
// Draw expensive glow effects once per sprite instead of for every sprite on every frame.
function drawSprite(key,size,px,py,paint,renderScale=SPRITE_SCALE){
  let sprite=spriteCache.get(key);
  if(!sprite&&typeof document.createElement==='function'){
    const surface=document.createElement('canvas');surface.width=surface.height=Math.ceil(size*renderScale);
    const sc=surface.getContext('2d');
    if(sc){sc.setTransform(renderScale,0,0,renderScale,surface.width/2,surface.height/2);paint(sc);
      if(spriteCache.size>=128)spriteCache.delete(spriteCache.keys().next().value);
      sprite=surface;spriteCache.set(key,sprite)}
  }
  if(sprite){ctx.drawImage(sprite,px-size/2,py-size/2,size,size);return}
  ctx.save();ctx.translate(px,py);paint(ctx);ctx.restore();
}
function drawPickupLabel(name,color,labelSize,worldX,py){
  const key=labelSize+':'+name;
  if(!labelWidths.has(key)){
    ctx.font='bold '+labelSize+'px sans-serif';
    labelWidths.set(key,ctx.measureText(name)?.width||name.length*labelSize*.6);
  }
  const width=labelWidths.get(key),px=Math.max(width/2+3-worldX,Math.min(w-width/2-3-worldX,0));
  drawSprite('label:'+key+':'+color,Math.ceil(Math.max(24,width+12)),px,py,c=>{
    c.font='bold '+labelSize+'px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.strokeStyle='#080b20';c.lineWidth=4;c.lineJoin='round';c.strokeText(name,0,0);c.fillStyle=color;c.fillText(name,0,0);
  });
}
// Gate geometry is shared by the collectible, transit and the bonus sky.
const gateStyles=[
 ['AURORA VEIL',166,211],['PRISM VAULT',268,186],['SOLAR BLOOM',24,48],
 ['FROST SPIRE',199,235],['EMBER RIFT',348,288],['JADE SPIRAL',141,82]
];
function gateFor(n,attempt){
 const seed=(n-1)*2+attempt-1,k=(n-1+(attempt-1)*3)%6;
 const [name,a,b]=gateStyles[k],drift=seed*7%23-11;
 const tone=(v,l)=>'hsl('+(v+drift)+' 98% '+l+'%)';
 return {name,k,seed,main:tone(a,66),edge:tone(b,76),tilt:seed*2.4,spin:(seed%3===1?-1:1)*(.58+(seed*13%17)/40),lobes:5+(seed*7%5)}
}
let transit=null;
function gatePath(g,r,t,detail=1){
 const m=g.lobes,N=g.k===1?6:g.k===3?m*2:detail?80:44;
 ctx.beginPath();
 for(let i=0;i<N;i++){
  const u=i/N*6.283185;
  let f=1;
  switch(g.k){
   case 0:f+=.09*Math.sin(u*3+t)+.055*Math.cos(5*u-2*t);break;
   case 2:f+=.16*Math.cos(u*m+t)+.04*Math.cos(u*m*2);break;
   case 3:f=i%2?.84:1.12;break;
   case 4:f+=.09*Math.sin(u*4+t)+.066*Math.sin(u*13-3*t)+.04*Math.cos(u*21+t);break;
   case 5:f+=.18*Math.cos(3*u+t);break;
  }
  ctx.lineTo(r*f*Math.cos(u),r*f*Math.sin(u))
 }
 ctx.closePath()
}
function gateMouth(g,r,clock){
 const t=reducedMotion?0:clock*g.spin;
 ctx.save();ctx.rotate(g.tilt+t*.55);ctx.scale(r/25,r/25);
 ctx.lineJoin='round';ctx.lineCap='round';
 bloom(ctx,0,0,38,g.main);lens(ctx,0,0,22,'#05091c');
 for(let j=0;j<6;j++){
  ctx.rotate(.29+.09*Math.cos(t+j));
  gatePath(g,24-j*3.1,t+j*.64);
  ctx.strokeStyle=j%2?g.edge:g.main;ctx.lineWidth=j===0?2:1.1;
  ctx.globalAlpha=1-j*.14;ctx.stroke()
 }
 ctx.globalAlpha=1;ctx.rotate(-t*1.9);
 for(let j=0;j<g.lobes;j++){
  ctx.rotate(2*Math.PI/g.lobes);
  const radius=24+2*Math.sin(j*7+t*3);
  arcStroke(0,0,radius,0,.23,'#f4ffff',1.2);
  lens(ctx,radius,0,1.3,g.edge)
 }
 lens(ctx,0,0,5,'#030419');bloom(ctx,0,0,4,g.edge);
 ctx.restore()
}
function startTransit(portal){
 transit={g:portal.gate||gateFor(level,1),sx:portal.x/w,sy:portal.y/h,stage:'in',elapsed:0,clock:0,duration:reducedMotion?.32:1.85};
 const banner=$('bonus-banner');
 banner.querySelector('strong').textContent=transit.g.name;
 banner.style.borderColor=transit.g.main;
 banner.querySelector('strong').style.color=transit.g.edge
}
function travelTick(dt){
 const a=transit;
 a.clock+=dt;
 if(a.stage==='bonus')return false;
 a.elapsed+=dt;
 if(a.elapsed>=a.duration){
  if(a.stage==='out'){leaveWormhole();transit=null}
  else{a.stage='bonus';a.elapsed=0;sfx('charged');hud()}
 }
 return true
}
function travelView(){
 const a=transit,g=a.g,entry=a.stage==='in',travel=a.stage!=='bonus';
 const smooth=p=>{p=Math.min(1,Math.max(0,p));return p*p*(3-2*p)};
 const p=smooth(a.elapsed/a.duration),q=entry?p:1-p;
 const t=reducedMotion?0:a.clock*g.spin;
 const farX=w*.5,farY=h*.32;
 const startX=entry?a.sx*w:x,startY=entry?a.sy*h:shipY();
 const dive=travel&&!reducedMotion?smooth(q/.67):1;
 const cx=startX+(farX-startX)*dive,cy=startY+(farY-startY)*dive;
 const mix=travel?smooth((q-.07)/.73):1;
 ctx.save();
 ctx.globalAlpha=mix;
 ctx.fillStyle='#05071a';ctx.fillRect(0,0,w,h);
 ctx.translate(cx,cy);
 const small=Math.min(w,h),span=Math.hypot(w,h)*.86;
 ctx.globalAlpha=mix*.29;bloom(ctx,0,0,small*.83,g.main);
 const count=graphicsMode==='low'||qualityStep>1?8:16;
 const scroll=reducedMotion?0:a.clock*.10+(travel?(entry?p:p-1)*.38:0);
 for(let j=0;j<count;j++){
  const z=(j/count+scroll)%1,r=14+span*z*z*z;
  ctx.save();ctx.rotate(g.tilt+t*.26+z*g.spin*3.7);
  gatePath(g,r,t+z*3,0);
  ctx.globalAlpha=mix*(travel?.59:.16)*Math.sin(z*Math.PI);
  ctx.strokeStyle=j%2?g.main:g.edge;ctx.lineWidth=.75+z*z*2;ctx.stroke();
  ctx.restore()
 }
 ctx.lineWidth=1;
 for(let j=0;j<count*5;j++){
  const z=(j*.618034+scroll*1.55)%1,u=j*17.32+t*.12;
  const d=span*z*z*z+12,tail=travel&&!reducedMotion?d*.16:1.5;
  const dx=Math.cos(u),dy=Math.sin(u);
  ctx.globalAlpha=mix*(travel?.76:.27)*Math.sin(z*Math.PI);
  ctx.strokeStyle=j%3?g.edge:'#fff';ctx.beginPath();ctx.moveTo(dx*d,dy*d);ctx.lineTo(dx*(d+tail),dy*(d+tail));ctx.stroke()
 }
 ctx.globalAlpha=mix*.48;bloom(ctx,0,0,39,g.edge);ctx.globalAlpha=mix;lens(ctx,0,0,14,'#040616');
 ctx.restore();
 if(travel&&!reducedMotion){
  ctx.save();ctx.translate(cx,cy);ctx.globalAlpha=1-smooth((q-.68)/.32);
  gateMouth(g,25+Math.min(74,small*.17)*Math.sin(q*Math.PI),a.clock);ctx.restore()
 }
 // A shallow bank, then perspective shrink as the ship crosses the throat.
 if(!travel||reducedMotion)return;
 const f=smooth((q-.045)/.49)*(1-smooth((q-.57)/.43)),scale=Math.max(.001,1-f);
 ctx.save();ctx.translate(x+(cx-x)*f,shipY()+(cy-shipY())*f);
 ctx.rotate(Math.sin(f*Math.PI)*.26*(cx>x?1:-1));ctx.scale(scale,scale);
 const col=flightCosmetics.paint==='stock'?(activeShip.theme?activeShip.color:gun?guns[gun].color:activeShip.color):paintOptions[flightCosmetics.paint][1];
 ctx.scale(1.2,1.2);drawEngine();fighter(ctx,activeShip,flightCosmetics,col,shipTier,gun);ctx.restore()
}
function allyBadge(ctx){
 ctx.save();
 ctx.fillStyle='#051824';ctx.strokeStyle='#72ffcd';ctx.lineWidth=1.15;
 ctx.beginPath();if(ctx.roundRect)ctx.roundRect(-18,-7,36,14,5);else ctx.rect(-18,-7,36,14);ctx.fill();ctx.stroke();
 ctx.fillStyle='#9affda';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('ALLY',0,.6);
 ctx.restore()
}
function friendlyShield(c){
 c.strokeStyle='#75ffca';c.lineWidth=1.65;c.lineJoin='round';
 c.beginPath();c.moveTo(0,-15);c.lineTo(14,-10);c.quadraticCurveTo(16,10,0,17);
 c.quadraticCurveTo(-16,10,-14,-10);c.closePath();c.stroke()
}
function drawSupportDrones(){
 for(const d of supportDrones){
  const c=supportTypes[d.type].color;
  ctx.save();ctx.translate(d.x,d.y);ctx.rotate(d.aim||0);
  drawSprite('pod:'+c,40,0,0,sc=>paintPod(sc,c));ctx.restore();
  ctx.save();ctx.translate(d.x,d.y);
  ctx.globalAlpha=d.flash>0?1:.84;drawSprite('ally-shield',40,0,0,friendlyShield);
  ctx.globalAlpha=1;
  const dy=d.y<34?27:-25;
  drawSprite('ally-id',40,Math.min(w-20,Math.max(20,d.x))-d.x,dy,allyBadge);
  ctx.restore()
 }
}

function drawWingmen(){const pos=wingPositions();for(let i=0;i<pos.length;i++){const p=pos[i];ctx.save();ctx.translate(p.x,p.y);ctx.scale(.58,.58);drawSprite('wingman-hull',88,0,0,c=>fighter(c,ships[1],cleanCosmetics(),'#a6ffe7'));facet(ctx,'#95faff',[-4,15],[0,32],[4,15]);ctx.restore()}}
function drawCosmeticAura(){paintAura(ctx,flightCosmetics,time,false)}
function paintAura(ctx,flightCosmetics,time,preview){const type=flightCosmetics.aura;if(type==='none'||(!preview&&(reducedMotion||graphicsMode==='low'||qualityStep===2)))return;ctx.save();ctx.strokeStyle=auraOptions[type][1];ctx.fillStyle=auraOptions[type][1];ctx.globalAlpha=.45;ctx.lineWidth=1.5;const a=time*1.8;if(type==='halo'){ctx.beginPath();ctx.arc(0,0,38+Math.sin(a)*2,0,Math.PI*2);ctx.stroke()}else if(type==='orbit'){for(const sign of [-1,1]){ctx.beginPath();ctx.ellipse(0,0,38,15,sign*a,0,Math.PI*2);ctx.stroke()}}else if(type==='grid'){ctx.beginPath();for(let i=0;i<=6;i++){const r=i*Math.PI/3+a*.3;ctx.lineTo(Math.cos(r)*39,Math.sin(r)*39)}ctx.stroke()}else if(type==='spark'){for(let i=0;i<6;i++){const r=a+i*Math.PI/3;ctx.fillRect(Math.cos(r)*38-2,Math.sin(r)*30-2,4,4)}}else if(type==='crown'){for(let i=0;i<8;i++){const r=a+i*Math.PI/4;ctx.beginPath();ctx.moveTo(Math.cos(r-.12)*29,Math.sin(r-.12)*29);ctx.lineTo(Math.cos(r)*44,Math.sin(r)*44);ctx.lineTo(Math.cos(r+.12)*29,Math.sin(r+.12)*29);ctx.stroke()}}else if(type==='radar'){ctx.beginPath();ctx.arc(0,0,39,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,39,a,a+.7);ctx.closePath();ctx.globalAlpha=.19;ctx.fill()}else if(type==='diamond'){ctx.rotate(a*.35);for(const r of [29,41]){ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r,0);ctx.lineTo(0,r);ctx.lineTo(-r,0);ctx.closePath();ctx.stroke()}}else if(type==='eclipse'){ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,39,a,a+Math.PI*1.45);ctx.stroke();ctx.globalAlpha=.15;ctx.beginPath();ctx.arc(0,0,43,0,Math.PI*2);ctx.stroke()}else{ctx.beginPath();ctx.arc(0,0,39,0,Math.PI*2);ctx.stroke();for(let i=0;i<8;i++){const r=a+i*Math.PI/4;ctx.save();ctx.translate(Math.cos(r)*39,Math.sin(r)*39);ctx.rotate(r);ctx.strokeRect(-3,-3,6,6);ctx.restore()}}ctx.restore()}
// V3.0. Deterministic visual layers never consume combat randomness.
function cinemaDetail(){
 if(reducedMotion||graphicsMode==='low'||qualityStep===2)return 0;
 return qualityStep===1||graphicsMode==='standard'?1:graphicsMode==='ultra'?3:2
}
let weatherMap;
function makeWeather(){
 if(weatherMap)return;
 const surface=document.createElement('canvas');surface.width=512;surface.height=256;
 const c=surface.getContext('2d'),im=c.createImageData(512,256);
 let seed=991;const field=new Float32Array(65536);
 for(let i=0;i<field.length;i++){seed=seed*16807%2147483647;field[i]=seed/2147483647}
 function noise(a,b){
  const j=Math.floor(a),k=Math.floor(b),f=a-j,g=b-k,l=j&255,m=(j+1)&255,u=(k&255)*256,v=((k+1)&255)*256;
  return (1-g)*(field[u+l]*(1-f)+field[u+m]*f)+g*(field[v+l]*(1-f)+field[v+m]*f)
 }
 for(let j=0;j<256;j++)for(let i=0;i<512;i++){
  const a=i/512*Math.PI*2,b=j*.07,q=Math.sin(a)*4,z=Math.cos(a)*4;
  const swirl=noise(q+b,z+b)*2.3+noise(q*3,z*2+b*3)*.7;
  const band=b*3+swirl;
  const cloud=noise(q*4+z,band*2)*.46+noise(q*11,band*5)*.32+noise(q*39,band*15)*.22;
  const k=(j*512+i)*4;
  im.data[k]=im.data[k+1]=im.data[k+2]=255;im.data[k+3]=Math.max(0,cloud-.34)*350+25*(1+Math.sin(band*2))
 }
 c.putImageData(im,0,0);weatherMap=surface
}
if(window.requestIdleCallback)window.requestIdleCallback(makeWeather);else setTimeout(makeWeather,550);
let globeFrame,globeStamp='';
// Coordinates in the 400 x 225 master composition. Match the arena's cover crop.
const systems=[
 [275,83,58,'#48daff','#52ffd3'],[128,112,46,'#c389ff','#f594ff'],
 [258,143,74,'#ff943d','#ffce63'],[157,60,59,'#68bfff','#9fffee'],
 [230,99,37,'#ff547b','#ff8261'],[142,119,56,'#65f7cd','#9dff83']
];
function orbitalScene(t,detail,idx,sys){
 const [cx,cy,r,light,air]=sys.art?systems[idx]:[0,0,1,...sys.colors],fit=Math.max(w/400,h/225);
 const side=idx%2?1:-1,gas=sys.art?idx===2||idx===5:sys.banded;
 const radius=Math.min(w,h)*(.115+r*.00125),phase=2.05+t*(.22+idx*.009);
 ctx.save();
 if(sys.art){
  const img=sys.backdrop;
  if(!img?.naturalWidth){ctx.restore();return}
  // Feather the edges once so the original artwork can float in a wider sky.
  if(!sys.softArt){
   const art=document.createElement('canvas');art.width=800;art.height=450;
   const c=art.getContext('2d');c.drawImage(img,0,0,800,450);
   c.globalCompositeOperation='destination-in';
   for(const g of [c.createLinearGradient(0,0,800,0),c.createLinearGradient(0,0,0,450)]){
    for(const [f,col] of [[0,'transparent'],[.14,'black'],[.86,'black'],[1,'transparent']])g.addColorStop(f,col);
    c.fillStyle=g;c.fillRect(0,0,800,450)
   }
   sys.softArt=art
  }
  ctx.translate(w*(.5-side*.255),h*(.18+.21*cy/225));
  const k=radius/r;
  ctx.drawImage(sys.softArt,-cx*k,-cy*k,400*k,225*k);
  ctx.scale(-side*radius/100,radius/100)
 }else drawSystem(sys,side);
 ctx.save();
 ctx.beginPath();ctx.arc(0,0,99,0,Math.PI*2);ctx.clip();
 // Surface lights rotate with longitude and compress at the limb.
 if(!gas){
  for(let i=0;i<(detail?39:18);i++){
   const a=(i*2.4+t*.22)%6.283185;
   if(a>Math.PI)continue;
   const y=10+48*Math.sin(i*4.47+.6*Math.cos(i*5))+13*Math.cos(i*9.34);
   const x=Math.cos(a)*Math.sqrt(9801-y*y);
   const power=Math.sin(a)*Math.min(1,Math.max(0,(x+y+55)/60));
   if(power<.05)continue;
   ctx.globalAlpha=.46*power;
   bloom(ctx,x,y,5,i%3?'#ff9957':light);
   ctx.globalAlpha=.89*power;ctx.fillStyle=i%3?'#ffe5aa':'#a9faff';
   for(let j=0;j<7;j++)ctx.fillRect(x+Math.sin(i+j*11)*j*.92,y+Math.cos(j*23+i)*j*.55,j?1:1.7,j?.84:1.6)
  }
 }else{
  for(let j=0;j<12;j++){
   const y=11*j-68,span=Math.sqrt(10000-y*y),a=t*(.38+.06*Math.cos(j))+j*2.9;
   ctx.globalAlpha=.16*Math.max(0,Math.sin(a));
   ctx.save();ctx.translate(span*Math.cos(a),y);ctx.scale(1,.11);bloom(ctx,0,0,28+9*Math.sin(j),light);ctx.restore()
  }
 }
 // A curtain of polar light follows the curvature of the upper hemisphere.
 ctx.rotate(gas?-.14:-.37);
 ctx.globalCompositeOperation='lighter';
 const curtain=ctx.createLinearGradient(0,-99,0,-48);
 curtain.addColorStop(0,'transparent');curtain.addColorStop(.6,air);curtain.addColorStop(1,light);
 ctx.strokeStyle=curtain;ctx.lineWidth=detail?2.1:4.1;
 ctx.beginPath();
 for(let x=-78;x<=78;x+=detail?2:4){
  const y=-56-.004*x*x+5*Math.sin(x*.076+t*1.42)+2*Math.cos(x*.17-t*2);
  const height=10+6*Math.sin(x*.23+t*2)+4*Math.cos(x*.64-t);
  ctx.globalAlpha=.15+.08*Math.sin(x*.13+t*2);
  for(let j=0;j<3;j++){ctx.beginPath();ctx.moveTo(x+j,y-j*height/3);ctx.lineTo(x+j+1,y-(j+1)*height/3);ctx.stroke();ctx.globalAlpha*=.46}
 }
 ctx.globalAlpha=.4;ctx.lineWidth=1.2;ctx.beginPath();
 for(let x=-78;x<=78;x+=2)ctx.lineTo(x,-56-.004*x*x+5*Math.sin(x*.076+t*1.42)+2*Math.cos(x*.17-t*2));
 ctx.stroke();
 ctx.restore();
 // A tilted orbit with occultation on the far side and a shadow during transit.
 ctx.rotate(.24);
 const depth=Math.sin(phase),mx=147*Math.cos(phase),my=40*depth,mr=15+3*depth;
 if(depth<0){
  ctx.beginPath();ctx.rect(-180,-180,360,360);ctx.arc(0,0,100,0,Math.PI*2);ctx.clip('evenodd')
 }else{
  ctx.save();ctx.beginPath();ctx.arc(0,0,100,0,Math.PI*2);ctx.clip();
  ctx.globalAlpha=.81;bloom(ctx,mx+17,my+10,mr*1.44,'#010414');ctx.restore()
 }
 ctx.translate(mx,my);ctx.scale(mr/20,mr/20);
 bloom(ctx,0,0,27,light+'50');
 const shade=ctx.createRadialGradient(-14,-12,1,-14,-12,33);
 for(const [k,col] of [[0,'#e4f6ff'],[.24,light],[.54,'#354466'],[.73,'#141d35'],[1,'#070e1e']])shade.addColorStop(k,col);
 lens(ctx,0,0,20,shade);ctx.clip();
 ctx.globalAlpha=.18;
 for(let i=0;i<18;i++){
  const y=Math.sin(i*8.6)*18,a=i*2.4+t*.33;
  if(Math.sin(a)<0)continue;
  const x=Math.cos(a)*Math.sqrt(400-y*y),s=1+(i%4)*.64;
  lens(ctx,x+.55,y+.45,s,light,.8);lens(ctx,x,y,s,'#0c152b',.8)
 }
 ctx.restore()
}
function world(t,detail,idx,sys,n,clock){
 if(!weatherMap)return;
 const r=Math.min(w,h)*.55*[.145,.198,.122,.18,.135,.155][idx];
 const color=sys.colors?sys.colors[1]:['#69bfff','#ce89ff','#ffae69','#83eeff','#ff7389','#75ecc1'][idx];
 const px=w*[.22,.77,.18,.67,.3,.75][idx]+Math.sin(t*.095)*r*.23,py=h*(.19+.085*(idx%3))+.2*r*Math.sin(t*.16);
 const stamp=n+':'+detail+':'+(Math.floor(t*[3,8,12,20][detail]));
 if(!globeFrame){
  globeFrame=document.createElement('canvas');globeFrame.width=760;globeFrame.height=440
 }
 if(stamp!==globeStamp){
  globeStamp=stamp;
  const c=globeFrame.getContext('2d');c.clearRect(0,0,760,440);c.save();
  c.translate(380,220);c.scale(2,2);paintWorld(c,t,detail,idx,color);c.restore()
 }
 eclipseLight(clock,n,px,py,r,false);ctx.save();ctx.translate(px,py);ctx.rotate(idx%2?.31:-.34);
 ctx.drawImage(globeFrame,-1.9*r,-1.1*r,3.8*r,2.2*r);ctx.restore();eclipseLight(clock,n,px,py,r,true)
}
function paintWorld(ctx,t,detail,idx,color){
 ctx.save();
 ctx.globalAlpha=.68;
 bloom(ctx,0,0,109,color+'73');
 function rings(front){
  for(let i=0;i<22;i++){
   if(i===7||i===16||i===17)continue;
   const rad=126+i*3;
   ctx.beginPath();ctx.ellipse(0,0,rad,rad*.245,0,front?0:Math.PI,front?Math.PI:Math.PI*2);
   ctx.strokeStyle=i%4?color+'70':'#e7faff95';ctx.lineWidth=i%4?2.8:1.3;ctx.stroke()
  }
 }
 const ringed=idx%2===0;
 if(ringed)rings(false);
 ctx.save();ctx.globalAlpha=1;lens(ctx,0,0,100,'#10162b');ctx.clip();
 ctx.globalAlpha=.71;ctx.fillStyle=color;ctx.fillRect(-100,-100,200,200);
 // Horizontal strips use the sphere's latitude and surface velocity.
 const step=detail>1?4:8;
 for(let j=-100;j<100;j+=step){
  const y=(j+step/2)/100,span=100*Math.sqrt(1-y*y),v=(Math.asin(y)/Math.PI+.5)*250;
  const u=(t*(24+3*Math.sin(v*.2))+idx*66)%512;
  const len=Math.min(256,512-u),dx=span*len/128;
  ctx.drawImage(weatherMap,u,v,len,4,-span,j,dx,step+.7);
  if(len<256)ctx.drawImage(weatherMap,0,v,256-len,4,dx-span,j,span*2-dx,step+.7)
 }
 ctx.globalAlpha=1;
 const night=ctx.createRadialGradient(-75,-62,1,-75,-62,168);
 for(const [n,c] of [[0,'#eafaff55'],[.22,'#09122c40'],[.52,'#071326c9'],[.76,'#060b1bf8'],[1,'#040817']])night.addColorStop(n,c);
 lens(ctx,0,0,100,night);
 const rim=ctx.createRadialGradient(0,0,84,0,0,100);rim.addColorStop(0,'transparent');rim.addColorStop(.85,color+'24');rim.addColorStop(1,color+'9c');lens(ctx,0,0,100,rim);
 ctx.restore();ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(0,0,100,3.1,5.1);ctx.stroke();
 if(ringed)rings(true);
 ctx.restore()
}
// Behind the playable layer. Use sector time so pause freezes the whole fleet.
function fleetBackdrop(clock,n,detail){
 const cycle=(clock+(n-1)*7%13)%52,small=Math.min(w,h);
 const limit=reducedMotion?.22:detail?.43:.32;
 ctx.save();
 if(n%2===0){ctx.translate(w,0);ctx.scale(-1,1)}
 if(cycle<14){
  const t=cycle/14,drift=reducedMotion?.18:1;
  ctx.globalAlpha=limit*Math.min(1,t*6,(1-t)*6);
  const craft=(team,j)=>{
   const u=.34+.32*((t-.5)*drift+.5)-j*.045;
   const y=h*(.12+j*.018+.022*Math.sin(6*t+j*.84+team*2)+team*.045);
   return [w*(team?1-u:u),y]
  };
  for(let team=0;team<2;team++){
   const col=team?'#ffa670':'#76dfff';
   for(let j=0;j<(detail>1?3:2);j++){
    const [a,b]=craft(team,j),[dx,dy]=craft(1-team,(j+1)%3);
    const p=(clock*.51+j*.389+team*.53)%1;
    lens(ctx,a,b,Math.min(1.45,small/360),col);
    if(j>=2)continue;
    if(p<.7){
     const f=p/.7,g=Math.max(0,f-.083);
     ctx.strokeStyle=col;ctx.lineWidth=.7;ctx.beginPath();
     ctx.moveTo(a+(dx-a)*g,b+(dy-b)*g);ctx.lineTo(a+(dx-a)*f,b+(dy-b)*f);ctx.stroke()
    }else{
     const v=(p-.7)/.3;
     bloom(ctx,dx,dy,1+Math.sin(v*Math.PI)*Math.min(6,small*.012),col);
     
    }
   }
  }
 }
 if(cycle>=14&&cycle<30){
  const p=(cycle-14)/16,size=Math.min(w*.22,h*.29);
  ctx.globalAlpha=limit*Math.min(1,p*6,(1-p)*6);
  ctx.translate(w*.5+(p-.5)*(w+size*1.24)*(reducedMotion?.42:1),h*(.21-p*.10));
  ctx.rotate(-.18);ctx.scale(size/500,size/500);
  // Armoured broadside, twin launch decks and recessed engine bells.
  const metal=alloy(ctx,0,-61,0,60,'#728aa3','#2e4665','#111e36','#030b19');
  for(const s of [-1,1]){
   ctx.save();ctx.scale(1,s);
   facet(ctx,'#060e1c',[-215,14],[-250,60],[-142,70],[80,28],[157,7]);
   facet(ctx,metal,[-190,15],[-237,55],[-157,64],[63,28],[100,10]);
   facet(ctx,'#132437',[-172,33],[-210,51],[-125,51],[21,28]);
   facet(ctx,'#5b8097',[-240,54],[-165,61],[-12,36],[-165,65]);
   for(let j=0;j<16;j++){ctx.fillStyle=j%4?'#82cce4':'#f1c991';ctx.fillRect(-185+j*9,48-j*.85,4,1.5)}
   ctx.restore()
  }
  for(let j=-2;j<=2;j++){
   const y=j*15,x=-211-Math.abs(j)*7;
   facet(ctx,alloy(ctx,x,y,x-120,y,'#71d9ff','transparent'),[x,y-5],[x-120,y],[x,y+5]);
   ctx.fillStyle='#233d57';ctx.fillRect(x-2,y-6,40,12);
   bloom(ctx,x,y,18+2*Math.sin(clock*6+j),'#4accff');lens(ctx,x,y,2.5,'#d5fbff',2)
  }
  facet(ctx,metal,[-211,-31],[-116,-46],[112,-23],[250,-4],[243,9],[80,25],[-167,37],[-211,24]);
  facet(ctx,'#142339',[-201,0],[245,-3],[119,13],[-177,22]);
  facet(ctx,'#52738c',[-176,-35],[-118,-46],[112,-23],[240,-5],[-110,-39]);
  for(let j=0;j<21;j++){
   const x=-193+j*19,y=27-Math.abs(j-4)*1.3;
   ctx.fillStyle=j%3?'#2d4259':'#405c72';ctx.fillRect(x,-y,16,y*.75);
   ctx.fillStyle=j%4?'#96cdec':'#fbd69c';ctx.fillRect(x,3,11,1.4)
  }
  facet(ctx,metal,[-125,-20],[-102,-48],[-37,-42],[70,-9],[-92,0]);
  ctx.fillStyle='#0d182e';ctx.fillRect(-114,-56,67,16);
  ctx.fillStyle='#a1edff';ctx.fillRect(-109,-52,56,3);
  for(const x of [-105,-91,-87,-63])ctx.fillRect(x,-68,1,15);
  bloom(ctx,-105,-68,5+3*Math.sin(clock*3),'#ff775e')
 }
 ctx.restore()
}
// The little world crosses its sun. Only the sky dims.
function eclipseLight(seconds,n,px,py,r,front){
 const z=((seconds+((n-1)*7%13))%104-34)/6;
 if(Math.abs(z)>=1)return;
 const fade=Math.min(1,(1-Math.abs(z))*4),u=2.2*z**3+.57*z;
 ctx.save();ctx.globalAlpha*=fade;
 if(!front){
  ctx.fillStyle='rgba(2,4,19,'+(.48*(1-z*z))+')';ctx.fillRect(0,0,w,h);
  ctx.translate(px+r*u,py+r*u*.28);
  bloom(ctx,0,0,r*2.25,'#ffa257ac');
  for(let i=0;i<38;i++){
   ctx.rotate(2.4);
   const l=r*(1.22+.42*Math.sin(i*33+seconds*.71)**2);
   facet(ctx,alloy(ctx,r*.94,0,l,0,'#ffce8269','transparent'),[r*.85,-r*.09],[l,0],[r*.85,r*.09])
  }
  lens(ctx,0,0,r*1.017,'#ffdc9a')
 }else{
  ctx.globalAlpha*=Math.max(0,1-Math.abs(u)*1.35);
  lens(ctx,px,py,r,'#040818');
  ctx.strokeStyle='#ffdcad';ctx.lineWidth=1.3;ctx.stroke();
  bloom(ctx,px+r*Math.cos(3.42+u*3),py+r*Math.sin(3.42+u*3),r*.32,'#fff1bd')
 }
 ctx.restore()
}
function deepSpace(t,detail,n=level,clock=time){
 const idx=(n-1)%6,sys=systemAt(n);
 ctx.save();
 ctx.fillStyle='#050916';ctx.fillRect(0,0,w,h);
 orbitalScene(t*.67,detail,idx,sys);
 world(t,detail,idx,sys,n,clock);
 ctx.fillStyle='rgba(4,7,19,.42)';ctx.fillRect(0,0,w,h);
 ctx.restore();
 fleetBackdrop(clock,n,detail);
 if(!detail)return;
 ctx.save();
 // Heat lightning behind the distant patrol. Local glow only.
 const phase=(t+12)%23;
 if(detail>1&&phase<2.4){
  ctx.globalAlpha=.10*Math.sin(phase*1.31)**2;
  const a=w*.69,b=h*.24;bloom(ctx,a,b,Math.min(w,h)*.45,theme().accent);
  ctx.strokeStyle='#b5eaff';ctx.lineWidth=1;ctx.beginPath();
  for(let i=0;i<25;i++)ctx.lineTo(a+i*3-39,b+i*3-38+Math.sin(i*51)*6+Math.cos(i*5)*7);ctx.stroke()
 }
 const q=((t+1)%34)/8;
 if(q<1){
  const a=w*(1.15-1.42*q),b=h*(.05+.39*q);
  ctx.globalAlpha=.24;ctx.strokeStyle=alloy(ctx,a,b,a+32,b-12,'#bdfaff','transparent');ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(a+32,b-12);ctx.stroke();bloom(ctx,a,b,3,'#bffaff')
 }

 ctx.restore()
}
function paintBlast(c){
 const g=c.createRadialGradient(0,0,0,0,0,46);
 for(const [n,col] of [[0,'#ffffee'],[.16,'#fff6b5'],[.35,'#ffbe3c'],[.51,'#ff6520cd'],[.72,'#f5261048'],[1,'#ed271000']])g.addColorStop(n,col);
 lens(c,0,0,46,g)
}
function detonation(a,u,px,py){
 const detail=cinemaDetail(),power=Math.min(67,a.r),heavy=power>=36;
 function fire(x0,y0,rad,opacity){
  if(rad<1||opacity<=0)return;
  ctx.save();ctx.translate(x0,y0);ctx.scale(rad/46,rad/46);ctx.globalAlpha=opacity;drawSprite('flare-v3',96,0,0,paintBlast,1);ctx.restore()
 }
 fire(px,py,power*(.33+u*1.25),Math.max(0,1-u*1.55));
 if(heavy){
  // Detached armor carries a short ember trail as it tumbles away.
  const dir=px%2>1?1:-1;
  for(let i=4;i>=0;i--){
   const v=Math.max(0,u-i*.035);
   fire(px+dir*power*v,py+power*(1.3*v*v-.6*v),10-i,.67*(1-u))
  }
  ctx.save();ctx.translate(px+dir*power*u,py+power*(1.3*u*u-.6*u));ctx.rotate(u*11);
  ctx.globalAlpha=1-u*u;facet(ctx,'#ffbd60',[-8,-4],[8,-2],[3,6],[-4,4]);facet(ctx,'#253143',[-7,-3],[7,-1],[2,5],[-4,3]);ctx.restore()
 }
 const count=detail===3?12:detail===2?8:4;
 for(let j=0;j<count;j++){
  const ang=j*2.4+px,dist=power*(1-(1-u)**2)*(.62+.55*Math.sin(j*17)**2);
  const a0=px+Math.cos(ang)*dist,b0=py+Math.sin(ang)*dist+u*u*17;
  if(j%2===0&&detail>1)fire(a0,b0,5+power*.25,Math.max(0,.84-u));
  if(heavy&&j%3===0&&u>.31&&detail>1)fire(a0,b0,Math.min(20,(u-.31)*130),Math.min(1,(1-u)*1.6));
  ctx.save();ctx.translate(a0,b0);ctx.rotate(ang+u*8);ctx.globalAlpha=1-u*u;
  facet(ctx,'#ff9639',[-3,-4],[3,-2],[2,5],[-2,3]);facet(ctx,'#4f2a32',[-2,-2],[3,-2],[1,3]);ctx.restore()
 }
}
function thrusters(){
 if(!fullFX()||flightCosmetics.trail==='none')return;
 const t=time,side=Math.sign(bank),power=Math.min(1,Math.abs(bank)*4);
 ctx.save();
 for(const sign of [-1,1]){
  const a=sign*7.5,jet=trailOptions[flightCosmetics.trail][1]||activeShip.color;
  const len=17+power*9+Math.sin(t*32+sign)*2.4+Math.sin(t*61)*1.7;
  bloom(ctx,a,18,11,jet+'c0');
  const shift=Math.sin(t*29)*1.4-bank*6;
  facet(ctx,alloy(ctx,a,16,a,16+len,'white',jet,'transparent'),[a-3,16],[a+shift-2,23],[a+shift,16+len],[a+shift+2,23],[a+3,16]);
  if(cinemaDetail()>1)for(let j=0;j<4;j++){
   const k=(t*3+j*.25)%1;ctx.globalAlpha=(1-k)*.36;ctx.strokeStyle=jet;
   ctx.lineWidth=.7;ctx.beginPath();ctx.ellipse(a+shift*k,20+k*len,3+k*2,1.3,0,0,Math.PI);ctx.stroke()
  }
  ctx.globalAlpha=1
 }
 if(power>.04){
  const a=-side*18;ctx.globalAlpha=power;
  facet(ctx,alloy(ctx,a,6,a-side*16,10,'#fff','#51e1ff','transparent'),[a,4],[a-side*(12+power*7),10],[a,9]);bloom(ctx,a,6,7,'#7eefff')
 }
 ctx.restore()
}

function starField(dt,t){
 const detail=cinemaDetail(),warp=detail>1&&shock.length>0;
 ctx.fillStyle=t.star;
 for(const s of (detail?stars:lowStars)){
  if(state==='playing'&&!reducedMotion)s.y=(s.y+dt*s.v*(s.s>1.45?.104:s.s>.9?.051:.017))%1;
  let a=s.x*w,b=s.y*h;
  if(warp)for(let i=shock.length-1;i>=Math.max(0,shock.length-5);i--){
   const q=shock[i],dx=a-q.px,dy=b-q.py;
   if(q.shield||Math.abs(dx)>q.r+14||Math.abs(dy)>q.r+14)continue;
   const d=Math.sqrt(dx*dx+dy*dy)||1,delta=d-q.r*(1-(1-q.age/.65)**3);
   const k=Math.max(0,1-Math.abs(delta)/14)*7/d;
   a+=dx*k;b+=dy*k
  }
  if(detail>1&&flightCosmetics.trail!=='none'&&b>shipY()+18&&Math.abs(a-x)<25)a+=Math.sin(time*38+b*.4)*3;
  ctx.globalAlpha=.25+s.v*.4;ctx.fillRect(a,b,s.s,s.s)
 }
 ctx.globalAlpha=1
}

function drawEngine(){
 thrusters();
 if(!reducedMotion&&graphicsMode!=='low'&&qualityStep!==2)paintJets(ctx,flightCosmetics,activeShip,shipTier,bank,time)
}
function paintJets(ctx,flightCosmetics,activeShip,shipTier,bank,time){
  if(flightCosmetics.trail==='none')return;
  const len=12+Math.abs(bank)*25+Math.sin(time*24)*4;ctx.save();
  for(const off of (shipTier>=2||flightCosmetics.engines==='quad'?[-13,-7,7,13]:[-7,7])){
    ctx.fillStyle=flightCosmetics.trail==='prism'?['#66eaff','#ff79cf','#ffe096'][Math.floor(time*3+off+30)%3]:trailOptions[flightCosmetics.trail][1]||hullPaint(activeShip);const t=flightCosmetics.trail;if(t==='comet'){ctx.globalAlpha=.65;ctx.beginPath();ctx.moveTo(off-5,17);ctx.lineTo(off,17+len*2.6);ctx.lineTo(off+5,17);ctx.fill();continue}if(t==='pulse'){ctx.strokeStyle=ctx.fillStyle;ctx.globalAlpha=.65;for(let i=0;i<3;i++){const d=8+i*8+(time*20)%8;ctx.strokeRect(off-4+i,17+d,8-i*2,3)}continue}if(t==='frost'){ctx.globalAlpha=.38;for(let i=0;i<4;i++){const d=i*6+(time*16)%6;ctx.fillRect(off-3+(i%2)*3,18+d,4,4)}continue}if(t==='twin'){ctx.globalAlpha=.85;ctx.fillRect(off-3,17,2,len+14);ctx.fillRect(off+1,17,2,len+14);continue}if(t==='crimson'){ctx.globalAlpha=.8;ctx.beginPath();ctx.moveTo(off-4,17);ctx.lineTo(off,17+len*1.8);ctx.lineTo(off+4,17);ctx.fill();continue}const flame=ctx.fillStyle;facet(ctx,alloy(ctx,0,16,0,44,'#f9ffff',flame,'transparent'),[off-4,16],[off,25+len*1.4],[off+4,16]);
    ctx.globalAlpha=.55;ctx.fillRect(off-2,17,4,len+5);
    ctx.globalAlpha=.95;ctx.fillStyle='#e9fbff';ctx.fillRect(off-1,17,2,len*.65);
  }ctx.restore();
}
function paintSpecial(c,v,r,hp){const color=v==='ice'?'#a2ebff':v==='volatile'?'#ffb46e':'#e9b4ff';paintRock(c,r,color);c.fillStyle=color;c.strokeStyle=color;c.lineWidth=2;
 if(v==='ice'){c.beginPath();c.moveTo(-r*.65,-r*.25);c.lineTo(-r*.12,-r*.72);c.lineTo(r*.63,-r*.2);c.lineTo(r*.16,r*.62);c.closePath();c.stroke();if(hp===1){c.beginPath();c.moveTo(-r*.2,-r*.75);c.lineTo(r*.1,0);c.lineTo(-r*.4,r*.6);c.stroke()}}
 else if(v==='volatile'){c.beginPath();c.arc(0,0,6,0,7);c.fill();for(let i=0;i<4;i++){c.rotate(Math.PI/2);c.fillRect(-2,8,4,Math.max(4,r-10))}}
 else{c.beginPath();c.ellipse(0,0,r*.7,r*.35,-.25,0,7);c.stroke()}
}
function arcStroke(a,b,r,start,len,color,width){
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(a,b,r,start,start+len);ctx.stroke()
}
function burnTrail(a,b,size,t){
 ctx.save();ctx.translate(a,b);ctx.scale(size,size);
 const v=reducedMotion?t*.32:t;
 for(let i=0;i<7;i++){
  const q=(v*1.35+i/7)%1;
  ctx.globalAlpha=.58*(1-q);lens(ctx,Math.sin(v*6+i)*q*5,q*26,2+q*5,'#495063')
 }
 ctx.globalAlpha=.9;bloom(ctx,0,0,9,'#ff671e');
 facet(ctx,'#ffbb64',[-2,0],[0,7+3*Math.sin(v*24)],[2,0]);
 for(let i=0;i<3;i++){const q=(i*.34+v*2)%1;lens(ctx,Math.sin(i*5)*q*11,q*20,1-q,'#ffdc86')}
 ctx.restore()
}
function hullWear(){
 if(inBonus()||lives>=maxLives())return;
 for(const sign of lives<=1?[-1,1]:[-1]){
  facet(ctx,'#301d29',[sign*16,3],[sign*9,7],[sign*13,14],[sign*17,8]);
  burnTrail(sign*13,9,lives<=1?.88:.59,time+(sign+1)*.23)
 }
}
function arsenal(){
 const id=superChoice.id,age=superChoice.duration-superTime,t=age*(reducedMotion?.32:1);
 ctx.save();ctx.translate(x,shipY());
 ctx.globalAlpha=Math.min(1,age*6,superTime*4);
 if(id==='quantum'){
  for(const side of [-1,1]){
   ctx.strokeStyle='#b9ffff';ctx.lineWidth=1.6;ctx.beginPath();
   for(let i=0;i<78;i++){const y=-i*shipY()/77;ctx.lineTo(side*(23+7*Math.sin(t*12+y*.06)),y)}ctx.stroke();
   for(let i=0;i<6;i++){const v=(t*1.6+i/6)%1;lens(ctx,side*25,-shipY()*v,2,'#ffffff',3)}
  }
  bloom(ctx,0,-28,35,'#98faff')
 }else if(id==='emp'){
  for(let j=0;j<3;j++){
   const p=(age*.72+j/3)%1,r=25+p*Math.hypot(w,h)*.67;
   ctx.save();ctx.globalAlpha*=.72*(1-p);
   ctx.strokeStyle='#b8a1ff';ctx.lineWidth=2;ctx.beginPath();
   for(let i=0;i<=120;i++){
    const a=i*Math.PI/60,d=r+5*Math.sin(37*a+t*8)+3*Math.cos(a*13-t*12);
    ctx.lineTo(d*Math.cos(a),d*Math.sin(a))
   }
   ctx.stroke();arcStroke(0,0,r+8,0,6.29,'#a1ebff85',1);ctx.restore()
  }
 }else if(id==='armada'){
  for(const off of [-54,-27,0,27,54]){
   const a=Math.max(14,Math.min(w-14,x+off))-x,b=-29-Math.abs(off)*.32+3*Math.sin(t*5+off);
   ctx.save();ctx.translate(a,b);ctx.rotate(off*.003);
   bloom(ctx,0,2,17,'#79ff7970');
   for(const s of [-1,1]){
    facet(ctx,'#94ffb0',[s*3,-6],[s*10,6],[s*4,4],[0,0]);
    facet(ctx,'#3a7382',[s*4,-3],[s*7,4],[s*3,3]);
   }
   lens(ctx,0,0,4,'#132e46',2);lens(ctx,0,-2,2,'#cfffa9',1.7);
   facet(ctx,'#a7ff5a',[-2,6],[0,14+4*Math.sin(t*16)],[2,6]);
   if(superFireClock>.31)bloom(ctx,0,-9,9,'#e7ffad');ctx.scale(.77,.77);drawSprite('ally-shield',40,0,0,friendlyShield);
   ctx.restore()
  }
 }else if(id==='phoenix'){
  for(const s of [-1,1]){
   ctx.save();ctx.scale(s,1);
   for(let i=0;i<9;i++){
    const y=-22+i*5,tip=94-i*6,lift=12*Math.sin(t*4-.19*i)-48+i*10;
    facet(ctx,alloy(ctx,22,y,tip,lift,'#ffea93','#ff812dcc','#ff365900'),[22,y],[54-i*2,y-6],[tip,lift],[tip-17,lift+12],[28,y+9])
   }
   ctx.restore()
  }
  for(let j=0;j<6;j++)arcStroke(0,0,40,t*2+j*1.047,.89,'#ffd592',3)
 }else if(id==='vortex'){
  const q=vortexCenter();ctx.translate(q.x-x,q.y-shipY());ctx.rotate(-.31);ctx.scale(1,.56);
  for(let i=0;i<15;i++){
   const p=(t*.82+i*.237)%1;
   arcStroke(0,0,35+(1-p)*vortexRadius()*1.22,i*3+p*5,.16+p*.71,'#fff5c96b',1.2)
  }
 }
 ctx.restore()
}
function breach(b){
 if(b.intro<=0)return;
 const p=1-b.intro/b.entryLength,s=Math.sin(p*Math.PI),c=b.type.color;
 ctx.save();ctx.translate(b.x,b.y);ctx.scale(1,.5);
 bloom(ctx,0,0,185*s+.1,c+'88');
 for(let i=0;i<12;i++)arcStroke(0,0,1+156*s,i*Math.PI/6+p,.43,c,2);
 ctx.restore();
 ctx.save();ctx.globalAlpha=Math.min(1,s*4);ctx.textAlign='center';
 const y=Math.min(h*.64,b.y+113);
 ctx.fillStyle=alloy(ctx,0,y,w,y,'transparent','#080d22f7','#080d22f7','transparent');
 ctx.fillRect(0,y-31,w,63);ctx.fillStyle=c;ctx.font='bold 13px monospace';
 ctx.fillText('TITAN  /  '+campaignAt(level).faction.name.toUpperCase(),w/2,y-10,w*.94);
 ctx.fillStyle='#f1f7ff';ctx.font='900 23px monospace';ctx.fillText(b.commander.toUpperCase(),w/2,y+17,w*.9);
 ctx.restore();
 const k=reducedMotion?.8+.2*p:.18+.82*(1-(1-p)**3);
 ctx.translate(b.x,b.y-(reducedMotion?0:65*(1-p)**2));ctx.scale(k,k);ctx.translate(-b.x,-b.y)
}
function titanSystems(b,c){
 for(const e of b.engines){
  if(!e.hp)burnTrail(e.dx,0,1.42,b.t+(e.dx>0?.4:0));
  else{
   bloom(ctx,e.dx,15,14+3*Math.cos(b.t*6),c);
   if(e.hp===1)burnTrail(e.dx-6,8,.64,b.t)
  }
 }
 for(let j=0;j<6;j++)arcStroke(0,0,25,b.t*(b.phase*.51)+j*1.047,.66,b.phase===3?'#ff973e':c,2);
 if(b.warning){
  const v=Math.max(0,1-b.attack/.95);
  bloom(ctx,0,0,14+32*v,'#ffac36');
  arcStroke(0,0,32,-1.57,6.28*v,'#fff2a8',3)
 }
 if(b.phase>1)for(const s of [-1,1]){
  ctx.strokeStyle='#ff904e';ctx.lineWidth=1.4;ctx.beginPath();
  ctx.moveTo(22*s,-14);ctx.lineTo(31*s,-24);ctx.lineTo(40*s,-21);ctx.lineTo(46*s,-29);ctx.stroke();
  if(b.phase===3)burnTrail(36*s,-18,.86,b.t)
 }
}
function titanRupture(b){
 const t=b.fall;if(t==null)return;
 ctx.save();ctx.translate(b.x,b.y+22*t);
 const q=Math.max(0,(t-.46)/1.1);
 ctx.globalAlpha=Math.max(0,1-q*q);
 for(let i=0;i<22;i++){
  const a=i*2.4,d=(reducedMotion?38:75+i%7*20)*q;
  ctx.save();ctx.translate(Math.cos(a)*(d+30),Math.sin(a)*d*.68+q*q*44);ctx.rotate(a+t*(i%5-2));
  if(q>0){facet(ctx,i%3?'#62758a':'#ad633d',[-10,1],[2,-5],[9,3],[-3,4]);ctx.fillStyle='#ffb06a';ctx.fillRect(-5,1,8,1)}
  ctx.restore()
 }
 if(t>.62){
  const p=Math.min(1,(t-.62)/.93);
  ctx.globalAlpha*=Math.sin(p*Math.PI);
  bloom(ctx,0,0,130,'#ff7c2e');bloom(ctx,0,0,65,'#ffe6ac');
  ctx.scale(1,.39);arcStroke(0,0,15+p*Math.min(w*.78,440),0,6.29,'#ffda9c',4)
 }
 ctx.restore()
}
let bayTime=0,bayPaint=0;
function deckCrew(X,deck,near,fly,land,out){
 const t=bayTime*(reducedMotion?.4:1);
 ctx.save();ctx.globalAlpha=fly;
 for(const side of [-1,1]){
  ctx.save();ctx.translate(X+near*side*(.78-.24*land),deck+near*.24);ctx.scale(near/170,near/170);
  // Powered cargo tugs with amber beacons.
  ctx.translate(8*Math.cos(t*2+side),0);
  lens(ctx,0,2,22,'#040a17',.22);
  ctx.fillStyle='#b47b3f';ctx.fillRect(-15,-10,30,10);
  ctx.fillStyle='#e4b361';ctx.fillRect(-15,-11,30,3);
  ctx.fillStyle='#527087';ctx.fillRect(-6,-19,13,8);
  for(const s of [-1,1])lens(ctx,10*s,0,4,'#060e1c');
  bloom(ctx,0,-20,6+2*Math.sin(t*5),'#ffd578');ctx.restore();
  // Deck marshals wave the craft in and guide it clear.
  for(let j=0;j<2;j++){
   const a=X+side*near*(.91-.14*j-.16*land),b=deck+near*(.36+j*.09);
   ctx.save();ctx.translate(a,b);ctx.scale(near/160,near/160);
   lens(ctx,0,0,10,'#090e20',.27);
   for(const s of [-1,1]){
    ctx.fillStyle='#050f21';ctx.fillRect(3*s-2,-12,4,13);
    const y=-19-7*Math.sin(t*4+j);
    ctx.strokeStyle='#728da1';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(9*s,y);ctx.stroke();
    ctx.strokeStyle=out?'#93ffdf':'#ffd67b';ctx.beginPath();ctx.moveTo(9*s,y);ctx.lineTo(12*s,y-6);ctx.stroke()
   }
   ctx.fillStyle=j?'#f19c50':'#55cde7';ctx.fillRect(-5,-19,10,10);
   lens(ctx,0,-23,5,'#dae9f2');ctx.fillStyle='#13304a';ctx.fillRect(-4,-24,8,3);ctx.restore()
  }
  const a=X+side*near*(.58+.17*Math.sin(t*1.8+side)),b=deck-near*(.47+.1*Math.sin(t*3));
  ctx.save();ctx.translate(a,b);
  facet(ctx,'#72faff2a',[-3,0],[3,0],[25,near*.43],[-13,near*.43]);
  lens(ctx,0,0,13,'#638aa7',.5);lens(ctx,0,-3,7,'#17263d',.6);
  bloom(ctx,0,2,9,'#5eefff');ctx.restore()
 }
 ctx.restore()
}
function slipstream(q,X,U){
 const v=Math.sin(Math.PI*q)**2;
 ctx.save();ctx.globalAlpha=v;ctx.fillStyle='#050725';ctx.fillRect(0,0,w,h);
 ctx.translate(X,h*.28);
 const r=Math.hypot(w,h);
 bloom(ctx,0,0,U*.56,'#5531bd');bloom(ctx,0,0,U*.24,'#86edff');
 const count=cinemaDetail()>1?124:56;
 for(let i=0;i<count;i++){
  const a=i*1.719+q*(reducedMotion?0:.24),p=(i*.618+q*(reducedMotion?.35:1.6))%1;
  const d=U*.04+p**3*r,m=d+2+p*p*U*.38;
  const dx=Math.cos(a),dy=Math.sin(a);
  facet(ctx,['#88efffcc','#9755fa99','#f9faffbb'][i%3],[dx*d,dy*d],[dx*m-dy*p*3,dy*m+dx*p*3],[dx*m+dy*p*3,dy*m-dx*p*3])
 }
 ctx.scale(1,.78);
 for(let i=0;i<6;i++){
  const f=(q*(reducedMotion?.24:1)+i/6)%1;
  arcStroke(0,0,U*.06+f**3*r,0,6.29,'#bbdfff48',2+f*4)
 }
 ctx.restore()
}
function drawSuper(){
  if((superTime<=0&&vortexFlash<=0)||inBonus())return;ctx.save();
  if(superChoice.id==='quantum'){
    railBeam(30,'#69e8ff');
  }else if(superChoice.id==='vortex'){
    const center=vortexCenter(),r=vortexRadius();ctx.translate(center.x,center.y);
    if(vortexFlash>0){ctx.globalAlpha=vortexFlash/.45;ctx.strokeStyle='#ead5ff';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,vortexWaveRadius(center)*(1-vortexFlash/.45)+10,0,Math.PI*2);ctx.stroke()}
    else singularity(r);
  }
  ctx.restore();if(superTime>0)arsenal()
}
function draw(dt){ctx.clearRect(0,0,w,h);const t=theme();
if(!inBonus()||transit.stage!=='bonus'){deepSpace(reducedMotion?time*.28:time,cinemaDetail());starField(dt,t)}
if(inBonus()){
 travelView();
 if(transit.stage!=='bonus'&&!reducedMotion)return
}else{
if(state==='playing'&&!reducedMotion&&graphicsMode!=='low'&&qualityStep<2){
  ctx.save();ctx.strokeStyle=t.star;ctx.globalAlpha=.14;ctx.lineWidth=1;ctx.beginPath();
  for(let i=0;i<12;i++){const st=stars[i],px=st.x*w,py=st.y*h;ctx.moveTo(px,py);ctx.lineTo(px,Math.min(h,py+5+st.v*10))}ctx.stroke();ctx.restore();
}
if(sectorWarp>0&&!reducedMotion){ctx.save();ctx.strokeStyle=t.accent;ctx.globalAlpha=sectorWarp*.16;ctx.lineWidth=1.4;ctx.beginPath();for(const st of stars){const sx=st.x*w,sy=st.y*h,dx=sx-w/2,dy=sy-h/2;ctx.moveTo(sx,sy);ctx.lineTo(sx+dx*.16*sectorWarp,sy+dy*.16*sectorWarp)}ctx.stroke();ctx.restore()}
if(sectorIndex()===4&&gravityPulse>4.5&&!boss){const cx=w*(.5+.18*Math.sin(time*.7));ctx.save();ctx.strokeStyle='#f9aaff36';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(cx,h*.4,Math.min(w*.17,140),Math.min(h*.3,115),.5,0,7);ctx.stroke();ctx.restore()}
if(superChoice.id==='vortex')drawSuper();
techArt();tacticalLines()}for(const o of objects){ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.angle);ctx.lineWidth=1.5;if(o.kind==='pickup'){ctx.rotate(-o.angle);const p=guns[o.type]||boosts[o.type];
drawSprite('pickup:'+o.type,80,0,0,c=>paintPickup(c,p));
const labelSize=w>=650?14:12;const mix=fusionFor(o.type);drawPickupLabel(mix?'✦ '+fusionNames[mix]:p.name,mix?'#ffeb85':p.color,labelSize,o.x,31)}else if(o.kind==='portal'){ctx.rotate(-o.angle);const g=o.gate||gateFor(level,1);gateMouth(g,25,time);drawPickupLabel('WORMHOLE',g.edge,12,o.x,38)}else if(o.kind==='star'){drawSprite('star:'+Math.round(o.r),80,0,0,c=>paintStar(c,Math.round(o.r)))}else if(o.kind==='invader'){ctx.rotate(-o.angle);const v=o.variant||'scout';drawSprite('invader:'+v,86,0,0,c=>paintInvader(c,v));if(v==='diver'&&o.divePhase===1){ctx.strokeStyle='#ffe5a0';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,23,0,Math.PI*2);ctx.stroke()}if(o.hp>1||o.maxHp){ctx.fillStyle='#1b2236';ctx.fillRect(-18,-25,36,4);ctx.fillStyle=o.variant==='miniboss'?'#ff6e85':o.variant==='convoy'?'#ffbf78':'#d0ff94';ctx.fillRect(-18,-25,36*Math.min(1,o.hp/(o.maxHp||3)),4)}}else{const r=Math.round(o.r);if(o.fracture){drawSprite('fracture:'+r+':'+o.hp,96,0,0,c=>{paintRock(c,r,'#ffbd85');c.strokeStyle=o.hp===1?'#fff0bd':'#ffbd85';c.lineWidth=2;c.beginPath();c.moveTo(-r*.3,-r*.85);c.lineTo(r*.12,-r*.22);c.lineTo(-r*.18,r*.12);c.lineTo(r*.42,r*.8);c.stroke()})}else if(o.fragment){if(fullFX()){ctx.globalAlpha=.64;bloom(ctx,0,0,r*1.95,'#ff6424');ctx.globalAlpha=1}drawSprite('fragment:'+r,48,0,0,c=>paintRock(c,r,'#ffca8e'))}else if(o.variant){drawSprite('special:'+o.variant+':'+r+':'+(o.hp||0),96,0,0,c=>paintSpecial(c,o.variant,r,o.hp))}else drawSprite('rock:'+t.rock+':'+r,96,0,0,c=>paintRock(c,r,t.rock))}ctx.restore()}
if(!inBonus()&&blastTime>0){ctx.save();ctx.globalAlpha=blastTime*.65;ctx.strokeStyle='#ffe87b';ctx.lineWidth=4;ctx.beginPath();ctx.arc(x,shipY(),reducedMotion?80:(1-blastTime)*Math.hypot(w,h),0,Math.PI*2);ctx.stroke();ctx.restore()}
if(!inBonus()){drawBoss();if(boss?.fall!=null)titanRupture(boss);if(superChoice.id!=='vortex')drawSuper();flightFX()}
if(fullFX()&&!inBonus()){
 ctx.save();let budget=[0,3,6,9][cinemaDetail()];
 for(let j=shock.length-1;j>=0&&budget>0;j--){const a=shock[j];if(!a.shield&&a.age<.65){detonation(a,a.age/.65,a.px,a.py);budget--}}
 ctx.restore()
}
if(!inBonus()&&beamTime>0&&!fusion&&gun==='laser')railBeam(12,'#ff477a');
if(!inBonus()&&beamTime>0&&(fusion==='storm'||fusion==='fan'||(!fusion&&gun==='lightning'))){ctx.save();ctx.beginPath();for(const [ax,ay,bx,by] of lightningLinks){ctx.moveTo(ax,ay);if(fusion!=='fan')ctx.lineTo((ax+bx)/2+9,(ay+by)/2);ctx.lineTo(bx,by)}ctx.globalAlpha=.20;ctx.strokeStyle=fusion==='fan'?'#da72ff':'#8ed5ff';ctx.lineWidth=8;ctx.stroke();ctx.globalAlpha=1;ctx.strokeStyle=fusion==='fan'?'#ffd2ff':'#b5e8ff';ctx.lineWidth=2.5;ctx.stroke();ctx.restore()}
for(const e of enemyShots){if(e.dead)continue;drawSprite('hostile-shot:'+e.r,48,e.x,e.y,c=>{const r=e.r;bloom(c,0,0,14,'#ff285c');c.strokeStyle='#470c23';c.lineWidth=2;lens(c,0,0,r*1.12,HOSTILE_SHOT_COLOR);c.stroke();lens(c,-.5,-.5,r*.51,'#ffe6ef')})}
for(const b of bullets){ctx.save();ctx.translate(b.x,b.y);ctx.rotate(Math.atan2(b.vx,-b.vy));drawSprite('bolt:'+b.color+':'+b.r+':'+!!b.homing,48,0,0,c=>plasma(c,b));ctx.restore()}
for(const p of particles){if(state==='playing'||state==='over'){p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt}ctx.globalAlpha=Math.max(0,p.life/.6);if(!fullFX()){ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,3,3);continue}ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-p.vx*.042,p.y-p.vy*.042);ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.stroke()}particles=particles.filter(p=>p.life>0);ctx.globalAlpha=1;
if(state!=='ready'&&!inBonus()){drawWingmen();drawSupportDrones()}
if(state!=='ready'){ctx.save();ctx.translate(x,shipY());if(!inBonus()){ctx.rotate(bank);ctx.scale(1-Math.abs(bank)*.48,1)}ctx.scale(1.2,1.2);drawCosmeticAura();drawEngine();if(shieldTime>0)drawSprite('shieldGlass',72,0,0,fieldGlass);if(magnetTime>0){ctx.strokeStyle='#ffb2df66';ctx.beginPath();ctx.arc(0,0,41,0,Math.PI*2);ctx.stroke()}if(invuln>0){ctx.strokeStyle='#ffe49b';ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(0,0,shieldTime>0?35:33,0,Math.PI*2);ctx.stroke()}ctx.globalAlpha=1;const hullColor=flightCosmetics.paint==='stock'?(activeShip.theme?activeShip.color:gun?guns[gun].color:activeShip.color):paintOptions[flightCosmetics.paint][1];if(tech.phase>0)ctx.globalAlpha=.48;
 if(transformLeft>0){
  const q=1-transformLeft/(shipTier===3?1.8:1.15),p=q*q*(3-2*q);
  ctx.save();ctx.globalAlpha=Math.sin(q*Math.PI);
  const col=shipTier===3?'#ffcf69':'#80eeff';
  bloom(ctx,0,0,52,col);
  for(let i=0;i<8;i++)arcStroke(0,0,30+p*(shipTier===3?52:18),q*3+i*.785,.49,col,2);
  ctx.restore();fighter(ctx,activeShip,flightCosmetics,hullColor,shipTier,gun,p)
 }else drawSprite(['fighter',activeShip.id,hullColor,flightCosmetics.pattern,flightCosmetics.cockpit,hullKey,shipTier,gun].join(':'),76,0,0,c=>fighter(c,activeShip,flightCosmetics,hullColor,shipTier,gun),3);
  ctx.globalAlpha=1;hullWear();if(gun==='drone'&&!inBonus())for(const dx of [-34,34]){drawSprite('pod:green',40,dx,0,c=>paintPod(c,'#c4ffa0'));drawSprite('ally-shield',40,dx,0,friendlyShield)}
  ctx.restore();}
if(toastTime>0&&state==='playing'){toastTime-=dt;if(toastTime<=0)$('toast').textContent=''} }
// Carrier Command. Coordinates are lateral, vertical and forward.
// Project each hull face from the moving camera and paint far to near.
function flagshipModel(cx,cy,size,yaw,pitch,roll,gear,thrust,escort=false){
 const id=escort?'interceptor':activeShip.id,cos=flightCosmetics,
 color=escort?'#9dffe7':hullPaint(activeShip),glass=escort?'#6debff':cockpitOptions[cos.cockpit][1],
 jet=escort?'#80efff':trailOptions[cos.trail][1]||'#81eaff',faces=[],
 sy=Math.sin(yaw),cyaw=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch),sr=Math.sin(roll),cr=Math.cos(roll);
 function proj([a,b,z]){
  const u=a*cr-b*sr,v=a*sr+b*cr,X=u*cyaw-z*sy,D=u*sy+z*cyaw,Z=D*cp-v*sp,F=size/(1+Z*.0028);
  return [cx+X*F,cy-(v*cp+D*sp)*F,Z]
 }
 function face(col,...vertices){const p=vertices.map(proj);faces.push([p.reduce((s,q)=>s+q[2],0)/p.length,p,col])}
 function prism(nodes,y,d,top,side='#35455c'){
  const front=nodes.map(([u,z])=>[u,y,z]),back=nodes.map(([u,z])=>[u,y-d,z]);
  front.forEach((p,i)=>{const j=(i+1)%nodes.length;face(side,p,front[j],back[j],back[i])});face(top,...front)
 }
 const pattern=shipPixels[id],n=ships.findIndex(a=>a.id===id),span=(!escort&&({blade:64,fold:39,double:57,swept:61})[cos.wings])||42+pattern.filter(r=>r.startsWith('1')).length*3,sweep=(!escort&&({blade:-23,fold:-7,double:16,swept:35})[cos.wings])||12+(n%5)*4;
 const tier=escort?0:shipTier,trim=escort?'#c7ffef':patternOptions[cos.pattern][1],steel='#879bb4';
 for(const s of [-1,1]){
  const wing=(points,y,d,col)=>prism(points.map(([a,z])=>[a*s,z]),y,d,col);
  wing([[6,21],[span,-sweep],[span,-sweep-10],[9,-24]],1,4,s===1?'#647993':'#9caec0');
  wing([[11,15],[span-2,-sweep],[span-2,-sweep-5],[13,-5]],1.5,.7,color);
  wing([[21,-6],[span-6,-sweep-4],[21,-17]],1.8,.6,trim);
  wing([[span-4,-sweep+7],[span,-sweep+10],[span+1,-sweep-11],[span-4,-sweep-12]],3,5,'#d4e9f6');
  if(tier>0||gun)wing([[24,17],[26,17],[28,-21],[22,-21]],4,5,'#32445d');
  if(!escort){
   if(cos.wings==='double'||tier===3)wing([[9,28],[span-5,26],[span-7,15],[10,9]],2,4,color);
   if(cos.cannon!=='stock'){const len=cos.cannon==='rail'?45:30;wing([[25,len],[29,len],[30,-12],[24,-12]],6,4,steel);wing([[25,len],[29,len],[29,len-7],[25,len-7]],7,1,cos.cannon==='plasma'?'#86fcff':'#ffcd8e')}
   if(cos.armor!=='stock')wing([[18,9],[34,-4],[31,-16],[18,-11]],7,3,fittings.armor[cos.armor][1])
  }
  wing([[7,11],[16,16],[21,2],[20,-32],[8,-32]],6,11,steel);
  wing([[9,7],[16,10],[18,0],[17,-26],[10,-26]],6.4,1,color);
  for(let j=0;j<4;j++)wing([[11,-8-j*4],[17,-8-j*4],[17,-10-j*4],[11,-10-j*4]],7,1,'#1a2539');
  face(color,[s*10,5,-27],[s*16,20,-34],[s*17,20,-23],[s*12,5,-7]);
  face('#dcf7ff',[s*16,20,-34],[s*17,20,-23],[s*16,17,-21],[s*15,17,-32]);
  if(tier>=2||(!escort&&cos.engines==='quad'))wing([[29,-9],[34,-13],[34,-31],[29,-31]],5,8,tier===3?'#ffc770':steel);
  if(gear>0){const t=-4-gear*13;face('#afc3d1',[s*12,-3,-13],[s*15,-3,-13],[s*19,t,-12],[s*16,t,-12]);wing([[14,-7],[21,-7],[21,-19],[14,-19]],t+2,3,'#516883')}
 }
 prism([[-9,-29],[-10,9],[0,54+n%4*3],[10,9],[9,-29]],5,11,'#b1c6d7');
 for(const s of [-1,1]){
  face(s<0?'#eff6fc':steel,[0,5,54],[s*10,5,8],[0,12,1]);
  face(color,[0,12,1],[s*10,5,8],[s*9,5,-29],[0,8,-29]);
  face(s===1?'#164563':glass,[0,7,30],[s*6,8,6],[s*5,10,-6],[0,16,4]);
  face('#183149',[0,16,4],[s*5,10,-6],[0,10,-10]);
 }
 if(gear>.02)prism([[-2,26],[2,26],[2,17],[-2,17]],-3,gear*14,'#8ca0b8');
 ctx.save();ctx.lineWidth=Math.max(.4,size*.48);ctx.strokeStyle='#101d3288';ctx.lineJoin='round';
 for(const [,points,col] of faces.sort((a,b)=>b[0]-a[0])){ctx.beginPath();for(const q of points)ctx.lineTo(q[0],q[1]);ctx.closePath();ctx.fillStyle=col;ctx.fill();ctx.stroke()}
 if(pitch<1.48)for(const s of [-1,1]){
  const [a,b]=proj([s*14,0,-33]),[tx,ty]=proj([s*14,0,-35-50*thrust]);
  ctx.fillStyle='#071429';ctx.beginPath();ctx.ellipse(a,b,6*size,5*size,0,0,7);ctx.fill();
  if(thrust>.02&&(escort||cos.trail!=='none')){
   ctx.shadowColor=jet;ctx.shadowBlur=fullFX()?10:0;ctx.fillStyle=jet;ctx.beginPath();ctx.moveTo(a-5*size,b);ctx.lineTo(tx,ty);ctx.lineTo(a+5*size,b);ctx.fill();
   ctx.fillStyle='#e8ffff';ctx.beginPath();ctx.arc(a,b,4*size,0,7);ctx.fill();ctx.shadowBlur=0;
  }
 }
 ctx.restore()
}
function handoffShip(a,b,alpha,scale){
 ctx.save();ctx.translate(a,b);ctx.scale(scale,scale);ctx.globalAlpha=alpha;
 const color=flightCosmetics.paint==='stock'&&!activeShip.theme&&gun?guns[gun].color:hullPaint(activeShip);
 drawSprite(['fighter',activeShip.id,color,flightCosmetics.pattern,flightCosmetics.cockpit,hullKey,shipTier,gun].join(':'),76,0,0,c=>fighter(c,activeShip,flightCosmetics,color,shipTier,gun),3);
 if(shieldTime>0)drawSprite('shieldGlass',72,0,0,fieldGlass);
 ctx.restore()
}
function drawDockScene(){
 const out=state==='launching',still=state==='intermission',p=still?1:dockElapsed/dockDuration,
 ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)},calm=reducedMotion,
 t=out?1-p:p,X=w/2,Y=h*.41,U=Math.min(w,h*1.26),accent=theme().accent;
 ctx.save();ctx.clearRect(0,0,w,h);
 function poly(col,...q){ctx.fillStyle=col;ctx.beginPath();for(const [a,b] of q)ctx.lineTo(a,b);ctx.closePath();ctx.fill()}
 function line(col,d,...q){ctx.strokeStyle=col;ctx.lineWidth=d;ctx.beginPath();for(const [a,b] of q)ctx.lineTo(a,b);ctx.stroke()}
 function glow(a,b,r,c){const g=ctx.createRadialGradient(a,b,0,a,b,r);g.addColorStop(0,c);g.addColorStop(1,c.slice(0,7)+'00');ctx.fillStyle=g;ctx.fillRect(a-r,b-r,r*2,r*2)}
 if(t<.38){
  ctx.save();ctx.globalAlpha=ease((.38-t)/.15);
  const scene=out?level+1:level;deepSpace(out?0:calm?time*.28:time,cinemaDetail(),scene,out?0:time);starField(0,systemAt(scene));ctx.restore()
 }
 if(out&&t<.38){
  const q=1-t/.38,run=ease(q/.72),join=ease((q-.52)/.48),
  a=X+(calm?0:U*.09*Math.sin(q*5)*(1-join)),b=h*(.72-.44*run)*(1-join)+shipY()*join;
  // Chase camera clears the carrier lip. The runway drops away below.
  const lip=h*(.49+run*.62);
  poly('#1c344e',[0,lip],[w,lip],[w,h+U],[0,h+U]);
  line(accent,3,[0,lip],[w,lip]);
  for(const sign of [-1,1])for(let i=0;i<9;i++){
    const y=lip+i*U*.09;
    line('#54748f',2,[0,y],[w,y]);glow(X+sign*(U*.19+i*12),y,12,accent)
  }
  if(!calm)for(let i=0;i<68;i++){
   const d=(q*1.6+i*.618)%1,u=Math.cos(i*97)*w*.68,v=Math.sin(i*97)*h;
   line('#c6ecff88',1,[X+d*u,h*.22+d*v],[X+d*u*(1+.16*run),h*.22+d*v*(1+.16*run)])
  }
  slipstream(q,X,U);
  const size=U*(.0044-.003*run)*(1-join)+.53*join;
  ctx.save();ctx.globalAlpha=1-join;
  wingmen.forEach((g,i)=>flagshipModel(a+U*[-.32,.32,0][i],b+U*(i===2?.28:.16),size*.42,0,.5,0,0,.85,true));
  flagshipModel(a,b,size,calm?0:.26*Math.sin(q*6),.37+.47*run+.57*join,calm?0:-.45*Math.sin(q*7),0,1.15);
  ctx.restore();
  if(join>0)handoffShip(a,b,join,1.2+.55*(1-join));
 }else if(t<.38){
  const enter=ease(t/.155),approach=ease(t/.43),f=U*(.005+.019*approach**3);
  ctx.save();ctx.globalAlpha=ease(t/.10);
  ctx.save();ctx.translate(X+U*.13*(1-approach),Y);ctx.rotate((1-approach)*-.17);ctx.scale(f,f);
  for(const s of [-1,1]){
   ctx.save();ctx.scale(s,1);
   poly('#2e475f',[0,-29],[36,-28],[96,-5],[111,18],[66,28],[0,20]);
   poly('#101b30',[0,-14],[68,-8],[105,9],[72,26],[0,19]);
   poly('#738ca0',[22,-25],[50,-21],[96,-6],[66,-9],[31,-13]);
   for(let i=0;i<8;i++){
    const a=35+i*7;ctx.fillStyle=i%2?'#42536a':'#233349';ctx.fillRect(a,-5+i,6,17);
    ctx.fillStyle=accent;ctx.fillRect(a+1,i,4,1);ctx.fillStyle='#ffc88a';ctx.fillRect(a+2,7+i,3,.7)
   }
   for(const a of [44,65,86]){glow(a,13,14,'#39afff');glow(a,13,6,'#eaffff')}
   ctx.restore()
  }
  ctx.fillStyle='#0a1321';ctx.fillRect(-33,-14,66,32);ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.strokeRect(-33,-14,66,32);
  for(const s of [-1,1]){const q=32*(1-ease((t-.08)/.24));ctx.fillStyle='#526a82';ctx.fillRect(s<0?-32:32-q,-13,q,30)}
  ctx.fillStyle='white';ctx.textAlign='center';ctx.font='bold 6px monospace';ctx.fillText('CV  •  07',0,-18);ctx.restore();
  ctx.restore();
  const a=dockOrigin*w*(1-enter)+(X-U*.12*(1-approach))*enter,
  b=shipY()*(1-enter)+h*(.75-.34*approach)*enter;
  const blend=ease((t-.045)/.1);
  if(blend<1)handoffShip(a,b,1-blend,1.2+enter*.7);
  ctx.save();ctx.globalAlpha=blend;
  wingmen.forEach((g,i)=>flagshipModel(a+U*[-.32,.32,0][i],b+U*(i===2?.16:.06),U*.0014,.15,.5,0,0,.65,true));
  flagshipModel(a,b,.54*(1-enter)+enter*U*(.0033-.002*approach),calm?0:-.24*(1-approach),1.45-.95*enter,calm?0:.34*Math.sin(t*12),0,1);
  ctx.restore();
 }else{
  const fly=ease((t-.38)/.32),land=ease((t-.67)/.18),grip=ease((t-.84)/.12),near=U*(.25+.13*fly),deck=h*.74,
  vx=X+near*.34*fly,vy=h*.29,door=near*.42;
  const P=(u,z)=>[vx+(u*near+X-vx)*z,vy+(deck-vy)*z];
  ctx.fillStyle='#060f1d';ctx.fillRect(0,0,w,h);
  const bg=ctx.createLinearGradient(0,vy,0,h);bg.addColorStop(0,'#39536d');bg.addColorStop(.55,'#182d44');bg.addColorStop(1,'#071021');
  ctx.fillStyle=bg;ctx.fillRect(0,vy,w,h-vy);
  ctx.fillStyle='#192d43';ctx.fillRect(vx-door,vy-door*.66,door*2,door*.75);
  ctx.fillStyle='#030815';ctx.fillRect(vx-door*(1-grip),vy-door*.62,door*2*(1-grip),door*.69);
  for(const s of [-1,1]){
   const rail=vx+s*door;
   line('#91d8ea',2,[rail,vy-door*.65],[rail,vy+door*.1]);
   for(let j=0;j<5;j++)glow(rail,vy-door*(.54-j*.12),5,'#ffbc5b');
   poly('#0c192a',P(s*1.3,.26),P(s*1.3,2),[s<0?-w:2*w,0],[vx+s*door,0]);
   for(let j=0;j<16;j++){
    const z=.27+1.66*((j+(calm?0:(fly*4)%1))/16)**2,[a,b]=P(s*1.3,z);
    line('#526d83',Math.max(1,z*7),[a,b],[a,b-h*z*.8],[vx,vy-h*z*.43]);
    line('#142234',Math.max(1,z*4),[a,b],[a,b-h*z*.78]);
    line(accent,2*z,[a,b-h*z*.24],[a,b-h*z*.42]);
    line('#9cc8ed35',1,P(-1.3,z),P(1.3,z));
    for(const u of [.83,1.16]){const [l,m]=P(s*u,z);glow(l,m,13*z,accent+'88');ctx.fillStyle='#c5ffff';ctx.fillRect(l-3*z,m,6*z,2*z)}
   }
   for(const u of [.3,.93,1.2])line('#99adbf66',1.3,P(s*u,.29),P(s*u,2));
   for(let j=0;j<8;j++)line('#edb660',3,P(s*.72,.7+j*.068),P(s*.72,.74+j*.068));
   for(let j=0;j<11;j++){ctx.fillStyle=j%3?'#88c6d6':'#ffbc76';ctx.fillRect(X+s*U*(.22+j*.023),h*.23,3,5)}
  }
  const pad=(r,col,d)=>{ctx.strokeStyle=col;ctx.lineWidth=d;ctx.beginPath();ctx.ellipse(X,deck,near*r,near*r*.31,0,0,7);ctx.stroke()};
  pad(.68,accent,2);pad(.61,'#68889d',1);
  const size=U*(.001+.0036*fly),px=X+(vx-X)*(1-fly),py=vy+(deck-vy)*fly-size*17-(1-land)*U*.15*fly;
  ctx.fillStyle='#02081399';ctx.beginPath();ctx.ellipse(px,vy+(deck-vy)*fly,size*53,size*12,0,0,7);ctx.fill();
  if(!calm)for(const s of [-1,1]){
   glow(px+s*size*16,deck,near*.33,'#4edfff'+(land>.85?'12':'65'));
   for(let i=0;i<12;i++){const q=(t*4+i*.17)%1;ctx.globalAlpha=(1-q)*fly*(1-grip)*.22;glow(X+s*(.08+q*.72)*near,deck-q*24,near*(.1+q*.23),'#cefaff')}
   ctx.globalAlpha=1
  }
  deckCrew(X,deck,near,fly,land,out);
  flagshipModel(px,py,size,.88*fly,.45-.19*fly,.19*(1-fly),ease((t-.52)/.18),1-land*.98);
  for(const s of [-1,1]){
   const a=X+s*near*.86,b=deck+near*.12,j=[a+s*near*.05,b-near*.42],tip=[a-s*near*(.12+.52*grip),b-near*(.25+.04*Math.cos(t*40))];
   line('#101923',near*.085,[a,b],j,tip);line('#d38638',near*.049,[a,b],j,tip);
   for(const [l,m] of [j,tip,[a,b]]){ctx.fillStyle='#687f93';ctx.beginPath();ctx.arc(l,m,near*.052,0,7);ctx.fill();glow(l,m,near*.04,accent)}
   if(!calm&&grip>.75)for(let i=0;i<9;i++){const q=(i*.31+t*8)%1;line('#ffdd99',1,tip,[tip[0]+Math.sin(i*7)*q*28,tip[1]+q*q*42])}
   ctx.fillStyle='#ffb75c';ctx.fillRect(X+s*near*(.48-.24*grip)-9,deck,18,6);
  }
 }
 {ctx.globalAlpha=1-ease(Math.abs(t-.38)/.045);ctx.fillStyle='#041020';ctx.fillRect(0,0,w,h)}
 ctx.restore()
}

function frame(now){
  const elapsed=last?Math.max(0,(now-last)/1000):0;last=now;
  // Substep simulation during modest stalls; cap catch-up at 100ms to avoid teleporting hazards.
  const dt=Math.min(elapsed,.1);
  if(!document.hidden){
    if(modalKind==='customize'&&!reducedMotion&&now-studioTime>=40){studioTime=now;paintStudio(now*.001)}
    if(state==='playing'){
      if(lastDrawnState==='playing')trackPerformance(elapsed);
      if(dt>0){const steps=Math.ceil(dt/.025),step=dt/steps;for(let i=0;i<steps&&state==='playing';i++)update(step)}
    }else if(lastDrawnState==='playing')resetPerfWindow();
    if(state==='docking'||state==='launching'||state==='intermission'){
     bayTime+=dt;if(state==='intermission'&&dockingCinematics&&!modalKind&&bayTime-bayPaint>.075){bayPaint=bayTime;sceneDirty=true}
    }
    if((state==='docking'||state==='launching')&&lastDrawnState===state)tickDock(dt);
    if(state==='docking'||state==='launching'||(state==='intermission'&&(sceneDirty||lastDrawnState!==state))){drawDockScene();sceneDirty=false;lastDrawnState=state}
    else if(state==='playing'||sceneDirty||lastDrawnState!==state||(state==='over'&&particles.length)){draw(dt);sceneDirty=false;lastDrawnState=state}
  }
  requestAnimationFrame(frame)
}updateUnlocks();$('ship-status').textContent=(ships.find(sh=>sh.id===profile.selected)||ships[0]).name.toUpperCase()+' · COLLECT 2 GUNS TO EVOLVE';setMode(defaultMode());applyTheme();resize();graphicsUI();hudSuper();updateModeMenu();requestAnimationFrame(frame);

// Update the original version label without modifying the PC layout.
const patch=document.createElement('style');patch.textContent=`
img.mini-ship{width:55px;height:55px;object-fit:contain;margin:0}
#controls,.flight-footer,.combat-hud,#thumb,.combat-hud>div,.combat-label{min-width:0;max-width:100%;box-sizing:border-box}
body.mode-iphone #ship-status{display:block;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.18}
body.mode-iphone .combat-hud{grid-template-columns:64px minmax(0,1fr) minmax(0,1.7fr)!important}
body.mode-iphone:not(.fire-left) .combat-hud{grid-template-columns:minmax(0,1fr) minmax(0,1.7fr) 64px!important}
body.mode-iphone #super-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(orientation:portrait){
body.mode-iphone.intermission #overlay .card #title{font-size:23px}
body.mode-iphone.intermission #title br{display:none}
body.mode-iphone.intermission #title em{margin-left:7px}
body.mode-iphone.intermission #dock-status{padding:5px;margin:5px 0;gap:4px}
body.mode-iphone.intermission .upgrade-option{padding:4px 7px}
}
#engineering{padding:6px;white-space:normal}
#dock-transition{pointer-events:auto}
`;document.head.append(patch);
const versionLabel=document.querySelector('.brand small');
if(versionLabel)versionLabel.textContent='V3.7.0 · WORMHOLE ODYSSEY';


// iOS reports different safe areas for legacy translucent and fresh installs.
// Measure only on viewport/lifecycle events, never during steering or frame drawing.
const APP_VERSION='3.7.0';
const standaloneApp=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const isInstalledPhone=()=>standaloneApp()&&/iPhone|iPod/.test(navigator.userAgent);
const insetProbe=document.createElement('div');insetProbe.id='nd-inset-probe';insetProbe.setAttribute('aria-hidden','true');document.body.appendChild(insetProbe);
function readInsets(){const s=getComputedStyle(insetProbe);return {top:parseFloat(s.paddingTop)||0,bottom:parseFloat(s.paddingBottom)||0}}
function syncInstalledPhone(){
  const installed=isInstalledPhone();
  document.documentElement.classList.toggle('nd-ios-installed',installed);
  document.documentElement.classList.toggle('nd-ios-edge',installed&&readInsets().top>=40);
}
let fitQueued=false;
function queueFit(){if(fitQueued)return;fitQueued=true;requestAnimationFrame(()=>{fitQueued=false;syncInstalledPhone()})}
syncInstalledPhone();
window.addEventListener('pageshow',queueFit);
window.addEventListener('resize',queueFit,{passive:true});
window.addEventListener('orientationchange',queueFit,{passive:true});
window.visualViewport?.addEventListener('resize',queueFit,{passive:true});
matchMedia('(display-mode: standalone)').addEventListener?.('change',queueFit);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueFit()});
// A local diagnostic for the real device; no information is sent anywhere.
// Tap the version label on the launch screen if further fitting is needed.
if(versionLabel){versionLabel.title='Tap on iPhone to show screen-fit measurements';versionLabel.addEventListener('click',()=>{
  if(mode!=='iphone'||(state!=='ready'&&state!=='over')||modalKind)return;
  const vv=window.visualViewport, ins=readInsets(), main=document.querySelector('main'), header=document.querySelector('header'), footer=$('thumb');
  const bounds=e=>{const r=e.getBoundingClientRect();return Math.round(r.top)+'–'+Math.round(r.bottom)};
  const vh=document.createElement('div');vh.style.cssText='position:fixed;visibility:hidden;pointer-events:none;width:0;height:100lvh;';document.body.appendChild(vh);const large=Math.round(vh.getBoundingClientRect().height);vh.remove();
  alert('NEON DRIFT '+APP_VERSION+' · SCREEN FIT\nInstalled: '+standaloneApp()+' · edge: '+document.documentElement.classList.contains('nd-ios-edge')+'\nScreen: '+screen.width+' × '+screen.height+'\nWindow: '+innerWidth+' × '+innerHeight+'\nVisual: '+(vv?Math.round(vv.height)+' / offset '+Math.round(vv.offsetTop):'n/a')+'\nLarge viewport: '+large+'\nSafe top/bottom: '+ins.top+' / '+ins.bottom+'\nShell: '+bounds(main)+'\nHeader: '+bounds(header)+'\nArena: '+bounds($('arena'))+'\nThumb: '+bounds(footer));
})}

// Check the published version when an installed app is opened or resumed.
// Never reload an active/paused run or discard a menu selection. A cache-
// busting page URL is used at most once per advertised newer version.
let updateChecking=false,updateLastCheck=0;
async function checkForAppUpdate(){
  if(mode!=='iphone'||!standaloneApp()||document.hidden||updateChecking||Date.now()-updateLastCheck<10000)return;
  if(state!=='ready'&&state!=='over')return;
  if(modalKind)return;
  updateLastCheck=Date.now();updateChecking=true;
  try{
    const url=new URL('version.json',location.href);url.searchParams.set('_',String(Date.now()));
    const response=await fetch(url,{cache:'no-store'});if(!response.ok)return;
    const {version}=await response.json();
    if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))return;
    const a=APP_VERSION.split('.').map(Number),b=version.split('.').map(Number);
    const diff=b.findIndex((n,i)=>n!==a[i]);
    if(diff<0||b[diff]<a[diff]||document.hidden||(state!=='ready'&&state!=='over')||modalKind)return;
    const page=new URL(location.href);if(page.searchParams.get('ndv')===version)return;
    page.searchParams.set('ndv',version);location.replace(page.href);
  }catch{}finally{updateChecking=false}
}
window.addEventListener('pageshow',checkForAppUpdate);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkForAppUpdate()});
// Also check at the end of a run if the app stayed open through a deployment.
setInterval(checkForAppUpdate,60000);
checkForAppUpdate();
