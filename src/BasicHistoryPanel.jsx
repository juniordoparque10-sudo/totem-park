import { useEffect, useMemo, useRef, useState } from "react";
import { doc, getDocFromServer } from "firebase/firestore";
import { Activity, RefreshCw } from "lucide-react";
import { db } from "./firebase";
import "./telemetry-basic-history.css";

const SLOT_COUNT = 288;
const MAX_SCREENS = 100;

const LABELS = {
  ONLINE: "Online",
  ATTENTION: "Em atenção",
  OFFLINE: "Sem comunicação",
  UNKNOWN: "Não classificado",
  MISSING: "Não observado",
  FUTURE: "Horário futuro",
  ERROR: "Consulta indisponível"
};

function today() {
  return new Date(Date.now() - 10800000)
    .toISOString().slice(0, 10);
}

function keyFor(screen) {
  return JSON.stringify([screen.clientId, screen.id]);
}

function slotTime(index) {
  const minutes = index * 5;

  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function readSlots(payload, screen, date) {
  if (!payload) return {};

  if (
    payload.schemaVersion !== 1 ||
    payload.profile !== "BASIC_HISTORY" ||
    payload.clientId !== screen.clientId ||
    payload.screenId !== screen.id ||
    payload.dateKey !== date ||
    payload.intervalMs !== 300000
  ) {
    throw new Error("Histórico incompatível");
  }

  const slots = {};

  for (const [key, value] of Object.entries(payload.slots || {})) {
    const index = Number(key);

    if (
      Number.isInteger(index) &&
      index >= 0 &&
      index < SLOT_COUNT &&
      String(index) === key &&
      ["ONLINE", "OFFLINE", "ATTENTION", "UNKNOWN"].includes(value.state)
    ) {
      slots[index] = value;
    }
  }

  return slots;
}

function summarize(slots) {
  const counts = {
    ONLINE: 0,
    OFFLINE: 0,
    ATTENTION: 0,
    UNKNOWN: 0
  };

  for (const value of Object.values(slots)) {
    counts[value.state]++;
  }

  const classified =
    counts.ONLINE + counts.OFFLINE + counts.ATTENTION;

  return {
    ...counts,
    classified,
    observed: Object.keys(slots).length,
    rate: classified
      ? counts.ONLINE / classified * 100
      : null
  };
}

function Timeline({ row, date }) {
  const summary = summarize(row.slots);

  const start = Date.parse(
    `${date}T00:00:00-03:00`
  );

  const currentSlot = Math.floor(
    (Date.now() - start) / 300000
  );

  return (
    <article className="basic-history-row">
      <header>
        <div>
          <strong>{row.name}</strong>
          <small>{row.clientName}</small>
        </div>
        <b>
          {row.error
            ? "Consulta indisponível"
            : summary.rate === null
              ? "Sem amostras válidas"
              : `${summary.rate.toLocaleString("pt-BR", {
                  maximumFractionDigits: 1
                })}% online`}
        </b>
      </header>

      <div
        className="basic-history-timeline"
        role="img"
        aria-label={`Histórico de comunicação de ${row.name}`}
      >
        {Array.from({ length: SLOT_COUNT }, (_, index) => {
          const sample = row.slots[index];

          const state = row.error
            ? "ERROR"
            : sample?.state ||
              (index > currentSlot ? "FUTURE" : "MISSING");

          return (
            <i
              key={index}
              className={`basic-slot ${state.toLowerCase()}`}
              title={`${slotTime(index)}: ${LABELS[state]}${sample?.observedAtMs
                ? ` · Observação: ${new Date(sample.observedAtMs).toLocaleTimeString("pt-BR", { timeZone: "America/Fortaleza" })}`
                : ""}`}
            />
          );
        })}
      </div>

      <div className="basic-history-axis">
        <span>00h</span>
        <span>06h</span>
        <span>12h</span>
        <span>18h</span>
        <span>24h</span>
      </div>

      <div className="basic-history-row-stats">
        <span>{summary.ONLINE} online</span>
        <span>{summary.ATTENTION} em atenção</span>
        <span>{summary.OFFLINE} sem comunicação</span>
        <span>{summary.UNKNOWN} não classificadas</span>
      </div>
    </article>
  );
}

export default function BasicHistoryPanel({
  clients = [],
  screens = [],
  scopeClientId = "all"
}) {
  const [expanded, setExpanded] = useState(false);
  const [clientId, setClientId] = useState("all");
  const [screenId, setScreenId] = useState("all");
  const [date, setDate] = useState(today);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const requestId = useRef(0);

  const scopedClients = useMemo(() =>
    clients.filter(client =>
      scopeClientId === "all" ||
      client.id === scopeClientId
    ),
    [clients, scopeClientId]
  );

  const eligibleScreens = useMemo(() =>
    screens.filter(screen =>
      (scopeClientId === "all" ||
        screen.clientId === scopeClientId) &&
      (clientId === "all" ||
        screen.clientId === clientId)
    ).sort((a, b) =>
      String(a.name || a.id).localeCompare(
        String(b.name || b.id),
        "pt-BR"
      )
    ),
    [screens, clientId, scopeClientId]
  );

  const selectedScreens = eligibleScreens.filter(screen =>
    screenId === "all" || keyFor(screen) === screenId
  );

  const scopeKey = JSON.stringify([
    date,
    selectedScreens.map(keyFor).sort()
  ]);

  useEffect(() => {
    setClientId("all");
    setScreenId("all");
  }, [scopeClientId]);

  useEffect(() => {
    return () => { requestId.current++; };
  }, []);

  function reset() {
    requestId.current++;
    setLoading(false);
    setResult(null);
    setMessage("");
  }

  async function load() {
    if (!expanded || loading) return;

    if (!date || date > today()) {
      setMessage("Selecione uma data válida.");
      return;
    }

    if (!selectedScreens.length) {
      setMessage("Nenhuma tela no escopo selecionado.");
      return;
    }

    if (selectedScreens.length > MAX_SCREENS) {
      setMessage("Selecione um cliente ou uma tela para limitar a consulta.");
      return;
    }

    const id = ++requestId.current;

    setLoading(true);
    setMessage("");
    setResult(null);

    const rows = [];

    try {
      for (
        let offset = 0;
        offset < selectedScreens.length;
        offset += 10
      ) {
        if (requestId.current !== id) return;

        const batch = selectedScreens.slice(
          offset, offset + 10
        );

        const group = await Promise.all(
          batch.map(async screen => {
            const row = {
              key: keyFor(screen),
              name: screen.name || screen.code || screen.id,
              clientName: screen.clientName || "",
              slots: {},
              error: false
            };

            try {
              const snapshot = await getDocFromServer(
                doc(
                  db,
                  "clients", screen.clientId,
                  "screens", screen.id,
                  "telemetryBasicDaily", date
                )
              );

              row.slots = readSlots(
                snapshot.exists() ? snapshot.data() : null,
                screen,
                date
              );
            } catch {
              row.error = true;
            }

            return row;
          })
        );

        rows.push(...group);
      }

      if (requestId.current !== id) return;

      setResult({ key: scopeKey, rows });
    } finally {
      if (requestId.current === id) {
        setLoading(false);
      }
    }
  }

  const visibleRows =
    result?.key === scopeKey ? result.rows : [];

  const totals = visibleRows.reduce((sum, row) => {
    const values = summarize(row.slots);

    for (const key of [
      "ONLINE", "OFFLINE", "ATTENTION",
      "UNKNOWN", "classified", "observed"
    ]) {
      sum[key] += values[key];
    }

    return sum;
  }, {
    ONLINE: 0,
    OFFLINE: 0,
    ATTENTION: 0,
    UNKNOWN: 0,
    classified: 0,
    observed: 0
  });

  return (
    <section className="telemetry-v2-activity basic-history-panel">
      <div className="telemetry-v2-activity-heading">
        <div>
          <h2><Activity size={20} />Histórico operacional BASIC</h2>
          <p>
            Histórico diário de comunicação das telas.
            Consultas sob demanda, sem monitoramento adicional no navegador.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (expanded) reset();
            setExpanded(value => !value);
          }}
        >
          {expanded ? "Recolher histórico" : "Ver histórico BASIC"}
        </button>
      </div>

      {expanded && (
        <>
          <div className="telemetry-v2-activity-filters">
            <label>
              <span>Cliente</span>
              <select
                value={clientId}
                onChange={event => {
                  reset();
                  setClientId(event.target.value);
                  setScreenId("all");
                }}
              >
                <option value="all">Todos os clientes</option>
                {scopedClients.map(client =>
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                )}
              </select>
            </label>

            <label>
              <span>Tela</span>
              <select
                value={screenId}
                onChange={event => {
                  reset();
                  setScreenId(event.target.value);
                }}
              >
                <option value="all">Todas as telas</option>
                {eligibleScreens.map(screen =>
                  <option key={keyFor(screen)} value={keyFor(screen)}>
                    {screen.name || screen.code || screen.id}
                    {screen.clientName ? ` · ${screen.clientName}` : ""}
                  </option>
                )}
              </select>
            </label>

            <label>
              <span>Data</span>
              <input
                type="date"
                max={today()}
                value={date}
                onChange={event => {
                  reset();
                  setDate(event.target.value);
                }}
              />
            </label>

            <button
              className="basic-history-load"
              type="button"
              disabled={loading}
              onClick={load}
            >
              <RefreshCw size={16} />
              {loading ? "Consultando..." : "Consultar histórico"}
            </button>
          </div>

          {message && <p role="status">{message}</p>}

          {!visibleRows.length && (
            <div className="telemetry-v2-activity-empty">
              <Activity />
              <strong>
                {loading
                  ? "Carregando observações"
                  : "Consulte o histórico do dia"}
              </strong>
              <span>
                Nenhuma consulta automática é realizada.
              </span>
            </div>
          )}

          {visibleRows.length > 0 && (
            <>
              <div className="telemetry-v2-activity-summary">
                <article>
                  <span>Amostras online</span>
                  <strong>
                    {totals.classified
                      ? `${(totals.ONLINE / totals.classified * 100).toLocaleString(
                          "pt-BR", { maximumFractionDigits: 1 }
                        )}%`
                      : "—"}
                  </strong>
                </article>
                <article>
                  <span>Observações válidas</span>
                  <strong>{totals.classified}</strong>
                </article>
                <article>
                  <span>Sem comunicação</span>
                  <strong>{totals.OFFLINE}</strong>
                </article>
                <article>
                  <span>Em atenção</span>
                  <strong>{totals.ATTENTION}</strong>
                </article>
              </div>

              {visibleRows.some(row => row.error) && (
                <p role="status" className="telemetry-history-gaps">
                  Consulta parcial: existem telas com dados indisponíveis.
                </p>
              )}

              {!totals.observed && !visibleRows.some(row => row.error) && (
                <p>Sem histórico BASIC registrado neste dia.</p>
              )}

              <div className="basic-history-legend">
                {Object.entries(LABELS).map(([state, label]) => (
                  <span key={state}>
                    <i className={`basic-slot ${state.toLowerCase()}`} />
                    {label}
                  </span>
                ))}
              </div>

              {visibleRows.map(row =>
                <Timeline key={row.key} row={row} date={date} />
              )}

              <p className="telemetry-v2-activity-copy">
                Amostras de comunicação em intervalos de cinco minutos.
                Os resultados não comprovam funcionamento contínuo,
                reprodução de mídia ou estado físico da TV.
                Horário de Brasília (UTC−3).
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}