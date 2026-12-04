// 상품 상세페이지 관리자 API (PIN 로그인). DB는 전용 스키마(product_pages)에 직접 접속해 사용한다.
import postgres from "npm:postgres@3";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });

const enc = new TextEncoder();
async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const MAX_FAILS = 5, LOCK_MIN = 15, SESSION_HOURS = 8;
const INTERNAL = /(\bCOMM\b|커미션|마진|원가|네고|랜드사|수수료율|내부용)/i;

async function login(req: Request, pin: string) {
  const expected = Deno.env.get("PP_ADMIN_PIN");
  if (!expected) return json({ error: "PIN이 아직 설정되지 않았습니다." }, 503);
  const ip = await sha256((req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim());
  const [lim] = await sql`select fails, locked_until from product_pages.login_limits where ip_hash = ${ip}`;
  if (lim?.locked_until && new Date(lim.locked_until) > new Date())
    return json({ error: `시도 횟수 초과. ${LOCK_MIN}분 뒤 다시 시도하세요.` }, 429);
  if (!safeEqual(await sha256(pin), await sha256(expected))) {
    const fails = (lim?.fails ?? 0) + 1;
    const lock = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 60000).toISOString() : null;
    await sql`insert into product_pages.login_limits (ip_hash, fails, locked_until, updated_at)
      values (${ip}, ${fails >= MAX_FAILS ? 0 : fails}, ${lock}, now())
      on conflict (ip_hash) do update set fails = excluded.fails, locked_until = excluded.locked_until, updated_at = now()`;
    return json({ error: "PIN이 올바르지 않습니다." }, 401);
  }
  await sql`delete from product_pages.login_limits where ip_hash = ${ip}`;
  await sql`delete from product_pages.admin_sessions where expires_at < now()`;
  const token = crypto.randomUUID() + crypto.randomUUID();
  await sql`insert into product_pages.admin_sessions (token_hash, expires_at)
    values (${await sha256(token)}, now() + ${SESSION_HOURS + " hours"}::interval)`;
  return json({ token, expiresInHours: SESSION_HOURS });
}

async function authed(token?: string) {
  if (!token) return false;
  const [r] = await sql`select 1 as ok from product_pages.admin_sessions
    where token_hash = ${await sha256(token)} and expires_at > now()`;
  return !!r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "잘못된 요청" }, 400); }
  try {
    if (b.action === "login") return await login(req, String(b.pin ?? ""));
    if (!(await authed(b.token))) return json({ error: "로그인이 필요합니다." }, 401);

    switch (b.action) {
      case "logout":
        await sql`delete from product_pages.admin_sessions where token_hash = ${await sha256(b.token)}`;
        return json({ ok: true });
      case "list":
        return json({ products: await sql`select slug, title, status, updated_at from product_pages.products order by updated_at desc` });
      case "get": {
        const [r] = await sql`select product_pages.get_product(${String(b.slug)}) as p`;
        return json({ product: r?.p ?? null });
      }
      case "save": {
        const p = b.product;
        if (!p?.slug || !/^[a-z0-9-]+$/.test(p.slug) || !p.title)
          return json({ error: "slug(영문 소문자·숫자·-)와 제목이 필요합니다." }, 400);
        const bad = JSON.stringify(p).match(INTERNAL);
        if (bad) return json({ error: `고객 화면에 나오면 안 되는 단어가 있습니다: ${bad[0]}` }, 400);
        const [r] = await sql`select product_pages.save_product(${sql.json(p)}) as id`;
        return json({ ok: true, id: r.id });
      }
      case "setStatus": {
        if (!["draft", "published", "archived"].includes(b.status)) return json({ error: "상태 오류" }, 400);
        const r = await sql`update product_pages.products set status = ${b.status} where slug = ${String(b.slug)} returning slug`;
        return r.length ? json({ ok: true }) : json({ error: "상품 없음" }, 404);
      }
      default:
        return json({ error: "알 수 없는 요청" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "서버 오류" }, 500);
  }
});
