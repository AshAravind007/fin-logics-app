import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Globe,
  Layers,
  Moon,
  ShieldAlert,
  Sun,
  TrendingUp,
  Upload,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const API_BASE = "https://fin-logics-app.onrender.com/api";

const NAV_ITEMS = [
  { id: "audit", label: "Audit", icon: BarChart3 },
  { id: "shortlist", label: "Shortlist", icon: TrendingUp },
  { id: "forecast", label: "Forecast Lab", icon: Activity },
  { id: "india", label: "A_Green", icon: Layers },
  { id: "us", label: "US Watchlist", icon: Globe },
];

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("fl-theme") || "light");
  const [page, setPage] = useState("audit");
  const [viewMode, setViewMode] = useState("brief");
  const [audit, setAudit] = useState(null);
  const [shortlist, setShortlist] = useState([]);
  const [indiaList, setIndiaList] = useState([]);
  const [usList, setUsList] = useState([]);
  const [uploading, setUploading] = useState(false);

  // Forecast Lab state
  const [market, setMarket] = useState("IN");
  const [symbol, setSymbol] = useState("BEL");
  const [forecast, setForecast] = useState(null);
  const [fcLoading, setFcLoading] = useState(false);
  const [fcError, setFcError] = useState("");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("fl-theme", theme);
  }, [theme]);

  useEffect(() => {
    fetch(`${API_BASE}/shortlist`).then((r) => r.json()).then(setShortlist).catch(() => {});
    fetch(`${API_BASE}/screener/IN`).then((r) => r.json()).then(setIndiaList).catch(() => {});
    fetch(`${API_BASE}/screener/US`).then((r) => r.json()).then(setUsList).catch(() => {});
  }, []);

  const pieColors =
    theme === "dark"
      ? ["#EB0028", "#FFFFFF", "#94A3B8", "#64748B", "#475569", "#334155"]
      : ["#111111", "#F95738", "#6B7280", "#9CA3AF", "#D1D5DB", "#E5E7EB"];

  const tooltipStyle = {
    background: theme === "dark" ? "#141418" : "#FFFFFF",
    border: `1px solid ${theme === "dark" ? "rgba(255,255,255,0.12)" : "#E8E8E3"}`,
    borderRadius: 12,
    boxShadow: "0 10px 24px rgba(0,0,0,0.12)",
    color: theme === "dark" ? "#F5F5F7" : "#111111",
  };

  const runForecast = async (targetMarket = market, targetSym = symbol) => {
    if (!targetSym.trim()) return;
    setFcLoading(true);
    setFcError("");
    try {
      const res = await fetch(`${API_BASE}/forecast/${targetMarket}/${targetSym.trim().toUpperCase()}`);
      if (!res.ok) throw new Error(`Could not load data for ${targetSym}`);
      const data = await res.json();
      setForecast(data);
    } catch (err) {
      setFcError(err.message);
      setForecast(null);
    } finally {
      setFcLoading(false);
    }
  };

  useEffect(() => {
    if (page === "forecast" && !forecast) runForecast(market, symbol);
  }, [page]);

  const jumpToForecast = (sym, mkt = "IN") => {
    const clean = String(sym).replace(/^(NSE:|BSE:|BOM:|NASDAQ:|NYSE:|NYSEARCA:)/, "").trim();
    setMarket(mkt);
    setSymbol(clean);
    setPage("forecast");
    runForecast(mkt, clean);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/audit`, { method: "POST", body: form });
      const data = await res.json();
      setAudit(data);
    } catch (err) {
      console.error(err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen">
      {/* Top Header: Brand Left, Controls Right */}
      <header className="sticky top-0 z-50 fl-header">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          {/* Left Top Corner Brand */}
          <button
            onClick={() => setPage("audit")}
            className="text-xl font-bold tracking-tight whitespace-nowrap"
            style={{ color: "var(--ink)" }}
          >
            Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
          </button>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5">
            {/* Brief / Full Switch */}
            <div className="hidden sm:flex p-0.5 rounded-full fl-pill-bar">
              {["brief", "full"].map((m) => (
                <button
                  key={m}
                  onClick={() => setViewMode(m)}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium transition-all duration-200 capitalize ${
                    viewMode === m ? "fl-pill-active" : ""
                  }`}
                  style={viewMode !== m ? { color: "var(--ink-muted)" } : undefined}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Dark / Light Theme Switch */}
            <button
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center transition-transform duration-200 hover:scale-105"
              style={{ color: "var(--ink)" }}
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            {/* Upload Button */}
            <label
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer transition-all duration-200 hover:opacity-85 whitespace-nowrap"
              style={{ color: "var(--ink)" }}
            >
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              {uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-6 pt-8 pb-16">
        {/* Lowered Navigation Tabs Bar (Centered, Clean, Editorial) */}
        <div className="flex justify-center mb-10 overflow-x-auto">
          <nav className="inline-flex items-center gap-1 p-1.5 rounded-full fl-pill-bar">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = page === id;
              return (
                <button
                  key={id}
                  onClick={() => setPage(id)}
                  className={`fl-tab-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap ${
                      active ? "fl-pill-active" : ""
  }`}
>
  <Icon className="w-3.5 h-3.5" />
  {label}
</button>
              );
            })}
          </nav>
        </div>

        {/* Animated Page Container */}
        <div key={page} className="page-transition">
          {/* PORTFOLIO AUDIT */}
          {page === "audit" && (
            <div>
              <h1 className="text-4xl font-semibold tracking-tight">Portfolio Audit</h1>
              <p className="text-sm mt-1.5 mb-8" style={{ color: "var(--ink-muted)" }}>
                Concentration, quality grades, and capital allocation across your holdings.
              </p>

              {!audit ? (
                <div className="fl-card rounded-3xl p-16 text-center">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4"
                    style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)" }}
                  >
                    <Upload className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </div>
                  <h3 className="text-lg font-semibold">Upload Zerodha Holdings</h3>
                  <p className="text-sm mt-1 max-w-sm mx-auto" style={{ color: "var(--ink-muted)" }}>
                    Click <span className="font-medium" style={{ color: "var(--ink)" }}>Upload .xlsx</span> in the top-right bar to generate your live audit.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    <KpiCard label="Portfolio Value" value={`₹${audit.totalValue.toLocaleString("en-IN")}`} />
                    <KpiCard label="A_Green" value={audit.aGreen} />
                    <KpiCard label="B_Blue" value={audit.bBlue} />
                    <KpiCard label="Review Exit" value={audit.dRed} accent />
                  </div>

                  <div className="grid lg:grid-cols-2 gap-6 mb-8">
                    <div className="fl-card rounded-3xl p-6">
                      <h3 className="text-sm font-semibold mb-4">Sector Exposure (₹)</h3>
                      <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={audit.sectorExposure}
                              dataKey="Current_Value"
                              nameKey="Sector"
                              innerRadius={62}
                              outerRadius={95}
                              stroke="none"
                            >
                              {audit.sectorExposure.map((_, idx) => (
                                <Cell key={idx} fill={pieColors[idx % pieColors.length]} />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={tooltipStyle} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="fl-card rounded-3xl p-6 overflow-auto max-h-80">
                      <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" style={{ color: "var(--accent)" }} /> Holdings Snapshot
                      </h3>
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                            <th className="pb-2 font-medium">Symbol</th>
                            <th className="pb-2 font-medium">Grade</th>
                            <th className="pb-2 font-medium">Zone</th>
                            <th className="pb-2 text-right font-medium">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {audit.holdings.map((h, i) => (
                            <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td className="py-2.5 font-semibold">
                                <button
                                  onClick={() => jumpToForecast(h.Sym_Clean, "IN")}
                                  className="hover:opacity-70 transition"
                                  style={{ color: "var(--ink)" }}
                                >
                                  {h.Sym_Clean}
                                </button>
                              </td>
                              <td className="py-2.5" style={{ color: "var(--ink-secondary)" }}>{h.Grade}</td>
                              <td className="py-2.5" style={{ color: "var(--ink-muted)" }}>{h.Zone}</td>
                              <td className="py-2.5 text-right font-medium">₹{Number(h.Current_Value || 0).toLocaleString("en-IN")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* RANKED SHORTLIST */}
          {page === "shortlist" && (
            <div>
              <h1 className="text-4xl font-semibold tracking-tight">Ranked Shortlist</h1>
              <p className="text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                Click any stock to jump directly into its live Forecast Lab cone.
              </p>
              <div className="fl-card rounded-3xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr
                      className="text-[11px] uppercase tracking-wider text-left"
                      style={{
                        color: "var(--ink-muted)",
                        background: "var(--surface-muted)",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <th className="px-6 py-4 font-medium">Score</th>
                      <th className="px-6 py-4 font-medium">Company</th>
                      <th className="px-6 py-4 font-medium">Zone</th>
                      <th className="px-6 py-4 font-medium">ROCE %</th>
                      {viewMode === "full" && <th className="px-6 py-4 font-medium">D/E</th>}
                      <th className="px-6 py-4 text-right font-medium">Price</th>
                      <th className="px-6 py-4 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortlist.map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td className="px-6 py-4 font-semibold" style={{ color: "var(--accent)" }}>
                          {row.Conviction_Score}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-semibold">{row.Company}</div>
                          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>{row.NSE_Sym}</div>
                        </td>
                        <td className="px-6 py-4" style={{ color: "var(--ink-secondary)" }}>{row.Zone}</td>
                        <td className="px-6 py-4 font-medium" style={{ color: "var(--ink-secondary)" }}>{row.ROCE}%</td>
                        {viewMode === "full" && (
                          <td className="px-6 py-4" style={{ color: "var(--ink-muted)" }}>{row.Debt_to_Equity}</td>
                        )}
                        <td className="px-6 py-4 text-right font-semibold">₹{row.Live_Price}</td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => jumpToForecast(row.NSE_Sym, "IN")}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full fl-pill-active text-xs font-medium transition hover:opacity-85"
                          >
                            Forecast <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* FORECAST LAB */}
          {page === "forecast" && (
            <div>
              <h1 className="text-4xl font-semibold tracking-tight">Forecast Lab</h1>
              <p className="text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                1,000-path Monte Carlo cones across 1W / 1M / 1Q / 1Y for India (NSE) and US equities.
              </p>

              <div className="flex flex-wrap gap-3 mb-8">
                <div className="flex p-1 rounded-full fl-pill-bar">
                  {["IN", "US"].map((m) => (
                    <button
                      key={m}
                      onClick={() => setMarket(m)}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 ${
                        market === m ? "fl-pill-active" : ""
                      }`}
                      style={market !== m ? { color: "var(--ink-muted)" } : undefined}
                    >
                      {m === "IN" ? "India (NSE)" : "US (NYSE/NASDAQ)"}
                    </button>
                  ))}
                </div>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === "Enter" && runForecast()}
                  placeholder="BEL, JPM, NVDA..."
                  className="px-4 py-2 rounded-full fl-pill-bar text-sm focus:outline-none w-48"
                  style={{ color: "var(--ink)" }}
                />
                <button
                  onClick={() => runForecast()}
                  className="px-6 py-2 rounded-full fl-pill-active text-sm font-semibold transition hover:opacity-90"
                >
                  {fcLoading ? "Loading..." : "Analyze"}
                </button>
              </div>

              {fcError && (
                <div className="fl-card rounded-2xl p-4 text-sm mb-6" style={{ color: "var(--accent)" }}>
                  {fcError}
                </div>
              )}

              {forecast && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                    <KpiCard label="Price" value={`${forecast.currency}${forecast.price.toLocaleString()}`} />
                    <KpiCard label="Confluence" value={`${forecast.confluence} / 100`} accent />
                    <KpiCard label="Stop-Loss (2×ATR)" value={`${forecast.currency}${forecast.stopLoss.toLocaleString()}`} />
                    <KpiCard label="RSI (14)" value={forecast.rsi} />
                  </div>

                  <div className="fl-card rounded-2xl p-5 mb-6" style={{ borderLeft: "4px solid var(--accent)" }}>
                    <p className="text-sm font-semibold mb-1">Insight — {forecast.ticker}</p>
                    <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                      Strength: {forecast.strengths.join(" • ")}
                    </p>
                    <p className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
                      Risk: {forecast.risks.join(" • ")}
                    </p>
                  </div>

                  <div className="fl-card rounded-3xl p-6 mb-6">
                    <h3 className="text-sm font-semibold mb-4">Trend Structure (Close vs 50 & 200 DMA)</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={forecast.series}>
                          <XAxis dataKey="date" hide />
                          <YAxis domain={["auto", "auto"]} stroke="var(--chart-grid)" fontSize={11} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Area
                            type="monotone"
                            dataKey="close"
                            stroke="var(--chart-line)"
                            fill="var(--chart-fill)"
                            strokeWidth={2}
                          />
                          <Area type="monotone" dataKey="dma50" stroke="var(--accent)" fill="none" strokeWidth={1.6} />
                          <Area type="monotone" dataKey="dma200" stroke="var(--ink-muted)" fill="none" strokeDasharray="4 4" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="fl-card rounded-3xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr
                          className="text-[11px] uppercase tracking-wider text-left"
                          style={{
                            color: "var(--ink-muted)",
                            background: "var(--surface-muted)",
                            borderBottom: "1px solid var(--border)",
                          }}
                        >
                          <th className="px-6 py-3.5 font-medium">Horizon</th>
                          <th className="px-6 py-3.5 font-medium">Bear (P15)</th>
                          <th className="px-6 py-3.5 font-medium">Base (P50)</th>
                          <th className="px-6 py-3.5 font-medium">Bull (P85)</th>
                          <th className="px-6 py-3.5 font-medium">Expected %</th>
                          <th className="px-6 py-3.5 text-right font-medium">Prob. Positive</th>
                        </tr>
                      </thead>
                      <tbody>
                        {forecast.horizons.map((h) => (
                          <tr key={h.horizon} style={{ borderBottom: "1px solid var(--border)" }}>
                            <td className="px-6 py-3.5 font-semibold">{h.horizon}</td>
                            <td className="px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>{forecast.currency}{h.bear}</td>
                            <td className="px-6 py-3.5 font-semibold">{forecast.currency}{h.base}</td>
                            <td className="px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>{forecast.currency}{h.bull}</td>
                            <td
                              className="px-6 py-3.5 font-medium"
                              style={{ color: h.expectedPct >= 0 ? "#10b981" : "var(--accent)" }}
                            >
                              {h.expectedPct}%
                            </td>
                            <td className="px-6 py-3.5 text-right font-semibold">{h.probPositive}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* INDIA SCREENER & US WATCHLIST */}
          {(page === "india" || page === "us") && (
            <ScreenerView
              title={page === "india" ? "A_Green Screener" : "US Watchlist"}
              rows={page === "india" ? indiaList : usList}
              market={page === "india" ? "IN" : "US"}
              onForecast={jumpToForecast}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function KpiCard({ label, value, accent }) {
  return (
    <div className="fl-card rounded-3xl p-6">
      <div className="text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>
        {label}
      </div>
      <div
        className="text-2xl font-semibold mt-1.5 tracking-tight"
        style={{ color: accent ? "var(--accent)" : "var(--ink)" }}
      >
        {value}
      </div>
    </div>
  );
}

function ScreenerView({ title, rows, market, onForecast }) {
  return (
    <div>
      <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
        Showing {rows.length} entries. Click any stock to open its Forecast Lab cone.
      </p>
      <div className="fl-card rounded-3xl overflow-hidden max-h-[70vh] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0" style={{ background: "var(--surface-solid)" }}>
            <tr
              className="text-[11px] uppercase tracking-wider text-left"
              style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}
            >
              <th className="px-6 py-3.5 font-medium">Company</th>
              <th className="px-6 py-3.5 font-medium">Zone</th>
              <th className="px-6 py-3.5 font-medium">Sector</th>
              <th className="px-6 py-3.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 60).map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                <td className="px-6 py-3.5">
                  <div className="font-semibold">{r.Company}</div>
                  <div className="text-xs" style={{ color: "var(--ink-muted)" }}>{r.Sym_Clean || r.Symbol}</div>
                </td>
                <td className="px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>{r.Zone}</td>
                <td className="px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>{r.Sector}</td>
                <td className="px-6 py-3.5 text-right">
                  <button
                    onClick={() => onForecast(r.Sym_Clean || r.Symbol, market)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full fl-pill-active text-xs font-medium transition hover:opacity-85"
                  >
                    Forecast <ArrowRight className="w-3 h-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}