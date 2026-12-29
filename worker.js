const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const corsHeaders = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-allow-headers": "content-type,authorization" };
const phone = "263773743577";
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function sign(value, secret) { const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]); return b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))); }
async function authorized(request, env) {
  if (!env.ADMIN_ACCESS_KEY) return false;
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i,"");
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  try { const expected = await sign(payload, env.ADMIN_ACCESS_KEY); if (expected !== signature) return false; const data = JSON.parse(atob(payload.replace(/-/g,"+").replace(/_/g,"/"))); return data.exp > Date.now(); } catch { return false; }
}
function clean(v, max=500) { return String(v ?? "").trim().slice(0,max); }
function code() { return "GT-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomUUID().slice(0,4).toUpperCase(); }
export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null,{status:204,headers:corsHeaders});
  let response;
  try {
   if (url.pathname === "/api/parcels" && request.method === "POST") {
    if (!env.DB) return json({error:"Parcel service is not configured."},503);
    const body = await request.json();
    const fields = {sender_name:clean(body.sender_name,100),sender_phone:clean(body.sender_phone,40),pickup_location:clean(body.pickup_location,220),delivery_location:clean(body.delivery_location,220),recipient_name:clean(body.recipient_name,100),recipient_phone:clean(body.recipient_phone,40),parcel_description:clean(body.parcel_description,500),preferred_date:clean(body.preferred_date,20),preferred_time:clean(body.preferred_time,20),notes:clean(body.notes,1000)};
    for (const key of ["sender_name","sender_phone","pickup_location","delivery_location","recipient_name","recipient_phone","parcel_description"]) if (!fields[key]) return json({error:"Please complete all required fields."},400);
    const tracking = code();
    await env.DB.prepare("INSERT INTO parcel_requests (tracking_code,sender_name,sender_phone,pickup_location,delivery_location,recipient_name,recipient_phone,parcel_description,preferred_date,preferred_time,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(tracking,fields.sender_name,fields.sender_phone,fields.pickup_location,fields.delivery_location,fields.recipient_name,fields.recipient_phone,fields.parcel_description,fields.preferred_date,fields.preferred_time,fields.notes).run();
    return json({ok:true,tracking_code:tracking,whatsapp:phone},201);
   }
   if (url.pathname === "/api/admin/login" && request.method === "POST") {
    if (!env.ADMIN_PASSWORD || !env.ADMIN_ACCESS_KEY) return json({error:"Admin login is not configured."},503);
    const body=await request.json();
    if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD) return json({error:"Incorrect password."},401);
    const payload=btoa(JSON.stringify({exp:Date.now()+8*60*60*1000}));
    return json({ok:true,token:payload+"."+await sign(payload,env.ADMIN_ACCESS_KEY)});
   }
   if (url.pathname === "/api/admin/access" && request.method === "POST") {
    if (!env.ADMIN_ACCESS_KEY) return json({error:"Private admin access is not configured."},503);
    const body=await request.json();
    if (typeof body.key !== "string" || body.key.length < 40 || body.key !== env.ADMIN_ACCESS_KEY) return json({error:"This private access link is invalid or has been replaced."},401);
    const payload=btoa(JSON.stringify({exp:Date.now()+8*60*60*1000}));
    return json({ok:true,token:payload+"."+await sign(payload,env.ADMIN_ACCESS_KEY)});
   }
   if (url.pathname.startsWith("/api/admin/")) {
    if (!await authorized(request,env)) return json({error:"Your private admin session has expired. Reopen the owner's private link."},401);
    if (url.pathname === "/api/admin/parcels" && request.method === "GET") {
      const status=clean(url.searchParams.get("status"),20);
      const q=clean(url.searchParams.get("q"),100);
      let sql="SELECT * FROM parcel_requests WHERE 1=1"; const args=[];
      if (status && status!=="all") {sql+=" AND status=?";args.push(status);}
      if(q){sql+=" AND (tracking_code LIKE ? OR sender_name LIKE ? OR sender_phone LIKE ? OR recipient_name LIKE ? OR recipient_phone LIKE ?)";args.push(...Array(5).fill("%"+q+"%"));}
      sql+=" ORDER BY created_at DESC LIMIT 300";
      const rows=await env.DB.prepare(sql).bind(...args).all();
      return json({ok:true,requests:rows.results||[]});
    }
    const match=url.pathname.match(/^\/api\/admin\/parcels\/(\d+)$/);
    if(match && request.method==="PATCH"){
      const body=await request.json(); const status=clean(body.status,20);
      if(!["new","contacted","in_transit","delivered","cancelled"].includes(status)) return json({error:"Invalid status."},400);
      await env.DB.prepare("UPDATE parcel_requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,Number(match[1])).run();
      return json({ok:true});
    }
    if(match && request.method==="DELETE"){
      await env.DB.prepare("DELETE FROM parcel_requests WHERE id=?").bind(Number(match[1])).run(); return json({ok:true});
    }
   }
   response = await env.ASSETS.fetch(request);
  } catch (error) { response=json({error:"The request could not be completed. Please try again."},500); }
  const headers=new Headers(response.headers); for(const [k,v] of Object.entries(corsHeaders)) headers.set(k,v);
  return new Response(response.body,{status:response.status,headers});
 }
};