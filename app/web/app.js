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
  opt: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19a8 8 0 1 1 16 0" stroke-linecap="round"/><path d="m12 15 4-5" stroke-linecap="round"/><circle cx="12" cy="15" r="1.4" fill="currentColor"/></svg>`,
  doc: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h8l4 4v14H6z" stroke-linejoin="round"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>`,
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
  ["optimization", "Optimization", I.opt],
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
    fetch(`/api/snapshot/${dataset}`).then((r) => r.json()).then((s) => { learnSteps(s); setSnap(s); });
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
        ${ov && (ov.documents || []).map((d) => html`<div class="nav" key=${d.id} style=${{ cursor: "default" }} title=${d.name}>${I.doc}<span class="ellipsis">${d.name}</span></div>`)}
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
        <section class=${"body" + (tab === "ask" ? " dots" : "")} style=${{ position: "relative" }}>
          ${snap && html`<div key=${dataset} style=${tab === "graph" ? null : { position: "absolute", left: 0, right: 0, top: 0, visibility: "hidden", pointerEvents: "none" }}>
            <${GraphView} snap=${snap} active=${tab === "graph"} /></div>`}
          ${!snap ? html`<div class="spin"></div>` :
            tab === "overview" ? html`<${Overview} snap=${snap} go=${setTab} />` :
            tab === "process" ? html`<${ProcessView} snap=${snap} />` :
            tab === "optimization" ? html`<${OptimizationView} snap=${snap} />` :
            tab === "rules" ? html`<${RulesView} snap=${snap} />` :
            tab === "graph" ? null :
            html`<${Ask} dataset=${dataset} snap=${snap} thread=${chats[dataset] || []} setThread=${(t) => setChats((c) => ({ ...c, [dataset]: typeof t === "function" ? t(c[dataset] || []) : t }))} />`}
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
// A step split by a value that reads as words ("application submitted") is named by that
// value; a short code ("01", "y") stays with its date. When the same value comes from two
// dates (a check submitted, then completed), the date is added to tell them apart.
const SHARED_STATES = new Set();
function learnSteps(snap) {
  SHARED_STATES.clear();
  const cols = {};
  (snap.process.objects || []).forEach((o) => Object.keys(o.steps || {}).concat(Object.keys(o.start || {})).forEach((id) => {
    const a = activity(id); if (a.state) (cols[a.state] = cols[a.state] || new Set()).add(a.column);
  }));
  Object.entries(cols).forEach(([st, cs]) => { if (cs.size > 1) SHARED_STATES.add(st); });
}
const wordy = (st) => /[a-z]{3,}/i.test(st) && st.length > 3;
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const step = (id) => {
  const a = activity(id);
  if (!a.state) return a.column;
  if (!wordy(a.state)) return `${a.column} (${a.state.toLowerCase()})`;
  const name = cap1(a.state.toLowerCase().replace(/_/g, " "));
  return SHARED_STATES.has(a.state) ? `${name} · ${a.column}` : name;
};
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

/* Back-to-back repeats as one stop with a count. */
function runsOf(steps) {
  const runs = [];
  steps.forEach((st) => { const r = runs[runs.length - 1]; if (r && r.st === st) r.n++; else runs.push({ st, n: 1 }); });
  return runs;
}
/* The journey to draw: the main path, or, when that is a single step (cases that start and
   stop there), the most common path with more than one step. */
function journey(obj) {
  const main = obj.main_paths[0];
  if (!main) return null;
  // A one-step main path stands when most cases follow it; otherwise show the commonest
  // longer journey and note how many stop after one step.
  if (runsOf(main.steps).length > 1 || main.share >= 0.5) return { steps: main.steps, share: main.share, single: null };
  const v = obj.variants.find((x) => runsOf(x.sequence).length > 1);
  return v ? { steps: v.sequence, share: v.count / obj.cases, single: { step: main.steps[0], share: main.share } } : { steps: main.steps, share: main.share, single: null };
}

function HappyPath({ obj, waits }) {
  const j = journey(obj);
  if (!j) return null;
  // A step repeated back to back is one stop with a count ("Transaction date ×12").
  const runs = runsOf(j.steps);
  const legs = runs.slice(1).map((r, i) => ({ from: runs[i].st, to: r.st, m: waits[`${runs[i].st}→${r.st}`] }));
  const slow = legs.reduce((best, l) => (l.m && (!best || l.m.median_wait_h > best.m.median_wait_h) ? l : best), null);
  return html`<div class="card">
    <div class="card-h">Happy path</div>
    ${j.single && html`<div class="card-sub">${pct(j.single.share)} of ${obj.name} stop at ${step(j.single.step)} with nothing after it. The most common journey beyond that (${pct(j.share)}):</div>`}
    <div class="stepper">
      ${runs.map((r, i) => html`<${React.Fragment} key=${i}>
        ${i > 0 && html`<div class=${"seg" + (legs.length > 1 && legs[i - 1] === slow ? " slow" : "")}><span class="pill-t">${legs[i - 1].m ? short(legs[i - 1].m.median_wait_h) : "-"}</span></div>`}
        <div class="st"><div class="dot">${i + 1}</div><div class="st-l">${cap(step(r.st))}${r.n > 1 ? html` <span class="muted">×${r.n}</span>` : ""}</div></div>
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
          ["Nodes", fmt(c.nodes), "in the context graph"],
        ].map(([l, v, sub]) => html`<div class="card kpi" key=${l}><div class="l">${l}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`)}
      </div>
      ${obj && html`<${HappyPath} obj=${obj} waits=${waits} />`}
      <div class="grid halves">
        <div class="card">
          <div class="card-h">Cases by variant <button class="link" onClick=${() => go("process")}>Open process map</button></div>
          <div class="card-b"><${Columns} cols=${cols} /></div>
        </div>
        <div class="card">
          <div class="card-h">Bottlenecks <button class="link" onClick=${() => go("optimization")}>View all</button></div>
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
          <div class="card-sub">Found in your data · ${fmt(c.edges)} links</div>
          <div class="card-b center"><${Donut} size=${170} parts=${[
            { label: "Entities", value: c.entities, color: NAVY[0] },
            { label: "Events", value: c.events, color: NAVY[1] },
            { label: "Classes", value: c.classes, color: NAVY[2], dark: true },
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

/* Flow-chart layout: the main path straight down the middle, every other step beside it
   at the stage where it happens (after its busiest predecessors, before the main step it
   leads back into). Positions come from the mined edges only. */
function flowLayout(spine, others, edges) {
  const level = {};
  spine.forEach((a, i) => { level[a] = i; });
  const inc = {}, out = {};
  edges.forEach((e) => { (inc[e.target] = inc[e.target] || []).push(e); (out[e.source] = out[e.source] || []).push(e); });
  const strong = (list) => { const t = list.reduce((s, e) => s + e.frequency, 0); return list.filter((e) => e.frequency >= 0.1 * t); };
  // Break loops first (steps that follow each other both ways): walk from the main path,
  // strongest links first, and drop any link back to a step still on the walk. What is left
  // has no cycles, so "after its predecessors" is well defined.
  const back = new Set(), state = {};
  const walk = (a) => {
    state[a] = 1;
    [...(out[a] || [])].sort((x, y) => y.frequency - x.frequency).forEach((e) => {
      if (e.target === a) return;
      if (state[e.target] === 1) back.add(e);
      else if (!state[e.target]) walk(e.target);
    });
    state[a] = 2;
  };
  [...spine, ...others].forEach((a) => { if (!state[a]) walk(a); });
  others.forEach((a) => { level[a] = 1; });
  for (let k = 0; k < others.length + 1; k++) {
    others.forEach((a) => {
      const pre = strong((inc[a] || []).filter((e) => !back.has(e))).filter((e) => e.source !== a && level[e.source] !== undefined);
      if (pre.length) level[a] = Math.max(...pre.map((e) => level[e.source] + 1));
    });
  }
  // A side step that leads back into the main path sits between the two main steps.
  others.forEach((a) => {
    const pre = strong(inc[a] || []).filter((e) => level[e.source] !== undefined).map((e) => level[e.source]);
    const back = strong(out[a] || []).filter((e) => spine.includes(e.target)).map((e) => level[e.target]);
    const from = pre.length ? Math.max(...pre) : level[a] - 1;
    const to = back.length ? Math.min(...back) : null;
    if (to !== null && to > from) level[a] = (from + to) / 2;
  });
  const pos = {};
  const GAP_Y = 110, GAP_X = 250;
  spine.forEach((a) => { pos[a] = { x: 0, y: level[a] * GAP_Y }; });
  // Columns beside the main path: 1, -1, 2, -2, ... A step goes under the side step it
  // most often follows, so a chain reads straight down; otherwise into the next free column.
  const cols = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5];
  const used = {};
  [...others].sort((a, b) => level[a] - level[b]).forEach((a) => {
    const row = (used[level[a]] = used[level[a]] || new Set());
    const pre = (inc[a] || []).filter((e) => others.includes(e.source) && pos[e.source]).sort((x, y) => y.frequency - x.frequency)[0];
    let col = pre ? pos[pre.source].x / GAP_X : null;
    if (col === null || row.has(col)) col = cols.find((c) => !row.has(c));
    row.add(col);
    // Past two columns a side, stagger the step down half a row so labels never touch.
    const far = Math.abs(col) > 2 ? (Math.abs(col) - 2) * 0.5 : 0;
    pos[a] = { x: (Math.abs(col) > 2 ? Math.sign(col) * (2 + (Math.abs(col) - 2) * 0.6) : col) * GAP_X, y: (level[a] + far) * GAP_Y };
  });
  const maxY = Math.max(...Object.values(pos).map((p) => p.y), 0);
  pos.__start = { x: 0, y: -GAP_Y * 0.75 };
  pos.__end = { x: 0, y: maxY + GAP_Y * 0.9 };
  return pos;
}

function ProcessMap({ snap }) {
  const proc = snap.process;
  const [oi, setOi] = useState(0);
  const obj = proc.objects[oi];
  const [mode, setMode] = useState("freq");
  const [variant, setVariant] = useState(-1);
  const [more, setMore] = useState(false);
  const [full, setFull] = useState(false);
  const [sel, setSel] = useState(null);
  const ref = useRef(null);

  const transitions = useMemo(() => {
    const m = {};
    for (const x of proc.metrics) if (x.kind === "transition" && x.object_type === obj.name) m[`${x.from}→${x.to}`] = x;
    return m;
  }, [obj]);

  // What the map draws: the chosen variant's path, or the whole process. Links taken by
  // almost no cases (under 0.02% of them) are left out so the chart stays readable.
  const view = useMemo(() => {
    if (variant >= 0) {
      const v = obj.variants[variant], seq = v.sequence;
      const spine = [...new Set(seq)];
      const edges = seq.slice(1).map((t, i) => ({ source: seq[i], target: t, frequency: v.count }));
      return { spine, others: [], nodes: spine.map((a) => [a, v.count]), edges, start: { [seq[0]]: v.count }, end: { [seq[seq.length - 1]]: v.count } };
    }
    // Rare links are left out: under 0.05% of cases, or under 1% once the map has over 40.
    const min = obj.cases * (obj.edges.length > 40 ? 0.01 : 0.0005);
    const j = journey(obj);
    const spine = [...new Set((j ? j.steps : []).filter((a) => obj.steps[a]))];
    const all = Object.keys(obj.steps).sort((a, b) => (obj.steps[b].events || 0) - (obj.steps[a].events || 0));
    const keepE = (f) => f >= min;
    let edges = obj.edges.filter((e) => keepE(e.frequency));
    // A busy map (steps that happen in any order) keeps only its strongest links: about one
    // per step, plus the main path's own, and no step-to-itself loops.
    if (obj.edges.length > 40) {
      const onSpine = (e) => spine.indexOf(e.target) === spine.indexOf(e.source) + 1 && spine.includes(e.source);
      const ranked = edges.filter((e) => e.source !== e.target && !onSpine(e)).sort((x, y) => y.frequency - x.frequency);
      edges = [...edges.filter(onSpine), ...ranked.slice(0, Object.keys(obj.steps).length + 6)];
    }
    const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
    const shown = all.filter((a) => spine.includes(a) || linked.has(a));
    const others = shown.filter((a) => !spine.includes(a));
    return { spine, others, nodes: shown.map((a) => [a, obj.steps[a].events || 0]), edges, hidden: all.length - shown.length,
      start: Object.fromEntries(Object.entries(obj.start).filter(([a, n]) => keepE(n) && shown.includes(a))),
      end: Object.fromEntries(Object.entries(obj.end).filter(([a, n]) => keepE(n) && shown.includes(a))) };
  }, [obj, variant]);

  const cyRef = useCy(ref, (container) => {
    const maxE = Math.max(...view.edges.map((e) => e.frequency), ...Object.values(view.start), 1);
    const waits = view.edges.map((e) => (transitions[`${e.source}→${e.target}`] || {}).median_wait_h || 0);
    const maxW = Math.max(...waits, 1);
    // The happy path is thick and blue; every other link is thinner and grey, so it never hides it.
    const width = (f, m, top) => 1.2 + top * Math.log1p(f) / Math.log1p(m);
    const centre = (a) => a === "__start" || a === "__end" || view.spine.includes(a);
    let arcs = 0;
    const els = [{ data: { id: "__start", kind: "start" } }, { data: { id: "__end", kind: "end" } }];
    view.nodes.forEach(([a, n]) => els.push({ data: { id: a, label: `${cap(step(a))}\n${fmt(n)}`, freq: n, main: view.spine.includes(a) ? 1 : 0 } }));
    const drawn = new Set(["__start", "__end", ...view.nodes.map(([a]) => a)]);
    const link = (id, source, target, freq, wait, main) => {
      if (!drawn.has(source) || !drawn.has(target)) return; // never a link to a step not on the map
      const label = mode === "freq" ? fmt(freq) : wait ? short(wait) : "";
      const w = main ? (mode === "freq" ? width(freq, maxE, 7) : 6) : (mode === "freq" ? width(freq, maxE, 3.5) : wait ? 1.2 + 3.5 * wait / maxW : 1);
      // A side link between two points on the centre line would run on top of the happy
      // path: bend it out, alternating sides.
      const arc = !main && centre(source) && centre(target) ? (arcs++ % 2 ? -1 : 1) * (70 + 45 * Math.floor((arcs - 1) / 2)) : 0;
      els.push({ data: { id, source, target, freq, label, main: main ? 1 : 0, width: w, arc,
        slow: mode === "time" && !main && wait && wait === maxW ? 1 : 0, edge: source === "__start" || target === "__end" ? 1 : 0 } });
    };
    view.edges.forEach((e, i) => {
      const onMain = view.spine.indexOf(e.target) === view.spine.indexOf(e.source) + 1 && view.spine.includes(e.source);
      link(`e${i}`, e.source, e.target, e.frequency, waits[i], onMain);
    });
    Object.entries(view.start).forEach(([a, n]) => link(`s_${a}`, "__start", a, n, 0, a === view.spine[0]));
    Object.entries(view.end).forEach(([a, n]) => link(`x_${a}`, a, "__end", n, 0, a === view.spine[view.spine.length - 1]));
    const pos = flowLayout(view.spine, view.others, view.edges);
    const cy = cytoscape({
      container, elements: els, wheelSensitivity: 0.25, minZoom: 0.2, maxZoom: 2.5,
      layout: { name: "preset", positions: (n) => pos[n.id()] || { x: 0, y: 0 }, fit: true, padding: 40 },
      style: [
        { selector: "node", style: { shape: "round-rectangle", width: 200, height: 46, "background-color": "#1e3a6e", label: "data(label)", "text-wrap": "wrap", "text-max-width": 190, "font-size": 11.5, "font-weight": 600, "line-height": 1.35, "font-family": "Segoe UI, Inter, sans-serif", color: "#fff", "text-valign": "center", "border-width": 0 } },
        { selector: "node[main = 0]", style: { "background-color": "#3b5b92" } },
        { selector: "node[kind = 'start']", style: { shape: "ellipse", width: 22, height: 22, "background-color": "#8fb3ea", label: "" } },
        { selector: "node[kind = 'end']", style: { shape: "ellipse", width: 22, height: 22, "background-color": "#0b2545", "border-width": 4, "border-color": "#dbe4f3", label: "" } },
        { selector: "edge", style: { width: "data(width)", "line-color": "#9aabc4", "target-arrow-color": "#9aabc4", "target-arrow-shape": "triangle", "arrow-scale": 0.75, "curve-style": "bezier", "control-point-step-size": 60, label: "data(label)", "font-size": 10, color: "#475569", "text-background-color": "#f8f9fb", "text-background-opacity": 1, "text-background-padding": 2 } },
        { selector: "edge[main = 0]", style: { "line-color": "#c3cddb", "target-arrow-color": "#c3cddb", "z-index": 1 } },
        { selector: "edge[edge = 1][main = 0]", style: { "line-style": "dashed" } },
        { selector: "edge[arc != 0]", style: { "curve-style": "unbundled-bezier", "control-point-distances": "data(arc)", "control-point-weights": 0.5 } },
        { selector: "edge[main = 1]", style: { "curve-style": "straight", "line-color": "#1f6fd6", "target-arrow-color": "#1f6fd6", "z-index": 10, "font-weight": 700, color: "#1f6fd6", "font-size": 11 } },
        { selector: "edge[slow = 1]", style: { "line-color": "#e0803a", "target-arrow-color": "#e0803a", color: "#c2410c", "font-weight": 700 } },
        { selector: "node:selected", style: { "border-width": 3, "border-color": "#60a5fa" } },
        { selector: "edge:selected", style: { "line-color": "#1f6fd6", "target-arrow-color": "#1f6fd6" } },
      ],
    });
    cy.on("tap", "edge", (ev) => setSel({ kind: "edge", source: ev.target.data("source"), target: ev.target.data("target"), freq: ev.target.data("freq") }));
    cy.on("tap", "node", (ev) => ev.target.data("kind") ? setSel(null) : setSel({ kind: "node", id: ev.target.id(), freq: ev.target.data("freq") }));
    cy.on("tap", (ev) => ev.target === cy && setSel(null));
    return cy;
  }, [view, mode]);

  useEffect(() => { const cy = cyRef.current; if (cy) setTimeout(() => { cy.resize(); cy.fit(undefined, 30); }, 30); }, [full]);
  const zoom = (f) => { const cy = cyRef.current; if (cy) cy.zoom({ level: cy.zoom() * f, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }); };

  const vm = proc.metrics.find((m) => m.kind === "variants" && m.object_type === obj.name);
  const listed = obj.variants.reduce((s, v) => s + v.count, 0);
  const rarer = (vm ? vm.distinct_paths : obj.variants.length) - obj.variants.length;
  const shownV = more ? obj.variants : obj.variants.slice(0, 8);
  const pick = (i) => { setVariant(i); setSel(null); };

  return html`
    <div class="grid" style=${{ gap: 14 }}>
      <div class=${"card pe" + (full ? " full" : "")}>
        <div class="pe-head">
          <span class="muted">Object type</span>
          <select class="filter" value=${oi} onChange=${(e) => { setOi(+e.target.value); setVariant(-1); setSel(null); }}>${proc.objects.map((o, i) => html`<option value=${i} key=${i}>${o.name}</option>`)}</select>
          <div class="segbtn">
            <button class=${mode === "freq" ? "on" : ""} onClick=${() => setMode("freq")}>Frequency</button>
            <button class=${mode === "time" ? "on" : ""} onClick=${() => setMode("time")}>Throughput time</button>
          </div>
          <div class="zoom">
            <button onClick=${() => zoom(1 / 1.2)} title="Zoom out">−</button>
            <button onClick=${() => cyRef.current && cyRef.current.fit(undefined, 30)}>Fit</button>
            <button onClick=${() => zoom(1.2)} title="Zoom in">+</button>
            <button onClick=${() => setFull(!full)} title="Full screen">${full ? "✕" : "⤢"}</button>
          </div>
        </div>
        <div class="pe-body">
          <div class="vlist">
            <div class="vlist-h"><b>Variants</b><span class="muted small">Top ${obj.variants.length} cover ${pct(listed / obj.cases)}</span></div>
            <div class="vscroll">
              <button class=${"vrow" + (variant < 0 ? " on" : "")} onClick=${() => pick(-1)}>
                <div class="vt"><span>All cases</span><span>100%</span></div><div class="vs">${fmt(obj.cases)} cases</div></button>
              ${shownV.map((v, i) => html`<button key=${i} class=${"vrow" + (variant === i ? " on" : "")} title=${v.sequence.map(step).join(" → ")} onClick=${() => pick(i)}>
                <div class="vt"><span>Variant ${i + 1}</span><span>${pct(v.count / obj.cases)}</span></div>
                <div class="vs">${fmt(v.count)} cases · ${v.sequence.length} activities</div></button>`)}
              ${!more && obj.variants.length > 8 && html`<button class="link" style=${{ margin: "8px 14px" }} onClick=${() => setMore(true)}>Show more (${obj.variants.length - 8})</button>`}
            </div>
            ${rarer > 0 && html`<div class="vlist-f">+${rarer} rarer variants · ${fmt(obj.cases - listed)} cases</div>`}
          </div>
          <div class="pe-canvas">
            <div class="pe-cy" ref=${ref}></div>
            <div class="pe-legend">${mode === "freq"
              ? html`<span><i class="happy"></i>Happy path</span><span class="muted">Line width = cases</span>${view.hidden > 0 && html`<span class="muted">${view.hidden} rare step${view.hidden > 1 ? "s" : ""} hidden</span>`}`
              : html`<span><i class="happy"></i>Happy path</span><span><i class="slow"></i>Slowest step</span><span class="muted">Label = median wait</span>`}</div>
            ${sel && html`<div class="pdetail"><${ProcessDetail} sel=${sel} transitions=${transitions} obj=${obj} /></div>`}
          </div>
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

/* ---------------- process optimization ---------------- */
// Findings name steps the way Discovery stores them (table.column#STATE) and cite metric
// ids; show them as readable step names, without the ids.
const readable = (t) => (t || "")
  .replace(/\s*\((?:M\d+[,;\s-]*)+\)/g, "")
  .replace(/,?\s*\bM\d+\b/g, "")
  .replace(/\(\s*\)/g, "")
  .replace(/\b[a-z][a-z0-9_]*\.(?=[a-z])/g, "")
  .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)*)#([A-Za-z][A-Za-z0-9_]*)/g, (_, col, st) => `${col} (${st.toLowerCase().replace(/_/g, " ")})`)
  .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g, (w) => w.replace(/_/g, " "))
  .replace(/->/g, "→");

// Long findings read as a lead sentence plus details on demand, so the page scans at a glance.
const sentences = (t) => readable(t).split(/(?<=[.!?])\s+(?=[A-Z~0-9])/).map((x) => x.trim()).filter(Boolean);
// A long lead is cut at its first ": ", "; " or " - " and the remainder joins the details.
const leadAndRest = (t) => {
  const [first = "", ...rest] = sentences(t);
  if (first.length <= 140) return [first, rest];
  const m = /(: |; | - | — )/.exec(first.slice(40));
  if (!m) return [first, rest];
  const at = 40 + m.index;
  const tail = first.slice(at + m[0].length).trim();
  return [first.slice(0, at) + (m[0].trim() === ":" ? "." : ""), [tail.charAt(0).toUpperCase() + tail.slice(1), ...rest]];
};

function Expandable({ lead, rest, more = "Show details", less = "Hide details" }) {
  const [open, setOpen] = useState(false);
  return html`<div>
    <div class="lead">${lead}</div>
    ${rest.length > 0 && html`
      ${open && html`<ul class="detail">${rest.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>`}
      <button class="link more" onClick=${() => setOpen(!open)}>${open ? less : more}</button>`}
  </div>`;
}

// The numbers behind one bottleneck, from the metrics it cites: its transitions, how many
// cases they cover, the median wait, and their share of all waiting time.
function bnStats(b, metricById) {
  const ms = (b.metric_ids || []).map((id) => metricById[id]).filter(Boolean);
  const trans = ms.filter((m) => m.kind === "transition").sort((x, y) => y.count - x.count);
  const slow = ms.find((m) => m.kind === "slow_cases"), ends = ms.find((m) => m.kind === "other_endings");
  const cases = trans.length ? Math.max(...trans.map((t) => t.count)) : slow ? slow.cases_above_p90 : ends ? ends.cases_not_ending_there : null;
  const wait = trans.length ? trans[0].median_wait_h : null;
  const share = trans.length ? trans.reduce((a, t) => a + (t.share_of_total_wait || 0), 0) : null;
  return { trans, cases, wait, share };
}

const IMPACT = { high: "red", medium: "amber", low: "blue" };
// Bottleneck names keep the table, so "cards.issued_at" reads "cards issued at", not just "issued at".
const whereText = (t) => cap(readable((t || "").replace(/\b([a-z][a-z0-9_]*)\.(?=[a-z])/g, "$1 ")));
const IMPACT_ORDER = { high: 0, medium: 1, low: 2 };
// A table row names only the first place a bottleneck happens; the panel lists the rest.
const shortWhere = (t) => whereText(String(t || "").split(/ \/ | and (?=[a-z_]+\.)|; /)[0].replace(/\s*\([^)]*\)\s*$/, ""));

function OptimizationView({ snap }) {
  const proc = snap.process;
  const [selId, setSelId] = useState(null);
  const [showLow, setShowLow] = useState(false);
  if (!proc.objects.length) return html`<div class="empty">No process was mined for this dataset.</div>`;
  const metricById = Object.fromEntries(proc.metrics.map((x) => [x.id, x]));
  const m = (k) => proc.metrics.find((x) => x.kind === k);
  const cd = m("case_duration"), slow = m("slow_cases");
  // Only bottlenecks of the processes shown (hubs like a branch are left out of the map too).
  const shownTypes = new Set(proc.objects.map((o) => o.name));
  const bns = proc.bottlenecks.filter((b) => shownTypes.has(b.object_type)).sort((a, b) => (IMPACT_ORDER[a.impact] ?? 3) - (IMPACT_ORDER[b.impact] ?? 3));
  const stats = Object.fromEntries(bns.map((b) => [b.id, bnStats(b, metricById)]));
  const count = (k) => bns.filter((b) => b.impact === k).length;
  const sel = bns.find((b) => b.id === selId) || bns[0];
  if (!bns.length) return html`<div class="empty">No bottlenecks were found for this dataset.</div>`;
  const low = bns.filter((b) => b.impact === "low");
  const listed = showLow ? bns : bns.filter((b) => b.impact !== "low");

  return html`
    <div class="grid" style=${{ gap: 14 }}>
      <div class="grid kpis">
        <div class="card kpi">
          <div class="l">Bottlenecks</div><div class="v">${bns.length}</div>
          <div class="impact-split">${["high", "medium", "low"].map((k) => html`<span key=${k}><i class=${"sw " + IMPACT[k]}></i>${count(k)} ${k}</span>`)}</div>
        </div>
        <div class="card kpi"><div class="l">Median case length</div><div class="v">${cd ? days(cd.median_h) : "-"}</div><div class="s">${cd ? `90% finish within ${days(cd.p90_h)}` : ""}</div></div>
        <div class="card kpi"><div class="l">Slow cases</div><div class="v">${slow ? fmt(slow.cases_above_p90) : "-"}</div><div class="s">slower than 90% of cases</div></div>
        <div class="card kpi"><div class="l">Recommendations</div><div class="v">${proc.recommendations.length}</div><div class="s">across ${bns.length} bottlenecks</div></div>
      </div>

      <div class="opt-grid">
        <div class="card">
          <table class="opt-table">
            <thead><tr><th>Bottleneck</th><th>Impact</th><th class="num">Typical wait</th></tr></thead>
            <tbody>${listed.map((b) => {
              const st = stats[b.id];
              return html`<tr key=${b.id} class=${b.id === sel.id ? "active" : ""} onClick=${() => setSelId(b.id)}>
                <td class="name">${shortWhere(b.where)}<div class="muted small">${b.object_type.replace(/_/g, " ")}</div></td>
                <td><span class=${"imp " + (IMPACT[b.impact] || "")}>${cap(b.impact)}</span></td>
                <td class="num">${st.wait === null ? "—" : short(st.wait)}</td>
              </tr>`;
            })}</tbody>
          </table>
          ${low.length > 0 && html`<button class="link" style=${{ margin: "10px 16px" }} onClick=${() => setShowLow(!showLow)}>${showLow ? "Hide low impact" : `Show ${low.length} low impact`}</button>`}
        </div>
        <${BottleneckPanel} b=${sel} st=${stats[sel.id]} recs=${proc.recommendations.filter((r) => (r.addresses || []).includes(sel.id))} />
      </div>
    </div>`;
}

function BottleneckPanel({ b, st, recs }) {
  const [lead, rest] = leadAndRest(b.finding);
  return html`<div class="card opt-panel">
    <div class="op-head">
      <div class="t"><span class=${"chip " + (IMPACT[b.impact] || "")}>${b.impact} impact</span><span class="muted small">${b.id} · ${b.object_type}</span></div>
      <div class="op-title">${shortWhere(b.where)}</div>
    </div>
    <div class="op-sec">
      <div class="op-stats">
        <div><div class="l">Cases</div><div class="v">${st.cases === null ? "—" : fmt(st.cases)}</div></div>
        <div><div class="l">Median wait</div><div class="v">${st.wait === null ? "—" : short(st.wait)}</div></div>
        <div><div class="l">Share of wait</div><div class="v">${st.share === null ? "—" : pct(st.share)}</div></div>
      </div>
    </div>
    ${st.trans.length > 0 && html`<div class="op-sec">
      <div class="op-h">Where it happens</div>
      ${st.trans.slice(0, 2).map((t, i) => html`<div class="op-flow" key=${i}>
        <span class="node">${whereText(t.from)}</span>
        <span class="arrow"><span class="w">${short(t.median_wait_h)}</span></span>
        <span class="node">${whereText(t.to)}</span>
      </div>`)}

    </div>`}
    <div class="op-sec">
      <div class="op-h">What we found</div>
      <${Expandable} key=${b.id} lead=${lead} rest=${rest} />
    </div>
    <div class="op-sec">
      <div class="op-h">Recommended actions</div>
      ${recs.length === 0 ? html`<div class="muted small">No recommendation targets this bottleneck.</div>` :
        recs.map((r, i) => {
          const [rl, rr] = leadAndRest(r.action);
          const effect = r.expected_effect ? [`Expected effect: ${readable(r.expected_effect)}`] : [];
          return html`<div class="op-rec" key=${b.id + i}><span class="rec-n">${i + 1}</span><div style=${{ flex: 1 }}><${Expandable} lead=${rl} rest=${[...rr, ...effect]} /></div></div>`;
        })}
    </div>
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
  return html`<div class="scroll"><table class="t"><thead><tr><th>Object</th><th>Fact</th><th>Steps</th><th>Support</th><th>Cases</th></tr></thead><tbody>
    ${facts.map((f) => html`<tr key=${f.id}>
      <td>${f.object_type}</td><td><span class="chip blue">${kind(f.kind)}</span></td>
      <td>${[f.a, f.b].filter(Boolean).map((s) => activity(s).column + (activity(s).state ? ` (${activity(s).state.toLowerCase()})` : "")).join(" → ")}</td>
      <td>${pct(f.support)}</td><td>${fmt(f.cases)}</td>
    </tr>`)}</tbody></table></div>`;
}

function Raw({ r }) {
  const [q, setQ] = useState("");
  const m = (s) => s.toLowerCase().includes(q.toLowerCase());
  const deps = r.dependencies.filter((d) => m(`${d.table} ${d.lhs.join(" ")} ${d.rhs}`));
  const dec = r.declare.filter((d) => m(d.constraint));
  return html`<div>
    <div class="toolbar"><input class="filter" placeholder="Filter by table or column…" value=${q} onInput=${(e) => setQ(e.target.value)} />
      <span>${deps.length} dependencies · ${dec.length} constraints</span></div>
    <div class="scroll"><table class="t"><thead><tr><th>Table</th><th>When these match…</th><th>…this is fixed</th><th>Exceptions</th></tr></thead><tbody>
      ${deps.slice(0, 400).map((d, i) => html`<tr key=${i}><td>${d.table}</td><td class="mono">${d.lhs.join(", ")}</td><td class="mono">${d.rhs}</td><td>${pct(d.error)}</td></tr>`)}
      ${dec.map((d, i) => html`<tr key=${"d" + i}><td>${d.object_type}</td><td class="mono" colspan="3">${d.constraint}</td></tr>`)}
    </tbody></table></div></div>`;
}

/* ---------------- context graph ---------------- */
// Only what Semantica builds from the data: entities, events and the ontology.
// Three colours, one per group: every node is a circle and its colour says what it is.
const ENTITY_COLOR = "#2c6fc2", EVENT_COLOR = "#e0803a", CLASS_COLOR = "#0b2545";
const catOf = (n) => n.type === "Entity" ? `Entity:${n.kind || "Other"}` : n.type;
const catName = (c) => c.startsWith("Entity:") ? c.slice(7) : c === "OntologyClass" ? "Class" : c;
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
    kinds.forEach((k) => { color[k] = ENTITY_COLOR; });
    return { counts, kinds, color };
  }, [g]);
}

// Past about 400 nodes a force layout takes seconds, so a large graph draws only its
// best-connected entities and events (every category is kept). About a second, once.
const BIG_GRAPH = 400, MAX_ENTITIES = 120, MAX_EVENTS = 80;
function GraphView({ snap, active }) {
  const full = snap.graph;
  const g = useMemo(() => {
    if (full.nodes.length <= BIG_GRAPH) return full;
    const deg = {};
    full.edges.forEach((e) => { deg[e.source] = (deg[e.source] || 0) + 1; deg[e.target] = (deg[e.target] || 0) + 1; });
    const top = (type, k) => full.nodes.filter((n) => n.type === type).sort((a, b) => (deg[b.id] || 0) - (deg[a.id] || 0)).slice(0, k);
    const nodes = [...full.nodes.filter((n) => n.type === "OntologyClass"), ...top("Entity", MAX_ENTITIES), ...top("Event", MAX_EVENTS)];
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, edges: full.edges.filter((e) => ids.has(e.source) && ids.has(e.target)), total: full.nodes.length };
  }, [full]);
  const { counts, kinds, color } = useCats(g);
  const colorOf = (n) => color[catOf(n)] || "#9ca3af";
  // A large graph opens with its events hidden (tick them to show), so the entities and
  // the ontology stay readable.
  const [hidden, setHidden] = useState(() => new Set(g.nodes.length > 250 ? ["Event"] : []));
  const [sel, setSel] = useState(null);
  const ref = useRef(null);
  const byId = useMemo(() => Object.fromEntries(g.nodes.map((n) => [n.id, n])), [g]);

  // Built once per snapshot, with every node, a moment after the page opens (so it never
  // blocks the first paint). The checkboxes then only show or hide nodes: no new layout.
  const [ready, setReady] = useState(false);
  const cyRef = useRef(null);
  useEffect(() => {
    let cy = null;
    const timer = setTimeout(() => { cy = build(ref.current); cyRef.current = cy; setReady(true); }, 300);
    return () => { clearTimeout(timer); cy && cy.destroy(); cyRef.current = null; setReady(false); };
  }, [g]);
  const build = (container) => {
    const nodes = g.nodes;
    const keep = new Set(nodes.map((n) => n.id));
    const deg = {};
    g.edges.forEach((e) => { if (keep.has(e.source) && keep.has(e.target)) { deg[e.source] = (deg[e.source] || 0) + 1; deg[e.target] = (deg[e.target] || 0) + 1; } });
    const els = [
      ...nodes.map((n) => ({ data: { id: n.id, label: shortLabel(n), type: n.type, cat: catOf(n), color: colorOf(n), size: (n.type === "OntologyClass" ? 26 : 16) + Math.min(22, 4 * Math.sqrt(deg[n.id] || 0)) } })),
      ...g.edges.filter((e) => keep.has(e.source) && keep.has(e.target)).map((e, i) => ({ data: { id: `e${i}`, source: e.source, target: e.target, type: relWord(e.type), extracted: !REL_WORDS[e.type] } })),
    ];
    const cy = cytoscape({
      container, elements: els, wheelSensitivity: 0.25, minZoom: 0.15, maxZoom: 3,
      layout: { name: "cose", animate: false, idealEdgeLength: nodes.length > 150 ? 120 : 90, nodeRepulsion: nodes.length > 150 ? 40000 : 14000, gravity: 0.25, numIter: nodes.length > 150 ? 1000 : 1500, randomize: true, nodeOverlap: 20 },
      style: [
        { selector: "node", style: { width: "data(size)", height: "data(size)", "background-color": "data(color)", label: "data(label)", "font-size": 10, "font-family": "Segoe UI, Inter, sans-serif", color: "#374151", "text-valign": "bottom", "text-margin-y": 3, "min-zoomed-font-size": 6, "border-width": 1.5, "border-color": "#fff" } },
        { selector: 'node[type = "OntologyClass"]', style: { "font-weight": 600, "font-size": 11, color: "#0b2545" } },
        { selector: "edge", style: { width: 1, "line-color": "#cbd5e1", "curve-style": "bezier", "target-arrow-shape": "triangle", "target-arrow-color": "#cbd5e1", "arrow-scale": 0.6, opacity: 0.85 } },
        { selector: "edge[?extracted]", style: { "line-color": "#64748b", "target-arrow-color": "#64748b", width: 2, label: "data(type)", "font-size": 9, color: "#475569", "text-rotation": "autorotate", "text-background-color": "#fff", "text-background-opacity": 0.9 } },
        { selector: ".faded", style: { opacity: 0.12 } },
        { selector: "node.off", style: { display: "none" } },
        { selector: "node:selected", style: { "border-width": 3.5, "border-color": "#111827" } },
        { selector: "edge.near", style: { "line-color": "#2c6fc2", "target-arrow-color": "#2c6fc2", width: 1.6, opacity: 1, label: "data(type)", "font-size": 7, color: "#2c6fc2", "text-rotation": "autorotate", "text-background-color": "#fff", "text-background-opacity": 0.85 } },
      ],
    });
    cy.on("tap", "node", (ev) => setSel(ev.target.id()));
    cy.on("tap", (ev) => ev.target === cy && setSel(null));
    return cy;
  };

  // Show or hide a group in place; refit only when the set of shown nodes changes.
  useEffect(() => {
    const cy = cyRef.current; if (!cy) return;
    cy.batch(() => cy.nodes().forEach((n) => n.toggleClass("off", hidden.has(n.data("cat")))));
    cy.fit(cy.nodes(":visible"), 30);
  }, [hidden, ready]);
  // Coming back to the tab: the canvas was laid out while hidden, so size it again.
  useEffect(() => {
    const cy = cyRef.current; if (!cy || !active) return;
    cy.resize();
  }, [active, ready]);

  useEffect(() => {
    const cy = cyRef.current; if (!cy) return;
    cy.elements().removeClass("faded near");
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
  }, [sel, hidden]);

  const toggle = (t) => setHidden((h) => { const n = new Set(h); n.has(t) ? n.delete(t) : n.add(t); return n; });
  const node = sel && byId[sel];
  const near = useMemo(() => !node ? [] : g.edges.filter((e) => e.source === sel || e.target === sel).map((e) => ({ rel: relWord(e.type), out: e.source === sel, n: byId[e.source === sel ? e.target : e.source] })), [sel]);

  return html`
    <div class="grid side-panel">
      <div class="card">
        <div class="card-h">Context graph</div>
        <div class="toolbar"><span>${g.nodes.filter((n) => !hidden.has(catOf(n))).length} nodes · ${g.edges.length} links${g.total ? ` · the most-connected of ${fmt(g.total)} nodes` : ""}</span></div>
        <div class="canvas tall" style=${{ position: "relative" }}><div class="pe-cy" ref=${ref}></div>${ready ? html`<div class="hint">click a node to see its neighbours</div>` : html`<div class="spin"></div>`}</div>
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
            ${[["Entities", "the things mentioned, e.g. a company, a product, a date", kinds], ["Events", "what happened to them, e.g. \"pay off debt\"", ["Event"]], ["Classes", "the categories they belong to, e.g. Org, Product", ["OntologyClass"]]].map(([gname, hint, cats]) => {
              const cs = cats.filter((c) => counts[c]);
              return cs.length ? html`<div key=${gname} style=${{ marginBottom: 10 }}>
                <div class="small" style=${{ margin: "4px 6px 0", fontWeight: 600 }}>${gname}</div>
                <div class="muted small" style=${{ margin: "0 6px 4px" }}>${hint}</div>
                <div class="types">${cs.map((c) => html`<label class="type" key=${c}><input type="checkbox" checked=${!hidden.has(c)} onChange=${() => toggle(c)} /><span class="dot" style=${{ background: color[c], borderRadius: 99 }}></span><span>${catName(c)}</span><span class="muted">${counts[c]}</span></label>`)}</div></div>` : null;
            })}
          </div>
        </div>
      </div>
    </div>`;
}

/* ---------------- ask ---------------- */
// Starter questions written from the dataset's own results, so they fit any dataset.
function suggestions(snap) {
  const out = [];
  const obj = snap && snap.process.objects[0];
  if (obj) out.push(`Where is the biggest bottleneck in the ${obj.name} process?`);
  out.push("Which business rules did Discovery find, and how reliable are they?");
  const docs = (snap && snap.overview.documents) || [];
  if (docs.length) out.push(`What are the key points of ${docs[0].name.replace(/\.[a-z0-9]+$/i, "")}?`);
  const t = snap && [...snap.overview.tables].sort((x, y) => y.rows - x.rows)[0];
  if (t) out.push(`What does the ${t.name} table tell us?`);
  return out.slice(0, 4);
}

// "~" means "about" in an answer ("~210 days"); markdown would read two of them as
// strikethrough, so a single "~" is kept as a plain character.
function md(text) {
  const safe = (text || "").replace(/(^|[^~])~(?!~)/g, "$1\\~");
  return { __html: DOMPurify.sanitize(marked.parse(safe)) };
}

// While the answer is being prepared, say what kind of thing is being looked at.
const THINKING = ["Reading the process map…", "Checking the rules…", "Searching the context graph…", "Looking at the data…", "Putting the answer together…"];

// An answer appears as if typed, a few words at a time.
function Typed({ text, onDone }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) { onDone && onDone(); return; }
    const t = setTimeout(() => setN((k) => Math.min(text.length, k + Math.max(3, Math.round(text.length / 120)))), 16);
    return () => clearTimeout(t);
  }, [n, text]);
  return html`<div dangerouslySetInnerHTML=${md(text.slice(0, n))}></div>`;
}

function Thinking() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((k) => (k + 1) % THINKING.length), 1600); return () => clearInterval(t); }, []);
  return html`<span class="thinking"><i></i><i></i><i></i></span> <span class="muted small">${THINKING[i]}</span>`;
}

function Ask({ dataset, snap, thread, setThread }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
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
      setThread((t) => [...t, { role: "assistant", text: d.answer || d.detail || "No answer.", steps: d.steps || [], error: d.error, fresh: true }]);
    } catch (e) {
      setThread((t) => [...t, { role: "assistant", text: `Could not reach the server: ${e}`, steps: [], error: true }]);
    } finally { setBusy(false); }
  }, [text, busy, thread, dataset]);

  const composer = html`<div class="composer">
    <textarea placeholder="Ask about the data, the process or the rules…" value=${text} onInput=${(e) => setText(e.target.value)}
      onKeyDown=${(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}></textarea>
    <div class="bar"><span class="small">Answers come from the mined results and the data</span>
      <button class="send" disabled=${busy || !text.trim()} onClick=${() => send()}>${I.send}</button></div>
  </div>`;

  if (!thread.length) return html`<div class="chat"><div class="hero">
    <h2><${Logo} size=${38} /> What would you like to know about ${dataset}?</h2>
    ${composer}
    <div class="chips">${suggestions(snap).map((s) => html`<button class="suggest" key=${s} onClick=${() => send(s)}>${I.spark}${s}</button>`)}</div>
  </div></div>`;

  return html`<div class="chat">
    <div class="thread">
      ${thread.map((m, i) => m.role === "user" ? html`<div class="msg user" key=${i}>${m.text}</div>` : html`
        <div class="msg bot" key=${i}>
          <div class="who"><${Logo} /> Discovery</div>
          ${m.error ? html`<div style=${{ color: "var(--red)" }}>${m.text}</div>`
            : m.fresh ? html`<${Typed} text=${m.text} onDone=${() => setThread((t) => t.map((x, k) => (k === i ? { ...x, fresh: false } : x)))} />`
            : html`<div dangerouslySetInnerHTML=${md(m.text)}></div>`}
        </div>`)}
      ${busy && html`<div class="msg bot"><div class="who"><${Logo} /> Discovery</div><${Thinking} /></div>`}
      <div ref=${end}></div>
    </div>
    <div class="dock">${composer}</div>
  </div>`;
}

ReactDOM.createRoot(document.getElementById("root")).render(html`<${App} />`);
