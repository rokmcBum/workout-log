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

const why=e=>/anonymous/i.test(e.message)?'서버에서 익명 가입이 꺼져 있습니다.':!navigator.onLine||e instanceof TypeError?'인터넷 연결을 확인해 주세요.':'잠시 후 다시 시도해 주세요.';
async function join(nickname){
  if(!cloud?.session){cloud={session:await auth('signup',{data:{},gotrue_meta_security:{}})};saveCloud()}
  let me;
  // 코드가 드물게 겹치면 다시 뽑는다
  for(let i=0;!me;i++){try{[me]=await api('POST','profiles',{nickname},'return=representation')}catch(e){if(e.code!=='23505'||i>=3)throw e}}
  cloud.nickname=me.nickname;cloud.code=me.code;cloud.dirty=true;saveCloud();upload();
}
async function leave(){
  await api('DELETE',`profiles?id=eq.${cloud.session.uid}`);
  cloud=null;saveCloud();
}
async function loadFriends(){
  const me=cloud.session.uid, links=await api('GET','friendships?select=requester,addressee,accepted');
  const other=l=>l.requester===me?l.addressee:l.requester, ids=[...new Set(links.map(other))];
  const [people,logs]=ids.length?await Promise.all([api('GET',`profiles?select=id,nickname&id=in.(${ids})`),api('GET',`logs?select=user_id,last_date&user_id=in.(${ids})`)]):[[],[]];
  return links.map(l=>({id:other(l),kind:l.accepted?'friend':l.requester===me?'sent':'incoming',
    nickname:people.find(p=>p.id===other(l))?.nickname??'알 수 없음',last:logs.find(x=>x.user_id===other(l))?.last_date}));
}
const unlink=id=>{const me=cloud.session.uid;return api('DELETE',`friendships?or=(and(requester.eq.${me},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${me}))`)};
const isDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s);

let drawn=0, friendView=null, friendShown=30;
function renderFriends(note){
  const box=$('friends'), turn=++drawn;
  const group=t=>el('p','group',t), busy=async(b,fn)=>{b.disabled=true;try{await fn()}catch(e){b.disabled=false;renderFriends(why(e))}};
  if(!cloudOn()){box.replaceChildren(el('p','note','아직 서버가 연결되지 않아 친구 기능을 쓸 수 없습니다.'));return}
  if(!cloud?.code){
    const line=el('div','item'), input=el('input');input.placeholder='닉네임';input.maxLength=20;input.setAttribute('aria-label','닉네임');
    const start=button('','시작',()=>{const v=input.value.trim();if(v)busy(start,async()=>{await join(v);renderFriends()})});
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)start.click()};
    line.append(input,start);
    box.replaceChildren(line,el('p','note','시작하면 이 아이폰의 운동 기록이 서버에 올라가고, 서로 친구가 된 사람이 볼 수 있습니다. 시작하지 않으면 기록은 지금처럼 이 아이폰에만 남습니다.'),...(note?[el('p','note',note)]:[]));
    return;
  }
  const mine=el('div','item');
  mine.append(el('span','code',cloud.code),button('','복사',async e=>{try{await navigator.clipboard.writeText(cloud.code);e.target.textContent='복사됨'}catch(err){}}));
  const nick=el('div','item'), name=el('input');name.value=cloud.nickname;name.maxLength=20;name.setAttribute('aria-label','내 닉네임');
  name.onchange=async()=>{const v=name.value.trim();if(!v){name.value=cloud.nickname;return}
    try{await api('PATCH',`profiles?id=eq.${cloud.session.uid}`,{nickname:v});cloud.nickname=v;saveCloud()}catch(e){name.value=cloud.nickname;renderFriends(why(e))}};
  nick.append(name);
  const add=el('div','item'), code=el('input');code.placeholder='친구 코드';code.maxLength=6;code.autocapitalize='characters';code.setAttribute('aria-label','친구 코드');
  const send=button('','요청',()=>{const v=code.value.trim().toUpperCase();if(v)busy(send,async()=>{
    const result=await api('POST','rpc/request_friend',{friend_code:v});
    renderFriends({not_found:'그 코드를 쓰는 사람이 없습니다.',self:'내 코드입니다.',requested:'친구 요청을 보냈습니다.',accepted:'친구가 되었습니다.'}[result])})});
  code.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)send.click()};
  add.append(code,send);
  const lists=el('div'), off=button('del','친구 기능 끄기',()=>{
    if(confirm('서버에 올린 내 기록과 친구 목록을 지울까요? 이 아이폰의 기록은 그대로 남습니다.'))busy(off,async()=>{await leave();renderFriends()})});
  const end=el('div','item');end.append(off);
  box.replaceChildren(group('내 코드'),mine,group('내 닉네임'),nick,group('친구 추가'),add,...(note?[el('p','note',note)]:[]),lists,
    el('p','note','코드를 친구에게 알려 주세요. 친구가 요청하면 여기서 수락할 수 있고, 수락한 뒤부터 서로 기록이 보입니다.'),end);
  lists.append(el('p','note','불러오는 중…'));
  loadFriends().then(all=>{
    if(turn!==drawn)return;
    const rows=(kind,make)=>all.filter(f=>f.kind===kind).map(f=>{const line=el('div','item');make(line,f);return line});
    const label_=f=>{const s=el('span','name',f.nickname);if(isDate(f.last))s.append(el('small','','최근 운동 '+label(f.last)));return s};
    const cut=(text,f,ask)=>{const b=button('del',text,()=>{if(!ask||confirm(ask))busy(b,async()=>{await unlink(f.id);renderFriends()})});return b};
    const incoming=rows('incoming',(line,f)=>{const ok=button('','수락',()=>busy(ok,async()=>{
      await api('PATCH',`friendships?requester=eq.${f.id}&addressee=eq.${cloud.session.uid}`,{accepted:true});renderFriends()}));line.append(label_(f),ok,cut('거절',f))});
    const friends=rows('friend',(line,f)=>{const open=button('name',null,()=>{friendView={...f,data:null};friendShown=30;showPage('friendLogPage')});
      open.append(f.nickname+'  ›');if(isDate(f.last))open.append(el('small','','최근 운동 '+label(f.last)));
      line.append(open,cut('삭제',f,`'${f.nickname}' 님을 친구에서 삭제할까요?`))});
    const sent=rows('sent',(line,f)=>line.append(label_(f),cut('취소',f)));
    lists.replaceChildren(...(incoming.length?[group('받은 요청'),...incoming]:[]),group('친구'),...(friends.length?friends:[el('p','note','아직 친구가 없습니다.')]),...(sent.length?[group('보낸 요청'),...sent]:[]));
  }).catch(e=>{if(turn===drawn)lists.replaceChildren(el('p','note','친구 목록을 불러오지 못했습니다. '+why(e)))});
}

async function renderFriendLog(){
  const f=friendView, box=$('friendLog');if(!f)return;
  $('subTitle2').textContent=f.nickname;
  if(!f.data){
    box.replaceChildren(el('p','note','불러오는 중…'));
    try{const [row]=await api('GET',`logs?select=data&user_id=eq.${f.id}`);f.data=row?.data??{}}
    catch(e){if(friendView===f)box.replaceChildren(el('p','note','기록을 불러오지 못했습니다. '+why(e)));return}
    if(friendView!==f)return;
  }
  // 남이 올린 내용이므로 모양이 맞는 줄만 그린다. 최근 날짜가 위
  const d=f.data, entries=(Array.isArray(d.entries)?d.entries:[]).filter(e=>e&&typeof e.name==='string'&&isDate(e.date));
  const dates=[...new Set(entries.map(e=>e.date))].sort().reverse();
  if(!dates.length){box.replaceChildren(el('p','note','아직 기록이 없습니다.'));return}
  const cols=el('div','cols');cols.append(...['머신',1,2,3,4,5].map(t=>el('span','',t)));
  const blocks=dates.slice(0,friendShown).map(date=>{
    const sec=el('div','day-block'), divider=el('div','divider'), info=el('span'), rows=el('div'), split=d.days?.[date];
    info.append((date.slice(0,4)===today().slice(0,4)?'':date.slice(0,4)+'년 ')+label(date));
    if(typeof split==='string'&&split){
      const c=d.colors?.[split], color=/^#[0-9a-f]{6}$/i.test(c)?c:GRAY, tag=el('span','tag',split);
      tag.style.setProperty('--split',color);sec.style.setProperty('--split',color);info.append(' · ',tag)}
    rows.append(...entries.filter(e=>e.date===date).sort((a,b)=>a.id-b.id).map(staticRow));
    divider.append(info);sec.append(divider,rows);return sec});
  const more=dates.length>friendShown?[button('','이전 기록 더 보기',()=>{friendShown+=30;renderFriendLog()})]:[];
  if(more[0])more[0].style.cssText='width:100%;padding:14px';
  box.replaceChildren(cols,...blocks,...more);
}
if(cloud?.dirty)upload();
