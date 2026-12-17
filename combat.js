'use strict';
// Fusion clocks advance in combat only. Ordinary gun and boost timers remain independent.
let fusion='',fusionLeft=0,gravityLeft=0,novaLeft=0,bank=0,shock=[],wake=[];
const fusionNames={storm:'STORM BEAM',fan:'PLASMA FAN',swarm:'SWARM MISSILES',gravity:'GRAVITY SHIELD',nova:'SUPERNOVA'};
function resetFX(){bank=0;shock=[];wake=[]}
function fusionFor(type){
  if(type==='atomic'&&vortexActive())return 'nova';
  if((type==='shield'&&magnetTime>0)||(type==='magnet'&&shieldTime>0))return 'gravity';
  if(!gun||!guns[type])return '';
  const pair=[gun,type].sort().join('/');
  return ({'laser/lightning':'storm','laser/spread':'fan','five/laser':'fan','missile/rapid':'swarm'})[pair]||'';
}
function combine(id){
  const duration={easy:6,medium:5,hard:4}[difficulty];
  if(id==='gravity')gravityLeft=Math.min(duration,shieldTime,magnetTime);
  else if(id==='nova'){
    novaLeft=1.3;
    if(boss&&boss.hp>0)bossDamage(3);
    const p=vortexCenter();impact(p.x,p.y,'#ffd287',110);
  }else{fusion=id;fusionLeft=duration}
  notify(fusionNames[id]+(id==='nova'?' · ATOMIC + VORTEX':' · '+duration+'s'));sfx('charged');
}
function fireFusion(py){
  if(fusion==='swarm'){
    const targets=objects.filter(o=>hostile(o)&&o.y<py).sort((a,b)=>b.y-a.y);
    for(let i=0;i<4&&bullets.length<180;i++){
      const a=(i-1.5)*.24;
      bullets.push({x:x+(i-1.5)*8,y:py,vx:430*Math.sin(a),vy:-430*Math.cos(a),r:3,color:'#ffaf64',homing:true,lock:targets[i],damage:1+damageBonus()});
    }
    return;
  }
  lightningLinks=[];beamTime=.15;
  const storm=fusion==='storm',angles=storm?[0]:[-.42,-.21,0,.21,.42],hit=new Set();
  for(const a of angles){
    const dx=py*Math.tan(a);lightningLinks.push([x,py,x+dx,0]);
    for(const o of objects){
      if(!hostile(o)||o.y>py||o.y<0||hit.has(o)||o.grace>0)continue;
      if(segmentDistanceSq(x-o.x,py-o.y,x+dx-o.x,-o.y)<(o.r+6)**2){
        hit.add(o);hitHostile(o,1+damageBonus());
      }
    }
  }
  if(storm){
    let last=hit.values().next().value;
    for(let i=0;last&&i<3;i++){
      let next,range=185;
      for(const o of objects)if(hostile(o)&&!hit.has(o)&&!(o.grace>0)){
        const d=Math.hypot(o.x-last.x,o.y-last.y);if(d<range){range=d;next=o}
      }
      if(!next)break;
      lightningLinks.push([last.x,last.y,next.x,next.y]);hit.add(next);hitHostile(next,1+damageBonus());last=next;
    }
  }
  interceptLightning();
  if(boss&&boss.hp>0){
    const lanes=angles.map(a=>x+(py-boss.y)*Math.tan(a));
    for(const t of boss.turrets)if(t.hp>0&&lanes.some(px=>Math.abs(px-boss.x-t.dx)<17))damageTurret(t,1);
    if(lanes.some(px=>Math.abs(px-boss.x)<54))bossDamage(1+damageBonus());
  }
}
function tacticalMove(o,dt){
  if(o.variant==='sniper'){
    if(o.y>h*.17&&!o.fired&&!empActive()){
      o.y-=o.speed*dt;
      if(o.lockX==null){o.lockX=x;o.delay={easy:1.65,medium:1.35,hard:1.15}[difficulty]}
      if((o.delay-=dt)<=0){
        const a=Math.atan2(o.lockX-o.x,shipY()-o.y-10),v=190*tuning().shotSpeed;
        if(enemyShots.length<120)enemyShots.push({x:o.x,y:o.y+10,vx:Math.sin(a)*v,vy:Math.cos(a)*v,r:7});
        o.fired=true;
      }
    }
  }else if(o.variant==='hunter'){
    if(o.y<h*.48)o.mark=x;
    const max=dt*({easy:65,medium:90,hard:110}[difficulty]);
    o.x+=Math.max(-max,Math.min(max,(o.mark??o.x)-o.x));
  }else if(o.variant==='medic'){
    if(!o.healed&&!empActive()){
      const ally=objects.find(a=>hostile(a)&&a.kind==='invader'&&a.hp<a.maxHp&&Math.hypot(a.x-o.x,a.y-o.y)<155);
      if(ally){ally.hp++;o.healed=true;o.link=ally;o.flash=.45;burst(ally.x,ally.y,'#89ffc4',5)}
    }
    o.flash=Math.max(0,(o.flash||0)-dt);
  }else return false;
  o.x=Math.max(18,Math.min(w-18,o.x));return true;
}
function paintTactical(c,v){
  const sniper=v==='sniper',medic=v==='medic',col=sniper?'#ffae62':medic?'#78ffc1':'#ff6387';
  c.fillStyle='#281634';c.lineWidth=2;c.strokeStyle=col;
  c.beginPath();for(const [a,b] of (sniper?[[0,-16],[15,-4],[8,8],[3,4],[0,18],[-3,4],[-8,8],[-15,-4]]:medic?[[-14,-9],[0,-14],[14,-9],[14,8],[0,14],[-14,8]]:[[-17,-11],[-4,-4],[0,-12],[4,-4],[17,-11],[0,16]]))c.lineTo(a,b);
  c.closePath();c.fill();c.stroke();c.fillStyle=col;
  if(medic){c.fillRect(-7,-2,14,4);c.fillRect(-2,-7,4,14)}
  else{c.beginPath();c.arc(0,0,5,0,7);c.fill();c.fillStyle='#fff';c.fillRect(-2,-2,4,4)}
}
function tacticalLines(){
  if(vortexActive()||empActive())return;
  ctx.save();
  for(const o of objects){
    const lock=o.lockX!=null&&!o.fired;
    if(!lock&&!(o.flash>0&&o.link&&!o.link.dead))continue;
    ctx.strokeStyle=lock?'#ffb171':'#82ffc2';ctx.lineWidth=lock&&o.delay>.4?1.5:3;
    ctx.setLineDash(lock?[7,6]:[]);ctx.beginPath();ctx.moveTo(o.x,o.y);
    ctx.lineTo(lock?o.lockX:o.link.x,lock?shipY():o.link.y);ctx.stroke();
    if(lock){ctx.beginPath();ctx.arc(o.lockX,shipY(),12+o.delay*8,0,7);ctx.stroke()}
  }
  ctx.restore();
}
function fullFX(){return !reducedMotion&&graphicsMode!=='low'&&qualityStep<2}
function impact(px,py,color,r,shield=false){
  if(!fullFX()||shock.length>=22)return;
  shock.push({px,py,color,r,shield,age:0});
}
function combatClock(dt){
  fusionLeft=Math.max(0,fusionLeft-dt);gravityLeft=Math.max(0,gravityLeft-dt);novaLeft=Math.max(0,novaLeft-dt);
  if(!fusionLeft||!gun)fusion='';
  if(!fullFX()){if(bank||wake.length||shock.length)resetFX();return}
  bank+=(Math.max(-.32,Math.min(.32,(target-x)/180))-bank)*Math.min(1,dt*12);
  for(const a of shock)a.age+=dt;
  while(shock.length&&shock[0].age>.65)shock.shift();
  if(flightCosmetics.trail!=='none'){
    if(!wake.length||time-wake[wake.length-1].t>.017)wake.push({x,y:shipY()+18,t:time});
    while(wake.length&&(time-wake[0].t>.25||wake.length>16))wake.shift();
  }
}
function flightFX(){
  if(inBonus())return;
  ctx.save();
  if(fullFX()){
    for(const a of shock){
      const u=a.age/.65,r=a.r*(1-(1-u)**3),px=a.shield?x:a.px,py=a.shield?shipY():a.py;
      ctx.globalAlpha=.75*(1-u)**2;ctx.strokeStyle=a.color;ctx.lineWidth=1+4*(1-u);
      ctx.beginPath();ctx.arc(px,py,r,0,7);ctx.stroke();
      if(a.shield)continue;
      ctx.fillStyle='#ffe4ac';
      if(u<.27){ctx.beginPath();ctx.arc(px,py,r*.65,0,7);ctx.fill()}
      for(let j=0;j<6;j++){
        const t=j*2.4+a.px,d=u*a.r*(.85+.12*j);
        ctx.save();ctx.translate(px+Math.cos(t)*d,py+Math.sin(t)*d+u*u*26);ctx.rotate(t+u*7);ctx.fillStyle=j%2?a.color:'#ffad60';ctx.fillRect(-2,-4,4,9);ctx.restore();
      }
    }
    ctx.strokeStyle=trailOptions[flightCosmetics.trail]?.[1]||'#7ddfff';
    for(const p of wake){
      const t=time-p.t;ctx.globalAlpha=.42*(1-t*4);ctx.lineWidth=5-14*t;
      ctx.beginPath();ctx.moveTo(p.x,p.y+t*125);ctx.lineTo(p.x,p.y+t*125+6);ctx.stroke();
    }
    if(lives===1&&maxLives()>1){
      for(let j=0;j<5;j++){const q=(time*1.7+j*.2)%1;ctx.globalAlpha=.56*(1-q);ctx.fillStyle=j%2?'#ff8c46':'#b8a3a7';ctx.beginPath();ctx.arc(x-11+Math.sin(q*6)*5,shipY()+10+q*50,2+5*q,0,7);ctx.fill()}
    }
  }
  ctx.globalAlpha=1;
  if(gravityLeft>0){ctx.strokeStyle='#89ffd0';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,shipY(),57,0,7);ctx.stroke()}
  if(novaLeft>0){const p=vortexCenter();ctx.strokeStyle='#ffdd99';ctx.lineWidth=4;ctx.globalAlpha=novaLeft/1.3;ctx.beginPath();ctx.arc(p.x,p.y,fullFX()?70+(1.3-novaLeft)*w*.5:80,0,7);ctx.stroke()}
  ctx.restore();
}

function renderGuide(){
  $('panel-title').textContent='Combat guide';
  $('panel-sub').textContent='Catch a gold-labeled pickup while its partner is active. Your newest gun stays equipped after fusion ends.';
  const section=(title,items)=>'<h3>'+title+'</h3><div class="command-grid">'+items.map(([name,desc])=>'<div class="command-tile"><span><strong>'+name+'</strong><small>'+desc+'</small></span></div>').join('')+'</div>';
  $('panel-content').innerHTML=section('Fusion · 6s Easy / 5s Medium / 4s Hard',[
    ['Swarm Missiles','Rapid + Homing. Four missiles seek separate targets.'],
    ['Plasma Fan','Spread or Starburst + Laser. Five rays pierce enemies.'],
    ['Storm Beam','Laser + Lightning. Hit a target to arc to three more.'],
    ['Gravity Shield','Magnet + Shield. Pull in stars and intercept nearby shots.']
  ])+section('Instant combo',[
    ['Supernova','Catch Atomic during Vortex. Bank stars, clear the field and inflict 3 extra boss damage.']
  ])+section('Sector 9 and beyond',[
    ['Sniper · amber','Leave the marked lane before the shot.'],
    ['Hunter · red','It follows you until mid-screen. Dodge after it commits.'],
    ['Medic · green','It restores one hit point to one nearby damaged fighter.']
  ]);
}
function destroyFlagship(dt){
  const b=boss,old=b.fall;
  b.fall+=dt;
  if(Math.floor(old*6)!==Math.floor(b.fall*6)){
    const j=Math.floor(b.fall*6),px=b.x+Math.sin(j*4)*47,py=b.y+Math.cos(j*3)*16;
    impact(px,py,j%2?'#ffa264':'#fff1bc',30+j*5);burst(px,py,'#ffbe6c',12);
    if(j===6){impact(b.x,b.y,'#ffce9a',146);sfx('atomic')}
  }
  for(const a of shock)a.age+=dt;
  if(b.fall>=1.55){if(flightMode==='survival')advanceSurvival();else finishLevel()}
}
