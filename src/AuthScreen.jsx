import React, { useEffect, useState } from "react";
import authExtinguisher from "./assets/hasicak-praskovy.png";
import { signIn, signUp, requestPasswordReset, updateRecoveredPassword, joinWorkspace } from "./supabase";

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recoveryToken, setRecoveryToken] = useState("");

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const type = hash.get("type");
    const errorCode = hash.get("error_code") || hash.get("error");
    if (errorCode) {
      setError(errorCode === "otp_expired" ? "Odkaz už není platný nebo jeho platnost vypršela. Požádej o nový." : "Ověřovací odkaz se nepodařilo použít. Požádej o nový e-mail.");
      setMode("signin");
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      return;
    }
    if (type === "recovery" && hash.get("access_token")) {
      setRecoveryToken(hash.get("access_token"));
      setMode("newpassword");
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      return;
    }
    if ((type === "signup" || type === "invite") && hash.get("access_token")) {
      setNotice("E-mail byl úspěšně ověřen. Nyní se můžeš přihlásit svým e-mailem a heslem.");
      setMode("signin");
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
    }
  }, []);

  async function finishJoin(session, code, memberName) {
    await joinWorkspace(session, code, memberName);
    localStorage.removeItem("pozarnik_pending_invite");
    await onAuthenticated(session);
  }

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      if (mode === "signin") {
        const s = await signIn(email.trim(), password);
        const pending = JSON.parse(localStorage.getItem("pozarnik_pending_invite") || "null");
        if (pending?.code) await finishJoin(s, pending.code, pending.name || email.split("@")[0]);
        else await onAuthenticated(s);
      } else if (mode === "join") {
        if (!invite.trim()) throw new Error("Zadej pozvánkový kód od kolegy.");
        const r = await signUp(email.trim(), password);
        if (r.session) await finishJoin(r.session, invite.trim(), name.trim() || email.split("@")[0]);
        else {
          localStorage.setItem("pozarnik_pending_invite", JSON.stringify({ code: invite.trim(), name: name.trim() }));
          setNotice("Účet je vytvořený. Potvrď e-mail přes odkaz, který ti pošleme. Potom se přihlas a automaticky se připojíš k firmě.");
          setMode("signin");
        }
      } else if (mode === "forgot") {
        await requestPasswordReset(email.trim());
        setNotice("Pokud je e-mail registrovaný, poslali jsme odkaz pro obnovu hesla. Zkontroluj také spam.");
        setMode("signin");
      } else if (mode === "newpassword") {
        await updateRecoveredPassword(recoveryToken, password);
        setRecoveryToken(""); setPassword("");
        setNotice("Heslo bylo změněno. Teď se můžeš přihlásit.");
        setMode("signin");
      }
    } catch (x) {
      setError(x.message || "Něco se nepovedlo.");
    } finally {
      setBusy(false);
    }
  }

  const field = {
    width: "100%", boxSizing: "border-box", border: "1px solid #34445d",
    borderRadius: 12, padding: "14px 15px", fontSize: 16, marginBottom: 17,
    background: "#111e31", color: "#f8fafc", outline: "none"
  };
  const title = mode === "signin" ? "Vítej zpět" : mode === "join" ? "Připojit se k firmě" : mode === "forgot" ? "Obnova hesla" : "Nastavit nové heslo";

  return (
    <main className="pa-auth-shell">
      <div className="pa-auth-scene" aria-hidden="true"><img src={authExtinguisher} alt="" /></div>
      <div className="pa-auth-glow pa-auth-glow-one" />
      <div className="pa-auth-glow pa-auth-glow-two" />
      <form className="pa-auth-card" onSubmit={submit}>
        <div className="pa-auth-brand">
          <img src="/pozarnik-web-logo.png?v=3" alt="Požárník" />
        </div>
        <div className="pa-auth-eyebrow"><span /> BEZPEČNOST POD KONTROLOU</div>
        <h1>{title}</h1>
        <p className="pa-auth-description">
          {mode === "join" ? "Zadej pozvánkový kód od člena firmy. Všichni budete mít stejná práva a společná data."
            : mode === "forgot" ? "Pošleme ti e-mail s odkazem pro nastavení nového hesla."
            : mode === "newpassword" ? "Zadej nové heslo ke svému účtu."
            : "Centrální evidence a správa požární techniky na jednom místě."}
        </p>
        {mode !== "newpassword" && <>
          <label className="pa-auth-label">E-mail</label>
          <input style={field} type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="vas@email.cz" />
        </>}
        {mode === "join" && <>
          <label className="pa-auth-label">Jméno pracovníka</label>
          <input style={field} required value={name} onChange={e => setName(e.target.value)} placeholder="Např. Petr" />
          <label className="pa-auth-label">Pozvánkový kód</label>
          <input style={field} required value={invite} onChange={e => setInvite(e.target.value.toUpperCase())} placeholder="Kód od kolegy" autoCapitalize="characters" />
        </>}
        {(mode === "signin" || mode === "join" || mode === "newpassword") && <>
          <label className="pa-auth-label">{mode === "newpassword" ? "Nové heslo" : "Heslo"}</label>
          <input style={field} type="password" minLength={6} required autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Alespoň 6 znaků" />
        </>}
        {error && <p className="pa-auth-message pa-auth-error" role="alert">{error}</p>}
        {notice && <p className="pa-auth-message pa-auth-notice" role="status">{notice}</p>}
        <button className="pa-auth-submit" disabled={busy}>{busy ? "Chvilku…" : mode === "signin" ? "Přihlásit se" : mode === "join" ? "Vytvořit účet a připojit" : mode === "forgot" ? "Poslat obnovovací e-mail" : "Uložit nové heslo"}</button>
        {mode === "signin" && <>
          <button type="button" className="pa-auth-link" onClick={() => { setMode("forgot"); setError(""); setNotice(""); }}>Zapomněl jsem heslo</button>
          <button type="button" className="pa-auth-link" onClick={() => { setMode("join"); setError(""); setNotice(""); }}>Mám pozvánku do firmy – vytvořit účet</button>
        </>}
        {(mode === "join" || mode === "forgot" || mode === "newpassword") && <button type="button" className="pa-auth-link" onClick={() => { setMode("signin"); setError(""); setNotice(""); setPassword(""); }}>Zpět na přihlášení</button>}
        <div className="pa-auth-footer"><span className="pa-auth-lock">▣</span> Zabezpečený firemní prostor · Přístup pouze na pozvánku</div>
      </form>
    </main>
  );
}
