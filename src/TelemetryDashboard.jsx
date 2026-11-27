import BasicHistoryPanel from "./BasicHistoryPanel.jsx";
import { createPortalMonitoring } from "./portal-monitoring.js";
import { isBasicTelemetry, isBasicIdentityValid, basicHeartbeatMs } from "./portal-basic-telemetry.js";
import { createPortalSubscriptionPool } from "./portal-subscription-pool.js";
import { subscribeWhileVisible } from './portal-visible-snapshot.js';
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, Clock3, Database, Download, FileText, Monitor, RefreshCw, Search, Wifi, X } from "lucide-react";
import { collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import { compareTelemetryScreens, createPortalScreenOrderTracker, formatRelativeCommunication, getPortalLastSignalMs, getPortalScreenStatus, getTelemetryVisualState, sortClientsAlphabetically, timestampMs } from "./portal-status";
import { bindingForScreen, linkedAtForScreen, measured } from "./telemetry-v1";
import { aggregateCurrentPlaybackOrigins, aggregateSchema4Traffic, formatSessionStartedAt, getCacheFailureDiagnostic, getCurrentSourceGroup, getPlaybackBadge, getPlaybackPresentation, getTelemetryCardData, isCurrentTelemetryScreen, reportedAppVersion } from "./telemetry-card-data";
import { renderTelemetryPdfReport } from "./telemetry-pdf-report";
import { buildTelemetryActivityPeriods, normalizeTelemetryActivityEvents, summarizeTelemetryActivity, mergeTelemetryActivityEvents } from "./telemetry-activity-history";
import { historicalDateRange } from "./telemetry-history-dashboard";
import { readTelemetryTimeline, readTelemetryHistory } from "./telemetry-history-reader";
import { telemetryHistoryQueryKey } from "./telemetry-history-query";
import { formatBytes } from "./format-bytes";
import totemLogo from "./assets/logo.png";
import "./telemetry-v2.css";

const EMPTY = "—";
const fmtBytes = formatBytes;
const TELEMETRY_LABELS = { DISABLED: "Telemetria Off", WAITING_FIRST_SIGNAL: "Aguardando primeiro sinal", ACTIVE: "Ativa", STALE: "Dados desatualizados", SCREEN_OFFLINE: "Tela offline", NO_DATA_PERIOD: "Sem dados no período", READ_ERROR: "Erro de leitura" };
const telemetryLabel = (screen, now) => screen.telemetryState === "STALE" ? `Dados desatualizados ${formatRelativeCommunication(screen.telemetryUpdatedAt, now)}` : TELEMETRY_LABELS[screen.telemetryState];
const STATUS_LABELS = { ONLINE: "Online", ATTENTION: "Atenção", OFFLINE: "Offline" };
const fmtDuration = (value) => {
  if (value === null || value === undefined) return EMPTY;
  const minutes = Math.floor(Number(value) / 60000);
  if (minutes >= 1440) return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}min` : `${minutes} min`;
};
const measuredBytes = (value) => formatBytes(value, { unavailable:"Não medido" });
const measuredDuration = (seconds) => seconds === null || seconds === undefined ? "Não medido" : fmtDuration(Number(seconds) * 1000);
const sourceMeta = (screen) => getCurrentSourceGroup(screen);
const cacheStatus = (screen) => {
  if (isBasicTelemetry(screen?.telemetry)) return "";
  const status = String(screen?.cacheStatus || "").trim().toLowerCase();
  return ["pronto", "preparando", "parcial", "erro"].includes(status) ? status : "";
};
const cacheLabel = (screen) => cacheStatus(screen)
  ? `Cache ${cacheStatus(screen)}`
  : screen?.telemetry?.schemaVersion >= 3 ? "Cache não instrumentado" : "Cache não informado";
const appVersion = (screen) => reportedAppVersion(screen) || EMPTY;
const trafficSnapshot = (screen) => Number(screen?.telemetry?.schemaVersion) === 4 && screen?.telemetry?.traffic
  ? screen.telemetry.traffic
  : null;
const mediaCounters = (screen) => {
  const traffic = trafficSnapshot(screen);
  if (traffic) return {
    localPlaybackCount: traffic.cachePlaybackHits,
    remotePlaybackCount: Number(traffic.remotePlaybackCount || 0) + Number(traffic.fallbackPlaybackCount || 0),
    bytesDownloaded: traffic.mediaDownloadedBytes,
    appInternetReceivedBytes: traffic.networkMeasurementSupported ? traffic.appInternetReceivedBytes : null,
    estimatedTrafficSaved: traffic.trafficAvoidedBytes,
    cacheHits: traffic.cachePlaybackHits,
    cacheMisses: Number(traffic.remotePlaybackCount || 0) + Number(traffic.fallbackPlaybackCount || 0),
    playbackErrors: null,
    downloadTimeouts: null,
    displayTimeMs: null,
  };
  return null;
};
const trafficValue = (screen, key) => {
  const traffic = trafficSnapshot(screen);
  return traffic && traffic[key] !== null && traffic[key] !== undefined ? formatBytes(traffic[key]) : "Não instrumentado";
};
const lastCommunication = (screen) => getPortalLastSignalMs(screen);
const scrollToTelemetry = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
const isoDate = (value) => new Date(value).toISOString().slice(0, 10);
const activityRangeFor = (dateValue, periodValue) => {
  const selected = new Date(`${dateValue}T00:00:00`);
  if (!Number.isFinite(selected.getTime())) return { startMs: 0, endMs: 0 };
  const start = new Date(selected);
  if (periodValue === "week") start.setDate(start.getDate() - start.getDay());
  if (periodValue === "month") start.setDate(1);
  const end = new Date(start);
  if (periodValue === "day") end.setDate(end.getDate() + 1);
  if (periodValue === "week") end.setDate(end.getDate() + 7);
  if (periodValue === "month") end.setMonth(end.getMonth() + 1);
  return { startMs: start.getTime(), endMs: end.getTime() };
};
const activityStateLabel = (state) => ({
  ONLINE:"Online",
  ACTIVE:"Em reprodu\u00e7\u00e3o",
  RECOVERED:"Reprodu\u00e7\u00e3o recuperada",
  OFFLINE:"Offline",
  INTERRUPTED:"Interrompida",
  ATTENTION:"Aten\u00e7\u00e3o",
  IDLE:"Sem reprodu\u00e7\u00e3o"
}[state] || state);

const activityTone = (state) =>
  ["ACTIVE", "RECOVERED", "ONLINE"].includes(state)
    ? "active"
    : ["OFFLINE", "INTERRUPTED"].includes(state)
      ? "offline"
      : state === "IDLE"
        ? "idle"
        : "attention";

const activityDomainLabel = (domain) =>
  domain === "connection"
    ? "Conex\u00e3o"
    : "Reprodu\u00e7\u00e3o";

function MetricCard({ icon, title, value, detail, tone = "blue" }) {
  return <article className={`telemetry-metric-card tone-${tone}`}><div className="telemetry-metric-icon">{icon}</div><div><span>{title}</span><strong>{value}</strong><small>{detail}</small></div></article>;
}

function Donut({ segments, centerValue, caption }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  let cursor = 0;
  const gradient = total ? segments.map((segment) => {
    const start = cursor;
    cursor += segment.value * 100 / total;
    return `${segment.color} ${start}% ${cursor}%`;
  }).join(",") : "#263a5e 0 100%";
  return <div className="telemetry-donut-component"><div className="telemetry-donut-wrap"><div className="telemetry-donut" style={{ background: `conic-gradient(${gradient})` }}><div><strong>{centerValue}</strong></div></div><div className="telemetry-donut-legend">{segments.map((segment) => <p key={segment.label}><i style={{ background: segment.color }} /><span>{segment.label}</span><b>{total ? `${Math.round(segment.value * 100 / total)}%` : EMPTY}</b></p>)}</div></div><p className="telemetry-donut-caption">{caption}</p></div>;
}

function TrafficComparison({ metrics }) {
  const rows = [
    ["Downloads de mídia", metrics.mediaDownloadedBytes, metrics.downloadedScreens, "download", "Bytes de mídia efetivamente baixados"],
    ["Reutilizado do cache", metrics.localMediaReusedBytes, metrics.reusedScreens, "reuse", "Estimativa de conteúdo reutilizado"],
    ["Internet total do aplicativo (RX + TX)", metrics.appInternetTotalBytes, metrics.networkScreens, "internet", `Recebido (RX) ${formatBytes(metrics.appInternetReceivedBytes)} · Enviado (TX) ${formatBytes(metrics.appInternetSentBytes)}`],
    ["Tráfego evitado", metrics.trafficAvoidedBytes, metrics.avoidedScreens, "avoided", "Estimativa; não é tráfego medido"],
  ];
  const maximum = Math.max(1, ...rows.filter((row) => row[2]).map((row) => row[1]));
  return <div className="telemetry-traffic-summary">{rows.map(([label,value,screens,tone,detail]) => <div className={`telemetry-traffic-row tone-${tone}`} key={label}><div><span>{label}</span><strong>{screens ? formatBytes(value) : EMPTY}</strong></div><div className="telemetry-traffic-bar" aria-label={`${label}: ${screens ? formatBytes(value) : "não instrumentado"}`}><i style={{ width:screens ? `${Math.max(3, value * 100 / maximum)}%` : "0%" }} /></div><small>{screens ? `${detail} · ${screens} tela(s) schema 4 online` : "Não instrumentado"}</small></div>)}</div>;
}

export default function TelemetryDashboard({ focusScreen }) {
  const [clients, setClients] = useState([]);
  const [screens, setScreens] = useState([]);
  const [bindings, setBindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [period, setPeriod] = useState("today");
  const [customStart, setCustomStart] = useState(() => isoDate(Date.now()));
  const [customEnd, setCustomEnd] = useState(() => isoDate(Date.now()));
  const [historyState, setHistoryState] = useState({ status:"loading", rows:[], totals:{}, missingDateKeys:[], errors:[], estimatedReads:0 });
  const [activityHistory, setActivityHistory] = useState({ reads:[] });
  const completedActivityKey = useRef(null);
  const [activityLoadState, setActivityLoadState] = useState({
    key:null, status:"idle"
  });
  const [clientId, setClientId] = useState("all");
  const monitoringPoolRef = useRef(null);
  const monitoringClientsRef = useRef([]);
  const monitoringClientRef = useRef(clientId);

  useEffect(() => {
    monitoringClientRef.current = clientId;

    const targets = monitoringClientsRef.current
      .filter((client) =>
        clientId === "all" || client.id === clientId
      )
      .map((client) => client.id);

    const allowedIds = new Set(targets);

    setScreens((current) =>
      current.filter((row) =>
        allowedIds.has(row.clientId)
      )
    );

    monitoringPoolRef.current?.reconcile(targets);
  }, [clientId]);
  const [screenId, setScreenId] = useState("all");
  const [status, setStatus] = useState("all");
  const [source, setSource] = useState("all");
  const [version, setVersion] = useState("all");
  const [search, setSearch] = useState("");
  const [reportScope, setReportScope] = useState("general");
  const [reportTarget, setReportTarget] = useState("");
  const [selectedKey, setSelectedKey] = useState(() => focusScreen ? `${focusScreen.clientId}/${focusScreen.id}` : null);
  const [config, setConfig] = useState({ enabled: false, clientIds: [], screenIds: [], deviceIds: [], syncIntervalMs: 300000 });
  const [configDraft, setConfigDraft] = useState("");
  const [configSaving, setConfigSaving] = useState(false);
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [activityClientId, setActivityClientId] = useState("all");
  const [activityScreenId, setActivityScreenId] = useState("all");
  const [activityPeriod, setActivityPeriod] = useState("day");
  const [activityDate, setActivityDate] = useState(() => isoDate(Date.now()));
  const [screenOrder] = useState(() => createPortalScreenOrderTracker({
    getKey: (screen) => `${screen.clientId}/${screen.id}`,
    sortOfflineByLastSignal: true,
  }));

  useEffect(() => { const interval = setInterval(() => setNow(Date.now()), 5_000); return () => clearInterval(interval); }, []);
  useEffect(() => {
    if (!selectedKey) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setSelectedKey(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedKey]);
  useEffect(() => {
    const clientsById = new Map();

    const pool = createPortalSubscriptionPool({
      subscribe(key, isCurrent) {
        return subscribeWhileVisible(
          collection(db, "clients", key, "screens"),
          (snapshot) => {
            if (!isCurrent()) return;

            const client = clientsById.get(key);

            if (!client) return;

            const rows = snapshot.docs.map((item) => ({
              ...item.data(),
              id: item.id,
              clientId: key,
              clientName: client.name,
            }));

            setScreens((current) => [
              ...current.filter((row) => row.clientId !== key),
              ...rows,
            ]);

            setLoading(false);
          },
          (reason) => {
            if (!isCurrent()) return;
            setError(reason.message);
            setLoading(false);
          }
        );
      },
      onError(reason) {
        setError(reason.message);
        setLoading(false);
      },
    });

    monitoringPoolRef.current = pool;

    const stop = subscribeWhileVisible(
      collection(db, "clients"),
      (snapshot) => {
        const nextClients = sortClientsAlphabetically(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));

        clientsById.clear();

        nextClients.forEach((client) =>
          clientsById.set(client.id, client)
        );

        setClients(nextClients);

        setScreens((current) =>
          current
            .filter((row) => clientsById.has(row.clientId))
            .map((row) => ({
              ...row,
              clientName: clientsById.get(row.clientId).name,
            }))
        );

        setError("");

        monitoringClientsRef.current = nextClients;

        pool.reconcile(
          nextClients
            .filter((client) =>
              monitoringClientRef.current === "all" ||
              client.id === monitoringClientRef.current
            )
            .map((client) => client.id)
        );

        if (
          !nextClients.some((client) =>
            monitoringClientRef.current === "all" ||
            client.id === monitoringClientRef.current
          )
        ) setLoading(false);
      },
      (reason) => {
        setError(reason.message);
        setLoading(false);
      }
    );

    return () => {
      stop();
      monitoringPoolRef.current = null;
      monitoringClientsRef.current = [];
      pool.dispose();
    };
  }, []);
  useEffect(() => subscribeWhileVisible(doc(db, "settings", "telemetry2a2c"), (snapshot) => {
    const next = snapshot.exists() ? snapshot.data() : { enabled: false, clientIds: [], screenIds: [], deviceIds: [], syncIntervalMs: 300000 };
    setConfig(next); setConfigDraft((next.screenIds || []).join("\n"));
  }, (reason) => setError(reason.message)), []);
  useEffect(() => subscribeWhileVisible(collection(db, "playerDeviceBindings"), (snapshot) => {
    setBindings(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }, () => setBindings([])), []);

  async function savePilotConfig(nextEnabled = config.enabled) {
    setConfigSaving(true);
    try { await setDoc(doc(db, "settings", "telemetry2a2c"), { enabled: nextEnabled, clientIds: config.clientIds || [], deviceIds: config.deviceIds || [], screenIds: configDraft.split(/[\s,;]+/).filter(Boolean), syncIntervalMs: Math.max(60000, Number(config.syncIntervalMs || 300000)), updatedAt: serverTimestamp() }, { merge: true }); }
    finally { setConfigSaving(false); }
  }

  const enriched = useMemo(() => screens.map((screen) => ({ ...screen, portalStatus: getPortalScreenStatus(screen, now), telemetryState: getTelemetryVisualState({ config, screen, now, readError: Boolean(error) }) })), [screens, now, config, error]);
  const activityClients = useMemo(
    () => sortClientsAlphabetically(
      clients.filter((item) =>
        clientId === "all" || item.id === clientId
      )
    ),
    [clients, clientId]
  );

  useEffect(() => {
    setActivityClientId(clientId);
    setActivityScreenId("all");
  }, [clientId]);
  const activityScreens = useMemo(() => enriched
    .filter((item) => activityClientId === "all" || item.clientId === activityClientId)
    .sort((left, right) => String(left.name || left.code || left.id).localeCompare(String(right.name || right.code || right.id), "pt-BR")), [enriched, activityClientId]);
  const activityRange = useMemo(() => activityRangeFor(activityDate, activityPeriod), [activityDate, activityPeriod]);
  const activityStableQueryKey = JSON.stringify({
    screens: activityScreens
      .filter((item) =>
        activityScreenId === "all" ||
        item.id === activityScreenId
      )
      .map((item) =>
        JSON.stringify([item.clientId, item.id])
      )
      .sort(),
    range: activityRange,
  });

  useEffect(() => {
    if (!activityExpanded) return undefined;

    const selectedScreens = activityScreens.filter(
      (item) => activityScreenId === "all" ||
        item.id === activityScreenId
    );

    if (!selectedScreens.length) return undefined;

    const monitoring = createPortalMonitoring({
      subscribe({ isCurrent }) {
        if (completedActivityKey.current === activityStableQueryKey) {
          return () => {};
        }

        completedActivityKey.current = null;

        setActivityLoadState({
          key:activityStableQueryKey, status:"loading"
        });

        readTelemetryTimeline(db, selectedScreens, activityRange)
          .then((result) => {
            if (!isCurrent()) return;

            setActivityHistory({
              ...result, key:activityStableQueryKey
            });

            const partial = result.reads.some(
              (item) => item.errors?.length
            );

            if (!partial) {
              completedActivityKey.current = activityStableQueryKey;
            }

            setActivityLoadState({
              key:activityStableQueryKey,
              status:partial ? "partial" : "ready"
            });
          })
          .catch(() => {
            if (!isCurrent()) return;

            setActivityLoadState({
              key:activityStableQueryKey, status:"error"
            });
          });

        return () => {};
      }
    });

    return () => monitoring.dispose();
  }, [activityExpanded, activityStableQueryKey]);

  const activityPeriods = useMemo(() => activityScreens
    .filter((item) => activityScreenId === "all" ||
      item.id === activityScreenId)
    .flatMap((item) => {
      const remote = activityHistory.key === activityStableQueryKey
        ? activityHistory.reads.find((entry) =>
            entry.clientId === item.clientId &&
            entry.screenId === item.id)
        : null;

      const events = remote
        ? mergeTelemetryActivityEvents(
            item,
            remote.events,
            remote.archivedEvents,
            activityRange
          )
        : normalizeTelemetryActivityEvents(item, activityRange);

      return buildTelemetryActivityPeriods(events, activityRange);
    })
    .sort((left, right) =>
      left.startMs - right.startMs ||
      left.id.localeCompare(right.id)
    ), [
      activityScreens,
      activityScreenId,
      activityRange,
      activityHistory,
      activityStableQueryKey
    ]);
  const activitySummary = useMemo(() => summarizeTelemetryActivity(activityPeriods), [activityPeriods]);
  const selected = enriched.find((item) => `${item.clientId}/${item.id}` === selectedKey);
  const versions = useMemo(() => [...new Set(enriched.map(appVersion).filter((item) => item !== EMPTY))].sort(), [enriched]);
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    const ordered = screenOrder.sort(enriched, now);
    return ordered.filter((item) => (clientId === "all" || item.clientId === clientId) && (screenId === "all" || item.id === screenId) && (status === "all" || item.portalStatus === status) && (source === "all" || sourceMeta(item).key === source) && (version === "all" || appVersion(item) === version) && (!term || [item.name, item.code, item.clientName, item.location].some((value) => String(value || "").toLocaleLowerCase("pt-BR").includes(term))));
  }, [enriched, clientId, screenId, status, source, version, search, now, screenOrder]);
  const historyToday = isoDate(now);
  const historicalRange = useMemo(() => historicalDateRange(period, { now:`${historyToday}T12:00:00.000Z`, customStart, customEnd }), [period, historyToday, customStart, customEnd]);
  const historicalScreens = useMemo(() => screens.filter((item) =>
    (clientId === "all" || item.clientId === clientId) && (screenId === "all" || item.id === screenId)), [screens, clientId, screenId]);
  const historicalQueryKey = useMemo(() => telemetryHistoryQueryKey(historicalScreens, historicalRange), [historicalScreens, historicalRange]);
  const historicalQuery = useMemo(() => JSON.parse(historicalQueryKey), [historicalQueryKey]);
  const completedHistoryKey = useRef(null);

  const historyScopeReady = historicalQuery.screens.length > 0 && !loading;
  useEffect(() => {
    if (!historyScopeReady) return undefined;

    const monitoring = createPortalMonitoring({
      subscribe({ isCurrent }) {

        // Keep a completed result when the tab becomes visible again.
        // The same mounted scope does not need another daily query.
        if (completedHistoryKey.current === historicalQueryKey) {
          return () => {};
        }

        if (isCurrent()) {
          completedHistoryKey.current = null;
          setHistoryState({
            status: "loading",
            rows: [],
            totals: {},
            missingDateKeys: [],
            errors: [],
            estimatedReads: 0,
          });
        }

        readTelemetryHistory(
          db,
          historicalQuery.screens,
          historicalQuery.range
        ).then((result) => {
          if (!isCurrent()) return;

          if (!result.permissionDenied) {
            completedHistoryKey.current = historicalQueryKey;
          }

          setHistoryState({
            ...result,
            status: result.permissionDenied
              ? "permission-denied"
              : result.hasData
                ? "ready"
                : "empty",
          });
        }).catch((reason) => {
          if (!isCurrent()) return;

          setHistoryState({
            status: "error",
            rows: [],
            totals: {},
            missingDateKeys: [],
            errors: [{ error: reason }],
            estimatedReads: 0,
          });
        });

        return () => {};
      },
    });

    return () => monitoring.dispose();
  }, [historicalQuery, historicalQueryKey, historyScopeReady]);

  const metrics = useMemo(() => aggregateSchema4Traffic(filtered), [filtered]);
  const cacheFailureSummary = useMemo(() => {
    const measuredDiagnostics = filtered.filter(isCurrentTelemetryScreen).map(getCacheFailureDiagnostic).filter((item) => item.instrumented);
    if (!measuredDiagnostics.length) return { value:EMPTY, detail:"Não instrumentado" };
    const count = measuredDiagnostics.reduce((sum, item) => sum + item.count, 0);
    const codes = [...new Set(measuredDiagnostics.flatMap((item) => item.codes))].slice(0, 5);
    const pipeline = measuredDiagnostics.some((item) => item.mode === "pipeline");
    const detail = pipeline ? "Falha geral de preparação" : count ? `${count} falha(s) individual(is)` : "Nenhuma falha";
    return { value:String(count), detail:codes.length ? `${detail} · ${codes.join(", ")}` : detail };
  }, [filtered]);
  const historical = historyState.totals || {};
  const cacheTotal = metrics.cacheHits + metrics.cacheMisses;
  const countStatus = (value) => filtered.filter((item) => item.portalStatus === value).length;
  const activeTelemetry = filtered.filter((item) => item.telemetryState === "ACTIVE").length;
  const waitingTelemetry = filtered.filter((item) => item.telemetryState === "WAITING_FIRST_SIGNAL").length;
  const cardData = useMemo(() => getTelemetryCardData(filtered), [filtered]);
  const originSample = useMemo(() => aggregateCurrentPlaybackOrigins(filtered), [filtered]);
  const originCounts = originSample.counts;
  const originReported = originSample.total - originCounts.unknown;
  const originSegments = [
    { label:"Local", value:originCounts.local, color:"#34d399" },
    { label:"Remota", value:originCounts.remote, color:"#ff647c" },
    { label:"Remota (fallback)", value:originCounts.fallback, color:"#f8c963" },
    { label:"Híbrida", value:originCounts.mixed, color:"#a78bfa" },
    { label:"Não medida", value:originCounts.unknown, color:"#7188ad" },
  ];
  const statusSegments = [{ label: "Online", value: countStatus("ONLINE"), color: "#34d399" }, { label: "Atenção", value: countStatus("ATTENTION"), color: "#f8c963" }, { label: "Offline", value: countStatus("OFFLINE"), color: "#7188ad" }];
  const clearFilters = () => { setSearch(""); setClientId("all"); setScreenId("all"); setStatus("all"); setSource("all"); setVersion("all"); };
  const reportScreens = filtered.filter((item) => {
    if (reportScope === "client" && item.clientId !== reportTarget) return false;
    if (reportScope === "screen" && `${item.clientId}:${item.id}` !== reportTarget) return false;
    return true;
  });
  const generatePdfReport = async () => {
    const ordered = [...reportScreens].sort((left, right) => compareTelemetryScreens(left, right, now));
    if (!ordered.length) { window.alert("Nenhuma tela corresponde ao escopo, período e filtros selecionados."); return; }
    const reportClientId = ordered.every((item) => item.clientId === ordered[0].clientId) ? ordered[0].clientId : null;
    const reportClient = clients.find((item) => item.id === reportClientId);
    const rows = ordered.map((item) => ({
      name: item.name || item.code || item.id,
      clientName: item.clientName,
      status: item.portalStatus,
      lastCommunication: formatRelativeCommunication(lastCommunication(item), now),
      telemetry: telemetryLabel(item, now),
      cache: cacheStatus(item) ? `${cacheLabel(item)}${measured(item.cachedItems) && measured(item.totalCacheableItems) ? ` ${item.cachedItems}/${item.totalCacheableItems}` : ""}` : cacheLabel(item),
      version: appVersion(item),
      contentType:getPlaybackPresentation(item).contentType,
      origin:getPlaybackPresentation(item).originLabel,
      activeTimeMs: (!isBasicTelemetry(item.telemetry) && item.telemetry?.schemaVersion >= 3 && measured(item.telemetry?.session?.uptimeSeconds)) ? Number(item.telemetry.session.uptimeSeconds) * 1000 : null,
    }));
    const reportHistory = await readTelemetryHistory(db, ordered, historicalRange);
    const historyByScreen = new Map(reportHistory.byScreen.map((item) => [`${item.clientId}/${item.screenId}`, item]));
    rows.forEach((row, index) => {
      const item = ordered[index];
      const history = historyByScreen.get(`${item.clientId}/${item.id}`);
      row.history = history?.hasData ? { ...history.totals, measurementSource:history.measurementSources.join(", ") || "Não informada", lastMeasurementAt:history.lastMeasurementAt } : null;
    });
    const html = renderTelemetryPdfReport({
      rows,
      clientName: reportClient?.name || (reportScope === "screen" ? ordered[0].clientName : "Todos os clientes"),
      clientLogoUrl: reportClient?.logoUrl || "",
      totemLogoUrl: new URL(totemLogo, window.location.origin).href,
      totemIconUrl: new URL("/logo.png", window.location.origin).href,
      generatedAt: now,
      periodLabel: `${historicalRange.start} a ${historicalRange.end}`,
      historicalSummary: reportHistory.hasData ? reportHistory.totals : null,
      missingDateKeys: reportHistory.missingDateKeys,
    });
    const popup = window.open("", "_blank");
    if (!popup) { window.alert("O navegador bloqueou a janela do relatório. Libere pop-ups e tente novamente."); return; }
    popup.opener = null;
    popup.document.write(html);
    popup.document.close();
  };

  if (loading) return <section className="telemetry-page"><div className="telemetry-state">Carregando telemetria…</div></section>;
  return <section className="telemetry-page telemetry-v2" onClickCapture={(event) => { if (selected && !event.target.closest(".telemetry-detail")) { event.stopPropagation(); setSelectedKey(null); } }}>
    <header className="telemetry-v2-header"><div><span>MONITORAMENTO OPERACIONAL</span><h1>Telemetria das Telas</h1><p>Acompanhe em tempo real o desempenho, rede, cache e reprodução das suas telas.</p></div><div className="telemetry-v2-header-actions"><div className="telemetry-report-controls"><select aria-label="Escopo do relatório" value={reportScope} onChange={(event) => { setReportScope(event.target.value); setReportTarget(""); }}><option value="general">Relatório geral</option><option value="client">Por cliente</option><option value="screen">Por tela</option></select>{reportScope === "client" && <select aria-label="Cliente do relatório" value={reportTarget} onChange={(event) => setReportTarget(event.target.value)}><option value="">Selecione o cliente</option>{clients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}{reportScope === "screen" && <select aria-label="Tela do relatório" value={reportTarget} onChange={(event) => setReportTarget(event.target.value)}><option value="">Selecione a tela</option>{[...enriched].sort((left, right) => compareTelemetryScreens(left, right, now)).map((item) => <option key={`${item.clientId}-${item.id}`} value={`${item.clientId}:${item.id}`}>{item.name || item.code || item.id} - {item.clientName}</option>)}</select>}<button onClick={generatePdfReport}><FileText size={17} />Gerar PDF</button></div><select aria-label="Período histórico" value={period} onChange={(event) => setPeriod(event.target.value)}><option value="today">Hoje</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option><option value="custom">Personalizado</option></select>{period === "custom" && <div className="telemetry-history-custom"><input aria-label="Início do período" type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /><input aria-label="Fim do período" type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></div>}<b><i />Atualização em tempo real</b></div></header>
    {error && <div className="telemetry-state error"><strong>Erro de leitura</strong><span>{error}</span></div>}
    <div className="telemetry-main-filters"><select value={clientId} onChange={(event) => { setClientId(event.target.value); setScreenId("all"); }}><option value="all">Todos os clientes</option>{clients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select value={screenId} onChange={(event) => setScreenId(event.target.value)}><option value="all">Todas as telas</option>{enriched.filter((item) => clientId === "all" || item.clientId === clientId).map((item) => <option key={`${item.clientId}-${item.id}`} value={item.id}>{item.name || item.code || item.id}</option>)}</select><select value={source} onChange={(event) => setSource(event.target.value)}><option value="all">Todas as origens</option><option value="local">Local</option><option value="remote">Remota</option><option value="fallback">Remota (fallback)</option><option value="mixed">Híbrida</option><option value="unknown">Não medida</option></select><select value={version} onChange={(event) => setVersion(event.target.value)}><option value="all">Todas as versões</option>{versions.map((item) => <option key={item}>{item}</option>)}</select></div>
    <details className="telemetry-config"><summary>Ativação piloto <b>{config.enabled ? "ATIVA" : "DESATIVADA"}</b></summary><p>A coleta só funciona quando a flag está ativa e o dispositivo corresponde à allowlist.</p><label>Screen IDs piloto<textarea value={configDraft} onChange={(event) => setConfigDraft(event.target.value)} placeholder="Um screenId por linha" /></label><div><button disabled={configSaving} onClick={() => savePilotConfig(config.enabled)}>Salvar allowlist</button><button className={config.enabled ? "danger" : "enable"} disabled={configSaving} onClick={() => savePilotConfig(!config.enabled)}>{config.enabled ? "Desativar telemetria" : "Ativar somente allowlist"}</button></div></details>
    <section className="telemetry-current-session" aria-labelledby="telemetry-current-title"><h2 id="telemetry-current-title">Sessão atual</h2><p>Último estado recebido em tempo real; telas offline podem apresentar o último snapshot conhecido.</p><div className="telemetry-primary-kpis"><MetricCard icon={<Monitor />} title="Telas online" value={`${countStatus("ONLINE")} de ${filtered.length}`} detail={`${countStatus("ATTENTION")} em atenção · ${countStatus("OFFLINE")} offline`} tone="green" /><MetricCard icon={<Wifi />} title="Internet total do aplicativo (RX + TX)" value={metrics.networkScreens ? formatBytes(metrics.appInternetTotalBytes) : EMPTY} detail={metrics.networkScreens ? `Recebido (RX) ${formatBytes(metrics.appInternetReceivedBytes)} · Enviado (TX) ${formatBytes(metrics.appInternetSentBytes)} · inclui Firebase, APIs, downloads, mídia remota e dados dinâmicos` : "Não instrumentado"} /><MetricCard icon={<Download />} title="Tráfego evitado pelo cache" value={metrics.avoidedScreens ? formatBytes(metrics.trafficAvoidedBytes) : EMPTY} detail={metrics.avoidedScreens ? `Dado atual de ${metrics.avoidedScreens} tela(s) online · equivalente ao reutilizado do cache` : "Não instrumentado"} tone="cyan" /><MetricCard icon={<Database />} title="Cache hit rate" value={cacheTotal ? `${Math.round(metrics.cacheHits * 100 / cacheTotal)}%` : EMPTY} detail={cacheTotal ? `${metrics.cacheHits} hits · ${metrics.cacheMisses} misses · ${metrics.cacheRateScreens} tela(s) online` : metrics.cacheRateScreens ? "Nenhuma reprodução cacheável" : "Não instrumentado"} tone="green" /><MetricCard icon={<AlertTriangle />} title="Falhas de mídia" value={cacheFailureSummary.value} detail={cacheFailureSummary.detail} tone="red" /></div></section>
    <section className="telemetry-history-summary" aria-labelledby="telemetry-history-title"><div className="telemetry-history-heading"><div><h2 id="telemetry-history-title">Histórico do período</h2><p>{historicalRange.start} a {historicalRange.end} · resumos diários persistidos, independentes do status online atual.</p></div><small>{historyState.estimatedReads || 0} documento(s) diário(s) lido(s)</small></div>{historyState.status === "loading" ? <div className="telemetry-state">Carregando histórico…</div> : historyState.status === "permission-denied" ? <div className="telemetry-state error"><strong>Permissão insuficiente</strong><span>As Rules atuais não permitem consultar o histórico para este escopo.</span></div> : historyState.status === "error" ? <div className="telemetry-state error"><strong>Erro ao carregar histórico</strong><span>Tente novamente sem alterar os dados atuais.</span></div> : historyState.status === "empty" ? <div className="telemetry-state"><strong>Sem histórico no período</strong><span>Nenhum resumo diário foi encontrado. Isso não representa consumo ou tempo zero.</span></div> : <><div className="telemetry-primary-kpis"><MetricCard icon={<Wifi />} title="Internet histórica (RX + TX)" value={formatBytes(historical.internetTotalBytes)} detail={`RX ${formatBytes(historical.internetRxBytes)} · TX ${formatBytes(historical.internetTxBytes)}`} /><MetricCard icon={<Download />} title="Downloads reais de mídia" value={formatBytes(historical.mediaDownloadedBytes)} detail="Bytes de mídia efetivamente baixados" tone="cyan" /><MetricCard icon={<Database />} title="Economia estimada pelo cache" value={formatBytes(historical.cacheReusedBytes)} detail={historical.cacheHitRate === null ? "Sem reproduções cacheáveis" : `Cache hit rate ${(historical.cacheHitRate * 100).toLocaleString("pt-BR", { maximumFractionDigits:1 })}%`} tone="green" /><MetricCard icon={<Clock3 />} title="Funcionamento observado" value={fmtDuration(historical.observedUptimeSeconds * 1000)} detail={`Reprodução comprovada ${fmtDuration(historical.provedPlaybackSeconds * 1000)}`} /><MetricCard icon={<AlertTriangle />} title="Sessões e interrupções" value={`${historical.sessionCount} sessão(ões)`} detail={`${historical.failureCount} falha(s) · ${historical.unknownInterruptionCount} interrupção(ões) desconhecida(s)`} tone="red" /></div>{historyState.missingScreenDays > 0 && <p className="telemetry-history-gaps"><AlertTriangle size={16} />Há {historyState.missingScreenDays} combinação(ões) de tela/dia sem dados. Dias totalmente ausentes: {historyState.missingDateKeys.join(", ") || "nenhum"}. Esses períodos não entram nos totais.</p>}<div className="telemetry-history-chart" role="img" aria-label="Evolução diária do consumo total de internet">{historyState.rows.map((item) => { const maximum = Math.max(1, ...historyState.rows.map((row) => row.internetRxBytes + row.internetTxBytes)); const total = item.internetRxBytes + item.internetTxBytes; return <div key={`${item.clientId}-${item.screenId}-${item.dateKey}`} title={`${item.dateKey}: ${formatBytes(total)}`}><i style={{ height:`${Math.max(3, total * 100 / maximum)}%` }} /><span>{item.dateKey.slice(5)}</span></div>; })}</div></>}</section>
    {historyState.status === "ready" && <p className="telemetry-history-gaps">Cobertura: {historyState.measuredScreenDays || 0} de {historyState.totalScreenDays || 0} tela/dia com medição de rede · Última medição: {historyState.lastMeasurementAt ? new Date(historyState.lastMeasurementAt).toLocaleString("pt-BR") : "Não medido"} · RX {measuredBytes(historical.internetRxBytes)} · TX {measuredBytes(historical.internetTxBytes)} · Reprodução {measuredDuration(historical.provedPlaybackSeconds)}</p>}
    <nav className="telemetry-section-nav"><button onClick={() => scrollToTelemetry("telemetry-overview")}>Visão Geral</button><button onClick={() => scrollToTelemetry("telemetry-screens")}>Telas</button><button onClick={() => scrollToTelemetry("telemetry-traffic")}>Consumo de Mídia</button><button onClick={() => scrollToTelemetry("telemetry-cache")}>Cache</button><button onClick={() => scrollToTelemetry("telemetry-status")}>Rede e Conexão</button><button onClick={() => scrollToTelemetry("telemetry-events")}>Eventos e Logs</button></nav>
    <div className="telemetry-overview-grid" id="telemetry-overview"><article className="telemetry-visual-card"><h2>Origem efetiva atual</h2>{originSample.total ? <Donut segments={originSegments} centerValue={originReported.toLocaleString("pt-BR")} caption="Com origem medida" /> : <div className="telemetry-chart-empty"><Activity /><strong>Nenhuma tela online</strong><span>A origem aparecerá quando uma tela estiver reproduzindo.</span></div>}</article><article className="telemetry-visual-card traffic-chart-card" id="telemetry-traffic"><h2>Resumo de tráfego — schema 4 atual</h2>{metrics.currentSchema4Screens ? <TrafficComparison metrics={metrics} /> : <div className="telemetry-chart-empty"><Activity /><strong>Não instrumentado</strong><span>Nenhuma tela online possui snapshot schema 4 válido.</span></div>}</article><article className="telemetry-visual-card" id="telemetry-status"><h2>Status das telas</h2><Donut segments={statusSegments} centerValue={filtered.length} caption="Telas monitoradas" /></article></div>
    <div className="telemetry-secondary-kpis"><MetricCard icon={<Clock3 />} title="Tempo ativo do Player" value={cardData.activeScreens ? fmtDuration(cardData.activeTimeMs) : EMPTY} detail={cardData.activeScreens ? `${cardData.activeScreens} tela(s) com tempo ativo reportado` : "Não instrumentado"} /><MetricCard icon={<Download />} title="Downloads de mídia acumulados" value={metrics.downloadedScreens ? formatBytes(metrics.mediaDownloadedBytes) : EMPTY} detail={metrics.downloadedScreens ? `${metrics.downloadedScreens} tela(s) schema 4 online · timestamp individual não disponível` : "Último download de mídia: não disponível"} tone="cyan" /><MetricCard icon={<Database />} title="Itens em cache" value={cardData.cacheScreens ? cardData.cacheItems.toLocaleString("pt-BR") : EMPTY} detail={cardData.cacheScreens ? `Último estado conhecido de ${cardData.cacheScreens} tela(s)${cardData.cacheOfflineScreens ? ` · ${cardData.cacheOfflineScreens} offline` : ""}` : "Nenhum dado de cache disponível"} tone="green" /><MetricCard icon={<RefreshCw />} title="Versão mais recente reportada" value={cardData.latestVersionScreen ? appVersion(cardData.latestVersionScreen) : EMPTY} detail={cardData.latestVersionScreen ? `${cardData.versionCount} tela(s) nesta versão · mais instalada: ${cardData.mostInstalledVersion} (${cardData.mostInstalledCount})` : "Versão ainda não informada"} /></div>
    <BasicHistoryPanel
      clients={clients}
      screens={screens}
      scopeClientId={clientId}
    />
    <section className={`telemetry-v2-activity${activityExpanded ? " is-expanded" : ""}`} aria-labelledby="telemetry-activity-title">
      <div className="telemetry-v2-activity-heading"><div><h2 id="telemetry-activity-title"><Activity size={20} />Histórico de atividade das telas</h2><p>Visualize somente os períodos comprovados por eventos enviados pela Telemetria V2-A.</p></div><button type="button" onClick={() => setActivityExpanded((value) => !value)}>{activityExpanded ? "Recolher timeline detalhada" : "Ver timeline detalhada"}</button></div>
      <div className="telemetry-v2-activity-filters">
        <label><span>Cliente</span><select value={activityClientId} onChange={(event) => { setActivityClientId(event.target.value); setActivityScreenId("all"); }}><option value="all">Todos os clientes</option>{activityClients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label><span>Tela</span><select value={activityScreenId} onChange={(event) => setActivityScreenId(event.target.value)}><option value="all">Todas as telas</option>{activityScreens.map((item) => <option key={`${item.clientId}-${item.id}`} value={item.id}>{item.name || item.code || item.id}</option>)}</select></label>
        <label><span>Período</span><select value={activityPeriod} onChange={(event) => setActivityPeriod(event.target.value)}><option value="day">Dia</option><option value="week">Semana</option><option value="month">Mês</option></select></label>
        <label><span>Data</span><input type="date" value={activityDate} onChange={(event) => setActivityDate(event.target.value)} /></label>
      </div>
      {activityExpanded &&
        activityLoadState.key === activityStableQueryKey &&
        activityLoadState.status === "loading" &&
        <p role="status">Carregando histórico de atividades...</p>}
      {activityExpanded &&
        activityLoadState.key === activityStableQueryKey &&
        ["partial", "error"].includes(activityLoadState.status) &&
        <p role="status" className="telemetry-history-gaps">
          Consulta incompleta. Alguns registros podem estar indisponíveis.
        </p>}
      <div className="telemetry-v2-activity-summary"><article><span>Reprodução comprovada</span><strong>{activityPeriods.length ? fmtDuration(activitySummary.totalActiveMs) : EMPTY}</strong></article><article><span>Tempo online comprovado</span><strong>{activitySummary.onlinePeriods ? fmtDuration(activitySummary.totalOnlineMs) : EMPTY}</strong></article><article><span>Tempo offline comprovado</span><strong>{activitySummary.offlinePeriods ? fmtDuration(activitySummary.totalOfflineMs) : EMPTY}</strong></article><article><span>Última interrupção</span><strong>{activitySummary.lastDeactivationAtMs ? new Date(activitySummary.lastDeactivationAtMs).toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" }) : EMPTY}</strong></article></div>
      {!activityPeriods.length ? <div className="telemetry-v2-activity-empty"><Activity /><strong>Aguardando dados da Telemetria V2-A</strong><span>O histórico será exibido quando existirem eventos reais e fechados no período selecionado.</span></div> : activityExpanded && <div className="telemetry-v2-activity-details">
        <div className="telemetry-v2-activity-legend"><span><i className="active" />Online / Ativa</span><span><i className="offline" />Offline / Interrompida</span><span><i className="idle" />Sem reprodução</span><span><i className="attention" />Atenção</span></div>
        <div className="telemetry-v2-activity-timeline-scroll"><div className="telemetry-v2-activity-timeline">{activityPeriods.map((item) => <i key={item.id} className={activityTone(item.state)} style={{ width:`${Math.max(1.5, item.durationMs * 100 / Math.max(1, activityRange.endMs - activityRange.startMs))}%` }} title={`${activityDomainLabel(item.domain)}: ${activityStateLabel(item.state)} · ${fmtDuration(item.durationMs)}`} />)}</div></div>
        <div className="telemetry-v2-activity-detail-grid"><article><span>Tempo ligado</span><strong>{fmtDuration(activitySummary.totalActiveMs)}</strong><small>{activitySummary.activePeriods} período(s)</small></article><article><span>Tempo desligado</span><strong>{fmtDuration(activitySummary.totalOfflineMs)}</strong><small>{activitySummary.offlinePeriods} período(s)</small></article><article><span>Primeira ativação</span><strong>{activitySummary.firstActivationAtMs ? new Date(activitySummary.firstActivationAtMs).toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" }) : EMPTY}</strong></article><article><span>Última desativação</span><strong>{activitySummary.lastDeactivationAtMs ? new Date(activitySummary.lastDeactivationAtMs).toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" }) : EMPTY}</strong></article></div>
        <div className="telemetry-v2-activity-table"><div className="head"><span>Início</span><span>Fim</span><span>Duração</span><span>Status</span></div>{activityPeriods.map((item) => <div key={item.id}><span>{new Date(item.startMs).toLocaleString("pt-BR")}</span><span>{new Date(item.endMs).toLocaleString("pt-BR")}</span><span>{fmtDuration(item.durationMs)}</span><span><i className={activityTone(item.state)} />{activityStateLabel(item.state)}<small className="rc3-activity-domain">{activityDomainLabel(item.domain)}</small></span></div>)}</div>
        <p className="telemetry-v2-activity-copy">Os totais incluem exclusivamente intervalos encerrados por eventos reais. Lacunas e o último evento sem sucessor não são contabilizados.</p>
      </div>}
    </section>
    <section className="telemetry-screens-section" id="telemetry-screens"><div className="telemetry-table-toolbar"><div><h2>Telas</h2><p>Status, reprodução, cache e comunicação em uma visão operacional.</p></div><label><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nome, cliente ou local…" /></label><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Todos os status</option><option value="ONLINE">Online</option><option value="ATTENTION">Atenção</option><option value="OFFLINE">Offline</option></select><button className="telemetry-clear" onClick={clearFilters}><X size={16} />Limpar filtros</button></div>
      {!filtered.length ? <div className="telemetry-state"><strong>Sem telas para os filtros selecionados</strong><span>Ajuste ou limpe os filtros para visualizar outros dispositivos.</span></div> : <div className="telemetry-table-v2"><div className="head"><span>Status</span><span>Nome da tela</span><span>Cliente / local</span><span>Reprodução atual</span><span>Tipo / origem</span><span>Downloads de mídia</span><span>Última comunicação</span><span>Telemetria</span><span>Versão do app</span></div>{filtered.map((item) => { const playback = getPlaybackPresentation(item); const badge = getPlaybackBadge(item); return <button key={`${item.clientId}-${item.id}`} onClick={() => setSelectedKey(`${item.clientId}/${item.id}`)}><span><i className={`screen-state-dot ${item.portalStatus.toLowerCase()}`} />{STATUS_LABELS[item.portalStatus]}</span><span><strong>{item.name || item.code || item.id}</strong><small>{item.currentPlaylistName || item.telemetry?.current?.playlistId || "Playlist não informada"}</small></span><span><strong>{item.clientName}</strong><small>{item.location || "Local não informado"} · Vinculada desde: {linkedAtForScreen(item, bindings) ? new Date(timestampMs(linkedAtForScreen(item, bindings))).toLocaleDateString("pt-BR") : EMPTY}</small></span><span><strong>{item.nowPlayingTitle || item.telemetry?.current?.currentItemId || "Não informado"}</strong><small>{item.telemetry?.schemaVersion >= 3 && item.nowPlayingTitle ? "Último registro do Player · " : ""}{item.nowPlayingIndex && item.nowPlayingTotal ? `Item ${item.nowPlayingIndex}/${item.nowPlayingTotal}` : "Posição não informada"}</small></span><span className="telemetry-origin-cell"><b className={`origin-badge ${badge.className}`}>{badge.label}</b><small>{cacheLabel(item)}</small></span><span>{mediaCounters(item) ? fmtBytes(mediaCounters(item).bytesDownloaded) : EMPTY}</span><span>{formatRelativeCommunication(lastCommunication(item), now)}</span><span>{telemetryLabel(item, now)}</span><span className="telemetry-app-version">{appVersion(item)}</span></button>; })}</div>}
    </section>
    <section className="telemetry-events-summary" id="telemetry-events"><h2>Eventos e Logs</h2><p>Selecione uma tela na tabela para visualizar os eventos recentes disponíveis.</p><div><span>Telemetria ativa <b>{activeTelemetry}</b></span><span>Aguardando primeiro sinal <b>{waitingTelemetry}</b></span><span>Dados desatualizados <b>{filtered.filter((item) => item.telemetryState === "STALE").length}</b></span></div></section>
    {selected && <div className="telemetry-detail"><button className="close" onClick={() => setSelectedKey(null)}>Fechar</button><span>{selected.clientName}</span><h2>{selected.name || selected.code || selected.id}</h2><div className="detail-grid"><p><b>Status da tela</b>{STATUS_LABELS[selected.portalStatus]}</p><p><b>Última comunicação</b>{formatRelativeCommunication(lastCommunication(selected), now)}</p><p><b>Status da telemetria</b>{telemetryLabel(selected, now)}</p><p><b>Vinculada desde</b>{linkedAtForScreen(selected, bindings) ? new Date(timestampMs(linkedAtForScreen(selected, bindings))).toLocaleString("pt-BR") : EMPTY}</p><p><b>Início da sessão</b>{formatSessionStartedAt(
          isBasicTelemetry(selected.telemetry)
            ? (isBasicIdentityValid(selected) ? selected.telemetry.session?.startedAt : null)
            : selected.telemetry?.session?.sessionStartedAt
        )}</p><p><b>Tempo ativo</b>{!isBasicTelemetry(selected.telemetry) && selected.telemetry?.schemaVersion >= 3 && measured(selected.telemetry?.session?.uptimeSeconds) ? fmtDuration(Number(selected.telemetry.session.uptimeSeconds) * 1000) : EMPTY}</p><p><b>Estado do Player</b>{selected.telemetry?.player?.state || EMPTY}</p><p><b>Conectividade</b>{isBasicTelemetry(selected.telemetry)
          ? (isBasicIdentityValid(selected) ? selected.telemetry.connection?.state || EMPTY : EMPTY)
          : selected.telemetry?.schemaVersion >= 3 ? selected.telemetry?.current?.networkStatus || EMPTY : EMPTY}</p><p><b>Último heartbeat</b>{isBasicTelemetry(selected.telemetry)
          ? (basicHeartbeatMs(selected) ? formatRelativeCommunication(basicHeartbeatMs(selected), now) : EMPTY)
          : selected.telemetry?.schemaVersion >= 3 && timestampMs(selected.telemetry?.session?.lastHeartbeatAt)
            ? formatRelativeCommunication(selected.telemetry.session.lastHeartbeatAt, now)
            : EMPTY}</p><p><b>Último dado de telemetria</b>{timestampMs(selected.telemetryUpdatedAt) ? formatRelativeCommunication(selected.telemetryUpdatedAt, now) : "Aguardando dados"}</p><p><b>Versão do app</b>{appVersion(selected)}</p><p><b>Tipo de conteúdo</b>{getPlaybackPresentation(selected).contentType}</p><p><b>Origem efetiva</b>{getPlaybackPresentation(selected).originLabel}</p><p><b>Cache</b>{cacheStatus(selected) ? `${cacheLabel(selected)} ${selected.cachedItems || 0}/${selected.totalCacheableItems || 0}` : cacheLabel(selected)}</p><p><b>Dispositivo</b>{bindingForScreen(selected, bindings)?.deviceId || selected.connectedDeviceId || selected.activeDeviceId || EMPTY}</p><p><b>Item atual</b>{selected.nowPlayingIndex && selected.nowPlayingTotal ? `${selected.nowPlayingIndex}/${selected.nowPlayingTotal}` : EMPTY}</p></div><h3>Tráfego e cache</h3><div className="detail-grid"><p title="Inclui Firebase, APIs, downloads, mídia remota e dados dinâmicos."><b>Internet total do aplicativo (RX + TX)</b>{trafficSnapshot(selected)?.networkMeasurementSupported ? formatBytes(Number(trafficSnapshot(selected).appInternetReceivedBytes) + Number(trafficSnapshot(selected).appInternetSentBytes)) : "Não instrumentado"}</p><p><b>Recebido (RX)</b>{trafficSnapshot(selected)?.networkMeasurementSupported ? trafficValue(selected, "appInternetReceivedBytes") : "Não instrumentado"}</p><p><b>Enviado (TX)</b>{trafficSnapshot(selected)?.networkMeasurementSupported ? trafficValue(selected, "appInternetSentBytes") : "Não instrumentado"}</p><p><b>Reutilizado do cache</b>{trafficValue(selected, "localMediaReusedBytes")}</p><p><b>Tráfego evitado</b>{trafficValue(selected, "trafficAvoidedBytes")}</p><p><b>Cache hit rate</b>{trafficSnapshot(selected) ? trafficSnapshot(selected).cacheHitRate === null ? "Sem reproduções cacheáveis" : `${(trafficSnapshot(selected).cacheHitRate * 100).toLocaleString("pt-BR", { maximumFractionDigits:1 })}%` : "Não instrumentado"}</p><p><b>Downloads de mídia</b>{trafficValue(selected, "mediaDownloadedBytes")}</p><p><b>Modo de falha do cache</b>{getCacheFailureDiagnostic(selected).label}</p><p><b>Quantidade de falhas</b>{getCacheFailureDiagnostic(selected).instrumented ? getCacheFailureDiagnostic(selected).count : "Não instrumentado"}</p><p><b>Códigos de falha</b>{getCacheFailureDiagnostic(selected).instrumented ? getCacheFailureDiagnostic(selected).codes.join(", ") || "Nenhum" : "Não instrumentado"}</p></div><h3>Eventos recentes</h3><div className="telemetry-events"><p className="empty-copy">A telemetria envia contadores agregados, sem logs individuais de reprodução.</p></div></div>}
  </section>;
}
