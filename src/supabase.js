const URL = import.meta.env.VITE_SUPABASE_URL || "https://uiobvqbtsusyzfyzztaq.supabase.co";
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_3zRfu4X-gfyfufvTVpe4lg_5DhgLOZN";
const SESSION = "pozarnik-ai_session";
const read = () => { try { return JSON.parse(localStorage.getItem(SESSION) || "null"); } catch { return null; } };
const save = (s) => s ? localStorage.setItem(SESSION, JSON.stringify(s)) : localStorage.removeItem(SESSION);
const normalize = (s) => s?.access_token && s?.user?.id ? { ...s, expires_at: s.expires_at || Math.floor(Date.now()/1000)+(s.expires_in||3600) } : null;

async function auth(path, body) {
  const r = await fetch(`${URL}/auth/v1/${path}`, { method:"POST", headers:{ apikey:KEY, "Content-Type":"application/json" }, body:JSON.stringify(body) });
  const d = await r.json().catch(()=>({}));
  if (!r.ok) {
    const raw = d.msg || d.message || d.error_description || d.error || "Požadavek se nezdařil.";
    const message = String(raw);
    const translations = [
      [/invalid login credentials/i, "Nesprávný e-mail nebo heslo."],
      [/email not confirmed/i, "E-mailová adresa ještě nebyla ověřena. Zkontroluj svou e-mailovou schránku."],
      [/user already registered|already been registered/i, "Tento e-mail už je registrovaný."],
      [/password should be at least|password.*too short/i, "Heslo musí mít alespoň 6 znaků."],
      [/weak password/i, "Zvol si prosím bezpečnější heslo."],
      [/invalid email/i, "Zadej platnou e-mailovou adresu."],
      [/email link is invalid or has expired|otp_expired|token has expired/i, "Odkaz už není platný nebo jeho platnost vypršela. Požádej o nový."],
      [/user not found/i, "Účet s tímto e-mailem nebyl nalezen."],
      [/too many requests/i, "Bylo odesláno příliš mnoho požadavků. Zkus to prosím později."],
      [/network request failed|failed to fetch/i, "Nepodařilo se připojit k serveru. Zkontroluj připojení k internetu."]
    ];
    const translated = translations.find(([pattern]) => pattern.test(message));
    throw new Error(translated ? translated[1] : message);
  }
  return d;
}
export async function getSession() {
  let s=read(); if(!s) return null;
  if(s.expires_at < Math.floor(Date.now()/1000)+60) {
    if(!s.refresh_token) { save(null); return null; }
    try { s=normalize(await auth("token?grant_type=refresh_token",{refresh_token:s.refresh_token})); save(s); }
    catch { save(null); return null; }
  }
  return s;
}
export async function signIn(email,password) {
  const s=normalize(await auth("token?grant_type=password",{email,password}));
  if(!s) throw new Error("Přihlášení nevrátilo platnou relaci.");
  save(s); return s;
}
export async function signUp(email,password) {
  const redirectTo = "https://pozarnik.online";
  const d=await auth(`signup?redirect_to=${encodeURIComponent(redirectTo)}`,{email,password}); const s=normalize(d); if(s) save(s);
  return {session:s,user:d.user||null};
}

export async function requestPasswordReset(email) {
  const redirectTo = "https://pozarnik.online";
  const r = await fetch(`${URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.msg || d.message || d.error_description || "E-mail s obnovou hesla se nepodařilo odeslat.");
}
export async function updateRecoveredPassword(accessToken, password) {
  const r = await fetch(`${URL}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: KEY, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ password })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.msg || d.message || d.error_description || "Nové heslo se nepodařilo uložit.");
  return d;
}

export async function signOut() {
  const s=await getSession();
  if(s) await fetch(`${URL}/auth/v1/logout`,{method:"POST",headers:{apikey:KEY,Authorization:`Bearer ${s.access_token}`}}).catch(()=>{});
  save(null);
}
async function request(path,s,options={}) {
  const r=await fetch(`${URL}/rest/v1/${path}`,{...options,headers:{apikey:KEY,Authorization:`Bearer ${s.access_token}`,"Content-Type":"application/json",...(options.headers||{})}});
  if(!r.ok) { const d=await r.json().catch(()=>({})); throw new Error(d.message||d.details||"Práce s databází se nezdařila."); }
  if(r.status===204) return null; const t=await r.text(); return t?JSON.parse(t):null;
}
function data(row) { return row?.data && typeof row.data === "object" ? row.data : {}; }
const rows=async(t,s,orgId)=>(await request(t+"?select=*&organization_id=eq."+encodeURIComponent(orgId),s))||[];
export async function getOrganizationSettings(s, organizationId) {
  const rows = await request("organizations?select=id,name,company_name,company_ico,company_dic,company_address,company_phone,company_email,company_website&id=eq." + encodeURIComponent(organizationId) + "&limit=1", s);
  const row = rows?.[0] || {};
  return {
    companyName: row.company_name || row.name || "",
    ico: row.company_ico || "",
    dic: row.company_dic || "",
    address: row.company_address || "",
    phone: row.company_phone || "",
    email: row.company_email || "",
    website: row.company_website || ""
  };
}
export async function updateOrganizationSettings(s, organizationId, settings) {
  const payload = {
    company_name: settings.companyName || "",
    company_ico: settings.ico || "",
    company_dic: settings.dic || "",
    company_address: settings.address || "",
    company_phone: settings.phone || "",
    company_email: settings.email || "",
    company_website: settings.website || ""
  };
  await request("organizations?id=eq." + encodeURIComponent(organizationId), s, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(payload)
  });
  return settings;
}
export async function getWorkspaceProfile(s) {
  const rows = await request("organization_members?select=organization_id,display_name&limit=1", s);
  if (!rows?.length) throw new Error("Účet zatím není připojený ke společné firmě.");
  return rows[0];
}
export async function updateMyWorkspaceDisplayName(s, displayName) { return request("rpc/update_my_workspace_display_name",s,{method:"POST",body:JSON.stringify({new_display_name:displayName})}); }
export async function createWorkspaceInvite(s) { return request("rpc/create_workspace_invite",s,{method:"POST",body:"{}"}); }
export async function getWorkspaceMembers(s) { return (await request("rpc/get_workspace_members",s,{method:"POST",body:"{}"})) || []; }
export async function getWorkspaceOwnerStatus(s) {
  return (await request("rpc/is_workspace_owner", s, { method: "POST", body: "{}" })) === true;
}
export async function removeWorkspaceMember(s, targetUserId) {
  const r = await fetch(`${URL}/functions/v1/remove-workspace-member`, {
    method: "POST",
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${s.access_token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ targetUserId })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.success) throw new Error(d.error || "Člena se nepodařilo odebrat.");
  return d;
}
export async function touchWorkspaceMemberPresence(s) { return request("rpc/touch_workspace_member_presence",s,{method:"POST",body:"{}"}); }
export async function joinWorkspace(s,code,name) { return request("rpc/join_workspace",s,{method:"POST",body:JSON.stringify({invite_code:code,member_name:name})}); }
export async function loadWorkspace(s) {
  const profile=await getWorkspaceProfile(s), orgId=profile.organization_id;
  const [cs,os,ds,ss,ms,rs,activityLogs]=await Promise.all(["customers","objects","devices","stock_items","maintenance_records","retired_devices"].map(t=>rows(t,s,orgId)).concat([request("activity_logs?select=*&order=created_at.desc&limit=100&organization_id=eq."+encodeURIComponent(orgId),s)]));
  const byObject=new Map();
  ds.forEach(r=>{const a=byObject.get(r.object_id)||[];a.push({...data(r),id:r.id});byObject.set(r.object_id,a);});
  return {customers:cs.map(r=>({...data(r),id:r.id,name:r.name})),objects:os.map(r=>({...data(r),id:r.id,name:r.name,customerId:r.customer_id,address:r.address||"",devices:byObject.get(r.id)||[]})),stock:ss.map(r=>({...data(r),id:r.id})),maintenance:ms.map(r=>({...data(r),id:r.id})),retired:rs.map(r=>({...data(r),id:r.id})),profile,activityLogs,isEmpty:cs.length+os.length+ds.length+ss.length+ms.length+rs.length===0};
}
export async function loadInspectionUpdates(s) {
  const profile = await getWorkspaceProfile(s);
  const orgId = profile.organization_id;
  const [objectRows, deviceRows] = await Promise.all([
    rows("objects", s, orgId),
    rows("devices", s, orgId),
  ]);
  const devicesByObject = new Map();
  deviceRows.forEach((row) => {
    const list = devicesByObject.get(row.object_id) || [];
    list.push({ ...data(row), id: row.id });
    devicesByObject.set(row.object_id, list);
  });
  return objectRows.map((row) => ({
    ...data(row),
    id: row.id,
    name: row.name,
    customerId: row.customer_id,
    address: row.address || "",
    devices: devicesByObject.get(row.id) || [],
  }));
}

async function upsert(t,a,s) { if(a.length) await request(t+"?on_conflict=organization_id,id",s,{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(a)}); }
async function removeMissing(t,ids,s,orgId) {
  const u="organization_id=eq."+encodeURIComponent(orgId);
  const f=ids.length?"&id=not.in."+encodeURIComponent("("+ids.map(x=>"\""+String(x).replaceAll("\"","")+"\"").join(",")+")"):"";
  await request(t+"?"+u+f,s,{method:"DELETE",headers:{Prefer:"return=minimal"}});
}
let syncQueue = Promise.resolve();
async function syncWorkspaceNow(s,w) {
  const profile=await getWorkspaceProfile(s), orgId=profile.organization_id, common={user_id:s.user.id,organization_id:orgId};
  const cs=w.customers.map(x=>({...common,id:String(x.id),name:x.name,data:{}}));
  const os=w.objects.map(x=>{const {id,name,customerId,address,devices,...rest}=x;return {...common,id:String(id),customer_id:String(customerId),name,address:address||null,data:rest};});
  const ds=w.objects.flatMap(o=>(o.devices||[]).map(d=>({...common,id:String(d.id),object_id:String(o.id),type:d.type||null,serial:d.serial||null,status:d.status||null,location:d.location||null,data:d})));
  const ss=w.stock.map(x=>({...common,id:String(x.id),type:x.type||null,serial:x.serial||null,status:x.status||null,data:x}));
  const ms=w.maintenance.map(x=>({...common,id:String(x.id),data:x}));
  const rs=w.retired.map(x=>({...common,id:String(x.id),data:x}));
  await upsert("customers",cs,s); await upsert("objects",os,s); await upsert("devices",ds,s);
  await upsert("stock_items",ss,s); await upsert("maintenance_records",ms,s); await upsert("retired_devices",rs,s);
  await removeMissing("devices",ds.map(x=>x.id),s,orgId); await removeMissing("objects",os.map(x=>x.id),s,orgId);
  await removeMissing("customers",cs.map(x=>x.id),s,orgId); await removeMissing("stock_items",ss.map(x=>x.id),s,orgId);
  await removeMissing("maintenance_records",ms.map(x=>x.id),s,orgId); await removeMissing("retired_devices",rs.map(x=>x.id),s,orgId);
}

export function syncWorkspace(s,w) {
  // Serialize full-workspace syncs so an older snapshot cannot finish after
  // a newer one and accidentally delete rows that were just saved.
  const task = syncQueue.then(() => syncWorkspaceNow(s,w));
  syncQueue = task.catch(() => {});
  return task;
}

export async function logWorkspaceActivity(session, profile, entry) {
  const payload = {
    organization_id: profile.organization_id,
    actor_id: session.user.id,
    actor_name: profile.display_name || session.user.email || "Pracovník",
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId ? String(entry.entityId) : null,
    entity_label: entry.entityLabel || "Záznam",
    details: entry.details || {}
  };
  const rows = await request("activity_logs?select=*", session, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(payload)
  });
  return rows?.[0] || { ...payload, created_at: new Date().toISOString(), id: crypto.randomUUID() };
}
