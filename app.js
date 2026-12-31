const KEY='gym.v1';
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>iso(new Date());
const label=s=>{const [y,m,d]=s.split('-').map(Number);return `${m}월 ${d}일 (${'일월화수목금토'[new Date(y,m-1,d).getDay()]})`};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const button=(cls,text,fn)=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b};

let state={entries:[],splits:['푸쉬','풀','레그'],extras:[],arsenal:false,days:{},done:{},touched:null,catalog:null,colors:{}}, broken=false;
try{const raw=localStorage.getItem(KEY);if(raw)state={...state,...JSON.parse(raw)}}catch(e){broken=true}
// 이 순서가 브랜드 선택, 설정의 브랜드 목록, 순위에 똑같이 쓰인다
const BRANDS=['프리웨이트','덤벨','바벨','Gym80','Hammer','Nautilus','Technogym','Panatta','Arsenal','Cybex','Life Fitness','Newtech','Matrix'];
// 'Strength'는 떼고 쓴다. 예전 기록과 친구가 올린 기록의 긴 이름도 짧게 보여준다
const shortName=s=>String(s??'').replace(/^(hammer|arsenal|해머|아스날|아스널)\s*(strength|스트렝스|스트랭스)(?=\s|$)/i,(m,a)=>/hammer/i.test(a)?'Hammer':/arsenal/i.test(a)?'Arsenal':a);
function shortenBrands(){
  state.entries=state.entries.map(e=>({...e,name:shortName(e.name),...(e.brand!=null?{brand:shortName(e.brand)}:{})}));
  if(!state.catalog)return;
  const next={};
  for(const [brand,list] of Object.entries(state.catalog)){const key=shortName(brand);next[key]=[...new Set([...(next[key]??[]),...list])]}
  state.catalog=next;
}
shortenBrands();
const brandOrder=()=>{const at=b=>{const i=BRANDS.indexOf(brandKey(b));return i<0?BRANDS.length:i};return Object.keys(state.catalog).sort((a,b)=>at(a)-at(b))};
const FREE=['프리웨이트','덤벨','바벨'];
// 유니버설 종목: 모두가 같은 이름으로 적어 순위를 겨루는 종목. 뒤의 *는 한쪽/양쪽을 나누는 종목
const LISTS={
  '프리웨이트':['Pull Ups','Push Ups','Muscle Ups','Dips','Hanging Leg Raise','Burpee'],
  '덤벨':['Bench Press','Incline Bench Press','Row*','Chest Supported Row*','Shrug','Seated Shoulder Press','Side Lateral Raise*','Bicep Curl*'],
  '바벨':['Bench Press','Incline Bench Press','Row','Deadlift','Shrug','OHP','Seated Shoulder Press','Squat','Bicep Curl'],
  'Gym80':['Chest Press','Inner Chest Press','Neck Press','Low Row*','Lateral Row*','Pullover','Cable Arm Pulldown','Cable Tricep Straight Pushdown','Cable Tricep V Pushdown','Cable Tricep Overhead V Pushdown','Cable Lat Pulldown*','Leg Press*','Hack Squat','Leg Extension','Seated Leg Curl'],
  'Hammer':['ISO Chest Press','ISO Incline Chest Press','ISO Decline Chest Press','ISO Wide Chest Press','ISO Super Incline','ISO DY Row*','ISO Low Row*','ISO Wide Lat Pulldown*','ISO Lateral Row*','ISO High Row*','ISO Front Row*','ISO Dips','ISO Bench Press','ISO Shoulder Press','ISO Pullover','ISO Crunch','Leg Press*','Squat Press*','Pendulum Squat',
    'MTS Chest Press','MTS Incline Chest Press','MTS Decline Chest Press','MTS Front Pulldown*','MTS High Row*','MTS DY Row*','MTS Shoulder Press','MTS Leg Extension*','MTS Leg Curl*',
    'Select Chest Press','Select Fly','Select Rear Delt','Select Lat Pulldown','Select Seated Row*','Select Shoulder Press','Select Side Lateral Raise*','Select Bicep Curl*','Select Tricep Extension*','Select Leg Extension*','Select Lying Leg Curl','Select Seated Leg Curl','Select Seated Leg Press*','Select Hip Adduction','Select Hip Abduction'],
  'Nautilus':['Leverage Chest Press','Leverage Incline Chest Press','Leverage Decline Chest Press','Leverage Shoulder Press','Leverage Wide Lat Pulldown*','Leverage Low Row*','Leverage High Row*','Leverage Leg Press*','Impact Shoulder Press','Impact Chest Press','Impact Fly','Impact Rear Delt','Impact Leg Press*','Impact Leg Extension'],
  'Technogym':['Chest Press','Lat Pulldown','Hip Adduction','Hip Abduction','Leg Extension','Lying Leg Curl','Bicep Curl*'],
  'Panatta':['Lateral Row*','Circular Lat Pulldown*','Lat Convergent*','High Row*','Pullover','Row*','Super Squat','Pendulum Squat','Hack Squat','Vertical Squat','Leg Press*','Horizontal Chest Press'],
  'Arsenal':['Shoulder Press']};
const UNIVERSAL=Object.fromEntries(Object.entries(LISTS).map(([b,list])=>[b,list.map(n=>n.replace('*',''))]));
const SIDED=new Set(Object.entries(LISTS).flatMap(([b,list])=>list.filter(n=>n.endsWith('*')).map(n=>b+'|'+n.slice(0,-1))));
const norm=s=>String(s??'').toLowerCase().replace(/\s/g,'');
// 한글이나 예전 이름으로 적은 것도 같은 종목으로 본다
const ALIAS={'체스트프레스':'Chest Press','인클라인체스트프레스':'Incline Chest Press','숄더프레스':'Shoulder Press','랫풀다운':'Lat Pulldown','레그프레스':'Leg Press','핵스쿼트':'Hack Squat','레그익스텐션':'Leg Extension',
  '벤치프레스':'Bench Press','덤벨프레스':'Bench Press','dumbbellpress':'Bench Press','인클라인벤치프레스':'Incline Bench Press','인클라인덤벨프레스':'Incline Bench Press','inclinedumbbellpress':'Incline Bench Press',
  '오버헤드프레스':'OHP','overheadpress':'OHP','스쿼트':'Squat','데드리프트':'Deadlift','바벨로우':'Row','barbellrow':'Row','덤벨로우':'Row','dumbbellrow':'Row',
  '바벨컬':'Bicep Curl','barbellcurl':'Bicep Curl','덤벨컬':'Bicep Curl','dumbbellcurl':'Bicep Curl','덤벨숄더프레스':'Seated Shoulder Press','dumbbellshoulderpress':'Seated Shoulder Press','사이드레터럴레이즈':'Side Lateral Raise','슈러그':'Shrug',
  '풀업':'Pull Ups','pullup':'Pull Ups','푸쉬업':'Push Ups','푸시업':'Push Ups','pushup':'Push Ups','머슬업':'Muscle Ups','muscleup':'Muscle Ups','딥스':'Dips','버피':'Burpee','행잉레그레이즈':'Hanging Leg Raise'};
// 예전에 '프리웨이트'에 적던 바벨·덤벨 종목은 그쪽 종목으로 본다
const MOVED={'벤치프레스':'바벨','benchpress':'바벨','스쿼트':'바벨','squat':'바벨','데드리프트':'바벨','deadlift':'바벨','바벨로우':'바벨','barbellrow':'바벨','덤벨컬':'덤벨','dumbbellcurl':'덤벨'};
const MACHINES=['Chest Press','Shoulder Press','Lat Pulldown','Seated Row','Leg Press','Leg Extension','Leg Curl'];
const freshCatalog=()=>Object.fromEntries(BRANDS.map(b=>[b,UNIVERSAL[b]?[]:[...MACHINES]]));
state.catalog??=freshCatalog();
// 새로 생긴 브랜드는 이미 쓰던 목록에도 한 번만 넣는다
if(!state.arsenal){if(!Object.keys(state.catalog).some(b=>/arsenal|아스날|아스널/i.test(b)))state.catalog={...state.catalog,'Arsenal':[]};state.arsenal=true}
if(!state.free){state.catalog={...state.catalog,'덤벨':state.catalog['덤벨']??[],'바벨':state.catalog['바벨']??[]};state.free=true}
const ICONS={person:'<g style="fill:currentColor;stroke:none"><path transform="translate(12 0) scale(.1)" d="M0 0C7 0 11.5 4.5 11.5 12C11.5 14 11.4 15 11.2 16C13.6 15.6 13.4 22 10.6 23C9.8 27 8.4 30 7.2 32C7.2 35 7.4 37 8 39C11 43 17 44.5 23 46C29 48 31.5 53 32 60C32.5 68 34.5 74 35.5 82C36 88 36.8 93 38.5 99C41 107 42 113 43 121C46 123 49 128 52 134C53 136 51 137.5 49.5 136L46.5 132C47.5 137 49 142 49.5 147C49.8 149.5 47.2 150 46.6 147.5L44.5 139C44.8 144 45.3 149 45 153C44.8 155.5 42.3 155.5 42.2 153L41.3 141C40.8 145 40.5 149 39.7 152C39 154.5 36.7 154 36.9 151.5C37.2 147 36.5 140 36 135C35.5 130 36 126 36.5 122C33.5 114 32 108 30 101C27.5 94 25 88 24 80C23 75 21.5 71 20 68C19 76 16.5 86 15.5 95C15 102 18.5 112 19.5 122C21 138 19 154 16.5 170C15.8 175 16.3 180 17.5 186C19 196 15 210 12.5 222C12 227 13 230 16 233.5C19 237 17 240 12 240C8 240 4.5 239.5 4.5 236C4.5 232 6 229 5.8 224C6 212 3.5 198 3.8 188C4 182 5 179 4.8 173C4 158 1.5 140 0 126C-1.5 140 -4 158 -4.8 173C-5 179 -4 182 -3.8 188C-3.5 198 -6 212 -5.8 224C-6 229 -4.5 232 -4.5 236C-4.5 239.5 -8 240 -12 240C-17 240 -19 237 -16 233.5C-13 230 -12 227 -12.5 222C-15 210 -19 196 -17.5 186C-16.3 180 -15.8 175 -16.5 170C-19 154 -21 138 -19.5 122C-18.5 112 -15 102 -15.5 95C-16.5 86 -19 76 -20 68C-21.5 71 -23 75 -24 80C-25 88 -27.5 94 -30 101C-32 108 -33.5 114 -36.5 122C-36 126 -35.5 130 -36 135C-36.5 140 -37.2 147 -36.9 151.5C-36.7 154 -39 154.5 -39.7 152C-40.5 149 -40.8 145 -41.3 141L-42.2 153C-42.3 155.5 -44.8 155.5 -45 153C-45.3 149 -44.8 144 -44.5 139L-46.6 147.5C-47.2 150 -49.8 149.5 -49.5 147C-49 142 -47.5 137 -46.5 132L-49.5 136C-51 137.5 -53 136 -52 134C-49 128 -46 123 -43 121C-42 113 -41 107 -38.5 99C-36.8 93 -36 88 -35.5 82C-34.5 74 -32.5 68 -32 60C-31.5 53 -29 48 -23 46C-17 44.5 -11 43 -8 39C-7.4 37 -7.2 35 -7.2 32C-8.4 30 -9.8 27 -10.6 23C-13.4 22 -13.6 15.6 -11.2 16C-11.4 15 -11.5 14 -11.5 12C-11.5 4.5 -7 0 0 0z"/></g>',dumbbell:'<path d="M8 12h8"/><rect x="1.500" y="5.500" width="6.500" height="13" rx="2" style="fill:currentColor;stroke:none"/><rect x="16" y="5.500" width="6.500" height="13" rx="2" style="fill:currentColor;stroke:none"/>',barbell:'<path d="M1 12h22M5 5v14M8 8v8M16 8v8M19 5v14"/>'};
// 브랜드 이름으로 로고를 찾는다. 직접 적은 한글 이름도 알아본다
const LOGOS=[[/gym ?80|짐 ?80/i,'gym80'],[/hammer|해머/i,'hammer'],[/techno ?gym|테크노/i,'technogym'],[/nautilus|노틸/i,'nautilus'],[/panatta|파나타/i,'panatta'],[/arsenal|아스날|아스널/i,'arsenal'],[/^(덤벨|dumbbells?)$/i,'dumbbell'],[/^(바벨|barbell)$/i,'barbell'],[/^프리 ?웨이트$/,'person']];
const LOGO_BRAND={gym80:'Gym80',hammer:'Hammer',technogym:'Technogym',nautilus:'Nautilus',panatta:'Panatta',arsenal:'Arsenal',dumbbell:'덤벨',barbell:'바벨',person:'프리웨이트'};
const brandKey=brand=>BRANDS.find(b=>norm(b)===norm(brand))??LOGO_BRAND[LOGOS.find(([re])=>re.test(brand??''))?.[1]];
// 유니버설 종목이면 {brand,name}, 아니면 null
function universal(brand,machine){
  let b=brandKey(brand), n=norm(machine);if(!b||!n)return null;
  if(b==='프리웨이트'&&MOVED[n])b=MOVED[n];
  if(ALIAS[n])n=norm(ALIAS[n]);
  const name=UNIVERSAL[b]?.find(x=>norm(x)===n);
  return name?{brand:b,name}:null;
}
// 유니버설 종목이 있는 브랜드가 쓰던 목록에 없으면 한 번 넣는다 ('Free'처럼 다른 이름으로 만들어 쓴 경우 등)
function addUniversalBrands(){
  const have=new Set(Object.keys(state.catalog).map(brandKey));
  state.catalog={...state.catalog,...Object.fromEntries(Object.keys(UNIVERSAL).filter(b=>!have.has(b)).map(b=>[b,[]]))};
}
if(!state.uni3){addUniversalBrands();state.uni3=true}
// 유니버설 목록이 있는 브랜드에서, 기록한 적 없는 예전 기본 종목은 한 번만 치운다
if(!state.uni2){
  const OLD=[...MACHINES,'벤치프레스','스쿼트','데드리프트','바벨 로우','덤벨 컬'];
  const used=new Set(state.entries.map(e=>norm(e.name)));
  state.catalog=Object.fromEntries(Object.entries(state.catalog).map(([b,list])=>[b,UNIVERSAL[brandKey(b)]?list.filter(m=>!OLD.includes(m)||used.has(norm(b+m))):list]));
  state.uni2=true;
}
function badge(){const b=el('b','verified');b.setAttribute('aria-label','유니버설 종목');b.innerHTML='<svg viewBox="0 0 24 24"><path d="M6.500 12.500l3.700 3.700L17.500 8.500"/></svg>';return b}
function withBadge(node,text){
  const at=text.lastIndexOf(' ')+1, tail=el('span','tail',text.slice(at));tail.append(badge());
  node.replaceChildren(text.slice(0,at),tail);return node;
}
// 기본은 양쪽이고, 한쪽일 때만 side:1 로 적는다
const sideKind=(brand,machine)=>{const u=universal(brand,machine);return u&&SIDED.has(u.brand+'|'+u.name)?/leg|squat/i.test(u.name)?'leg':'arm':undefined};
const sideOf=e=>e?.side===1&&sideKind(...parts(e))?1:2;
const SIDE_NAME={arm:{1:'원암',2:'투암'},leg:{1:'원레그',2:'투레그'}};
function sideIcon(kind,side){
  // 오른쪽 팔·다리 하나를 그리고, 둘일 때는 좌우로 뒤집어 하나 더 그린다
  const one=`<path d="${kind==='arm'
    ?'M0 13C1.500 9.600 5 8.800 7.400 11.600L7.600 7.200 5.600 7C4.400 6.800 4 5.800 4.500 4.700L5.800 2C6.400.900 8 .600 9.300 1.200 10.400 1.700 10.600 2.700 10.700 4L11.300 13.200C11.600 16.800 9.200 19 6.200 18.600L0 17.200Z'
    :'M2 1.500H7.500C8.500 6 8.200 9 7 12V15.200L10 16.200C11.300 16.800 11.200 18.800 9.800 18.800H3.200V13C1.800 9.500 1.500 5.500 2 1.500Z'}" style="fill:currentColor;stroke:none"/>`;
  const i=el('span','side-icon');
  i.innerHTML=`<svg viewBox="0 0 24 20">${side===1?`<g transform="translate(6.500 0)">${one}</g>`:`<g transform="translate(11 0) scale(-1 1)">${one}</g><g transform="translate(13 0)">${one}</g>`}</svg>`;
  i.setAttribute('role','img');i.setAttribute('aria-label',SIDE_NAME[kind][side]);return i;
}
// 그 브랜드에서 고를 수 있는 종목. 유니버설 종목은 누구에게나 있다
const machinesOf=brand=>{const u=UNIVERSAL[brandKey(brand)]??[];return [...u,...(state.catalog[brand]??[]).filter(m=>!u.some(x=>norm(x)===norm(m)))]};
function brandContent(node,brand,fallback){
  const logo=LOGOS.find(([re])=>re.test(brand??''));
  node.replaceChildren();
  if(logo&&ICONS[logo[1]]){const i=el('span','logo logo-icon logo-'+logo[1]);i.innerHTML=`<svg viewBox="0 0 24 24">${ICONS[logo[1]]}</svg>`;node.append(i)}
  else if(logo){const i=el('img','logo logo-'+logo[1]);i.src=`logos/${logo[1]}.png`;i.alt='';node.append(i)}
  node.append(el('span','',brand||fallback||''));return node;
}
const COLORS=['#ff9500','#34c759','#af52de','#ff2d55','#00b8c4',
  '#5856d6','#a2845e','#0088ff','#ff3b30','#ff6b35',
  '#e6a700','#8cbf26','#00a86b','#009688','#32ade6',
  '#3451b2','#7d3cff','#d63384','#b03a48','#6e7b8b'];
const GRAY='#8a8a8e';
// 지정하지 않은 분할은 순서대로 색을 준다
const colorOf=name=>!name?GRAY:state.colors[name]??(state.splits.includes(name)?COLORS[state.splits.indexOf(name)%COLORS.length]:GRAY);
const allSplits=()=>[...state.splits,...state.extras];
const luminance=hex=>[1,3,5].reduce((s,i,k)=>s+parseInt(hex.slice(i,i+2),16)/255*[.299,.587,.114][k],0);
// 분할색을 입힌다. 밝은 색 위의 글자는 검정으로, 배경에 묻히는 색의 글자는 기본 글자색으로
function paint(node,color){
  if(!color){for(const p of ['--split','--ink','--split-text'])node.style.removeProperty(p);return}
  const l=luminance(color), dark=document.documentElement.dataset.theme==='dark';
  node.style.setProperty('--split',color);
  node.style.setProperty('--ink',l>.62?'#000':'#fff');
  node.style.setProperty('--split-text',(dark?l<.12:l>.9)?'var(--text)':color);
}
// 순서를 바꿔도 색이 바뀌지 않게 분할마다 색을 고정한다
state.colors={...Object.fromEntries(state.splits.map(n=>[n,colorOf(n)])),...state.colors};
// 마지막으로 운동한 날의 다음 분할. 쉰 날은 건너뛰므로 순서가 자연스럽게 밀린다
function nextSplit(date){
  const last=[...new Set(state.entries.map(e=>e.date))].filter(d=>d<date&&state.splits.includes(state.days[d])).sort().pop();
  return last?state.splits[(state.splits.indexOf(state.days[last])+1)%state.splits.length]:'';
}
const splitOf=date=>state.days[date]??(date===current()||date>today()?nextSplit(date):'');
function setSplit(date,value){
  if(!persist({days:{...state.days,[date]:value}}))return;
  $('d'+date)?.refresh();updateTitle(date);
}
function splitLabel(button_,date){button_.textContent=splitOf(date)||'분할'}
function pickSplit(date){
  const now=splitOf(date);
  $('sheetTitle').textContent='분할';$('sheetClose').textContent='닫기';$('sheetDone').hidden=true;
  const option=n=>{const b=button('option split-option',null,()=>{$('sheet').close();setSplit(date,n)}), dot=el('i');
    dot.style.setProperty('--c',n?colorOf(n):'transparent');
    b.append(dot,el('span','',n||'분할 없음'));if(n===now)b.append(el('b','','✓'));return b};
  const stray=now&&!allSplits().includes(now)?[now]:[];
  $('sheetList').replaceChildren(...[...state.splits,...stray].map(option),
    ...(state.extras.length?[el('p','group','특수 루틴'),...state.extras.map(option)]:[]),option(''));
  $('sheet').showModal();$('sheet').scrollTop=0;
}
// 브랜드/머신이 따로 없는 이전 기록은 이름에서 나눈다
function parts(e){
  if(!e)return ['',''];
  if(e.brand!=null)return [shortName(e.brand),e.machine??''];
  const b=Object.keys(state.catalog).find(b=>e.name===b||e.name.startsWith(b+' '));
  return b?[b,e.name.slice(b.length+1)]:['',e.name];
}
// 큰 선택 목록. 모든 항목이 한눈에 보이도록 화면을 크게 쓴다
function choose(title,options,current,onPick,onAdd,onRemove){
  $('sheetTitle').textContent=title;$('sheetClose').textContent='취소';$('sheetDone').hidden=true;
  const pick=v=>{$('sheet').close();onPick(v)};
  const list=options.map(o=>{const b=button('option',null,()=>pick(o));const name=el('span','brandline');title==='브랜드'?brandContent(name,o):name.append(o);b.append(name);if(o===current)b.append(el('b','','✓'));return b});
  const foot=el('div','sheet-foot');
  if(onAdd)foot.append(button('','＋ 직접 추가',()=>{
    const line=el('div','item'), input=el('input');input.placeholder=title+' 이름';input.enterKeyHint='done';
    const go=()=>{const v=input.value.trim();if(!v)return;const same=options.find(o=>o.toLowerCase()===v.toLowerCase());if(!same&&!onAdd(v))return;pick(same??v)};
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)go()};
    line.append(input,button('','추가',go));$('sheetList').replaceChildren(line);input.focus()}));
  if(onRemove)foot.append(button('del','줄 삭제',()=>{$('sheet').close();onRemove()}));
  $('sheetList').replaceChildren(...list,...(foot.children.length?[foot]:[]));
  $('sheet').showModal();document.activeElement.blur();
  $('sheet').scrollTop=0;list[options.indexOf(current)]?.scrollIntoView({block:'nearest'});
}
let calYear=new Date().getFullYear(), page=null, pageBrand='', tabId='log', editing=null, shown=60, titleDate, lastSeen;

const say=t=>{$('msg').textContent=t;$('msg').hidden=!t};
function persist(patch){
  if(broken){say('저장된 기록을 읽지 못해 덮어쓰지 않았습니다. 백업에서 복원해 주세요.');return false}
  const next={...state,...patch};
  try{localStorage.setItem(KEY,JSON.stringify(next));state=next;say('');window.cloudDirty?.();return true}
  catch(e){say('저장하지 못했습니다. 아이폰 저장 공간을 확인해 주세요.');return false}
}
// 진행 중인 운동 날짜. 자정을 넘겨도 마지막 입력 후 4시간까지는 같은 운동으로 본다.
function current(){
  const t=state.touched;
  return t&&!state.done[t.date]&&Date.now()-t.at<4*3600e3?t.date:today();
}
const orderOf=e=>e.o??e.id;
const filled=e=>e.sets?.some(s=>s.w||s.r);
// 불러오기만 하고 아직 아무것도 안 적은 줄은 출석으로 치지 않는다
const counts=e=>!e.ghost||filled(e);
const working=date=>date===current()&&!state.done[date]&&state.entries.some(e=>e.date===date&&e.sets?.some(s=>s.r));
const nextDay=date=>{const [y,m,d]=date.split('-').map(Number);return iso(new Date(y,m-1,d+1))};
let planning=null;
const entriesOf=date=>state.entries.filter(e=>e.date===date).sort((a,b)=>orderOf(a)-orderOf(b));
const editable=date=>date===editing||((date===current()||date>today())&&!state.done[date]);
const previous=(name,date,id,side)=>name&&state.entries.filter(e=>e.name.trim()===name&&sideOf(e)===side&&e.id!==id&&(e.date<date||(e.date===date&&id&&e.id<id))).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id).pop();
const fit=t=>{t.style.height='auto';t.style.height=t.scrollHeight+'px'};

// 읽기만 하는 한 줄. 내 지난 기록과 친구 기록이 같이 쓴다
function staticRow(e){
  const row=el('div','row'), [brand,machine]=parts(e), names=el('div','pick');
  if(brand){const line=brandContent(el('span','brand'),brand);if(!sideKind(brand,machine))names.append(line);
    else{const top=el('div','brandrow fixed'), slot=el('span','side-slot');slot.append(sideIcon(sideKind(brand,machine),sideOf(e)));top.append(line,slot);names.append(top)}}
  row.dataset.id=e.id;
  const name=el('span','machine',machine||(brand?'머신 선택':'이름 없는 운동'));
  if(universal(brand,machine))withBadge(name,machine);
  names.append(name);
  row.append(names);
  for(let i=0;i<5;i++){const box=el('div','set');box.append(el('span','w',e.sets?.[i]?.w??''),el('span','r',e.sets?.[i]?.r??''));row.append(box)}
  return row;
}
// 확정된 기록: 톡 누르면 그 종목 순위, 꾹 누르면 수정. 수정 중에 다시 꾹 누르면 순서를 옮긴다
function lockedRow(e){
  const row=staticRow(e);
  let timer=null, held=false, x=0, y=0;
  const stop=()=>clearTimeout(timer);
  const edit=()=>{
    held=true;navigator.vibrate?.(10);
    // 손을 뗄 때 새로 생긴 입력칸이 눌리지 않게 한 번 막는다
    const block=c=>{c.stopPropagation();c.preventDefault()};
    addEventListener('pointerup',()=>{addEventListener('click',block,{capture:true,once:true});setTimeout(()=>removeEventListener('click',block,true),350)},{once:true,capture:true});
    const place=[...row.parentNode.children].indexOf(row), top=row.getBoundingClientRect().top;
    if(!unlock(e.date))return;
    const next=$('d'+e.date).querySelectorAll('.row')[place];
    $('logScroll').scrollTop+=next.getBoundingClientRect().top-top;
  };
  row.onpointerdown=ev=>{held=false;x=ev.clientX;y=ev.clientY;stop();timer=setTimeout(edit,450)};
  row.onpointermove=ev=>{if(Math.abs(ev.clientX-x)>8||Math.abs(ev.clientY-y)>8)stop()};
  row.onpointerup=row.onpointerleave=row.onpointercancel=stop;
  // 꾹 누른 뒤 손을 뗄 때 새 입력칸에 키보드가 뜨지 않게 한다
  row.addEventListener('touchend',ev=>{if(held)ev.preventDefault()},{passive:false});
  row.oncontextmenu=ev=>ev.preventDefault();
  row.onclick=()=>{
    if(held){held=false;return}
    const [brand,machine]=parts(e), u=universal(brand,machine);
    if(!u)return notice('유니버설 종목만 순위가 있습니다.');
    window.showRank?.(u.brand,u.name,sideOf(e));
  };
  return row;
}
function unlock(date){
  const done={...state.done};delete done[date];
  if(date===today()&&!persist({done}))return false;
  editing=date;renderDays();return true;
}
function editRow(date,entry){
  let id=entry?.id??null, [brand,machine]=parts(entry), side=entry?.side===1?1:2;
  const row=el('div','row edit'), box0=el('div','pick'), cells=[];
  const brandBtn=button('brand',null,()=>choose('브랜드',brandOrder(),brand,
    v=>{if(v!==brand){brand=v;machine=''}drawName();save();drawTools();if(!machine)input.focus()},
    v=>persist({catalog:{...state.catalog,[v]:[...MACHINES]}}),remove));
  const input=el('textarea','machine');input.rows=1;input.placeholder='머신 이름';input.setAttribute('aria-label','머신 이름');input.enterKeyHint='next';
  input.value=machine;
  const fullName=()=>[brand,machine].filter(Boolean).join(' ');
  const nameBox=el('div','namebox'), mirror=el('div','mirror');mirror.setAttribute('aria-hidden','true');
  function drawMark(){const on=!!universal(brand,machine);mirror.hidden=!on;input.classList.toggle('uni',on);if(on)withBadge(mirror,machine.trimEnd())}
  const sideBtn=button('side',null,()=>{side=side===1?2:1;drawSide();save();drawTools();bubble(SIDE_NAME[sideKind(brand,machine)][side])});
  sideBtn.onpointerdown=sideBtn.onmousedown=e=>e.preventDefault();
  let tipTimer=null;
  function bubble(text){
    sideBtn.parentNode.querySelector('.side-tip')?.remove();clearTimeout(tipTimer);
    const tip=el('span','side-tip',text);tip.setAttribute('role','status');sideBtn.after(tip);
    tipTimer=setTimeout(()=>tip.remove(),1200);
  }
  function drawSide(){const kind=sideKind(brand,machine);sideBtn.hidden=!kind;if(!kind)return;
    sideBtn.replaceChildren(sideIcon(kind,side));sideBtn.setAttribute('aria-label',SIDE_NAME[kind][side]+' (눌러서 바꾸기)');}
  function drawName(){brandContent(brandBtn,brand,'브랜드 선택');brandBtn.classList.toggle('empty',!brand);input.value=machine;drawMark();drawSide();fit(input)}
  brandContent(brandBtn,brand,'브랜드 선택');brandBtn.classList.toggle('empty',!brand);const brandRow=el('div','brandrow');brandRow.append(brandBtn,sideBtn);
  nameBox.append(input,mirror);box0.append(brandRow,nameBox);row.append(box0);drawMark();drawSide();
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();cells[0].w.focus()}});
  // 키보드에 가려질 때만, 가려진 만큼만 올린다
  input.addEventListener('focus',()=>setTimeout(()=>document.activeElement===input&&keepVisible(row),350));
  // 다 적고 나면 새 이름을 그 브랜드 목록에 기억해 둔다
  input.addEventListener('change',()=>{const v=machine.trim(), list=state.catalog[brand];
    if(v&&list&&!list.some(x=>x.toLowerCase()===v.toLowerCase()))persist({catalog:{...state.catalog,[brand]:[...list,v]}})});
  for(let i=0;i<5;i++){
    const box=el('div','set'), w=el('input','w'), r=el('input','r');
    w.inputMode='decimal';r.inputMode='numeric';
    w.setAttribute('aria-label',`${i+1}세트 무게`);r.setAttribute('aria-label',`${i+1}세트 개수`);
    w.value=entry?.sets[i]?.w??'';r.value=entry?.sets[i]?.r??'';
    const old=entry?.ghost?.[i];
    if(old){w.placeholder=old.w;r.placeholder=old.r;w.classList.add('ghost');r.classList.add('ghost')}
    // 무게는 누르면 지난 값이 적히고, 개수는 비워서 새로 적는다
    w.addEventListener('focus',()=>{if(old?.w&&!w.value){w.value=old.w;save();drawTools();setTimeout(()=>w.select(),0)}});
    r.addEventListener('focus',()=>{if(old?.r)r.placeholder=''});
    r.addEventListener('blur',()=>{if(old?.r)r.placeholder=old.r});
    if(!entry&&i===0){w.placeholder='kg';r.placeholder='회'}
    box.append(w,r);row.append(box);cells.push({w,r});
  }
  const tools=el('div','tools');row.append(tools);
  if(id!==null)row.dataset.id=id;
  row.isEmpty=()=>!fullName()&&!cells.some(c=>c.w.value||c.r.value);
  function save(){
    const data={name:fullName(),brand,machine,side:side===1&&sideKind(brand,machine)?1:undefined,sets:cells.map(c=>({w:c.w.value,r:c.r.value}))};
    const touched=date===current()?{date,at:Date.now()}:state.touched;
    if(id===null){
      if(row.isEmpty())return;
      const made={id:Math.max(Date.now(),...state.entries.map(e=>e.id+1)),date,...data};
      const days=(date===current()||date>today())&&state.days[date]===undefined&&nextSplit(date)?{...state.days,[date]:nextSplit(date)}:state.days;
      if(persist({entries:[...state.entries,made],touched,days}))row.dataset.id=id=made.id;
    }else persist({entries:state.entries.map(e=>e.id===id?{...e,...data}:e),touched});
    sync();row.closest('.day-block')?.refresh();
  }
  function remove(){
    if(!row.isEmpty()&&!confirm(`'${fullName()||'이름 없는 운동'}' 줄을 삭제할까요?`))return;
    if(id===null||persist({entries:state.entries.filter(e=>e.id!==id)})){row.remove();sync()}
  }
  function drawTools(){
    const items=[], typing=document.activeElement===input;
    const tap=(cls,text,fn)=>{const b=button(cls,text,fn);b.onpointerdown=b.onmousedown=e=>e.preventDefault();items.push(b)};
    const key=s=>s.toLowerCase().replace(/\s/g,'');
    if(typing&&key(machine)){
      const pool=brand?machinesOf(brand):[...new Set(Object.values(state.catalog).flat())];
      pool.filter(n=>key(n).includes(key(machine))&&n!==machine)
        .forEach(n=>{tap('',null,()=>{machine=n;drawName();save();drawTools()});
        const b=items.at(-1), text=el('span'), at=n.toLowerCase().indexOf(machine.trim().toLowerCase()), len=machine.trim().length;
        if(at<0)text.textContent=n;else text.append(n.slice(0,at),el('mark','',n.slice(at,at+len)),n.slice(at+len));
        if(universal(brand,n))text.append(badge());b.append(text)});
    }
    const suggesting=items.length>0;
    const p=!suggesting&&machine&&!entry?.ghost&&previous(fullName(),date,id,sideKind(brand,machine)?side:2), canFill=p&&!cells.some(c=>c.w.value||c.r.value);
    if(canFill)tap('chip','지난 기록 채우기',()=>{cells.forEach((c,i)=>{c.w.value=p.sets[i]?.w??'';c.r.value=p.sets[i]?.r??''});save();drawTools()});
    if(!suggesting)tap('chip del','줄 삭제',remove);
    tools.classList.toggle('list',suggesting);
    row.classList.toggle('suggest',!!canFill);
    tools.replaceChildren(...items);
  }
  row.addEventListener('input',e=>{const t=e.target;
    if(t===input){machine=t.value.replace(/\n/g,' ');drawMark();drawSide();fit(t)}else t.value=t.value.replace(',','.').replace(t.classList.contains('w')?/[^0-9.]/g:/[^0-9]/g,'');
    save();drawTools()});
  row.addEventListener('focusin',drawTools);
  return row;
}
// 운동 종료 버튼은 기록이 하나라도 있어야 누를 수 있다
function sync(){document.querySelectorAll('.finish').forEach(b=>b.disabled=!entriesOf(b.dataset.date).length||b.dataset.date>today())}

// 펼쳐 둔 날짜. 운동 중인 날이 아니면 접혀 있는 게 기본이다
const opened=new Set();
// 잡은 줄은 손가락을 따라오고, 나머지는 미끄러지며 자리를 비켜 준다.
// 끄는 동안에는 문서 순서를 바꾸지 않아 터치가 끊기지 않는다
function liftSort(box,items,startY,onDrop){
  const scroller=box.closest('.scroll'), from=items.indexOf(box), s0=scroller.scrollTop;
  const rects=items.map(n=>n.getBoundingClientRect()), mine=rects[from], h=mine.height;
  const min=rects[0].top-mine.top, max=rects.at(-1).bottom-mine.bottom;
  let y=startY, dy=0, to=from, frame=0, live=true;
  box.parentNode.classList.add('sorting');box.classList.add('lifted');
  const place=()=>{
    dy=Math.max(min-12,Math.min(max+12,y-startY+scroller.scrollTop-s0));
    box.style.transform=`translateY(${dy}px)`;
    to=from;
    rects.forEach((r,j)=>{const mid=r.top+r.height/2;
      if(j>from&&mine.bottom+dy>mid)to=Math.max(to,j);
      if(j<from&&mine.top+dy<mid)to=Math.min(to,j)});
    items.forEach((n,j)=>{if(n!==box)n.style.transform=j>from&&j<=to?`translateY(${-h}px)`:j<from&&j>=to?`translateY(${h}px)`:''});
  };
  // 화면 끝에 가까이 가면 천천히 따라 스크롤한다
  const auto=()=>{if(!live)return;
    const top=scroller.querySelector('header').offsetHeight+40, bottom=innerHeight-130;
    const speed=y<top?-Math.min(10,(top-y)/5):y>bottom?Math.min(10,(y-bottom)/5):0;
    if(speed){const was=scroller.scrollTop;scroller.scrollTop+=speed;if(scroller.scrollTop!==was)place()}
    frame=requestAnimationFrame(auto)};
  frame=requestAnimationFrame(auto);
  return {
    move(next){y=next;place()},
    drop(){
      live=false;cancelAnimationFrame(frame);
      const end=to>from?rects[to].bottom-mine.bottom:rects[to].top-mine.top;
      box.classList.add('dropping');box.classList.remove('lifted');box.style.transform=`translateY(${end}px)`;
      setTimeout(()=>{
        box.parentNode?.classList.remove('sorting');box.classList.remove('dropping');
        items.forEach(n=>n.style.transform='');
        if(to>from)items[to].after(box);else if(to<from)items[to].before(box);
        onDrop();
      },260);
    }
  };
}
// 날짜를 톡 누르면 접고 편다. 종목을 꾹 누르면 순서를 바꾼다
function sortable(row){
  let timer=null, drag=null, x=0, y=0;
  const cancel=()=>{clearTimeout(timer);timer=null};
  row.addEventListener('touchstart',e=>{
    // 추천 목록을 누르거나 넘길 때는 줄을 들어 올리지 않는다
    if(drag||e.touches.length>1||e.target.closest?.('.tools')||document.activeElement===e.target&&e.target.matches('input,textarea'))return;
    ({clientX:x,clientY:y}=e.touches[0]);cancel();
    timer=setTimeout(()=>{
      const rows=row.parentNode;if(!row.dataset.id||rows.classList.contains('sorting'))return;
      document.activeElement?.blur?.();navigator.vibrate?.(10);
      drag=liftSort(row,[...rows.children],y,()=>{
        const order=new Map([...rows.children].filter(r=>r.dataset.id).map((r,i)=>[+r.dataset.id,i+1]));
        persist({entries:state.entries.map(v=>order.has(v.id)?{...v,o:order.get(v.id)}:v)})});
    },380);
  },{passive:true});
  row.addEventListener('touchmove',e=>{
    const t=e.touches[0];
    if(!drag){if(Math.abs(t.clientX-x)>8||Math.abs(t.clientY-y)>8)cancel();return}
    e.preventDefault();drag.move(t.clientY);
  },{passive:false});
  const end=e=>{cancel();if(!drag)return;e.preventDefault();drag.drop();drag=null;
    // 손을 뗀 자리의 버튼이 눌리지 않게 한 번 막는다
    const stop=c=>{c.stopPropagation();c.preventDefault()};row.addEventListener('click',stop,{capture:true,once:true});setTimeout(()=>row.removeEventListener('click',stop,true),350)};
  row.addEventListener('touchend',end);row.addEventListener('touchcancel',end);
  row.addEventListener('contextmenu',e=>e.preventDefault());
  return row;
}
// 높이가 흐르듯 늘고 줄면서 내용이 나타나고 사라진다
const EASE='cubic-bezier(.32,.72,0,1)';
function slide(node,open){
  const full={height:node.offsetHeight+'px',opacity:1}, none={height:'0px',opacity:0,paddingTop:0,paddingBottom:0};
  node.style.overflow='hidden';
  const a=node.animate(open?[none,full]:[full,none],{duration:380,easing:EASE,fill:open?'none':'forwards'});
  const done=()=>{if(open)node.style.overflow=''};
  return a.finished.then(done,done);
}
const turnArrow=(sec,open)=>sec.querySelector('.fold s')?.animate([{transform:`rotate(${open?45:135}deg)`},{transform:`rotate(${open?135:45}deg)`}],{duration:380,easing:EASE,fill:open?'none':'forwards'});
// 접힌 날짜를 펴거나, 펼친 날짜를 접는다
function toggleFold(sec,open,build,after){
  if(sec.dataset.busy)return;sec.dataset.busy=1;
  if(open){
    turnArrow(sec,false);sec.querySelector('.edit-day')?.animate([{opacity:1},{opacity:0}],{duration:200,fill:'forwards'});
    slide(sec.querySelector('.day-body'),false).then(()=>{const next=build();sec.replaceWith(next);after?.()});
  }else{
    const next=build();sec.replaceWith(next);turnArrow(next,true);
    next.dataset.busy=1;slide(next.querySelector('.day-body'),true).then(()=>{delete next.dataset.busy;reveal(next);after?.()});
  }
}
// 펼친 내용이 아래에 가려지면 보이는 만큼 끌어올린다
function reveal(sec){
  const box=sec.closest('.scroll'), head=box.querySelector('header').offsetHeight, r=sec.getBoundingClientRect();
  const hidden=r.bottom-(innerHeight-100);
  if(hidden>0)box.scrollBy({top:Math.min(hidden,r.top-head),behavior:'smooth'});
}
const dayLabel=date=>(date.slice(0,4)===today().slice(0,4)?'':date.slice(0,4)+'년 ')+label(date);
// 접을 수 있는 날짜 머리글. 내 기록과 친구 기록이 같이 쓴다
function foldHead(sec,info,count,open,toggle){
  const head=button('fold',null,toggle);head.append(info);
  if(!open)head.append(el('em','',count?`${count}종목`:'기록 없음'));
  head.append(el('s',open?'open':''));head.setAttribute('aria-expanded',open);
  sec.classList.toggle('closed',!open);return head;
}
// date보다 앞선, 같은 분할의 기록이 있는 날들 (최근 순)
function pastDates(date){
  const split=splitOf(date);
  return [...new Set(state.entries.filter(e=>e.date<date&&filled(e)&&state.days[e.date]===split).map(e=>e.date))].sort().reverse().slice(0,5);
}
function notice(text){say(text);setTimeout(()=>say(''),2200)}
function loadLast(date,from){
  const split=splitOf(date);
  // 불러온 뒤 아직 아무것도 안 적은 종목은 다른 날을 고르면 바꿔 준다
  const kept=state.entries.filter(e=>!(e.date===date&&e.ghost&&!filled(e)));
  const same=e=>e.name+'|'+sideOf(e), have=new Set(kept.filter(e=>e.date===date).map(same));
  let id=Math.max(Date.now(),...state.entries.map(e=>e.id+1));
  const made=entriesOf(from).filter(e=>filled(e)&&!have.has(same(e))).map(e=>{const [brand,machine]=parts(e);
    return {id:id++,date,name:e.name,brand,machine,...(e.side===1?{side:1}:{}),sets:Array.from({length:5},()=>({w:'',r:''})),ghost:Array.from({length:5},(_,i)=>({w:e.sets[i]?.w??'',r:e.sets[i]?.r??''}))}});
  if(!made.length){notice('이미 모두 불러왔습니다.');return}
  if(persist({entries:[...kept,...made],days:{...state.days,[date]:split}})){renderDays();toBottomOr(date)}
}
// + 버튼: 톡 누르면 추가, 꾹 누르면 같은 분할의 지난 날들이 옆에 나온다
function addButton(label_,tap,date,load){
  const wrap=el('div','addwrap'), b=button('add round',null,()=>{});
  b.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';b.setAttribute('aria-label',label_);
  const menu=el('div','recall');menu.hidden=true;
  let timer=null, held=false;
  const stop=()=>clearTimeout(timer);
  const outside=e=>{if(!wrap.contains(e.target))close()};
  const close=()=>{menu.hidden=true;document.removeEventListener('pointerdown',outside,true)};
  const show=()=>{
    const split=splitOf(date), dates=split?pastDates(date):[];
    if(!split)return notice('분할을 먼저 선택해 주세요.');
    if(!dates.length)return notice(`불러올 저번 ${split} 기록이 없습니다.`);
    menu.replaceChildren(...dates.map((from,i)=>{
      const item=button('',null,()=>{close();load(from)});
      item.append(el('span','',i?label(from):'저번 운동 불러오기'));
      if(!i)item.append(el('small','',label(from)));
      return item;
    }));
    menu.classList.remove('up');menu.hidden=false;menu.scrollTop=0;
    // 아래 탭 바에 가리면 위로 펼친다
    menu.classList.toggle('up',menu.getBoundingClientRect().bottom>innerHeight-96);
    document.addEventListener('pointerdown',outside,true);navigator.vibrate?.(10);
  };
  b.onpointerdown=e=>{e.preventDefault();held=false;stop();timer=setTimeout(()=>{held=true;show()},450)};
  b.onpointerup=b.onpointerleave=b.onpointercancel=stop;
  b.oncontextmenu=e=>e.preventDefault();
  b.onclick=()=>{if(held){held=false;return}close();tap()};
  menu.onmousedown=e=>e.preventDefault();
  wrap.append(menu,b);return wrap;
}
function dayBlock(date){
  const sec=el('div','day-block'), divider=el('div','divider'), body=el('div','day-body'), rows=el('div'), items=entriesOf(date);
  sec.id='d'+date;
  const info=el('span'), canEdit=editable(date), open=canEdit||opened.has(date), pick=button('split-name',null,()=>pickSplit(date));
  pick.setAttribute('aria-label',label(date)+' 분할 선택');
  sec.refresh=()=>{
    const split=splitOf(date);
    paint(sec,split?colorOf(split):null);
    info.replaceChildren(dayLabel(date));
    if(canEdit){splitLabel(pick,date);info.append(pick);if(working(date))info.append(el('span','now','운동중'))}
    else if(split){const tag=el('span','tag',split);paint(tag,colorOf(split));info.append(' · ',tag)}
    if(!canEdit){if(working(date))info.append(' 운동중');else if(state.done[date])info.append(' 운동 종료')}
    if(date>today())info.append(el('span','plan','미리 작성'));
  };
  sec.refresh();body.append(rows);sec.append(divider,body);
  if(canEdit){
    divider.append(info);
    rows.append(...items.map(e=>sortable(editRow(date,e))));
    if(!items.length)rows.append(sortable(editRow(date)));
    const actions=el('div','actions'), isCurrent=date===current();
    const add=addButton('운동 추가',()=>{
      const last=rows.lastElementChild;
      const row=last?.isEmpty?.()?last:sortable(editRow(date));if(row!==last)rows.append(row);
      row.querySelector('.brand').click()},date,from=>loadLast(date,from));
    const finish=button('finish round',null,()=>{
      document.activeElement.blur();
      if(sec.dataset.busy)return;
      // 불러온 뒤 손대지 않은 종목은 남기지 않는다
      const kept=state.entries.filter(e=>e.date!==date||counts(e)).map(e=>{if(e.date!==date||!e.ghost)return e;const {ghost,...rest}=e;return rest});
      if(!persist({entries:kept,done:{...state.done,[date]:true}}))return;
      // 펼쳐 있던 날짜가 모두 부드럽게 접힌 다음 새로 그린다
      sec.dataset.busy=1;
      Promise.all([...$('days').querySelectorAll('.day-body,.actions')].filter(n=>n.offsetHeight).map(n=>slide(n,false)))
        .then(()=>{editing=null;opened.clear();renderDays();toBottom()})});
    finish.innerHTML='<svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';finish.setAttribute('aria-label',isCurrent?'운동 종료':'수정 완료');
    finish.onpointerdown=e=>e.preventDefault();
    finish.dataset.date=date;finish.disabled=!items.length||date>today();
    actions.append(add,finish);body.append(actions);
  }else{
    divider.append(foldHead(sec,info,items.length,open,()=>{
      if(sec.dataset.busy)return;
      opened.has(date)?opened.delete(date):opened.add(date);
      toggleFold(sec,open,()=>dayBlock(date),updateTitle)}));
    if(open){rows.append(...items.map(lockedRow));
      divider.append(button('edit-day','수정',()=>{if(unlock(date))toBottomOr(date)}))}
  }
  return sec;
}
function allDates(){
  return [...new Set([current(),editing,planning,...Object.keys(state.days).filter(d=>state.days[d]),...state.entries.map(e=>e.date)].filter(Boolean))].sort();
}
// 오래된 날짜가 위, 최근 날짜가 아래
function renderDays(){
  lastSeen=current();
  const all=allDates(), from=Math.max(0,Math.min(all.length-shown,editing?all.indexOf(editing):all.length));
  $('older').hidden=!from;
  $('days').replaceChildren(...all.slice(from).map(dayBlock));
  // 오늘(이후)까지 끝났으면 다음 날 것을 미리 적을 수 있다
  const end=all.at(-1);
  if(end>=today()&&state.done[end]&&!editable(end)){
    const next=nextDay(end), start=()=>{planning=next;renderDays();toBottom()};
    const more=el('div','actions next');
    more.append(addButton(label(next)+' 운동 추가',()=>{start();$('d'+next)?.querySelector('.brand')?.click()},next,from=>{start();loadLast(next,from)}),el('small','',label(next)+' 운동 추가'));
    $('days').append(more);
  }
  document.querySelectorAll('textarea').forEach(fit);
  updateTitle();
}
const headerHeight=()=>document.querySelector('#log header').offsetHeight;
const atBottom=()=>{const s=$('logScroll');return s.clientHeight+s.scrollTop>=s.scrollHeight-60};
function toBottom(){$('logScroll').scrollTop=$('logScroll').scrollHeight;updateTitle()}
function toDate(date){const s=$('d'+date);if(s)$('logScroll').scrollTop+=s.getBoundingClientRect().top-headerHeight()+1;updateTitle(date)}
function toBottomOr(date){date===allDates().at(-1)?toBottom():toDate(date)}
// 큰 제목: 맨 아래에서는 가장 최근 날짜, 위로 올리면 화면 위쪽에 걸린 날짜
function updateTitle(forced){
  const blocks=[...$('days').querySelectorAll('.day-block')];if(!blocks.length)return;
  let block=blocks[0];
  for(const b of blocks){if(b.getBoundingClientRect().top<=headerHeight()+24)block=b}
  if(atBottom())block=blocks.at(-1);
  if(typeof forced==='string')block=$('d'+forced)??block;
  titleDate=block.id.slice(1);
  $('title').textContent=label(titleDate);
  const now=splitOf(titleDate);
  splitLabel($('split'),titleDate);
  paint($('split'),now?colorOf(now):null);
}
$('split').onclick=()=>pickSplit(titleDate);
$('logScroll').addEventListener('scroll',()=>updateTitle(),{passive:true});
$('older').onclick=()=>{const s=$('logScroll'), h=s.scrollHeight;shown+=60;renderDays();s.scrollTop+=s.scrollHeight-h};

function openDate(date){
  if(!entriesOf(date).length&&date!==current())editing=date;
  opened.add(date);tab('log');toBottomOr(date);
}
function showDay(date){
  $('sheetTitle').textContent=label(date)+(state.days[date]?' · '+state.days[date]:'');
  $('sheetClose').textContent='닫기';$('sheetDone').hidden=true;
  const items=entriesOf(date).map(e=>el('div','item',e.name||'이름 없는 운동'));
  $('sheetList').replaceChildren(...(items.length?items:[el('div','item','기록이 없습니다')]),
    button('option add-new',items.length?'기록 탭에서 보기':'이 날짜에 기록하기',()=>{$('sheet').close();openDate(date)}));
  $('sheet').showModal();$('sheet').scrollTop=0;
}
// 분할색 안내. 년도 옆에 붙어 화면을 따라다닌다
function legendNodes(names,color){return names.map(n=>{const s=el('span','',n);paint(s,color(n));return s})}
// 열두 달. 내 캘린더와 친구 캘린더가 같이 쓴다
function monthBlocks(year,has,color,live,onDay){
  return Array.from({length:12},(_,m)=>{
    const block=el('div','month-block'), grid=el('div','grid'), title=el('h3','',`${m+1}월`);
    let count=0;
    for(let i=0;i<new Date(year,m,1).getDay();i++)grid.append(el('span'));
    for(let d=1;d<=new Date(year,m+1,0).getDate();d++){
      const s=iso(new Date(year,m,d)), on=has.has(s);
      const b=button('day'+(on?' has':'')+(on&&live(s)?' live':'')+(s===today()?' today':''),null,()=>onDay(s));
      b.append(el('i','',d));b.dataset.date=s;b.disabled=s>today();
      if(on){count++;paint(b,color(s))}
      grid.append(b);
    }
    if(count)title.append(el('small','',`${count}일 출석`));
    block.dataset.month=m;block.append(title,grid);return block;
  });
}
function renderCal(){
  $('calTitle').textContent=`${calYear}년`;
  const has=new Set(state.entries.filter(e=>counts(e)&&e.date<=today()).map(e=>e.date));
  $('months').replaceChildren(...monthBlocks(calYear,has,s=>colorOf(state.days[s]),s=>s===current()&&!state.done[s],showDay));
  $('legend').replaceChildren(...legendNodes(allSplits(),colorOf));
}
// 올해는 이번 달, 다른 해는 1월부터 보여준다
function showCal(){
  renderCal();
  const s=$('calScroll'), now=new Date();s.scrollTop=0;
  if(calYear===now.getFullYear()&&now.getMonth())s.scrollTop=$('months').children[now.getMonth()].getBoundingClientRect().top-s.querySelector('header').offsetHeight;
}
function chooseYear(year,dates,onPick){
  const this_=new Date().getFullYear(), used=dates.map(d=>+d.slice(0,4));
  const from=Math.min(this_-5,year,...used), to=Math.max(this_+5,year,...used);
  const years=Array.from({length:to-from+1},(_,i)=>`${from+i}년`);
  choose('년도',years,`${year}년`,v=>onPick(parseInt(v)));
}
$('calTitle').onclick=()=>chooseYear(calYear,state.entries.map(e=>e.date),v=>{calYear=v;showCal()});
// 분할 순서도 같은 움직임으로 바꾼다
function dragToSort(handle,box){
  let drag=null;
  handle.onpointerdown=e=>{e.preventDefault();
    const list=$('splits');if(list.classList.contains('sorting'))return;
    // 제목과 맨 아래 입력 줄은 움직이지 않는다
    const items=[...list.children].filter(n=>!n.matches('p')&&!n.classList.contains('last'));
    drag=liftSort(box,items,e.clientY,()=>{
      // 경계 위는 순서대로 도는 분할, 아래는 특수 루틴
      const nodes=[...list.children], cut=nodes.findIndex(c=>c.classList.contains('border'));
      const names=part=>part.map(c=>c.dataset.name).filter(Boolean);
      persist({splits:names(nodes.slice(0,cut)),extras:names(nodes.slice(cut))});renderSplits()});
    try{handle.setPointerCapture(e.pointerId)}catch(err){}};
  handle.onpointermove=e=>drag?.move(e.clientY);
  handle.onpointerup=handle.onpointercancel=()=>{drag?.drop();drag=null};
}
function splitRow(n){
  const box=el('div','item'), input=el('input');
  input.value=n;input.setAttribute('aria-label','분할 이름');
  input.onchange=()=>{const v=input.value.trim();
    if(!v||allSplits().includes(v)){input.value=n;return}
    const rename=list=>list.map(x=>x===n?v:x);
    persist({colors:{...state.colors,[v]:colorOf(n)},splits:rename(state.splits),extras:rename(state.extras),days:Object.fromEntries(Object.entries(state.days).map(([k,x])=>[k,x===n?v:x]))});renderSplits()};
  const dot=button('dot',null,()=>pickColor(n));
  dot.style.setProperty('--c',colorOf(n));dot.setAttribute('aria-label',n+' 색 바꾸기');
  const handle=el('span','handle','≡');handle.setAttribute('aria-label',n+' 순서 바꾸기');
  box.append(dot,input,handle,button('del','삭제',()=>{if(confirm(`'${n}' 분할을 삭제할까요?`)){const drop=list=>list.filter(x=>x!==n);persist({colors:{...state.colors,[n]:colorOf(n)},splits:drop(state.splits),extras:drop(state.extras)});renderSplits()}}));
  box.dataset.name=n;dragToSort(handle,box);return box;
}
function splitAdder(key,placeholder){
  return addRow(placeholder,v=>{if(!allSplits().includes(v)&&persist({[key]:[...state[key],v],colors:{...state.colors,[v]:COLORS.find(c=>!allSplits().some(n=>colorOf(n)===c))??COLORS[0]}}))renderSplits()});
}
function renderSplits(){
  const border=el('div','border'), last=splitAdder('extras','새 특수 루틴 (예: 팔, 유산소)');
  border.append(splitAdder('splits','새 순환 분할 (예: 어깨)'),el('p','group','특수 루틴 · 자동 순서에 들어가지 않음'));
  last.classList.add('last');
  $('splits').replaceChildren(el('p','group','순환 분할 · 위에서부터 반복'),...state.splits.map(splitRow),border,...state.extras.map(splitRow),last);
}
const TABS=['log','cal','friends','set'];
// 색상 막대와 밝기 막대로 직접 고른다
function hslToHex(h,s,l){
  const f=n=>{const k=(n+h/30)%12, v=l/100-s/100*Math.min(l/100,1-l/100)*Math.max(-1,Math.min(k-3,9-k,1));return Math.round(v*255).toString(16).padStart(2,'0')};
  return '#'+f(0)+f(8)+f(4);
}
function hexToHsl(hex){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255), max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min, l=(max+min)/2;
  const h=!d?0:max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;
  return [Math.round(h*60),d?Math.round(d/(1-Math.abs(2*l-1))*100):0,Math.round(l*100)];
}
function pickColor(name){
  $('sheetTitle').textContent=name+' 색';$('sheetClose').textContent='취소';$('sheetDone').hidden=false;
  let [hue,sat,light]=hexToHsl(colorOf(name)), color=colorOf(name);
  sat=100;
  const preview=el('div','preview');
  const slider=(text,min,max,value)=>{const box=el('label','slider',text), input=el('input');input.type='range';input.min=min;input.max=max;input.value=value;box.append(input);return [box,input]};
  const [hueBox,h]=slider('색상',0,359,hue), [lightBox,l]=slider('밝기',0,100,light);
  const show=()=>{
    preview.style.setProperty('--c',color);
    h.style.setProperty('--track',`linear-gradient(90deg,${[0,60,120,180,240,300,360].map(x=>hslToHex(x%360,sat,50)).join()})`);
    l.style.setProperty('--track',`linear-gradient(90deg,${[0,50,100].map(x=>hslToHex(+h.value,sat,x)).join()})`);
  };
  h.oninput=l.oninput=()=>{color=hslToHex(+h.value,sat,+l.value);show()};
  show();
  $('sheetDone').onclick=()=>{persist({colors:{...state.colors,[name]:color}});$('sheet').close();renderSplits();renderDays();renderCal()};
  $('sheetList').replaceChildren(preview,hueBox,lightBox);$('sheet').showModal();$('sheet').scrollTop=0;
}
const PAGE_NAMES={splitPage:'운동 분할',brandPage:'브랜드 목록',backupPage:'백업'};
// 두 단계 들어간 화면과 그 앞 화면
const PARENT={machinePage:'brandPage'};
// 설정 하위 화면은 옆에 붙여 두고 스크롤로 오간다. 손가락으로 밀면 그대로 뒤로 간다
const stack=$('stack');let depth=0, moving=null;
// 순위 화면은 가로 스크롤을 꺼 두어서, 움직임을 한 장면씩 직접 그린다
let gliding=0;
function glide(box,left){
  cancelAnimationFrame(gliding);
  const from=box.scrollLeft, began=performance.now();
  const step=now=>{const p=Math.min(1,Math.max(0,(now-began)/260));box.scrollLeft=from+(left-from)*(1-(1-p)**3);if(p<1)gliding=requestAnimationFrame(step)};
  gliding=requestAnimationFrame(step);
}
const slideTo=(box,i,instant)=>{
  if(!instant&&box.classList.contains('ranking'))return glide(box,i*box.clientWidth);
  if(box.id==='fstack')cancelAnimationFrame(gliding);
  box.scrollTo({left:i*box.clientWidth,behavior:instant?'instant':'smooth'});
};
function showPage(id){
  document.activeElement.blur();page=id;
  if(!id){depth=0;moving=0;slideTo(stack,0);if(!stack.scrollLeft)settle(0);return}
  if(PARENT[id]){depth=2;$('sub2').hidden=false;$('subTitle2').textContent=pageBrand;renderMachines();$('sub2').scrollTop=0}
  else{depth=1;$('sub').hidden=false;$('sub2').hidden=true;$('subTitle').textContent=PAGE_NAMES[id];
    for(const p of Object.keys(PAGE_NAMES))$(p).hidden=p!==id;
    if(id==='splitPage')renderSplits();if(id==='brandPage')renderCatalog();$('sub').scrollTop=0}
  moving=depth;slideTo(stack,depth);
}
// 화면이 멈춘 위치에 맞춰 상태를 정리한다
function settle(i){depth=i;moving=null;$('sub').hidden=i<1;$('sub2').hidden=i<2;page=i===0?null:i===2?page:PARENT[page]??page}
stack.addEventListener('scroll',()=>{
  const at=stack.scrollLeft/stack.clientWidth, i=Math.round(at);
  if(Math.abs(at-i)>.01)return;
  if(moving!==null){if(i===moving)settle(i)}else if(i<depth)settle(i);
},{passive:true});
stack.addEventListener('touchstart',()=>moving=null,{passive:true});
$('back').onclick=()=>showPage(null);
$('back2').onclick=()=>{page=PARENT[page]??page;depth=moving=1;slideTo(stack,1)};
document.querySelectorAll('.nav-row[data-page]').forEach(b=>b.onclick=()=>showPage(b.dataset.page));
// 다크 모드: 누르기 전에는 아이폰 설정을 따른다
const systemDark=matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const dark=state.theme?state.theme==='dark':systemDark.matches;
  document.documentElement.dataset.theme=dark?'dark':'light';
  $('dark').setAttribute('aria-checked',dark);
  document.querySelector('meta[name=theme-color]').content=dark?'#000000':'#ffffff';
}
$('dark').onclick=()=>{const ok=persist({theme:document.documentElement.dataset.theme==='dark'?'light':'dark'});applyTheme();renderDays();renderCal();
  if(ok&&navigator.standalone)say('맨 위 상태바는 앱을 완전히 종료하고 다시 열면 바뀝니다.')};
systemDark.addEventListener('change',()=>{applyTheme();renderDays();renderCal()});
function listRow(text,open,remove){
  const box=el('div','item'), name=button('',text,open??(()=>{}));
  name.style.cssText='flex:1;text-align:left;color:var(--text)';
  box.append(name,button('del','삭제',remove));return box;
}
function addRow(placeholder,add){
  const box=el('div','item'), input=el('input');input.placeholder=placeholder;
  const go=()=>{const v=input.value.trim();if(v)add(v)};
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)go()};
  box.append(input,button('','추가',go));return box;
}
function renderCatalog(){
  const rows=brandOrder().map(brand=>{const row=listRow('',()=>{pageBrand=brand;showPage('machinePage')},()=>{
    if(!confirm(`'${brand}' 브랜드를 목록에서 지울까요? 지난 기록은 남습니다.`))return;
    const next={...state.catalog};delete next[brand];persist({catalog:next});renderCatalog()});
    const name=row.firstElementChild;brandContent(name,brand);name.classList.add('brandline');name.append(el('span','chevron','›'));return row});
  rows.push(addRow('새 브랜드',v=>{if(!state.catalog[v]){persist({catalog:{...state.catalog,[v]:[]}});renderCatalog()}}));
  $('catalog').replaceChildren(...rows);
}
function renderMachines(){
  const list=state.catalog[pageBrand]??[];
  const set=next=>{persist({catalog:{...state.catalog,[pageBrand]:next}});renderMachines()};
  const uni=UNIVERSAL[brandKey(pageBrand)]??[];
  const fixed=uni.map(m=>{const box=el('div','item');const name=el('span','name');box.append(withBadge(name,m));return box});
  const rows=list.filter(m=>!uni.some(x=>norm(x)===norm(m))).map(m=>listRow(m,null,()=>{if(confirm(`'${m}'을(를) 목록에서 지울까요? 지난 기록은 남습니다.`))set(list.filter(x=>x!==m))}));
  rows.push(addRow('새 머신',v=>{if(!list.includes(v))set([...list,v])}));
  $('machines').replaceChildren(...fixed,...rows);
}
const pager=$('pager'), nav=document.querySelector('nav');
let heading=null, dragging=false;
const LAST=TABS.length-1;
const movePill=x=>$('pill').style.transform=`translateX(${x*100}%)`;
const mark=id=>document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===id));
// 탭에 들어올 때 내용을 새로 그린다. 보던 위치는 유지한다
function refresh(id){
  if(id==='friends'){window.renderFriends?.();return}
  const s=$(id==='log'?'logScroll':'calScroll'), y=s.scrollTop;
  if(id==='log'){renderDays();s.scrollTop=y;updateTitle()}else if(id==='cal'){renderCal();s.scrollTop=y}
}
function enter(id){
  if(id===tabId)return;
  document.activeElement.blur();say('');tabId=id;mark(id);refresh(id);
}
function tab(id){
  const i=TABS.indexOf(id), again=id===tabId;
  enter(id);
  if(id==='log'){renderDays();toBottom()}
  else if(id==='cal'){calYear=new Date().getFullYear();showCal()}
  else if(id==='friends'){if(again)window.friendHome?.()}
  else if(again&&depth)showPage(null);
  // 손으로 넘기지 않는 화면이라 바로 옮긴다 (아이폰에서는 부드러운 이동이 멈춰 버리는 일이 있다)
  heading=i;slideTo(pager,i,true);
  if(Math.abs(pager.scrollLeft-i*pager.clientWidth)<1){heading=null;movePill(i)}
}
pager.addEventListener('scroll',e=>{
  if(e.target!==pager||!pager.clientWidth)return;
  const at=pager.scrollLeft/pager.clientWidth;
  if(!dragging)movePill(at);
  if(heading!==null){if(Math.abs(at-heading)<.01)heading=null;return}
  enter(TABS[Math.round(at)]);
},{passive:true});
pager.addEventListener('touchstart',()=>heading=null,{passive:true});
document.querySelectorAll('nav button').forEach(b=>b.onclick=e=>{if(e.detail===0)tab(b.dataset.tab)});
// 하단 탭: 누르거나, 누른 채 옆으로 밀어서 이동
const slot=x=>{const r=nav.getBoundingClientRect();return Math.max(0,Math.min(LAST,(x-r.left-5)/((r.width-10)/TABS.length)-.5))};
nav.onpointerdown=e=>{dragging=true;try{nav.setPointerCapture(e.pointerId)}catch(err){}};
nav.onpointermove=e=>{if(!dragging)return;nav.classList.add('drag');movePill(slot(e.clientX))};
nav.onpointerup=e=>{if(!dragging)return;dragging=false;nav.classList.remove('drag');const i=Math.round(slot(e.clientX));movePill(i);tab(TABS[i])};
nav.onpointercancel=()=>{dragging=false;nav.classList.remove('drag');movePill(TABS.indexOf(tabId))};
$('sheetClose').onclick=()=>$('sheet').close();
$('sheet').onclick=e=>{if(e.target===$('sheet'))$('sheet').close()};
$('export').onclick=async()=>{
  const {touched,...data}=state;
  const file=new File([JSON.stringify(data,null,1)],`운동기록_${today()}.json`,{type:'application/json'});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(e){}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const data=JSON.parse(await f.text()), list=data.entries;
    if(!Array.isArray(list)||!list.every(x=>x.id&&typeof x.name==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&Array.isArray(x.sets)))throw 0;
    if(!confirm(`백업의 기록 ${list.length}개로 바꿀까요? 지금 기록 ${state.entries.length}개는 사라집니다.`))return;
    broken=false;
    if(persist({theme:data.theme??state.theme,entries:list,splits:Array.isArray(data.splits)?data.splits:state.splits,extras:Array.isArray(data.extras)?data.extras:[],days:data.days??{},done:data.done??{},touched:null,catalog:data.catalog??state.catalog,colors:data.colors??state.colors})){shortenBrands();addUniversalBrands();persist({});editing=null;applyTheme();renderDays();renderCal();toBottom();alert('복원했습니다.')}
  }catch(err){alert('이 앱의 백업 파일이 아닙니다.')}
};
// 탭 바는 키보드가 실제로 올라와 있을 때만 숨긴다. 그래야 숨은 채로 남지 않는다
const view=window.visualViewport;let full=view?view.height:innerHeight;
function keyboard(){
  if(!view)return;
  full=Math.max(full,view.height);
  const typing=!!document.activeElement?.matches('input:not([type=range]),textarea,[contenteditable]')&&full-view.height>150;
  document.body.classList.toggle('typing',typing);
  if(!typing)scrollTo(0,0);
}
view?.addEventListener('resize',keyboard);
document.addEventListener('focusin',keyboard);
document.addEventListener('focusout',()=>setTimeout(keyboard,50));
// 다른 앱에 다녀오면 화면 상태를 처음부터 다시 맞춘다
function wake(){
  document.activeElement?.blur?.();document.body.classList.remove('typing');
  dragging=false;nav.classList.remove('drag');heading=moving=null;
  scrollTo(0,0);
  for(const s of document.querySelectorAll('.scroll')){const y=s.scrollTop;s.style.overflowY='hidden';void s.offsetHeight;s.style.overflowY='';s.scrollTop=y}
  const i=TABS.indexOf(tabId);slideTo(pager,i,true);movePill(i);slideTo(stack,depth,true);
  if(lastSeen!==current()){editing=null;tab('log')}
}
document.addEventListener('visibilitychange',()=>document.hidden?document.activeElement?.blur?.():wake());
addEventListener('pageshow',e=>{if(e.persisted)wake()});
addEventListener('resize',()=>{const i=TABS.indexOf(tabId);slideTo(pager,i,true);slideTo(stack,depth,true)});
// 아이폰에서 누를 때 반응(:active)이 보이게 한다
document.addEventListener('touchstart',()=>{},{passive:true});
function keepVisible(node){
  const box=node.closest('.scroll');if(!view||!box)return;
  const r=node.getBoundingClientRect(), need=r.bottom+12-(view.offsetTop+view.height);
  if(need>0)box.scrollBy({top:Math.min(need,r.top-box.querySelector('header').offsetHeight),behavior:'smooth'});
}
for(const root of [$('app'),$('chat'),$('sheet')])root.addEventListener('click',e=>{
  const now=document.activeElement;
  if(!now?.matches('input,textarea,[contenteditable]')||e.target.closest('input,textarea,[contenteditable],button,.tools,.composer,.presets,.compose,.item,.row:not(.edit)'))return;
  now.blur();
});
history.scrollRestoration='manual';
applyTheme();renderDays();showCal();requestAnimationFrame(toBottom);
if(broken)say('저장된 기록을 읽지 못했습니다. 백업에서 복원해 주세요.');
navigator.storage?.persist?.();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
