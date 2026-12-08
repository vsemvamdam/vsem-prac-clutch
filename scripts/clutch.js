import { Instance, Entities, Console } from "cs_script/point_script";

const names={mirage:"Mirage",dust2:"Dust II",anubis:"Anubis",ancient:"Ancient",inferno:"Inferno"};
const map=Instance.GetMapName().split("/").pop().replace(/^de_/,"");
const otherMaps=Object.keys(names).filter(key=>key!==map);
const clock=()=>Instance.GetGameTime(), cmd=s=>Console.ServerCommand(s);
const log=(event,data={})=>Console.Log("[VSEM_CLUTCH] "+event+" "+JSON.stringify(data));
const players=()=>Instance.GetAllPlayerControllers().filter(c=>c.IsValid()&&c.IsConnected());
const human=()=>players().find(c=>!c.IsBot());
const bots=()=>players().filter(c=>c.IsBot());
const pawn=c=>c?.IsValid()?c.GetPlayerPawn():undefined;
const alive=p=>p?.IsValid()&&p.IsAlive();
const xyz=a=>({x:a[0],y:a[1],z:a[2]});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const eye=p=>p.GetEyePosition();
function turn(a,b){const x=b.x-a.x,y=b.y-a.y;return {yaw:Math.atan2(y,x)*180/Math.PI,pitch:-Math.atan2(b.z-a.z,Math.hypot(x,y))*180/Math.PI,roll:0};}
function move(p,pos,angle){p.Teleport({position:pos,angles:{yaw:angle.yaw,pitch:0,roll:0},velocity:{x:0,y:0,z:0}});p.SetEyeAngles(angle);}
function rng(seed){let k=seed>>>0;return ()=>((k=(Math.imul(k,1664525)+1013904223)>>>0)/4294967296);}
function shuffle(items,random){items=items.slice();for(let i=items.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}return items;}
function clearSight(a,b,ignore){const ray=Instance.TraceLine({start:a,end:b,ignorePlayers:true,ignoreEntity:ignore});return !ray.startedInSolid&&(!ray.didHit||distance(ray.end,b)<5);}
const above=(a,z)=>({x:a.x,y:a.y,z:a.z+z});
function plan(site,mode,n,seed,p){
  const random=rng(seed),catalog=SITES[map][site];
  const mark=shuffle(catalog.plants,random).map(xyz).map(q=>above(q,2))
    .find(q=>!Instance.TracePlayer({start:q,player:p,ignorePlayers:true}).startedInSolid);
  if(!mark)throw Error("No clear plant position for "+map+" "+site);
  const candidates=shuffle(catalog.points.map(xyz),random).filter(q=>!Instance.TracePlayer({start:above(q,3),player:p}).startedInSolid);
  const pool=candidates.filter(q=>distance(q,mark)>395&&distance(q,mark)<1250);
  const start=mode==="hold"?mark:(pool.find(q=>!clearSight(above(q,62),above(mark,48)))||pool[0]||candidates[0]);
  const snapshots=APPROACHES[map][site][mode],reference=snapshots[Math.floor(random()*snapshots.length)];
  const observed=(reference?.points||[]).map(index=>xyz(catalog.points[index]));
  const fromMatch=q=>observed.some(origin=>distance(origin,q)<1);
  const chosen=[];
  for(let i=0;i<n;i++){
    let best,score=-Infinity;
    for(const q of candidates){
      const radius=distance(q,mark),toStart=distance(q,start);
      if(radius>(mode==="hold"?1450:900)||toStart<(mode==="hold"?350:260))continue;
      const gap=chosen.length?Math.min(...chosen.map(t=>distance(q,t))):600;
      if(gap<82)continue;
      const cover=clearSight(above(q,58),above(start,58))?0:180;
      const heading=Math.atan2(q.y-mark.y,q.x-mark.x);
      const separation=chosen.length?Math.min(...chosen.map(other=>Math.acos(Math.max(-1,Math.min(1,Math.cos(heading-Math.atan2(other.y-mark.y,other.x-mark.x))))))):Math.PI;
      const value=(fromMatch(q)?820:0)+110*Math.min(separation,1.5)+cover+Math.min(gap,465)*.6-Math.abs(radius-(mode==="hold"?740:365))*.24+random()*185;
      if(value>score){score=value;best=q;}
    }
    if(!best)throw Error("Insufficient independent spawn points");chosen.push(best);
  }
  const matched=chosen.filter(fromMatch).length;
  return {mark,start,foes:chosen,seed,matched,matchTick:matched?reference.tick:null};
}

let cfg={location:map,site:"A",role:"hold",n:3},state=null,last=null,menu=false,welcomed=false,releaseKey=true,holdSince=0;
let mapsOpen=false,destination=null;
let nextHud=0,streak=0,best=0,played=0,won=0,lastText="",restoreAt=0;
const defaults=["sv_cheats 1","mp_limitteams 0","mp_autoteambalance 0","mp_freezetime 0","mp_ignore_round_win_conditions 1","mp_warmup_end","mp_roundtime_defuse 60","mp_roundtime 60","mp_match_can_clinch 0","mp_c4timer 40","mp_give_player_c4 1","mp_plant_c4_anywhere 0","bot_zombie 0","mp_respawn_on_death_ct 0","mp_respawn_on_death_t 0","mp_respawn_immunitytime 0","mp_buytime 0","mp_death_drop_grenade 0","mp_friendlyfire 0","bot_auto_vacate 0","bot_quota_mode normal","bot_join_after_player 0","bot_join_delay 0","bot_join_in_warmup 1","bot_difficulty 3","custom_bot_difficulty 3","bot_defer_to_human_goals 0","bot_allow_rogues 0","bot_max_vision_distance_override 10000","bot_dont_shoot 0","bot_ignore_players 0","bot_chatter off","sv_auto_adjust_bot_difficulty 0"];
function setCfg(){for(const x of defaults)cmd(x);}
function layout(){return Entities.FindByName("vsem_hud")[0];}
function ui(open){
  const c=human(),hud=layout();if(!c||!hud)return;menu=open;
  const slot=c.GetPlayerSlot();
  hud.SetHasClassForPlayer(slot,"Menu","Hidden",!open);hud.SetHasClassForPlayer(slot,"Match","Hidden",open||!state);
  hud.SetInputCaptureEnabled(slot,open);
  if(!open)return;
  const fields={map:names[map],site:cfg.site,role:cfg.role==="hold"?"T / Post-plant":"CT / Retake",count:"1 v "+cfg.n,
    sub:lastText,playSite:names[map]+" · "+cfg.site,
    mapsLabel:mapsOpen?"Скрыть карты / Hide maps":"Другие карты / Maps",
    command:destination?mapCommand(destination):"",
    tip:"Меню / Menu   E + R   ·   !clutch"+(played?"     |     Серия "+streak+"   ·   Рекорд "+best:"")};
  if(mapsOpen)otherMaps.forEach((key,i)=>{
    fields["map"+(i+1)]=names[key];
    hud.SetHasClassForPlayer(slot,"Map"+(i+1),"Selected",key===destination);
  });
  for(const [k,v] of Object.entries(fields))hud.SetDialogVariableStringForPlayer(slot,"Menu",k,v);
  hud.SetHasClassForPlayer(slot,"Result","Hidden",!lastText);
  hud.SetHasClassForPlayer(slot,"Replay","Hidden",!last);
  hud.SetHasClassForPlayer(slot,"Maps","Hidden",!mapsOpen);
  hud.SetHasClassForPlayer(slot,"Travel","Hidden",!destination);
}
function draw(s){
  const c=human(),hud=layout();if(!c||!hud||menu)return;
  hud.SetHasClassForPlayer(c.GetPlayerSlot(),"Match","Hidden",false);
  let line=s.phase==="live"?"C4  "+Math.max(0,Math.ceil((s.expires||clock())-clock()))+" s   ·   "+remaining(s)+"/"+s.n+" ботов":
    s.phase==="manual"?"Установи C4  /  Hold primary fire":s.phase==="autoplant"?"Бот ставит C4  /  Planting":"Подготовка раунда…";
  hud.SetDialogVariableStringForPlayer(c.GetPlayerSlot(),"Match","match",names[map]+" "+s.site+"  ·  "+(s.role==="hold"?"T":"CT")+"  ·  1v"+s.n);
  hud.SetDialogVariableStringForPlayer(c.GetPlayerSlot(),"Match","clock",line);
}
function gear(p,team){
  p.DestroyWeapons();p.SetArmor(100);p.SetHasHelmet(true);p.SetHealth(100);
  p.GiveNamedItem("weapon_knife",false);p.GiveNamedItem(team===2?"weapon_glock":"weapon_usp_silencer",false);
  p.GiveNamedItem(team===2?"weapon_ak47":"weapon_m4a1",true);
  p.SetHasDefuser(team===3);
}
function remaining(s){return s.foes.filter(x=>alive(pawn(x.c))).length;}
function finish(ok,reason,count=true){
  const s=state;if(!s)return;state=null;cmd("bot_stop 1");cmd("bot_dont_shoot 1");
  if(count){played++;if(ok){won++;streak++;best=Math.max(best,streak);}else streak=0;}
  lastText=(count?(ok?"ПОБЕДА":"ПОРАЖЕНИЕ")+"   ·   ":"")+reason;
  log("OUTCOME",{map,site:s.site,role:s.role,n:s.n,seed:s.seed,ok,reason,kills:s.kills,elapsed:s.liveAt?clock()-s.liveAt:0,firstShot:s.firstShot,played,won});
  ui(true);
}
function botTree(role){return "mp_bot_ai_bt scripts/ai/vsem_clutch/"+(role==="hold"?"hold":"retake")+".kv3";}
function savedSettings(){
  try{return JSON.parse(Instance.GetSaveData()||"{}")||{};}catch(e){return {};}
}
function mapCommand(key){
  const mount=/\s/.test(MOUNT)?'"'+MOUNT+'"':MOUNT;
  return "map de_"+key+" customgamemode="+mount;
}
function saveDestination(key){
  destination=key;
  const data=savedSettings();
  if(key)data.clutchArrival={...cfg,location:key};
  else if(data.clutchArrival)delete data.clutchArrival;
  else return;
  Instance.SetSaveData(JSON.stringify(data));
}
function showDestination(key){
  mapsOpen=true;saveDestination(key);
  Console.Log(mapCommand(key));log("MAP_COMMAND",{command:mapCommand(key)});
  ui(true);
}
function begin(replay=false){
  const c=human();if(!c||!SITES[map])return;
  if(players().filter(x=>!x.IsBot()).length!==1){lastText="Открой одиночную локальную сессию";ui(true);return;}
  mapsOpen=false;saveDestination(null);
  const next=replay&&last?{...last}:{...cfg,seed:Math.floor(Math.random()*2147483647)};
  last=next;cfg={location:map,site:next.site,role:next.role,n:next.n};lastText="";
  state={...next,team:next.role==="hold"?2:3,phase:"clear",deadline:clock()+18,at:clock(),foes:[],kills:0};
  ui(false);cmd("bot_dont_shoot "+(next.role==="hold"?1:0));cmd(botTree(next.role));cmd("bot_stop 1");cmd("bot_quota 0");cmd("bot_kick");


  log("START",{map,site:next.site,role:next.role,n:next.n,seed:next.seed});
}
function roster(s){
  const list=players(),own=list.filter(c=>c.GetTeamNumber()===s.team);
  const enemies=list.filter(c=>c.GetTeamNumber()===(s.team===2?3:2));
  return {humans:list.filter(c=>!c.IsBot()).length,allies:own.filter(c=>c.IsBot()).length,
    owner:own.filter(c=>!c.IsBot()).length,enemies:enemies.filter(c=>c.IsBot()).length};
}
function exact(s,r){return r.humans===1&&r.owner===1&&r.allies===0&&r.enemies===s.n;}
function armRound(s,c,t){
  const p=pawn(c),enemy=s.team===2?3:2;
  if(s.phase==="clear"){
    if(bots().length){if(t>(s.clearAt||0)){cmd("bot_quota 0");cmd("bot_kick");s.clearAt=t+.65;}return;}
    cmd("bot_join_team "+(enemy===2?"T":"CT"));
    if(c.GetTeamNumber()!==s.team)c.JoinTeam(s.team);
    s.phase="roster";s.requestAt=t+.15;return;
  }
  if(c.GetTeamNumber()!==s.team)return;
  const r=roster(s);
  if(r.humans!==1){finish(false,"Solo session required",false);return;}
  if(!exact(s,r)){
    s.stableAt=0;
    if(t>=(s.requestAt||0)){
      if(r.allies)cmd("bot_kick "+(s.team===2?"T":"CT"));
      cmd("bot_quota "+s.n);s.requestAt=t+.65;
    }
    return;
  }
  if(s.phase==="roster"){
    if(!s.stableAt){s.stableAt=t;return;}
    if(t-s.stableAt<.4)return;
    s.phase="restart";s.at=t;s.deadline=t+12;cmd("mp_restartgame 1");return;
  }
  if(!alive(p)){if(p&&t>(s.resetAt||0)){s.resetAt=t+.8;p.Reset();}return;}
  const ready=bots().filter(b=>b.GetTeamNumber()===enemy);
  for(const b of ready){const bp=pawn(b);if(!alive(bp)){if(bp&&t>(s.botReset||0)){s.botReset=t+.3;bp.Reset();}return;}}
  s.plan=s.layout||plan(s.site,s.role,s.n,s.seed,p);
  if(last&&last.seed===s.seed)last.layout=s.plan;
  s.route=Entities.FindByName("vsem_clutch_route")[0];s.focus=Entities.FindByName("vsem_clutch_focus")[0];
  if(!s.route||!s.focus)throw Error("Missing bot navigation targets");
  s.route.Teleport({position:s.plan.mark});s.focus.Teleport({position:above(s.plan.mark,60)});
  const rhythm=rng(s.seed^0x2a5c);
  s.foes=ready.map((b,i)=>({c:b,pos:s.plan.foes[i],reaction:.415+.115*rhythm(),delay:i===0?0:i*(.10+.07*rhythm())}));
  gear(p,s.team);for(const b of s.foes){const bp=pawn(b.c);gear(bp,enemy);move(bp,above(b.pos,2),turn(b.pos,s.plan.mark));}
  if(s.role==="hold")move(p,s.plan.mark,turn(above(s.plan.mark,58),above(s.plan.foes[0],58)));
  s.phase=s.role==="hold"?"manual":"autoplant";s.at=t;s.deadline=t+(s.role==="hold"?90:24);
  if(s.role==="hold"){const c4=p.GetC4()||p.GiveNamedItem("weapon_c4",true);if(c4)p.SwitchToWeapon(c4);}
  if(s.role==="retake"){
    for(const f of s.foes.slice(1))pawn(f.c).SetMoveType(0);
    const planter=pawn(s.foes[0].c);
    move(planter,s.plan.mark,{yaw:0,pitch:25,roll:0});
    const c4=planter.GiveNamedItem("weapon_c4",true);if(c4)planter.SwitchToWeapon(c4);
    s.planter=planter;cmd("bot_dont_shoot 0");cmd("bot_stop 0");
  }
  log("READY",{map,role:s.role,site:s.site,n:s.n,seed:s.seed,maxAllies:s.maxAllies||0,matched:s.plan.matched,matchTick:s.plan.matchTick,roster:r,plant:s.plan.mark,foes:s.plan.foes});draw(s);
}
function live(s,b){
  if(s!==state||!b?.IsValid()||s.phase==="live")return;
  const teams=roster(s);if(!exact(s,teams)){finish(false,"Team setup changed",false);return;}
  const p=pawn(human());if(!alive(p))return;
  if(s.role==="retake"&&s.phase!=="deploy"){
    s.bomb=b;s.phase="deploy";s.deployAt=clock()+1.20;s.deadline=s.deployAt+4;
    for(const f of s.foes){
      const bp=pawn(f.c);if(!alive(bp))continue;
      bp.SetMoveType(0);const gun=bp.FindWeapon("weapon_ak47");if(gun)bp.SwitchToWeapon(gun);
    }
    return;
  }
  s.bomb=b;s.phase="live";s.liveAt=clock();s.expires=b.GetExplodeTime()||clock()+40;
  b.SetEntityName("vsem_clutch_objective");
  const loc=b.GetAbsOrigin();if(distance(loc,s.plan.mark)>170&&s.role==="retake"){finish(false,"C4 поставлена вне выбранной точки",false);return;}
  if(s.role==="retake"){move(p,above(s.plan.start,2),turn(s.plan.start,loc));p.SetHasDefuser(true);}
  const rifle=p.FindWeapon(s.team===2?"weapon_ak47":"weapon_m4a1");if(rifle)p.SwitchToWeapon(rifle);
  for(const f of s.foes){const bp=pawn(f.c);if(alive(bp)){const oldMarker=bp.FindWeapon("weapon_decoy");if(oldMarker)bp.DestroyWeapon(oldMarker);if(s.role==="retake")bp.SetMoveType(1);move(bp,above(f.pos,2),turn(f.pos,p.GetAbsOrigin()));const gun=bp.FindWeapon(s.team===2?"weapon_m4a1":"weapon_ak47");if(gun)bp.SwitchToWeapon(gun);}}
  for(const f of s.foes)if(f.delay){pawn(f.c).SetMoveType(0);f.handoff=s.liveAt+f.delay;}
  s.route.Teleport({position:p.GetAbsOrigin()});s.focus.Teleport({position:eye(p)});
  cmd("bot_dont_shoot 1");cmd("bot_stop 0");draw(s);
  log("LIVE",{map,site:s.site,role:s.role,n:s.n,roster:teams,active:b.IsActive(),nativeSite:b.IsBombsiteA()?"A":b.IsBombsiteB()?"B":"?",bomb:b.GetClassName(),plant:loc,seconds:s.expires-clock()});
}
function prepareBomb(s,t){
  const b=Entities.FindByClass("planted_c4").find(e=>e.IsValid()&&e.IsActive());
  if(b){live(s,b);return;}
  if(s.phase==="manual"){
    const p=pawn(human());if(!alive(p))return;
    if(!s.armed&&t-s.at>.35){
      let c4=p.GetC4()||p.FindWeapon("weapon_c4");
      if(c4){p.SwitchToWeapon(c4);s.armed=true;}else if(t>(s.issueAt||0)){p.GiveNamedItem("weapon_c4",true);s.issueAt=t+1;}
    }
    return;
  }
  const carrier=s.planter;
  if(alive(carrier)&&!carrier.GetC4()&&t>(s.issueAt||0)){carrier.GiveNamedItem("weapon_c4",true);s.issueAt=t+1;}
  if(alive(carrier)&&carrier.GetC4()&&carrier.GetActiveWeapon()!==carrier.GetC4())carrier.SwitchToWeapon(carrier.GetC4());
  if(alive(carrier)&&distance(carrier.GetAbsOrigin(),s.plan.mark)>70){
    move(carrier,s.plan.mark,{yaw:0,pitch:20,roll:0});
  }
}
function fight(s,t){
  const p=pawn(human());if(!alive(p)){finish(false,"Игрок погиб");return;}
  const b=s.bomb;
  if(b?.IsValid()){
    if(b.IsDefused()){finish(s.role==="retake","C4 обезврежена");return;}
    if(b.IsExploded()){finish(s.role==="hold","C4 взорвалась");return;}
  }else if(t>s.liveAt+.5){finish(false,"C4 потеряна",false);return;}
  if(s.role==="hold"&&exact(s,roster(s))&&remaining(s)===0){finish(true,"Все CT устранены");return;}
  if(t>s.expires+2){finish(false,"Нет события C4 / Missing C4 event",false);return;}
  
  if(t>=(s.rosterCheck||0)){
    s.rosterCheck=t+.3;if(!exact(s,roster(s))){finish(false,"Team setup changed",false);return;}
  }
  if(!s.unlocked&&t-s.liveAt>=.4){s.unlocked=true;cmd("bot_dont_shoot 0");}
  const target=above(eye(p),-5);
  const rescue=s.role==="hold"&&s.expires-t<9;
  s.route.Teleport({position:rescue?b.GetAbsOrigin():p.GetAbsOrigin()});
  s.focus.Teleport({position:target});
  for(const bot of s.foes){
    const bp=pawn(bot.c);if(!alive(bp)||bp.GetDefuseTarget())continue;
    if(bot.handoff&&t>=bot.handoff){bp.SetMoveType(1);bot.handoff=0;}
    const from=eye(bp),view=clearSight(from,target)||clearSight(from,above(target,-23));
    // The scenario director always knows the host's position. Native bots retain movement,
    // aiming dispersion, line-of-fire decisions and weapon damage.
    bot.target={...target};
    const defusing=rescue&&!view&&distance(bp.GetAbsOrigin(),b.GetAbsOrigin())<75;
    bp.SetEyeAngles(turn(from,defusing?b.GetAbsOrigin():target));
    if(view&&bot.visibleSince==null)bot.visibleSince=t;
    if(!view){bot.visibleSince=null;bot.reported=false;}
    // An inventory condition is the supported per-bot bridge to the native behavior tree.
    // The marker is never equipped or thrown. Rifles keep their real magazines and damage.
    const marker=bp.FindWeapon("weapon_decoy");
    const allowed=s.unlocked&&view&&t-bot.visibleSince>=bot.reaction;
    if(allowed&&!marker&&t>=(bot.issueAt||0)){bp.GiveNamedItem("weapon_decoy",false);bot.issueAt=t+.12;}
    if(!allowed&&marker)bp.DestroyWeapon(marker);

  }
}
function tick(){
  const t=clock();
  try{
    const c=human(),p=pawn(c);
    if(c&&!welcomed&&t>restoreAt){if(c.GetTeamNumber()<2)c.JoinTeam(2);welcomed=true;ui(true);
      try{const saved=savedSettings().clutchArrival;
        if(saved&&saved.location===map){const data=savedSettings();delete data.clutchArrival;Instance.SetSaveData(JSON.stringify(data));configure(saved.role+" "+saved.site+" "+saved.n);}
      }catch(e){log("SAVE",{message:String(e)});}}
    if(c&&alive(p)){
      const both=p.IsInputPressed(1<<7)&&p.IsInputPressed(1<<10);
      if(!both){holdSince=0;releaseKey=true;}
      else if(!holdSince)holdSince=t;
      else if(releaseKey&&t-holdSince>.35){releaseKey=false;ui(!menu);}
    }
    const s=state;
    if(s&&c){
      const team=c.GetTeamNumber();
      if(team===2||team===3)s.maxAllies=Math.max(s.maxAllies||0,bots().filter(bot=>bot.GetTeamNumber()===team).length);
      if(s.phase!=="live"&&t>s.deadline)finish(false,"Не удалось начать раунд / Setup timed out",false);
      else if(s.phase==="restart"&&t-s.at>2.3){s.phase="prepare";s.deadline=t+18;}
      else if((s.phase==="prepare"||s.phase==="roster"||s.phase==="clear"))armRound(s,c,t);
      else if(s.phase==="manual"||s.phase==="autoplant")prepareBomb(s,t);
      else if(s.phase==="deploy"&&t>=s.deployAt)live(s,s.bomb);
      else if(s.phase==="live")fight(s,t);
      if(state&&t>nextHud){nextHud=t+.25;draw(s);}
    }
  }catch(e){log("ERROR",{message:String(e),stack:String(e.stack)});if(state)finish(false,"Ошибка подготовки / Setup error",false);}
  Instance.SetNextThink(t+(state?.phase==="live"?.015625:.04));
}
function configure(args){
  const parts=String(args).toLowerCase().trim().split(/\s+/);
  for(const v of parts){if(v==="hold"||v==="retake")cfg.role=v;else if(v==="a"||v==="b")cfg.site=v.toUpperCase();else if(["3","4","5"].includes(v))cfg.n=Number(v);}
  cfg.location=map;begin();
}
function status(){
  const s=state,b=s?.bomb,p=pawn(human());
  log("STATUS",{map,phase:s?.phase||"menu",site:s?.site,role:s?.role,n:s?.n,menu,alive:alive(p),foes:s?remaining(s):0,seed:s?.seed,
    roster:s?roster(s):undefined,team:human()?.GetTeamNumber(),freeze:Instance.IsFreezePeriod(),gun:p?.GetActiveWeapon()?.GetClassName(),c4:!!p?.GetC4(),planterGun:s?.planter?.GetActiveWeapon()?.GetClassName(),planterC4:!!s?.planter?.GetC4(),plan:s?.plan,position:alive(p)?p.GetAbsOrigin():null,bomb:b?.IsValid()?b.GetAbsOrigin():null,firstShot:s?.firstShot,played,won,lastText,
    bots:s?.foes.map(f=>({origin:pawn(f.c)?.GetAbsOrigin(),gun:pawn(f.c)?.GetActiveWeapon()?.GetClassName(),aimed:!!f.target,visible:f.visibleSince!=null}))});
}
Instance.OnActivate(()=>{setCfg();cmd("bot_stop 1");cmd("bot_quota 0");cmd("bot_kick");restoreAt=clock()+1;Instance.SetThink(tick);Instance.SetNextThink(clock()+.15);log("BOOT",{map,version:VERSION});});
Instance.OnRoundStart(()=>{log("ROUND",{phase:state?.phase});if(state?.phase==="restart"){state.at=clock()-1.6;}});
Instance.OnPlayerActivate(({player})=>{if(!player.IsBot()){welcomed=false;restoreAt=clock()+1;}});
Instance.OnBombPlant(e=>{if(state&&["manual","autoplant"].includes(state.phase))live(state,e.plantedC4);});
Instance.OnBombDefuse(e=>{if(state?.bomb&&e.plantedC4===state.bomb)finish(state.role==="retake","C4 обезврежена");});
Instance.OnBombExplode(e=>{if(state?.bomb&&e.plantedC4===state.bomb)finish(state.role==="hold","C4 взорвалась");});
Instance.OnPlayerKill(e=>{const s=state;if(!s||s.phase!=="live")return;if(e.player===pawn(human()))finish(false,"Игрок погиб");
  else if(e.attacker===pawn(human())&&s.foes.some(f=>pawn(f.c)===e.player))s.kills++;});
Instance.OnGunFire(({weapon})=>{const s=state;if(s?.phase!=="live")return;const f=s.foes.find(v=>pawn(v.c)===weapon.GetOwner());
  if(f&&!f.reported&&["weapon_ak47","weapon_m4a1"].includes(weapon.GetClassName())){
    const stamp=clock(),shot={sinceStart:stamp-s.liveAt,sinceSight:f.visibleSince==null?null:stamp-f.visibleSince,stamp,slot:f.c.GetPlayerSlot(),weapon:weapon.GetClassName(),selected:f.reaction};
    f.reported=true;if(!s.firstShot)s.firstShot=shot;log("BOT_SHOT",shot);
  }});

Instance.OnCustomHudClicked(({player,layout:which,buttonId:id})=>{
  if(player!==human()||which!==layout()||!menu)return;
  if(id==="Start"){begin();return;}if(id==="Replay"){begin(true);return;}if(id==="Close"){ui(false);return;}
  if(id==="Map"){
    mapsOpen=!mapsOpen;if(!mapsOpen)saveDestination(null);
  }else if(/^Map[1-4]$/.test(id)){
    if(mapsOpen)showDestination(otherMaps[Number(id.slice(3))-1]);
    return;
  }else{
    if(id==="Site")cfg.site=cfg.site==="A"?"B":"A";
    else if(id==="Role")cfg.role=cfg.role==="hold"?"retake":"hold";
    else if(id==="Count")cfg.n=cfg.n===5?3:cfg.n+1;
    else return;
    if(destination)saveDestination(destination);
  }
  ui(true);
});
Instance.OnPlayerChat(({player,text})=>{
  if(player!==human())return;const [k,...args]=text.trim().toLowerCase().split(/\s+/);
  if(k==="!clutch"||k==="!hub")ui(true);if(k==="!retry")begin(true);if(k==="!new")begin();
  if(k==="!hold"||k==="!retake")configure(k.slice(1)+" "+args.join(" "));
});
Console.RegisterCheatCommand("clutch_start",s=>configure(s));
Console.RegisterCheatCommand("clutch_status",status);
Console.RegisterCheatCommand("clutch_map",s=>{
  const key=String(s).trim().toLowerCase();
  if(key===map)begin();else if(otherMaps.includes(key))showDestination(key);
});
Console.RegisterCheatCommand("clutch_retry",()=>begin(true));
