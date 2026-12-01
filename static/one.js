// one.js - interactivity of the one-page site. No calculations of finance here:
// all numbers come ready from the server (core.py, rule.py, forecast.py, evidence.json).
"use strict";

const money = v => Math.round(v).toLocaleString("en-US");
const pctText = (v, d = 0) => (v * 100).toFixed(d) + "%";
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// ---------- Interactive SVG line chart: hover/tap tooltip, crosshair, legend toggles ----------
function lineChart(el, opt) {
  let W = 900; const H = opt.height || 280, P = {l: 64, r: 14, t: 12, b: 26};
  const n = opt.x.length, hidden = new Set();
  el.classList.add("chart");
  el.innerHTML = `<div class="legend"></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px"></svg>
    <div class="hint">Hover or tap the chart to see exact values · click a legend item to hide or show it</div><div class="tip"></div>`;
  const svg = $("svg", el), tip = $(".tip", el), leg = $(".legend", el);
  opt.series.forEach((s, i) => {
    const sp = document.createElement("span");
    sp.innerHTML = `<i style="background:${s.color}"></i>${s.name}`;
    sp.onclick = () => { hidden.has(i) ? hidden.delete(i) : hidden.add(i); sp.classList.toggle("off"); draw(); };
    leg.appendChild(sp);
  });
  let X, Y;
  function draw() {
    W = Math.max(300, Math.round(el.clientWidth - 20) || 900);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const vis = opt.series.filter((s, i) => !hidden.has(i));
    const vals = vis.flatMap(s => s.band ? [...s.lo, ...s.hi] : s.y).filter(v => v != null && isFinite(v));
    if (opt.base != null) vals.push(opt.base);
    let ymin = Math.min(...vals), ymax = Math.max(...vals);
    if (!(ymax > ymin)) { ymin -= 1; ymax += 1; }
    const pad = (ymax - ymin) * 0.04; const nonNeg = ymin >= 0; ymin -= pad; ymax += pad; if (nonNeg) ymin = Math.max(0, ymin);
    X = i => P.l + (n === 1 ? 0 : i / (n - 1)) * (W - P.l - P.r);
    Y = v => P.t + (1 - (v - ymin) / (ymax - ymin)) * (H - P.t - P.b);
    let g = "";
    for (let k = 0; k <= 4; k++) {
      const v = ymin + (ymax - ymin) * k / 4, y = Y(v);
      g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}" stroke="#26324f"/>` +
           `<text x="${P.l - 8}" y="${y + 4}" fill="#95a3bf" font-size="11" text-anchor="end">${opt.fmt(v)}</text>`;
    }
    [0, Math.floor((n - 1) / 2), n - 1].forEach(i =>
      g += `<text x="${X(i)}" y="${H - 6}" fill="#95a3bf" font-size="11" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${opt.x[i]}</text>`);
    if (opt.base != null) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(opt.base)}" y2="${Y(opt.base)}" stroke="#95a3bf" stroke-dasharray="4 4"/>`;
    opt.series.forEach((s, i) => {
      if (hidden.has(i)) return;
      if (s.band) {
        const up = s.hi.map((v, j) => `${X(j).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
        const dn = s.lo.map((v, j) => `${X(j).toFixed(1)},${Y(v).toFixed(1)}`).reverse().join(" ");
        g += `<polygon points="${up} ${dn}" fill="${s.color}" opacity=".35"/>`;
      } else {
        g += `<polyline points="${s.y.map((v, j) => `${X(j).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""}/>`;
      }
    });
    g += `<line class="cross" y1="${P.t}" y2="${H - P.b}" stroke="#e8edf7" stroke-opacity=".4" visibility="hidden"/>`;
    svg.innerHTML = g;
  }
  draw();
  el._redraw = draw; el.dataset.chartReady = "1";
  function show(ev) {
    const r = svg.getBoundingClientRect(), cx = ev.touches ? ev.touches[0].clientX : ev.clientX;
    const px = (cx - r.left) / r.width * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((px - P.l) / (W - P.l - P.r) * (n - 1))));
    const cr = $(".cross", svg); cr.setAttribute("x1", X(i)); cr.setAttribute("x2", X(i)); cr.setAttribute("visibility", "visible");
    tip.innerHTML = `<b>${opt.x[i]}</b>` + opt.series.map((s, k) => hidden.has(k) ? "" : s.band
      ? `<div><span style="color:${s.color}">${s.name}</span><span>${opt.fmt(s.lo[i])} – ${opt.fmt(s.hi[i])}</span></div>`
      : `<div><span style="color:${s.color}">${s.name}</span><span>${opt.fmt(s.y[i])}</span></div>`).join("");
    tip.style.display = "block";
    const left = X(i) / W * r.width;
    tip.style.left = (left > r.width * 0.6 ? Math.max(8, left - tip.offsetWidth - 14) : left + 16) + "px";
    tip.style.top = "36px";
  }
  svg.addEventListener("mousemove", show);
  svg.addEventListener("touchstart", show, {passive: true});
  svg.addEventListener("touchmove", show, {passive: true});
  svg.addEventListener("mouseleave", () => { tip.style.display = "none"; $(".cross", svg).setAttribute("visibility", "hidden"); });
}

// ---------- Interactive bar chart (neighbours of N) ----------
function barChart(el, opt) {
  const W = Math.max(300, Math.round(el.clientWidth - 20) || 900), H = 240, P = {l: 48, r: 14, t: 12, b: 30};
  el.classList.add("chart");
  el.innerHTML = `<div class="legend"><span><i style="background:${opt.color}"></i>${opt.name}</span><span><i style="background:#95a3bf"></i>${opt.lineName}</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px"></svg><div class="hint">Hover or tap a bar to see its numbers</div><div class="tip"></div>`;
  const svg = $("svg", el), tip = $(".tip", el), n = opt.labels.length;
  const top = Math.max(...opt.values, opt.line) * 1.15, bw = (W - P.l - P.r) / n;
  const Y = v => P.t + (1 - v / top) * (H - P.t - P.b);
  let g = "";
  for (let k = 0; k <= 4; k++) { const v = top * k / 4; g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#26324f"/><text x="${P.l - 8}" y="${Y(v) + 4}" fill="#95a3bf" font-size="11" text-anchor="end">${v.toFixed(2)}</text>`; }
  opt.values.forEach((v, i) => {
    const x = P.l + i * bw + bw * 0.18, w = bw * 0.64;
    g += `<rect data-i="${i}" x="${x}" y="${Y(Math.max(v, 0))}" width="${w}" height="${Math.abs(Y(0) - Y(v))}" rx="6" fill="${opt.main[i] ? opt.color : opt.color + "88"}"/>` +
         `<text x="${x + w / 2}" y="${H - 10}" fill="#95a3bf" font-size="12" text-anchor="middle">${opt.labels[i]}</text>`;
  });
  g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(opt.line)}" y2="${Y(opt.line)}" stroke="#95a3bf" stroke-dasharray="5 4"/>`;
  svg.innerHTML = g;
  $$("rect", svg).forEach(rc => {
    const on = ev => { const i = +rc.dataset.i, r = svg.getBoundingClientRect();
      tip.innerHTML = `<b>N = ${opt.labels[i]}${opt.main[i] ? " (main)" : ""}</b>` + opt.details[i].map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join("");
      tip.style.display = "block"; const x = (+rc.getAttribute("x")) / W * r.width; tip.style.left = Math.min(x, r.width - 190) + "px"; tip.style.top = "30px"; };
    rc.addEventListener("mousemove", on); rc.addEventListener("touchstart", on, {passive: true});
  });
  svg.addEventListener("mouseleave", () => tip.style.display = "none");
  el._redraw = () => barChart(el, opt); el.dataset.chartReady = "1";
}

// ---------- Main block: the best ways to reach the goal ----------
const GOAL = { data: null, selected: null, timer: null, seq: 0, all: false };
const GOAL_TOP = 8;                // сначала показываем 8 лучших вариантов, остальные по кнопке
const COLORS = { b95: "#7aa7ff", b75: "#a78bfa", mid: "#e8edf7", target: "#4ade80", put: "#95a3bf", steady: "#fbbf24" };
const KIND = { fund: ["FUND", "b-fund"], mix: ["MIX", "b-mix"], rule: ["RULE", "b-rule"] };
const chanceClass = c => c >= 0.6 ? "pos" : c >= 0.4 ? "mid" : "neg";

function goalRender() {
  const d = GOAL.data; if (!d) return;
  const setText = (sel, t) => $$(sel).forEach(e => e.textContent = t);
  setText(".v-goal", money(d.goal)); setText(".v-years", d.years);
  // Your plan
  const grow = Math.max(d.goal - d.put_in, 0), total = Math.max(d.goal, d.put_in);
  setText("#pl-in", money(d.put_in)); setText("#pl-goal", money(d.goal));
  setText("#pl-in2", money(d.put_in)); setText("#pl-grow", money(grow));
  const bi = $("#pl-bar-in"), bg = $("#pl-bar-grow");
  if (bi) { bi.style.width = (100 * Math.min(d.put_in, d.goal) / total) + "%"; bg.style.width = (100 * grow / total) + "%"; }
  setText("#pl-pct", d.pct === null ? "> 1000%" : d.pct === 0 ? "0%" : d.pct.toFixed(1) + "%");
  setText("#pl-pct-sub", d.pct === null ? "no steady growth gets there" : d.pct === 0 ? "your own money is already enough" : "a year, every year");
  const best = d.options[0];
  setText("#pl-best", best ? pctText(best.chance) : "-"); setText("#pl-best-name", best ? best.name : "");
  setText("#pl-today", d.goal_today ? "≈ " + money(d.goal_today) : "-");
  setText("#pl-infl", d.inflation ? `${money(d.goal)} USD in ${d.years} years, if prices rise ${pctText(d.inflation.rate, 1)} a year` : "inflation data not available");
  setText("#goal-count", d.options.length + " options");
  if (!d.options.length) { $("#goal-table").innerHTML = ""; $("#goal-card").innerHTML = ""; $("#goal-chart").innerHTML = ""; return; }
  const sel = d.options.find(o => o.id === GOAL.selected) || d.options[0]; GOAL.selected = sel.id;
  const bar = c => `<span class="minibar"><i style="width:${Math.round(c * 100)}%"></i></span>`;
  const selIndex = d.options.indexOf(sel);
  const shown = GOAL.all ? d.options : d.options.filter((o, i) => i < GOAL_TOP || i === selIndex);
  $("#goal-table").innerHTML = `<tr><th>Option</th><th>Chance to reach goal</th><th>Middle result</th><th>Bad case (5%)</th><th>Worst fall in history</th><th>Fee / year</th></tr>` +
    shown.map(o => `<tr class="pick ${o.id === sel.id ? "on" : ""}" data-id="${o.id}"><td><span class="tk">${o.name}</span><span class="kbadge ${KIND[o.kind][1]}">${KIND[o.kind][0]}</span>${o.mine ? '<span class="kbadge b-mine">YOUR FUND</span>' : ""}<span class="desc">${o.label}</span></td>
      <td class="ch ${chanceClass(o.chance)}">${pctText(o.chance)}${bar(o.chance)}</td><td>${money(o.values["50"])}</td><td>${money(o.values["5"])}</td>
      <td class="neg">${pctText(o.worst_fall)}</td><td>${o.fee === null ? "-" : o.fee.toFixed(2) + "%"}</td></tr>`).join("");
  $$("#goal-table tr.pick").forEach(tr => tr.onclick = () => { GOAL.selected = tr.dataset.id; goalRender(); });
  const more = $("#goal-more");
  if (more) { more.hidden = d.options.length <= GOAL_TOP;
    more.textContent = GOAL.all ? `Show only the ${GOAL_TOP} best` : `Show all ${d.options.length} options`;
    more.onclick = () => { GOAL.all = !GOAL.all; goalRender(); }; }
  $("#goal-card").innerHTML = `<h4>${sel.name} · in ${d.years} years</h4>
    <div class="line">You put in <b>${money(d.put_in)} USD</b></div>
    <div class="line">Chance to reach ${money(d.goal)} USD <b class="${chanceClass(sel.chance)}">${pctText(sel.chance)}</b></div>
    <div class="line">Middle result <b>${money(sel.values["50"])} USD</b></div>
    <div class="line">Bad (5%) · Good (95%) <b>${money(sel.values["5"])} · ${money(sel.values["95"])}</b></div>
    <div class="line">Chance to end below what you put in <b>${pctText(sel.below_put_in)}</b></div>
    <div class="line">Monthly top-up for a 50% · 75% · 90% chance <b>${money(sel.adds["50"])} · ${money(sel.adds["75"])} · ${money(sel.adds["90"])}</b></div>
    <div class="line">History used <b>${sel.history.start} to ${sel.history.end}</b></div>`;
  const x = sel.steps.map(m => (m / 12).toFixed(1) + " y");
  const series = [{name: "5–95% of scenarios", color: COLORS.b95, band: true, lo: sel.band["5"], hi: sel.band["95"]},
                  {name: "25–75% of scenarios", color: COLORS.b75, band: true, lo: sel.band["25"], hi: sel.band["75"]},
                  {name: "Middle scenario", color: COLORS.mid, y: sel.band["50"], width: 2.6},
                  {name: "Your goal", color: COLORS.target, y: sel.steps.map(() => d.goal), dash: "7 5"},
                  {name: "Money put in", color: COLORS.put, y: sel.put_path, dash: "4 4"}];
  if (d.steady_path && d.pct > 0) series.push({name: `Steady ${d.pct.toFixed(1)}% a year`, color: COLORS.steady, y: d.steady_path});
  lineChart($("#goal-chart"), { x, fmt: v => money(v) + " $", series });
  $("#goal-errors").textContent = d.errors && d.errors.length ? "Not included: " + d.errors.join("; ") : "";
}

function goalParams() {
  const v = id => ($(id) || {}).value || "";
  const form = $("form.hero");
  const p = new URLSearchParams({goal: v("#goal"), amount: v("#amt"), add: v("#add"), years: v("#years")});
  if (form) { const f = new FormData(form); ["my_fund", "start", "end"].forEach(k => f.get(k) !== null && p.set(k, f.get(k))); }
  return p;
}

function goalRefresh() {
  if (!GOAL.data) return;
  const params = goalParams(), body = $("#goal-body"), seq = ++GOAL.seq;
  const link = $("#csv-link"); if (link) link.href = "/download.csv?" + params;
  body.classList.add("updating");
  fetch("/api/goal?" + params).then(r => r.json()).then(j => {
    if (seq !== GOAL.seq) return; body.classList.remove("updating");
    if (j.error) { $("#goal-errors").textContent = j.error; return; }
    GOAL.data = j; goalRender();
  }).catch(() => body.classList.remove("updating"));
}

// ---------- Mix of funds ----------
const MIX_COLORS = ["#fbbf24", "#7aa7ff", "#a78bfa", "#4ade80"];
function initMix() {
  const form = $("#mix-form"); if (!form) return;
  form.addEventListener("submit", ev => {
    ev.preventDefault();
    const rows = $$(".mix-row", form).map(r => [$(".mix-fund", r).value, $(".mix-w", r).value]).filter(r => r[0] || r[1]);
    const params = new URLSearchParams({funds: rows.map(r => r[0]).join(","), weights: rows.map(r => r[1]).join(","),
                                        start: form.dataset.start, end: form.dataset.end});
    const out = $("#mix-out"); out.classList.add("updating");
    fetch("/api/mix?" + params).then(r => r.json()).then(j => {
      out.classList.remove("updating");
      if (j.error) { out.innerHTML = `<div class="error">${j.error}</div>`; return; }
      const name = Object.entries(j.weights).map(([f, w]) => `${w}% ${f}`).join(" + ");
      const pct = v => v === null || v === undefined ? "-" : pctText(v, 2);
      const row = (label, s, cls) => `<tr class="${cls || ""}"><td><b>${label}</b></td><td>${pct(s.cagr)}</td><td>${pct(s.volatility)}</td>
        <td>${s.sharpe === null ? "-" : s.sharpe.toFixed(2)}</td><td class="neg">${pct(s.max_drawdown)}</td><td>${s.fee === null ? "-" : s.fee.toFixed(2) + "%"}</td></tr>`;
      out.innerHTML = `${j.offline.length ? `<div class="offline">${j.offline.join("<br>")}</div>` : ""}
        <div class="table-wrap"><table><tr><th></th><th>Return / year</th><th>Swings</th><th>Sharpe</th><th>Worst fall</th><th>Fee / year</th></tr>
        ${row("Mix: " + name, j.mix, "mixrow")}${Object.entries(j.funds).map(([f, s]) => row(f + " alone", s)).join("")}</table></div>
        <div id="mix-chart" style="margin-top:12px"></div>
        <p class="note">${j.first} to ${j.last}, ${j.days} trading days in common. Growth of 100 USD at the end of each month. Fees are already inside the prices.</p>`;
      const names = Object.keys(j.chart.series);
      lineChart($("#mix-chart"), { x: j.chart.dates, fmt: v => money(v) + " $",
        series: names.map((n, i) => ({name: n === "Mix" ? "Mix: " + name : n, color: MIX_COLORS[i % MIX_COLORS.length],
                                      y: j.chart.series[n], width: n === "Mix" ? 2.8 : 1.6})) });
    }).catch(() => { out.classList.remove("updating"); out.innerHTML = '<div class="error">The mix could not be calculated. Please try again.</div>'; });
  });
}

// ---------- Fund rows: open the full check inside the table ----------
function initDetailCharts(root) {
  $$("[data-fund-chart]", root).forEach(el => {
    const c = JSON.parse(el.dataset.fundChart);
    lineChart(el, { x: c.dates, fmt: v => v.toFixed(1),
      series: [{name: `${c.fund} (growth of 100)`, color: "#7aa7ff", y: c.fund_values}, {name: `${c.bench} (benchmark)`, color: "#a78bfa", y: c.bench_values}]});
  });
  $$("select[data-refetch]", root).forEach(sel => sel.onchange = () => loadDetail(sel.closest(".loader"), sel.value));
}

function loadDetail(box, benchmark) {
  const url = box.dataset.src + (benchmark ? "&benchmark=" + encodeURIComponent(benchmark) : "");
  box.innerHTML = '<div class="loading">Loading the full check…</div>';
  fetch(url).then(r => r.text()).then(html => { box.innerHTML = html; box.dataset.loaded = "1"; initDetailCharts(box); })
    .catch(() => box.innerHTML = '<div class="error">Could not load the full check. Please try again.</div>');
}

function initFundRows() {
  $$("tr.fund").forEach(tr => {
    const detail = document.getElementById("fund-" + tr.dataset.fund);
    const toggle = ev => { ev.preventDefault(); if (!detail) return;
      detail.hidden = !detail.hidden; tr.classList.toggle("open", !detail.hidden);
      const box = $(".loader", detail); if (!detail.hidden && box && !box.dataset.loaded) loadDetail(box); };
    tr.addEventListener("click", toggle);
  });
}

// ---------- Rule Lab: costs toggle and charts ----------
function initRuleLab() {
  $$(".cost-pill").forEach(p => p.onclick = () => {
    $$(".cost-pill").forEach(x => x.classList.toggle("on", x === p));
    $$(".ev-block").forEach(b => b.classList.toggle("on", b.dataset.cost === p.dataset.cost));
  });
  const raw = $("#rl-data"); if (!raw) return;
  const ev = JSON.parse(raw.textContent);
  lineChart($("#rl-equity"), { x: ev.dates, fmt: v => v.toFixed(2) + " $",
    series: [{name: ev.rule_name, color: "#4ade80", y: ev.rule}, {name: ev.bench_name, color: "#95a3bf", y: ev.bench}]});
  lineChart($("#rl-drawdown"), { x: ev.dates, fmt: v => (v * 100).toFixed(1) + "%", height: 220,
    series: [{name: ev.rule_name, color: "#4ade80", y: ev.dd_rule}, {name: ev.bench_name, color: "#f87171", y: ev.dd_bench}]});
  barChart($("#rl-neigh"), { labels: ev.neigh.map(r => r.n), values: ev.neigh.map(r => r.sharpe_gross || 0), main: ev.neigh.map(r => r.main),
    line: ev.neigh[0].sharpe_bench || 0, color: "#7aa7ff", name: "Sharpe of the rule (gross)", lineName: "Buy and hold",
    details: ev.neigh.map(r => [["Sharpe gross", (r.sharpe_gross ?? 0).toFixed(2)], ["Sharpe net", (r.sharpe_net ?? 0).toFixed(2)],
      ["CAGR gross", pctText(r.cagr_gross, 2)], ["Max drawdown", pctText(r.max_drawdown, 2)]]) });
}

// ---------- Tabs ----------
function initTabs() {
  $$(".tabs .pill").forEach(p => p.onclick = () => {
    const box = p.closest(".body");
    $$(".tabs .pill", box).forEach(x => x.classList.toggle("on", x === p));
    $$(".tabpane", box).forEach(x => x.classList.toggle("on", x.id === p.dataset.tab));
  });
}

// redraw charts at their real width when a section opens or the window size changes
function redrawIn(root) { $$("[data-chart-ready]", root).forEach(el => el.offsetParent !== null && el._redraw && el._redraw()); }
document.addEventListener("toggle", ev => { if (ev.target.open) redrawIn(ev.target); }, true);
let resizeTimer = null;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => redrawIn(document), 200); });

document.addEventListener("DOMContentLoaded", () => {
  const raw = $("#goal-data");
  if (raw) { GOAL.data = JSON.parse(raw.textContent); if (GOAL.data) goalRender(); }
  ["#goal", "#amt", "#add", "#years"].forEach(id => { const el = $(id); if (el) el.addEventListener("input", () => {
    clearTimeout(GOAL.timer); GOAL.timer = setTimeout(goalRefresh, 600); }); });
  initFundRows(); initRuleLab(); initTabs(); initMix();
  const usePlan = $("#use-plan-pct");
  if (usePlan) usePlan.addEventListener("click", ev => { ev.preventDefault(); $("#chk-pct").value = usePlan.dataset.pct;
    const hidden = $("form.hero input[name=target]"); if (hidden) hidden.remove(); usePlan.closest("form").submit(); });
  $$("details[data-lazy]").forEach(dt => dt.addEventListener("toggle", () => {
    const box = $(".loader", dt); if (dt.open && box && !box.dataset.loaded) loadDetail(box); }));
});
