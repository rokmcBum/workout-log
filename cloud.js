// 친구 기능. 기록을 서버(Supabase)에 올려 두고, 서로 수락한 친구끼리 본다.
// 서버 주소가 없거나 친구 기능을 시작하지 않았으면 아무것도 보내지 않는다.
const CKEY='gym.cloud';
let cloud=null;try{cloud=JSON.parse(localStorage.getItem(CKEY))}catch(e){}
const cloudOn=()=>!!(CLOUD.url&&CLOUD.key);
const saveCloud=()=>cloud?localStorage.setItem(CKEY,JSON.stringify(cloud)):localStorage.removeItem(CKEY);
const fail=async r=>{const j=await r.json().catch(()=>({}));return Object.assign(new Error(j.msg||j.message||j.error_description||String(r.status)),{status:r.status,code:j.code||j.error_code})};

// 로그인 없이 기기마다 익명 계정을 하나 만든다
async function auth(path,body){
  const r=await fetch(`${CLOUD.url}/auth/v1/${path}`,{method:'POST',headers:{apikey:CLOUD.key,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw await fail(r);
  const j=await r.json();
  return {access:j.access_token,refresh:j.refresh_token,until:Date.now()+j.expires_in*1000,uid:j.user.id};
}
let refreshing=null;
async function token(){
  if(!cloud?.session)throw new Error('no session');
  if(cloud.session.until-Date.now()>60e3)return cloud.session.access;
  refreshing??=auth('token?grant_type=refresh_token',{refresh_token:cloud.session.refresh})
    .then(s=>{cloud.session=s;saveCloud()}).finally(()=>refreshing=null);
  await refreshing;return cloud.session.access;
}
async function api(method,path,body,prefer){
  const r=await fetch(`${CLOUD.url}/rest/v1/${path}`,{method,body:body===undefined?undefined:JSON.stringify(body),
    headers:{apikey:CLOUD.key,Authorization:'Bearer '+await token(),'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})}});
  if(!r.ok)throw await fail(r);
  return r.status===204?null:r.json().catch(()=>null);
}

// 기록이 바뀌면 잠깐 모았다가 통째로 올린다. 못 올린 건 표시해 두고 다음에 다시 올린다
let timer=null, uploading=false, rev=0;
function cloudDirty(){
  if(!cloud?.code)return;
  rev++;if(!cloud.dirty){cloud.dirty=true;saveCloud()}
  clearTimeout(timer);timer=setTimeout(upload,3000);
}
async function upload(){
  clearTimeout(timer);
  if(!cloudOn()||!cloud?.code||!cloud.dirty||uploading||!navigator.onLine)return;
  uploading=true;const at=rev;
  try{
    const {entries,splits,extras,days,done,colors}=state;
    await api('POST','logs?on_conflict=user_id',{user_id:cloud.session.uid,data:{entries,splits,extras,days,done,colors},
      last_date:entries.map(e=>e.date).sort().pop()??null,updated_at:new Date().toISOString()},'resolution=merge-duplicates,return=minimal');
    if(cloud&&at===rev){cloud.dirty=false;saveCloud()}
  }catch(e){}
  uploading=false;
  if(cloud?.dirty&&at!==rev)timer=setTimeout(upload,3000);
}
addEventListener('online',upload);
document.addEventListener('visibilitychange',upload);

const why=e=>e.status===404||e.code==='PGRST205'||e.code==='42703'?'서버 업데이트가 필요합니다.':/anonymous/i.test(e.message)?'서버에서 익명 가입이 꺼져 있습니다.':!navigator.onLine||e instanceof TypeError?'인터넷 연결을 확인해 주세요.':'잠시 후 다시 시도해 주세요.';
async function join(nickname){
  if(!cloud?.session){cloud={session:await auth('signup',{data:{},gotrue_meta_security:{}})};saveCloud()}
  let me;
  // 코드가 드물게 겹치면 다시 뽑는다
  for(let i=0;!me;i++){try{[me]=await api('POST','profiles',{nickname},'return=representation')}catch(e){if(e.code!=='23505'||i>=3)throw e}}
  cloud.nickname=me.nickname;cloud.code=me.code;cloud.dirty=true;saveCloud();upload();
}
async function leave(){
  await api('DELETE',`profiles?id=eq.${cloud.session.uid}`);
  (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription().then(s=>s?.unsubscribe());
  cloud=null;saveCloud();
}
async function loadFriends(){
  const me=cloud.session.uid, links=await api('GET','friendships?select=requester,addressee,accepted');
  const other=l=>l.requester===me?l.addressee:l.requester, ids=[...new Set(links.map(other))];
  const friendIds=links.filter(l=>l.accepted).map(other);
  const [people,logs]=await Promise.all([ids.length?profiles(ids):[],friendIds.length?api('GET',`logs?select=user_id,data&user_id=in.(${friendIds})`):[]]);
  return links.map(l=>{const p=people.find(p=>p.id===other(l));return {id:other(l),kind:l.accepted?'friend':l.requester===me?'sent':'incoming',
    nickname:p?.nickname??'알 수 없음',avatar:p?.avatar,data:logs.find(x=>x.user_id===other(l))?.data??{}}});
}
// 서버를 아직 업데이트하지 않았으면 사진 칸이 없으므로 이름만 읽는다
const profiles=ids=>api('GET',`profiles?select=id,nickname,avatar&id=in.(${ids})`).catch(()=>api('GET',`profiles?select=id,nickname&id=in.(${ids})`));
const unlink=id=>{const me=cloud.session.uid;return api('DELETE',`friendships?or=(and(requester.eq.${me},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${me}))`)};
const isDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s);

// ── 친구 탭 ──
const ICON={
  add:'<circle cx="10" cy="8" r="4"/><path d="M3 20a7 7 0 0 1 14 0M19 7v6M16 10h6"/>',
  log:'<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
  cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  msg:'<path d="M12 4c5 0 9 3.200 9 7.500S17 19 12 19a11 11 0 0 1-2.500-.300L4.500 21l1.200-4C4 15.600 3 13.700 3 11.500 3 7.200 7 4 12 4z"/>'
};
const iconButton=(cls,icon,text,fn)=>{const b=button(cls,null,fn);b.innerHTML=`<svg viewBox="0 0 24 24">${ICON[icon]}</svg>`;b.setAttribute('aria-label',text);return b};
// 사진은 앱이 만든 작은 이미지 형식만 보여준다
const avatar=(p,cls='')=>{
  if(/^data:image\/(jpeg|png);base64,[\w+/=]+$/.test(p.avatar??'')){const i=el('img','avatar '+cls);i.src=p.avatar;i.alt='';return i}
  return el('span','avatar '+cls,[...(p.nickname??'?')][0]);
};
let people=[], unread=new Set(), drawn=0, friendView=null, friendShown=30, friendYear;
const myProfile=()=>({nickname:cloud.nickname,avatar:cloud.avatar});

function sheet(title,...nodes){
  $('sheetTitle').textContent=title;$('sheetClose').textContent='닫기';$('sheetDone').hidden=true;
  $('sheetList').replaceChildren(...nodes);
  if(!$('sheet').open){$('sheet').showModal();document.activeElement.blur()}
  $('sheet').scrollTop=0;
}

// 오늘 예정 분할: 친구가 정해 둔 값이 없으면 마지막 운동의 다음 순서
function planOf(d){
  const t=today(), days=d.days??{}, splits=Array.isArray(d.splits)?d.splits:[], entries=Array.isArray(d.entries)?d.entries:[];
  let name=days[t];
  if(name===undefined){
    const last=entries.map(e=>e?.date).filter(x=>isDate(x)&&x<t&&splits.includes(days[x])).sort().pop();
    name=last?splits[(splits.indexOf(days[last])+1)%splits.length]:'';
  }
  if(typeof name!=='string'||!name)return null;
  const c=d.colors?.[name];
  const busy=entries.some(e=>e?.date===t&&e.sets?.some?.(s=>s?.r));
  return {text:name+(d.done?.[t]?' 운동 종료':busy?' 운동중':' 예정'),color:/^#[0-9a-f]{6}$/i.test(c)?c:null};
}

function renderFriends(note){
  const box=$('friendHome'), turn=++drawn;
  const header=(...nodes)=>{const h=el('header'), row=el('div','me');row.append(...nodes);h.append(row);return h};
  if(!cloudOn()){box.replaceChildren(header(el('b','','친구')),el('p','note','아직 서버가 연결되지 않아 친구 기능을 쓸 수 없습니다.'));return}
  if(!cloud?.code){
    const line=el('div','item'), input=el('input');input.placeholder='닉네임';input.maxLength=20;input.setAttribute('aria-label','닉네임');
    const start=button('','시작',async()=>{const v=input.value.trim();if(!v)return;start.disabled=true;
      try{await join(v);renderFriends()}catch(e){renderFriends(why(e))}});
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)start.click()};
    line.append(input,start);
    const title=el('h1','','친구'), head=el('header');head.append(title);
    box.replaceChildren(head,line,el('p','note','시작하면 이 아이폰의 운동 기록이 서버에 올라가고, 서로 친구가 된 사람이 볼 수 있습니다.'),...(note?[el('p','note',note)]:[]));
    return;
  }
  const who=button('who',null,profileSheet);who.append(avatar(myProfile(),'big'),el('span','',cloud.nickname));
  const list=el('div');
  const draw=()=>drawList(list);
  const rank=button('rank-menu',null,openRank), cup=el('span','cup');cup.innerHTML='<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4"/></svg>';
  const words=el('span');words.append(el('b','','순위'));rank.append(cup,words,el('em','','›'));
  box.replaceChildren(header(who,iconButton('round','add','친구 추가',addSheet)),...(note?[el('p','note',note)]:[]),pushBanner(),rank,list);
  if(people.length)draw();else list.append(el('p','note','불러오는 중…'));
  loadFriends().then(all=>{if(turn!==drawn)return;people=all;draw();checkUnread();openPending()})
    .catch(e=>{if(turn===drawn)list.replaceChildren(el('p','note','친구 목록을 불러오지 못했습니다. '+why(e)))});
}
const act=async(b,fn)=>{b.disabled=true;try{await fn()}catch(e){renderFriends(why(e))}b.disabled=false};

function drawList(list){
  const favs=new Set(cloud.favs??[]), group=t=>el('p','group',t);
  const byName=(a,b)=>favs.has(b.id)-favs.has(a.id)||a.nickname.localeCompare(b.nickname,'ko');
  const of=kind=>people.filter(f=>f.kind===kind).sort(byName);
  const request=(f,text,...buttons)=>{const line=el('div','item'), name=el('span','name',f.nickname);if(text)name.append(el('small','',text));line.append(avatar(f),name,...buttons);return line};
  const incoming=of('incoming').map(f=>{const ok=button('','수락',()=>act(ok,async()=>{
      await api('PATCH',`friendships?requester=eq.${f.id}&addressee=eq.${cloud.session.uid}`,{accepted:true});people=[];renderFriends()}));
    const no=button('del','거절',()=>act(no,async()=>{await unlink(f.id);people=[];renderFriends()}));return request(f,'',ok,no)});
  const friends=of('friend').map(f=>{
    const line=el('div','friend'), info=button('info',null,()=>friendSheet(f)), text=el('span'), plan=planOf(f.data);
    text.append(el('b','',f.nickname));
    if(plan){const s=el('small','',plan.text);if(plan.color)s.style.setProperty('--split',plan.color);text.append(s)}
    info.append(avatar(f),text);
    const acts=el('div','acts'), mail=el('div','acts solo');
    acts.append(iconButton('act','log',f.nickname+' 기록',()=>openFriend(f,'log')),
      iconButton('act','cal',f.nickname+' 캘린더',()=>openFriend(f,'cal')));
    mail.append(iconButton('act'+(unread.has(f.id)?' new':''),'msg',f.nickname+' 메시지',()=>chat(f)));
    line.append(info,acts,mail);line.dataset.fav=favs.has(f.id)?'1':'';
    return line});
  const starred=friends.filter(x=>x.dataset.fav), others=friends.filter(x=>!x.dataset.fav);
  const sent=of('sent').map(f=>request(f,'수락 기다리는 중',button('del','취소',async()=>{await unlink(f.id);people=[];renderFriends()})));
  list.replaceChildren(...(incoming.length?[group('받은 요청'),...incoming]:[]),...(starred.length?[group('★ 즐겨찾기'),...starred]:[]),...(others.length||!friends.length?[group('친구')]:[]),
    ...(friends.length?others:[el('p','note','아직 친구가 없습니다. 오른쪽 위 버튼으로 추가해 보세요.')]),...(sent.length?[group('보낸 요청'),...sent]:[]));
}

function friendSheet(f){
  const on=(cloud.favs??[]).includes(f.id);
  sheet(f.nickname,avatar(f,'huge'),button('option add-new',on?'☆ 즐겨찾기 해제':'★ 즐겨찾기에 추가',()=>{
      cloud.favs=on?cloud.favs.filter(x=>x!==f.id):[...(cloud.favs??[]),f.id];saveCloud();$('sheet').close();renderFriends()}),button('option del','친구 삭제',async()=>{
    if(!confirm(`'${f.nickname}' 님을 친구에서 삭제할까요?`))return;
    try{await unlink(f.id);people=[];$('sheet').close();renderFriends()}catch(e){alert(why(e))}}));
}

function addSheet(){
  const copy=button('','복사',async()=>{try{await navigator.clipboard.writeText(cloud.code);copy.textContent='복사됨'}catch(e){}});
  const foot=el('div','sheet-foot');foot.append(copy);
  if(navigator.share)foot.append(button('','공유',()=>navigator.share({text:`SBL 친구 초대 코드: ${cloud.code}`}).catch(()=>{})));
  const line=el('div','compose'), code=el('input'), result=el('p','note');
  code.placeholder='친구의 초대 코드';code.maxLength=6;code.autocapitalize='characters';code.setAttribute('aria-label','친구 코드');
  const send=button('pill','요청',async()=>{const v=code.value.trim().toUpperCase();if(!v)return;send.disabled=true;
    try{const r=await api('POST','rpc/request_friend',{friend_code:v});
      result.textContent={not_found:'그 코드를 쓰는 사람이 없습니다.',self:'내 코드입니다.',requested:'친구 요청을 보냈습니다.',accepted:'친구가 되었습니다.'}[r];
      code.value='';people=[];renderFriends()}catch(e){result.textContent=why(e)}send.disabled=false});
  code.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)send.click()};
  line.append(code,send);
  sheet('친구 추가',el('p','group','내 초대 코드'),el('span','bigcode',cloud.code),foot,el('p','group','코드 입력하기'),line,result);
}

// 사진은 가운데를 정사각형으로 잘라 작게 줄여 올린다
async function setPhoto(file){
  const url=URL.createObjectURL(file), img=new Image();img.src=url;
  try{await img.decode()}finally{URL.revokeObjectURL(url)}
  const side=Math.min(img.naturalWidth,img.naturalHeight), c=document.createElement('canvas');c.width=c.height=192;
  c.getContext('2d').drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,192,192);
  const data=c.toDataURL('image/jpeg',.8);
  await api('PATCH',`profiles?id=eq.${cloud.session.uid}`,{avatar:data});cloud.avatar=data;saveCloud();
}
function profileSheet(){
  const file=el('input');file.type='file';file.accept='image/*';file.hidden=true;
  const result=el('p','note');
  file.onchange=async()=>{if(!file.files[0])return;result.textContent='올리는 중…';
    try{await setPhoto(file.files[0]);profileSheet();renderFriends()}catch(e){result.textContent='사진을 바꾸지 못했습니다. '+why(e)}};
  const line=el('div','compose'), name=el('input');name.value=cloud.nickname;name.maxLength=20;name.setAttribute('aria-label','내 닉네임');
  const save=button('pill','저장',async()=>{const v=name.value.trim();if(!v)return;
    try{await api('PATCH',`profiles?id=eq.${cloud.session.uid}`,{nickname:v});cloud.nickname=v;saveCloud();result.textContent='저장했습니다.';renderFriends()}catch(e){result.textContent=why(e)}});
  line.append(name,save);
  sheet('내 프로필',avatar(myProfile(),'huge'),button('option add-new','사진 바꾸기',()=>file.click()),file,line,result,
    button('option del','친구 기능 끄기',async()=>{
      if(!confirm('서버에 올린 내 기록, 친구 목록, 메시지를 지울까요? 이 아이폰의 기록은 그대로 남습니다.'))return;
      try{await leave();people=[];unread.clear();showBadge();$('sheet').close();renderFriends()}catch(e){result.textContent=why(e)}}));
}

// ── 친구의 기록과 캘린더: 옆 화면으로 밀려 들어온다 ──
const fstack=$('fstack');let fopen=false, fmoving=false, fdepth=0;
const friendOpened=new Set();
function openFriend(f,mode){
  $('rankTabs').hidden=true;fstack.classList.remove('ranking');
  friendView={...f,mode};friendShown=60;friendYear=new Date().getFullYear();friendOpened.clear();
  // 운동이 안 끝난 오늘은 펼친 채로 시작한다. 그 뒤로는 누른 대로 접고 편다
  if(!f.data.done?.[today()])friendOpened.add(today());
  const v=$('friendView');v.hidden=false;$('friendViewTitle').textContent=f.nickname;
  v.querySelector('.calhead').hidden=$('friendWeek').hidden=mode!=='cal';
  $('friendCols').hidden=mode!=='log';v.scrollTop=0;
  goFriend(1);renderFriendView(true);
}
// ── 순위: 유니버설 종목마다 한 사람의 최고 무게(같으면 개수) 하나만 ──
let rankBrand='프리웨이트';
function bests(brand,name,side=2){
  const sided=!!sideKind(brand,name);
  const out=[];
  const add=(who,entries)=>{let best=null;
    for(const e of entries){
      const [b,m]=parts(e), u=universal(typeof b==='string'?b:'',typeof m==='string'?m:'');
      if(!u||u.brand!==brand||u.name!==name||sided&&(e.side===1?1:2)!==side||e.date>today()||!Array.isArray(e.sets))continue;
      for(const s of e.sets){const w=Number(s?.w)||0, r=Number(s?.r)||0;
        if(r>0&&(!best||w>best.w||w===best.w&&r>best.r))best={w,r,date:e.date}}
    }
    if(best)out.push({...who,...best})};
  add({...myProfile(),me:true},state.entries);
  for(const f of people.filter(f=>f.kind==='friend'))add(f,theirEntries(f.data));
  out.sort((a,b)=>b.w-a.w||b.r-a.r||a.nickname.localeCompare(b.nickname,'ko'));
  out.forEach((x,i)=>x.rank=i&&out[i-1].w===x.w&&out[i-1].r===x.r?out[i-1].rank:i+1);
  return out;
}
function record(x){
  const line=el('span','score');
  if(x.w)line.append(el('strong','',x.w),el('i','','×'));
  line.append(el('span','',x.r));return line;
}
let rankName=null, rankSide=2;
function renderRankDetail(){
  const kind=sideKind(rankBrand,rankName), box=$('rankSides');box.hidden=!kind;
  if(kind)box.replaceChildren(...[1,2].map(n=>{const b=button(n===rankSide?'on':'',null,()=>{rankSide=n;renderRankDetail()});
    b.append(sideIcon(kind,n),el('span','',SIDE_NAME[kind][n]));b.setAttribute('aria-pressed',n===rankSide);return b}));
  const rows=bests(rankBrand,rankName,rankSide).map(x=>{const line=el('div','rank-row'+(x.me?' me-row':''));
    const who=el('span','who-name',x.nickname);who.append(el('small','',label(x.date)));
    line.append(el('i','medal m'+x.rank,x.rank),avatar(x),who,record(x));return line});
  withBadge($('rankTitle'),rankName);brandContent($('rankSub'),rankBrand);
  $('rankBody').replaceChildren(...(rows.length?rows:[el('p','note','아직 기록이 없습니다.')]));
}
function openRankDetail(name){
  rankReturn=null;
  rankName=name;rankSide=2;const v=$('rankView');v.hidden=false;renderRankDetail();v.scrollTop=0;
  goFriend(2);
}
function renderRank(){
  const brands=BRANDS.filter(b=>UNIVERSAL[b]);
  const chips=brands.map(b=>{const c=button('brandline'+(b===rankBrand?' on':''),null,()=>{rankBrand=b;renderRank()});brandContent(c,b);return c});
  const tabs=$('rankTabs'), x=tabs.scrollLeft;tabs.replaceChildren(...chips);tabs.scrollLeft=x;
  $('friendBody').replaceChildren(...UNIVERSAL[rankBrand].map(name=>{
    const top=bests(rankBrand,name)[0], line=button('rank-item',null,()=>openRankDetail(name)), first=el('span','first');
    if(top){const who=el('small','',`1위 ${top.nickname}`);first.append(who,record(top))}else first.append(el('small','','기록 없음'));
    line.append(withBadge(el('b'),name),first,el('em','','›'));return line}));
}
function openRank(){
  friendView={mode:'rank'};
  const v=$('friendView');v.hidden=false;$('friendViewTitle').textContent='순위';
  v.querySelector('.calhead').hidden=$('friendWeek').hidden=$('friendCols').hidden=true;
  $('rankTabs').hidden=false;v.scrollTop=0;fstack.classList.add('ranking');
  renderRank();goFriend(1);
  if(!people.length)loadFriends().then(all=>{people=all;if(friendView.mode==='rank'){renderRank();if(!$('rankView').hidden)renderRankDetail()}}).catch(()=>{});
}
function goFriend(depth){fopen=true;fdepth=depth;fmoving=true;if(depth<2)$('rankView').hidden=true;slideTo(fstack,depth)}
let rankReturn=null;
function showRank(brand,name,side){
  if(!cloudOn()||!cloud?.code)return notice('친구 탭에서 친구 기능을 시작하면 순위를 볼 수 있습니다.');
  const at=$('logScroll').scrollTop;
  tab('friends');
  rankBrand=brand;openRank();openRankDetail(name);rankSide=side;renderRankDetail();
  slideTo(fstack,2,true);rankReturn=at;
}
function friendHome(){rankReturn=null;closeChat();if(!fopen)return;fdepth=0;fmoving=false;slideTo(fstack,0)}
fstack.addEventListener('scroll',()=>{
  const at=fstack.scrollLeft/fstack.clientWidth, i=Math.round(at);
  if(Math.abs(at-i)>.01)return;
  if(fmoving){if(i===fdepth)fmoving=false;return}
  fdepth=i;if(i<2)$('rankView').hidden=true;
  if(i<1){fopen=false;$('friendView').hidden=true}
},{passive:true});
fstack.addEventListener('touchstart',()=>fmoving=false,{passive:true});
$('friendBack').onclick=friendHome;
$('rankBack').onclick=()=>{
  if(rankReturn!==null){const at=rankReturn;friendHome();slideTo(fstack,0,true);tab('log');$('logScroll').scrollTop=at;updateTitle();return}
  renderRank();fdepth=1;fmoving=true;slideTo(fstack,1);setTimeout(()=>{if(fdepth===1)$('rankView').hidden=true},450)};

// 남이 올린 내용이므로 모양이 맞는 줄만 그린다
const theirEntries=d=>(Array.isArray(d.entries)?d.entries:[]).filter(e=>e&&typeof e.name==='string'&&isDate(e.date));
// 친구가 색을 따로 정하지 않은 분할은 내 화면과 같은 규칙으로 순서대로 색을 준다
const theirColor=(d,name)=>{const c=d.colors?.[name], i=Array.isArray(d.splits)?d.splits.indexOf(name):-1;
  return typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)?c:i>=0?COLORS[i%COLORS.length]:GRAY};
const theirSplit=(d,date)=>typeof d.days?.[date]==='string'?d.days[date]:'';
const columns=()=>{const c=el('div','cols');c.append(...['머신',1,2,3,4,5].map(t=>el('span','',t)));return c};
function theirDay(d,entries,date,alwaysOpen){
  const sec=el('div','day-block'), divider=el('div','divider'), info=el('span'), rows=el('div'), split=theirSplit(d,date);
  const items=entries.filter(e=>e.date===date).sort((a,b)=>orderOf(a)-orderOf(b));
  const open=alwaysOpen||friendOpened.has(date);
  info.append(dayLabel(date));
  if(split){const tag=el('span','tag',split);paint(tag,theirColor(d,split));paint(sec,theirColor(d,split));info.append(' · ',tag)}
  if(alwaysOpen)divider.append(info);
  else divider.append(foldHead(sec,info,items.length,open,()=>{
    if(sec.dataset.busy)return;friendOpened.has(date)?friendOpened.delete(date):friendOpened.add(date);toggleFold(sec,open,()=>theirDay(d,entries,date))}));
  if(open)rows.append(...items.map(staticRow));
  const body=el('div','day-body');body.append(rows);sec.append(divider,body);return sec;
}
// 기록은 내 기록 탭처럼 오래된 날이 위, 최근이 아래. 캘린더도 내 것과 같은 모양
function renderFriendView(first){
  const f=friendView, d=f.data, entries=theirEntries(d), body=$('friendBody'), v=$('friendView');
  if(f.mode==='log'){
    const dates=[...new Set(entries.map(e=>e.date))].sort();
    if(!dates.length){body.replaceChildren(el('p','note','아직 기록이 없습니다.'));return}
    const more=[];
    if(dates.length>friendShown){const b=button('','이전 기록 더 보기',()=>{const h=v.scrollHeight;friendShown+=60;renderFriendView();v.scrollTop+=v.scrollHeight-h});b.style.cssText='width:100%;padding:14px';more.push(b)}
    body.replaceChildren(...more,...dates.slice(-friendShown).map(date=>theirDay(d,entries,date)));
    if(first)v.scrollTop=v.scrollHeight;return;
  }
  const has=new Set(entries.map(e=>e.date));
  const months=monthBlocks(friendYear,has,s=>theirColor(d,theirSplit(d,s)),()=>false,s=>
    sheet(label(s),...(has.has(s)?[columns(),theirDay(d,entries,s,true)]:[el('p','note','기록이 없습니다.')])));
  const names=[...(Array.isArray(d.splits)?d.splits:[]),...(Array.isArray(d.extras)?d.extras:[])].filter(n=>typeof n==='string'&&n);
  $('friendYear').textContent=friendYear+'년';
  $('friendLegend').replaceChildren(...legendNodes(names,n=>theirColor(d,n)));
  body.replaceChildren(...months);
  const now=new Date();v.scrollTop=0;
  if(friendYear===now.getFullYear()&&now.getMonth())v.scrollTop=months[now.getMonth()].getBoundingClientRect().top-v.querySelector('header').offsetHeight;
}
$('friendYear').onclick=()=>chooseYear(friendYear,theirEntries(friendView.data).map(e=>e.date),y=>{friendYear=y;renderFriendView()});

// ── 메시지: 화면 전체를 쓰는 대화 페이지 ──
const PRESETS=['오늘 몇 시에 운동해?','오늘 어느 부위 해?','같이 운동해요!','좋아요, 같이 해요!','오늘은 어려워요'];
let talk=null;
const clock=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'});
function chat(f){
  closeChat(true);
  const me=cloud.session.uid, list=$('chatList'), input=$('chatInput');
  const t=talk={f,rows:[],waiting:[],key:null,receipts:true};
  $('chatName').textContent=f.nickname;$('chatWho').replaceChildren(avatar(f));
  input.textContent='';$('chatError').textContent='';list.replaceChildren();
  const draw=()=>{
    const stick=list.scrollHeight-list.scrollTop-list.clientHeight<80||!list.childElementCount;
    const all=[...t.rows,...t.waiting], nodes=[];let day='';
    const lastMine=all.map(m=>m.sender).lastIndexOf(me);
    all.forEach((m,i)=>{
      const d=iso(new Date(m.created_at));if(d!==day){day=d;nodes.push(el('small','day-mark',label(d)))}
      const line=el('div','msg'+(m.sender===me?' mine':'')), bubble=el('p','',m.body), time=el('time','',clock(m.created_at));
      line.append(bubble,time);nodes.push(line);
      if(i===lastMine){const state_=m.failed?'보내지 못했습니다':m.pending?'보내는 중…':m.read?(m.read_at?clock(m.read_at)+' ':'')+'읽음':'전송됨';
        nodes.push(el('small','receipt',state_))}
    });
    list.replaceChildren(...(nodes.length?nodes:[el('small','day-mark','아직 주고받은 메시지가 없습니다.')]));
    if(stick)list.scrollTop=list.scrollHeight;
  };
  const load=async()=>{
    try{
      const query=cols=>api('GET',`messages?select=${cols}&or=(and(sender.eq.${me},recipient.eq.${f.id}),and(sender.eq.${f.id},recipient.eq.${me}))&order=created_at.desc&limit=50`);
      let rows;
      // 서버를 아직 업데이트하지 않았으면 읽은 시각 칸이 없다
      try{rows=await query('id,sender,body,created_at,read'+(t.receipts?',read_at':''))}
      catch(e){if(e.code!=='42703')throw e;t.receipts=false;rows=await query('id,sender,body,created_at,read')}
      if(talk!==t)return;
      const key=JSON.stringify(rows);
      if(key!==t.key){t.key=key;t.rows=rows.reverse();const have=new Set(t.rows.map(r=>r.id));t.waiting=t.waiting.filter(w=>!have.has(w.id));draw()}
      $('chatError').textContent='';
      if(document.hidden)return;
      if(unread.delete(f.id)){showBadge();drawn&&renderFriends()}
      await api('PATCH',`messages?sender=eq.${f.id}&recipient=eq.${me}&read=eq.false`,{read:true},'return=minimal');
    }catch(e){if(talk===t)$('chatError').textContent='메시지를 불러오지 못했습니다. '+why(e)}
  };
  // 누르는 즉시 말풍선을 띄우고 뒤에서 차례대로 보낸다
  let queue=Promise.resolve(), lastText='', lastAt=0;
  const send=text=>{
    text=text.trim().slice(0,200);
    if(!text||text===lastText&&Date.now()-lastAt<700)return false;
    lastText=text;lastAt=Date.now();
    const temp={sender:me,body:text,created_at:new Date().toISOString(),pending:true};
    t.waiting.push(temp);draw();list.scrollTop=list.scrollHeight;
    queue=queue.then(async()=>{
      try{
        const [made]=await api('POST','messages?select=id',{recipient:f.id,body:text},'return=representation');
        temp.id=made.id;temp.pending=false;
        push('POST',{id:made.id}).then(r=>r?.sent,()=>0).then(sent=>{if(!sent&&talk===t)$('chatError').textContent='상대에게 알림은 가지 않았습니다.'});
        await load();
      }catch(e){temp.pending=false;temp.failed=true;if(talk===t){$('chatError').textContent='보내지 못했습니다. '+why(e);draw()}}
    });
    return true;
  };
  const submit=()=>{if(send(input.textContent))input.textContent=''};
  // 누를 때 키보드가 내려가며 화면이 밀리지 않게 초점을 붙잡는다
  const keep=b=>{b.onpointerdown=b.onmousedown=e=>e.preventDefault();return b};
  const mine=planOf(state);
  $('chatPresets').replaceChildren(...[...PRESETS,...(mine?[`오늘 나는 ${mine.text.replace(/ (예정|운동중|운동 종료)$/,'')} 해요`]:[])].map(x=>keep(button('',x,()=>send(x)))));
  $('chatPresets').scrollLeft=0;keep($('chatSend')).onclick=submit;
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();submit()}};
  t.load=load;t.timer=setInterval(()=>document.hidden||load(),3000);
  $('chat').classList.add('open');$('chat').inert=false;fit_();draw();load();
}
function closeChat(instant){
  if(!talk)return;clearInterval(talk.timer);talk=null;
  document.activeElement?.blur?.();
  const c=$('chat');c.style.transition=instant?'none':'';c.classList.remove('open');c.inert=true;
}
$('chatBack').onclick=()=>closeChat();
// 왼쪽 가장자리에서 오른쪽으로 밀면 뒤로 간다
let edge=null;
$('chat').addEventListener('touchstart',e=>{const t=e.touches[0];edge=t.clientX<32?[t.clientX,t.clientY]:null},{passive:true});
$('chat').addEventListener('touchend',e=>{const t=e.changedTouches[0];if(edge&&t.clientX-edge[0]>70&&Math.abs(t.clientY-edge[1])<60)closeChat();edge=null},{passive:true});
// 키보드가 올라오면 대화 화면을 남은 높이에 맞춘다
function fit_(){
  const c=$('chat'), v=window.visualViewport;if(!v)return;
  const up=innerHeight-v.height>150;
  c.style.height=up?v.height+'px':'';c.style.top=up?v.offsetTop+'px':'';c.classList.toggle('keys',up);
  if(up)$('chatList').scrollTop=$('chatList').scrollHeight;
}
window.visualViewport?.addEventListener('resize',fit_);
window.visualViewport?.addEventListener('scroll',fit_);
// 다른 탭으로 옮기면 대화를 닫는다
document.querySelector('nav').addEventListener('pointerup',()=>closeChat(true));

function showBadge(){$('badge').hidden=!unread.size}
async function checkUnread(){
  if(!cloudOn()||!cloud?.code||!navigator.onLine)return;
  try{
    const rows=await api('GET',`messages?select=sender&recipient=eq.${cloud.session.uid}&read=eq.false`);
    const next=new Set(rows.map(r=>r.sender)), changed=[...next].join()!==[...unread].join();
    unread=next;showBadge();
    const list=$('friendHome').lastElementChild;
    if(changed&&people.length&&list)drawList(list);
  }catch(e){}
}

// ── 푸시 알림 ──
let vapid=null;
async function push(method,body){
  const r=await fetch(`${CLOUD.url}/functions/v1/push`,{method,body:body&&JSON.stringify(body),headers:{apikey:CLOUD.key,Authorization:'Bearer '+await token(),'Content-Type':'application/json'}});
  if(!r.ok)throw await fail(r);
  return r.json();
}
const canPush=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
async function subscribe(){
  const reg=await navigator.serviceWorker.ready;
  vapid??=(await push('GET')).publicKey;
  const bytes=Uint8Array.from(atob(vapid.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const sub=await reg.pushManager.getSubscription()??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
  await api('POST','push_subs?on_conflict=endpoint',{endpoint:sub.endpoint,user_id:cloud.session.uid,sub:sub.toJSON()},'resolution=merge-duplicates,return=minimal');
}
function pushBanner(){
  const box=el('div');
  if(!canPush()){box.append(el('p','note','알림은 홈 화면에 추가한 앱에서 켤 수 있습니다.'));return box}
  if(Notification.permission==='granted'){subscribe().catch(()=>{});return box}
  const line=el('div','banner'), text=el('span','',Notification.permission==='denied'?'알림이 꺼져 있습니다. 아이폰 설정 → 알림 → SBL에서 켜 주세요.':'친구의 메시지를 알림으로 받아 보세요.');
  line.append(text);
  if(Notification.permission!=='denied'){
    // 열쇠를 미리 받아 두어야 누른 직후에 바로 등록할 수 있다
    push('GET').then(r=>vapid=r.publicKey).catch(()=>{});
    line.append(button('pill','알림 켜기',async()=>{
      if(await Notification.requestPermission()!=='granted'){renderFriends();return}
      try{await subscribe();renderFriends()}catch(e){text.textContent='서버의 알림 기능이 아직 준비되지 않았습니다.'}}));
  }
  box.append(line);return box;
}

// 알림을 눌러 들어오면 그 친구의 메시지 창을 연다
let pending=new URLSearchParams(location.search).get('chat');
function openPending(){
  const f=people.find(p=>p.id===pending&&p.kind==='friend');
  if(f){pending=null;history.replaceState(null,'','./');chat(f)}
}
navigator.serviceWorker?.addEventListener('message',e=>{
  if(e.data?.type==='open'){pending=e.data.from;tab('friends');openPending();renderFriends()}
  checkUnread();talk?.load();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return;
  talk?.load();
  slideTo(fstack,fopen?1:0,true);checkUnread();if(tabId==='friends')renderFriends();
});
addEventListener('resize',()=>slideTo(fstack,fopen?1:0,true));
setInterval(()=>{if(!document.hidden&&tabId==='friends')checkUnread()},20000);
renderFriends();checkUnread();if(pending)tab('friends');
if(cloud?.dirty)upload();

// ── 순위 화면의 밀기: 왼쪽 끝에서는 뒤로(사파리처럼 손가락을 따라온다), 그 밖에서는 분류 바꾸기 ──
function nextRankBrand(step){
  const brands=BRANDS.filter(b=>UNIVERSAL[b]), next=brands[brands.indexOf(rankBrand)+step];
  if(!next)return;
  rankBrand=next;renderRank();$('friendView').scrollTop=0;
  const tabs=$('rankTabs'), on=tabs.querySelector('.on');
  tabs.scrollTo({left:on.offsetLeft-(tabs.clientWidth-on.offsetWidth)/2,behavior:'smooth'});
  $('friendBody').animate?.([{transform:`translateX(${step*48}px)`,opacity:.2},{transform:'none',opacity:1}],{duration:220,easing:'ease-out'});
}
let pull=null;
function startPull(x,y,target){
  pull=null;
  if(!fstack.classList.contains('ranking')||!fopen)return;
  const edge=x-fstack.getBoundingClientRect().left<32;
  if(!edge&&target.closest('#rankTabs,#rankSides'))return;
  pull={x,y,lastX:x,t:performance.now(),edge,axis:null};
}
function movePull(x,y,e){
  if(!pull)return;
  const dx=x-pull.x, dy=y-pull.y;pull.lastX=x;
  if(!pull.axis){
    // 왼쪽 끝에서 옆으로 움직이기 시작하면 화면이 함께 밀리지 않게 바로 붙잡는다
    if(pull.edge&&dx>0&&dx>Math.abs(dy)&&e.cancelable)e.preventDefault();
    if(Math.abs(dx)<10&&Math.abs(dy)<10)return;
    pull.axis=Math.abs(dx)>Math.abs(dy)*1.2?'x':'y';
    if(pull.axis==='y'){pull=null;return}
    if(pull.edge&&dx>0){pull.back=true;fmoving=true;cancelAnimationFrame(gliding)}
  }
  if(e.cancelable)e.preventDefault();
  if(pull.back)fstack.scrollLeft=fdepth*fstack.clientWidth-Math.max(0,dx);
}
function endPull(cancelled){
  const p=pull;pull=null;if(!p||p.axis!=='x')return;
  const dx=p.lastX-p.x;
  if(p.back){
    const go=!cancelled&&(dx>fstack.clientWidth*.35||dx>40&&dx/(performance.now()-p.t)>.45);
    if(!go){fmoving=true;slideTo(fstack,fdepth)}else if(fdepth===2)$('rankBack').click();else friendHome();
  }else if(!cancelled&&fdepth===1&&Math.abs(dx)>50)nextRankBrand(dx<0?1:-1);
  // 밀고 난 손가락을 뗀 자리의 항목이 눌리지 않게 한 번 막는다. 위에서 누른 '뒤로' 단추까지 막지 않도록 마지막에
  const stop=c=>{c.stopPropagation();c.preventDefault()};addEventListener('click',stop,{capture:true,once:true});setTimeout(()=>removeEventListener('click',stop,true),50);
}
fstack.addEventListener('touchstart',e=>{if(e.touches.length>1){pull=null;return}const t=e.touches[0];startPull(t.clientX,t.clientY,e.target)},{passive:true});
fstack.addEventListener('touchmove',e=>{const t=e.touches[0];movePull(t.clientX,t.clientY,e)},{passive:false});
fstack.addEventListener('touchend',()=>endPull());
fstack.addEventListener('touchcancel',()=>endPull(true));
// 컴퓨터에서는 마우스로 끌어서 같은 동작
fstack.addEventListener('mousedown',e=>{if(!e.button)startPull(e.clientX,e.clientY,e.target)});
addEventListener('mousemove',e=>{if(e.buttons)movePull(e.clientX,e.clientY,e)});
addEventListener('mouseup',()=>endPull());

// ── 안드로이드 뒤로 가기: 앱을 끄지 않고 한 단계씩 되돌아간다 ──
function goBack(){
  if($('sheet').open){$('sheet').close();return true}
  if(document.querySelector('.recall:not([hidden])')){document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return true}
  if(talk){closeChat();return true}
  if(tabId==='friends'&&fopen){if(fdepth===2)$('rankBack').click();else friendHome();return true}
  if(tabId==='set'&&depth){if(depth===2)$('back2').click();else showPage(null);return true}
  if(tabId==='log'&&editing&&editing!==today()){editing=null;renderDays();return true}
  if(tabId!=='log'){tab('log');return true}
  return false;
}
if(/Android/i.test(navigator.userAgent)){
  // 화면을 한 번 누른 뒤에 기록을 하나 쌓아 둔다. 누르기 전에 쌓으면 크롬이 건너뛴다
  const arm=()=>{if(history.state?.sbl!=='guard')history.pushState({sbl:'guard'},'')};
  history.replaceState({sbl:'base'},'');
  addEventListener('pointerup',arm,true);
  addEventListener('popstate',()=>{if(history.state?.sbl==='guard')return;if(goBack())arm();else history.back()});
}
