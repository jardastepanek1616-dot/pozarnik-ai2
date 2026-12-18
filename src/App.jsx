import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import "./styles.css";
import AuthScreen from "./AuthScreen";
import { getSession, loadWorkspace, loadInspectionUpdates, signOut, syncWorkspace, createWorkspaceInvite, logWorkspaceActivity, getOrganizationSettings, updateOrganizationSettings, getWorkspaceMembers, getWorkspaceOwnerStatus, removeWorkspaceMember, touchWorkspaceMemberPresence, updateMyWorkspaceDisplayName } from "./supabase";

import hasicakCo2 from "./assets/hasicak-co2.png";
import hasicakPraskovy from "./assets/hasicak-praskovy.png";
import hasicakVodni from "./assets/hasicak-vodni.png";
import hydrantImage from "./assets/hydrant.png";

// Vlastní 3D navigační ikony Požárník (průhledné PNG)
import navPrehled from "./assets/nav-icons/prehled.png";
import navObjekty from "./assets/nav-icons/objekty.png";
import navSklad from "./assets/nav-icons/sklad.png";
import navKontroly from "./assets/nav-icons/kontroly.png";
import navZpravy from "./assets/nav-icons/zpravy.png";
import navVice from "./assets/nav-icons/vice.png";
import navQr from "./assets/nav-icons/qr-skener.png";

import {
  QRCodeSVG,
} from "qrcode.react";

import {
  BrowserMultiFormatReader,
} from "@zxing/browser";

import {
  initialCustomers,
  initialObjects,
  initialStock,
  initialMaintenance,
  initialRetired,
} from "./data/initialData";

import {
  createObjectId,
  createCustomerId,
  createDeviceId,
} from "./utils/deviceId";

import {
  LEGAL_RULES,
  calculatePeriodicYear,
  calculateLifeEnd,
  getDeviceStatus,
  getStatusIcon,
  formatDate,
} from "./utils/deadlines";

/* =========================================================
   QR
========================================================= */

function getQrUrl(deviceId) {
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://pozarnik-ai2.pages.dev";
  return `${baseUrl}/device/${encodeURIComponent(deviceId)}`;
}

function getFloorRank(item) {
  const value = String((item && item.floor) || '') + ' ' + String((item && item.location) || '');
  const normalized = value.toLocaleLowerCase('cs-CZ');
  if (/st[rř]echa|podkrov[ií]/.test(normalized)) return 10000;
  if (/suter[eé]n|sklep|podzem/.test(normalized)) return -100;
  if (/p[rř][ií]zem[ií]|vstup/.test(normalized)) return 0;
  const match = normalized.match(/(-?\d+)\s*\.?\s*(patro|np|n\.p\.)/);
  if (match) return Number(match[1]);
  const number = normalized.match(/(-?\d+)/);
  return number ? Number(number[1]) : 5000;
}

function getHydrantOrdinal(object, device) {
  const hydrants = (object?.devices || []).filter((item) => item.type === "HYDRANT");
  const floorRank = (item) => {
    const value = `${item.floor || ""} ${item.location || ""}`.toLocaleLowerCase("cs-CZ");
    if (/suter[eé]n|sklep|podzem/.test(value)) return -100;
    if (/p[rř][ií]zem[ií]|vstup/.test(value)) return 0;
    const match = value.match(/(-?\d+)\\s*\\.?\\s*(patro|np|n\\.p\\.)/);
    if (match) return Number(match[1]);
    const number = value.match(/(-?\d+)/);
    return number ? Number(number[1]) : 999;
  };
  const sorted = [...hydrants].sort((left, right) => floorRank(left) - floorRank(right) || String(left.location || "").localeCompare(String(right.location || ""), "cs"));
  const index = sorted.findIndex((item) => item.id === device?.id);
  return index >= 0 ? index + 1 : null;
}

function getIdFromQrValue(value) {
  const clean = String(value || "").trim();

  if (!clean) {
    return "";
  }

  try {
    const url = new URL(clean);

    const match =
      url.pathname.match(
        /\/device\/([^/]+)\/?$/
      );

    if (match) {
      return decodeURIComponent(
        match[1]
      );
    }
  } catch {
    // Není URL – může to být přímo ID.
  }

  const parts = clean.split("/");

  return decodeURIComponent(
    parts[parts.length - 1]
  );
}

/* =========================================================
   MENU
========================================================= */

const menu = [
  ["dashboard", navPrehled, "Přehled"],
  ["objects", navObjekty, "Objekty"],
  ["stock", navSklad, "Sklad"],
  ["reports", navZpravy, "Zprávy"],
  ["controls", navKontroly, "Kontroly"],
  ["plan", navKontroly, "Plán práce"],
  ["more", navVice, "Více"],
];

const iconPaths = {
  "layout-dashboard": <><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></>,
  "building-2": <><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h1m6 0h1M8 10h1m6 0h1M8 14h1m6 0h1"/></>,
  "package": <><path d="m12 2 9 5-9 5-9-5 9-5ZM3 7v10l9 5 9-5V7M12 12v10"/></>,
  "file-text": <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
  "calendar-check": <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 6 2 2 5-5"/></>,
  "ellipsis": <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
};
function MenuIcon({ name, size = 22 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}
function ExtinguisherLogo() {
  return <svg width="27" height="32" viewBox="0 0 28 34" fill="none" aria-hidden="true"><path d="M12 6h8v4h-8z" fill="white"/><path d="M15 6V3h7l3 4" stroke="white" strokeWidth="2.3" strokeLinecap="round"/><path d="M13 10h7a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-7a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4Z" fill="white"/><rect x="12" y="17" width="9" height="7" rx="1" fill="#dc2626"/><path d="M9 13H5l-2 6" stroke="white" strokeWidth="2" strokeLinecap="round"/></svg>;
}

function UiIcon({ name, size = 22 }) {
  const paths = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9"/><path d="M9 21v-8h6v8"/></>,
    building: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3"/></>,
    package: <><path d="m3 7 9-4 9 4v10l-9 4-9-4z"/><path d="m3 7 9 5 9-5M12 12v9"/></>,
    file: <><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4M9 13h6M9 17h6"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 15h3"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    extinguisher: <><path d="M10 5h5M12 5V3h5l2 2M10 8h6l2 3v9a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-9zM8 12H6v5M11 8V5M11 14h4M13 12v5"/></>,
    inspection: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6M9 11h6M9 15h3m2 2 1.5 1.5L19 15"/></>,
    pressure: <><circle cx="12" cy="13" r="8"/><path d="M12 13 16 9M8 3h8M12 5v2"/></>,
    wrench: <><path d="M14.5 6.5a5 5 0 0 0-6.8 6.8L3 18l3 3 4.7-4.7a5 5 0 0 0 6.8-6.8L14 13l-3-3z"/></>,
    replace: <><path d="M20 7h-5l2-2M4 17h5l-2 2"/><path d="M5 8a7 7 0 0 1 12-2l1 1M19 16a7 7 0 0 1-12 2l-1-1"/></>,
    retire: <><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.extinguisher}</svg>;
}

/* =========================================================
   ZÁVADY
========================================================= */

const EXTINGUISHER_FAULTS = [
  ["PLAST", "🔩", "Poškozený plášť"],
  ["PLOMBA", "🔒", "Chybí plomba"],
  ["HADICE", "💦", "Poškozená hadice"],
  ["TLAK", "📉", "Nízký tlak"],
  ["DRZAK", "🧱", "Poškozený držák"],
  ["PRISTUP", "🚧", "Špatně přístupný"],
  ["JINA", "📝", "Jiná závada"],
];

const HYDRANT_FAULTS = [
  ["SKRIN", "🔧", "Poškozená skříň hydrantu"],
  ["HADICE", "🚿", "Poškozená nebo netěsná hadice"],
  ["SPOJKY", "🔩", "Poškozené spojky nebo proudnice"],
  ["UNIK", "💧", "Únik vody"],
  ["TLAK", "📉", "Nedostatečný tlak nebo průtok"],
  ["VENTIL", "🔒", "Nefunkční uzávěr nebo ventil"],
  ["PRISTUP", "🚧", "Hydrant špatně přístupný"],
  ["JINA", "📝", "Jiná závada"],
];

/* =========================================================
   APP
========================================================= */

function App() {
  const [screen, setScreen] =
    useState("dashboard");

  const [customers, setCustomers] = useState([]);
  const [objects, setObjects] = useState([]);
  const [stock, setStock] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [retired, setRetired] = useState([]);
  const [authSession, setAuthSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [workspaceProfile, setWorkspaceProfile] = useState(null);
  const [organizationInfo, setOrganizationInfo] = useState({ companyName: "", ico: "", dic: "", address: "", phone: "", email: "", website: "" });
  const [activityLogs, setActivityLogs] = useState([]);
  const [showMembers, setShowMembers] = useState(false);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState("");
  const [isWorkspaceOwner, setIsWorkspaceOwner] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [profileNameEditing, setProfileNameEditing] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileNameSaving, setProfileNameSaving] = useState(false);
  const [profileNameError, setProfileNameError] = useState("");
  const [selectedMemberProfile, setSelectedMemberProfile] = useState(null);

  async function handleCreateWorkspaceInvite() {
    setInviteLoading(true);
    setInviteError("");
    setInviteCode("");
    try {
      const result = await createWorkspaceInvite(authSession);
      const code = typeof result === "string" ? result : Array.isArray(result) ? result[0] : result?.code || result?.create_workspace_invite;
      if (!code) throw new Error("Pozvánku se nepodařilo vytvořit. Zkus to prosím znovu.");
      setInviteCode(String(code));
    } catch (error) {
      setInviteError(error.message || "Pozvánku se nepodařilo vytvořit.");
    } finally {
      setInviteLoading(false);
    }
  }

  async function openWorkspaceMembers() {
    setShowMembers(true);
    setMembersLoading(true);
    setMembersError("");
    try {
      const [members, isOwner] = await Promise.all([
        getWorkspaceMembers(authSession),
        getWorkspaceOwnerStatus(authSession),
      ]);
      setWorkspaceMembers(members);
      setIsWorkspaceOwner(isOwner);
    } catch (error) {
      setMembersError(error.message || "Seznam členů se nepodařilo načíst.");
    } finally {
      setMembersLoading(false);
    }
  }

  async function handleRemoveWorkspaceMember(member) {
    if (!isWorkspaceOwner || !member?.user_id || member.user_id === authSession?.user?.id) return;
    const memberName = member.display_name || "tento člen";
    const confirmed = window.confirm(
      `Opravdu chceš odebrat člena ${memberName}? Jeho přístup a účet budou odstraněny. Firemní požární záznamy zůstanou zachované a v historii bude uvedeno „Odebraný člen“.`
    );
    if (!confirmed) return;

    setRemovingMemberId(member.user_id);
    try {
      await removeWorkspaceMember(authSession, member.user_id);
      setWorkspaceMembers((current) => current.filter((item) => item.user_id !== member.user_id));
      setSelectedMemberProfile(null);
      alert("Člen byl odebrán. Firemní záznamy zůstaly zachované.");
    } catch (error) {
      setMembersError(error.message || "Člena se nepodařilo odebrat.");
      alert(error.message || "Člena se nepodařilo odebrat.");
      // Refresh in case the company membership was removed but Auth cleanup failed.
      openWorkspaceMembers();
    } finally {
      setRemovingMemberId("");
    }
  }

  async function recordActivity(action, entityType, entityId, entityLabel, details = {}) {
    if (!authSession || !workspaceProfile) return;
    try {
      const entry = await logWorkspaceActivity(authSession, workspaceProfile, { action, entityType, entityId, entityLabel, details });
      setActivityLogs((current) => [entry, ...current].slice(0, 100));
    } catch (error) {
      console.error("Historii činnosti se nepodařilo uložit:", error);
    }
  }

  async function initializeSession(session) {
    setWorkspaceReady(false);
    setSyncError("");
    const workspace = await loadWorkspace(session);
    setWorkspaceProfile(workspace.profile);
    const companySettings = await getOrganizationSettings(session, workspace.profile.organization_id);
    setOrganizationInfo(companySettings);
    setActivityLogs(workspace.activityLogs || []);
    if (workspace.isEmpty) {
      const starter = { customers: initialCustomers, objects: initialObjects, stock: initialStock, maintenance: initialMaintenance, retired: initialRetired };
      await syncWorkspace(session, starter);
      setCustomers(starter.customers); setObjects(starter.objects); setStock(starter.stock);
      setMaintenance(starter.maintenance); setRetired(starter.retired);
    } else {
      setCustomers(workspace.customers); setObjects(workspace.objects); setStock(workspace.stock);
      setMaintenance(workspace.maintenance); setRetired(workspace.retired);
    }
    setAuthSession(session); setWorkspaceReady(true); setAuthReady(true);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try { const session = await getSession(); if (!active) return; if (session) await initializeSession(session); else setAuthReady(true); }
      catch (error) { if (active) { setSyncError(error.message || "Nepodařilo se načíst data."); setAuthReady(true); } }
    })();
  return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authSession || !workspaceReady) return;
    const touch = () => touchWorkspaceMemberPresence(authSession).catch((error) => console.warn("Aktivitu člena se nepodařilo aktualizovat:", error));
    touch();
    const timer = window.setInterval(touch, 60_000);
    window.addEventListener("focus", touch);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", touch); };
  }, [authSession, workspaceReady]);

  useEffect(() => {
    if (!authSession || !workspaceReady) return;
    let active = true;
    let loading = false;

    const refreshInspectionProgress = async () => {
      if (loading) return;
      loading = true;
      try {
        const remoteObjects = await loadInspectionUpdates(authSession);
        if (!active) return;

        setObjects((current) => {
          let changed = false;
          const merged = current.map((localObject) => {
            const remoteObject = remoteObjects.find((item) => item.id === localObject.id);
            if (!remoteObject) return localObject;

            const localSession = localObject.inspectionSession;
            const remoteSession = remoteObject.inspectionSession;
            const session = localSession === null
              ? null
              : localSession || remoteSession
                ? {
                    ...(remoteSession || {}),
                    ...(localSession || {}),
                    completedDeviceIds: Array.from(new Set([
                      ...(remoteSession?.completedDeviceIds || []),
                      ...(localSession?.completedDeviceIds || []),
                    ])),
                  }
                : undefined;

            const remoteDevices = new Map((remoteObject.devices || []).map((device) => [device.id, device]));
            const devices = (localObject.devices || []).map((localDevice) => {
              const remoteDevice = remoteDevices.get(localDevice.id);
              if (!remoteDevice) return localDevice;
              const historyById = new Map();
              [...(localDevice.history || []), ...(remoteDevice.history || [])].forEach((item) => {
                if (item?.id) historyById.set(item.id, item);
              });
              const history = Array.from(historyById.values()).sort((a, b) =>
                String(a.date || "").localeCompare(String(b.date || "")) || String(a.id).localeCompare(String(b.id))
              );
              const mergedDevice = {
                ...localDevice,
                history,
                lastCheck: [localDevice.lastCheck, remoteDevice.lastCheck].filter(Boolean).sort().at(-1) || "",
              };
              if (JSON.stringify(mergedDevice) !== JSON.stringify(localDevice)) changed = true;
              return mergedDevice;
            });

            const mergedObject = {
              ...localObject,
              devices,
              ...(session ? { inspectionSession: session } : localSession === null ? { inspectionSession: null } : {}),
            };
            if (JSON.stringify(mergedObject.inspectionSession || null) !== JSON.stringify(localObject.inspectionSession || null)) changed = true;
            return mergedObject;
          });
          return changed ? merged : current;
        });
      } catch (error) {
        console.warn("Průběžná synchronizace kontrol se nepodařila:", error);
      } finally {
        loading = false;
      }
    };

    refreshInspectionProgress();
    const timer = window.setInterval(refreshInspectionProgress, 3000);
    window.addEventListener("focus", refreshInspectionProgress);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshInspectionProgress);
    };
  }, [authSession, workspaceReady]);

  useEffect(() => {
    if (!authSession || !workspaceReady) return;
    const timer = setTimeout(() => {
      syncWorkspace(authSession, { customers, objects, stock, maintenance, retired })
        .then(() => setSyncError(""))
        .catch((error) => setSyncError(error.message || "Data se nepodařilo uložit."));
    }, 700);
    return () => clearTimeout(timer);
  }, [authSession, workspaceReady, customers, objects, stock, maintenance, retired]);

  const [selectedObjectId, setSelectedObjectId] =
    useState(null);

  const [printReportObjectId, setPrintReportObjectId] = useState(null);
  const [printReportSnapshot, setPrintReportSnapshot] = useState(null);
  const printWindowRef = useRef(null);

  // Okno otevřeme přímo v reakci na klepnutí. iOS PWA totiž nemusí
  // povolit window.print() vyvolané až z React useEffect.
  const openReportPrint = (objectId, report = null) => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      window.alert("Pro tisk povol otevření nového okna a zkus to znovu.");
      return;
    }
    printWindowRef.current = printWindow;
    setPrintReportSnapshot(report);
    setPrintReportObjectId(objectId);
  };

  useEffect(() => {
    if (!printReportObjectId || !printWindowRef.current) return;
    const printWindow = printWindowRef.current;
    const reportElement = document.querySelector(".print-report");
    if (!reportElement) {
      printWindow.close();
      printWindowRef.current = null;
      return;
    }

    const printable = reportElement.cloneNode(true);
    printable.style.display = "block";
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML).join("\n");
    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Protokol Požárník</title>${styles}
      <style>
        html,body{background:#fff!important;color:#111827!important;margin:0;padding:0}
        body{padding:12mm;font-family:Arial,Helvetica,sans-serif}
        .print-report{display:block!important}
        @page{size:A4;margin:12mm}
        .pa-print-toolbar{position:sticky;top:0;z-index:9999;display:flex;justify-content:center;gap:10px;padding:12px;background:#172033;color:#fff;font:600 14px Arial,sans-serif}
        .pa-print-toolbar button{border:0;border-radius:9px;padding:11px 18px;background:#dc2626;color:#fff;font-weight:700;font-size:14px}
        .pa-print-toolbar span{align-self:center;font-size:12px;font-weight:400;opacity:.85}
        @media print{body{padding:0}.pa-print-toolbar{display:none!important}}
      </style></head><body></body></html>`);
    printWindow.document.close();
    const toolbar = printWindow.document.createElement("div");
    toolbar.className = "pa-print-toolbar";
    const printButton = printWindow.document.createElement("button");
    printButton.type = "button";
    printButton.textContent = "Tisknout / Uložit jako PDF";
    printButton.addEventListener("click", () => { printWindow.focus(); printWindow.print(); });
    const toolbarHint = printWindow.document.createElement("span");
    toolbarHint.textContent = "Pokud se tisk neotevře automaticky, klepněte na tlačítko.";
    toolbar.appendChild(printButton);
    toolbar.appendChild(toolbarHint);
    printWindow.document.body.appendChild(toolbar);
    const appWrapper = printWindow.document.createElement("div");
    appWrapper.className = "pozarnik-app";
    appWrapper.appendChild(printable);
    printWindow.document.body.appendChild(appWrapper);
    const safePart = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
    const printAddress = printObject?.address || printObject?.name || "Objekt";
    printWindow.document.title = safePart(printAddress) + "_" + safePart(printReport?.reportNumber || "Protokol");
    printWindowRef.current = null;

    const cleanup = () => {
      setPrintReportObjectId(null);
      setPrintReportSnapshot(null);
    };
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    printWindow.addEventListener("pagehide", cleanup, { once: true });
    const timer = printWindow.setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 500);
    return () => printWindow.clearTimeout(timer);
  }, [printReportObjectId, printReportSnapshot]);

  const [selectedDeviceId, setSelectedDeviceId] =
    useState(null);
  const [inventoryDetail, setInventoryDetail] = useState(null);

  const [showObjectInspection, setShowObjectInspection] =
    useState(false);

  const [inspectionFromObjectList, setInspectionFromObjectList] =
    useState(false);

  const [showAddObject, setShowAddObject] =
    useState(false);

  const [showAddDevice, setShowAddDevice] =
    useState(false);

  const [showEditDevice, setShowEditDevice] =
    useState(false);

  const [showInspection, setShowInspection] =
    useState(false);

  const [showAddStock, setShowAddStock] =
    useState(false);

  const [showScanner, setShowScanner] =
    useState(false);

  const [pendingQrDeviceId, setPendingQrDeviceId] =
    useState(null);

  const qrAudioContextRef = useRef(null);

  const [qrDevice, setQrDevice] =
    useState(null);

  const [showQrLabels, setShowQrLabels] =
    useState(false);

  const [controlYear, setControlYear] =
    useState(2027);

  const [octoberObjects, setOctoberObjects] =
    useState([]);

  const selectedObject =
    objects.find(
      (object) =>
        object.id ===
        selectedObjectId
    );

  const selectedDevice =
    selectedObject?.devices?.find(
      (device) =>
        device.id ===
        selectedDeviceId
    );

  /* =======================================================
     QR – VYHLEDÁNÍ
  ======================================================= */

  function findDeviceByQrId(id) {
    for (const object of objects) {
      const device =
        object.devices?.find(
          (item) =>
            item.id === id
        );

      if (device) {
        return {
          source: "object",
          device,
          object,
        };
      }
    }

    const stockItem =
      stock.find(
        (item) =>
          item.id === id
      );

    if (stockItem) {
      return {
        source: "stock",
        device: stockItem,
        object: null,
      };
    }

    const maintenanceItem =
      maintenance.find(
        (item) =>
          item.id === id
      );

    if (maintenanceItem) {
      return {
        source: "maintenance",
        device: maintenanceItem,
        object: null,
      };
    }

    const retiredItem =
      retired.find(
        (item) =>
          item.id === id
      );

    if (retiredItem) {
      return {
        source: "retired",
        device: retiredItem,
        object: null,
      };
    }

    return null;
  }

  function clearDevicePath() {
    if (
      window.location.pathname.startsWith(
        "/device/"
      )
    ) {
      window.history.replaceState(
        {},
        "",
        "/"
      );
    }
  }

  function openQrResult(found) {
    setQrDevice(found);

    window.history.replaceState(
      {},
      "",
      `/device/${encodeURIComponent(
        found.device.id
      )}`
    );
  }

  function handleQrDetected(value) {
    const scannedValue = String(value || "").trim();
    if (!scannedValue) {
      alert("QR kód je prázdný.");
      return;
    }

    // Pokud právě přiřazujeme QR, uložíme přesně načtenou hodnotu k zařízení.
    if (pendingQrDeviceId) {
      const duplicate = objects.some((object) =>
        (object.devices || []).some((item) =>
          item.id !== pendingQrDeviceId &&
          String(item.assignedQrCode || "").trim() === scannedValue
        )
      );
      if (duplicate) {
        alert("Tento QR kód už je přiřazený k jinému zařízení.");
        return;
      }
      setObjects((current) => current.map((object) => ({
        ...object,
        devices: (object.devices || []).map((item) =>
          item.id === pendingQrDeviceId ? { ...item, assignedQrCode: scannedValue } : item
        ),
      })));
      recordActivity("Přiřazen vlastní QR kód", "device", pendingQrDeviceId, scannedValue);
      setPendingQrDeviceId(null);
      setShowScanner(false);
      return;
    }

    // Nejdřív hledáme přesnou hodnotu vlastního přiřazeného QR kódu.
    let assignedMatch = null;
    for (const object of objects) {
      const device = (object.devices || []).find(
        (item) => String(item.assignedQrCode || "").trim() === scannedValue
      );
      if (device) {
        assignedMatch = { source: "object", device, object };
        break;
      }
    }

    const id = getIdFromQrValue(scannedValue);
    const found = assignedMatch || (id ? findDeviceByQrId(id) : null);

    if (!found) {
      alert("Tento QR kód zatím není přiřazený k žádnému zařízení.");
      return;
    }

    setShowScanner(false);
    if (found.source === "object") {
      if (found.object.inspectionSession && found.object.id === selectedObjectId) {
        const alreadyDone = (found.object.inspectionSession.completedDeviceIds || []).includes(found.device.id);
        if (alreadyDone) {
          alert("Toto zařízení už je v této kontrole označené jako hotové.");
          return;
        }
        openDevice(found.object.id, found.device.id);
        setShowInspection(true);
        return;
      }
      openDevice(found.object.id, found.device.id);
      return;
    }
    openQrResult(found);
  }

  function assignDeviceQr(deviceId) {
    setPendingQrDeviceId(deviceId);
    setShowScanner(true);
  }

  function removeDeviceQr(deviceId) {
    if (!window.confirm("Opravdu odebrat vlastní QR kód?")) return;
    setObjects((current) => current.map((object) => ({
      ...object,
      devices: (object.devices || []).map((item) => {
        if (item.id !== deviceId) return item;
        const { assignedQrCode, ...deviceWithoutQr } = item;
        return deviceWithoutQr;
      }),
    })));
    recordActivity("Odebrán vlastní QR kód", "device", deviceId);
  }

  /* =======================================================
     PŘÍMÝ ODKAZ /device/ID
  ======================================================= */

  useEffect(() => {
    // Po přímém otevření QR odkazu počkáme, až se načtou data z databáze.
    if (!workspaceReady) {
      return;
    }

    const match =
      window.location.pathname.match(
        /^\/device\/([^/]+)\/?$/
      );

    if (!match) {
      return;
    }

    const id =
      decodeURIComponent(
        match[1]
      );

    const found =
      findDeviceByQrId(id);

    if (!found) {
      return;
    }

    if (
      found.source ===
      "object"
    ) {
      setSelectedObjectId(
        found.object.id
      );

      setSelectedDeviceId(
        found.device.id
      );

      setScreen(
        "objects"
      );
    } else {
      setQrDevice(found);
    }
  }, [workspaceReady, objects, stock, maintenance, retired]);

  function startObjectInspection(objectId) {
    const object = objects.find((item) => item.id === objectId);
    if (!object || !(object.devices || []).length) {
      alert("V tomto objektu zatím nejsou žádná zařízení ke kontrole.");
      return;
    }
    const session = {
      id: `CTRL-${Date.now()}`,
      startedAt: new Date().toISOString(),
      completedDeviceIds: [],
    };
    setObjects((current) => current.map((item) =>
      item.id === objectId ? { ...item, inspectionSession: session } : item
    ));
    recordActivity("Zahájena kontrola objektu", "object", objectId, object.name, { deviceCount: object.devices.length });
    setShowObjectInspection(true);
  }

  function cancelObjectInspection(objectId) {
    const object = objects.find((item) => item.id === objectId);
    if (!object?.inspectionSession) return;
    if (!window.confirm("Opravdu ukončit rozpracovanou kontrolu objektu? Její průběh se smaže.")) return;
    setObjects((current) => current.map((item) =>
      item.id === objectId ? { ...item, inspectionSession: null } : item
    ));
    recordActivity("Zrušena kontrola objektu", "object", objectId, object.name);
    setShowObjectInspection(false);
    setInspectionFromObjectList(false);
    setSelectedDeviceId(null);
    clearDevicePath();
  }

  function finishObjectInspection(objectId) {
    const object = objects.find((item) => item.id === objectId);
    const session = object?.inspectionSession;
    if (!object || !session) return;
    const total = (object.devices || []).length;
    const completed = (session.completedDeviceIds || []).length;
    if (completed !== total) {
      alert(`Ještě zbývá zkontrolovat ${total - completed} zařízení.`);
      return;
    }
    const completedAt = new Date().toISOString();
    const reportYear = new Date(completedAt).getFullYear();
    const knownReports = new Map();
    objects.forEach((entry) => {
      [...(entry.objectInspectionReports || []), ...(entry.lastObjectInspection ? [entry.lastObjectInspection] : [])].forEach((savedReport) => {
        const key = savedReport && (savedReport.id || savedReport.sessionId);
        if (key) knownReports.set(key, savedReport);
      });
    });
    const yearReportCount = Array.from(knownReports.values()).filter((savedReport) => {
      const date = new Date(savedReport.completedAt || 0);
      return !Number.isNaN(date.getTime()) && date.getFullYear() === reportYear;
    }).length;
    const reportNumber = 'POZ-' + reportYear + '-' + String(yearReportCount + 1).padStart(3, '0');
    const results = (object.devices || []).map((device) => {
      const historyItem = [...(device.history || [])].reverse().find(
        (entry) => entry.objectInspectionSessionId === session.id
      );
      return {
        deviceId: device.id,
        identifier: device.type === "HYDRANT" ? String(getHydrantOrdinal(object, device) || device.number || device.hydrantNumber || "—") : getDeviceIdentifier(device),
        type: device.type === "HYDRANT" ? "Hydrant" : getTypeName(device.type),
        manufacturer: device.manufacturer || "",
        size: device.size || device.weight || "",
        hydrantType: device.hydrantType || device.diameter || "",
        location: device.location || "",
        floor: device.floor || "",
        serial: device.serial || "",
        pressureTestDate: device.pressureTestDate || "",
        pressureTestValidUntil: device.pressureTestValidUntil || "",
        manufactureYear: device.manufactureYear || "",
        periodicYear: device.periodicYear || device.lastPeriodicYear || "",
        result: historyItem?.result || "VÝSLEDEK CHYBÍ",
        faults: Array.from(new Set([
          ...(Array.isArray(historyItem?.faults) ? historyItem.faults : []),
          ...(Array.isArray(device.activeFaults) ? device.activeFaults : [])
        ].map((fault) => typeof fault === "string" ? fault : (fault?.label || fault?.name || fault?.code || String(fault))).filter(Boolean))),
        note: historyItem?.note || "",
        photo: historyItem?.includePhotoInReport ? (historyItem.photo || null) : null,
        checkedAt: historyItem?.date || completedAt.slice(0, 10),
      };
    });
    const hasHydrants = results.some((item) => String(item.type || "").toLowerCase().includes("hydrant"));
    const hasExtinguishers = results.some((item) => !String(item.type || "").toLowerCase().includes("hydrant"));
    const hydrantComment = [
      "Komentář ke stavu požárních hydrantů",
      "2.1 Doporučení k vybavení hydrantů",
      "Za účelem minimalizace rozsahu případných škod způsobených vodou při zásahu se doporučuje posoudit vhodnost stávajících proudnic. Doporučujeme zvážit jejich výměnu za moderní proudnice s hliníkovými spojkami a kulovým uzávěrem. Toto řešení umožňuje rychlé uzavření proudu vody a jeho bezpečné nasměrování při zásahu.",
      "2.2 Přístupnost hydrantových zařízení",
      "U některých hydrantů se mohou vyskytovat rostliny, provázky, cedule nebo jiné předměty, které nesouvisejí s jejich provozem. Tyto předměty je nutné odstranit, aby byl zajištěn volný přístup k hydrantové skříni a nebyl komplikován případný zásah.",
      "2.3 Kontrola funkčnosti a údržba",
      "Doporučuje se pravidelně ověřovat funkčnost a pohyblivost uzávěrů zařízení pro zásobování požární vodou.",
      "2.4 Právní a technické předpisy",
      "Při zajišťování požární ochrany je třeba respektovat zejména:",
      "Zákon č. 133/1985 Sb., o požární ochraně, zejména § 5.",
      "Vyhlášku č. 246/2001 Sb., o požární prevenci.",
      "Příslušné technické požadavky a normy, včetně ČSN 75 5409."
    ].join("\n\n");
    const extinguisherHeadingStart = hasHydrants ? 5 : 1;
    const extinguisherComment = [
      "Komentář ke stavu hasicích přístrojů",
      `${2}.${extinguisherHeadingStart} Kontrola provozuschopnosti hasicích přístrojů`,
      "Kontrola hasicích přístrojů se provádí v souladu s příslušnými právními předpisy, technickými požadavky a pokyny výrobce.",
      `${2}.${extinguisherHeadingStart + 1} Technický stav a umístění`,
      "Při kontrole se posuzuje zejména celkový technický stav hasicích přístrojů, jejich přístupnost, viditelnost, označení a stav jednotlivých součástí. Hasicí přístroje musí být umístěny na určených místech, snadno přístupné a připravené k použití.",
      `${2}.${extinguisherHeadingStart + 2} Kontroly, údržba a periodické zkoušky`,
      "Provozovatel je povinen zajistit pravidelné kontroly, údržbu a periodické zkoušky ve stanovených lhůtách podle platných předpisů a dokumentace výrobce.",
      `${2}.${extinguisherHeadingStart + 3} Právní předpisy`,
      "Zejména zákon č. 133/1985 Sb., o požární ochraně, a vyhláška č. 246/2001 Sb., o požární prevenci."
    ].join("\n\n");
    const hydrantResultsForConclusion = results.filter((item) => String(item.type || "").toLowerCase().includes("hydrant"));
    const extinguisherResultsForConclusion = results.filter((item) => !String(item.type || "").toLowerCase().includes("hydrant"));
    const hydrantsAllOk = hydrantResultsForConclusion.length > 0 && hydrantResultsForConclusion.every((item) => String(item.result || "").toLocaleUpperCase("cs-CZ").includes("V POŘÁDKU"));
    const extinguishersAllOk = extinguisherResultsForConclusion.length > 0 && extinguisherResultsForConclusion.every((item) => String(item.result || "").toLocaleUpperCase("cs-CZ").includes("V POŘÁDKU"));
    const conclusionParts = [];
    if (hasHydrants) conclusionParts.push(hydrantsAllOk
      ? "Při provedené kontrole byly kontrolované požární hydranty vyhodnoceny jako provozuschopné. Zjištěné výsledky jsou uvedeny v dokladu o kontrole. Doporučuje se nadále zajišťovat jejich přístupnost a provádět pravidelné kontroly a údržbu ve stanovených termínech."
      : "Při provedené kontrole nebyly všechny požární hydranty vyhodnoceny jako vyhovující. Případné nedostatky a neúplné výsledky jsou uvedeny u jednotlivých zařízení v dokladu o kontrole.");
    if (hasExtinguishers) conclusionParts.push(extinguishersAllOk
      ? "Kontrolované hasicí přístroje byly vyhodnoceny jako provozuschopné. Je nutné nadále zajišťovat jejich přístupnost a provádět pravidelné kontroly, údržbu a periodické zkoušky ve stanovených lhůtách."
      : "Ne všechny kontrolované hasicí přístroje byly vyhodnoceny jako vyhovující. Případné nedostatky a neúplné výsledky jsou uvedeny u jednotlivých zařízení v dokladu o kontrole.");
    const combinedComment = [
      hasHydrants ? hydrantComment : "",
      hasExtinguishers ? extinguisherComment : ""
    ].filter(Boolean).join("\n\n");
    const combinedConclusion = conclusionParts.join("\n\n");
    setObjects((current) => current.map((item) =>
      item.id === objectId
        ? (() => { const report = { id: session.id, completedAt, deviceCount: total, sessionId: session.id, reportNumber, results, comment: combinedComment, conclusion: combinedConclusion }; const history = Array.isArray(item.objectInspectionReports) ? item.objectInspectionReports : (item.lastObjectInspection ? [item.lastObjectInspection] : []); return { ...item, inspectionSession: null, lastObjectInspection: report, objectInspectionReports: [...history.filter((entry) => (entry.id || entry.sessionId) !== report.id), report] }; })()
        : item
    ));
    recordActivity("Dokončena kontrola objektu", "object", objectId, object.name, { deviceCount: total });
    setShowObjectInspection(false);
    alert("Kontrola objektu byla dokončena.");
  }

  /* =======================================================
     NAVIGACE
  ======================================================= */

  function goTo(nextScreen) {
    clearDevicePath();

    setScreen(nextScreen);
    setSelectedObjectId(null);
    setSelectedDeviceId(null);
    setShowQrLabels(false);
  }

  function openObject(object) {
    clearDevicePath();

    setSelectedObjectId(
      object.id
    );

    setSelectedDeviceId(null);
    setScreen("objects");
  }

  function openDevice(
    objectId,
    deviceId
  ) {
    setSelectedObjectId(
      objectId
    );

    setSelectedDeviceId(
      deviceId
    );

    setScreen("objects");

    window.history.replaceState(
      {},
      "",
      `/device/${encodeURIComponent(
        deviceId
      )}`
    );
  }

  function closeDevice() {
    clearDevicePath();
    setSelectedDeviceId(null);
    if (inventoryDetail) { setScreen("stock"); setInventoryDetail(null); }
  }

  function openInventoryDevice(device, source) {
    const originalObject = objects.find((item) => item.id === device.originalObjectId);
    const objectContext = originalObject || { id: device.originalObjectId || `inventory-${device.id}`, name: device.originalObjectName || device.retiredFrom || (source === "stock" ? "Sklad" : source === "maintenance" ? "Údržba" : "Vyřazená zařízení"), address: "", devices: [] };
    setInventoryDetail({ device, object: objectContext }); setScreen("inventory-detail");
  }

  /* =======================================================
     OBJEKTY
  ======================================================= */

  function addObject(data) {
    const newObject = {
      id: createObjectId(),
      name: data.name.trim(),
      customerId:
        data.customerId,
      address:
        data.address.trim(),
      devices: [],
    };

    setObjects(
      (current) => [
        ...current,
        newObject,
      ]
    );

    recordActivity("Přidán objekt", "object", newObject.id, newObject.name, { address: newObject.address });
    setShowAddObject(false);
  }

  function addDemoObject() {
    if (objects.some((object) => object.isDemoData)) {
      alert("Ukázkový objekt už v evidenci máš. Otevři ho v seznamu objektů.");
      return;
    }
    const demoCustomer = customers[0] || { id: createCustomerId(), name: "Ukázková skupina – TEST" };
    if (!customers.some((customer) => customer.id === demoCustomer.id)) setCustomers((current) => [...current, demoCustomer]);
    const demoDevices = [
      { type: "PRASKOVY", floor: "Suterén", location: "Výtahová šachta – spodní část", serial: "TEST-001" },
      { type: "CO2", floor: "Suterén", location: "Technická místnost", serial: "TEST-002" },
      { type: "VODNI", floor: "Přízemí", location: "Vstupní hala", serial: "TEST-003" },
      { type: "HYDRANT", floor: "Přízemí", location: "Schodiště u vstupu", number: "T-01", hydrantType: "D25" },
      { type: "PRASKOVY", floor: "1. patro", location: "Chodba u výtahu", serial: "TEST-004" },
      { type: "HYDRANT", floor: "1. patro", location: "Schodiště", number: "T-02", hydrantType: "D25" },
      { type: "PRASKOVY", floor: "2. patro", location: "Chodba – severní křídlo", serial: "TEST-005" },
      { type: "VODNI", floor: "3. patro", location: "Chodba u schodiště", serial: "TEST-006" },
      { type: "HYDRANT", floor: "3. patro", location: "Požární výklenek", number: "T-03", hydrantType: "C52" },
      { type: "PRASKOVY", floor: "4. patro", location: "Chodba", serial: "TEST-007" },
      { type: "CO2", floor: "5. patro", location: "Elektro rozvodna", serial: "TEST-008" },
      { type: "PRASKOVY", floor: "6. patro", location: "Chodba u výtahu", serial: "TEST-009" },
      { type: "HYDRANT", floor: "7. patro", location: "Schodiště", number: "T-04", hydrantType: "D25" },
      { type: "PRASKOVY", floor: "Střecha", location: "Výtahová strojovna", serial: "TEST-010" },
    ].map((item, index) => {
      const isHydrant = item.type === "HYDRANT";
      const manufactureYear = isHydrant ? null : 2021 + (index % 4);
      return {
        id: createDeviceId(isHydrant ? "HYD" : "POZ"),
        ...item,
        manufacturer: isHydrant ? "" : "Ukázkový výrobce",
        manufactureYear,
        status: index === 8 ? "MUSÍ NA ÚDRŽBU" : "V POŘÁDKU",
        history: [],
        lastCheck: null,
        nextCheck: null,
        lastPeriodicYear: null,
        nextPeriodicYear: null,
        lifeEndYear: isHydrant ? null : calculateLifeEnd(item.type, manufactureYear),
        activeFaults: [],
        note: "TESTOVACÍ ZÁZNAM – nejde o skutečné zařízení.",
      };
    });
    const demoObject = {
      id: createObjectId(),
      name: "UKÁZKOVÝ OBJEKT – panelový dům (TEST)",
      customerId: demoCustomer.id,
      address: "Testovací adresa – fiktivní objekt",
      isDemoData: true,
      devices: demoDevices,
    };
    setObjects((current) => [...current, demoObject]);
    recordActivity("Vložen ukázkový objekt", "object", demoObject.id, demoObject.name, { deviceCount: demoDevices.length, demoData: true });
    setSelectedObjectId(demoObject.id);
    setScreen("objects");
    alert("Ukázkový objekt byl přidán. Všechna jeho data jsou označená jako TEST.");
  }

  function removeDemoObject(objectId) {
    const object = objects.find((item) => item.id === objectId);
    if (!object?.isDemoData) return;
    if (!window.confirm("Opravdu odebrat ukázkový objekt a všechna jeho testovací zařízení?")) return;
    setObjects((current) => current.filter((item) => item.id !== objectId));
    recordActivity("Odebrán ukázkový objekt", "object", objectId, object.name, { demoData: true });
    setSelectedObjectId(null);
    setShowObjectInspection(false);
  }

  function addCustomer(name) {
    const cleanName =
      name.trim();

    if (!cleanName) {
      return null;
    }

    const existing =
      customers.find(
        (customer) =>
          customer.name.toLowerCase() ===
          cleanName.toLowerCase()
      );

    if (existing) {
      return existing.id;
    }

    const newCustomer = {
      id: createCustomerId(),
      name: cleanName,
    };

    setCustomers(
      (current) => [
        ...current,
        newCustomer,
      ]
    );
    recordActivity("Přidán zákazník", "customer", newCustomer.id, newCustomer.name);

    return newCustomer.id;
  }

  function resolveHydrantFault() {
    if (!selectedObject || !selectedDevice || selectedDevice.type !== "HYDRANT") return;
    if (!(selectedDevice.activeFaults || []).length && selectedDevice.status !== "ZJIŠTĚNA ZÁVADA" && selectedDevice.status !== "MUSÍ NA ÚDRŽBU") return;
    if (!window.confirm("Potvrzuješ, že závada byla odstraněna a hydrant byl následně zkontrolován?")) return;

    const today = new Date().toISOString().slice(0, 10);
    const historyItem = {
      id: `HIS-${Date.now()}-HYDRANT-RESOLVED`,
      date: today,
      result: "ZÁVADA ODSTRANĚNA – OVĚŘENO",
      faults: [],
      note: "Závada byla odstraněna a stav hydrantu byl následnou kontrolou ověřen.",
      type: "ODSTRANĚNÍ ZÁVADY",
    };

    setObjects((current) => current.map((object) => object.id !== selectedObject.id ? object : ({
      ...object,
      devices: (object.devices || []).map((device) => device.id !== selectedDevice.id ? device : ({
        ...device,
        status: "V POŘÁDKU",
        activeFaults: [],
        history: [...(device.history || []), historyItem],
      })),
    })));

    recordActivity("Závada hydrantu odstraněna a ověřena", "hydrant", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name });
  }

  function updateDeviceOrder(deviceId, orderStatus) {
    setObjects((current) => current.map((object) => ({
      ...object,
      devices: (object.devices || []).map((device) => device.id === deviceId
        ? { ...device, orderStatus, orderUpdatedAt: new Date().toISOString() }
        : device),
    })));
  }

  function updateDevice(data) {
    if (!selectedObject || !selectedDevice) return;
    setObjects((current) => current.map((object) => object.id === selectedObject.id
      ? { ...object, devices: object.devices.map((device) => device.id === selectedDevice.id
          ? { ...device, hydrantType: data.hydrantType ?? device.hydrantType ?? "", pressureTestDate: data.pressureTestDate || "", pressureTestValidUntil: data.pressureTestValidUntil || "" }
          : device) }
      : object));
    recordActivity("Upraveny údaje zařízení", selectedDevice.type === "HYDRANT" ? "hydrant" : "device", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name });
    setShowEditDevice(false);
  }

  /* =======================================================
     PŘIDAT ZAŘÍZENÍ
  ======================================================= */

  function addDevice(data) {
    if (!selectedObject) {
      return;
    }

    const isHydrant =
      data.type ===
      "HYDRANT";

    const newDevice = {
      id: createDeviceId(
        isHydrant
          ? "HYD"
          : "POZ"
      ),

      type: data.type,
      hydrantType: data.hydrantType || "",

      serial:
        data.serial?.trim() ||
        "",

      number:
        data.number?.trim() ||
        "",

      manufacturer:
        data.manufacturer?.trim() ||
        "",

      manufactureYear:
        data.manufactureYear
          ? Number(
              data.manufactureYear
            )
          : null,

      pressureTestDate:
        data.pressureTestDate || "",

      pressureTestValidUntil:
        data.pressureTestValidUntil || "",

      floor: data.floor?.trim() || "",
      location:
        data.location?.trim() ||
        "",

      note:
        data.note?.trim() ||
        "",

      status:
        "V POŘÁDKU",

      history: [],

      lastCheck: null,
      nextCheck: null,

      lastPeriodicYear:
        null,

      nextPeriodicYear:
        null,

      lifeEndYear:
        isHydrant
          ? null
          : calculateLifeEnd(
              data.type,
              data.manufactureYear
            ),

      activeFaults: [],
    };

    setObjects(
      (current) =>
        current.map(
          (object) => {
            if (
              object.id !==
              selectedObject.id
            ) {
              return object;
            }

            return {
              ...object,

              devices: [
                ...object.devices,
                newDevice,
              ],
            };
          }
        )
    );
    recordActivity("Přidáno zařízení do objektu", isHydrant ? "hydrant" : "device", newDevice.id, getDeviceIdentifier(newDevice), { object: selectedObject.name, type: newDevice.type, location: newDevice.location });

    setShowAddDevice(false);
  }

  /* =======================================================
     KONTROLA
  ======================================================= */

  function finishInspection(
    result
  ) {
    if (
      !selectedObject ||
      !selectedDevice
    ) {
      return;
    }

    const today =
      new Date()
        .toISOString()
        .slice(0, 10);

    const faults =
      result.faults || [];

    const hasFault =
      faults.length > 0 ||
      (selectedDevice.activeFaults?.length > 0);

    const isHydrant =
      selectedDevice.type ===
      "HYDRANT";

    let nextPeriodicYear =
      selectedDevice.nextPeriodicYear;

    if (
      !isHydrant &&
      result.periodicYear
    ) {
      nextPeriodicYear =
        calculatePeriodicYear(
          selectedDevice.type,
          Number(
            result.periodicYear
          )
        );
    }

    const nextCheckDate =
      new Date(today);

    nextCheckDate.setFullYear(
      nextCheckDate.getFullYear() +
        1
    );

    const nextCheck =
      nextCheckDate
        .toISOString()
        .slice(0, 10);

    const hoseTestValidUntil = result.hoseTestDate
      ? (() => {
          const date = new Date(`${result.hoseTestDate}T12:00:00`);
          date.setFullYear(date.getFullYear() + 5);
          return date.toISOString().slice(0, 10);
        })()
      : selectedDevice.pressureTestValidUntil || "";

    const historyItem = {
      id: `HIS-${Date.now()}`,

      date: today,

      result: hasFault
        ? "ZÁVADA"
        : "V POŘÁDKU",

      faults,

      note:
        result.note?.trim() ||
        "",

      photo:
        result.photo ||
        null,
      includePhotoInReport: Boolean(result.includePhotoInReport),

      type: isHydrant
        ? "KONTROLA HYDRANTU"
        : "KONTROLA HASICÍHO PŘÍSTROJE",
      objectInspectionSessionId: selectedObject.inspectionSession?.id || null,
    };

    if (isHydrant && result.hoseTestDate) {
      historyItem.hoseTestDate = result.hoseTestDate;
      historyItem.hoseTestValidUntil = hoseTestValidUntil;
      historyItem.note = [historyItem.note, `Provedena tlaková zkouška hadice. Platnost do ${hoseTestValidUntil}.`].filter(Boolean).join(" ");
    }

    setObjects(
      (current) =>
        current.map(
          (object) => {
            if (
              object.id !==
              selectedObject.id
            ) {
              return object;
            }

            return {
              ...object,

              devices:
                object.devices.map(
                  (device) => {
                    if (
                      device.id !==
                      selectedDevice.id
                    ) {
                      return device;
                    }

                    return {
                      ...device,

                      history: [
                        ...(device.history ||
                          []),
                        historyItem,
                      ],

                      lastCheck:
                        today,

                      pressureTestDate: result.hoseTestDate || device.pressureTestDate || "",
                      pressureTestValidUntil: result.hoseTestDate ? hoseTestValidUntil : (device.pressureTestValidUntil || ""),

                      nextCheck,

                      lastPeriodicYear:
                        result.periodicYear
                          ? Number(
                              result.periodicYear
                            )
                          : device.lastPeriodicYear,

                      nextPeriodicYear,

                      status:
                        hasFault
                          ? (isHydrant ? "ZJIŠTĚNA ZÁVADA" : "MUSÍ NA ÚDRŽBU")
                          : "V POŘÁDKU",

                      // Aktivní závada se sama nezruší čistou kontrolou.
                      // Uzavře ji až přesun do údržby / vyřešení.
                      activeFaults:
                        faults.length > 0
                          ? faults
                          : device.activeFaults || [],

                      planningAction:
                        faults.length > 0
                          ? result.planningAction || "MAINTENANCE"
                          : device.planningAction || "NONE",
                    };
                  }
                ),
              inspectionSession: object.inspectionSession
                ? {
                    ...object.inspectionSession,
                    completedDeviceIds: Array.from(new Set([
                      ...(object.inspectionSession.completedDeviceIds || []),
                      selectedDevice.id,
                    ])),
                  }
                : object.inspectionSession,
            };
          }
        )
    );

    recordActivity(hasFault ? "Provedena kontrola – závada" : "Provedena kontrola – bez závad", isHydrant ? "hydrant" : "device", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name, faults: faults.map((fault) => fault.label || fault.name || fault.code || String(fault)), note: result.note?.trim() || "", hoseTestDate: result.hoseTestDate || "" });
    setShowInspection(false);
    if (inspectionFromObjectList) {
      setInspectionFromObjectList(false);
      setSelectedDeviceId(null);
      clearDevicePath();
    }
  }

  /* =======================================================
     POSLAT NA ÚDRŽBU
  ======================================================= */

  function replaceObjectDevice(replacementDevice) {
    if (!selectedObject || !selectedDevice || !replacementDevice) return;
    if (replacementDevice.type !== selectedDevice.type) {
      alert("Náhradní přístroj musí být stejného typu.");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const originalLocation = selectedDevice.location || "";
    const replacementHistory = {
      id: `HIS-${Date.now()}-REPL`,
      date: today,
      result: "INSTALOVÁN V OBJEKTU",
      faults: [],
      note: `Náhradní přístroj instalován v objektu ${selectedObject.name} na místo přístroje ${selectedDevice.id}.`,
      type: "VÝMĚNA",
    };
    const originalHistory = {
      id: `HIS-${Date.now()}-OLD`,
      date: today,
      result: "VYMĚNĚN – PŘEDÁN NA ÚDRŽBU",
      faults: selectedDevice.activeFaults || [],
      note: `Nahrazen přístrojem ${replacementDevice.id}. Původní umístění: ${originalLocation || "neuvedeno"}.`,
      type: "VÝMĚNA",
    };
    const maintenanceItem = {
      ...selectedDevice,
      originalObjectId: selectedObject.id,
      originalObjectName: selectedObject.name,
      originalLocation,
      maintenanceSince: today,
      maintenanceReason: selectedDevice.activeFaults?.length ? "Závada" : "Kontrola / výměna",
      replacedByDeviceId: replacementDevice.id,
      history: [...(selectedDevice.history || []), originalHistory],
    };
    const installedDevice = {
      ...replacementDevice,
      status: "V POŘÁDKU",
      location: originalLocation,
      originalObjectId: null,
      originalObjectName: null,
      originalLocation: null,
      installedAt: today,
      history: [...(replacementDevice.history || []), replacementHistory],
    };
    recordActivity("Výměna zařízení – původní předáno na údržbu", "device", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name, replacement: getDeviceIdentifier(replacementDevice) });
    recordActivity("Náhradní zařízení instalováno", "device", replacementDevice.id, getDeviceIdentifier(replacementDevice), { object: selectedObject.name, replaced: getDeviceIdentifier(selectedDevice) });
    setMaintenance(current => [...current, maintenanceItem]);
    setStock(current => current.filter(item => item.id !== replacementDevice.id));
    setObjects(current => current.map(object =>
      object.id === selectedObject.id
        ? { ...object, devices: object.devices.map(device =>
            device.id === selectedDevice.id ? installedDevice : device
          ) }
        : object
    ));
    recordActivity("Zařízení odesláno na údržbu", "device", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name, reason: selectedDevice.activeFaults?.length ? "Závada" : "Periodická údržba" });
    setSelectedDeviceId(null);
    clearDevicePath();
  }

  function sendDeviceToMaintenance() {
    if (
      !selectedObject ||
      !selectedDevice
    ) {
      return;
    }

    const status =
      getDeviceStatus(
        selectedDevice
      );

    if (
      status !==
        "MUSÍ NA ÚDRŽBU" &&
      status !==
        "PO TERMÍNU TLAKOVÉ ZKOUŠKY" &&
      status !==
        "PO EXPIRACI"
    ) {
      alert(
        "Tento hasičák momentálně nepotřebuje údržbu."
      );

      return;
    }

    const maintenanceItem = {
      ...selectedDevice,

      originalObjectId:
        selectedObject.id,

      originalObjectName:
        selectedObject.name,

      originalLocation:
        selectedDevice.location ||
        "",

      maintenanceSince:
        new Date()
          .toISOString()
          .slice(0, 10),

      maintenanceReason:
        selectedDevice
          .activeFaults?.length
          ? "Závada"
          : "Údržba / tlaková zkouška (periodická)",
    };

    setMaintenance(
      (current) => [
        ...current,
        maintenanceItem,
      ]
    );

    setObjects(
      (current) =>
        current.map(
          (object) =>
            object.id ===
            selectedObject.id
              ? {
                  ...object,

                  devices:
                    object.devices.filter(
                      (device) =>
                        device.id !==
                        selectedDevice.id
                    ),
                }
              : object
        )
    );

    recordActivity("Zařízení přesunuto na sklad", "device", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name });
    setSelectedDeviceId(
      null
    );

    clearDevicePath();
  }

  /* =======================================================
     SKLAD → ÚDRŽBA
  ======================================================= */

  function sendStockToMaintenance(
    item
  ) {
    const maintenanceItem = {
      ...item,

      originalObjectId:
        item.originalObjectId ||
        null,

      originalObjectName:
        item.originalObjectName ||
        null,

      originalLocation:
        item.originalLocation ||
        item.location ||
        "",

      maintenanceSince:
        new Date()
          .toISOString()
          .slice(0, 10),

      maintenanceReason:
        "Údržba / tlaková zkouška (periodická)",

      status:
        "MUSÍ NA ÚDRŽBU",
    };

    setMaintenance(
      (current) => [
        ...current,
        maintenanceItem,
      ]
    );
    recordActivity("Zařízení ze skladu odesláno na údržbu", "device", item.id, getDeviceIdentifier(item), { reason: maintenanceItem.maintenanceReason });

    setStock(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
  }

  /* =======================================================
     DÁT HASIČÁK PŘÍMO NA SKLAD
  ======================================================= */

  function moveDeviceToStock() {
    if (
      !selectedObject ||
      !selectedDevice
    ) {
      return;
    }

    if (
      selectedDevice.type ===
      "HYDRANT"
    ) {
      alert(
        "Hydrant nelze dát na sklad hasičáků."
      );

      return;
    }

    const stockItem = {
      ...selectedDevice,

      status:
        "NA SKLADĚ",

      originalObjectId:
        selectedObject.id,

      originalObjectName:
        selectedObject.name,

      originalLocation:
        selectedDevice.location ||
        "",

      movedToStockAt:
        new Date()
          .toISOString()
          .slice(0, 10),

      history: [
        ...(selectedDevice.history ||
          []),
        {
          id: `HIS-${Date.now()}`,

          date:
            new Date()
              .toISOString()
              .slice(0, 10),

          result:
            "DÁN NA SKLAD",

          faults: [],

          note:
            "Hasicí přístroj byl přesunut z objektu na sklad.",

          type:
            "SKLAD",
        },
      ],
    };

    setStock(
      (current) => [
        ...current,
        stockItem,
      ]
    );

    setObjects(
      (current) =>
        current.map(
          (object) =>
            object.id ===
            selectedObject.id
              ? {
                  ...object,

                  devices:
                    object.devices.filter(
                      (device) =>
                        device.id !==
                        selectedDevice.id
                    ),
                }
              : object
        )
    );

    setSelectedDeviceId(
      null
    );

    clearDevicePath();
  }

  /* =======================================================
     ÚDRŽBA → OBJEKT
  ======================================================= */

  function returnMaintenanceToObject(
    item,
    targetObjectId = null,
    targetLocation = null
  ) {
    const objectId =
      targetObjectId ||
      item.originalObjectId;

    if (!objectId) {
      alert(
        "Není vybraný cílový objekt."
      );

      return;
    }

    const restoredDevice = {
      ...item,

      status:
        "V POŘÁDKU",

      location:
        targetLocation ||
        item.originalLocation ||
        "",

      maintenanceSince:
        null,

      maintenanceReason:
        null,
    };

    setObjects(
      (current) =>
        current.map(
          (object) =>
            object.id ===
            objectId
              ? {
                  ...object,

                  devices: [
                    ...object.devices,
                    restoredDevice,
                  ],
                }
              : object
        )
    );

    setMaintenance(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Zařízení vráceno z údržby do objektu", "device", item.id, getDeviceIdentifier(item), { object: objects.find((object) => object.id === objectId)?.name || "Objekt", location: restoredDevice.location });
  }

  /* =======================================================
     ÚDRŽBA → SKLAD
  ======================================================= */

  function moveMaintenanceToStock(
    item
  ) {
    const stockItem = {
      ...item,

      status:
        "NA SKLADĚ",

      maintenanceSince:
        null,

      maintenanceReason:
        null,

      movedToStockAt:
        new Date()
          .toISOString()
          .slice(0, 10),
    };

    setStock(
      (current) => [
        ...current,
        stockItem,
      ]
    );

    setMaintenance(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Zařízení po údržbě vráceno na sklad", "device", item.id, getDeviceIdentifier(item));
  }

  /* =======================================================
     SKLAD → OBJEKT
  ======================================================= */

  function returnStockToObject(
    item,
    targetObjectId = null,
    targetLocation = null
  ) {
    const objectId =
      targetObjectId ||
      item.originalObjectId;

    if (!objectId) {
      alert(
        "Vyber objekt, kam se má hasičák vrátit."
      );

      return;
    }

    const restoredDevice = {
      ...item,

      status:
        "V POŘÁDKU",

      location:
        targetLocation ||
        item.originalLocation ||
        "",
    };

    setObjects(
      (current) =>
        current.map(
          (object) =>
            object.id ===
            objectId
              ? {
                  ...object,

                  devices: [
                    ...object.devices,
                    restoredDevice,
                  ],
                }
              : object
        )
    );

    setStock(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Zařízení ze skladu instalováno do objektu", "device", item.id, getDeviceIdentifier(item), { object: objects.find((object) => object.id === objectId)?.name || "Objekt", location: restoredDevice.location });
  }

  /* =======================================================
     VYŘADIT ZE SKLADU
  ======================================================= */

  function retireStock(
    item
  ) {
    setRetired(
      (current) => [
        ...current,
        {
          ...item,

          retiredAt:
            new Date()
              .toISOString()
              .slice(0, 10),

          retiredFrom:
            "SKLAD",
        },
      ]
    );

    setStock(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Zařízení vyřazeno ze skladu", "device", item.id, getDeviceIdentifier(item), { source: "SKLAD" });
  }

  /* =======================================================
     VYŘADIT Z ÚDRŽBY
  ======================================================= */

  function retireMaintenance(
    item
  ) {
    setRetired(
      (current) => [
        ...current,
        {
          ...item,

          retiredAt:
            new Date()
              .toISOString()
              .slice(0, 10),

          retiredFrom:
            "ÚDRŽBA",
        },
      ]
    );

    setMaintenance(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Zařízení vyřazeno z údržby", "device", item.id, getDeviceIdentifier(item), { source: "ÚDRŽBA" });
  }

  /* =======================================================
     VYŘADIT PŘÍMO Z OBJEKTU
  ======================================================= */

  function retireObjectDevice() {
    if (
      !selectedObject ||
      !selectedDevice
    ) {
      return;
    }

    setRetired(
      (current) => [
        ...current,
        {
          ...selectedDevice,

          originalObjectId:
            selectedObject.id,

          originalObjectName:
            selectedObject.name,

          originalLocation:
            selectedDevice.location ||
            "",

          retiredAt:
            new Date()
              .toISOString()
              .slice(0, 10),

          retiredFrom:
            "OBJEKT",
        },
      ]
    );

    setObjects(
      (current) =>
        current.map(
          (object) =>
            object.id ===
            selectedObject.id
              ? {
                  ...object,

                  devices:
                    object.devices.filter(
                      (device) =>
                        device.id !==
                        selectedDevice.id
                    ),
                }
              : object
        )
    );

    recordActivity("Zařízení vyřazeno z objektu", "device", selectedDevice.id, getDeviceIdentifier(selectedDevice), { object: selectedObject.name });
    setSelectedDeviceId(
      null
    );

    clearDevicePath();
  }

  /* =======================================================
     VYŘAZENÉ → SKLAD
  ======================================================= */

  function restoreRetiredToStock(
    item
  ) {
    setStock(
      (current) => [
        ...current,
        {
          ...item,

          status:
            "NA SKLADĚ",

          retiredAt:
            null,

          retiredFrom:
            null,
        },
      ]
    );

    setRetired(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Vyřazené zařízení vráceno na sklad", "device", item.id, getDeviceIdentifier(item));
  }

  /* =======================================================
     VYŘAZENÉ → OBJEKT
  ======================================================= */

  function restoreRetiredToObject(
    item
  ) {
    if (
      !item.originalObjectId
    ) {
      alert(
        "Původní objekt už není uložen."
      );

      return;
    }

    setObjects(
      (current) =>
        current.map(
          (object) =>
            object.id ===
            item.originalObjectId
              ? {
                  ...object,

                  devices: [
                    ...object.devices,

                    {
                      ...item,

                      status:
                        "V POŘÁDKU",

                      retiredAt:
                        null,

                      retiredFrom:
                        null,
                    },
                  ],
                }
              : object
        )
    );

    setRetired(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Vyřazené zařízení vráceno do objektu", "device", item.id, getDeviceIdentifier(item), { object: item.originalObjectName || "Původní objekt" });
  }

  /* =======================================================
     TRVALE SMAZAT
  ======================================================= */

  function permanentlyDelete(
    item
  ) {
    const yes =
      window.confirm(
        `Opravdu trvale smazat ${item.id}?`
      );

    if (!yes) {
      return;
    }

    setRetired(
      (current) =>
        current.filter(
          (device) =>
            device.id !==
            item.id
        )
    );
    recordActivity("Zařízení trvale smazáno z evidence", "device", item.id, getDeviceIdentifier(item));
  }

  /* =======================================================
     PŘIDAT NA SKLAD
  ======================================================= */

  function addStock(data) {
    const item = {
      id: createDeviceId(
        "POZ"
      ),

      type: data.type,

      serial:
        data.serial?.trim() ||
        "",

      manufacturer:
        data.manufacturer?.trim() ||
        "",

      manufactureYear:
        data.manufactureYear
          ? Number(
              data.manufactureYear
            )
          : null,

      receivedDate:
        data.receivedDate ||
        new Date()
          .toISOString()
          .slice(0, 10),

      note:
        data.note?.trim() ||
        "",

      status:
        "NA SKLADĚ",

      originalObjectId:
        null,

      originalObjectName:
        null,

      originalLocation:
        null,

      history: [],

      lifeEndYear:
        calculateLifeEnd(
          data.type,
          data.manufactureYear
        ),
    };

    setStock(
      (current) => [
        ...current,
        item,
      ]
    );
    recordActivity("Přidáno zařízení na sklad", "device", item.id, getDeviceIdentifier(item), { type: item.type });

    setShowAddStock(false);
  }

  /* =======================================================
     STATISTIKY
  ======================================================= */

  const totalExtinguishers =
    objects.reduce(
      (sum, object) =>
        sum +
        object.devices.filter(
          (device) =>
            device.type !==
            "HYDRANT"
        ).length,
      0
    );

  const totalHydrants =
    objects.reduce(
      (sum, object) =>
        sum +
        object.devices.filter(
          (device) =>
            device.type ===
            "HYDRANT"
        ).length,
      0
    );

  const activeFaults =
    objects.reduce(
      (sum, object) =>
        sum +
        object.devices.filter((device) =>
          device.type === "HYDRANT"
            ? device.status === "ZJIŠTĚNA ZÁVADA" || (device.activeFaults || []).length > 0
            : getDeviceStatus(device) !== "V POŘÁDKU"
        ).length,
      0
    );

  const lifeEndingThisYear =
    objects.reduce(
      (sum, object) =>
        sum +
        object.devices.filter(
          (device) =>
            Number(
              device.lifeEndYear
            ) ===
            new Date().getFullYear()
        ).length,
      0
    );

  /* =======================================================
     RENDER
  ======================================================= */

  if (!authReady) return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#64748b" }}>Načítám Požárník…</div>;
  if (!authSession) return <AuthScreen onAuthenticated={initializeSession} />;

  return (
    <div className="pozarnik-app" style={pageStyle}>
      <style>{`@media print {
        @page { size: A4; margin: 14mm; }
        body { background: #fff !important; }
        .pozarnik-app { padding: 0 !important; min-height: 0 !important; background: #fff !important; }
        .pozarnik-app > *:not(.print-report) { display: none !important; }
        .pozarnik-app .print-report { display: block !important; position: absolute !important; inset: 0 !important; width: auto !important; padding: 0 !important; }
        .print-report table, .print-report div { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
      @media (min-width: 960px) {
        .pozarnik-app { padding-left: 230px; }
        .pozarnik-app .pozarnik-nav { top: 0; bottom: 0; right: auto; width: 230px; height: 100vh; flex-direction: column; justify-content: flex-start; padding: 110px 12px 18px; gap: 7px; background: #14243c; border: 0; box-sizing: border-box; }
        .pozarnik-app .pozarnik-nav button { width: 100%; flex-direction: row; justify-content: flex-start; gap: 14px; padding: 14px 15px; font-size: 15px; }
        .pozarnik-app .pozarnik-nav small { font-size: 14px; font-weight: 700; }
        .pozarnik-app main { max-width: 1240px; padding: 28px 30px; }
        .pozarnik-app header { padding: 19px 30px; }
      }`}</style>
      {/* HEADER */}

      <header className="pozarnik-header"
        style={
          headerStyle
        }
      >
        <div
          style={{
            display:
              "flex",
            alignItems:
              "center",
            justifyContent:
              "space-between",
            gap: 10,
          }}
        >
          <div style={{ flex: "0 1 340px", minWidth: 0 }}>
            <img
              src="/pozarnik-web-logo-deploy.png?v=1"
              alt="Požárník"
              style={{ display: "block", width: "min(100%, 340px)", height: "auto", maxHeight: 116, objectFit: "contain", objectPosition: "left center" }}
            />
          </div>

          <button
            onClick={() => {
              try {
                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                if (AudioContextClass) {
                  if (!qrAudioContextRef.current || qrAudioContextRef.current.state === "closed") {
                    qrAudioContextRef.current = new AudioContextClass();
                  }
                  qrAudioContextRef.current.resume();
                }
              } catch (error) {
                console.warn("Zvuk skeneru není dostupný:", error);
              }
              setShowScanner(true);
            }}
            style={
              qrScanButtonStyle
            }
          >
            <img className="pa-qr-header-icon" src={navQr} alt="" aria-hidden="true" />
            <span>
              Skenovat QR
            </span>
          </button>
        </div>
      <div style={{ position: "static", display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {syncError && <span role="alert" style={{ background: "#fee2e2", color: "#991b1b", borderRadius: 9, padding: "8px 10px", fontSize: 12, maxWidth: 190 }}>{syncError}</span>}
        <button onClick={() => { setProfileNameDraft(workspaceProfile?.display_name || ""); setProfileNameError(""); setProfileNameEditing(true); }} style={{ background: "#f1f5f9", border: 0, borderRadius: 9, padding: "8px 10px", fontSize: 12, color: "#334155", fontWeight: 700, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{workspaceProfile?.display_name || authSession.user.email} ✎</button>
        <button onClick={openWorkspaceMembers} style={{ border: "1px solid #d1d5db", borderRadius: 10, padding: "8px 10px", background: "#fff", color: "#334155", fontWeight: 700 }}>Členové</button>

        <button onClick={async () => { await signOut(); setAuthSession(null); setWorkspaceProfile(null); setWorkspaceReady(false); setCustomers([]); setObjects([]); setStock([]); setMaintenance([]); setRetired([]); }} style={{ border: "1px solid #d1d5db", borderRadius: 10, padding: "8px 12px", background: "#fff", color: "#334155", fontWeight: 700 }}>Odhlásit</button>
      </div>
      </header>

      {/* MAIN */}

      <main className="pozarnik-main"
        style={
          mainStyle
        }
      >
        {/* DASHBOARD */}

        {screen ===
          "dashboard" && (
          <Dashboard
            objects={
              objects
            }
            totalExtinguishers={
              totalExtinguishers
            }
            totalHydrants={
              totalHydrants
            }
            stock={
              stock
            }
            maintenance={
              maintenance
            }
            retired={
              retired
            }
            activeFaults={
              activeFaults
            }
            lifeEndingThisYear={
              lifeEndingThisYear
            }
            onOpenObject={
              openObject
            }
          />
        )}

        {/* OBJEKTY */}

        {screen ===
          "objects" &&
          !selectedObject && (
            <ObjectsScreen
              objects={
                objects
              }
              customers={
                customers
              }
              onOpenObject={
                openObject
              }
              onAddObject={() =>
                setShowAddObject(
                  true
                )
              }
              onAddDemoObject={addDemoObject}
            />
          )}

        {/* DETAIL OBJEKTU */}

        {screen ===
          "objects" &&
          selectedObject &&
          !selectedDevice &&
          !showObjectInspection && (
            <ObjectDetail
              object={
                selectedObject
              }
              customer={customers.find(
                (customer) =>
                  customer.id ===
                  selectedObject.customerId
              )}
              onBack={() =>
                setSelectedObjectId(
                  null
                )
              }
              onOpenDevice={(
                deviceId
              ) =>
                openDevice(
                  selectedObject.id,
                  deviceId
                )
              }
              onAddDevice={() =>
                setShowAddDevice(
                  true
                )
              }
              onStartInspection={() => startObjectInspection(selectedObject.id)}
              onContinueInspection={() => setShowObjectInspection(true)}
              onCancelInspection={() => cancelObjectInspection(selectedObject.id)}
              onFinishInspection={() => finishObjectInspection(selectedObject.id)}
              onScanInspectionQr={() => setShowScanner(true)}
              onPrintReport={() => openReportPrint(selectedObject.id)}
              onRemoveDemoObject={() => removeDemoObject(selectedObject.id)}
            />
          )}

        {screen === "objects" && selectedObject && showObjectInspection && !selectedDevice && (
          <ObjectInspectionScreen
            object={selectedObject}
            onBack={() => setShowObjectInspection(false)}
            onOpenDevice={(deviceId) => {
              setInspectionFromObjectList(true);
              openDevice(selectedObject.id, deviceId);
              setShowInspection(true);
            }}
            onScanQr={() => setShowScanner(true)}
            onFinish={() => finishObjectInspection(selectedObject.id)}
            onCancel={() => cancelObjectInspection(selectedObject.id)}
          />
        )}

        {screen === "inventory-detail" && inventoryDetail && <DeviceDetail object={inventoryDetail.object} device={inventoryDetail.device} onBack={closeDevice} stock={stock} showActions={false} onInspect={() => {}} onEditPressureTest={() => {}} onMaintenance={() => {}} onReplace={() => {}} onMoveToStock={() => {}} onRetire={() => {}} onOrderStatusChange={() => {}} onAssignQr={assignDeviceQr} onRemoveQr={removeDeviceQr} onResolveHydrantFault={() => {}} />}

        {/* DETAIL HASIČÁKU */}

        {screen ===
          "objects" &&
          selectedObject &&
          selectedDevice && (
            <DeviceDetail
              object={
                selectedObject
              }
              device={
                selectedDevice
              }
              onBack={
                closeDevice
              }
              onInspect={() =>
                setShowInspection(
                  true
                )
              }
              onEditPressureTest={() => setShowEditDevice(true)}
              onMaintenance={
                sendDeviceToMaintenance
              }
              stock={stock}
              onReplace={replaceObjectDevice}
              onMoveToStock={
                moveDeviceToStock
              }
              onRetire={
                retireObjectDevice
              }
              onOrderStatusChange={updateDeviceOrder}
              onAssignQr={assignDeviceQr}
              onRemoveQr={removeDeviceQr}
              onResolveHydrantFault={resolveHydrantFault}
            />
          )}

        {/* PLÁN PRÁCE */}
        {screen === "plan" && (
          <WorkPlanScreen objects={objects} maintenance={maintenance} onOrderStatusChange={updateDeviceOrder} />
        )}

        {/* SKLAD */}

        {screen ===
          "stock" && (
          <StockScreen
            stock={
              stock
            }
            maintenance={
              maintenance
            }
            retired={
              retired
            }
            objects={
              objects
            }
            onAdd={() =>
              setShowAddStock(
                true
              )
            }
            onReturn={
              returnStockToObject
            }
            onStockMaintenance={
              sendStockToMaintenance
            }
            onRetire={
              retireStock
            }
            onMaintenanceToObject={
              returnMaintenanceToObject
            }
            onMaintenanceToStock={
              moveMaintenanceToStock
            }
            onMaintenanceRetire={
              retireMaintenance
            }
            onRestoreStock={
              restoreRetiredToStock
            }
            onRestoreObject={
              restoreRetiredToObject
            }
            onDelete={
              permanentlyDelete
            }
            onOpenDevice={(item, source) => openInventoryDevice(item, source)}
          />
        )}

        {/* ZPRÁVY */}

        {screen ===
          "reports" && (
          <ReportsScreen
            objects={objects}
            onSaveReport={(objectId, reportId, updates) => setObjects((current) => current.map((item) => {
              if (item.id !== objectId) return item;
              const reports = Array.isArray(item.objectInspectionReports) ? item.objectInspectionReports : (item.lastObjectInspection ? [item.lastObjectInspection] : []);
              const nextReports = reports.map((report) => (report.id || report.sessionId) === reportId ? { ...report, ...updates, editedAt: new Date().toISOString() } : report);
              const latest = nextReports.find((report) => (report.id || report.sessionId) === reportId);
              return { ...item, objectInspectionReports: nextReports, ...(item.lastObjectInspection && (item.lastObjectInspection.id || item.lastObjectInspection.sessionId) === reportId ? { lastObjectInspection: latest } : {}) };
            }))}
            onPrintReport={(objectId, report) => openReportPrint(objectId, report)}
            onDeleteReport={(objectId, reportId) => setObjects((current) => current.map((item) => {
              if (item.id !== objectId) return item;
              const reports = Array.isArray(item.objectInspectionReports) ? item.objectInspectionReports : (item.lastObjectInspection ? [item.lastObjectInspection] : []);
              const nextReports = reports.filter((report) => (report.id || report.sessionId) !== reportId);
              const nextObject = { ...item, objectInspectionReports: nextReports };
              if (item.lastObjectInspection && (item.lastObjectInspection.id || item.lastObjectInspection.sessionId) === reportId) {
                if (nextReports.length) nextObject.lastObjectInspection = nextReports[0];
                else delete nextObject.lastObjectInspection;
              }
              return nextObject;
            }))}
          />
        )}

        {/* KONTROLY */}

        {screen ===
          "controls" && (
          <ControlsScreen
            objects={
              objects
            }
            year={
              controlYear
            }
            setYear={
              setControlYear
            }
            octoberObjects={
              octoberObjects
            }
            setOctoberObjects={
              setOctoberObjects
            }
          />
        )}

        {/* VÍCE */}

        {screen ===
          "more" &&
          showQrLabels && (
            <QrLabelsScreen
              objects={
                objects
              }
              onBack={() =>
                setShowQrLabels(
                  false
                )
              }
            />
          )}

        {screen ===
          "more" &&
          !showQrLabels && (
            <MoreScreen
              objects={objects}
              stock={stock}
              maintenance={maintenance}
              retired={retired}
              totalExtinguishers={totalExtinguishers}
              totalHydrants={totalHydrants}
              activeFaults={activeFaults}
              activityLogs={activityLogs}
              organizationInfo={organizationInfo}
              onSaveOrganizationInfo={async (settings) => {
                const saved = await updateOrganizationSettings(authSession, workspaceProfile.organization_id, settings);
                setOrganizationInfo(saved);
              }}
              onQrLabels={() =>
                setShowQrLabels(
                  true
                )
              }
              onBackup={() => {
                const backup = {
                  app: "Požárník AI",
                  formatVersion: 1,
                  createdAt: new Date().toISOString(),
                  data: { customers, objects, stock, maintenance, retired, octoberObjects, controlYear },
                };
                const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = `pozarnik-ai-zaloha-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
              onRestore={async (file) => {
                if (!authSession || !workspaceReady) throw new Error("Nejdřív se přihlas a počkej na načtení evidence.");
                let backup;
                try { backup = JSON.parse(await file.text()); }
                catch { throw new Error("Soubor není platný JSON."); }
                const d = backup?.data;
                const arrays = ["customers", "objects", "stock", "maintenance", "retired"];
                if (backup?.app !== "Požárník AI" || backup?.formatVersion !== 1 || !d || arrays.some((key) => !Array.isArray(d[key]))) {
                  throw new Error("Soubor není podporovaná záloha Požárník AI.");
                }
                const validRows = (items) => items.every((item) => item && typeof item === "object" && !Array.isArray(item) && item.id !== undefined && item.id !== null && String(item.id).trim() !== "");
                if (!validRows(d.customers) || !validRows(d.objects) || !validRows(d.stock) || !validRows(d.maintenance) || !validRows(d.retired) ||
                    d.customers.some((x) => typeof x.name !== "string") ||
                    d.objects.some((x) => typeof x.name !== "string" || !Array.isArray(x.devices) || x.devices.some((v) => !v || typeof v !== "object" || v.id === undefined || v.id === null))) {
                  throw new Error("Záloha obsahuje neúplné nebo poškozené záznamy.");
                }
                if (d.octoberObjects !== undefined && (!Array.isArray(d.octoberObjects) || d.octoberObjects.some((x) => typeof x !== "string" && typeof x !== "number"))) {
                  throw new Error("Nastavení říjnových kontrol v záloze není platné.");
                }
                if (d.controlYear !== undefined && (!Number.isInteger(d.controlYear) || d.controlYear < 2000 || d.controlYear > 2100)) {
                  throw new Error("Rok kontrol v záloze není platný.");
                }
                const deviceCount = d.objects.reduce((sum, item) => sum + item.devices.length, 0);
                const summary = `Záloha vytvořená: ${backup.createdAt ? new Date(backup.createdAt).toLocaleString("cs-CZ") : "datum neuvedeno"}\n\nZákazníci: ${d.customers.length}\nObjekty: ${d.objects.length}\nZařízení v objektech: ${deviceCount}\nSklad: ${d.stock.length}\nÚdržba: ${d.maintenance.length}\nVyřazená zařízení: ${d.retired.length}\n\nObnovit tuto zálohu? Aktuální evidence bude nahrazena.`;
                if (!window.confirm(summary)) return;
                const current = { customers, objects, stock, maintenance, retired, octoberObjects, controlYear };
                const saveLocalBackup = (data, suffix) => {
                  const payload = { app: "Požárník AI", formatVersion: 1, createdAt: new Date().toISOString(), data };
                  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `pozarnik-ai-zaloha-pred-obnovou-${suffix}-${new Date().toISOString().slice(0, 10)}.json`;
                  document.body.appendChild(link); link.click(); link.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                };
                saveLocalBackup(current, "aktualni");
                const restored = { customers: d.customers, objects: d.objects, stock: d.stock, maintenance: d.maintenance, retired: d.retired };
                try {
                  await syncWorkspace(authSession, restored);
                  setCustomers(restored.customers); setObjects(restored.objects); setStock(restored.stock);
                  setMaintenance(restored.maintenance); setRetired(restored.retired);
                  setOctoberObjects(Array.isArray(d.octoberObjects) ? d.octoberObjects : []);
                  setControlYear(Number.isInteger(d.controlYear) ? d.controlYear : 2027);
                  setSyncError("");
                } catch (error) {
                  try { await syncWorkspace(authSession, { customers: current.customers, objects: current.objects, stock: current.stock, maintenance: current.maintenance, retired: current.retired }); }
                  catch { setSyncError("Obnova selhala a automatické vrácení původních dat se nepodařilo. Před obnovou stažená záloha je v zařízení."); }
                  throw new Error(error.message || "Obnovu se nepodařilo dokončit. Původní záloha byla stažena.");
                }
              }}
            />
          )}
      </main>

      {/* SPODNÍ MENU */}

      <nav className="pozarnik-nav" style={navStyle}>
        {menu.map(
          ([id, icon, name]) => (
            <button
              key={id}
              onClick={() =>
                goTo(id)
              }
              style={{
                ...navButtonStyle,

                background:
                  screen === id
                    ? "#dc2626"
                    : "transparent",

                color:
                  screen === id
                    ? "#ffffff"
                    : "#aab8cb",
              }}
            >
              <img
                className="pa-nav-icon"
                src={icon}
                alt=""
                aria-hidden="true"
                draggable="false"
              />

              <small>
                {name}
              </small>
            </button>
          )
        )}
      </nav>

      {showMembers && (
        <div style={modalOverlayStyle} onClick={(event) => { if (event.target === event.currentTarget) setShowMembers(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="workspace-members-title" style={{ ...modalStyle, maxWidth: 560, alignSelf: "center", borderRadius: 20, margin: 16, maxHeight: "85vh" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
              <h2 id="workspace-members-title" style={{ margin: 0, fontSize: 22, color: "#111827" }}>Členové firmy</h2>
              <button onClick={() => setShowMembers(false)} aria-label="Zavřít" style={{ border: 0, background: "#f3f4f6", borderRadius: 10, padding: "8px 12px", fontSize: 20 }}>×</button>
            </div>
            <p style={{ color: "#6b7280", margin: "0 0 14px", lineHeight: 1.5 }}>Členové mají přístup ke společným datům firmy. Klepnutím na pracovníka otevřeš jeho profil a aktivitu.</p>
            <button onClick={handleCreateWorkspaceInvite} disabled={inviteLoading} style={{ width: "100%", border: 0, borderRadius: 12, padding: 14, background: "#b91c1c", color: "#fff", fontWeight: 800, fontSize: 15, opacity: inviteLoading ? .7 : 1 }}>
              {inviteLoading ? "Vytvářím pozvánku…" : "＋ Pozvat kolegu"}
            </button>
            {inviteError && <div role="alert" style={{ marginTop: 9, background: "#fef2f2", color: "#991b1b", borderRadius: 10, padding: 11 }}>{inviteError}</div>}
            {inviteCode && <div style={{ marginTop: 10, padding: 13, borderRadius: 12, border: "1px solid #fecaca", background: "#fef2f2" }}>
              <div style={{ fontWeight: 800, color: "#991b1b" }}>Pozvánka je připravená</div>
              <div style={{ color: "#475569", fontSize: 13, marginTop: 4 }}>Pošli tento jednorázový kód kolegovi. V aplikaci ho zadá při připojení k firmě.</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
                <code style={{ flex: 1, padding: 11, background: "#fff", border: "1px solid #fecaca", borderRadius: 9, fontSize: 18, fontWeight: 800, letterSpacing: 1, textAlign: "center", userSelect: "all" }}>{inviteCode}</code>
                <button onClick={() => { navigator.clipboard?.writeText(inviteCode).catch(() => {}); }} style={{ border: "1px solid #fecaca", borderRadius: 9, padding: 11, background: "#fff", color: "#b91c1c", fontWeight: 700 }}>Kopírovat</button>
              </div>
            </div>}
            {membersLoading ? <p style={{ color: "#64748b" }}>Načítám členy…</p> : membersError ? <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", borderRadius: 10, padding: 12 }}>{membersError}<button onClick={openWorkspaceMembers} style={{ display: "block", marginTop: 10, border: 0, background: "transparent", color: "#b91c1c", fontWeight: 700 }}>Zkusit znovu</button></div> : (
              <div style={{ display: "grid", gap: 9, marginTop: 14 }}>
                {workspaceMembers.map((member, index) => (
                  <button key={member.user_id || member.joined_at || index} onClick={() => setSelectedMemberProfile(member)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 12, border: "1px solid #e5e7eb", borderRadius: 12, background: "#fff", textAlign: "left" }}>
                    <div style={{ width: 42, height: 42, flex: "0 0 42px", display: "grid", placeItems: "center", borderRadius: 21, background: "#fee2e2", color: "#b91c1c", fontWeight: 800 }}>{String(member.display_name || "?").trim().charAt(0).toUpperCase()}</div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 750, color: "#111827" }}>{member.display_name || "Pracovník"}</div>
                      <div style={{ fontSize: 12, color: "#6b7280" }}>Člen od {member.joined_at ? new Date(member.joined_at).toLocaleDateString("cs-CZ") : "—"}<br />{member.last_seen_at ? `Naposledy online ${new Date(member.last_seen_at).toLocaleString("cs-CZ")}` : "Zatím bez aktivity"}</div>
                    </div>
                    <span style={{ color: "#b91c1c", fontSize: 22 }}>›</span>
                  </button>
                ))}
                {!workspaceMembers.length && <p style={{ color: "#64748b" }}>Zatím tu nejsou žádní členové.</p>}
              </div>
            )}

            <button onClick={openWorkspaceMembers} style={{ width: "100%", marginTop: 10, border: "1px solid #d1d5db", borderRadius: 12, padding: 12, background: "#fff", color: "#334155", fontWeight: 700 }}>Obnovit seznam</button>
          </section>
        </div>
      )}

      {profileNameEditing && <div style={{ ...modalOverlayStyle, zIndex: 1400 }} onClick={(event) => { if (event.target === event.currentTarget && !profileNameSaving) setProfileNameEditing(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="profile-name-title" style={{ ...modalStyle, maxWidth: 440, width: "100%", margin: 16, borderRadius: 18 }}>
          <h2 id="profile-name-title" style={{ margin: "0 0 8px", color: "#111827" }}>Upravit moje jméno</h2>
          <p style={{ color: "#64748b", margin: "0 0 14px" }}>Toto jméno se bude zobrazovat členům firmy a v historii činnosti.</p>
          <input autoFocus value={profileNameDraft} onChange={(event) => setProfileNameDraft(event.target.value)} maxLength={60} placeholder="Zadej jméno" style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }} />
          {profileNameError && <div role="alert" style={{ color: "#b91c1c", marginTop: 8, fontSize: 13 }}>{profileNameError}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button disabled={profileNameSaving} onClick={() => setProfileNameEditing(false)} style={{ flex: 1, border: "1px solid #d1d5db", borderRadius: 10, padding: 12, background: "#fff", color: "#334155", fontWeight: 700 }}>Zrušit</button>
            <button disabled={profileNameSaving} onClick={async () => {
              const name = profileNameDraft.trim();
              if (!name) { setProfileNameError("Zadej prosím jméno."); return; }
              setProfileNameSaving(true); setProfileNameError("");
              try {
                await updateMyWorkspaceDisplayName(authSession, name);
                setWorkspaceProfile((current) => ({ ...current, display_name: name }));
                setWorkspaceMembers((current) => current.map((member) => member.user_id === authSession.user.id ? { ...member, display_name: name } : member));
                setSelectedMemberProfile((current) => current?.user_id === authSession.user.id ? { ...current, display_name: name } : current);
                setProfileNameEditing(false);
              } catch (error) { setProfileNameError(error.message || "Jméno se nepodařilo uložit."); }
              finally { setProfileNameSaving(false); }
            }} style={{ flex: 1, border: 0, borderRadius: 10, padding: 12, background: "#b91c1c", color: "#fff", fontWeight: 800 }}>{profileNameSaving ? "Ukládám…" : "Uložit jméno"}</button>
          </div>
        </section>
      </div>}
      {selectedMemberProfile && (() => {
        const member = selectedMemberProfile;
        const memberActivities = activityLogs.filter((entry) => entry.actor_id === member.user_id).sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
        const recentActivities = memberActivities.slice(0, 12);
        return <div style={{ ...modalOverlayStyle, zIndex: 1200 }} onClick={(event) => { if (event.target === event.currentTarget) setSelectedMemberProfile(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="member-profile-title" style={{ ...modalStyle, maxWidth: 620, width: "100%", alignSelf: "stretch", margin: "max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom))", borderRadius: 20, maxHeight: "calc(100dvh - 24px)", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
              <button onClick={() => setSelectedMemberProfile(null)} style={{ border: "1px solid #e5e7eb", borderRadius: 10, background: "#fff", padding: "9px 13px", color: "#b91c1c", fontWeight: 800 }}>‹ Zpět</button>
              <h2 id="member-profile-title" style={{ margin: 0, fontSize: 22, color: "#111827" }}>Profil pracovníka</h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 15, padding: 18, borderRadius: 16, background: "#fef2f2", border: "1px solid #fecaca" }}>
              <div style={{ width: 62, height: 62, flex: "0 0 62px", display: "grid", placeItems: "center", borderRadius: 31, background: "#fee2e2", color: "#b91c1c", fontSize: 25, fontWeight: 900 }}>{String(member.display_name || "?").trim().charAt(0).toUpperCase()}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 21, fontWeight: 850, color: "#111827" }}>{member.display_name || "Pracovník"}</div>
                {member.user_id === authSession?.user?.id && <button onClick={() => { setProfileNameDraft(member.display_name || ""); setProfileNameError(""); setProfileNameEditing(true); }} style={{ marginTop: 6, border: "1px solid #fecaca", borderRadius: 9, background: "#fff", color: "#b91c1c", padding: "7px 10px", fontWeight: 750 }}>Upravit jméno</button>}
              </div>
            </div>
            <h3 style={{ margin: "22px 0 10px", color: "#111827" }}>Informace o účtu</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
              <div style={{ padding: 13, border: "1px solid #e5e7eb", borderRadius: 12 }}><div style={{ fontSize: 12, color: "#64748b" }}>Členem od</div><div style={{ fontWeight: 750, marginTop: 4 }}>{member.joined_at ? new Date(member.joined_at).toLocaleDateString("cs-CZ") : "—"}</div></div>
              <div style={{ padding: 13, border: "1px solid #e5e7eb", borderRadius: 12 }}><div style={{ fontSize: 12, color: "#64748b" }}>Naposledy online</div><div style={{ fontWeight: 750, marginTop: 4, fontSize: 13 }}>{member.last_seen_at ? new Date(member.last_seen_at).toLocaleString("cs-CZ") : "Zatím bez aktivity"}</div></div>
              <div style={{ padding: 13, border: "1px solid #e5e7eb", borderRadius: 12, gridColumn: "1 / -1" }}><div style={{ fontSize: 12, color: "#64748b" }}>Zaznamenané činnosti</div><div style={{ fontWeight: 850, fontSize: 24, color: "#b91c1c", marginTop: 3 }}>{memberActivities.length}</div></div>
            </div>
            <h3 style={{ margin: "22px 0 10px", color: "#111827" }}>Historie činnosti</h3>
            {recentActivities.length ? <div style={{ display: "grid", gap: 8 }}>
              {recentActivities.map((entry, idx) => <div key={entry.id || idx} style={{ padding: 13, border: "1px solid #e5e7eb", borderRadius: 12 }}>
                <div style={{ fontWeight: 750, color: "#111827" }}>{entry.action || "Aktivita"}</div>
                {entry.entity_label && <div style={{ color: "#475569", marginTop: 3 }}>{entry.entity_label}</div>}
                <div style={{ color: "#94a3b8", fontSize: 12, marginTop: 5 }}>{entry.created_at ? new Date(entry.created_at).toLocaleString("cs-CZ") : ""}</div>
              </div>)}
            </div> : <div style={{ padding: 15, borderRadius: 12, background: "#f8fafc", color: "#64748b" }}>Pro tohoto pracovníka zatím nejsou v historii zaznamenané žádné činnosti.</div>}
            {isWorkspaceOwner && member.user_id !== authSession?.user?.id && (
              <div style={{ marginTop: 22, paddingTop: 18, borderTop: "1px solid #fee2e2" }}>
                <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.5, margin: "0 0 10px" }}>
                  Odebráním člena se odstraní jeho přístup a přihlašovací účet. Požární evidence firmy zůstane zachovaná.
                </p>
                <button
                  type="button"
                  disabled={removingMemberId === member.user_id}
                  onClick={() => handleRemoveWorkspaceMember(member)}
                  style={{ width: "100%", border: "1px solid #fecaca", borderRadius: 11, padding: 13, background: "#fff", color: "#b91c1c", fontWeight: 800, opacity: removingMemberId === member.user_id ? .6 : 1 }}
                >
                  {removingMemberId === member.user_id ? "Odebírám člena…" : "Odebrat člena z firmy"}
                </button>
              </div>
            )}
            <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 18 }}>Všichni členové mají stejná oprávnění ke společným datům firmy.</p>
          </section>
        </div>;
      })()}

      {/* QR SKENER */}

      {showScanner && (
        <QRScannerModal
          audioContext={qrAudioContextRef.current}
          onClose={() => {
            setShowScanner(false);
            setPendingQrDeviceId(null);
          }}
          onDetected={
            handleQrDetected
          }
        />
      )}

      {/* QR VÝSLEDEK */}

      {qrDevice && (
        <QrDeviceResultModal
          data={
            qrDevice
          }
          objects={
            objects
          }
          onClose={() => {
            setQrDevice(
              null
            );
            clearDevicePath();
          }}
          onOpenObjectDevice={() => {
            if (
              qrDevice.source ===
                "object" &&
              qrDevice.object
            ) {
              setQrDevice(
                null
              );

              openDevice(
                qrDevice.object.id,
                qrDevice.device.id
              );
            }
          }}
          onStockMaintenance={
            sendStockToMaintenance
          }
          onStockReturn={
            returnStockToObject
          }
          onStockRetire={
            retireStock
          }
          onMaintenanceReturn={
            returnMaintenanceToObject
          }
          onMaintenanceStock={
            moveMaintenanceToStock
          }
          onMaintenanceRetire={
            retireMaintenance
          }
          onRetiredStock={
            restoreRetiredToStock
          }
          onRetiredObject={
            restoreRetiredToObject
          }
          onRetiredDelete={
            permanentlyDelete
          }
        />
      )}

      {/* MODÁLY */}

      {showAddObject && (
        <AddObjectModal
          customers={
            customers
          }
          onClose={() =>
            setShowAddObject(
              false
            )
          }
          onAddCustomer={
            addCustomer
          }
          onSave={
            addObject
          }
        />
      )}

      {showAddDevice && (
        <AddDeviceModal
          onClose={() =>
            setShowAddDevice(
              false
            )
          }
          onSave={
            addDevice
          }
        />
      )}

      {showEditDevice && selectedDevice && (
        <EditPressureTestModal
          device={selectedDevice}
          onClose={() => setShowEditDevice(false)}
          onSave={updateDevice}
        />
      )}

      {showInspection && (
        <InspectionModal
          device={
            selectedDevice
          }
          onClose={() => {
            setShowInspection(false);
            if (inspectionFromObjectList) {
              setInspectionFromObjectList(false);
              setSelectedDeviceId(null);
              clearDevicePath();
            }
          }}
          onSave={
            finishInspection
          }
        />
      )}

      {printReportObjectId && (() => {
        const reportObject = objects.find((item) => item.id === printReportObjectId);
        const report = printReportSnapshot || reportObject?.lastObjectInspection;
        const reportCustomer = customers.find((item) => item.id === reportObject?.customerId);
        if (!reportObject || !report?.results?.length) return null;
        const okCount = report.results.filter((item) => item.result === "V POŘÁDKU").length;
        const faultCount = report.results.filter((item) => item.result === "ZÁVADA").length;
        const missingCount = report.results.length - okCount - faultCount;
        const hydrantResults = report.results.filter((item) => String(item.type || "").toLowerCase().includes("hydrant"));
        const extinguisherResults = report.results.filter((item) => !String(item.type || "").toLowerCase().includes("hydrant")).sort((left, right) => getFloorRank(left) - getFloorRank(right) || String(left.location || "").localeCompare(String(right.location || ""), "cs"));
        const completedDate = report.completedAt ? new Date(report.completedAt) : new Date();
        const allYearReports = new Map();
        objects.forEach((entry) => [...(entry.objectInspectionReports || []), ...(entry.lastObjectInspection ? [entry.lastObjectInspection] : [])].forEach((saved) => {
          const key = saved && (saved.id || saved.sessionId);
          if (key) allYearReports.set(key, saved);
        }));
        const yearlyOrderedReports = Array.from(allYearReports.values()).filter((saved) => new Date(saved.completedAt || 0).getFullYear() === completedDate.getFullYear()).sort((left, right) => String(left.completedAt || "").localeCompare(String(right.completedAt || "")));
        const legacyIndex = yearlyOrderedReports.findIndex((saved) => (saved.id || saved.sessionId) === (report.id || report.sessionId));
        const displayReportNumber = report.reportNumber || ("POZ-" + completedDate.getFullYear() + "-" + String(legacyIndex >= 0 ? legacyIndex + 1 : 1).padStart(3, "0"));
        const dateLabel = Number.isNaN(completedDate.getTime()) ? "—" : completedDate.toLocaleDateString("cs-CZ");
        const timeLabel = Number.isNaN(completedDate.getTime()) ? "" : completedDate.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
        const completedDateTimeLabel = timeLabel ? `${dateLabel}, ${timeLabel}` : dateLabel;
        const technician = "Jaroslav Štěpánek";
        const reportScopeTitle = extinguisherResults.length > 0 && hydrantResults.length > 0
          ? "zařízení pro zásobování požární vodou a hasicích přístrojů"
          : hydrantResults.length > 0
            ? "požárních hydrantů"
            : "hasicích přístrojů";
        const reportTitle = `O kontrole provozuschopnosti ${reportScopeTitle}`;
        return (
          <section className="print-report" style={{ display: "none", background: "#fff", color: "#172033", fontFamily: "Arial, Helvetica, sans-serif", fontSize: 11 }}>
            <style>{`
              .pa-print-report { color:#172033; font-family:Arial,Helvetica,sans-serif; }
              .pa-print-cover { box-sizing:border-box; height:245mm; min-height:245mm; max-height:245mm; padding:18mm 8mm 12mm; overflow:hidden; background:#fff; color:#17243a; page-break-after:always !important; break-after:page !important; position:relative; page-break-inside:avoid; break-inside:avoid; }
              .pa-print-cover-rule { width:18mm; height:1.5mm; border-radius:2px; background:#d62828; margin:0 0 8mm; }
              .pa-print-cover-kicker { color:#d62828; font-size:8px; line-height:1.2; font-weight:800; letter-spacing:1.5px; margin-bottom:9mm; }
              .pa-print-cover h1 { margin:0; max-width:165mm; color:#17243a; font-size:22px; line-height:1.22; font-weight:800; }
              .pa-print-cover-subtitle { margin-top:4mm; color:#788395; font-size:9.5px; line-height:1.45; }
              .pa-print-cover-divider { height:0; border:0; border-top:2px solid #d62828; margin:9mm 0 10mm; }
              .pa-print-cover-info { display:grid; grid-template-columns:1.2fr 1fr; gap:0; background:#f4f6f9; border-radius:7px; padding:7mm; page-break-inside:avoid; break-inside:avoid; }
              .pa-print-cover-info-block + .pa-print-cover-info-block { border-left:1px solid #dce1e8; padding-left:7mm; }
              .pa-print-cover-label { display:block; margin-bottom:3mm; color:#788395; font-size:7px; font-weight:800; letter-spacing:.5px; }
              .pa-print-cover-object strong { display:block; color:#17243a; font-size:15px; line-height:1.25; margin-bottom:2mm; }
              .pa-print-cover-object span { display:block; color:#17243a; font-size:9.5px; line-height:1.35; }
              .pa-print-cover-date { color:#17243a; font-size:10px; line-height:1.4; font-weight:800; }
              .pa-print-cover-footer { position:absolute; left:8mm; right:8mm; bottom:7mm; border-top:1px solid #dce1e8; padding-top:3mm; display:flex; justify-content:flex-end; color:#788395; font-size:7px; }
              .pa-print-top { display:flex; align-items:center; justify-content:space-between; gap:20px; padding:0 0 17px; border-bottom:4px solid #dc2626; }
              .pa-print-basic-start { page-break-before:auto !important; break-before:auto !important; page-break-inside:auto !important; break-inside:auto !important; }
              .pa-print-basic-start .pa-print-top { page-break-before:auto !important; break-before:auto !important; page-break-after:avoid !important; break-after:avoid !important; }
              .pa-print-brand { display:flex; align-items:center; gap:11px; }
              .pa-print-mark { width:42px; height:42px; display:grid; place-items:center; border-radius:11px; background:#dc2626; color:#fff; font-size:25px; }
              .pa-print-eyebrow { color:#dc2626; font-size:9px; font-weight:800; letter-spacing:2px; }
              .pa-print-title { margin:4px 0 0; font-size:23px; line-height:1.15; }
              .pa-print-number { text-align:right; color:#64748b; font-size:10px; }
              .pa-print-number strong { display:block; color:#172033; font-size:13px; margin-top:4px; }
              .pa-print-section { margin-top:18px; break-inside:auto; page-break-inside:auto; }
              .pa-print-comment-page { display:block !important; page-break-before:always !important; break-before:page !important; page-break-inside:auto !important; break-inside:auto !important; margin-top:0 !important; }
              .pa-print-comment-page .pa-print-section { margin-top:12px; }
              .pa-print-comment-page .pa-print-section:first-child { margin-top:0; }
              .pa-print-comment-text { color:#172033; font-size:9.5px; line-height:1.35; }
              .pa-print-comment-text p { margin:0 0 7px; }
              .pa-print-comment-text .pa-print-comment-heading { margin:0 0 10px; font-size:11px; font-weight:700; color:#172033; }
              .pa-print-comment-text .pa-print-comment-subheading { margin:8px 0 3px; font-size:10px; font-weight:700; color:#111827; }
              .pa-print-conclusion { margin-top:14px !important; break-inside:avoid; page-break-inside:avoid; }
              .pa-print-conclusion-text { color:#172033; font-size:9.5px; line-height:1.4; }
              .pa-print-stats { margin-top:10px; margin-bottom:8px; }
              .pa-print-summary { break-inside:avoid !important; page-break-inside:avoid !important; page-break-after:always !important; break-after:page !important; }
              .pa-print-summary > h2 { break-after:avoid !important; page-break-after:avoid !important; }
              .pa-print-summary .pa-print-stats, .pa-print-summary .pa-print-stat { break-inside:avoid !important; page-break-inside:avoid !important; }
              .pa-print-register td { padding:8px 7px; }
              .pa-print-section > h2 { break-after:avoid-page; page-break-after:avoid; }
              .pa-print-detail-results { break-inside:auto !important; page-break-inside:auto !important; }
              .pa-print-device { break-inside:avoid; page-break-inside:avoid; }
              .pa-print-section h2 { margin:0 0 8px; color:#172033; font-size:13px; letter-spacing:.2px; }
              .pa-print-meta { width:100%; border-collapse:collapse; font-size:10px; }
              .pa-print-meta td { padding:6px 8px; border:1px solid #dbe1e9; }
              .pa-print-meta td:first-child { width:25%; color:#64748b; background:#f7f8fa; font-weight:700; }
              .pa-print-register { table-layout:fixed; width:100%; font-size:7.2px; }
              .pa-print-register td { padding:5px 4px; vertical-align:middle; overflow-wrap:break-word; word-break:normal; line-height:1.2; }
              .pa-print-register td:last-child { white-space:nowrap; font-weight:700; font-size:7px; }
              .pa-print-appendix { page: appendix; margin-top:8px; page-break-before:auto; break-before:auto; }
              .pa-print-appendix:first-of-type { page-break-before:always !important; break-before:page !important; }
              .pa-print-appendix h2 { font-size:11px; }
              .pa-print-appendix + .pa-print-appendix { margin-top:10px; }
              @page appendix { size:A4 landscape; margin:12mm; }
              .pa-print-appendix h2 { margin:0 0 12px; line-height:1.3; }
              .pa-print-register thead { display:table-header-group; }
              .pa-print-register, .pa-print-appendix { page-break-inside:auto; break-inside:auto; }
              .pa-print-register tr { page-break-inside:avoid; break-inside:avoid; }
              @media print {
                .pozarnik-app .pa-print-toc-page { page-break-after:always !important; break-after:page !important; }
                .pa-print-appendix { page-break-before:auto; break-before:auto; margin-top:10px; }
                .pa-print-appendix table { page-break-inside:avoid; break-inside:avoid-page; }
                .pa-print-appendix h2 { page-break-after:avoid; break-after:avoid-page; margin-bottom:7px; }
                .pa-print-appendix table { page-break-before:avoid; break-before:avoid-page; }
                .pa-print-register { font-size:7px !important; }
                .pa-print-register td { padding:4px 3px !important; }
                .pa-print-register td:last-child { white-space:nowrap !important; font-size:6.7px !important; }
                .pa-print-register tr { page-break-inside:avoid; break-inside:avoid; }
                .pa-print-cover { height:245mm !important; min-height:245mm !important; max-height:245mm !important; overflow:hidden !important; }
                .pa-print-foot { margin-top:9px; }
              }
              @media print {
                .pa-print-toc-page { box-sizing:border-box !important; min-height:0 !important; height:auto !important; page-break-after:always !important; break-after:page !important; page-break-inside:avoid !important; break-inside:avoid !important; }
                .pa-print-data-page { display:block !important; page-break-after:always !important; break-after:page !important; page-break-inside:auto !important; break-inside:auto !important; }
                .pa-print-basic-start { margin:0 !important; padding:0 !important; page-break-before:avoid !important; break-before:avoid !important; }
                .pa-print-comment-page { display:block !important; margin:0 !important; page-break-before:always !important; break-before:page !important; }
                .pa-print-comment-page .pa-print-section { margin-top:0 !important; }
                .pa-print-appendix-first { page-break-before:always !important; break-before:page !important; }
                .pa-print-detail-results { page-break-before:always !important; break-before:page !important; }
                .pa-print-signatures { page-break-inside:avoid !important; break-inside:avoid !important; }
              }
              .pa-print-stats { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; }
              .pa-print-stat { padding:10px; border:1px solid #dbe1e9; border-radius:7px; background:#fafbfc; }
              .pa-print-stat span { display:block; color:#64748b; font-size:9px; }
              .pa-print-stat strong { display:block; margin-top:3px; font-size:19px; }
              .pa-print-device { border:1px solid #dbe1e9; border-radius:7px; padding:10px 11px; margin:0 0 8px; break-inside:avoid; }
              .pa-print-device-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
              .pa-print-device-title { font-size:11px; font-weight:800; }
              .pa-print-pill { display:inline-block; padding:4px 7px; border-radius:99px; font-size:9px; font-weight:800; white-space:nowrap; background:#f1f5f9; }
              .pa-print-device-meta { color:#64748b; font-size:9px; margin-top:5px; line-height:1.5; }
              .pa-print-detail { margin-top:6px; font-size:10px; line-height:1.45; }
               .pa-print-photo-wrap { margin-top:9px; }
               .pa-print-photo-label { display:block; margin-bottom:5px; color:#64748b; font-size:9px; font-weight:700; }
               .pa-print-photo { display:block; max-width:100%; width:auto; max-height:72mm; object-fit:contain; object-position:left top; border:1px solid #dbe1e9; border-radius:5px; }
              .pa-print-signatures { display:grid; grid-template-columns:1fr 1fr; gap:35px; margin-top:48px; break-inside:avoid; }
              .pa-print-signature { border-top:1px solid #64748b; padding-top:7px; color:#475569; font-size:9px; }
              .pa-print-foot { margin-top:22px; padding-top:8px; border-top:1px solid #e2e8f0; color:#94a3b8; font-size:8px; display:flex; justify-content:space-between; }
              @media print { .pa-print-device, .pa-print-stat, .pa-print-meta td { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }
            `}</style>
            <div className="pa-print-report">
              <section className="pa-print-cover">
                <div className="pa-print-cover-rule"></div>
                <div className="pa-print-cover-kicker">ZPRÁVA O KONTROLE</div>
                <h1>O kontrole provozuschopnosti</h1>
                <div className="pa-print-cover-subtitle">{reportScopeTitle}</div>
                <div className="pa-print-cover-divider"></div>
                <div className="pa-print-cover-info">
                  <div className="pa-print-cover-info-block pa-print-cover-object">
                    <span className="pa-print-cover-label">KONTROLOVANÝ OBJEKT</span>
                    <strong>{reportObject.name || "—"}</strong>
                    <span>{reportObject.address || ""}</span>
                  </div>
                  <div className="pa-print-cover-info-block">
                    <span className="pa-print-cover-label">DATUM KONTROLY</span>
                    <div className="pa-print-cover-date">{dateLabel}</div>
                  </div>
                </div>
                <div className="pa-print-cover-footer">pozarnik.online</div>
              </section>
              <section className="pa-print-toc-page">
                <div className="pa-print-eyebrow">PŘEHLED ZPRÁVY</div>
                <h2 style={{ margin:"6px 0 12px", color:"#172033", fontSize:18 }}>OBSAH</h2>
                <div style={{ height:0, borderTop:"2px solid #dc2626", marginBottom:14 }}></div>
                {[
                  ["1.", "Základní údaje"],
                  ["1.1", "Osazení požárních hydrantů"],
                  ["1.2", "Osazení hasicích přístrojů"],
                  ["", "Souhrn výsledků"],
                  ["2.", "Komentář a závěr"],
                  ...(extinguisherResults.length > 0 ? [["4.", "Doklad o kontrole hasicích přístrojů"]] : []),
                  ...(hydrantResults.length > 0 ? [["5.", "Doklad o kontrole požárních hydrantů"]] : []),
                  ["6.", "Detailní výsledky kontroly"]
                ].map(([number, label], index) => <div key={index} style={{ display:"flex", gap:14, alignItems:"baseline", padding:"9px 7px", borderBottom:"1px solid #dce1e8", color:"#17243a", fontSize:10 }}>
                  <strong style={{ minWidth:28, color:"#788395" }}>{number}</strong><span>{label}</span>
                </div>)}
              </section>
              <section className="pa-print-data-page">
              <section className="pa-print-page pa-print-basic-start">
              <div className="pa-print-top">
                <div>
                  <div className="pa-print-eyebrow">ZÁKLADNÍ ÚDAJE</div>
                  <h1 className="pa-print-title">Zpráva o kontrole provozuschopnosti {hydrantResults.length > 0 && extinguisherResults.length === 0 ? "požárních hydrantů" : extinguisherResults.length > 0 && hydrantResults.length === 0 ? "hasicích přístrojů" : "zařízení"}</h1>
                </div>
                <div className="pa-print-number">ČÍSLO ZPRÁVY<strong>{displayReportNumber}</strong></div>
              </div>

              <div className="pa-print-section">
                <h2>1. ZÁKLADNÍ ÚDAJE</h2>
                <table className="pa-print-meta"><tbody>
                  <tr><td>Dodavatel:</td><td><strong>H.P.M. Servis s.r.o.</strong><br />Fišerova 470, 418 01 Bílina<br />IČ: 250 46 250<br />DIČ: CZ 250 46 250</td></tr>
                  <tr><td>Technik:</td><td>Jaroslav Štěpánek<br />Za Chlumem 774, 418 01 Bílina</td></tr>
                  <tr><td>Předložené podklady:</td><td>{report.documentsPresented || "Neuvedeno"}</td></tr>
                  <tr><td>Zdroj zásobování vodou:</td><td>{report.waterSupplySource || "Neuvedeno"}</td></tr>
                  <tr><td>Suchovod:</td><td>{report.dryRiser || "Neuvedeno"}</td></tr>
                  <tr><td>Vnější odběrné místo:</td><td>{report.externalWaterPoint || "Neuvedeno"}</td></tr>
                  <tr><td>Termín provedení kontroly:</td><td>{report.inspectionPeriod || completedDateTimeLabel}</td></tr>
                  <tr><td>Termín příští kontroly:</td><td>{report.nextInspection || "Doplnit"}</td></tr>
                </tbody></table>
              </div>
              </section>
              {hydrantResults.length > 0 && <div className="pa-print-section"><h2>1.1 OSAZENÍ POŽÁRNÍCH HYDRANTŮ</h2>
                <table className="pa-print-meta"><thead><tr><td><b>Typ hydrantu</b></td><td><b>Množství</b></td></tr></thead><tbody>
                  {["D25","C52"].map((kind) => <tr key={kind}><td>{kind}</td><td>{hydrantResults.filter((item) => String(item.hydrantType || "").toUpperCase().includes(kind)).length}</td></tr>)}
                  <tr><td><b>Celkem hydrantů</b></td><td><b>{hydrantResults.length}</b></td></tr>
                </tbody></table>
              </div>}
              {extinguisherResults.length > 0 && <div className="pa-print-section"><h2>1.2 OSAZENÍ HASICÍCH PŘÍSTROJŮ</h2>
                <table className="pa-print-meta"><thead><tr><td><b>Typ hasicího přístroje</b></td><td><b>Množství</b></td></tr></thead><tbody>
                  {[
                    { label: "PRÁŠKOVÝ", matches: (item) => ["PRASKOVY", "PRÁŠKOVÝ"].includes(String(item.type || "").toUpperCase()) },
                    { label: "VODNÍ", matches: (item) => ["VODNI", "VODNÍ"].includes(String(item.type || "").toUpperCase()) },
                    { label: "CO₂", matches: (item) => ["CO2", "CO₂", "SNEHOVY", "SNĚHOVÝ"].includes(String(item.type || "").toUpperCase()) },
                  ].map((kind) => <tr key={kind.label}><td>{kind.label}</td><td>{extinguisherResults.filter(kind.matches).length}</td></tr>)}
                  <tr><td><b>Celkem hasicích přístrojů</b></td><td><b>{extinguisherResults.length}</b></td></tr>
                </tbody></table>
              </div>}
              <div className="pa-print-section pa-print-summary">
                <h2>Souhrn výsledků</h2>
                <div className="pa-print-stats">
                  <div className="pa-print-stat"><span>Celkem zařízení</span><strong>{report.deviceCount ?? report.results.length}</strong></div>
                  <div className="pa-print-stat"><span>V pořádku</span><strong style={{color:"#15803d"}}>{okCount}</strong></div>
                  <div className="pa-print-stat"><span>Se závadou</span><strong style={{color:"#b91c1c"}}>{faultCount}</strong></div>
                  <div className="pa-print-stat"><span>Bez výsledku</span><strong style={{color:"#b45309"}}>{missingCount}</strong></div>
                </div>
              </div>
              </section>

              {report.comment && <section className="pa-print-comment-page" style={{ display:"block", pageBreakBefore:"always", breakBefore:"page" }}>
                <div className="pa-print-section" style={{ marginTop:0 }}><h2>2. KOMENTÁŘ</h2><div className="pa-print-comment-text">{report.comment.split("\n\n").map((paragraph, index) => <p key={index} className={paragraph.startsWith("2.") ? "pa-print-comment-subheading" : paragraph.startsWith("Komentář ke stavu") ? "pa-print-comment-heading" : ""}>{paragraph}</p>)}</div></div>
                {report.conclusion && <div className="pa-print-section pa-print-conclusion"><h2>3. ZÁVĚR</h2><div className="pa-print-conclusion-text">{report.conclusion}</div></div>}
              </section>}
              {extinguisherResults.length > 0 && <div className="pa-print-section pa-print-appendix pa-print-appendix-first"><h2>4. DOKLAD O KONTROLE HASICÍCH PŘÍSTROJŮ</h2>
                <table className="pa-print-meta pa-print-register"><thead><tr>
                  <td><b>Poř.</b></td><td><b>Umístění přístroje</b></td><td><b>Druh / velikost</b></td>
                  <td><b>Výrobce a typové označení</b></td><td><b>Výrobní č.</b></td><td><b>Rok výroby</b></td>
                  <td><b>Rok tlakové zkoušky</b></td><td><b>Zjištěné závady / dodané díly</b></td><td><b>Výsledek</b></td>
                </tr></thead><tbody>
                  {extinguisherResults.map((item, index) => <tr key={item.deviceId || index}>
                    <td>{index + 1}</td><td>{[item.floor, item.location].filter(Boolean).join(" · ") || "—"}</td><td>{item.type || "—"} {item.size || ""}</td>
                    <td>{item.manufacturer || "—"}</td><td>{item.serial || "—"}</td><td>{item.manufactureYear || "—"}</td>
                    <td>{item.pressureTestDate ? item.pressureTestDate.slice(0, 4) : item.periodicYear || "—"}</td><td>{[...(Array.isArray(item.faults) ? item.faults : []), item.note].filter(Boolean).join("; ") || "—"}</td>
                    <td>{item.result || "—"}</td>
                  </tr>)}
                </tbody></table>
                <div className="pa-print-foot">Kontrolu provedl: {technician} · Protokol {displayReportNumber}</div>
              </div>}

              {hydrantResults.length > 0 && <div className="pa-print-section pa-print-appendix">
                <h2>5. DOKLAD O KONTROLE POŽÁRNÍCH HYDRANTŮ</h2>
                <table className="pa-print-meta pa-print-register"><thead><tr>
                  <td><b>Poř.</b></td><td><b>Číslo hydrantu</b></td><td><b>Umístění</b></td>
                  <td><b>Typ hydrantu</b></td><td><b>Poslední tlaková zkouška hadice</b></td>
                  <td><b>Příští tlaková zkouška hadice</b></td><td><b>Zjištěné závady / poznámka</b></td><td><b>Výsledek</b></td>
                </tr></thead><tbody>
                  {[...report.results.filter((item) => String(item.type || "").toLowerCase().includes("hydrant"))].sort((left, right) => (getHydrantOrdinal(reportObject, reportObject.devices?.find((device) => device.id === left.deviceId)) || 999) - (getHydrantOrdinal(reportObject, reportObject.devices?.find((device) => device.id === right.deviceId)) || 999)).map((item, index) => <tr key={item.deviceId || index}>
                    <td>{index + 1}</td><td>{item.identifier || index + 1}</td>
                    <td>{[item.floor, item.location].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{item.hydrantType || item.size || "—"}</td>
                    <td>{item.pressureTestDate ? item.pressureTestDate.slice(0, 4) : "—"}</td>
                    <td>{item.pressureTestValidUntil ? item.pressureTestValidUntil.slice(0, 4) : "—"}</td>
                    <td>{[...(Array.isArray(item.faults) ? item.faults : []), item.note].filter(Boolean).join("; ") || "—"}</td>
                    <td>{item.result || "—"}</td>
                  </tr>)}
                </tbody></table>
                <div className="pa-print-foot">Kontrolu provedl: {technician} · Protokol {displayReportNumber}</div>
              </div>}

              <div className="pa-print-section pa-print-detail-results">
                <h2>Detailní výsledky kontroly</h2>
                {[...report.results].sort((left, right) => getFloorRank(left) - getFloorRank(right) || String(left.location || "").localeCompare(String(right.location || ""), "cs")).map((item, index) => {
                  const isFault = item.result === "ZÁVADA";
                  const isOk = item.result === "V POŘÁDKU";
                  return (
                    <div className="pa-print-device" key={item.deviceId || index}>
                      <div className="pa-print-device-head">
                        <div className="pa-print-device-title">{index + 1}. {String(item.type || "").toLowerCase().includes("hydrant") ? `Hydrant č. ${item.identifier || index + 1}` : (item.identifier || "Bez označení")} · {item.type || "Zařízení"}</div>
                        <span className="pa-print-pill" style={{color:isFault?"#b91c1c":isOk?"#15803d":"#92400e",background:isFault?"#fef2f2":isOk?"#f0fdf4":"#fffbeb"}}>{item.result || "VÝSLEDEK CHYBÍ"}</span>
                      </div>
                      <div className="pa-print-device-meta">Umístění: {item.location || "neuvedeno"}{item.serial ? " · Výrobní číslo: " + item.serial : ""} · Datum: {item.checkedAt || "—"}</div>
                      {item.faults?.length > 0 && <div className="pa-print-detail"><strong>Zjištěné závady:</strong> {item.faults.join(", ")}</div>}
                      {item.note && <div className="pa-print-detail"><strong>Poznámka technika:</strong> {item.note}</div>}
                      {item.photo && <div className="pa-print-photo-wrap"><span className="pa-print-photo-label">FOTODOKUMENTACE</span><img className="pa-print-photo" src={item.photo} alt={`Fotografie zařízení ${item.identifier || ""}`} /></div>}
                      {!item.faults?.length && !item.note && !item.photo && <div className="pa-print-device-meta">Bez zapsané závady, poznámky nebo fotografie.</div>}
                    </div>
                  );
                })}
              </div>

              <div className="pa-print-signatures">
                <div className="pa-print-signature">Podpis a jméno technika<br/><br/>{technician}</div>
                <div className="pa-print-signature">Podpis zástupce zákazníka / správce</div>
              </div>
              <div className="pa-print-foot"><span>H.P.M. Servis s.r.o.</span><span>Číslo zprávy {displayReportNumber}</span></div>
            </div>
          </section>
        );
      })()}

      {showAddStock && (
        <AddStockModal
          onClose={() =>
            setShowAddStock(
              false
            )
          }
          onSave={
            addStock
          }
        />
      )}
    </div>
  );
}


/* =========================================================
   PLÁN PRÁCE – BUDOUCÍ KONTROLY A OBJEDNÁVKY
========================================================= */
function WorkPlanScreen({ objects, onOrderStatusChange, maintenance = [] }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const monthNames = ["Leden", "Únor", "Březen", "Duben", "Květen", "Červen", "Červenec", "Srpen", "Září", "Říjen", "Listopad", "Prosinec"];
  const tasks = [];
  const orderItems = [];

  const addTask = (object, device, kind, date, detail) => {
    if (!date) return;
    const parsed = new Date(`${date}T12:00:00`);
    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() !== Number(year)) return;
    tasks.push({ object, device, kind, date, month: parsed.getMonth(), detail });
  };

  (objects || []).forEach((object) => (object.devices || []).forEach((device) => {
    // Roční návštěvy jsou v samostatné sekci Kontroly; zde plánujeme jen související úkony.
    const plannedMonth = Number(object.workMonth ?? 3);
    const plannedDate = `${year}-${String(plannedMonth + 1).padStart(2, "0")}-01`;
    if (device.type !== "HYDRANT") {
      if (device.nextPeriodicYear && Number(device.nextPeriodicYear) === Number(year)) {
        addTask(object, device, "Tlaková zkouška (periodická) / údržba", plannedDate, "Připravit tlakovou zkoušku");
      }
      if (device.lifeEndYear && Number(device.lifeEndYear) === Number(year)) {
        addTask(object, device, "Konec životnosti – výměna", plannedDate, "Naplánovat vyřazení a objednat náhradu");
      }
      if (device.planningAction === "MAINTENANCE" && (device.activeFaults || []).length) {
        addTask(object, device, "Závada – údržba / oprava", plannedDate, (device.activeFaults || []).map((fault) => fault.label).join(", "));
      }
      if (device.planningAction === "REPLACE" && (device.activeFaults || []).length) {
        addTask(object, device, "Závada – objednat výměnu", device.nextCheck || `${year}-01-01`, (device.activeFaults || []).map((fault) => fault.label).join(", "));
      }
      if (device.orderStatus && device.orderStatus !== "NONE" && device.orderStatus !== "REPLACED") {
        orderItems.push({ object, device });
      }
    }
  }));

  const maintenanceItems = (maintenance || []).filter((device) =>
    device.type !== "HYDRANT" && device.originalObjectName
  );
  const card = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 14, padding: 14, marginTop: 10 };
  const selectStyle = { ...inputStyle, marginTop: 8, width: "100%" };
  
  return (
    <>
      <h1 style={{ marginTop: 0 }}>📅 Plán práce</h1>
      <p style={mutedStyle}>Plán návštěv je soustředěný na duben; v říjnu jsou zařazené dva panelové domy. Ostatní měsíce se zobrazí jen tehdy, pokud je potřeba řešit údržbu, zkoušku nebo výměnu.</p>
      <div style={card}>
        <b>Plánovaný rok</b>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
          <button style={secondaryButtonStyle} onClick={() => setYear((v) => v - 1)}>−</button>
          <strong style={{ fontSize: 22 }}>{year}</strong>
          <button style={secondaryButtonStyle} onClick={() => setYear((v) => v + 1)}>+</button>
        </div>
      </div>
      <div style={card}>
        <b>🗓️ Co tě čeká v roce {year}</b>
        {tasks.length === 0 ? <div style={mutedStyle}>Pro tento rok zatím nejsou evidované žádné úkony.</div> : monthNames.map((month, index) => {
          const rows = tasks.filter((item) => item.month === index);
          if (!rows.length) return null;
          return <div key={month} style={{ marginTop: 14 }}>
            <b>{month}</b>
            {rows.map((item, rowIndex) => <div key={item.device.id + item.kind + rowIndex} style={{ ...card, background: "#f9fafb", marginTop: 7 }}>
              <div style={{ fontWeight: 700 }}>{getDeviceIcon(item.device)} {getDeviceIdentifier(item.device)} · {item.kind}</div>
              <div style={smallStyle}>{item.object.name}{item.object.address ? ` · ${item.object.address}` : ""}</div>
              <div style={smallStyle}>Umístění: {item.device.location || "—"} · {item.date}</div>
              {item.detail && <div style={smallStyle}>{item.detail}</div>}
              {item.kind.includes("objednat") || item.kind.includes("výměna") ? <b style={{ color: "#b91c1c" }}>Zařazeno k výměně / objednání</b> : null}
            </div>)}
          </div>;
        })}
      </div>
      <div style={card}>
        <b>🔧 Přístroje aktuálně na údržbě</b>
        {maintenanceItems.length === 0 ? <div style={mutedStyle}>Žádné přístroje nejsou aktuálně na údržbě.</div> : maintenanceItems.map((device) => <div key={device.id} style={{ ...card, background: "#f9fafb", marginTop: 8 }}>
          <b>{getDeviceIcon(device)} {getDeviceIdentifier(device)}</b>
          <div style={smallStyle}>{device.originalObjectName} · {device.originalLocation || device.location || "Bez umístění"}</div>
          <div style={smallStyle}>{device.maintenanceReason || "Údržba / tlaková zkouška (periodická)"}</div>
        </div>)}
      </div>
      <div style={card}>
        <b>📦 Přístroje k objednání / vyřízení</b>
        {orderItems.length === 0 ? <div style={mutedStyle}>Zatím nejsou žádné ručně sledované objednávky. Automatické návrhy výměn jsou uvedené výše v plánu.</div> : orderItems.map(({ object, device }) => <div key={device.id} style={{ ...card, background: "#f9fafb", marginTop: 8 }}>
          <b>{getDeviceIcon(device)} {getDeviceIdentifier(device)}</b>
          <div style={smallStyle}>{object.name} · {device.location || "Bez umístění"}</div>
          <select value={device.orderStatus} onChange={(e) => onOrderStatusChange(device.id, e.target.value)} style={selectStyle}>
            <option value="TO_ORDER">Čeká na objednání</option>
            <option value="ORDERED">Objednáno</option>
            <option value="REPLACED">Vyměněno / vyřízeno</option>
          </select>
        </div>)}
      </div>
    </>
  );
}

/* =========================================================
   DASHBOARD
========================================================= */

function Dashboard({
  objects,
  totalExtinguishers,
  totalHydrants,
  stock,
  maintenance,
  retired,
  activeFaults,
  lifeEndingThisYear,
  onOpenObject,
}) {
  const currentYear = new Date().getFullYear();
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  const attention = [];

  objects.forEach((object) => {
    object.devices.forEach((device) => {
      const faults = Array.isArray(device.activeFaults)
        ? device.activeFaults
        : [];

      if (device.type === "HYDRANT") {
        if (faults.length > 0 || device.status === "ZJIŠTĚNA ZÁVADA" || device.status === "MUSÍ NA ÚDRŽBU") {
          attention.push({
            object,
            device,
            kind: "ZÁVADA HYDRANTU",
            label: "Zjištěna závada",
          });
        }
        return;
      }

      if (faults.length > 0) {
        attention.push({
          object,
          device,
          kind: "ÚDRŽBA",
          label: "Musí na údržbu",
        });
      }

      const pressureTestDateDue =
        device.pressureTestValidUntil &&
        /^\d{4}-\d{2}-\d{2}$/.test(device.pressureTestValidUntil) &&
        device.pressureTestValidUntil < today;
      const pressureTestYearDue =
        device.nextPeriodicYear &&
        Number(device.nextPeriodicYear) <= currentYear;

      if (pressureTestDateDue || pressureTestYearDue) {
        attention.push({
          object,
          device,
          kind: "TLAKOVÁ ZKOUŠKA PO TERMÍNU",
          label: "Po termínu tlakové zkoušky",
        });
      }

      if (
        device.lifeEndYear &&
        Number(device.lifeEndYear) <= currentYear
      ) {
        attention.push({
          object,
          device,
          kind: "KONEC ŽIVOTNOSTI",
          label:
            "Po expiraci",
        });
      }
    });
  });

  const uniqueAttention = attention.filter(
    (item, index, array) =>
      array.findIndex(
        (other) =>
          other.device.id === item.device.id &&
          other.kind === item.kind
      ) === index
  );

  const statCards = [
    { icon: "📦", number: stock.length, label: "Na skladě", tone: "neutral" },
    { icon: "🔧", number: maintenance.length, label: "Na údržbě", tone: "neutral" },
    { icon: "🗄️", number: retired.length, label: "Vyřazené", tone: "neutral" },
    { icon: "⚠️", number: uniqueAttention.length, label: "Aktivní upozornění", tone: "danger" },
  ];

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 28, letterSpacing: "-0.5px" }}>Přehled</h1>
        <div style={{ ...mutedStyle, marginTop: 4, fontSize: 14 }}>
          Rychlý stav požární techniky a úkolů
        </div>
      </div>

      <div style={{ ...statsGrid, gap: 12, marginBottom: 16 }}>
        {statCards.map((item) => (
          <div
            key={item.label}
            style={{
              ...cardStyle,
              marginBottom: 0,
              padding: 14,
              minWidth: 0,
              borderColor: item.tone === "danger" ? "#fecaca" : "#e5e7eb",
              background: item.tone === "danger" ? "#fffafa" : "white",
              boxShadow: "0 2px 8px rgba(15, 23, 42, .045)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 11,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: item.tone === "danger" ? "#fee2e2" : "#f1f5f9",
                  fontSize: 19,
                }}
              >
                {item.icon}
              </span>
              {item.tone === "danger" && item.number > 0 && (
                <span style={{ color: "#b91c1c", fontSize: 10, fontWeight: 800, letterSpacing: ".06em" }}>
                  POZOR
                </span>
              )}
            </div>
            <div style={{ fontSize: 29, lineHeight: 1.15, fontWeight: 800, color: "#111827", marginTop: 10 }}>
              {item.number}
            </div>
            <div style={{ color: "#64748b", fontSize: 13, fontWeight: 600, marginTop: 3 }}>
              {item.label}
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          ...cardStyle,
          padding: 16,
          borderColor: lifeEndingThisYear > 0 ? "#fde68a" : "#e5e7eb",
          background: lifeEndingThisYear > 0 ? "#fffdf5" : "white",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <span
            aria-hidden="true"
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#fef3c7",
              fontSize: 20,
              flexShrink: 0,
            }}
          >
            ⏳
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 750, color: "#111827" }}>Konec životnosti</div>
            <div style={{ color: "#64748b", fontSize: 12, marginTop: 2 }}>Zařízení s koncem životnosti v tomto roce</div>
          </div>
          <div style={{ marginLeft: "auto", fontSize: 27, fontWeight: 800, color: "#111827" }}>
            {lifeEndingThisYear}
          </div>
        </div>
      </div>

      <div style={{ ...cardStyle, padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            aria-hidden="true"
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: uniqueAttention.length > 0 ? "#fee2e2" : "#dcfce7",
              fontSize: 19,
              flexShrink: 0,
            }}
          >
            {uniqueAttention.length > 0 ? "⚠️" : "✓"}
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 750, color: "#111827" }}>Co potřebuje pozornost</div>
            <div style={{ color: "#64748b", fontSize: 12, marginTop: 2 }}>
              Závady, konec životnosti a tlakové zkoušky
            </div>
          </div>
          <span
            style={{
              borderRadius: 999,
              padding: "5px 9px",
              background: uniqueAttention.length > 0 ? "#fee2e2" : "#dcfce7",
              color: uniqueAttention.length > 0 ? "#b91c1c" : "#166534",
              fontSize: 12,
              fontWeight: 800,
              whiteSpace: "nowrap",
            }}
          >
            {uniqueAttention.length}
          </span>
        </div>

        {uniqueAttention.length === 0 ? (
          <div style={{ color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 12, padding: 12, marginTop: 14, fontSize: 14, fontWeight: 600 }}>
            ✓ Aktuálně nic kritického.
          </div>
        ) : (
          uniqueAttention.map(({ object, device, label, kind }) => {
            const isCritical = kind === "KONEC ŽIVOTNOSTI" && Number(device.lifeEndYear) < currentYear;
            const statusColor = isCritical
              ? { bg: "#fee2e2", text: "#b91c1c", label: "KRITICKÉ" }
              : kind === "ÚDRŽBA"
                ? { bg: "#ffedd5", text: "#c2410c", label: "ÚDRŽBA" }
                : { bg: "#fef3c7", text: "#92400e", label: "TERMÍN" };

            return (
              <button
                key={`${device.id}-${kind}`}
                onClick={() => onOpenObject(object)}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  textAlign: "left",
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 13,
                  padding: 13,
                  marginTop: 10,
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <b style={{ color: "#0369a1", fontSize: 15, lineHeight: 1.4 }}>
                    {getDeviceIcon(device)} {getDeviceIdentifier(device)}
                  </b>
                  <span style={{ background: statusColor.bg, color: statusColor.text, borderRadius: 999, padding: "4px 7px", fontSize: 9, fontWeight: 800, letterSpacing: ".04em", whiteSpace: "nowrap" }}>
                    {statusColor.label}
                  </span>
                </div>
                <div style={{ ...smallStyle, marginTop: 3 }}>{object.name}</div>
                <div style={{ marginTop: 8, color: "#1e293b", fontWeight: 700, fontSize: 14 }}>
                  {label}
                </div>
                {kind === "KONEC ŽIVOTNOSTI" && (
                  <div style={smallStyle}>Konec životnosti: {device.lifeEndYear}</div>
                )}
                {kind === "TLAKOVÁ ZKOUŠKA PO TERMÍNU" && (
                  <div style={smallStyle}>
                    {device.pressureTestValidUntil
                      ? "Platnost skončila: " + formatDate(device.pressureTestValidUntil)
                      : "Termín zkoušky: " + device.nextPeriodicYear}
                  </div>
                )}
                {kind === "PERIODICKÁ ZKOUŠKA" && (
                  <div style={smallStyle}>Příští tlaková zkouška: {device.nextPeriodicYear}</div>
                )}
                {kind === "ÚDRŽBA" && device.activeFaults?.length > 0 && (
                  <div style={{ ...smallStyle, marginTop: 4 }}>
                    {device.activeFaults
                      .map((fault) => {
                        if (typeof fault === "string") return fault;
                        if (Array.isArray(fault)) return fault[2] || fault[1] || fault[0] || "Zjištěná závada";
                        return fault?.label || fault?.name || fault?.title || fault?.description || "Zjištěná závada";
                      })
                      .filter(Boolean)
                      .join(" • ")}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </>
  );
}

function ObjectsScreen({
  objects,
  customers,
  onOpenObject,
  onAddObject,
  onAddDemoObject,
}) {
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState("ALL");

  const getObjectSummary = (object) => {
    const devices = object.devices || [];
    const extinguishers = devices.filter((device) => device.type !== "HYDRANT").length;
    const hydrants = devices.filter((device) => device.type === "HYDRANT").length;
    const attention = devices.some((device) => getDeviceStatus(device) !== "V POŘÁDKU");
    return { extinguishers, hydrants, attention };
  };

  const filteredObjects = useMemo(() => {
    return objects.filter((object) => {
      const customer = customers.find((item) => item.id === object.customerId);
      const text = `${object.name} ${object.address} ${customer?.name || ""}`.toLowerCase();
      return text.includes(search.toLowerCase()) &&
        (customerFilter === "ALL" || object.customerId === customerFilter);
    });
  }, [objects, customers, search, customerFilter]);

  const attentionCount = objects.filter((object) => getObjectSummary(object).attention).length;
  const healthyCount = objects.length - attentionCount;
  const totalExtinguishers = objects.reduce((sum, object) => sum + getObjectSummary(object).extinguishers, 0);
  const totalHydrants = objects.reduce((sum, object) => sum + getObjectSummary(object).hydrants, 0);

  const metricStyle = {
    flex: "1 1 0",
    minWidth: 0,
    padding: "14px 12px",
    border: "1px solid #e5e7eb",
    borderRadius: 16,
    background: "#ffffff",
  };

  return (
    <section className="pa-objects-screen">
      <header className="pa-objects-heading">
        <div>
          <div className="pa-objects-eyebrow">EVIDENCE POŽÁRNÍ OCHRANY</div>
          <h1 style={{ margin: "4px 0 5px" }}>Správa objektů</h1>
          <p className="pa-objects-description">Přehled budov, požární techniky a jejich aktuálního stavu.</p>
        </div>
        <div className="pa-objects-heading-actions"><button onClick={onAddDemoObject} className="pa-demo-object-button">＋ Vyzkoušet ukázkový objekt</button><button onClick={onAddObject} style={primaryButtonStyle}>+ Přidat objekt</button></div>
      </header>

      <div className="pa-objects-metrics">
        <div style={metricStyle}>
          <span className="pa-objects-metric-label">Celkem objektů</span>
          <strong className="pa-objects-metric-value">{objects.length}</strong>
        </div>
        <div style={metricStyle}>
          <span className="pa-objects-metric-label">V pořádku</span>
          <strong className="pa-objects-metric-value" style={{ color: "#15803d" }}>{healthyCount}</strong>
        </div>
        <div style={metricStyle}>
          <span className="pa-objects-metric-label">Vyžadují pozornost</span>
          <strong className="pa-objects-metric-value" style={{ color: attentionCount ? "#d97706" : "#15803d" }}>{attentionCount}</strong>
        </div>
      </div>

      <div className="pa-objects-toolbar">
        <div className="pa-objects-search-wrap">
          <span aria-hidden="true">⌕</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Hledat objekt, adresu nebo skupinu…"
            aria-label="Hledat objekt, adresu nebo skupinu"
          />
        </div>
        <div className="pa-objects-equipment-total">
          <span>🧯 {totalExtinguishers} hasičských přístrojů</span>
          <span>🚒 {totalHydrants} hydrantů</span>
        </div>
      </div>

      <div className="pa-objects-filters" aria-label="Filtrovat podle skupiny">
        <FilterButton active={customerFilter === "ALL"} onClick={() => setCustomerFilter("ALL")}>Všechny skupiny</FilterButton>
        {customers.map((customer) => (
          <FilterButton key={customer.id} active={customerFilter === customer.id} onClick={() => setCustomerFilter(customer.id)}>
            {customer.name}
          </FilterButton>
        ))}
      </div>

      <div className="pa-objects-list-heading">
        <div>
          <h2>Seznam objektů</h2>
          <span>{filteredObjects.length} {filteredObjects.length === 1 ? "objekt" : filteredObjects.length >= 2 && filteredObjects.length <= 4 ? "objekty" : "objektů"}</span>
        </div>
      </div>

      {filteredObjects.length > 0 ? (
        <div className="pa-objects-grid">
          {filteredObjects.map((object) => {
            const summary = getObjectSummary(object);
            const customer = customers.find((item) => item.id === object.customerId);
            return (
              <article className="pa-object-card" key={object.id}>
                <div className="pa-object-card-top">
                  <div className="pa-object-symbol" aria-hidden="true">⌂</div>
                  <span className={`pa-object-status ${summary.attention ? "is-attention" : "is-good"}`}>
                    <span className="pa-object-status-dot" />
                    {summary.attention ? "Vyžaduje pozornost" : "V pořádku"}
                  </span>
                </div>
                <h3>{object.name}</h3>
                {object.isDemoData && <span className="pa-demo-data-tag">UKÁZKOVÁ DATA · TEST</span>}
                <p className="pa-object-customer">{customer?.name || "Bez přiřazené skupiny"}</p>
                <p className="pa-object-address"><span aria-hidden="true">⌖</span> {object.address}</p>
                <div className="pa-object-card-divider" />
                <div className="pa-object-device-counts">
                  <span><b>{summary.extinguishers}</b> hasičských přístrojů</span>
                  <span><b>{summary.hydrants}</b> hydrantů</span>
                </div>
                <button className="pa-object-open" onClick={() => onOpenObject(object)}>
                  Otevřít detail <span aria-hidden="true">→</span>
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyBox icon="🏢" title="Žádné objekty" text={search ? "Zkus upravit hledaný výraz nebo filtr." : "Zatím nemáš založený žádný objekt."} />
      )}
    </section>
  );
}

/* =========================================================
   SAMOSTATNÁ STRÁNKA KONTROLY OBJEKTU
========================================================= */

function ObjectInspectionScreen({ object, onBack, onOpenDevice, onScanQr, onFinish, onCancel }) {
  const devices = object.devices || [];
  const session = object.inspectionSession || {};
  const completedIds = session.completedDeviceIds || [];
  const completedCount = devices.filter((device) => completedIds.includes(device.id)).length;
  const progress = devices.length ? Math.round((completedCount / devices.length) * 100) : 0;
  const remaining = devices.length - completedCount;
  const floorGroups = Object.values(devices.reduce((groups, device) => {
    const floor = getInspectionFloorInfo(device);
    if (!groups[floor.key]) groups[floor.key] = { ...floor, devices: [] };
    groups[floor.key].devices.push(device);
    return groups;
  }, {})).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "cs"));
  let deviceNumber = 0;

  return (
    <section className="pa-object-inspection-page">
      <button className="pa-detail-back" onClick={onBack}>← Zpět na objekt</button>
      <header className="pa-inspection-page-header">
        <span className="pa-detail-eyebrow">PROVÁDĚNÍ KONTROLY</span>
        <h1>Kontrola objektu</h1>
        <p>{object.name}{object.address ? ` · ${object.address}` : ""}</p>
        <div className="pa-inspection-progress-card">
          <div className="pa-inspection-progress-top">
            <div><strong>{completedCount} z {devices.length}</strong><span> zařízení zkontrolováno</span></div>
            <b>{progress}%</b>
          </div>
          <div className="pa-inspection-progress-track"><span style={{ width: `${progress}%` }} /></div>
          <small>{remaining ? `Zbývá zkontrolovat ${remaining} zařízení` : "Všechna zařízení jsou zkontrolována"}</small>
        </div>
      </header>
      <div className="pa-inspection-worklist">
        <div className="pa-inspection-worklist-heading">
          <div><h2>Zařízení ke kontrole</h2><p>Otevři zařízení a zaznamenej výsledek kontroly.</p></div>
          <span>{completedCount}/{devices.length}</span>
        </div>
        {floorGroups.map((floor) => {
          const floorDone = floor.devices.filter((device) => completedIds.includes(device.id)).length;
          return (
            <section className="pa-inspection-floor" key={floor.key}>
              <header className="pa-inspection-floor-heading">
                <span className="pa-inspection-floor-icon">▤</span>
                <div><h3>{floor.label}</h3><small>{floorDone} z {floor.devices.length} zařízení hotovo</small></div>
                <span className={`pa-inspection-floor-count ${floorDone === floor.devices.length ? "is-done" : ""}`}>{floorDone}/{floor.devices.length}</span>
              </header>
              <div className="pa-inspection-floor-devices">
                {floor.devices.map((device) => {
                  const done = completedIds.includes(device.id);
                  deviceNumber += 1;
                  return (
                    <button key={device.id} className={`pa-inspection-device ${done ? "is-done" : ""}`} onClick={() => onOpenDevice(device.id)}>
                      <span className="pa-inspection-device-number">{done ? "✓" : deviceNumber}</span>
                      <span className="pa-inspection-device-copy">
                        <strong>{getDeviceIcon(device)} {getDeviceIdentifier(device)}</strong>
                        <small>{device.type === "HYDRANT" ? "Hydrant" : getTypeName(device.type)} · {device.location || "Umístění neuvedeno"}</small>
                      </span>
                      <span className={`pa-inspection-device-status ${done ? "is-done" : ""}`}>{done ? "Zkontrolováno" : "Zkontrolovat"}</span>
                      <span className="pa-inspection-device-arrow">→</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <div className="pa-inspection-page-actions">
        <button onClick={onScanQr} className="pa-inspection-scan-button">▦ Skenovat QR kód zařízení</button>
        <button onClick={onFinish} disabled={remaining > 0} className="pa-inspection-finish-button">
          {remaining ? "Dokončení až po kontrole všech zařízení" : "✓ Dokončit kontrolu objektu"}
        </button>
        <button onClick={onCancel} className="pa-inspection-cancel-button">Zrušit rozpracovanou kontrolu</button>
      </div>
    </section>
  );
}

/* =========================================================
   DETAIL OBJEKTU
========================================================= */

function ObjectDetail({
  object,
  customer,
  onBack,
  onOpenDevice,
  onAddDevice,
  onStartInspection,
  onContinueInspection,
  onCancelInspection,
  onFinishInspection,
  onScanInspectionQr,
  onPrintReport,
  onRemoveDemoObject,
}) {
  const extinguishers =
    object.devices.filter(
      (device) =>
        device.type !==
        "HYDRANT"
    );

  const hydrants =
    object.devices.filter(
      (device) =>
        device.type ===
        "HYDRANT"
    );

  const deviceStatus = (device) => getDeviceStatus(device);
  const attentionDevices = object.devices.filter((device) => deviceStatus(device) !== "V POŘÁDKU");
  const okCount = object.devices.length - attentionDevices.length;
  const needsMaintenanceCount = extinguishers.filter((device) => deviceStatus(device) === "MUSÍ NA ÚDRŽBU").length;
  const periodicDueCount = extinguishers.filter((device) => deviceStatus(device) === "PO TERMÍNU TLAKOVÉ ZKOUŠKY").length;
  const expiredCount = extinguishers.filter((device) => deviceStatus(device) === "PO EXPIRACI").length;
  const hydrantFaultCount = hydrants.filter((device) => deviceStatus(device) === "ZJIŠTĚNA ZÁVADA").length;
  const upcomingItems = object.devices.flatMap((device) => {
    const items = [];
    if (device.nextCheck) items.push({ device, date: device.nextCheck, label: "Pravidelná kontrola" });
    if (device.type !== "HYDRANT" && device.nextPeriodicYear) items.push({ device, date: `${device.nextPeriodicYear}-01-01`, label: "Periodická tlaková zkouška" });
    if (device.type !== "HYDRANT" && device.lifeEndYear) items.push({ device, date: `${device.lifeEndYear}-12-31`, label: "Konec životnosti" });
    if (device.type === "HYDRANT" && device.pressureTestValidUntil) items.push({ device, date: device.pressureTestValidUntil, label: "Tlaková zkouška hadice" });
    return items;
  }).filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
  const inspectionHistory = object.objectInspectionReports?.length
    ? [...object.objectInspectionReports].sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || ""))
    : object.lastObjectInspection ? [object.lastObjectInspection] : [];
  const formatObjectDate = (value) => value ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("cs-CZ") : "—";

  return (
    <section className="pa-object-detail">
      <button className="pa-detail-back" onClick={onBack} style={backButtonStyle}>
        ← Zpět na objekty
      </button>

      {object.isDemoData && <div className="pa-demo-warning"><strong>TESTOVACÍ UKÁZKOVÁ DATA</strong><span>Objekt i zařízení jsou fiktivní a slouží pouze k vyzkoušení aplikace.</span><button onClick={onRemoveDemoObject}>Odebrat ukázková data</button></div>}
      <div className="pa-detail-heading">
        <div className="pa-detail-heading-copy">
          <span className="pa-detail-eyebrow">KARTA OBJEKTU</span>
          <h1>🏢 {object.name}</h1>
        </div>
      </div>

      <div className="pa-detail-identity" style={cardStyle}>
        <div><span className="pa-detail-meta-icon">▦</span><span><small>SPRÁVCE / ZÁKAZNÍK</small><b>{customer?.name || "Bez přiřazeného zákazníka"}</b></span></div>
        <div><span className="pa-detail-meta-icon">⌖</span><span><small>ADRESA OBJEKTU</small><b>{object.address || "Adresa není vyplněna"}</b></span></div>
      </div>

      <div className="pa-detail-stats" style={statsGrid}>
        <Stat
          icon="🧯"
          number={
            extinguishers.length
          }
          text="hasičáků"
        />

        <Stat
          icon="🚒"
          number={
            hydrants.length
          }
          text="hydrantů"
        />
      </div>

      <div className={`pa-detail-status ${!object.devices.length ? "is-empty" : attentionDevices.length ? "is-attention" : "is-good"}`} style={{ ...cardStyle, marginTop: 12, border: !object.devices.length ? "1px solid #cbd5e1" : attentionDevices.length ? "1px solid #f59e0b" : "1px solid #86efac" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 17, color: !object.devices.length ? "#475569" : attentionDevices.length ? "#b45309" : "#15803d" }}>
              {!object.devices.length ? "＋ Zatím bez evidovaných zařízení" : attentionDevices.length ? "⚠️ Objekt vyžaduje pozornost" : "✓ Objekt je v pořádku"}
            </div>
            <div style={smallStyle}>{!object.devices.length ? "Přidejte hasicí přístroje nebo hydranty, aby bylo možné vyhodnotit stav objektu." : attentionDevices.length ? `${attentionDevices.length} zařízení vyžaduje pozornost` : "Všechna evidovaná zařízení jsou v pořádku"}</div>
          </div>
          <div style={{ fontWeight: 800, fontSize: 22, color: !object.devices.length ? "#64748b" : attentionDevices.length ? "#b45309" : "#15803d" }}>{object.devices.length ? `${okCount}/${object.devices.length}` : "—"}</div>
        </div>
        {object.devices.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
            <div style={{ background: "#f0fdf4", borderRadius: 10, padding: 10 }}><b style={{ color: "#15803d" }}>{okCount}</b><div style={smallStyle}>V pořádku</div></div>
            <div style={{ background: "#fff7ed", borderRadius: 10, padding: 10 }}><b style={{ color: "#c2410c" }}>{needsMaintenanceCount}</b><div style={smallStyle}>Musí na údržbu</div></div>
            <div style={{ background: "#fff7ed", borderRadius: 10, padding: 10 }}><b style={{ color: "#c2410c" }}>{periodicDueCount}</b><div style={smallStyle}>Po termínu tlakové zkoušky</div></div>
            <div style={{ background: "#fef2f2", borderRadius: 10, padding: 10 }}><b style={{ color: "#b91c1c" }}>{expiredCount}</b><div style={smallStyle}>Po expiraci</div></div>
            <div style={{ background: "#fef2f2", borderRadius: 10, padding: 10 }}><b style={{ color: "#b91c1c" }}>{hydrantFaultCount}</b><div style={smallStyle}>Zjištěná závada hydrantu</div></div>
          </div>
        ) : (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "#f8fafc", color: "#475569", fontSize: 13 }}>
            Stav objektu se zobrazí po přidání prvního zařízení.
          </div>
        )}
        {attentionDevices.length > 0 && <div style={{ marginTop: 12, display: "grid", gap: 7 }}>
          <b>Co potřebuje pozornost</b>
          {attentionDevices.map((device) => <button key={device.id} onClick={() => onOpenDevice(device.id)} style={{ ...secondaryButtonStyle, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, textAlign: "left" }}>
            <span>{getDeviceIcon(device)} {getDeviceIdentifier(device)}<small style={{ display: "block", color: "#64748b" }}>{device.location || "Umístění neuvedeno"}</small></span>
            <b style={{ color: deviceStatus(device) === "V POŘÁDKU" ? "#15803d" : "#b91c1c", fontSize: 12 }}>{deviceStatus(device)}</b>
          </button>)}
        </div>}
      </div>

      <div className="pa-detail-panel pa-detail-upcoming" style={{ ...cardStyle, marginTop: 12 }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>📅 Nejbližší termíny</h2>
        {upcomingItems.length ? upcomingItems.map((item, index) => <div key={`${item.device.id}-${item.label}-${index}`} style={{ padding: "9px 0", borderBottom: index === upcomingItems.length - 1 ? 0 : "1px solid #e5e7eb" }}>
          <div style={{ fontWeight: 700 }}>{item.label}</div>
          <div style={smallStyle}>{getDeviceIdentifier(item.device)} · {item.device.location || "Umístění neuvedeno"}</div>
          <div style={{ fontSize: 13, color: "#475569" }}>{formatObjectDate(item.date)}</div>
        </div>) : <div style={smallStyle}>Nejsou evidované žádné budoucí termíny.</div>}
      </div>

      <div className="pa-detail-panel pa-detail-history" style={{ ...cardStyle, marginTop: 12 }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>🕘 Historie kontrol objektu</h2>
        {inspectionHistory.length ? inspectionHistory.slice(0, 5).map((report, index) => <div key={report.id || report.sessionId || index} style={{ padding: "9px 0", borderBottom: index === Math.min(inspectionHistory.length, 5) - 1 ? 0 : "1px solid #e5e7eb" }}>
          <b>{formatObjectDate(report.completedAt)}</b>
          <div style={smallStyle}>{report.deviceCount ?? report.results?.length ?? 0} zařízení zkontrolováno</div>
        </div>) : <div style={smallStyle}>Zatím není zaznamenaná žádná dokončená kontrola objektu.</div>}
      </div>

      {object.lastObjectInspection?.results?.length > 0 && (
        <button onClick={onPrintReport} style={{ ...secondaryButtonStyle, width: "100%", marginBottom: 12 }}>
          📄 Vytisknout poslední protokol / uložit PDF
        </button>
      )}

      <button
        onClick={object.inspectionSession ? onContinueInspection : onStartInspection}
        disabled={!object.devices.length}
        style={{ ...primaryButtonStyle, width: "100%", marginBottom: 12, opacity: object.devices.length ? 1 : 0.55 }}
      >
        {object.inspectionSession ? "▶ Pokračovat v kontrole objektu" : "▶ Zahájit kontrolu objektu"}
      </button>

      <button
        onClick={
          onAddDevice
        }
        style={{
          ...primaryButtonStyle,
          width:
            "100%",
          marginBottom: 20,
        }}
      >
        + Přidat zařízení
      </button>

      {extinguishers.length > 0 && (
        <div className="pa-detail-equipment pa-detail-extinguishers" style={{ marginBottom: 24 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 20,
            }}
          >
            🧯 Hasicí přístroje
          </h2>

          <div style={smallStyle}>
            {extinguishers.length} celkem
          </div>

          <div
            style={{
              ...cardStyle,
              marginTop: 8,
            }}
          >
            {extinguishers.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                onClick={() => onOpenDevice(device.id)}
              />
            ))}
          </div>
        </div>
      )}

      {hydrants.length > 0 && (
        <div className="pa-detail-equipment pa-detail-hydrants">
          <h2
            style={{
              margin: 0,
              fontSize: 20,
            }}
          >
            🚒 Hydranty
          </h2>

          <div style={smallStyle}>
            {hydrants.length} celkem
          </div>

          <div
            style={{
              ...cardStyle,
              marginTop: 8,
            }}
          >
            {hydrants.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                onClick={() => onOpenDevice(device.id)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* =========================================================
   DETAIL ZAŘÍZENÍ
========================================================= */

function DeviceDetail({
  object,
  device,
  onBack,
  onInspect,
  onEditPressureTest,
  onMaintenance,
  stock = [],
  onReplace,
  onMoveToStock,
  onRetire,
  onOrderStatusChange,
  onAssignQr,
  onRemoveQr,
  onResolveHydrantFault,
  showActions = true,
}) {
  const [replacementId, setReplacementId] = useState("");
  const [showReplacementPicker, setShowReplacementPicker] = useState(false);
  const compatibleStock = stock.filter(item => item.type === device.type);

  const status =
    getDeviceStatus(
      device
    );

  const isHydrant =
    device.type ===
    "HYDRANT";

  return (
    <>
      <button
        onClick={
          onBack
        }
        style={
          backButtonStyle
        }
      >
        ← Zpět
      </button>

      {showReplacementPicker && (
        <Modal>
          <ModalHeader
            title="🔁 Výměna přístroje"
            subtitle={`Původní kus ${device.id} • ${getTypeName(device.type)}`}
            onClose={() => setShowReplacementPicker(false)}
          />
          <div style={cardInnerStyle}>
            <b>Vyber konkrétní náhradní kus ze skladu</b>
            <div style={smallStyle}>Původní přístroj se přesune do Údržby a náhradní kus převezme jeho umístění v objektu.</div>
            <select
              value={replacementId}
              onChange={event => setReplacementId(event.target.value)}
              style={{ ...inputStyle, marginTop: 10 }}
            >
              {compatibleStock.map(item => (
                <option key={item.id} value={item.id}>
                  {item.id} • {item.manufacturer || "Neznámý výrobce"} • SN: {item.serial || "—"} • výroba {item.manufactureYear || "—"}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                const replacement = compatibleStock.find(item => item.id === replacementId);
                if (!replacement) {
                  alert("Vyber náhradní přístroj.");
                  return;
                }
                onReplace(replacement);
                setShowReplacementPicker(false);
              }}
              style={{ ...primaryButtonStyle, width: "100%" }}
            >
              Potvrdit výměnu
            </button>
          </div>
        </Modal>
      )}

      <h1>
        {getDeviceIcon(device)}{" "}
        {isHydrant ? `Hydrant č. ${getHydrantOrdinal(object, device) || device.number || device.hydrantNumber || "—"}` : (device.serial && device.manufactureYear
          ? `${device.serial}/${device.manufactureYear}`
          : device.serial || device.id)}
      </h1>

      <div
        style={
          cardStyle
        }
      >
        <div
          style={{
            fontSize: 18,
            fontWeight: 800,
            color:
              status === "PO EXPIRACI" || status === "ZJIŠTĚNA ZÁVADA"
                ? "#dc2626"
                : status === "MUSÍ NA ÚDRŽBU" || status === "PO TERMÍNU TLAKOVÉ ZKOUŠKY"
                ? "#d97706"
                : "#15803d",
          }}
        >
          {
            getStatusIcon(
              status
            )
          }{" "}
          {status}
        </div>

        {(status === "MUSÍ NA ÚDRŽBU" || status === "PO TERMÍNU TLAKOVÉ ZKOUŠKY" || status === "PO EXPIRACI") && (() => {
          const activeReasons = Array.isArray(device.activeFaults) ? device.activeFaults : [];
          const lastFaultEntry = [...(device.history || [])].reverse().find((entry) => (entry.faults || []).length || entry.note?.trim());
          const faultReasons = activeReasons.map((fault) => typeof fault === "string" ? fault : fault.label || fault.name || fault.title || fault.description || fault.code || "Zjištěná závada");
          let reasons = [];

          if (status === "PO EXPIRACI") {
            reasons = [`Životnost přístroje skončila v roce ${device.lifeEndYear}.`];
          } else if (status === "PO TERMÍNU TLAKOVÉ ZKOUŠKY") {
            reasons = [device.pressureTestValidUntil
              ? `Platnost tlakové zkoušky skončila ${formatDate(device.pressureTestValidUntil)}.`
              : `Termín tlakové zkoušky připadl na rok ${device.nextPeriodicYear}.`];
          } else {
            reasons = faultReasons;
            if (!reasons.length && lastFaultEntry?.faults?.length) {
              lastFaultEntry.faults.forEach((fault) => reasons.push(typeof fault === "string" ? fault : fault.label || fault.name || fault.title || fault.description || fault.code || "Zjištěná závada"));
            }
          }

          const reasonTitle = status === "PO EXPIRACI"
            ? "Důvod expirace"
            : status === "PO TERMÍNU TLAKOVÉ ZKOUŠKY"
              ? "Důvod tlakové zkoušky"
              : "Důvod údržby";

          return (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412" }}>
              <b style={{ display: "block", marginBottom: 6 }}>⚠️ {reasonTitle}</b>
              {reasons.length === 1 && status !== "MUSÍ NA ÚDRŽBU" ? (
                <div>{reasons[0]}</div>
              ) : reasons.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {reasons.map((reason, index) => <li key={index}>{reason}</li>)}
                </ul>
              ) : lastFaultEntry?.note ? (
                <div>{lastFaultEntry.note}</div>
              ) : (
                <div>Důvod není u tohoto přístroje zatím podrobně zaznamenán. Zkontroluj poslední záznam kontroly v historii.</div>
              )}
              {status === "MUSÍ NA ÚDRŽBU" && lastFaultEntry?.date && <div style={{ marginTop: 7, fontSize: 12, color: "#a16207" }}>Záznam ze dne {formatDate(lastFaultEntry.date)}</div>}
            </div>
          );
        })()}

        <div
          style={{
            marginTop: 12,
          }}
        >
          Objekt:{" "}
          <b>
            {
              object.name
            }
          </b>
        </div>

        <div>
          Umístění:{" "}
          <b>
            {
              device.location ||
              "—"
            }
          </b>
        </div>

        {!isHydrant && (
          <>
            <div>
              Výrobce:{" "}
              <b>
                {
                  device.manufacturer ||
                  "—"
                }
              </b>
            </div>

            <div>
              Výrobní číslo / rok výroby: <b>{getDeviceIdentifier(device)}</b>
            </div>

            <div>
              Poslední kontrola:{" "}
              <b>{formatDate(device.lastCheck)}</b>
            </div>

            <div>
              Další kontrola:{" "}
              <b>{formatDate(device.nextCheck)}</b>
            </div>

            <div>Poslední tlaková zkouška: <b>{formatDate(device.pressureTestDate || (device.lastPeriodicYear ? `${device.lastPeriodicYear}-01-01` : ""))}</b></div>
            <div>Příští tlaková zkouška: <b>{formatDate(device.pressureTestValidUntil || (device.nextPeriodicYear ? `${device.nextPeriodicYear}-01-01` : ""))}</b></div>

            <div>
              Konec životnosti:{" "}
              <b>
                {
                  device.lifeEndYear ||
                  "—"
                }
              </b>
            </div>
          </>
        )}
        {isHydrant && <>
          <div>Typ hydrantu: <b>{device.hydrantType || "Neuveden"}</b></div>
          <div>Číslo hydrantu: <b>{getHydrantOrdinal(object, device) || device.number || device.hydrantNumber || "—"}</b></div>
          {device.note?.trim() && <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: "#f8fafc", color: "#475569" }}>📝 <b>Poznámka:</b> {device.note}</div>}
          <div>Poslední tlaková zkouška hadice: <b>{formatDate(device.pressureTestDate)}</b></div>
          <div>Příští tlaková zkouška hadice: <b>{formatDate(device.pressureTestValidUntil)}</b></div>
        </>}
      </div>

      {!isHydrant && <div style={{ ...cardStyle, padding: 18, marginTop: 12 }}>
        <b style={{ fontSize: 18 }}>QR identifikace</b>
        <div style={{ display: "grid", justifyItems: "center", gap: 8, paddingTop: 14 }}>
          <QRCodeSVG value={getQrUrl(device.id)} size={176} includeMargin />
          <b style={{ fontSize: 14 }}>QR kód přístroje</b>
          <span style={{ ...smallStyle, textAlign: "center" }}>
            Naskenováním otevřeš přímo evidenční kartu tohoto přístroje.
          </span>
          <span style={{ ...smallStyle, textAlign: "center" }}>Interní ID: {device.id}</span>
          <div style={{ width: "100%", borderTop: "1px solid #e5e7eb", paddingTop: 12, marginTop: 6 }}>
            <b style={{ fontSize: 14 }}>Vlastní QR kód</b>
            {device.assignedQrCode ? (
              <>
                <div style={{ ...smallStyle, overflowWrap: "anywhere", textAlign: "center", marginTop: 6 }}>{device.assignedQrCode}</div>
                <div style={{ display: "flex", gap: 8, width: "100%", marginTop: 8 }}>
                  <button onClick={() => onAssignQr(device.id)} style={{ ...secondaryButtonStyle, flex: 1, margin: 0 }}>Změnit QR</button>
                  <button onClick={() => onRemoveQr(device.id)} style={{ ...secondaryButtonStyle, flex: 1, margin: 0, color: "#b91c1c" }}>Odebrat</button>
                </div>
              </>
            ) : (
              <button onClick={() => onAssignQr(device.id)} style={{ ...secondaryButtonStyle, width: "100%", margin: "8px 0 0" }}>＋ Přiřadit vlastní QR kód</button>
            )}
          </div>
        </div>
      </div>}

      {showActions && <div style={{ ...cardStyle, padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <b style={{ fontSize: 20 }}>Akce</b>
          <span style={{ fontSize: 10, letterSpacing: ".07em", color: "#64748b", fontWeight: 800 }}>ÚKONY S PŘÍSTROJEM</span>
        </div>

        <div style={{ display: "grid", gap: 9 }}>
          {isHydrant && (device.activeFaults?.length > 0 || status === "ZJIŠTĚNA ZÁVADA") && (
            <button onClick={onResolveHydrantFault} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 58, margin: 0, borderRadius: 13, color: "#15803d", background: "#f0fdf4", border: "1px solid #bbf7d0" }}>
              ✓ Zaznamenat odstranění závady
            </button>
          )}
          <button onClick={onInspect} style={{ ...primaryButtonStyle, width: "100%", minHeight: 66, margin: 0, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "11px 15px", textAlign: "left" }}>
            <span style={{ width: 42, height: 42, flex: "0 0 42px", borderRadius: 12, display: "grid", placeItems: "center", background: "rgba(255,255,255,.13)" }}><UiIcon name="inspection" size={23} /></span>
            <span style={{ display: "grid", gap: 3, flex: 1 }}><span style={{ fontSize: 16, fontWeight: 750 }}>Provést kontrolu</span><span style={{ fontSize: 12, opacity: .78, fontWeight: 450 }}>Zapsat výsledek a stav přístroje</span></span>
            <span style={{ fontSize: 20, opacity: .7 }}>›</span>
          </button>

          {!isHydrant && <>
            <div style={{ margin: "8px 2px 1px", color: "#64748b", fontSize: 11, fontWeight: 800, letterSpacing: ".07em" }}>EVIDENCE A SERVIS</div>
            <button onClick={() => onEditPressureTest()} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 60, margin: 0, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "9px 13px", textAlign: "left" }}>
              <span style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: 11, background: "#eff6ff", color: "#2563eb", display: "grid", placeItems: "center" }}><UiIcon name="pressure" size={22} /></span>
              <span style={{ flex: 1, display: "grid", gap: 2 }}><span style={{ fontSize: 15, fontWeight: 700 }}>Tlaková zkouška</span><span style={{ fontSize: 12, color: "#64748b", fontWeight: 450 }}>Upravit datum a platnost zkoušky</span></span><span style={{ color: "#94a3b8", fontSize: 20 }}>›</span>
            </button>
            <button onClick={() => onOrderStatusChange(device.id, device.orderStatus === "TO_ORDER" ? "NONE" : "TO_ORDER")} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 60, margin: 0, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "9px 13px", textAlign: "left", color: device.orderStatus === "TO_ORDER" ? "#15803d" : "#2563eb", background: device.orderStatus === "TO_ORDER" ? "#f0fdf4" : "#eff6ff", border: device.orderStatus === "TO_ORDER" ? "1px solid #bbf7d0" : "1px solid #bfdbfe" }}>
              <span style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: 11, background: device.orderStatus === "TO_ORDER" ? "#dcfce7" : "#dbeafe", display: "grid", placeItems: "center" }}><UiIcon name="package" size={22} /></span>
              <span style={{ flex: 1, display: "grid", gap: 2 }}><span style={{ fontSize: 15, fontWeight: 700 }}>{device.orderStatus === "TO_ORDER" ? "Odebrat z objednávek" : "Přidat do objednávek"}</span><span style={{ fontSize: 12, opacity: .78, fontWeight: 450 }}>{device.orderStatus === "TO_ORDER" ? "Přístroj je označený k objednání" : "Zařadit přístroj do seznamu objednávek"}</span></span><span style={{ fontSize: 20, opacity: .65 }}>›</span>
            </button>

            <div style={{ margin: "8px 2px 1px", color: "#64748b", fontSize: 11, fontWeight: 800, letterSpacing: ".07em" }}>PŘESUN A VÝMĚNA</div>
            <button onClick={onMoveToStock} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 60, margin: 0, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "9px 13px", textAlign: "left" }}>
              <span style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: 11, background: "#f1f5f9", color: "#475569", display: "grid", placeItems: "center" }}><UiIcon name="package" size={22} /></span>
              <span style={{ flex: 1, display: "grid", gap: 2 }}><span style={{ fontSize: 15, fontWeight: 700 }}>Dát na sklad</span><span style={{ fontSize: 12, color: "#64748b", fontWeight: 450 }}>Přesunout přístroj z objektu do skladu</span></span><span style={{ color: "#94a3b8", fontSize: 20 }}>›</span>
            </button>
            <button onClick={onMaintenance} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 60, margin: 0, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "9px 13px", textAlign: "left" }}>
              <span style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: 11, background: "#fff7ed", color: "#c2410c", display: "grid", placeItems: "center" }}><UiIcon name="wrench" size={22} /></span>
              <span style={{ flex: 1, display: "grid", gap: 2 }}><span style={{ fontSize: 15, fontWeight: 700 }}>Poslat na údržbu</span><span style={{ fontSize: 12, color: "#64748b", fontWeight: 450 }}>Evidovat opravu a původní umístění</span></span><span style={{ color: "#94a3b8", fontSize: 20 }}>›</span>
            </button>
            <button onClick={() => {
              if (!compatibleStock.length) { alert("Na skladě není žádný náhradní přístroj stejného typu."); return; }
              setReplacementId(compatibleStock[0].id);
              setShowReplacementPicker(true);
            }} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 64, margin: 0, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "9px 13px", textAlign: "left", color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0" }}>
              <span style={{ width: 42, height: 42, flex: "0 0 42px", borderRadius: 12, background: "#dcfce7", display: "grid", placeItems: "center" }}><UiIcon name="replace" size={23} /></span>
              <span style={{ flex: 1, display: "grid", gap: 2 }}><span style={{ fontSize: 15, fontWeight: 750 }}>Vyměnit za kus ze skladu</span><span style={{ fontSize: 12, color: "#3f7654", fontWeight: 450 }}>Vybrat konkrétní náhradní přístroj</span></span><span style={{ fontSize: 20, opacity: .65 }}>›</span>
            </button>
          </>}

          {!isHydrant && <>
          <div style={{ margin: "8px 2px 1px", color: "#64748b", fontSize: 11, fontWeight: 800, letterSpacing: ".07em" }}>OSTATNÍ</div>
          <button onClick={onRetire} style={{ ...secondaryButtonStyle, width: "100%", minHeight: 58, margin: 0, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 13, padding: "9px 13px", textAlign: "left", color: "#b91c1c", background: "#fff7f7", border: "1px solid #fecaca" }}>
            <span style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: 11, background: "#fee2e2", display: "grid", placeItems: "center" }}><UiIcon name="retire" size={22} /></span>
            <span style={{ flex: 1, display: "grid", gap: 2 }}><span style={{ fontSize: 15, fontWeight: 700 }}>Vyřadit přístroj</span><span style={{ fontSize: 12, color: "#991b1b", fontWeight: 450 }}>Trvalé vyřazení z evidence</span></span><span style={{ color: "#b91c1c", fontSize: 20 }}>›</span>
          </button>
          </>}
        </div>
      </div>}

      <section className="pa-device-history">
        <div className="pa-device-history-heading">
          <div>
            <span className="pa-device-history-eyebrow">EVIDENCE ZAŘÍZENÍ</span>
            <h2>Historie kontrol</h2>
            <p>Kompletní přehled zaznamenaných kontrol a servisních zásahů.</p>
          </div>
          <span className="pa-device-history-count">{(device.history || []).length} záznamů</span>
        </div>

        {!(device.history || []).length ? (
          <div className="pa-device-history-empty">
            <span>📋</span>
            <b>Zatím bez historie</b>
            <p>Po první provedené kontrole se zde zobrazí její výsledek a případné závady.</p>
          </div>
        ) : (
          <div className="pa-device-history-list">
            {[...(device.history || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).map((item, index) => {
              const faults = (item.faults || []).map((fault) => typeof fault === "string" ? fault : fault.label || fault.name || fault.title || fault.description || fault.code || "Zjištěná závada");
              const isFault = item.result === "ZÁVADA" || faults.length > 0;
              const title = item.type || (isHydrant ? "Kontrola hydrantu" : "Kontrola hasicího přístroje");
              return (
                <article className="pa-device-history-item" key={item.id || `${item.date}-${index}`}>
                  <div className="pa-device-history-marker"><span /></div>
                  <div className="pa-device-history-content">
                    <div className="pa-device-history-top">
                      <div>
                        <span className="pa-device-history-date">{formatDate(item.date)}</span>
                        <h3>{title}</h3>
                      </div>
                      <span className={`pa-device-history-result ${isFault ? "is-fault" : "is-good"}`}>{item.result || "ZÁZNAM"}</span>
                    </div>
                    {faults.length > 0 && (
                      <div className="pa-device-history-faults">
                        <b>Zjištěné závady</b>
                        <ul>{faults.map((fault, faultIndex) => <li key={faultIndex}>{fault}</li>)}</ul>
                      </div>
                    )}
                    {item.hoseTestDate && (
                      <div className="pa-device-history-meta">Tlaková zkouška hadice: <b>{formatDate(item.hoseTestDate)}</b>{item.hoseTestValidUntil ? <> · Platnost do <b>{formatDate(item.hoseTestValidUntil)}</b></> : null}</div>
                    )}
                    {item.note && <p className="pa-device-history-note">📝 {item.note}</p>}
                    {item.photo && <img className="pa-device-history-photo" src={item.photo} alt="Fotografie závady" />}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

/* =========================================================
   QR SKENER
========================================================= */

function QRScannerModal({
  onClose,
  onDetected,
  audioContext,
}) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const detectedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const [error, setError] = useState("");
  const [scanStatus, setScanStatus] = useState("Připravuji kameru…");
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let active = true;
    const reader = new BrowserMultiFormatReader();

    if (!videoRef.current) {
      setError("Obraz z kamery se nepodařilo připravit. Zavři skener a otevři ho znovu.");
      return () => { active = false; };
    }

    reader.decodeFromConstraints(
      { video: { facingMode: { ideal: "environment" } } },
      videoRef.current,
      (result, decodeError, controls) => {
        if (controls) controlsRef.current = controls;
        if (result && active && !detectedRef.current) {
          detectedRef.current = true;
          controlsRef.current?.stop();
          setScanStatus("QR kód načten. Otevírám kartu zařízení…");
          try {
            if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate([70, 35, 100]);
            if (audioContext && audioContext.state !== "closed") {
              const playBeep = (frequency, startAt, duration) => {
                const oscillator = audioContext.createOscillator();
                const gain = audioContext.createGain();
                oscillator.type = "sine";
                oscillator.frequency.value = frequency;
                gain.gain.setValueAtTime(0.0001, startAt);
                gain.gain.exponentialRampToValueAtTime(0.16, startAt + 0.015);
                gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
                oscillator.connect(gain);
                gain.connect(audioContext.destination);
                oscillator.start(startAt);
                oscillator.stop(startAt + duration + 0.02);
              };
              if (audioContext.state === "suspended") audioContext.resume();
              const now = audioContext.currentTime;
              playBeep(880, now, 0.12);
              playBeep(1175, now + 0.14, 0.16);
            }
          } catch {
            // Zvuk a vibrace jsou doplňkové; skenování na nich nezávisí.
          }
          onDetectedRef.current(result.getText());
        } else if (active) {
          setScanStatus("Namiř kameru na QR štítek a chvíli ji podrž.");
        }
      }
    ).then((controls) => {
      if (active && controls) {
        controlsRef.current = controls;
        setCameraReady(true);
        setScanStatus("Kamera je připravena. Hledám QR kód…");
      } else {
        controls?.stop();
      }
    }).catch((cameraError) => {
      if (!active) return;
      setError(
        cameraError?.name === "NotAllowedError"
          ? "Přístup ke kameře je zamítnutý. Povol Požárníkovi kameru v nastavení prohlížeče."
          : cameraError?.name === "NotFoundError"
          ? "Telefon nenašel dostupnou kameru."
          : "Kameru se nepodařilo spustit. Zkontroluj oprávnění a zkus to znovu."
      );
    });

    return () => {
      active = false;
      controlsRef.current?.stop();
      try { reader.reset(); } catch { /* bez další akce */ }
    };
  }, []);

  return (
    <div style={{ ...modalOverlayStyle, alignItems: "center", padding: 12, boxSizing: "border-box" }}>
      <style>{`
        @keyframes pozarnikScanLine {
          0% { transform: translateY(0); opacity: .35; }
          50% { opacity: 1; }
          100% { transform: translateY(210px); opacity: .35; }
        }
        .pozarnik-scan-corner { position:absolute;width:34px;height:34px;border-color:#ef4444;border-style:solid; }
        .pozarnik-scan-line { position:absolute;left:8%;right:8%;top:calc(50% - 1px);height:2px;background:linear-gradient(90deg,transparent,#ef4444,transparent);box-shadow:0 0 12px #ef4444;animation:pozarnikScanLine 2.2s ease-in-out infinite alternate;pointer-events:none; }
      `}</style>
      <div style={{ width: "100%", maxWidth: 520, maxHeight: "94vh", overflowY: "auto", background: "#fff", borderRadius: 22, boxShadow: "0 24px 70px rgba(0,0,0,.32)" }}>
        <div style={{ background: "linear-gradient(135deg,#111e32,#1e3555)", color: "white", padding: "18px 20px 20px", borderRadius: "22px 22px 0 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <div style={{ width: 42, height: 42, borderRadius: 13, background: "rgba(255,255,255,.12)", display: "grid", placeItems: "center", fontSize: 22 }}>⌗</div>
              <div>
                <div style={{ fontSize: 18, fontWeight: 850, letterSpacing: ".01em" }}>QR skener</div>
                <div style={{ color: "#cbd5e1", fontSize: 12, marginTop: 3 }}>POŽÁRNÍK · EVIDENCE ZAŘÍZENÍ</div>
              </div>
            </div>
            <button onClick={onClose} aria-label="Zavřít skener" style={{ width: 40, height: 40, border: "1px solid rgba(255,255,255,.18)", borderRadius: 12, background: "rgba(255,255,255,.1)", color: "white", fontSize: 21 }}>×</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 18, fontSize: 12, color: "#e2e8f0" }}>
            <span style={{ width: 8, height: 8, borderRadius: 99, background: error ? "#f87171" : cameraReady ? "#4ade80" : "#fbbf24", boxShadow: "0 0 0 4px rgba(255,255,255,.08)" }} />
            {error ? "Kamera není dostupná" : cameraReady ? "KAMERA PŘIPRAVENA" : "PŘIPOJOVÁNÍ KE KAMEŘE"}
          </div>
        </div>

        <div style={{ padding: 18 }}>
          <div style={{ textAlign: "center", marginBottom: 14 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#111827" }}>Naskenuj QR štítek zařízení</div>
            <div style={{ fontSize: 13, color: "#64748b", marginTop: 5 }}>Drž telefon přibližně 10–20 cm od štítku.</div>
          </div>

          <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 3", maxHeight: "48vh", background: "#0b1220", borderRadius: 18, overflow: "hidden" }}>
            <video ref={videoRef} autoPlay muted playsInline style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
            {!error && <>
              <div style={{ position: "absolute", inset: "13%", borderRadius: 16, boxShadow: "0 0 0 999px rgba(5,12,24,.42)", pointerEvents: "none" }} />
              <span className="pozarnik-scan-corner" style={{ top: "13%", left: "13%", borderWidth: "3px 0 0 3px", borderRadius: "12px 0 0 0" }} />
              <span className="pozarnik-scan-corner" style={{ top: "13%", right: "13%", borderWidth: "3px 3px 0 0", borderRadius: "0 12px 0 0" }} />
              <span className="pozarnik-scan-corner" style={{ bottom: "13%", left: "13%", borderWidth: "0 0 3px 3px", borderRadius: "0 0 0 12px" }} />
              <span className="pozarnik-scan-corner" style={{ bottom: "13%", right: "13%", borderWidth: "0 3px 3px 0", borderRadius: "0 0 12px 0" }} />
              {cameraReady && <div className="pozarnik-scan-line" />}
            </>}
            {error && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 24, textAlign: "center", color: "white" }}><div><div style={{ fontSize: 34, marginBottom: 10 }}>📷</div><b>Kameru nelze spustit</b><div style={{ fontSize: 13, lineHeight: 1.5, color: "#cbd5e1", marginTop: 8 }}>{error}</div></div></div>}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 9, padding: "15px 4px 12px", color: error ? "#b91c1c" : "#334155", fontSize: 13, fontWeight: 700, textAlign: "center" }}>
            <span style={{ fontSize: 17 }}>{error ? "⚠️" : cameraReady ? "◎" : "◌"}</span>
            {error ? "Zkontroluj oprávnění kamery" : scanStatus}
          </div>
          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 13, padding: "11px 13px", display: "flex", gap: 10, alignItems: "flex-start" }}>
            <span style={{ fontSize: 17 }}>💡</span>
            <div style={{ fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>Po načtení se automaticky otevře karta zařízení v evidenci. Při úspěšném skenování telefon krátce zavibruje a pípne (pokud to zařízení podporuje).</div>
          </div>
          <button onClick={onClose} style={{ ...secondaryButtonStyle, marginTop: 14, minHeight: 46 }}>Zavřít skener</button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   QR VÝSLEDEK
========================================================= */

function QrDeviceResultModal({
  data,
  objects,
  onClose,
  onOpenObjectDevice,
  onStockMaintenance,
  onStockReturn,
  onStockRetire,
  onMaintenanceReturn,
  onMaintenanceStock,
  onMaintenanceRetire,
  onRetiredStock,
  onRetiredObject,
  onRetiredDelete,
}) {
  const {
    source,
    device,
  } = data;

  const [targetObject, setTargetObject] =
    useState("");

  const [location, setLocation] =
    useState(
      device.originalLocation ||
        device.location ||
        ""
    );

  function returnToObject() {
    if (!targetObject) {
      alert(
        "Vyber objekt."
      );
      return;
    }

    if (
      source ===
      "stock"
    ) {
      onStockReturn(
        device,
        targetObject,
        location
      );
    }

    if (
      source ===
      "maintenance"
    ) {
      onMaintenanceReturn(
        device,
        targetObject,
        location
      );
    }

    onClose();
  }

  return (
    <Modal>
      <ModalHeader
        title="🧯 Hasicí přístroj"
        subtitle={
          device.id
        }
        onClose={
          onClose
        }
      />

      <div
        style={
          cardInnerStyle
        }
      >
        <div
          style={{
            fontSize: 24,
            fontWeight: 800,
          }}
        >
          {
            getDeviceIcon(
              device
            )
          }{" "}
          {
            getDeviceIdentifier(device)
          }
        </div>

        <div
          style={{
            marginTop: 8,
          }}
        >
          {
            getTypeName(
              device.type
            )
          }
        </div>

        {device.serial && (
          <div
            style={
              smallStyle
            }
          >
            Výrobní číslo / rok výroby: {getDeviceIdentifier(device)}
          </div>
        )}

        {device.location && (
          <div
            style={
              smallStyle
            }
          >
            Umístění:{" "}
            {
              device.location
            }
          </div>
        )}

        <div
          style={{
            marginTop: 8,
            fontWeight: 700,
          }}
        >
          {source ===
          "stock"
            ? "📦 NA SKLADĚ"
            : source ===
              "maintenance"
            ? "🔧 NA ÚDRŽBĚ"
            : "🗄️ VYŘAZENÝ"}
        </div>
      </div>

      {source ===
        "stock" && (
        <>
          <button
            onClick={() =>
              onStockMaintenance(
                device
              ) ||
              onClose()
            }
            style={
              primaryButtonStyle
            }
          >
            🔧 Poslat na údržbu
          </button>

          <div
            style={{
              ...cardInnerStyle,
              marginTop: 12,
            }}
          >
            <b>
              🏢 Vrátit do objektu
            </b>

            <select
              value={
                targetObject
              }
              onChange={(e) =>
                setTargetObject(
                  e.target.value
                )
              }
              style={{
                ...inputStyle,
                marginTop: 8,
                marginBottom: 8,
              }}
            >
              <option value="">
                Vyber objekt
              </option>

              {objects.map(
                (object) => (
                  <option
                    key={
                      object.id
                    }
                    value={
                      object.id
                    }
                  >
                    {
                      object.name
                    }
                  </option>
                )
              )}
            </select>

            <input
              value={
                location
              }
              onChange={(e) =>
                setLocation(
                  e.target.value
                )
              }
              placeholder="Umístění"
              style={
                inputStyle
              }
            />

            <button
              onClick={
                returnToObject
              }
              style={
                secondaryButtonStyle
              }
            >
              🏢 Vrátit do objektu
            </button>
          </div>

          <button
            onClick={() => {
              onStockRetire(
                device
              );
              onClose();
            }}
            style={{
              ...secondaryButtonStyle,
              marginTop: 10,
              color:
                "#b91c1c",
            }}
          >
            🗄️ Vyřadit
          </button>
        </>
      )}

      {source ===
        "maintenance" && (
        <>
          <button
            onClick={() => {
              onMaintenanceReturn(
                device
              );
              onClose();
            }}
            style={
              primaryButtonStyle
            }
          >
            🏢 Vrátit na původní místo
          </button>

          <div
            style={{
              ...cardInnerStyle,
              marginTop: 12,
            }}
          >
            <b>
              🏢 Vrátit jinam
            </b>

            <select
              value={
                targetObject
              }
              onChange={(e) =>
                setTargetObject(
                  e.target.value
                )
              }
              style={{
                ...inputStyle,
                marginTop: 8,
                marginBottom: 8,
              }}
            >
              <option value="">
                Vyber objekt
              </option>

              {objects.map(
                (object) => (
                  <option
                    key={
                      object.id
                    }
                    value={
                      object.id
                    }
                  >
                    {
                      object.name
                    }
                  </option>
                )
              )}
            </select>

            <input
              value={
                location
              }
              onChange={(e) =>
                setLocation(
                  e.target.value
                )
              }
              placeholder="Umístění"
              style={
                inputStyle
              }
            />

            <button
              onClick={
                returnToObject
              }
              style={
                secondaryButtonStyle
              }
            >
              🏢 Přiřadit
            </button>
          </div>

          <button
            onClick={() => {
              onMaintenanceStock(
                device
              );
              onClose();
            }}
            style={{
              ...secondaryButtonStyle,
              marginTop: 10,
            }}
          >
            📦 Dát na sklad
          </button>

          <button
            onClick={() => {
              onMaintenanceRetire(
                device
              );
              onClose();
            }}
            style={{
              ...secondaryButtonStyle,
              marginTop: 8,
              color:
                "#b91c1c",
            }}
          >
            🗄️ Vyřadit
          </button>
        </>
      )}

      {source ===
        "retired" && (
        <>
          <button
            onClick={() => {
              onRetiredObject(
                device
              );
              onClose();
            }}
            style={
              primaryButtonStyle
            }
          >
            ♻️ Obnovit do objektu
          </button>

          <button
            onClick={() => {
              onRetiredStock(
                device
              );
              onClose();
            }}
            style={{
              ...secondaryButtonStyle,
              marginTop: 10,
            }}
          >
            📦 Vrátit na sklad
          </button>

          <button
            onClick={() => {
              onRetiredDelete(
                device
              );
              onClose();
            }}
            style={{
              ...secondaryButtonStyle,
              marginTop: 8,
              color:
                "#b91c1c",
            }}
          >
            🗑️ Trvale smazat
          </button>
        </>
      )}

      <div
        style={{
          marginTop: 18,
          textAlign:
            "center",
        }}
      >
        {device.type !== "HYDRANT" && <>
          <QRCodeSVG value={getQrUrl(device.id)} size={150} includeMargin />
          <div style={smallStyle}>QR ID: {device.id}</div>
        </>}
      </div>

      {source ===
        "object" && (
        <button
          onClick={
            onOpenObjectDevice
          }
          style={{
            ...primaryButtonStyle,
            width:
              "100%",
            marginTop: 16,
          }}
        >
          📋 Otevřít detail hasičáku
        </button>
      )}
    </Modal>
  );
}

/* =========================================================
   QR ŠTÍTKY
========================================================= */

function QrLabelsScreen({
  objects,
  onBack,
}) {
  const extinguishers =
    [];

  objects.forEach(
    (object) => {
      object.devices
        .filter(
          (device) =>
            device.type !==
            "HYDRANT"
        )
        .forEach(
          (device) => {
            extinguishers.push({
              device,
              object,
            });
          }
        );
    }
  );

  return (
    <>
      <button
        onClick={
          onBack
        }
        style={
          backButtonStyle
        }
      >
        ← Více
      </button>

      <div
        style={{
          display:
            "flex",
          justifyContent:
            "space-between",
          alignItems:
            "center",
          gap: 10,
          marginTop: 14,
        }}
      >
        <h1
          style={{
            margin: 0,
          }}
        >
          🏷️ QR štítky
        </h1>

        <button
          onClick={() =>
            window.print()
          }
          style={
            primaryButtonStyle
          }
        >
          🖨️ Tisk
        </button>
      </div>

      <div
        style={{
          ...cardStyle,
          marginTop: 14,
        }}
      >
        <b>
          QR pouze pro hasičáky
        </b>

        <div
          style={
            mutedStyle
          }
        >
          Každý QR kód je trvale navázaný na ID konkrétního hasičáku.
        </div>
      </div>

      {extinguishers.map(
        ({
          device,
          object,
        }) => (
          <div
            key={
              device.id
            }
            style={{
              ...cardStyle,
              textAlign:
                "center",
            }}
          >
            <QRCodeSVG
              value={getQrUrl(
                device.id
              )}
              size={210}
              includeMargin
            />

            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                marginTop: 6,
              }}
            >
              {
                device.id
              }
            </div>

            <div
              style={
                smallStyle
              }
            >
              {
                getTypeName(
                  device.type
                )
              }
            </div>

            <div
              style={
                smallStyle
              }
            >
              🏢{" "}
              {
                object.name
              }
            </div>

            <div
              style={
                smallStyle
              }
            >
              📍{" "}
              {
                device.location ||
                "—"
              }
            </div>
          </div>
        )
      )}

      {extinguishers.length ===
        0 && (
        <EmptyBox
          icon="🏷️"
          title="Žádné QR štítky"
          text="Nejdřív přidej hasicí přístroj do objektu."
        />
      )}
    </>
  );
}

/* =========================================================
   SKLAD
========================================================= */

function StockScreen({
  stock,
  maintenance,
  retired,
  objects,
  onAdd,
  onReturn,
  onStockMaintenance,
  onRetire,
  onMaintenanceToObject,
  onMaintenanceToStock,
  onMaintenanceRetire,
  onRestoreStock,
  onRestoreObject,
  onDelete,
  onOpenDevice,
}) {
  const [tab, setTab] =
    useState("stock");

  const [selectedObject, setSelectedObject] =
    useState("");

  const [location, setLocation] =
    useState("");

  const [openStockActionsId, setOpenStockActionsId] =
    useState(null);

  const [stockReturnItemId, setStockReturnItemId] =
    useState(null);

  return (
    <>
      <div
        style={{
          display:
            "flex",
          justifyContent:
            "space-between",
          alignItems:
            "center",
          marginBottom: 16,
        }}
      >
        <h1
          style={{
            margin: 0,
          }}
        >
          📦 Sklad
        </h1>

        <button
          onClick={
            onAdd
          }
          style={
            primaryButtonStyle
          }
        >
          + Hasičák
        </button>
      </div>

      <div
        style={{
          display:
            "flex",
          gap: 8,
          overflowX:
            "auto",
          marginBottom: 16,
        }}
      >
        <FilterButton
          active={
            tab ===
            "stock"
          }
          onClick={() =>
            setTab("stock")
          }
        >
          📦 Sklad (
          {
            stock.length
          }
          )
        </FilterButton>

        <FilterButton
          active={
            tab ===
            "maintenance"
          }
          onClick={() =>
            setTab(
              "maintenance"
            )
          }
        >
          🔧 Údržba (
          {
            maintenance.length
          }
          )
        </FilterButton>

        <FilterButton
          active={
            tab ===
            "retired"
          }
          onClick={() =>
            setTab(
              "retired"
            )
          }
        >
          🗄️ Vyřazené (
          {
            retired.length
          }
          )
        </FilterButton>
      </div>

      {tab ===
        "stock" && (
        <>
          <div
            style={
              cardStyle
            }
          >
            <b>
              📦 Celkem na skladě
            </b>

            <div
              style={{
                fontSize: 34,
                fontWeight: 800,
                marginTop: 6,
              }}
            >
              {
                stock.length
              }
            </div>

            <div
              style={
                mutedStyle
              }
            >
              pouze hasicí přístroje
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 8,
                marginTop: 12,
              }}
            >
              {[["🧯", "Práškové", "PRASKOVY"], ["❄️", "CO₂", "CO2"], ["💧", "Vodní", "VODNI"]].map(([icon, label, type]) => (
                <div key={type} style={miniStatStyle}>
                  <div>{icon}</div>
                  <b>{stock.filter((item) => item.type === type).length}</b>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>

          {stock.map((item) => {
            const actionsOpen = openStockActionsId === item.id;
            const returnOpen = stockReturnItemId === item.id;
            return (
              <div key={item.id} style={{ ...cardStyle, padding: 16 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <button onClick={() => onOpenDevice?.(item, "stock")} style={{ display: "flex", alignItems: "center", gap: 9, padding: 0, border: 0, background: "transparent", color: "#172033", fontSize: 19, fontWeight: 800, cursor: "pointer", textAlign: "left" }}><span>{getDeviceIcon(item)}</span><span>{getDeviceIdentifier(item)}</span><span style={{ color: "#94a3b8" }}>›</span></button>
                    <div style={{ ...smallStyle, marginTop: 5 }}>{getTypeName(item.type)}</div>
                    <div style={{ ...mutedStyle, marginTop: 3 }}>Evidováno na skladě</div>
                  </div>
                  <span style={{ flex: "0 0 auto", padding: "5px 9px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", fontSize: 11, fontWeight: 800 }}>SKLAD</span>
                </div>

                <button
                  onClick={() => {
                    setOpenStockActionsId(actionsOpen ? null : item.id);
                    if (actionsOpen) setStockReturnItemId(null);
                  }}
                  style={{ ...secondaryButtonStyle, width: "100%", marginTop: 14, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 13px", color: "#334155", background: "#f8fafc" }}
                >
                  <span>⚙️ Další akce</span>
                  <span style={{ fontSize: 18 }}>{actionsOpen ? "⌃" : "⌄"}</span>
                </button>

                {actionsOpen && (
                  <div style={{ marginTop: 10, padding: 11, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                    <button
                      onClick={() => {
                        onStockMaintenance(item);
                        setOpenStockActionsId(null);
                        setStockReturnItemId(null);
                      }}
                      style={{ ...secondaryButtonStyle, width: "100%", margin: 0, minHeight: 43, color: "#2563eb" }}
                    >
                      🔧 Poslat na údržbu
                    </button>

                    <button
                      onClick={() => setStockReturnItemId(returnOpen ? null : item.id)}
                      style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#2563eb" }}
                    >
                      🏢 Vrátit do objektu {returnOpen ? "⌃" : "⌄"}
                    </button>

                    {returnOpen && (
                      <div style={{ marginTop: 9, padding: 10, borderRadius: 10, background: "#fff", border: "1px solid #e2e8f0" }}>
                        <div style={{ ...smallStyle, fontWeight: 700, marginBottom: 7 }}>Vyber cílový objekt a umístění</div>
                        <select
                          value={selectedObject}
                          onChange={(event) => setSelectedObject(event.target.value)}
                          style={{ ...inputStyle, width: "100%", marginBottom: 8 }}
                        >
                          <option value="">Vyber objekt</option>
                          {objects.map((object) => (
                            <option key={object.id} value={object.id}>{object.name}</option>
                          ))}
                        </select>
                        <input
                          value={location}
                          onChange={(event) => setLocation(event.target.value)}
                          placeholder="Umístění – např. 2. patro"
                          style={{ ...inputStyle, width: "100%", marginBottom: 8 }}
                        />
                        <button
                          onClick={() => {
                            if (!selectedObject) {
                              alert("Vyber objekt.");
                              return;
                            }
                            onReturn(item, selectedObject, location || item.originalLocation);
                            setSelectedObject("");
                            setLocation("");
                            setStockReturnItemId(null);
                            setOpenStockActionsId(null);
                          }}
                          style={{ ...primaryButtonStyle, width: "100%", minHeight: 43 }}
                        >
                          Potvrdit vrácení
                        </button>
                      </div>
                    )}

                    <button
                      onClick={() => {
                        onRetire(item);
                        setOpenStockActionsId(null);
                        setStockReturnItemId(null);
                      }}
                      style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#b91c1c", background: "#fff7f7", border: "1px solid #fecaca" }}
                    >
                      🗄️ Vyřadit přístroj
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {stock.length ===
            0 && (
            <EmptyBox
              icon="📦"
              title="Sklad je prázdný"
              text="Zatím zde nejsou žádné hasicí přístroje."
            />
          )}
        </>
      )}

      {tab ===
        "maintenance" && (
        <MaintenanceTab
          maintenance={
            maintenance
          }
          objects={
            objects
          }
          onReturn={
            onMaintenanceToObject
          }
          onToStock={
            onMaintenanceToStock
          }
          onRetire={
            onMaintenanceRetire
          }
          onOpenDevice={onOpenDevice}
        />
      )}

      {tab ===
        "retired" && (
        <RetiredTab
          retired={
            retired
          }
          onRestoreStock={
            onRestoreStock
          }
          onRestoreObject={
            onRestoreObject
          }
          onDelete={
            onDelete
          }
          onOpenDevice={onOpenDevice}
        />
      )}
    </>
  );
}

/* =========================================================
   ÚDRŽBA
========================================================= */

function MaintenanceTab({
  maintenance,
  objects,
  onReturn,
  onToStock,
  onRetire,
  onOpenDevice,
}) {
  const [selectedObject, setSelectedObject] = useState("");
  const [location, setLocation] = useState("");
  const [openActionsId, setOpenActionsId] = useState(null);
  const [openAssignId, setOpenAssignId] = useState(null);

  return (
    <>
      <div style={cardStyle}>
        <b>🔧 Hasičáky na údržbě</b>
        <div style={{ fontSize: 34, fontWeight: 800, marginTop: 6 }}>{maintenance.length}</div>
        <div style={mutedStyle}>přesný počet kusů</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
          {[[ "🧯", "Práškové", "PRASKOVY" ], [ "❄️", "CO₂", "CO2" ], [ "💧", "Vodní", "VODNI" ]].map(([icon, label, type]) => (
            <div key={type} style={miniStatStyle}><div>{icon}</div><b>{maintenance.filter((item) => item.type === type).length}</b><span>{label}</span></div>
          ))}
        </div>
      </div>

      {maintenance.map((item) => {
        const actionsOpen = openActionsId === item.id;
        const assignOpen = openAssignId === item.id;
        return (
          <div key={item.id} style={{ ...cardStyle, padding: 16 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <button onClick={() => onOpenDevice?.(item, "maintenance")} style={{ display: "flex", alignItems: "center", gap: 9, padding: 0, border: 0, background: "transparent", color: "#172033", fontSize: 19, fontWeight: 800, cursor: "pointer", textAlign: "left" }}><span>🔧</span><span>{getDeviceIdentifier(item)}</span><span style={{ color: "#94a3b8" }}>›</span></button>
                <div style={{ ...smallStyle, marginTop: 5 }}>{getTypeName(item.type)}</div>
                <div style={{ ...mutedStyle, marginTop: 7 }}>Původní objekt: {item.originalObjectName || "—"}</div>
                <div style={mutedStyle}>Původní umístění: {item.originalLocation || "—"}</div>
                <div style={{ ...smallStyle, marginTop: 7, fontWeight: 700 }}>Důvod: {item.maintenanceReason || "Údržba"}</div>
                <div style={mutedStyle}>Na údržbě od: {formatDate(item.maintenanceSince)}</div>
              </div>
              <span style={{ flex: "0 0 auto", padding: "5px 9px", borderRadius: 999, background: "#fff7ed", color: "#c2410c", fontSize: 11, fontWeight: 800 }}>ÚDRŽBA</span>
            </div>

            <button onClick={() => { setOpenActionsId(actionsOpen ? null : item.id); if (actionsOpen) setOpenAssignId(null); }}
              style={{ ...secondaryButtonStyle, width: "100%", marginTop: 14, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 13px", color: "#334155", background: "#f8fafc" }}>
              <span>⚙️ Další akce</span><span style={{ fontSize: 18 }}>{actionsOpen ? "⌃" : "⌄"}</span>
            </button>

            {actionsOpen && (
              <div style={{ marginTop: 10, padding: 11, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <button onClick={() => { onReturn(item); setOpenActionsId(null); setOpenAssignId(null); }}
                  style={{ ...secondaryButtonStyle, width: "100%", margin: 0, minHeight: 43, color: "#2563eb" }}>
                  🏢 Vrátit na původní místo
                </button>
                <button onClick={() => setOpenAssignId(assignOpen ? null : item.id)}
                  style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#2563eb" }}>
                  🏢 Vrátit do jiného objektu {assignOpen ? "⌃" : "⌄"}
                </button>

                {assignOpen && (
                  <div style={{ marginTop: 9, padding: 10, borderRadius: 10, background: "#fff", border: "1px solid #e2e8f0" }}>
                    <div style={{ ...smallStyle, fontWeight: 700, marginBottom: 7 }}>Vyber cílový objekt a umístění</div>
                    <select value={selectedObject} onChange={(event) => setSelectedObject(event.target.value)} style={{ ...inputStyle, width: "100%", marginBottom: 8 }}>
                      <option value="">Vyber objekt</option>
                      {objects.map((object) => <option key={object.id} value={object.id}>{object.name}</option>)}
                    </select>
                    <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Umístění – např. 3. patro" style={{ ...inputStyle, width: "100%", marginBottom: 8 }} />
                    <button onClick={() => {
                      if (!selectedObject) { alert("Vyber objekt."); return; }
                      onReturn(item, selectedObject, location);
                      setSelectedObject(""); setLocation(""); setOpenAssignId(null); setOpenActionsId(null);
                    }} style={{ ...primaryButtonStyle, width: "100%", minHeight: 43 }}>
                      Potvrdit přiřazení
                    </button>
                  </div>
                )}

                <button onClick={() => { onToStock(item); setOpenActionsId(null); setOpenAssignId(null); }}
                  style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#2563eb" }}>
                  📦 Dát na sklad
                </button>
                <button onClick={() => { onRetire(item); setOpenActionsId(null); setOpenAssignId(null); }}
                  style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#b91c1c", background: "#fff7f7", border: "1px solid #fecaca" }}>
                  🗄️ Vyřadit přístroj
                </button>
              </div>
            )}
          </div>
        );
      })}

      {maintenance.length === 0 && <EmptyBox icon="🔧" title="Údržba je prázdná" text="Aktuálně není žádný hasicí přístroj na údržbě." />}
    </>
  );
}

/* =========================================================
   VYŘAZENÉ
========================================================= */

function RetiredTab({
  retired,
  onRestoreStock,
  onRestoreObject,
  onDelete,
  onOpenDevice,
}) {
  const [openActionsId, setOpenActionsId] = useState(null);

  return (
    <>
      <div style={cardStyle}>
        <b>🗄️ Vyřazené hasičáky</b>
        <div style={{ fontSize: 34, fontWeight: 800, marginTop: 6 }}>{retired.length}</div>
        <div style={mutedStyle}>přesný počet vyřazených kusů</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
          {[[ "🧯", "Práškové", "PRASKOVY" ], [ "❄️", "CO₂", "CO2" ], [ "💧", "Vodní", "VODNI" ]].map(([icon, label, type]) => (
            <div key={type} style={miniStatStyle}><div>{icon}</div><b>{retired.filter((item) => item.type === type).length}</b><span>{label}</span></div>
          ))}
        </div>
      </div>

      {retired.map((item) => {
        const actionsOpen = openActionsId === item.id;
        return (
          <div key={item.id} style={{ ...cardStyle, padding: 16 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <button onClick={() => onOpenDevice?.(item, "retired")} style={{ display: "flex", alignItems: "center", gap: 9, padding: 0, border: 0, background: "transparent", color: "#172033", fontSize: 19, fontWeight: 800, cursor: "pointer", textAlign: "left" }}><span>🗄️</span><span>{getDeviceIdentifier(item)}</span><span style={{ color: "#94a3b8" }}>›</span></button>
                <div style={{ ...smallStyle, marginTop: 5 }}>{getTypeName(item.type)}</div>
                <div style={{ ...mutedStyle, marginTop: 7 }}>Vyřazeno: {formatDate(item.retiredAt)}</div>
                <div style={mutedStyle}>Vyřazeno z: {item.retiredFrom || "—"}</div>
              </div>
              <span style={{ flex: "0 0 auto", padding: "5px 9px", borderRadius: 999, background: "#f1f5f9", color: "#475569", fontSize: 11, fontWeight: 800 }}>VYŘAZENO</span>
            </div>

            <button onClick={() => setOpenActionsId(actionsOpen ? null : item.id)}
              style={{ ...secondaryButtonStyle, width: "100%", marginTop: 14, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 13px", color: "#334155", background: "#f8fafc" }}>
              <span>⚙️ Další akce</span><span style={{ fontSize: 18 }}>{actionsOpen ? "⌃" : "⌄"}</span>
            </button>

            {actionsOpen && (
              <div style={{ marginTop: 10, padding: 11, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <button onClick={() => { onRestoreObject(item); setOpenActionsId(null); }}
                  style={{ ...secondaryButtonStyle, width: "100%", margin: 0, minHeight: 43, color: "#2563eb" }}>
                  ♻️ Obnovit do objektu
                </button>
                <button onClick={() => { onRestoreStock(item); setOpenActionsId(null); }}
                  style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#2563eb" }}>
                  📦 Vrátit na sklad
                </button>
                <button onClick={() => { onDelete(item); setOpenActionsId(null); }}
                  style={{ ...secondaryButtonStyle, width: "100%", marginTop: 8, minHeight: 43, color: "#b91c1c", background: "#fff7f7", border: "1px solid #fecaca" }}>
                  🗑️ Trvale smazat
                </button>
              </div>
            )}
          </div>
        );
      })}

      {retired.length === 0 && <EmptyBox icon="🗄️" title="Nic není vyřazené" text="Historie vyřazených zařízení je prázdná." />}
    </>
  );
}

/* =========================================================
   VÍCE
========================================================= */

function MoreScreen({
  objects,
  stock,
  maintenance,
  retired,
  totalExtinguishers,
  totalHydrants,
  activeFaults,
  activityLogs = [],
  organizationInfo = {},
  onSaveOrganizationInfo,
  onQrLabels,
  onBackup,
  onRestore,
}) {
  const [showStatistics, setShowStatistics] = useState(false);
  const [showHistoryPage, setShowHistoryPage] = useState(false);
  const [historyWorker, setHistoryWorker] = useState("Všichni pracovníci");
  const [historyObject, setHistoryObject] = useState("Všechny objekty");
  const [historyType, setHistoryType] = useState("Všechny události");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [expandedActivity, setExpandedActivity] = useState(null);
  const [restoreError, setRestoreError] = useState("");
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [companyForm, setCompanyForm] = useState({ companyName: "", ico: "", dic: "", address: "", phone: "", email: "", website: "" });
  const [companySaving, setCompanySaving] = useState(false);
  const [companyMessage, setCompanyMessage] = useState("");
  useEffect(() => { setCompanyForm({ companyName: "", ico: "", dic: "", address: "", phone: "", email: "", website: "", ...organizationInfo }); }, [organizationInfo]);

  const allObjectDevices = objects.flatMap((object) => object.devices || []);
  const allFireExtinguishers = allObjectDevices.filter(
    (device) => device.type !== "HYDRANT"
  );

  const historyWorkers = [...new Set(activityLogs.map((entry) => entry.actor_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, "cs"));
  const historyObjects = [...new Set(activityLogs.map((entry) => entry.details?.object).filter(Boolean))].sort((a, b) => a.localeCompare(b, "cs"));
  const historyCategories = [
    { value: "Všechny události", label: "Všechny události" },
    { value: "kontroly", label: "Kontroly" },
    { value: "údržba", label: "Údržba a výměny" },
    { value: "sklad", label: "Sklad a přesuny" },
    { value: "vyřazení", label: "Vyřazení a obnova" },
    { value: "evidence", label: "Změny evidence" },
  ];
  const filteredActivity = activityLogs.filter((entry) => {
    const date = new Date(entry.created_at);
    const day = Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
    const action = (entry.action || "").toLocaleLowerCase("cs");
    const category = historyType === "Všechny události" ||
      (historyType === "kontroly" && action.includes("kontrol")) ||
      (historyType === "údržba" && (action.includes("údržb") || action.includes("výměn"))) ||
      (historyType === "sklad" && (action.includes("sklad") || action.includes("přesun"))) ||
      (historyType === "vyřazení" && (action.includes("vyřaz") || action.includes("vráceno") || action.includes("obnov"))) ||
      (historyType === "evidence" && (action.includes("přidán") || action.includes("přidáno") || action.includes("upraven")));
    return (!historyWorker || historyWorker === "Všichni pracovníci" || entry.actor_name === historyWorker) &&
      (!historyObject || historyObject === "Všechny objekty" || entry.details?.object === historyObject) &&
      category && (!historyFrom || day >= historyFrom) && (!historyTo || day <= historyTo);
  });
  const countType = (items, type) =>
    items.filter((item) => item.type === type).length;

  const renderTypeBreakdown = (items) => (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        gap: 8,
        marginTop: 10,
      }}
    >
      <div style={{ ...miniStatStyle }}>
        <div>🧯</div>
        <b>{countType(items, "PRASKOVY")}</b>
        <span>Práškové</span>
      </div>
      <div style={{ ...miniStatStyle }}>
        <div>❄️</div>
        <b>{countType(items, "CO2")}</b>
        <span>CO₂</span>
      </div>
      <div style={{ ...miniStatStyle }}>
        <div>💧</div>
        <b>{countType(items, "VODNI")}</b>
        <span>Vodní</span>
      </div>
    </div>
  );

  if (showHistoryPage) {
    return (
      <>
        <button type="button" onClick={() => setShowHistoryPage(false)} style={{ ...backButtonStyle, marginBottom: 14 }}>← Zpět do Více</button>
        <h1>🕘 Historie činnosti</h1>
              <div style={{ ...cardStyle, marginBottom: 14 }}>
        <div style={{ fontSize: 24 }}>🕘</div>
        <b>Historie činnosti</b>
        <div style={smallStyle}>Kdo a kdy provedl kontrolu nebo změnu v evidenci</div>
        {activityLogs.length === 0 ? (
          <div style={{ ...smallStyle, marginTop: 10 }}>Zatím tu nejsou žádné zaznamenané události. Nové kontroly a změny se budou ukládat sem.</div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
              <label style={{ ...smallStyle, display: "grid", gap: 4 }}>Pracovník
                <select value={historyWorker} onChange={(event) => setHistoryWorker(event.target.value)} style={{ ...inputStyle, width: "100%", minWidth: 0 }}>
                  <option>Všichni pracovníci</option>
                  {historyWorkers.map((worker) => <option key={worker}>{worker}</option>)}
                </select>
              </label>
              <label style={{ ...smallStyle, display: "grid", gap: 4 }}>Objekt
                <select value={historyObject} onChange={(event) => setHistoryObject(event.target.value)} style={{ ...inputStyle, width: "100%", minWidth: 0 }}>
                  <option>Všechny objekty</option>
                  {historyObjects.map((object) => <option key={object}>{object}</option>)}
                </select>
              </label>
              <label style={{ ...smallStyle, display: "grid", gap: 4 }}>Typ události
                <select value={historyType} onChange={(event) => setHistoryType(event.target.value)} style={{ ...inputStyle, width: "100%", minWidth: 0 }}>
                  {historyCategories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </label>
              <div style={{ display: "flex", gap: 6, alignItems: "end" }}>
                <label style={{ ...smallStyle, display: "grid", gap: 4, minWidth: 0, flex: 1 }}>Od
                  <input type="date" value={historyFrom} onChange={(event) => setHistoryFrom(event.target.value)} style={{ ...inputStyle, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
                </label>
                <label style={{ ...smallStyle, display: "grid", gap: 4, minWidth: 0, flex: 1 }}>Do
                  <input type="date" value={historyTo} onChange={(event) => setHistoryTo(event.target.value)} style={{ ...inputStyle, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
                </label>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 12 }}>
              <span style={smallStyle}>Zobrazeno {filteredActivity.length} z {activityLogs.length} událostí</span>
              <button type="button" onClick={() => { setHistoryWorker("Všichni pracovníci"); setHistoryObject("Všechny objekty"); setHistoryType("Všechny události"); setHistoryFrom(""); setHistoryTo(""); }} style={{ ...secondaryButtonStyle, padding: "6px 10px", fontSize: 12 }}>Vymazat filtry</button>
            </div>
            <div style={{ marginTop: 6 }}>
              {filteredActivity.length === 0 ? <div style={{ ...smallStyle, padding: "14px 0" }}>Žádné události neodpovídají vybraným filtrům.</div> :
                filteredActivity.slice(0, 100).map((entry) => (
                  <div key={entry.id} style={{ padding: "11px 0", borderTop: "1px solid #e5e7eb" }}>
                    <button type="button" onClick={() => setExpandedActivity((current) => current === entry.id ? null : entry.id)} aria-expanded={expandedActivity === entry.id} style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 8, textAlign: "left", border: 0, padding: 0, background: "transparent", color: "inherit", cursor: "pointer" }}>
                      <span style={{ minWidth: 0 }}>
                        <b style={{ display: "block" }}>{entry.action}</b>
                        <span style={{ fontSize: 14, display: "block", marginTop: 3 }}>{entry.entity_label || "—"}</span>
                        <span style={smallStyle}>{entry.actor_name || "Neznámý pracovník"}{entry.details?.object ? " • " + entry.details.object : ""}</span>
                      </span>
                      <span style={{ ...smallStyle, whiteSpace: "nowrap", textAlign: "right" }}>{new Date(entry.created_at).toLocaleString("cs-CZ")}<br/>{expandedActivity === entry.id ? "▲" : "▼"}</span>
                    </button>
                    {expandedActivity === entry.id && (
                      <div style={{ marginTop: 9, padding: 10, borderRadius: 10, background: "#f8fafc", fontSize: 13 }}>
                        <div><b>Pracovník:</b> {entry.actor_name || "Neznámý"}</div>
                        <div><b>Typ záznamu:</b> {entry.entity_type || "—"}</div>
                        <div><b>Označení:</b> {entry.entity_label || "—"}</div>
                        {Object.entries(entry.details || {}).map(([key, value]) => (
                          <div key={key} style={{ marginTop: 4 }}><b>{{ object: "Objekt", faults: "Závady", note: "Poznámka", reason: "Důvod", source: "Původ", replacement: "Náhradní zařízení", replaced: "Nahrazené zařízení", location: "Umístění", type: "Typ", hoseTestDate: "Datum tlakové zkoušky", address: "Adresa" }[key] || key}:</b> {Array.isArray(value) ? value.join(", ") : typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "—")}</div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </>
        )}
      </div>
      </>
    );
  }

  return (
    <>
      <h1>••• Více</h1>

      <button type="button" onClick={() => setShowHistoryPage(true)} style={{ ...cardStyle, width: "100%", textAlign: "left", cursor: "pointer", marginBottom: 14 }}>
        <div style={{ fontSize: 24 }}>🕘</div>
        <b>Historie činnosti</b>
        <div style={smallStyle}>Samostatný přehled kontrol a změn v evidenci</div>
        <div style={{ color: "#2563eb", fontWeight: 700, marginTop: 8 }}>Otevřít historii →</div>
      </button>

      <button
        onClick={onQrLabels}
        style={{
          ...cardStyle,
          width: "100%",
          textAlign: "left",
          cursor: "pointer",
        }}
      >
        <div style={{ fontSize: 24 }}>🏷️</div>
        <b>QR štítky hasičáků</b>
        <div style={smallStyle}>
          Zobrazit a vytisknout QR kódy pro hasičáky
        </div>
      </button>

      <button
        onClick={onBackup}
        style={{
          ...cardStyle,
          width: "100%",
          textAlign: "left",
          cursor: "pointer",
          marginTop: 10,
        }}
      >
        <div style={{ fontSize: 24 }}>💾</div>
        <b>Stáhnout zálohu evidence</b>
        <div style={smallStyle}>
          Uložit zákazníky, objekty, hasičáky, sklad, údržbu a vyřazená zařízení do souboru JSON
        </div>
      </button>

      <div style={{ ...cardStyle, marginTop: 10 }}>
        <div style={{ fontSize: 24 }}>♻️</div>
        <b>Obnovit evidenci ze zálohy</b>
        <div style={smallStyle}>
          Vyber dříve stažený JSON soubor. Před obnovou se automaticky stáhne záloha současných dat.
        </div>
        <label style={{ ...primaryButtonStyle, display: "block", textAlign: "center", marginTop: 10, cursor: restoreBusy ? "wait" : "pointer", opacity: restoreBusy ? 0.6 : 1 }}>
          {restoreBusy ? "Obnovuji…" : "Vybrat záložní soubor"}
          <input
            type="file"
            accept=".json,application/json"
            disabled={restoreBusy}
            style={{ display: "none" }}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setRestoreBusy(true);
              setRestoreError("");
              try { await onRestore(file); }
              catch (error) { setRestoreError(error.message || "Obnovu se nepodařilo dokončit."); }
              finally { setRestoreBusy(false); }
            }}
          />
        </label>
        {restoreError && <div role="alert" style={{ color: "#dc2626", fontSize: 13, marginTop: 8 }}>{restoreError}</div>}
      </div>

      <button
        onClick={() => setShowStatistics((value) => !value)}
        style={{
          ...cardStyle,
          width: "100%",
          textAlign: "left",
          cursor: "pointer",
          marginTop: 10,
        }}
      >
        <div style={{ fontSize: 24 }}>📊</div>
        <b>Statistiky</b>
        <div style={smallStyle}>
          Objekty, hasičáky, hydranty, závady a rozdělení skladu, údržby a vyřazených.
        </div>
      </button>

      {showStatistics && (
        <div style={{ marginTop: 10 }}>
          <div style={cardStyle}>
            <b>🏢 Celková evidence</b>
            <div style={statsGrid}>
              <Stat icon="🏢" number={objects.length} text="objektů" />
              <Stat icon="🧯" number={totalExtinguishers} text="hasičáků" />
              <Stat icon="🚒" number={totalHydrants} text="hydrantů" />
              <Stat icon="⚠️" number={activeFaults} text="aktivních závad" />
            </div>
          </div>

          <div style={cardStyle}>
            <b>🧯 Hasičáky podle typu v objektech</b>
            {renderTypeBreakdown(allFireExtinguishers)}
          </div>

          <div style={cardStyle}>
            <b>📦 Sklad — {stock.length} ks</b>
            {renderTypeBreakdown(stock)}
          </div>

          <div style={cardStyle}>
            <b>🔧 Údržba — {maintenance.length} ks</b>
            {renderTypeBreakdown(maintenance)}
          </div>

          <div style={cardStyle}>
            <b>🗄️ Vyřazené — {retired.length} ks</b>
            {renderTypeBreakdown(retired)}
          </div>
        </div>
      )}
    </>
  );
}

/* =========================================================
   KONTROLY
========================================================= */

function ControlsScreen({
  objects,
  year,
  setYear,
  octoberObjects,
  setOctoberObjects,
}) {
  const aprilObjects =
    objects.filter(
      (object) =>
        !octoberObjects.includes(
          object.id
        )
    );

  const aprilCompleted =
    aprilObjects.filter(
      (object) =>
        object.devices.length >
          0 &&
        object.devices.every(
          (device) =>
            device.lastCheck &&
            new Date(
              device.lastCheck
            ).getFullYear() ===
              year
        )
    );

  const octoberCompleted =
    objects.filter(
      (object) =>
        octoberObjects.includes(
          object.id
        ) &&
        object.devices.length >
          0 &&
        object.devices.every(
          (device) =>
            device.lastCheck &&
            new Date(
              device.lastCheck
            ).getFullYear() ===
              year
        )
    );

  function toggleOctober(
    id
  ) {
    if (
      octoberObjects.includes(
        id
      )
    ) {
      setOctoberObjects(
        octoberObjects.filter(
          (item) =>
            item !== id
        )
      );

      return;
    }

    if (
      octoberObjects.length >=
      2
    ) {
      alert(
        "V říjnu mohou být vybrané pouze 2 objekty."
      );

      return;
    }

    setOctoberObjects([
      ...octoberObjects,
      id,
    ]);
  }

  return (
    <>
      <div
        style={{
          display:
            "flex",
          alignItems:
            "center",
          justifyContent:
            "space-between",
        }}
      >
        <h1>
          📅 Kontroly
        </h1>

        <div
          style={{
            display:
              "flex",
            gap: 6,
          }}
        >
          <button
            onClick={() =>
              setYear(
                year - 1
              )
            }
            style={
              backButtonStyle
            }
          >
            ◀️
          </button>

          <b
            style={{
              padding:
                "10px 6px",
            }}
          >
            {year}
          </b>

          <button
            onClick={() =>
              setYear(
                year + 1
              )
            }
            style={
              backButtonStyle
            }
          >
            ▶️
          </button>
        </div>
      </div>

      <div
        style={
          cardStyle
        }
      >
        <b>
          🌸 Duben
        </b>

        <div
          style={{
            fontSize: 24,
            fontWeight: 800,
            marginTop: 8,
          }}
        >
          {
            aprilCompleted.length
          }{" "}
          /{" "}
          {
            aprilObjects.length
          }{" "}
          hotovo
        </div>

        <div
          style={
            mutedStyle
          }
        >
          Zbývá{" "}
          {Math.max(
            0,
            aprilObjects.length -
              aprilCompleted.length
          )}{" "}
          objektů
        </div>

        <ProgressBar
          value={
            aprilObjects.length
              ? (aprilCompleted.length /
                  aprilObjects.length) *
                100
              : 0
          }
        />

        {aprilObjects.map(
          (object) => {
            const done =
              aprilCompleted.some(
                (item) =>
                  item.id ===
                  object.id
              );

            return (
              <div
                key={
                  object.id
                }
                style={{
                  padding:
                    "10px 0",
                  borderBottom:
                    "1px solid #eee",
                  display:
                    "flex",
                  justifyContent:
                    "space-between",
                }}
              >
                <span>
                  🏢{" "}
                  {
                    object.name
                  }
                </span>

                <b
                  style={{
                    color:
                      done
                        ? "#15803d"
                        : "#d97706",
                  }}
                >
                  {done
                    ? "HOTOVO"
                    : "ČEKÁ"}
                </b>
              </div>
            );
          }
        )}
      </div>

      <div
        style={
          cardStyle
        }
      >
        <b>
          🍂 Říjen
        </b>

        <div
          style={{
            fontSize: 24,
            fontWeight: 800,
            marginTop: 8,
          }}
        >
          {
            octoberCompleted.length
          }{" "}
          / 2 hotovo
        </div>

        <div
          style={
            mutedStyle
          }
        >
          Vybrané objekty:{" "}
          {
            octoberObjects.length
          }{" "}
          / 2
        </div>

        <ProgressBar
          value={
            (octoberCompleted.length /
              2) *
            100
          }
        />

        <div
          style={{
            marginTop: 12,
            fontWeight: 700,
          }}
        >
          Vyber přesně 2 objekty:
        </div>

        {objects.map(
          (object) => {
            const selected =
              octoberObjects.includes(
                object.id
              );

            return (
              <button
                key={
                  object.id
                }
                onClick={() =>
                  toggleOctober(
                    object.id
                  )
                }
                style={{
                  width:
                    "100%",
                  textAlign:
                    "left",
                  marginTop: 8,
                  padding: 12,
                  borderRadius: 10,
                  border:
                    selected
                      ? "2px solid #111827"
                      : "1px solid #e5e7eb",
                  background:
                    selected
                      ? "#f3f4f6"
                      : "white",
                }}
              >
                {selected
                  ? "✅"
                  : "⬜"}{" "}
                {
                  object.name
                }
              </button>
            );
          }
        )}
      </div>
    </>
  );
}

/* =========================================================
   ZPRÁVY
========================================================= */

function ReportsScreen({ objects, onSaveReport, onPrintReport, onDeleteReport }) {
  const [editing, setEditing] = useState(null);
  const objectReports = [];
  (objects || []).forEach((object) => {
    const saved = Array.isArray(object.objectInspectionReports) ? object.objectInspectionReports : (object.lastObjectInspection ? [object.lastObjectInspection] : []);
    saved.forEach((report) => objectReports.push({ ...report, id: report.id || report.sessionId, object }));
  });
  objectReports.sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));

  return (
    <div className="pa-reports">
      <h1>📄 Zprávy</h1>

      <div className="pa-report-toolbar">
        <div>
          <b>📋 Protokoly objektů</b>
          <div style={{ color: "#687386", fontSize: 13, marginTop: 5 }}>
            Celkem protokolů: {objectReports.length}
          </div>
        </div>


      </div>

      {objectReports.length === 0 ? (
        <div className="pa-report-empty">Zatím nebyl dokončen žádný protokol objektu. Po dokončení kontroly se objeví zde.</div>
      ) : (
        <div className="pa-report-list">
          {objectReports.map((report) => <article className="pa-report-item" key={`${report.object.id}-${report.id}`}>
            <div className="pa-report-date">{report.completedAt ? new Date(report.completedAt).toLocaleDateString("cs-CZ") : "Datum neuvedeno"}</div>
            <h3>📄 {report.object.name}</h3>
            <div><b>Adresa:</b> {report.object.address || "—"}</div>
            <div><b>Zařízení:</b> {report.deviceCount ?? report.results?.length ?? 0}</div>
            {report.comment && <p style={{ whiteSpace: "pre-wrap" }}>{report.comment}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <button type="button" className="pa-report-print" onClick={() => onPrintReport(report.object.id, report)}>📄 Otevřít / tisk PDF</button>
              <button type="button" className="pa-report-print" onClick={() => setEditing({ objectId: report.object.id, reportId: report.id, draft: { comment: report.comment || "", conclusion: report.conclusion || "", documentsPresented: report.documentsPresented || "", waterSupplySource: report.waterSupplySource || "", dryRiser: report.dryRiser || "", externalWaterPoint: report.externalWaterPoint || "", inspectionPeriod: report.inspectionPeriod || "", nextInspection: report.nextInspection || "", results: (report.results || []).map((item) => ({ ...item, faults: Array.isArray(item.faults) ? item.faults.join(", ") : item.faults || "" })) } })}>✏️ Upravit protokol</button>
              <button type="button" className="pa-report-print" style={{ background: "#fff1f2", color: "#b91c1c", borderColor: "#fecaca" }} onClick={() => { if (window.confirm("Opravdu chceš trvale smazat tuto zprávu? Smazání nelze vrátit zpět.")) onDeleteReport(report.object.id, report.id); }}>🗑️ Smazat zprávu</button>
            </div>
          </article>)}
        </div>
      )}
      {editing && <div className="pa-report-editor-backdrop"><div className="pa-report-editor">
        <h2>Upravit protokol</h2>
        <p>Úpravy se ukládají do kopie protokolu. Původní historie jednotlivých zařízení zůstává beze změny.</p>
        <h3>Základní údaje protokolu</h3>
        <label>Předložené podklady</label><textarea value={editing.draft.documentsPresented} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, documentsPresented: e.target.value } }))} placeholder="Např. požárně bezpečnostní řešení, předchozí zpráva…" />
        <label>Zdroj zásobování vodou</label><input value={editing.draft.waterSupplySource} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, waterSupplySource: e.target.value } }))} />
        <label>Suchovod</label><input value={editing.draft.dryRiser} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, dryRiser: e.target.value } }))} />
        <label>Vnější odběrné místo</label><input value={editing.draft.externalWaterPoint} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, externalWaterPoint: e.target.value } }))} />
        <label>Termín provedení kontroly</label><input value={editing.draft.inspectionPeriod} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, inspectionPeriod: e.target.value } }))} placeholder="Např. 10. 12. 2026, 16:15" />
        <label>Termín příští kontroly</label><input value={editing.draft.nextInspection} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, nextInspection: e.target.value } }))} placeholder="Např. 04/2027" />
        <label>Komentář technika</label>
        <textarea value={editing.draft.comment} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, comment: e.target.value } }))} placeholder="Popiš průběh kontroly, stav zařízení, zjištění a doporučení…" />
        <label>Závěr</label>
        <textarea value={editing.draft.conclusion} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, conclusion: e.target.value } }))} placeholder="Závěrečné vyhodnocení kontroly…" />
        <h3>Výsledky jednotlivých zařízení</h3>
        {editing.draft.results.map((item, index) => <div className="pa-report-edit-device" key={item.deviceId || index}>
          <b>{item.identifier || `Zařízení ${index + 1}`} · {item.type || "Zařízení"}</b>
          <label>Označení zařízení</label>
          <input value={item.identifier || ""} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, identifier: e.target.value } : row) } }))} />
          <label>Typ zařízení</label>
          <input value={item.type || ""} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, type: e.target.value } : row) } }))} />
          <label>Umístění</label>
          <input value={item.location || ""} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, location: e.target.value } : row) } }))} />
          <label>Výrobní číslo</label>
          <input value={item.serial || ""} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, serial: e.target.value } : row) } }))} />
          <label>Výsledek</label>
          <select value={item.result || ""} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, result: e.target.value } : row) } }))}>
            <option value="V POŘÁDKU">V pořádku</option><option value="ZÁVADA">Závada</option><option value="VÝSLEDEK CHYBÍ">Výsledek chybí</option>
          </select>
          <label>Zjištěné závady (odděluj čárkou)</label>
          <input value={item.faults} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, faults: e.target.value } : row) } }))} />
          <label>Poznámka</label>
          <textarea value={item.note || ""} onChange={(e) => setEditing((current) => ({ ...current, draft: { ...current.draft, results: current.draft.results.map((row, i) => i === index ? { ...row, note: e.target.value } : row) } }))} />
        </div>)}
        <div className="pa-report-editor-actions">
          <button type="button" onClick={() => setEditing(null)}>Zrušit</button>
          <button type="button" onClick={() => { const updates = { ...editing.draft, results: editing.draft.results.map((item) => ({ ...item, faults: String(item.faults || "").split(",").map((part) => part.trim()).filter(Boolean) })) }; onSaveReport(editing.objectId, editing.reportId, updates); setEditing(null); }}>Uložit změny</button>
        </div>
      </div></div>}

    </div>
  );
}


/* =========================================================
   MODAL – OBJEKT
========================================================= */

function AddObjectModal({
  customers,
  onClose,
  onAddCustomer,
  onSave,
}) {
  const [name, setName] =
    useState("");

  const [address, setAddress] =
    useState("");

  const [workMonth, setWorkMonth] =
    useState("3");

  const [customerId, setCustomerId] =
    useState(
      customers[0]?.id ||
        ""
    );

  const [newCustomer, setNewCustomer] =
    useState("");

  function save() {
    if (!name.trim()) {
      alert(
        "Vyplň název objektu."
      );
      return;
    }

    if (!address.trim()) {
      alert(
        "Vyplň adresu."
      );
      return;
    }

    let finalCustomerId =
      customerId;

    if (
      newCustomer.trim()
    ) {
      finalCustomerId =
        onAddCustomer(
          newCustomer
        );
    }

    onSave({
      name,
      address,
      customerId:
        finalCustomerId,
    });
  }

  return (
    <Modal>
      <ModalHeader
        title="🏢 Přidat objekt"
        subtitle="Nový objekt do evidence"
        onClose={
          onClose
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Název objektu
      </label>

      <input
        value={
          name
        }
        onChange={(e) =>
          setName(
            e.target.value
          )
        }
        placeholder="Např. Panelový dům 135"
        style={
          inputStyle
        }
      />

      <label style={labelStyle}>Měsíc plánované návštěvy</label>
      <select value={workMonth} onChange={(e) => setWorkMonth(e.target.value)} style={inputStyle}>
        <option value="3">Duben</option>
        <option value="9">Říjen – panelové domy</option>
      </select>

      <label
        style={
          labelStyle
        }
      >
        Adresa
      </label>

      <input
        value={
          address
        }
        onChange={(e) =>
          setAddress(
            e.target.value
          )
        }
        placeholder="Např. Bílina, Ulice 135"
        style={
          inputStyle
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Skupina objektů
      </label>

      <select
        value={
          customerId
        }
        onChange={(e) =>
          setCustomerId(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      >
        {customers.map(
          (customer) => (
            <option
              key={
                customer.id
              }
              value={
                customer.id
              }
            >
              {
                customer.name
              }
            </option>
          )
        )}
      </select>

      <div
        style={{
          textAlign:
            "center",
          color:
            "#6b7280",
          marginBottom: 10,
        }}
      >
        nebo vytvoř novou skupinu
      </div>

      <input
        value={
          newCustomer
        }
        onChange={(e) =>
          setNewCustomer(
            e.target.value
          )
        }
        placeholder="Např. SVJ Bílina"
        style={
          inputStyle
        }
      />

      <button
        onClick={
          save
        }
        style={
          primaryButtonStyle
        }
      >
        ✅ Vytvořit objekt
      </button>
    </Modal>
  );
}

/* =========================================================
   MODAL – ZAŘÍZENÍ
========================================================= */

function AddDeviceModal({
  onClose,
  onSave,
}) {
  const [type, setType] =
    useState(
      "PRASKOVY"
    );
  const [hydrantType, setHydrantType] = useState("D25");
  const [customHydrantType, setCustomHydrantType] = useState("");

  const [serial, setSerial] =
    useState("");

  const [number, setNumber] =
    useState("");

  const [manufacturer, setManufacturer] =
    useState("");

  const [manufactureYear, setManufactureYear] =
    useState("");

  const [pressureTestDate, setPressureTestDate] = useState("");
  const [pressureTestValidUntil, setPressureTestValidUntil] = useState("");

  const [floor, setFloor] = useState("Přízemí");
  const [customFloor, setCustomFloor] = useState("");
  const [location, setLocation] =
    useState("");

  const [note, setNote] =
    useState("");

  const isHydrant =
    type ===
    "HYDRANT";

  function save() {
    if (!location.trim()) {
      alert(
        "Vyplň umístění."
      );
      return;
    }

    if (
      !isHydrant &&
      !manufactureYear
    ) {
      alert(
        "Vyplň rok výroby."
      );
      return;
    }

    if (isHydrant && hydrantType === "Jiný typ" && !customHydrantType.trim()) {
      alert("Doplň vlastní typ hydrantu.");
      return;
    }

    if (floor === "JINÉ" && !customFloor.trim()) {
      alert("Doplň označení patra nebo úrovně.");
      return;
    }
    onSave({
      type,
      floor: floor === "JINÉ" ? customFloor.trim() : floor,
      serial,
      number,
      manufacturer,
      manufactureYear,
      pressureTestDate,
      pressureTestValidUntil,
      hydrantType: hydrantType === "Jiný typ" ? customHydrantType.trim() : hydrantType,
      location,
      note,
    });
  }

  return (
    <Modal>
      <ModalHeader
        title="➕ Přidat zařízení"
        subtitle="Hasicí přístroj nebo hydrant"
        onClose={
          onClose
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Typ
      </label>

      <select
        value={
          type
        }
        onChange={(e) =>
          setType(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      >
        <option value="VODNI">
          💧 Vodní
        </option>

        <option value="PRASKOVY">
          🧯 Práškový
        </option>

        <option value="CO2">
          ❄️ CO₂
        </option>

        <option value="HYDRANT">
          🚒 Hydrant
        </option>
      </select>

      {isHydrant ? (
        <>
          <label style={labelStyle}>Typ hydrantu</label>
          <select value={hydrantType} onChange={(e) => setHydrantType(e.target.value)} style={inputStyle}>
            <option value="D25">D25</option>
            <option value="C52">C52</option>
            <option value="Jiný typ">Jiný typ</option>
          </select>
          {hydrantType === "Jiný typ" && <>
            <label style={labelStyle}>Vlastní označení typu</label>
            <input value={customHydrantType} onChange={(e) => setCustomHydrantType(e.target.value)} placeholder="Např. jiné označení hydrantu" style={inputStyle} />
          </>}
          <label
            style={
              labelStyle
            }
          >
            Číslo hydrantu
          </label>

          <input
            value={
              number
            }
            onChange={(e) =>
              setNumber(
                e.target.value
              )
            }
            placeholder="Např. 1"
            style={inputStyle}
          />
          <label style={labelStyle}>Poslední tlaková zkouška hadice</label>
          <input type="date" value={pressureTestDate} onChange={(e) => setPressureTestDate(e.target.value)} style={inputStyle} />
          <label style={labelStyle}>Příští tlaková zkouška hadice</label>
          <input type="date" value={pressureTestValidUntil} onChange={(e) => setPressureTestValidUntil(e.target.value)} style={inputStyle} />
        </>
      ) : (
        <>
          <label
            style={
              labelStyle
            }
          >
            Výrobní číslo
          </label>

          <input
            value={
              serial
            }
            onChange={(e) =>
              setSerial(
                e.target.value
              )
            }
            placeholder="Výrobní číslo"
            style={
              inputStyle
            }
          />

          <label
            style={
              labelStyle
            }
          >
            Výrobce
          </label>

          <input
            value={
              manufacturer
            }
            onChange={(e) =>
              setManufacturer(
                e.target.value
              )
            }
            placeholder="Výrobce"
            style={
              inputStyle
            }
          />

          <label
            style={
              labelStyle
            }
          >
            Datum poslední tlakové zkoušky
          </label>
          <input type="date" value={pressureTestDate} onChange={(e) => setPressureTestDate(e.target.value)} style={inputStyle} />

          <label style={labelStyle}>Příští tlaková zkouška</label>
          <input type="date" value={pressureTestValidUntil} onChange={(e) => setPressureTestValidUntil(e.target.value)} style={inputStyle} />

          <label
            style={
              labelStyle
            }
          >
            Rok výroby
          </label>

          <input
            type="number"
            value={
              manufactureYear
            }
            onChange={(e) =>
              setManufactureYear(
                e.target.value
              )
            }
            placeholder="2024"
            style={
              inputStyle
            }
          />
        </>
      )}

      <label style={labelStyle}>Patro / úroveň</label>
      <select value={floor} onChange={(e) => setFloor(e.target.value)} style={inputStyle}>
        <option value="Suterén">Suterén</option>
        <option value="Přízemí">Přízemí</option>
        {Array.from({ length: 7 }, (_, index) => <option key={index + 1} value={`${index + 1}. patro`}>{index + 1}. patro</option>)}
        <option value="Střecha">Střecha</option>
        <option value="JINÉ">Jiné / mezipatro</option>
      </select>
      {floor === "JINÉ" && <input value={customFloor} onChange={(e) => setCustomFloor(e.target.value)} placeholder="Např. mezipatro, technické podlaží" style={inputStyle} />}
      <label style={labelStyle}>Přesné umístění</label>
      <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Např. chodba, schodiště, výtahová šachta…" style={inputStyle} />

      <label
        style={
          labelStyle
        }
      >
        Poznámka
      </label>

      <textarea
        value={
          note
        }
        onChange={(e) =>
          setNote(
            e.target.value
          )
        }
        placeholder="Poznámka..."
        style={{
          ...inputStyle,
          minHeight: 90,
        }}
      />

      <button
        onClick={
          save
        }
        style={
          primaryButtonStyle
        }
      >
        ✅ Přidat zařízení
      </button>
    </Modal>
  );
}



function EditPressureTestModal({ device, onClose, onSave }) {
  const [pressureTestDate, setPressureTestDate] = useState(device.pressureTestDate || (device.lastPeriodicYear ? `${device.lastPeriodicYear}-01-01` : ""));
  const [pressureTestValidUntil, setPressureTestValidUntil] = useState(device.pressureTestValidUntil || (device.nextPeriodicYear ? `${device.nextPeriodicYear}-01-01` : ""));

  return (
    <Modal>
      <ModalHeader title="✏️ Tlaková zkouška" subtitle={device.id} onClose={onClose} />
      <label style={labelStyle}>{device.type === "HYDRANT" ? "Poslední tlaková zkouška hadice" : "Poslední tlaková zkouška"}</label>
      <input type="date" value={pressureTestDate} onChange={(e) => setPressureTestDate(e.target.value)} style={inputStyle} />
      <label style={labelStyle}>Platnost tlakové zkoušky do</label>
      <input type="date" value={pressureTestValidUntil} onChange={(e) => setPressureTestValidUntil(e.target.value)} style={inputStyle} />
      <button onClick={() => onSave({ pressureTestDate, pressureTestValidUntil })} style={primaryButtonStyle}>💾 Uložit změny</button>
    </Modal>
  );
}

/* =========================================================
   MODAL – SKLAD
========================================================= */

function AddStockModal({
  onClose,
  onSave,
}) {
  const [type, setType] =
    useState(
      "PRASKOVY"
    );

  const [serial, setSerial] =
    useState("");

  const [manufacturer, setManufacturer] =
    useState("");

  const [manufactureYear, setManufactureYear] =
    useState("");

  const [receivedDate, setReceivedDate] =
    useState(
      new Date()
        .toISOString()
        .slice(0, 10)
    );

  const [note, setNote] =
    useState("");

  function save() {
    if (!manufactureYear) {
      alert(
        "Vyplň rok výroby."
      );
      return;
    }

    onSave({
      type,
      serial,
      manufacturer,
      manufactureYear,
      receivedDate,
      note,
    });
  }

  return (
    <Modal>
      <ModalHeader
        title="📦 Přidat na sklad"
        subtitle="Nový hasicí přístroj"
        onClose={
          onClose
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Typ
      </label>

      <select
        value={
          type
        }
        onChange={(e) =>
          setType(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      >
        <option value="VODNI">
          💧 Vodní
        </option>

        <option value="PRASKOVY">
          🧯 Práškový
        </option>

        <option value="CO2">
          ❄️ CO₂
        </option>
      </select>

      <label
        style={
          labelStyle
        }
      >
        Výrobní číslo
      </label>

      <input
        value={
          serial
        }
        onChange={(e) =>
          setSerial(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Výrobce
      </label>

      <input
        value={
          manufacturer
        }
        onChange={(e) =>
          setManufacturer(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Rok výroby
      </label>

      <input
        type="number"
        value={
          manufactureYear
        }
        onChange={(e) =>
          setManufactureYear(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Datum přijetí
      </label>

      <input
        type="date"
        value={
          receivedDate
        }
        onChange={(e) =>
          setReceivedDate(
            e.target.value
          )
        }
        style={
          inputStyle
        }
      />

      <label
        style={
          labelStyle
        }
      >
        Poznámka
      </label>

      <textarea
        value={
          note
        }
        onChange={(e) =>
          setNote(
            e.target.value
          )
        }
        style={{
          ...inputStyle,
          minHeight: 80,
        }}
      />

      <button
        onClick={
          save
        }
        style={
          primaryButtonStyle
        }
      >
        📦 Přidat na sklad
      </button>
    </Modal>
  );
}

/* =========================================================
   MODAL – KONTROLA
========================================================= */

function InspectionModal({
  device,
  onClose,
  onSave,
}) {
  const [selectedFaults, setSelectedFaults] =
    useState([]);

  const [note, setNote] =
    useState("");

  const [photo, setPhoto] =
    useState(null);

  const [includePhotoInReport, setIncludePhotoInReport] = useState(false);

  const [periodicYear, setPeriodicYear] =
    useState(
      device?.lastPeriodicYear ||
        ""
    );

  const [performHoseTest, setPerformHoseTest] = useState(false);
  const [hoseTestDate, setHoseTestDate] = useState(new Date().toISOString().slice(0, 10));

  const [planningAction, setPlanningAction] =
    useState("MAINTENANCE");

  function toggleFault(
    code
  ) {
    const fault =
      (device?.type === "HYDRANT" ? HYDRANT_FAULTS : EXTINGUISHER_FAULTS).find(
        (item) =>
          item[0] ===
          code
      );

    if (!fault) {
      return;
    }

    setSelectedFaults(
      (current) => {
        const exists =
          current.some(
            (item) =>
              item.code ===
              code
          );

        if (exists) {
          return current.filter(
            (item) =>
              item.code !==
              code
          );
        }

        return [
          ...current,
          {
            code,
            label:
              fault[2],
          },
        ];
      }
    );
  }

  function handlePhoto(
    event
  ) {
    const file =
      event.target.files?.[0];

    if (!file) {
      return;
    }

    const reader =
      new FileReader();

    reader.onload = () => {
      setPhoto(
        reader.result
      );
    };

    reader.readAsDataURL(
      file
    );
  }

  function save() {
    onSave({
      faults:
        selectedFaults,
      note,
      photo,
      includePhotoInReport,
      periodicYear,
      planningAction,
      hoseTestDate: isHydrant && performHoseTest ? hoseTestDate : "",
    });
  }

  const isHydrant =
    device?.type ===
    "HYDRANT";

  return (
    <Modal>
      <ModalHeader
        title="📋 Kontrola"
        subtitle={`${getDeviceIcon(device)} ${getDeviceIdentifier(device)}`}
        onClose={
          onClose
        }
      />

      <div
        style={
          cardInnerStyle
        }
      >
        <b>
          Co bylo zjištěno?
        </b>

        <div
          style={{
            marginTop: 10,
          }}
        >
          {(isHydrant ? HYDRANT_FAULTS : EXTINGUISHER_FAULTS).map(
            ([
              code,
              icon,
              label,
            ]) => {
              const selected =
                selectedFaults.some(
                  (fault) =>
                    fault.code ===
                    code
                );

              return (
                <button
                  key={code}
                  onClick={() =>
                    toggleFault(
                      code
                    )
                  }
                  style={{
                    width:
                      "100%",
                    textAlign:
                      "left",
                    border:
                      selected
                        ? "2px solid #dc2626"
                        : "1px solid #e5e7eb",
                    background:
                      selected
                        ? "#fef2f2"
                        : "white",
                    borderRadius:
                      10,
                    padding: 11,
                    marginTop: 7,
                  }}
                >
                  {selected
                    ? "☑️"
                    : "⬜"}{" "}
                  {icon}{" "}
                  {
                    label
                  }
                </button>
              );
            }
          )}
        </div>
      </div>

      {!isHydrant && (
        <div style={cardInnerStyle}>
          <b>📌 Co se má s přístrojem řešit při zjištěné závadě?</b>
          <div style={smallStyle}>Aplikace podle toho připraví údržbu, nebo výměnu v plánu práce.</div>
          <select
            value={planningAction}
            onChange={(e) => setPlanningAction(e.target.value)}
            style={{ ...inputStyle, marginTop: 9, width: "100%" }}
          >
            <option value="MAINTENANCE">Údržba / oprava – zachovat přístroj</option>
            <option value="REPLACE">Výměna – objednat nový přístroj</option>
          </select>
        </div>
      )}

      {isHydrant && (
        <div style={cardInnerStyle}>
          <b>🚿 Tlaková zkouška hadice</b>
          <label style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 12 }}>
            <input type="checkbox" checked={performHoseTest} onChange={(e) => setPerformHoseTest(e.target.checked)} />
            Při této návštěvě byla provedena tlaková zkouška hadice
          </label>
          {performHoseTest && (
            <>
              <label style={{ ...labelStyle, marginTop: 12 }}>Datum provedení</label>
              <input type="date" value={hoseTestDate} onChange={(e) => setHoseTestDate(e.target.value)} style={inputStyle} />
              <div style={smallStyle}>Další zkouška se automaticky naplánuje za 5 let.</div>
            </>
          )}
        </div>
      )}

      {!isHydrant && (
        <div
          style={
            cardInnerStyle
          }
        >
          <b>
            🔧 Tlaková zkouška (periodická)
          </b>

          <div
            style={
              smallStyle
            }
          >
            Pokud byla provedena, zadej rok poslední tlakové zkoušky (periodické).
          </div>

          <input
            type="number"
            value={
              periodicYear
            }
            onChange={(e) =>
              setPeriodicYear(
                e.target.value
              )
            }
            placeholder="Např. 2025"
            style={{
              ...inputStyle,
              marginTop: 10,
            }}
          />
        </div>
      )}

      <label
        style={
          labelStyle
        }
      >
        📝 Poznámka
      </label>

      <textarea
        value={
          note
        }
        onChange={(e) =>
          setNote(
            e.target.value
          )
        }
        placeholder="Poznámka ke kontrole..."
        style={{
          ...inputStyle,
          minHeight: 100,
        }}
      />

      <label
        style={
          labelStyle
        }
      >
        📸 Fotografie
      </label>

      <input
        type="file"
        accept="image/*"
        capture="environment"
        onChange={
          handlePhoto
        }
        style={{
          marginBottom: 12,
        }}
      />

      {photo && (
        <>
        <img
          src={photo}
          alt="Náhled"
          style={{
            width:
              "100%",
            maxHeight:
              220,
            objectFit:
              "cover",
            borderRadius:
              12,
            marginBottom: 12,
          }}
        />
        <label style={{ display: "flex", alignItems: "flex-start", gap: 9, margin: "4px 0 14px", padding: 11, border: "1px solid #e2e8f0", borderRadius: 10, background: "#f8fafc", fontSize: 13, lineHeight: 1.4 }}>
          <input type="checkbox" checked={includePhotoInReport} onChange={(e) => setIncludePhotoInReport(e.target.checked)} style={{ marginTop: 2 }} />
          <span><b>Přidat fotografii do zprávy</b><span style={{ display: "block", color: "#64748b", marginTop: 2 }}>Když políčko nezaškrtneš, fotografie zůstane pouze v detailu zařízení.</span></span>
        </label>
        </>
      )}

      <button
        onClick={
          save
        }
        style={
          primaryButtonStyle
        }
      >
        ✅ Dokončit kontrolu
      </button>
    </Modal>
  );
}

/* =========================================================
   ŘÁDEK ZAŘÍZENÍ
========================================================= */

function DeviceRow({
  device,
  onClick,
}) {
  const status = getDeviceStatus(device);

  const deviceImage =
    device.type === "VODNI" ? hasicakVodni :
    device.type === "PRASKOVY" ? hasicakPraskovy :
    device.type === "CO2" ? hasicakCo2 :
    device.type === "HYDRANT" ? hydrantImage :
    null;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "16px 0",
        borderBottom: "1px solid #e5e7eb",
      }}
    >
      <div
        style={{
          width: 68,
          height: 76,
          flex: "0 0 68px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 0,
          boxSizing: "border-box",
          background: "transparent",
          overflow: "visible",
        }}
        aria-hidden="true"
      >
        {deviceImage ? (
          <img
            src={deviceImage}
            alt=""
            style={{
              display: "block",
              width: "100%",
              height: "100%",
              objectFit: "contain",
              background: "transparent",
            }}
          />
        ) : (
          <span style={{ fontSize: 38 }}>{getDeviceIcon(device)}</span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          minWidth: 0,
          pointerEvents: "none",
        }}
      >
        <div style={{ fontSize: 16, lineHeight: 1.3, overflowWrap: "anywhere" }}>
          <b>{getDeviceIdentifier(device)}</b>
        </div>

        <div style={{ ...smallStyle, marginTop: 5 }}>
          {device.type === "HYDRANT" ? device.hydrantType || "Hydrant – typ neuveden" : getTypeName(device.type)}
          {" • "}
          {device.location || "Bez umístění"}
        </div>

        <div
          style={{
            marginTop: 7,
            fontWeight: 750,
            lineHeight: 1.25,
            color:
              status === "PO EXPIRACI" || status === "ZJIŠTĚNA ZÁVADA" ? "#dc2626" :
              status === "MUSÍ NA ÚDRŽBU" || status === "PO TERMÍNU TLAKOVÉ ZKOUŠKY" ? "#d97706" :
              "#15803d",
          }}
        >
          {getStatusIcon(status)} {status}
        </div>
      </div>

      <button
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
        style={{
          flexShrink: 0,
          border: "1px solid #d1d5db",
          background: "#f9fafb",
          borderRadius: 12,
          padding: "11px 12px",
          fontWeight: 750,
          color: "#111827",
          minHeight: 46,
          whiteSpace: "nowrap",
        }}
      >
        DETAIL →
      </button>
    </div>
  );
}

/* =========================================================
   POMOCNÉ KOMPONENTY
========================================================= */

const miniStatStyle = {
  background: "#f9fafb",
  border: "1px solid #e5e7eb",
  borderRadius: 12,
  padding: 10,
  textAlign: "center",
  display: "flex",
  flexDirection: "column",
  gap: 2,
};

function Stat({
  icon,
  number,
  text,
}) {
  return (
    <div
      style={
        cardStyle
      }
    >
      <div
        style={{
          fontSize: 20,
        }}
      >
        {icon}
      </div>

      <strong
        style={{
          display:
            "block",
          fontSize: 27,
          marginTop: 3,
        }}
      >
        {number}
      </strong>

      <div
        style={{
          color:
            "#6b7280",
          fontSize: 13,
        }}
      >
        {text}
      </div>
    </div>
  );
}

function FilterButton({
  active,
  onClick,
  children,
}) {
  return (
    <button
      onClick={
        onClick
      }
      style={{
        border:
          "1px solid #e5e7eb",
        borderRadius: 10,
        padding:
          "10px 13px",
        background:
          active
            ? "#111827"
            : "white",
        color:
          active
            ? "white"
            : "#111827",
        whiteSpace:
          "nowrap",
      }}
    >
      {children}
    </button>
  );
}

function ProgressBar({
  value,
}) {
  return (
    <div
      style={{
        height: 9,
        background:
          "#e5e7eb",
        borderRadius:
          99,
        overflow:
          "hidden",
        marginTop: 12,
        marginBottom: 10,
      }}
    >
      <div
        style={{
          width: `${Math.min(
            100,
            Math.max(
              0,
              value
            )
          )}%`,
          height:
            "100%",
          background:
            "#111827",
          borderRadius:
            99,
        }}
      />
    </div>
  );
}

function Modal({
  children,
}) {
  return (
    <div
      style={
        modalOverlayStyle
      }
    >
      <div
        style={
          modalStyle
        }
      >
        {children}
      </div>
    </div>
  );
}

function ModalHeader({
  title,
  subtitle,
  onClose,
}) {
  return (
    <div
      style={{
        display:
          "flex",
        justifyContent:
          "space-between",
        alignItems:
          "center",
        marginBottom: 18,
      }}
    >
      <div>
        <h2
          style={{
            margin: 0,
          }}
        >
          {title}
        </h2>

        <div
          style={
            mutedStyle
          }
        >
          {subtitle}
        </div>
      </div>

      <button
        onClick={
          onClose
        }
        style={{
          border: 0,
          background:
            "#f3f4f6",
          borderRadius: 10,
          padding:
            "9px 12px",
          fontSize: 18,
        }}
      >
        ✕
      </button>
    </div>
  );
}

function EmptyBox({
  icon,
  title,
  text,
}) {
  return (
    <div
      style={
        cardStyle
      }
    >
      <div
        style={{
          textAlign:
            "center",
          padding: 20,
        }}
      >
        <div
          style={{
            fontSize: 40,
          }}
        >
          {icon}
        </div>

        <b
          style={{
            display:
              "block",
            marginTop: 8,
          }}
        >
          {title}
        </b>

        <div
          style={{
            color:
              "#6b7280",
            fontSize: 13,
            marginTop: 5,
          }}
        >
          {text}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   POMOCNÉ FUNKCE
========================================================= */

function getInspectionFloorInfo(device) {
  const raw = String(device?.floor || device?.location || "").trim();
  const value = raw.toLocaleLowerCase("cs");
  if (/suter[eé]n|\bpodzemn[ií]\s*podla[zž][ií]|\b1?pp\b/.test(value)) return { key: "basement", label: "Suterén", order: -1 };
  if (/p[rř][ií]zem[ií]|\b0\s*\.?\s*np\b|\b1\s*\.?\s*np\b/.test(value)) return { key: "ground", label: "Přízemí", order: 0 };
  if (/st[rř]echa|st[rř]e[sš]n[ií]/.test(value)) return { key: "roof", label: "Střecha", order: 8 };
  const floorMatch = value.match(/(?:^|\b)([1-7])\s*\.?\s*(?:patro|np)\b|\b([1-7])\s*\.\s*patro\b/);
  if (floorMatch) {
    const number = Number(floorMatch[1] || floorMatch[2]);
    return { key: `floor-${number}`, label: `${number}. patro`, order: number };
  }
  if (device?.floor) return { key: `custom-${value}`, label: raw, order: 9 };
  return { key: "unspecified", label: "Ostatní / bez určeného patra", order: 10 };
}

function getDeviceIdentifier(device) {
  if (!device) return "—";
  if (device.serial && device.manufactureYear) return `${device.serial}/${device.manufactureYear}`;
  return device.serial || (device.manufactureYear ? String(device.manufactureYear) : device.id || "—");
}

function getDeviceIcon(
  device
) {
  if (!device) {
    return "🧯";
  }

  if (
    device.type ===
    "VODNI"
  ) {
    return "💧";
  }

  if (
    device.type ===
    "PRASKOVY"
  ) {
    return "🧯";
  }

  if (
    device.type ===
    "CO2"
  ) {
    return "❄️";
  }

  if (
    device.type ===
    "HYDRANT"
  ) {
    return "🚒";
  }

  return "🧯";
}

function getTypeName(
  type
) {
  return (
    LEGAL_RULES[type]
      ?.name ||
    (type ===
    "HYDRANT"
      ? "Hydrant"
      : type)
  );
}

function getObjectStatus(
  object
) {
  const devices =
    object.devices ||
    [];

  const statuses =
    devices.map(
      (device) =>
        getDeviceStatus(
          device
        )
    );

  if (
    statuses.includes(
      "PO EXPIRACI"
    )
  ) {
    return "PO EXPIRACI";
  }

  if (statuses.includes("ZJIŠTĚNA ZÁVADA")) {
    return "ZJIŠTĚNA ZÁVADA";
  }

  if (statuses.includes("PO TERMÍNU TLAKOVÉ ZKOUŠKY")) {
    return "PO TERMÍNU TLAKOVÉ ZKOUŠKY";
  }

  if (
    statuses.includes(
      "MUSÍ NA ÚDRŽBU"
    )
  ) {
    return "MUSÍ NA ÚDRŽBU";
  }

  return "V POŘÁDKU";
}

/* =========================================================
   STYLY
========================================================= */

const modernLayoutCss = `
  .pozarnik-app { --fire-red:#dc2626; --navy:#111e32; }
  .pozarnik-app .brand-mark { display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;background:#dc2626;border-radius:10px;width:40px;height:40px;margin-right:7px; }
  .pozarnik-app button { cursor:pointer; }
  .pozarnik-app .pozarnik-header { box-shadow:0 2px 14px rgba(15,23,42,.045); }
  .pozarnik-app .pozarnik-nav button { transition:background .15s,color .15s; }
  .pozarnik-app .menu-icon { display:flex;align-items:center;justify-content:center; }
  @media(min-width:1050px) {
    .pozarnik-app .pozarnik-nav { position:fixed !important;left:0;top:0;bottom:0;right:auto;width:226px;height:auto !important;box-sizing:border-box;background:#111e32 !important;display:flex !important;flex-direction:column;justify-content:flex-start !important;gap:7px;padding:104px 12px 24px !important;border:0 !important; }
    .pozarnik-app .pozarnik-nav button { width:100%;min-height:52px;flex-direction:row !important;justify-content:flex-start !important;gap:14px !important;padding:12px 16px !important;font-size:15px; }
    .pozarnik-app .pozarnik-nav button:not([style*="254, 226, 226"]) { color:#cbd5e1 !important; }
    .pozarnik-app .pozarnik-nav button small { font-size:14px;font-weight:700; }
    .pozarnik-app .pozarnik-header { margin-left:226px; }
    .pozarnik-app .pozarnik-main { margin-left:226px !important;max-width:1250px !important;padding:30px 28px !important; }
  }
`;

const pageStyle = {
  minHeight:
    "100vh",
  background:
    "#f3f6fb",
  color:
    "#111827",
  fontFamily:
    "Arial, Helvetica, sans-serif",
  paddingBottom:
    90,
};

const headerStyle = {
  position:
    "sticky",
  top: 0,
  zIndex: 10,
  background:
    "white",
  borderBottom:
    "1px solid #e5e7eb",
  padding:
    "12px 14px",
};

const qrScanButtonStyle = {
  border: 0,
  background:
    "#dc2626",
  color:
    "white",
  borderRadius:
    12,
  padding:
    "10px 12px",
  display:
    "flex",
  alignItems:
    "center",
  gap: 6,
  fontWeight: 800,
  whiteSpace:
    "nowrap",
};

const mainStyle = {
  maxWidth:
    850,
  margin:
    "auto",
  padding:
    "22px 16px",
};

const navStyle = {
  position:
    "fixed",
  bottom: 0,
  left: 0,
  right: 0,
  zIndex: 20,
  height: 75,
  background:
    "#14243c",
  borderTop:
    "1px solid #253954",
  display:
    "flex",
  justifyContent:
    "space-around",
  padding:
    "6px 4px",
};

const navButtonStyle = {
  border: 0,
  minWidth: 55,
  borderRadius:
    12,
  display:
    "flex",
  flexDirection:
    "column",
  alignItems:
    "center",
  justifyContent:
    "center",
  gap: 3,
  padding: 8,
};

const cardStyle = {
  background:
    "white",
  border:
    "1px solid #e5e7eb",
  borderRadius:
    16,
  padding: 16,
  marginBottom:
    14,
  boxShadow:
    "0 2px 8px rgba(0,0,0,.04)",
};

const cardInnerStyle = {
  background:
    "#f9fafb",
  border:
    "1px solid #e5e7eb",
  borderRadius:
    14,
  padding: 14,
  marginBottom:
    12,
};

const statsGrid = {
  display:
    "grid",
  gridTemplateColumns:
    "repeat(2, 1fr)",
  gap: 10,
};

const mutedStyle = {
  color:
    "#6b7280",
  marginTop: 5,
};

const smallStyle = {
  color:
    "#6b7280",
  fontSize: 13,
  lineHeight:
    1.5,
};

const primaryButtonStyle = {
  background:
    "#111827",
  color:
    "white",
  border: 0,
  borderRadius:
    10,
  padding:
    "11px 14px",
  fontWeight:
    700,
};

const secondaryButtonStyle = {
  width:
    "100%",
  background:
    "#f3f4f6",
  border:
    "1px solid #e5e7eb",
  borderRadius:
    10,
  padding: 11,
  fontWeight:
    700,
};

const backButtonStyle = {
  background:
    "#f3f4f6",
  border:
    "1px solid #e5e7eb",
  borderRadius:
    10,
  padding:
    "10px 13px",
  fontWeight:
    700,
};

const inputStyle = {
  width:
    "100%",
  boxSizing:
    "border-box",
  padding: 13,
  border:
    "1px solid #d1d5db",
  borderRadius:
    10,
  fontSize: 16,
  marginBottom:
    15,
  background:
    "white",
};

const labelStyle = {
  display:
    "block",
  fontWeight:
    700,
  fontSize: 14,
  marginBottom: 7,
};

const modalOverlayStyle = {
  position:
    "fixed",
  inset: 0,
  background:
    "rgba(0,0,0,.5)",
  zIndex: 200,
  display:
    "flex",
  alignItems:
    "flex-end",
  justifyContent:
    "center",
};

const modalStyle = {
  width:
    "100%",
  maxWidth:
    850,
  maxHeight:
    "94vh",
  overflowY:
    "auto",
  background:
    "white",
  borderRadius:
    "20px 20px 0 0",
  padding: 20,
  boxSizing:
    "border-box",
};

export default App;