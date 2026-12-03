import React,{useEffect,useState} from "react";
import {signIn,signUp,requestPasswordReset,updateRecoveredPassword} from "./supabase";
export default function AuthScreen({onAuthenticated}) {
 const [mode,setMode]=useState("signin"),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[recoveryToken,setRecoveryToken]=useState("");
 useEffect(()=>{
   const hash=new URLSearchParams(window.location.hash.slice(1));
   if(hash.get("type")==="recovery" && hash.get("access_token")){
     setRecoveryToken(hash.get("access_token"));setMode("newpassword");
     window.history.replaceState({},document.title,window.location.pathname+window.location.search);
   }
 },[]);
 async function submit(e){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(mode==="signin"){const s=await signIn(email.trim(),password);await onAuthenticated(s);}
   else if(mode==="signup"){const r=await signUp(email.trim(),password);if(r.session)await onAuthenticated(r.session);else{setNotice("Účet je vytvořený. Potvrď e-mail přes odkaz, který ti pošleme, a potom se přihlas.");setMode("signin");}}
   else if(mode==="forgot"){await requestPasswordReset(email.trim());setNotice("Pokud je e-mail registrovaný, poslali jsme na něj odkaz pro obnovu hesla. Zkontroluj také spam.");setMode("signin");}
   else if(mode==="newpassword"){await updateRecoveredPassword(recoveryToken,password);setRecoveryToken("");setPassword("");setNotice("Heslo bylo změněno. Teď se můžeš přihlásit novým heslem.");setMode("signin");}
  }catch(x){setError(x.message||"Něco se nepovedlo.");}finally{setBusy(false);}
 }
 const field={width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:11,padding:13,fontSize:16,marginBottom:16,background:"#fff",color:"#172033"};
 const title=mode==="signin"?"Přihlášení":mode==="signup"?"Vytvořit účet":mode==="forgot"?"Obnova hesla":"Nastavit nové heslo";
 return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:20,background:"#f3f6fb",fontFamily:"Inter,system-ui,sans-serif"}}><form onSubmit={submit} style={{width:"100%",maxWidth:420,background:"#fff",border:"1px solid #e3e8f0",borderRadius:22,padding:26,boxSizing:"border-box",boxShadow:"0 18px 55px #0f172a14"}}><div style={{fontSize:23,fontWeight:850,color:"#dc2626"}}>🧯 Požárník AI</div><h1 style={{margin:"24px 0 7px",fontSize:25,color:"#172033"}}>{title}</h1><p style={{margin:"0 0 22px",color:"#64748b"}}>{mode==="forgot"?"Pošleme ti e-mail s odkazem pro nastavení nového hesla.":mode==="newpassword"?"Zadej nové heslo ke svému účtu.":"Bezpečná evidence požární techniky na jednom místě."}</p>{mode!=="newpassword"&&<><label>E-mail</label><input style={field} type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="vas@email.cz"/></>}{(mode==="signin"||mode==="signup"||mode==="newpassword")&&<><label>{mode==="newpassword"?"Nové heslo":"Heslo"}</label><input style={field} type="password" minLength={6} required autoComplete={mode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Alespoň 6 znaků"/></>}{error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}{notice&&<p role="status" style={{color:"#1d4ed8"}}>{notice}</p>}<button disabled={busy} style={{width:"100%",border:0,borderRadius:12,padding:14,background:"#dc2626",color:"#fff",fontWeight:800}}>{busy?"Chvilku…":mode==="signin"?"Přihlásit se":mode==="signup"?"Vytvořit účet":mode==="forgot"?"Poslat obnovovací e-mail":"Uložit nové heslo"}</button>{mode==="signin"&&<button type="button" onClick={()=>{setMode("forgot");setError("");setNotice("");}} style={{width:"100%",border:0,background:"transparent",padding:"14px 8px 4px",fontWeight:700,color:"#475569"}}>Zapomněl jsem heslo</button>}<button type="button" onClick={()=>{setMode(mode==="signin"||mode==="forgot"?"signup":"signin");setError("");setNotice("");setPassword("");}} style={{width:"100%",border:0,background:"transparent",padding:"14px 8px 4px",fontWeight:700,color:"#475569"}}>{mode==="signin"||mode==="forgot"?"Nemáš účet? Zaregistruj se":"Už máš účet? Přihlas se"}</button><p style={{fontSize:11,color:"#94a3b8",textAlign:"center"}}>Tvoje data jsou oddělená od ostatních účtů.</p></form></main>;
}
