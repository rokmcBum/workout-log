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
    const {entries,splits,days,done,colors}=state;
    await api('POST','logs?on_conflict=user_id',{user_id:cloud.session.uid,data:{entries,splits,days,done,colors},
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
  return {text:name+(d.done?.[t]?' 완료':' 예정'),color:/^#[0-9a-f]{6}$/i.test(c)?c:null};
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
  box.replaceChildren(header(who,iconButton('round','add','친구 추가',addSheet)),...(note?[el('p','note',note)]:[]),pushBanner(),list);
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
    const acts=el('div','acts');
    acts.append(iconButton('act','log',f.nickname+' 기록',()=>openFriend(f,'log')),
      iconButton('act','cal',f.nickname+' 캘린더',()=>openFriend(f,'cal')),
      iconButton('act'+(unread.has(f.id)?' new':''),'msg',f.nickname+' 메시지',()=>chat(f)));
    line.append(info,acts);line.dataset.fav=favs.has(f.id)?'1':'';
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
const fstack=$('fstack');let fopen=false, fmoving=false;
function openFriend(f,mode){
  friendView={...f,mode};friendShown=30;friendYear=new Date().getFullYear();
  $('friendView').hidden=false;$('friendViewTitle').textContent=f.nickname;
  $('friendView').querySelector('.week')?.remove();
  if(mode==='cal'){const w=el('div','week');w.append(...[...'일월화수목금토'].map(t=>el('span','',t)));$('friendView').querySelector('header').append(w)}$('friendView').scrollTop=0;
  fopen=true;fmoving=true;renderFriendView();slideTo(fstack,1);
}
function friendHome(){if(!fopen)return;fmoving=false;slideTo(fstack,0)}
fstack.addEventListener('scroll',()=>{
  const at=fstack.scrollLeft/fstack.clientWidth;
  if(at>.99)fmoving=false;
  else if(at<.01&&!fmoving){fopen=false;$('friendView').hidden=true}
},{passive:true});
fstack.addEventListener('touchstart',()=>fmoving=false,{passive:true});
$('friendBack').onclick=friendHome;

// 남이 올린 내용이므로 모양이 맞는 줄만 그린다
const theirEntries=d=>(Array.isArray(d.entries)?d.entries:[]).filter(e=>e&&typeof e.name==='string'&&isDate(e.date));
const theirColor=(d,name)=>{const c=d.colors?.[name];return typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)?c:GRAY};
function theirDay(d,entries,date){
  const sec=el('div','day-block'), divider=el('div','divider'), info=el('span'), rows=el('div'), split=d.days?.[date];
  info.append((date.slice(0,4)===today().slice(0,4)?'':date.slice(0,4)+'년 ')+label(date));
  if(typeof split==='string'&&split){const tag=el('span','tag',split), color=theirColor(d,split);
    tag.style.setProperty('--split',color);sec.style.setProperty('--split',color);info.append(' · ',tag)}
  rows.append(...entries.filter(e=>e.date===date).sort((a,b)=>a.id-b.id).map(staticRow));
  divider.append(info);sec.append(divider,rows);return sec;
}
const columns=()=>{const c=el('div','cols');c.append(...['머신',1,2,3,4,5].map(t=>el('span','',t)));return c};
function renderFriendView(){
  const f=friendView, d=f.data, entries=theirEntries(d), body=$('friendBody');
  if(f.mode==='log'){
    const dates=[...new Set(entries.map(e=>e.date))].sort().reverse();
    if(!dates.length){body.replaceChildren(el('p','note','아직 기록이 없습니다.'));return}
    const more=dates.length>friendShown?[button('','이전 기록 더 보기',()=>{friendShown+=30;renderFriendView()})]:[];
    if(more[0])more[0].style.cssText='width:100%;padding:14px';
    body.replaceChildren(columns(),...dates.slice(0,friendShown).map(date=>theirDay(d,entries,date)),...more);return;
  }
  const has=new Set(entries.map(e=>e.date)), years=el('div','sheet-foot');
  const move=n=>{friendYear+=n;renderFriendView()};
  const title=el('b','',friendYear+'년');title.style.cssText='flex:2;text-align:center;align-self:center;font-size:22px';
  years.append(button('','‹',()=>move(-1)),title,button('','›',()=>move(1)));
  const months=[];
  for(let m=0;m<12;m++){
    const block=el('div','month-block'), grid=el('div','grid');
    for(let i=0;i<new Date(friendYear,m,1).getDay();i++)grid.append(el('span'));
    for(let n=1;n<=new Date(friendYear,m+1,0).getDate();n++){
      const s=iso(new Date(friendYear,m,n)), b=button('day'+(has.has(s)?' has':'')+(s===today()?' today':''),null,()=>{
        sheet(label(s),...(has.has(s)?[columns(),theirDay(d,entries,s)]:[el('p','note','기록이 없습니다.')]))});
      b.append(el('i','',n));b.disabled=s>today();
      if(has.has(s))b.style.setProperty('--split',theirColor(d,d.days?.[s]));
      grid.append(b);
    }
    block.append(el('h3','',`${m+1}월`),grid);months.push(block);
  }
  body.replaceChildren(years,...months);
  const now=new Date();
  if(friendYear===now.getFullYear())setTimeout(()=>{const v=$('friendView');v.scrollTop+=months[now.getMonth()].getBoundingClientRect().top-v.querySelector('header').offsetHeight},0);
}

// ── 메시지 ──
const PRESETS=['오늘 몇 시에 운동해?','오늘 어느 부위 해?','같이 운동해요!','좋아요, 같이 해요!','오늘은 어려워요'];
let chatTimer=null;
function chat(f){
  const me=cloud.session.uid, box=el('div','chat'), presets=el('div','presets'), line=el('div','compose'), input=el('input'), result=el('p','note');
  input.placeholder='메시지';input.maxLength=200;input.setAttribute('aria-label','메시지');input.enterKeyHint='send';
  let shown='', busy=false;
  const load=async()=>{
    try{
      const rows=await api('GET',`messages?select=id,sender,body,created_at&or=(and(sender.eq.${me},recipient.eq.${f.id}),and(sender.eq.${f.id},recipient.eq.${me}))&order=created_at.desc&limit=50`);
      const key=rows.map(r=>r.id).join();
      if(key!==shown||!rows.length){shown=key;
        let day='';const nodes=[];
        for(const m of rows.reverse()){const d=iso(new Date(m.created_at));if(d!==day){day=d;nodes.push(el('small','',label(d)))}
          nodes.push(el('p',m.sender===me?'mine':'',m.body))}
        box.replaceChildren(...(nodes.length?nodes:[el('small','','아직 주고받은 메시지가 없습니다.')]));box.scrollTop=box.scrollHeight}
      if(unread.delete(f.id)){showBadge();drawn&&renderFriends()}
      await api('PATCH',`messages?sender=eq.${f.id}&recipient=eq.${me}&read=eq.false`,{read:true},'return=minimal');
    }catch(e){result.textContent='메시지를 불러오지 못했습니다. '+why(e)}
  };
  const send=async text=>{
    if(!text||busy)return;busy=true;result.textContent='';
    try{
      const [made]=await api('POST','messages?select=id',{recipient:f.id,body:text},'return=representation');
      input.value='';await load();
      const r=await push('POST',{id:made.id}).catch(()=>null);
      if(!r?.sent)result.textContent='메시지는 저장했지만 상대에게 알림은 가지 않았습니다.';
    }catch(e){result.textContent='보내지 못했습니다. '+why(e)}
    busy=false;
  };
  const mine=planOf(state);
  for(const t of [...PRESETS,...(mine?[`오늘 나는 ${mine.text.replace(/ (예정|완료)$/,'')} 해요`]:[])])presets.append(button('',t,()=>send(t)));
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)send(input.value.trim())};
  line.append(input,button('pill','보내기',()=>send(input.value.trim())));
  sheet(f.nickname,box,presets,line,result);
  clearInterval(chatTimer);load();chatTimer=setInterval(()=>document.hidden||load(),6000);
}
$('sheet').addEventListener('close',()=>{clearInterval(chatTimer);$('sheet').style.marginBottom=''});
// 키보드가 올라오면 메시지 창을 그 위로 올린다
visualViewport?.addEventListener('resize',()=>{
  const gap=innerHeight-visualViewport.height-visualViewport.offsetTop;
  $('sheet').style.marginBottom=$('sheet').open&&gap>150?gap+'px':'';
});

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
  checkUnread();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return;
  slideTo(fstack,fopen?1:0,true);checkUnread();if(tabId==='friends')renderFriends();
});
addEventListener('resize',()=>slideTo(fstack,fopen?1:0,true));
setInterval(()=>{if(!document.hidden&&tabId==='friends')checkUnread()},20000);
renderFriends();checkUnread();if(pending)tab('friends');
if(cloud?.dirty)upload();
