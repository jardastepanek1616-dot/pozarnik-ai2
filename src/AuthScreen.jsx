import React,{useEffect,useState} from "react";
import {signIn,signUp,requestPasswordReset,updateRecoveredPassword,joinWorkspace} from "./supabase";
export default function AuthScreen({onAuthenticated}) {
 const [mode,setMode]=useState("signin"),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[name,setName]=useState(""),[invite,setInvite]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[recoveryToken,setRecoveryToken]=useState("");
 useEffect(()=>{
  const hash=new URLSearchParams(window.location.hash.slice(1));
  const type=hash.get("type");
  const errorCode=hash.get("error_code")||hash.get("error");
  if(errorCode){
   setError(errorCode==="otp_expired"?"Odkaz už není platný nebo jeho platnost vypršela. Požádej o nový.":"Ověřovací odkaz se nepodařilo použít. Požádej o nový e-mail.");
   setMode("signin");
   window.history.replaceState({},document.title,window.location.pathname+window.location.search);
   return;
  }
  if(type==="recovery"&&hash.get("access_token")){
   setRecoveryToken(hash.get("access_token"));
   setMode("newpassword");
   window.history.replaceState({},document.title,window.location.pathname+window.location.search);
   return;
  }
  if((type==="signup"||type==="invite")&&hash.get("access_token")){
   setNotice("E-mail byl úspěšně ověřen. Nyní se můžeš přihlásit svým e-mailem a heslem.");
   setMode("signin");
   window.history.replaceState({},document.title,window.location.pathname+window.location.search);
  }
 },[]);
 async function finishJoin(session,code,memberName){await joinWorkspace(session,code,memberName);localStorage.removeItem("pozarnik_pending_invite");await onAuthenticated(session);}
 async function submit(e){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(mode==="signin"){
    const s=await signIn(email.trim(),password);
    const pending=JSON.parse(localStorage.getItem("pozarnik_pending_invite")||"null");
    if(pending?.code) await finishJoin(s,pending.code,pending.name||email.split("@")[0]);
    else await onAuthenticated(s);
   } else if(mode==="join"){
    if(!invite.trim()) throw new Error("Zadej pozvánkový kód od kolegy.");
    const r=await signUp(email.trim(),password);
    if(r.session) await finishJoin(r.session,invite.trim(),name.trim()||email.split("@")[0]);
    else {localStorage.setItem("pozarnik_pending_invite",JSON.stringify({code:invite.trim(),name:name.trim()}));setNotice("Účet je vytvořený. Potvrď e-mail přes odkaz, který ti pošleme. Potom se přihlas a automaticky se připojíš k firmě.");setMode("signin");}
   } else if(mode==="forgot"){await requestPasswordReset(email.trim());setNotice("Pokud je e-mail registrovaný, poslali jsme odkaz pro obnovu hesla. Zkontroluj také spam.");setMode("signin");}
   else if(mode==="newpassword"){await updateRecoveredPassword(recoveryToken,password);setRecoveryToken("");setPassword("");setNotice("Heslo bylo změněno. Teď se můžeš přihlásit.");setMode("signin");}
  }catch(x){setError(x.message||"Něco se nepovedlo.");}finally{setBusy(false);}
 }
 const field={width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:11,padding:13,fontSize:16,marginBottom:15,background:"#fff",color:"#172033"};
 const title=mode==="signin"?"Přihlášení":mode==="join"?"Připojit se k firmě":mode==="forgot"?"Obnova hesla":"Nastavit nové heslo";
 return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:20,background:"#f3f6fb",fontFamily:"Inter,system-ui,sans-serif"}}><form onSubmit={submit} style={{width:"100%",maxWidth:420,background:"#fff",border:"1px solid #e3e8f0",borderRadius:22,padding:26,boxSizing:"border-box",boxShadow:"0 18px 55px #0f172a14"}}><div style={{display:"flex",alignItems:"center",gap:11,fontSize:27,fontWeight:850,color:"#d43b32"}}><img src="/icons/pozarnik-logo-512.png" alt="" aria-hidden="true" style={{width:39,height:46,objectFit:"contain"}}/><span>Požárník</span></div><div style={{marginTop:8,fontSize:14,color:"#64748b"}}>Centrální evidence požární techniky</div><h1 style={{margin:"24px 0 7px",fontSize:25,color:"#172033"}}>{title}</h1><p style={{margin:"0 0 22px",color:"#64748b"}}>{mode==="join"?"Zadej pozvánkový kód od člena firmy. Všichni budete mít stejná práva a společná data.":mode==="forgot"?"Pošleme ti e-mail s odkazem pro nastavení nového hesla.":mode==="newpassword"?"Zadej nové heslo ke svému účtu.":"Evidence a správa požární techniky na jednom místě."}</p>
 {mode!=="newpassword"&&<><label>E-mail</label><input style={field} type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="vas@email.cz"/></>}
 {mode==="join"&&<><label>Jméno pracovníka</label><input style={field} required value={name} onChange={e=>setName(e.target.value)} placeholder="Např. Petr"/><label>Pozvánkový kód</label><input style={field} required value={invite} onChange={e=>setInvite(e.target.value.toUpperCase())} placeholder="Kód od kolegy" autoCapitalize="characters"/></>}
 {(mode==="signin"||mode==="join"||mode==="newpassword")&&<><label>{mode==="newpassword"?"Nové heslo":"Heslo"}</label><input style={field} type="password" minLength={6} required autoComplete={mode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Alespoň 6 znaků"/></>}
 {error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}{notice&&<p role="status" style={{color:"#1d4ed8"}}>{notice}</p>}
 <button disabled={busy} style={{width:"100%",border:0,borderRadius:12,padding:14,background:"#dc2626",color:"#fff",fontWeight:800}}>{busy?"Chvilku…":mode==="signin"?"Přihlásit se":mode==="join"?"Vytvořit účet a připojit":mode==="forgot"?"Poslat obnovovací e-mail":"Uložit nové heslo"}</button>
 {mode==="signin"&&<><button type="button" onClick={()=>{setMode("forgot");setError("");setNotice("");}} style={{width:"100%",border:0,background:"transparent",padding:"14px 8px 4px",fontWeight:700,color:"#475569"}}>Zapomněl jsem heslo</button><button type="button" onClick={()=>{setMode("join");setError("");setNotice("");}} style={{width:"100%",border:0,background:"transparent",padding:"14px 8px 4px",fontWeight:700,color:"#475569"}}>Mám pozvánku do firmy – vytvořit účet</button></>}
 {(mode==="join"||mode==="forgot"||mode==="newpassword")&&<button type="button" onClick={()=>{setMode("signin");setError("");setNotice("");setPassword("");}} style={{width:"100%",border:0,background:"transparent",padding:"14px 8px 4px",fontWeight:700,color:"#475569"}}>Zpět na přihlášení</button>}
 <p style={{fontSize:11,color:"#94a3b8",textAlign:"center"}}>Přístup do firemního prostoru je pouze na pozvánku.</p></form></main>;
}