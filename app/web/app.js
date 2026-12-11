/* Ascend Discovery demo: reads one saved snapshot per dataset, and a chat agent. No build step. */
const { useState, useEffect, useMemo, useRef, useCallback } = React;
const html = htm.bind(React.createElement);
cytoscape.use(cytoscapeDagre);

const fmt = (n) => (n === null || n === undefined ? "-" : Number(n).toLocaleString());
const pct = (x) => (x === null || x === undefined ? "-" : `${(x * 100).toFixed(x >= 0.995 || x === 0 ? 0 : 1)}%`);
const days = (h) => (h === null || h === undefined ? "-" : `${fmt(Math.round(h / 24))} days`);
const mins = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} sec` : `${Math.round(s)} sec`);

/* "table.column#STATE" (how Discovery names an activity) -> readable parts */
function activity(id) {
  const [base, state] = id.split("#");
  const dot = base.indexOf(".");
  const table = dot >= 0 ? base.slice(0, dot) : "";
  const column = (dot >= 0 ? base.slice(dot + 1) : base).replace(/_/g, " ");
  return { table, column, state: state || "", label: state ? `${column}\n${state.toLowerCase()}` : column };
}

/* ---------------- icons ---------------- */
const I = {
  logo: html`<svg width="26" height="26" viewBox="0 0 32 32"><path d="M16 2 4 7v9c0 7 5 12 12 14 7-2 12-7 12-14V7z" fill="#1f6fd6"/><path d="m10 17 4 4 8-9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  search: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  overview: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
  process: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 11 16.5 7M7.5 13l9 4"/></svg>`,
  rules: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.3 1.3L7 5M3.5 12l1.3 1.3L7 11M3.5 18l1.3 1.3L7 17"/></svg>`,
  graph: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="5" r="2.3"/><circle cx="5" cy="18" r="2.3"/><circle cx="19" cy="18" r="2.3"/><circle cx="12" cy="13" r="1.8"/><path d="M12 7.3v3.9M10.6 14.3l-4 2.4M13.4 14.3l4 2.4"/></svg>`,
  chat: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h16v11H9l-5 4z" stroke-linejoin="round"/></svg>`,
  db: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="5.5" rx="7" ry="2.5"/><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/></svg>`,
  check: html`<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><path d="m5 12 5 5 9-10" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chev: (open) => html`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" style=${{ transform: open ? "rotate(90deg)" : "", transition: "transform .15s" }}><path d="m9 6 6 6-6 6"/></svg>`,
  send: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h13M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  spark: html`<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 6.3L20 10l-5.8 1.7L12 18l-2.2-6.3L4 10l5.8-1.7z"/></svg>`,
  download: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>`,
};

/* The Ascend logo: drop the file at web/assets/ascend-logo.svg (or .png); until then a plain mark. */
const LOGO_FILES = ["/assets/ascend-logo.png", "/assets/ascend-logo.svg"];
function Logo({ size = 22 }) {
  const [i, setI] = useState(0);
  if (i >= LOGO_FILES.length) return html`<svg width=${size} height=${size} viewBox="0 0 32 32"><path d="M16 2 4 7v9c0 7 5 12 12 14 7-2 12-7 12-14V7z" fill="#1f6fd6"/></svg>`;
  return html`<img src=${LOGO_FILES[i]} width=${size} height=${size} alt="Ascend" style=${{ objectFit: "contain" }} onError=${() => setI(i + 1)} />`;
}

const TABS = [
  ["overview", "Overview", I.overview],
  ["process", "Process map", I.process],
  ["rules", "Rules", I.rules],
  ["graph", "Context graph", I.graph],
  ["ask", "Ask Discovery", I.chat],
];

/* ---------------- app shell ---------------- */
function App() {
  const [datasets, setDatasets] = useState([]);
  const [dataset, setDataset] = useState(null);
  const [snap, setSnap] = useState(null);
  const [tab, setTab] = useState(() => location.hash.slice(1) || "overview");
  const [chats, setChats] = useState({});

  useEffect(() => {
    fetch("/api/datasets").then((r) => r.json()).then((d) => {
      setDatasets(d.datasets);
      setDataset(d.datasets[0] || null);
    });
  }, []);
  useEffect(() => {
    if (!dataset) return;
    setSnap(null);
    fetch(`/api/snapshot/${dataset}`).then((r) => r.json()).then(setSnap);
  }, [dataset]);
  useEffect(() => { location.hash = tab; }, [tab]);

  const ov = snap && snap.overview;
  return html`
    <div class="app">
      <aside class="side">
        <div class="brand"><${Logo} size=${28} /><span>Ascend Discovery</span></div>
        <div class="side-label">Explore</div>
        ${TABS.map(([k, label, icon]) => html`<button key=${k} class=${"nav" + (tab === k ? " active" : "")} onClick=${() => setTab(k)}>${icon}${label}</button>`)}
        <div class="side-label">Sources</div>
        <div class="nav" style=${{ cursor: "default" }}>${I.db}<span>${ov ? (ov.source || "").replace(/^(\w+):.*\/([^/]+)$/, "$1 · $2") : "…"}</span></div>
      </aside>
      <main class="main">
        <div class="head">
          <div>
            <h1>${dataset ? `Dataset · ${dataset}` : "Ascend Discovery"}</h1>
            <div class="sub">${ov ? `${ov.tables.length} tables · ${fmt(ov.total_rows)} rows · discovered in ${mins(ov.total_seconds)}` : ""}</div>
          </div>
          <div style=${{ display: "flex", gap: 8 }}>
            <button class="btn" onClick=${() => setTab("ask")}>${I.spark} Ask Discovery</button>
            ${dataset && html`<a class="btn primary" style=${{ textDecoration: "none" }} href=${`/api/snapshot/${dataset}`} download=${`${dataset}_context.json`}>${I.download} Export context</a>`}
          </div>
        </div>
        <nav class="tabs">${TABS.map(([k, label]) => html`<button key=${k} class=${"tab" + (tab === k ? " active" : "")} onClick=${() => setTab(k)}>${label}</button>`)}</nav>
        <section class=${"body" + (tab === "ask" ? " dots" : "")}>
          ${!snap ? html`<div class="spin"></div>` :
            tab === "overview" ? html`<${Overview} snap=${snap} go=${setTab} />` :
            tab === "process" ? html`<${ProcessView} snap=${snap} />` :
            tab === "rules" ? html`<${RulesView} snap=${snap} />` :
            tab === "graph" ? html`<${GraphView} snap=${snap} />` :
            html`<${Ask} dataset=${dataset} thread=${chats[dataset] || []} setThread=${(t) => setChats((c) => ({ ...c, [dataset]: typeof t === "function" ? t(c[dataset] || []) : t }))} />`}
        </section>
      </main>
    </div>`;
}

/* ---------------- overview ---------------- */
function Bars({ rows, max, wide }) {
  const top = max || Math.max(...rows.map((r) => r.value), 1);
  return html`${rows.map((r) => html`
    <div class="barrow" key=${r.name} style=${wide ? { gridTemplateColumns: "minmax(260px, 34%) 1fr 190px" } : null}>
      <span class="n" title=${r.name}>${r.name}</span>
      <div class="track"><div class="fill" style=${{ width: `${Math.max(2, (100 * r.value) / top)}%`, background: r.color }}></div></div>
      <span class="num">${r.label || fmt(r.value)}</span>
    </div>`)}`;
}

/* Plain-language durations for an executive reader. */
function human(hours) {
  if (hours === null || hours === undefined) return "-";
  const d = hours / 24;
  if (d >= 365) return `${(d / 365).toFixed(1).replace(/\.0$/, "")} years`;
  if (d >= 60) return `${Math.round(d / 30)} months`;
  if (d >= 2) return `${Math.round(d)} days`;
  return `${Math.round(hours)} hours`;
}
const short = (h) => (h === null || h === undefined ? "-" : h < 48 ? `${Math.round(h)} h` : `${fmt(Math.round(h / 24))} d`);
const step = (id) => { const a = activity(id); return a.state ? `${a.column} (${a.state.toLowerCase()})` : a.column; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const NAVY = ["#1e3a8a", "#2c6fc2", "#9db8ee", "#cbd8f2"];

/* ---------- small SVG charts ---------- */
function Donut({ parts, size = 210 }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = size / 2, cx = r, cy = r;
  let angle = -Math.PI / 2;
  const arcs = parts.filter((p) => p.value > 0).map((p) => {
    const a0 = angle, a1 = angle + (2 * Math.PI * p.value) / total; angle = a1;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0, x1, y1] = [cx + r * Math.cos(a0), cy + r * Math.sin(a0), cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
    const mid = (a0 + a1) / 2;
    const d = p.value === total ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z` : `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
    return { ...p, d, lx: cx + r * 0.62 * Math.cos(mid), ly: cy + r * 0.62 * Math.sin(mid), share: p.value / total };
  });
  return html`<div class="donut">
    <svg width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`}>
      ${arcs.map((a, i) => html`<path key=${i} d=${a.d} fill=${a.color} stroke="#fff" stroke-width="2" />`)}
      ${arcs.map((a, i) => a.share >= 0.08 && html`<text key=${"t" + i} x=${a.lx} y=${a.ly} text-anchor="middle" dominant-baseline="middle" fill=${a.dark ? "#1e3a8a" : "#fff"} font-size="14" font-weight="700">${Math.round(a.share * 100)}%</text>`)}
    </svg>
    <div class="legend-row">${parts.map((p, i) => html`<span key=${i}><i style=${{ background: p.color }}></i>${p.label} <b>${p.value}</b></span>`)}</div>
  </div>`;
}

function Columns({ cols, height = 220 }) {
  const max = Math.max(...cols.map((c) => c.value), 1);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  return html`<div class="cols">
    <div class="cols-axis">${ticks.slice().reverse().map((t) => html`<span key=${t}>${fmt(t)}</span>`)}</div>
    <div class="cols-plot" style=${{ height }}>
      ${ticks.map((t) => html`<div class="gridline" key=${t} style=${{ bottom: `${(100 * t) / max}%` }}></div>`)}
      ${cols.map((c, i) => html`<div class="col" key=${i}>
        <div class="col-v">${c.top}</div>
        <div class="col-b" title=${`${c.label}: ${fmt(c.value)}`} style=${{ height: `${Math.max(1.5, (100 * c.value) / max)}%`, background: c.color }}></div>
        <div class="col-l" title=${c.title || c.label}>${c.label}</div>
      </div>`)}
    </div>
  </div>`;
}

function HappyPath({ obj, waits }) {
  const main = obj.main_paths[0];
  if (!main) return null;
  const legs = main.steps.slice(1).map((st, i) => ({ from: main.steps[i], to: st, m: waits[`${main.steps[i]}→${st}`] }));
  const slow = legs.reduce((best, l) => (l.m && (!best || l.m.median_wait_h > best.m.median_wait_h) ? l : best), null);
  return html`<div class="card">
    <div class="card-h">Happy path</div>
    <div class="stepper">
      ${main.steps.map((st, i) => html`<${React.Fragment} key=${st}>
        ${i > 0 && html`<div class=${"seg" + (legs.length > 1 && legs[i - 1] === slow ? " slow" : "")}><span class="pill-t">${legs[i - 1].m ? short(legs[i - 1].m.median_wait_h) : "-"}</span></div>`}
        <div class="st"><div class="dot">${i + 1}</div><div class="st-l">${cap(step(st))}</div></div>
      </${React.Fragment}>`)}
    </div>
  </div>`;
}

function Overview({ snap, go }) {
  const ov = snap.overview, c = ov.counts, proc = snap.process, rules = snap.rules.rule_set;
  const obj = proc.objects[0];
  const metrics = proc.metrics.filter((m) => obj && m.object_type === obj.name);
  const dur = metrics.find((m) => m.kind === "case_duration");
  const waits = Object.fromEntries(metrics.filter((m) => m.kind === "transition").map((m) => [`${m.from}→${m.to}`, m]));
  const main = obj && obj.main_paths[0];

  // cases by variant: happy path, the next five, everything else
  const variants = obj ? obj.variants : [];
  const top = variants.slice(0, 6);
  const otherCount = obj ? Math.max(0, obj.cases - top.reduce((s, v) => s + v.count, 0)) : 0;
  const cols = top.map((v, i) => ({
    label: i === 0 ? "Happy path" : `Variant ${i + 1}`, title: v.sequence.map(step).join(" → "),
    value: v.count, top: pct(v.count / obj.cases), color: i === 0 ? "#9db8ee" : "#2c6fc2",
  }));
  if (otherCount) cols.push({ label: `Other ${Math.max(0, (obj.other_paths.paths || 0) - (top.length - 1))}`, value: otherCount, top: pct(otherCount / obj.cases), color: "#cbd5e1" });

  const impact = (k) => proc.bottlenecks.filter((b) => b.impact === k).length;
  const hard = rules.filter((x) => x.severity === "hard").length;

  return html`
    <div class="grid" style=${{ gap: 16 }}>
      <div class="grid kpis">
        ${[
          ["Records analysed", fmt(ov.total_rows), `in ${ov.tables.length} tables`],
          ["Business rules", c.rules, "found automatically"],
          ["Process steps", c.activities, obj ? `in the ${obj.name} journey` : ""],
          ["Bottlenecks", c.bottlenecks, "slowing the process"],
          ["Nodes", fmt(c.nodes), "in the Semantica graph"],
        ].map(([l, v, sub]) => html`<div class="card kpi" key=${l}><div class="l">${l}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`)}
      </div>
      ${obj && html`<${HappyPath} obj=${obj} waits=${waits} />`}
      <div class="grid halves">
        <div class="card">
          <div class="card-h">Cases by variant <button class="link" onClick=${() => go("process")}>Open process map</button></div>
          <div class="card-b"><${Columns} cols=${cols} /></div>
        </div>
        <div class="card">
          <div class="card-h">Bottlenecks <button class="link" onClick=${() => go("process")}>View all</button></div>
          <div class="card-b center"><${Donut} parts=${[
            { label: "High impact", value: impact("high"), color: NAVY[0] },
            { label: "Medium impact", value: impact("medium"), color: NAVY[1] },
            { label: "Low impact", value: impact("low"), color: NAVY[2], dark: true },
          ]} /></div>
        </div>
      </div>
      <div class="grid thirds">
        <div class="card">
          <div class="card-h">Business rules <button class="link" onClick=${() => go("rules")}>View all</button></div>
          <div class="card-b center"><${Donut} size=${170} parts=${[
            { label: "Hard rules", value: hard, color: NAVY[0] },
            { label: "Soft rules", value: rules.length - hard, color: NAVY[2], dark: true },
          ]} />
          </div>
        </div>
        <div class="card">
          <div class="card-h">Context graph <button class="link" onClick=${() => go("graph")}>Explore</button></div>
          <div class="card-sub">Built by Semantica from the data · ${fmt(c.edges)} links</div>
          <div class="card-b center"><${Donut} size=${170} parts=${[
            { label: "Entities", value: c.entities, color: NAVY[0] },
            { label: "Events", value: c.events, color: NAVY[1] },
            { label: "Ontology classes", value: c.classes, color: NAVY[2], dark: true },
          ]} /></div>
        </div>
        <div class="card">
          <div class="card-h">Your data</div>
          <div class="card-sub">${fmt(ov.total_rows)} records in ${ov.tables.length} tables</div>
          <div class="card-b"><${Bars} rows=${ov.tables.map((t) => ({ name: t.name, value: t.rows }))} /></div>
        </div>
      </div>
    </div>`;
}

/* ---------------- process map ---------------- */
function useCy(ref, build, deps) {
  const cy = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    cy.current = build(ref.current);
    return () => { cy.current && cy.current.destroy(); cy.current = null; };
  }, deps);
  return cy;
}

function ProcessView({ snap }) {
  return snap.process.objects.length
    ? html`<${ProcessMap} snap=${snap} />`
    : html`<div class="empty">No process was mined for this dataset.</div>`;
}

function ProcessMap({ snap }) {
  const proc = snap.process;
  const [oi, setOi] = useState(0);
  const obj = proc.objects[oi];
  const [detail, setDetail] = useState(45);
  const [sel, setSel] = useState(null);
  const ref = useRef(null);

  const transitions = useMemo(() => {
    const m = {};
    for (const x of proc.metrics) if (x.kind === "transition" && x.object_type === obj.name) m[`${x.from}→${x.to}`] = x;
    return m;
  }, [obj]);

  const edges = useMemo(() => [...obj.edges].sort((a, b) => b.frequency - a.frequency), [obj]);
  const shown = useMemo(() => {
    const n = Math.max(1, Math.round((edges.length * detail) / 100));
    return edges.slice(0, n);
  }, [edges, detail]);

  useCy(ref, (container) => {
    const acts = new Set();
    shown.forEach((e) => { acts.add(e.source); acts.add(e.target); });
    const freq = {};
    shown.forEach((e) => { freq[e.target] = (freq[e.target] || 0) + e.frequency; });
    Object.entries(obj.start).forEach(([a, n]) => { freq[a] = (freq[a] || 0) + n; });
    const maxF = Math.max(...Object.values(freq), 1);
    const maxE = Math.max(...shown.map((e) => e.frequency), 1);
    const w = (f, m, lo, hi) => lo + (hi - lo) * Math.log1p(f) / Math.log1p(m);
    const els = [{ data: { id: "__start", label: "Start", kind: "terminal" } }, { data: { id: "__end", label: "End", kind: "terminal" } }];
    acts.forEach((a) => els.push({ data: { id: a, label: activity(a).label, table: activity(a).table, freq: freq[a] || 0, shade: (freq[a] || 0) / maxF } }));
    shown.forEach((e, i) => els.push({ data: { id: `e${i}`, source: e.source, target: e.target, label: fmt(e.frequency), width: w(e.frequency, maxE, 1.2, 7), freq: e.frequency } }));
    Object.entries(obj.start).forEach(([a, n]) => acts.has(a) && els.push({ data: { id: `s_${a}`, source: "__start", target: a, label: fmt(n), width: w(n, maxE, 1.2, 7), freq: n, dashed: 1 } }));
    Object.entries(obj.end).forEach(([a, n]) => acts.has(a) && els.push({ data: { id: `x_${a}`, source: a, target: "__end", label: fmt(n), width: w(n, maxE, 1.2, 7), freq: n, dashed: 1 } }));
    const cy = cytoscape({
      container, elements: els, wheelSensitivity: 0.25,
      layout: { name: "dagre", rankDir: "LR", nodeSep: 26, rankSep: 70, edgeSep: 12, fit: true, padding: 16 },
      style: [
        { selector: "node", style: { shape: "round-rectangle", width: 160, height: 52, "background-color": (n) => `rgb(${Math.round(238 - 200 * n.data("shade"))},${Math.round(244 - 140 * n.data("shade"))},${Math.round(253 - 40 * n.data("shade"))})`, "border-width": 1, "border-color": "#9cc2ee", label: "data(label)", "text-wrap": "wrap", "text-max-width": 148, "font-size": 13, "font-weight": 500, "font-family": "Segoe UI, Inter, sans-serif", color: (n) => (n.data("shade") > 0.55 ? "#fff" : "#111827"), "text-valign": "center" } },
        { selector: "node[kind='terminal']", style: { shape: "ellipse", width: 62, height: 34, "background-color": "#111827", color: "#fff", "border-width": 0, "font-weight": 600 } },
        { selector: "edge", style: { width: "data(width)", "line-color": "#7fb0e6", "target-arrow-color": "#7fb0e6", "target-arrow-shape": "triangle", "curve-style": "bezier", label: "data(label)", "font-size": 12, color: "#374151", "text-background-color": "#fff", "text-background-opacity": 0.9, "text-background-padding": 2, "arrow-scale": 0.9 } },
        { selector: "edge[dashed]", style: { "line-style": "dashed", "line-color": "#cbd5e1", "target-arrow-color": "#cbd5e1" } },
        { selector: ":selected", style: { "border-width": 3, "border-color": "#1f6fd6", "line-color": "#1f6fd6", "target-arrow-color": "#1f6fd6" } },
      ],
    });
    cy.on("tap", "edge", (ev) => setSel({ kind: "edge", source: ev.target.data("source"), target: ev.target.data("target"), freq: ev.target.data("freq") }));
    cy.on("tap", "node", (ev) => ev.target.data("kind") ? setSel(null) : setSel({ kind: "node", id: ev.target.id(), freq: ev.target.data("freq") }));
    cy.on("tap", (ev) => ev.target === cy && setSel(null));
    return cy;
  }, [obj, shown]);

  const case_m = proc.metrics.find((m) => m.kind === "case_duration" && m.object_type === obj.name);
  const main = obj.main_paths[0];
  const impact = { high: "red", medium: "amber", low: "blue" };
  return html`
    <div class="grid" style=${{ gap: 14 }}>
      <div class="grid" style=${{ gap: 14 }}>
        <div class="grid kpis">
          ${[
            ["Cases", fmt(obj.cases), `${obj.name}`],
            ["Events", fmt(obj.events), `${obj.activities} activities`],
            ["Main path", main ? pct(main.share) : "-", "of cases follow it"],
            ["Median case length", case_m ? days(case_m.median_h) : "-", case_m ? `90% finish within ${days(case_m.p90_h)}` : ""],
          ].map(([l, v, s]) => html`<div class="card kpi" key=${l}><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`)}
        </div>
        <div class="card">
          <div class="card-h">Process map <span class="chip blue">mined with PM4Py · OCEL 2.0</span></div>
          <div class="card-sub">Every arrow is a step that directly follows another in the data; the number is how many cases took it.</div>
          <div class="toolbar">
            ${proc.objects.length > 1 && html`<select class="filter" value=${oi} onChange=${(e) => { setOi(+e.target.value); setSel(null); }}>${proc.objects.map((o, i) => html`<option value=${i}>${o.name}</option>`)}</select>`}
            <span>Detail</span><input type="range" min="10" max="100" step="5" value=${detail} onInput=${(e) => setDetail(+e.target.value)} />
            <span>${shown.length} of ${edges.length} transitions</span>
          </div>
          <div class="canvas" ref=${ref}>
            <div class="hint">scroll to zoom · drag to pan · click an arrow</div>
            <div class="legend"><span><i style=${{ background: "#1f5fb0" }}></i>frequent step</span><span><i style=${{ background: "#e6effc", border: "1px solid #9cc2ee" }}></i>rare step</span><span><i style=${{ background: "#cbd5e1" }}></i>start / end</span></div>
          </div>
          ${sel && html`<${ProcessDetail} sel=${sel} transitions=${transitions} obj=${obj} />`}
        </div>
      </div>
      <div class="grid two" style=${{ alignItems: "start" }}>
        <div class="card">
          <div class="card-h">Bottlenecks <span class="chip">${proc.bottlenecks.length}</span></div>
          <div class="list">${proc.bottlenecks.map((b) => html`
            <div class="item" key=${b.id}>
              <div class="t"><span class=${"chip " + (impact[b.impact] || "")}>${b.impact} impact</span><span>${b.where.replace(/_/g, " ")}</span></div>
              <div class="muted">${b.finding}</div>
            </div>`)}</div>
        </div>
        <div class="card">
          <div class="card-h">Recommendations <span class="chip">${proc.recommendations.length}</span></div>
          <div class="list">${proc.recommendations.map((r, i) => html`
            <div class="item" key=${i}>
              <div class="t">${(r.addresses || []).map((a) => html`<span class="chip blue" key=${a}>${a}</span>`)}</div>
              <div>${r.action}</div>
              ${r.expected_effect && html`<div class="muted small" style=${{ marginTop: 4 }}>Expected: ${r.expected_effect}</div>`}
            </div>`)}</div>
        </div>
      </div>
    </div>`;
}

function ProcessDetail({ sel, transitions, obj }) {
  if (sel.kind === "edge") {
    const m = transitions[`${sel.source}→${sel.target}`];
    const s = sel.source === "__start" ? "Start" : activity(sel.source).column;
    const t = sel.target === "__end" ? "End" : activity(sel.target).column;
    return html`<div class="detail">
      <b>${s} → ${t}</b>
      <div class="row"><span class="muted">Cases taking this step</span><span>${fmt(sel.freq)}</span></div>
      ${m && html`<div class="row"><span class="muted">Median wait</span><span>${days(m.median_wait_h)}</span></div>
      <div class="row"><span class="muted">Average wait</span><span>${days(m.mean_wait_h)}</span></div>
      <div class="row"><span class="muted">Share of all waiting time</span><span>${pct(m.share_of_total_wait)}</span></div>`}
    </div>`;
  }
  const a = activity(sel.id), st = obj.steps[sel.id] || {};
  return html`<div class="detail">
    <b>${a.column}${a.state ? ` (${a.state.toLowerCase()})` : ""}</b> <span class="chip">${a.table}</span>
    <div class="row"><span class="muted">Recorded in</span><span class="mono">${st.table || a.table}.${st.column || ""}</span></div>
    ${st.cases_with_step !== undefined && html`<div class="row"><span class="muted">Cases with this step</span><span>${fmt(st.cases_with_step)} (${pct(st.share)})</span></div>`}
    ${st.events !== undefined && html`<div class="row"><span class="muted">Events</span><span>${fmt(st.events)}</span></div>`}
  </div>`;
}

/* ---------------- rules ---------------- */
function RulesView({ snap }) {
  const r = snap.rules;
  const [view, setView] = useState("set");
  const hard = r.rule_set.filter((x) => x.severity === "hard").length;
  return html`
    <div class="grid" style=${{ gap: 14 }}>
      <div class="score">
        <div class="ring">${r.rule_set.length}</div>
        <div><div class="t">Business rules mined from the data</div>
          <div class="muted small">${hard} hard rules (always hold) and ${r.rule_set.length - hard} soft rules (hold almost always), kept from ${r.dependencies.length + r.declare.length} raw findings. Each one is checked against every row.</div></div>
      </div>
      <div class="card">
        <div class="card-h">
          <span>Rules <span class="muted small" style=${{ fontWeight: 400 }}>${r.rule_set.length} rules · ${r.process_facts.length} process facts</span></span>
          <div class="pills">
            ${[["set", "Rule set", r.rule_set.length], ["facts", "Process facts", r.process_facts.length], ["raw", "Raw findings", r.dependencies.length + r.declare.length]].map(([k, l, n]) =>
              html`<button key=${k} class=${"pill" + (view === k ? " active" : "")} onClick=${() => setView(k)}>${l}<span class="c">${n}</span></button>`)}
          </div>
        </div>
        ${view === "set" ? html`<${RuleSet} rules=${r.rule_set} />` : view === "facts" ? html`<${Facts} facts=${r.process_facts} />` : html`<${Raw} r=${r} />`}
      </div>
    </div>`;
}

function RuleSet({ rules }) {
  const [open, setOpen] = useState(null);
  return html`<div>${rules.map((x) => {
    const p = x.provenance || {}, o = open === x.id;
    return html`<div class="rule" key=${x.id}>
      <div class="rule-h" onClick=${() => setOpen(o ? null : x.id)}>
        <span class="check">${I.check}</span>
        <span>${x.text}</span>
        <span style=${{ display: "flex", gap: 6 }}>
          <span class=${"chip " + (x.severity === "hard" ? "blue" : "")}>${x.severity}</span>
          ${(p.found_by || [p.profiler]).filter(Boolean).map((f) => html`<span class="chip" key=${f}>${f}</span>`)}
        </span>
        ${I.chev(o)}
      </div>
      ${o && html`<div class="rule-b">
        <div class="kv">
          <span class="k">Support</span><span>${pct(p.support)} of rows</span>
          <span class="k">Confidence</span><span>${pct(p.confidence)}</span>
          <span class="k">Violations</span><span>${p.violations === null || p.violations === undefined ? "-" : fmt(p.violations)}</span>
          <span class="k">Applies to</span><span class="mono">${((x.scope || {}).columns || []).join(", ")}</span>
          <span class="k">Form</span><span>${(x.form || "-").replace(/_/g, " ")}</span>
        </div>
        ${x.expression && html`<pre class="sql">${x.expression}</pre>`}
      </div>`}
    </div>`;
  })}</div>`;
}

function Facts({ facts }) {
  const kind = (k) => k.replace(/_/g, " ");
  return html`<div class="scroll"><table class="t"><thead><tr><th>Object</th><th>Fact</th><th>Steps</th><th>Support</th><th>Cases</th><th>Found by</th></tr></thead><tbody>
    ${facts.map((f) => html`<tr key=${f.id}>
      <td>${f.object_type}</td><td><span class="chip blue">${kind(f.kind)}</span></td>
      <td>${[f.a, f.b].filter(Boolean).map((s) => activity(s).column + (activity(s).state ? ` (${activity(s).state.toLowerCase()})` : "")).join(" → ")}</td>
      <td>${pct(f.support)}</td><td>${fmt(f.cases)}</td>
      <td>${Object.keys(f.sources || {}).map((s) => html`<span class="chip" key=${s} style=${{ marginRight: 4 }}>${s}</span>`)}</td>
    </tr>`)}</tbody></table></div>`;
}

function Raw({ r }) {
  const [q, setQ] = useState("");
  const m = (s) => s.toLowerCase().includes(q.toLowerCase());
  const deps = r.dependencies.filter((d) => m(`${d.table} ${d.lhs.join(" ")} ${d.rhs}`));
  const dec = r.declare.filter((d) => m(d.constraint));
  return html`<div>
    <div class="toolbar"><input class="filter" placeholder="Filter by table or column…" value=${q} onInput=${(e) => setQ(e.target.value)} />
      <span>${deps.length} dependencies (Desbordante) · ${dec.length} constraints (Declare4Py)</span></div>
    <div class="scroll"><table class="t"><thead><tr><th>Table</th><th>When these match…</th><th>…this is fixed</th><th>Exceptions</th></tr></thead><tbody>
      ${deps.slice(0, 400).map((d, i) => html`<tr key=${i}><td>${d.table}</td><td class="mono">${d.lhs.join(", ")}</td><td class="mono">${d.rhs}</td><td>${pct(d.error)}</td></tr>`)}
      ${dec.map((d, i) => html`<tr key=${"d" + i}><td>${d.object_type}</td><td class="mono" colspan="3">${d.constraint}</td></tr>`)}
    </tbody></table></div></div>`;
}

/* ---------------- context graph ---------------- */
// Only what Semantica builds from the data: entities, events and the ontology.
const ENTITY_COLORS = ["#1f6fd6", "#0f9f8f", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#64748b"];
const EVENT_COLOR = "#f59e0b", CLASS_COLOR = "#0b2545";
const catOf = (n) => n.type === "Entity" ? `Entity:${n.kind || "Other"}` : n.type;
const catName = (c) => c.startsWith("Entity:") ? c.slice(7) : c === "OntologyClass" ? "Ontology class" : c;
const REL_WORDS = { INSTANCE_OF: "is a", INVOLVES: "involves", RELATES: "related to", INFERRED: "inferred link", AT: "on date" };
const relWord = (t) => REL_WORDS[t] || t.replace(/_/g, " ");
const shortLabel = (n) => {
  const l = n.type === "Event" && n.label.includes(":") ? n.label.slice(0, n.label.indexOf(":")).replace(/^Event /, "").replace(/_/g, " ") : n.label;
  return l.length > 30 ? l.slice(0, 28) + "…" : l;
};
function useCats(g) {
  return useMemo(() => {
    const counts = {};
    g.nodes.forEach((n) => { const c = catOf(n); counts[c] = (counts[c] || 0) + 1; });
    const kinds = Object.keys(counts).filter((c) => c.startsWith("Entity:")).sort((x, y) => counts[y] - counts[x]);
    const color = { Event: EVENT_COLOR, OntologyClass: CLASS_COLOR };
    kinds.forEach((k, i) => { color[k] = ENTITY_COLORS[i % ENTITY_COLORS.length]; });
    return { counts, kinds, color };
  }, [g]);
}

function GraphView({ snap }) {
  const g = snap.graph;
  const { counts, kinds, color } = useCats(g);
  const colorOf = (n) => color[catOf(n)] || "#9ca3af";
  const [hidden, setHidden] = useState(() => new Set());
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null);
  const ref = useRef(null);
  const byId = useMemo(() => Object.fromEntries(g.nodes.map((n) => [n.id, n])), [g]);

  const cyRef = useCy(ref, (container) => {
    const nodes = g.nodes.filter((n) => !hidden.has(catOf(n)));
    const keep = new Set(nodes.map((n) => n.id));
    const deg = {};
    g.edges.forEach((e) => { if (keep.has(e.source) && keep.has(e.target)) { deg[e.source] = (deg[e.source] || 0) + 1; deg[e.target] = (deg[e.target] || 0) + 1; } });
    const els = [
      ...nodes.map((n) => ({ data: { id: n.id, label: shortLabel(n), type: n.type, color: colorOf(n), size: (n.type === "OntologyClass" ? 26 : 16) + Math.min(22, 4 * Math.sqrt(deg[n.id] || 0)) } })),
      ...g.edges.filter((e) => keep.has(e.source) && keep.has(e.target)).map((e, i) => ({ data: { id: `e${i}`, source: e.source, target: e.target, type: relWord(e.type), extracted: !REL_WORDS[e.type] } })),
    ];
    const cy = cytoscape({
      container, elements: els, wheelSensitivity: 0.25, minZoom: 0.15, maxZoom: 3,
      layout: { name: "cose", animate: false, idealEdgeLength: 90, nodeRepulsion: 14000, gravity: 0.3, numIter: 1500, randomize: true },
      style: [
        { selector: "node", style: { width: "data(size)", height: "data(size)", "background-color": "data(color)", label: "data(label)", "font-size": 10, "font-family": "Segoe UI, Inter, sans-serif", color: "#374151", "text-valign": "bottom", "text-margin-y": 3, "min-zoomed-font-size": 6, "border-width": 1.5, "border-color": "#fff" } },
        { selector: 'node[type = "OntologyClass"]', style: { shape: "round-rectangle", "font-weight": 600, "font-size": 11, color: "#0b2545" } },
        { selector: 'node[type = "Event"]', style: { shape: "diamond" } },
        { selector: "edge", style: { width: 1, "line-color": "#cbd5e1", "curve-style": "bezier", "target-arrow-shape": "triangle", "target-arrow-color": "#cbd5e1", "arrow-scale": 0.6, opacity: 0.85 } },
        { selector: "edge[?extracted]", style: { "line-color": "#0f9f8f", "target-arrow-color": "#0f9f8f", width: 2, label: "data(type)", "font-size": 9, color: "#0f9f8f", "text-rotation": "autorotate", "text-background-color": "#fff", "text-background-opacity": 0.9 } },
        { selector: ".faded", style: { opacity: 0.12 } },
        { selector: ".hit", style: { "border-width": 3, "border-color": "#f59e0b" } },
        { selector: "node:selected", style: { "border-width": 3.5, "border-color": "#111827" } },
        { selector: "edge.near", style: { "line-color": "#1f6fd6", "target-arrow-color": "#1f6fd6", width: 1.6, opacity: 1, label: "data(type)", "font-size": 7, color: "#1f6fd6", "text-rotation": "autorotate", "text-background-color": "#fff", "text-background-opacity": 0.85 } },
      ],
    });
    cy.on("tap", "node", (ev) => setSel(ev.target.id()));
    cy.on("tap", (ev) => ev.target === cy && setSel(null));
    return cy;
  }, [g, hidden]);

  useEffect(() => {
    const cy = cyRef.current; if (!cy) return;
    cy.elements().removeClass("faded near hit");
    if (q.trim()) {
      const t = q.toLowerCase();
      const hits = cy.nodes().filter((n) => { const d = byId[n.id()]; return (d.label + " " + d.text).toLowerCase().includes(t); });
      hits.addClass("hit");
    }
    if (sel) {
      const n = cy.getElementById(sel);
      if (n.nonempty()) {
        cy.elements().addClass("faded");
        n.closedNeighborhood().removeClass("faded");
        n.connectedEdges().addClass("near");
        cy.animate({ center: { eles: n }, duration: 250 });
        n.select();
      }
    } else cy.$(":selected").unselect();
  }, [q, sel, hidden]);

  const toggle = (t) => setHidden((h) => { const n = new Set(h); n.has(t) ? n.delete(t) : n.add(t); return n; });
  const node = sel && byId[sel];
  const near = useMemo(() => !node ? [] : g.edges.filter((e) => e.source === sel || e.target === sel).map((e) => ({ rel: relWord(e.type), out: e.source === sel, n: byId[e.source === sel ? e.target : e.source] })), [sel]);

  return html`
    <div class="grid side-panel">
      <div class="card">
        <div class="card-h">Context graph <span class="chip blue">built by Semantica</span></div>
        <div class="card-sub">What Semantica read out of the data: the people, companies, dates and things it found, what happened to them, and the types they belong to.</div>
        <div class="toolbar"><input class="filter" placeholder="Highlight nodes, e.g. credit cards, taxes…" value=${q} onInput=${(e) => setQ(e.target.value)} />
          <span>${g.nodes.filter((n) => !hidden.has(catOf(n))).length} nodes · ${g.edges.length} links</span></div>
        <div class="canvas tall" ref=${ref}><div class="hint">click a node to see its neighbours</div></div>
      </div>
      <div class="grid" style=${{ gap: 14 }}>
        ${node && html`<div class="card">
          <div class="card-h"><span>${shortLabel(node)}</span><span class="chip" style=${{ background: colorOf(node), color: "#fff" }}>${catName(catOf(node))}</span></div>
          <div class="card-b small" style=${{ lineHeight: 1.55 }}>
            ${node.text && html`<p style=${{ marginTop: 0 }}>${node.text}</p>`}
            <div class="muted" style=${{ margin: "8px 0 2px" }}>${near.length} connections</div>
            ${near.slice(0, 40).map((x, i) => html`<button class="nbr" key=${i} onClick=${() => { if (hidden.has(catOf(x.n))) toggle(catOf(x.n)); setSel(x.n.id); }}>
              <span class="muted mono">${x.out ? `${x.rel} →` : `← ${x.rel}`}</span> ${shortLabel(x.n)} <span class="muted">· ${catName(catOf(x.n))}</span></button>`)}
          </div></div>`}
        <div class="card">
          <div class="card-h">What's in the graph</div>
          <div class="card-b">
            ${[["Entities", "things found in the text, coloured by type", kinds], ["Events", "what happened, and to which entities", ["Event"]], ["Ontology", "the types Semantica built for this data", ["OntologyClass"]]].map(([gname, hint, cats]) => {
              const cs = cats.filter((c) => counts[c]);
              return cs.length ? html`<div key=${gname} style=${{ marginBottom: 10 }}>
                <div class="small" style=${{ margin: "4px 6px 0", fontWeight: 600 }}>${gname}</div>
                <div class="muted small" style=${{ margin: "0 6px 4px" }}>${hint}</div>
                <div class="types">${cs.map((c) => html`<label class="type" key=${c}><input type="checkbox" checked=${!hidden.has(c)} onChange=${() => toggle(c)} /><span class="dot" style=${{ background: color[c], borderRadius: c === "OntologyClass" ? 3 : c === "Event" ? 0 : 99, transform: c === "Event" ? "rotate(45deg) scale(.8)" : null }}></span><span>${catName(c)}</span><span class="muted">${counts[c]}</span></label>`)}</div></div>` : null;
            })}
          </div>
        </div>
      </div>
    </div>`;
}

/* ---------------- ask ---------------- */
const SUGGEST = [
  "Where is the biggest bottleneck in the loan process?",
  "Which business rules did Discovery find, and how reliable are they?",
  "How many loans went into hardship or settlement?",
  "What does the context graph know about FICO scores?",
];

function md(text) { return { __html: DOMPurify.sanitize(marked.parse(text || "")) }; }

function Ask({ dataset, thread, setThread }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [openStep, setOpenStep] = useState(null);
  const end = useRef(null);
  useEffect(() => { end.current && end.current.scrollIntoView({ behavior: "smooth" }); }, [thread, busy]);

  const send = useCallback(async (q) => {
    const question = (q ?? text).trim();
    if (!question || busy) return;
    const next = [...thread, { role: "user", text: question }];
    setThread(next); setText(""); setBusy(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataset, messages: next.map(({ role, text }) => ({ role, text })) }) });
      const d = await r.json();
      setThread((t) => [...t, { role: "assistant", text: d.answer || d.detail || "No answer.", steps: d.steps || [], error: d.error }]);
    } catch (e) {
      setThread((t) => [...t, { role: "assistant", text: `Could not reach the server: ${e}`, steps: [], error: true }]);
    } finally { setBusy(false); }
  }, [text, busy, thread, dataset]);

  const composer = html`<div class="composer">
    <textarea placeholder="Ask about the data, the process or the rules…" value=${text} onInput=${(e) => setText(e.target.value)}
      onKeyDown=${(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}></textarea>
    <div class="bar"><span class="small">Answers come from the mined results and the data · Claude on Bedrock</span>
      <button class="send" disabled=${busy || !text.trim()} onClick=${() => send()}>${I.send}</button></div>
  </div>`;

  if (!thread.length) return html`<div class="chat"><div class="hero">
    <h2><${Logo} size=${38} /> What would you like to know about ${dataset}?</h2>
    ${composer}
    <div class="chips">${SUGGEST.map((s) => html`<button class="suggest" key=${s} onClick=${() => send(s)}>${I.spark}${s}</button>`)}</div>
  </div></div>`;

  return html`<div class="chat">
    <div class="thread">
      ${thread.map((m, i) => m.role === "user" ? html`<div class="msg user" key=${i}>${m.text}</div>` : html`
        <div class="msg bot" key=${i}>
          <div class="who"><${Logo} /> Discovery</div>
          ${m.steps && m.steps.length > 0 && html`<div class="steps">${m.steps.map((s, j) => html`
            <span class="step" key=${j} onClick=${() => setOpenStep(openStep === `${i}.${j}` ? null : `${i}.${j}`)}>${s.label}<span class="muted">· ${s.summary}</span></span>`)}</div>`}
          ${m.steps && m.steps.map((s, j) => openStep === `${i}.${j}` && html`<pre class="sql step-d" key=${"d" + j}>${s.tool === "run_sql" ? s.input.sql : JSON.stringify(s.input, null, 2)}</pre>`)}
          <div style=${m.error ? { color: "var(--red)" } : null} dangerouslySetInnerHTML=${md(m.text)}></div>
        </div>`)}
      ${busy && html`<div class="msg bot"><div class="who"><${Logo} /> Discovery</div><span class="thinking"><i></i><i></i><i></i></span> <span class="muted small">reading the mined results…</span></div>`}
      <div ref=${end}></div>
    </div>
    <div class="dock">${composer}</div>
  </div>`;
}

ReactDOM.createRoot(document.getElementById("root")).render(html`<${App} />`);
