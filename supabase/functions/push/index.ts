// 푸시 알림 발송 함수. Supabase 대시보드 → Edge Functions 에 이름 push 로 배포한다.
// GET: 알림 등록에 쓰는 공개 열쇠를 준다 (처음 한 번 만들어 저장)
// POST {id}: 내가 방금 보낸 메시지를 상대 기기에 알린다
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const url = Deno.env.get('SUPABASE_URL')!;
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default;
const db = createClient(url, secret, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// 알려진 알림 서버로만 보낸다
const allowed = (endpoint: string) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' &&
      /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
};

async function keys() {
  let { data } = await db.from('app_keys').select('*').eq('id', 1).maybeSingle();
  if (!data) {
    const made = webpush.generateVAPIDKeys();
    await db.from('app_keys').upsert({ id: 1, public_key: made.publicKey, private_key: made.privateKey },
      { onConflict: 'id', ignoreDuplicates: true });
    ({ data } = await db.from('app_keys').select('*').eq('id', 1).single());
  }
  return data!;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return reply({ error: 'unauthorized' }, 401);
    const k = await keys();
    if (req.method === 'GET') return reply({ publicKey: k.public_key });

    const { id } = await req.json();
    // 내가 보낸 메시지이고 아직 알리지 않은 것만, 한 번만 보낸다
    const { data: message } = await db.from('messages').update({ pushed: true })
      .eq('id', id).eq('sender', user.id).eq('pushed', false).select().maybeSingle();
    if (!message) return reply({ sent: 0 });
    const [{ data: from }, { data: subs }] = await Promise.all([
      db.from('profiles').select('nickname').eq('id', user.id).single(),
      db.from('push_subs').select('endpoint, sub').eq('user_id', message.recipient),
    ]);
    webpush.setVapidDetails(url, k.public_key, k.private_key);
    let sent = 0;
    for (const s of subs ?? []) {
      if (!allowed(s.sub?.endpoint)) continue;
      try {
        await webpush.sendNotification(s.sub, JSON.stringify({ title: from?.nickname ?? 'SBL', body: message.body, from: user.id }));
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_subs').delete().eq('endpoint', s.endpoint);
      }
    }
    return reply({ sent });
  } catch (e) {
    console.error(e);
    return reply({ error: 'failed' }, 500);
  }
});
