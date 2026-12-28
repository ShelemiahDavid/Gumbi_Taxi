const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const clean = (v, max) => String(v ?? "").trim().slice(0, max);
const enc = (v) => btoa(String.fromCharCode(...new Uint8Array(v))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec = (v) => Uint8Array.from(atob(v.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  return enc(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}
async function sessionValid(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const cookie = request.headers.get("Cookie") || "";
  const token = cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith("gumbi_admin="))?.slice(12);
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  try {
    const raw = new TextDecoder().decode(dec(payload));
    const data = JSON.parse(raw);
    if (data.exp < Date.now()) return false;
    return signature === await sign(payload, env.ADMIN_PASSWORD);
  } catch { return false; }
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}
async function routeApi(request, env) {
  const url = new URL(request.url);
  if (!env.REVIEWS_DB) return json({error:"Review storage is not configured."},503);
  if (request.method === "GET" && url.pathname === "/api/reviews") {
    const rows = await env.REVIEWS_DB.prepare("SELECT id, name, rating, comment, photo_data, created_at FROM reviews WHERE status = 'approved' ORDER BY created_at DESC LIMIT 100").all();
    const stats = await env.REVIEWS_DB.prepare("SELECT COUNT(*) AS count, ROUND(AVG(rating),1) AS average FROM reviews WHERE status = 'approved'").first();
    return json({reviews: rows.results || [], count: stats?.count || 0, average: stats?.average || 0});
  }
  if (request.method === "POST" && url.pathname === "/api/reviews") {
    if (!sameOrigin(request)) return json({error:"Request origin not allowed."},403);
    let body; try { body = await request.json(); } catch { return json({error:"Invalid submission."},400); }
    if (clean(body.website,120)) return json({ok:true});
    const name = clean(body.name,70), comment = clean(body.comment,1800), rating = Number(body.rating);
    const photo = typeof body.photo === "string" ? body.photo : "";
    if (name.length < 2 || comment.length < 10 || !Number.isInteger(rating) || rating < 1 || rating > 5) return json({error:"Please provide your name, a rating and a review of at least 10 characters."},400);
    if (photo && (!/^data:image\/(jpeg|png|webp);base64,/.test(photo) || photo.length > 390000)) return json({error:"The photo must be a JPG, PNG or WebP under 280 KB."},400);
    const recent = await env.REVIEWS_DB.prepare("SELECT id FROM reviews WHERE created_at > datetime('now','-45 seconds') AND name = ? LIMIT 1").bind(name).first();
    if (recent) return json({error:"Please wait before submitting another review."},429);
    const id = crypto.randomUUID();
    await env.REVIEWS_DB.prepare("INSERT INTO reviews (id,name,rating,comment,photo_data,status,created_at) VALUES (?,?,?,?,?,'pending',datetime('now'))").bind(id,name,rating,comment,photo || null).run();
    return json({ok:true,message:"Your review has been submitted and is awaiting owner approval."},201);
  }
  if (url.pathname.startsWith("/api/admin/")) {
    if (!sameOrigin(request)) return json({error:"Request origin not allowed."},403);
    if (url.pathname === "/api/admin/login" && request.method === "POST") {
      if (!env.ADMIN_PASSWORD) return json({error:"Owner login is not configured yet. Set the ADMIN_PASSWORD Worker secret first."},503);
      let body; try { body = await request.json(); } catch { return json({error:"Invalid request."},400); }
      const supplied = clean(body.password,256);
      const a = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(supplied));
      const b = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.ADMIN_PASSWORD));
      const aa = new Uint8Array(a), bb = new Uint8Array(b);
      let diff = 0; for(let i=0;i<aa.length;i++) diff |= aa[i]^bb[i];
      if (diff !== 0) return json({error:"Incorrect password."},401);
      const payload = enc(new TextEncoder().encode(JSON.stringify({exp:Date.now()+8*60*60*1000})));
      const signature = await sign(payload,env.ADMIN_PASSWORD);
      return json({ok:true},{}, { "set-cookie": `gumbi_admin=${payload}.${signature}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800` });
    }
    if (url.pathname === "/api/admin/logout" && request.method === "POST") return json({ok:true},200,{"set-cookie":"gumbi_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"});
    if (!await sessionValid(request,env)) return json({error:"Please sign in again."},401);
    if (url.pathname === "/api/admin/reviews" && request.method === "GET") {
      const rows = await env.REVIEWS_DB.prepare("SELECT id,name,rating,comment,photo_data,status,created_at FROM reviews ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, created_at DESC LIMIT 250").all();
      return json({reviews:rows.results || []});
    }
    const match = url.pathname.match(/^\/api\/admin\/reviews\/([a-f0-9-]+)$/i);
    if (match && request.method === "PATCH") {
      let body; try { body = await request.json(); } catch { return json({error:"Invalid request."},400); }
      const status = body.status;
      if (!["approved","rejected","pending"].includes(status)) return json({error:"Invalid review status."},400);
      const result = await env.REVIEWS_DB.prepare("UPDATE reviews SET status = ? WHERE id = ?").bind(status,match[1]).run();
      if (!result.meta?.changes) return json({error:"Review not found."},404);
      return json({ok:true});
    }
    if (match && request.method === "DELETE") {
      await env.REVIEWS_DB.prepare("DELETE FROM reviews WHERE id = ?").bind(match[1]).run();
      return json({ok:true});
    }
  }
  return json({error:"Not found."},404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try { return await routeApi(request,env); }
      catch (error) { console.error("Review API error",error); return json({error:"The request could not be completed. Please try again."},500); }
    }
    return env.ASSETS.fetch(request);
  }
};