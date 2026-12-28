import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Globe,
  Layers,
  LogOut,
  Moon,
  ShieldAlert,
  Sun,
  TrendingUp,
  Upload,
  X,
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

const USERS = {
  aravind: { name: "Aravind Sharma", role: "Portfolio Lead", pass: "finlogics" },
  guest: { name: "Client Access", role: "Viewer", pass: "client123" },
};

const GRADE_LABELS = {
  A_Green: "Core Compounder",
  B_Blue: "Growth Watch",
  C_Yellow: "Hold / Neutral",
  D_Red: "Review Exit",
};

const formatGrade = (raw) => GRADE_LABELS[raw] || raw || "—";

const NAV_ITEMS = [
  { id: "audit", label: "Audit", icon: BarChart3 },
  { id: "shortlist", label: "Shortlist", icon: TrendingUp },
  { id: "forecast", label: "Forecast Lab", icon: Activity },
  { id: "india", label: "Core Picks", icon: Layers },
  { id: "us", label: "US Watchlist", icon: Globe },
];

const GUIDE_ITEMS = [
  {
    term: "Core Compounder",
    desc: "High-conviction businesses with strong return on capital, healthy balance sheets, and consistent earnings momentum.",
  },
  {
    term: "Growth Watch",
    desc: "Quality companies showing solid fundamentals that are worth tracking for better valuation or technical entry points.",
  },
  {
    term: "Hold / Neutral",
    desc: "Adequate businesses currently lacking strong upside catalysts or sitting inside a sideways consolidation zone.",
  },
  {
    term: "Review Exit",
    desc: "Holdings with weakening fundamentals, stretched risk, or sustained breakdown below key moving averages.",
  },
  {
    term: "ROCE % / ROE %",
    desc: "Return on Capital Employed & Return on Equity — measures how efficiently the company turns capital into profit.",
  },
  {
    term: "D/E (Debt to Equity)",
    desc: "Financial leverage ratio. Lower values generally indicate a safer, less debt-dependent balance sheet.",
  },
  {
    term: "Stop-Loss (2×ATR)",
    desc: "Volatility-adjusted exit guard placed two Average True Ranges below price to avoid getting shaken out by normal noise.",
  },
  {
    term: "P15 / P50 / P85 Cones",
    desc: "Monte Carlo probability bands: Bear (15th percentile), Base median (50th), and Bull (85th) outcomes over 1W–1Y.",
  },
];

// Concept A: The Logic Gate F
function FinLogicsLogo({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Fin-Logics logo"
    >
      <rect width="36" height="36" rx="10" fill="var(--ink)" />
      <path d="M10.5 11.5H23.5L20.5 15.5H10.5V11.5Z" fill="var(--bg)" />
      <path d="M10.5 18.5H19L16 22.5H14.5V26H10.5V18.5Z" fill="var(--bg)" opacity="0.92" />
      <circle cx="24.5" cy="21" r="3" fill="var(--accent)" />
    </svg>
  );
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("fl-user") || "null");
    } catch {
      return null;
    }
  });
  const [theme, setTheme] = useState(() => localStorage.getItem("fl-theme") || "light");
  const [page, setPage] = useState("audit");
  const [viewMode, setViewMode] = useState("brief");
  const [showGuide, setShowGuide] = useState(false);

  const [audit, setAudit] = useState(null);
  const [shortlist, setShortlist] = useState([]);
  const [indiaList, setIndiaList] = useState([]);
  const [usList, setUsList] = useState([]);
  const [uploading, setUploading] = useState(false);

  // Interactive cross-filter state for Audit
  const [selectedSector, setSelectedSector] = useState(null);
  const [selectedGrade, setSelectedGrade] = useState(null);

  // Guest timer & preview limits
  const isGuest = user?.username === "guest";
  const [guestSecondsLeft, setGuestSecondsLeft] = useState(null);
  const [sessionExpiredMsg, setSessionExpiredMsg] = useState("");
  const [guestFcList, setGuestFcList] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("fl-guest-fc") || "[]");
    } catch {
      return [];
    }
  });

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

  // 2-minute live countdown & auto-kickout for guest sessions
  useEffect(() => {
    if (!user || user.username !== "guest") {
      setGuestSecondsLeft(null);
      return;
    }

    const updateTimer = () => {
      const expiresAt = Number(localStorage.getItem("fl-guest-expires") || 0);
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setGuestSecondsLeft(remaining);

      if (remaining <= 0) {
        localStorage.removeItem("fl-user");
        localStorage.removeItem("fl-guest-expires");
        localStorage.removeItem("fl-guest-fc");
        setUser(null);
        setGuestFcList([]);
        setSessionExpiredMsg("Your 2-minute guest preview has ended. Sign in as Portfolio Lead for full access.");
      }
    };

    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetch(`${API_BASE}/shortlist`).then((r) => r.json()).then(setShortlist).catch(() => {});
    fetch(`${API_BASE}/screener/IN`).then((r) => r.json()).then(setIndiaList).catch(() => {});
    fetch(`${API_BASE}/screener/US`).then((r) => r.json()).then(setUsList).catch(() => {});
  }, [user]);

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

  const filteredHoldings = useMemo(() => {
    if (!audit?.holdings) return [];
    return audit.holdings.filter((h) => {
      if (selectedSector && h.Sector !== selectedSector) return false;
      if (selectedGrade && h.Grade !== selectedGrade) return false;
      return true;
    });
  }, [audit, selectedSector, selectedGrade]);

  const isForecastLocked =
    isGuest &&
    forecast &&
    !guestFcList.includes(String(forecast.ticker).toUpperCase()) &&
    guestFcList.length >= 2;

  const runForecast = async (targetMarket = market, targetSym = symbol) => {
    if (!targetSym.trim()) return;
    setFcLoading(true);
    setFcError("");
    try {
      const res = await fetch(`${API_BASE}/forecast/${targetMarket}/${targetSym.trim().toUpperCase()}`);
      if (!res.ok) throw new Error(`Could not load data for ${targetSym}`);
      const data = await res.json();
      setForecast(data);

      if (isGuest) {
        const key = String(data.ticker).toUpperCase();
        setGuestFcList((prev) => {
          if (prev.includes(key) || prev.length >= 2) return prev;
          const next = [...prev, key];
          localStorage.setItem("fl-guest-fc", JSON.stringify(next));
          return next;
        });
      }
    } catch (err) {
      setFcError(err.message);
      setForecast(null);
    } finally {
      setFcLoading(false);
    }
  };

  useEffect(() => {
    if (user && page === "forecast" && !forecast) runForecast(market, symbol);
  }, [page, user]);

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
      setSelectedSector(null);
      setSelectedGrade(null);
    } catch (err) {
      console.error(err);
    } finally {
      setUploading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("fl-user");
    localStorage.removeItem("fl-guest-expires");
    localStorage.removeItem("fl-guest-fc");
    setUser(null);
    setGuestFcList([]);
    setSessionExpiredMsg("");
  };

  if (!user) {
    return (
      <LoginScreen
        theme={theme}
        notice={sessionExpiredMsg}
        onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        onLogin={(loggedInUser) => {
          setSessionExpiredMsg("");
          if (loggedInUser.username === "guest") {
            localStorage.setItem("fl-guest-expires", String(Date.now() + 2 * 60 * 1000));
            localStorage.removeItem("fl-guest-fc");
            setGuestFcList([]);
          } else {
            localStorage.removeItem("fl-guest-expires");
          }
          localStorage.setItem("fl-user", JSON.stringify(loggedInUser));
          setUser(loggedInUser);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen">
      {/* Top Header */}
      <header className="sticky top-0 z-50 fl-header">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => setPage("audit")}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight whitespace-nowrap"
            style={{ color: "var(--ink)" }}
          >
            <FinLogicsLogo size={28} />
            <span>
              Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            {/* Brief / Full Switch */}
            <div className="hidden sm:flex p-0.5 rounded-full fl-pill-bar">
              {["brief", "full"].map((m) => (
                <button
                  key={m}
                  onClick={() => setViewMode(m)}
                  className={`fl-tab-btn px-3 py-1 rounded-full text-[11px] font-medium capitalize ${
                    viewMode === m ? "fl-pill-active" : ""
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Guest Live Countdown Timer */}
            {isGuest && guestSecondsLeft !== null && (
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full fl-pill-bar text-xs font-semibold tabular-nums whitespace-nowrap"
                style={{
                  color: guestSecondsLeft <= 30 ? "var(--accent)" : "var(--ink)",
                  borderColor: guestSecondsLeft <= 30 ? "var(--accent)" : undefined,
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full animate-pulse"
                  style={{ background: guestSecondsLeft <= 30 ? "var(--accent)" : "#10b981" }}
                />
                {String(Math.floor(guestSecondsLeft / 60)).padStart(2, "0")}:
                {String(guestSecondsLeft % 60).padStart(2, "0")}
              </div>
            )}

            {/* Metric Guide Button */}
            <button
              onClick={() => setShowGuide(true)}
              title="Metric & Label Guide"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium hover:opacity-80"
              style={{ color: "var(--ink)" }}
            >
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Guide</span>
            </button>

            {/* Dark / Light Switch */}
            <button
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center hover:scale-105 transition-transform"
              style={{ color: "var(--ink)" }}
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            {/* Upload */}
            <label
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer hover:opacity-85 whitespace-nowrap"
              style={{ color: "var(--ink)" }}
            >
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              {uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>

            {/* Sign out */}
            <button
              onClick={handleLogout}
              title={`Sign out (${user.name})`}
              className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center hover:opacity-75"
              style={{ color: "var(--ink-muted)" }}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-6 pt-8 pb-16">
        {/* Lowered Navigation Tabs Bar */}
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
                Welcome back, {user.name.split(" ")[0]}. Click any widget or chart slice to filter your holdings.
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
                    <KpiCard
                      label="Portfolio Value"
                      value={`₹${audit.totalValue.toLocaleString("en-IN")}`}
                      active={!selectedGrade && !selectedSector}
                      onClick={() => {
                        setSelectedGrade(null);
                        setSelectedSector(null);
                      }}
                    />
                    <KpiCard
                      label="Core Compounders"
                      value={audit.aGreen}
                      active={selectedGrade === "A_Green"}
                      onClick={() => setSelectedGrade((g) => (g === "A_Green" ? null : "A_Green"))}
                    />
                    <KpiCard
                      label="Growth Watch"
                      value={audit.bBlue}
                      active={selectedGrade === "B_Blue"}
                      onClick={() => setSelectedGrade((g) => (g === "B_Blue" ? null : "B_Blue"))}
                    />
                    <KpiCard
                      label="Review Exit"
                      value={audit.dRed}
                      accent
                      active={selectedGrade === "D_Red"}
                      onClick={() => setSelectedGrade((g) => (g === "D_Red" ? null : "D_Red"))}
                    />
                  </div>

                  {(selectedSector || selectedGrade) && (
                    <div className="flex flex-wrap items-center gap-2 mb-5 text-xs">
                      <span style={{ color: "var(--ink-muted)" }}>Filtered by:</span>
                      {selectedSector && (
                        <button
                          onClick={() => setSelectedSector(null)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full fl-pill-active"
                        >
                          Sector: {selectedSector} <X className="w-3 h-3" />
                        </button>
                      )}
                      {selectedGrade && (
                        <button
                          onClick={() => setSelectedGrade(null)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full fl-pill-active"
                        >
                          {formatGrade(selectedGrade)} <X className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setSelectedSector(null);
                          setSelectedGrade(null);
                        }}
                        className="underline ml-1"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Clear all
                      </button>
                    </div>
                  )}

                  <div className="grid lg:grid-cols-2 gap-6 mb-8">
                    <div className="fl-card rounded-3xl p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-semibold">Sector Exposure (₹)</h3>
                        <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                          Click slice to filter
                        </span>
                      </div>
                      <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart style={{ outline: "none" }}>
                            <Pie
                              data={audit.sectorExposure}
                              dataKey="Current_Value"
                              nameKey="Sector"
                              innerRadius={62}
                              outerRadius={95}
                              stroke="none"
                              isAnimationActive={true}
                              onClick={(entry) => {
                                const sec = entry?.Sector || entry?.name;
                                if (!sec) return;
                                setSelectedSector((prev) => (prev === sec ? null : sec));
                              }}
                              style={{ cursor: "pointer", outline: "none" }}
                            >
                              {audit.sectorExposure.map((entry, idx) => {
                                const isDimmed = selectedSector && entry.Sector !== selectedSector;
                                return (
                                  <Cell
                                    key={idx}
                                    fill={pieColors[idx % pieColors.length]}
                                    fillOpacity={isDimmed ? 0.25 : 1}
                                    style={{ outline: "none", cursor: "pointer" }}
                                  />
                                );
                              })}
                            </Pie>
                            <Tooltip contentStyle={tooltipStyle} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="fl-card rounded-3xl p-6 overflow-auto max-h-80">
                      <h3 className="text-sm font-semibold mb-4 flex items-center justify-between">
                        <span className="inline-flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4" style={{ color: "var(--accent)" }} />
                          Holdings Snapshot ({filteredHoldings.length})
                        </span>
                      </h3>
                      <table className="w-full text-xs">
                        <thead>
                          <tr
                            className="text-left"
                            style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}
                          >
                            <th className="pb-2 font-medium">Symbol</th>
                            <th className="pb-2 font-medium">Rating</th>
                            <th className="pb-2 font-medium">Zone</th>
                            {viewMode === "full" && <th className="pb-2 font-medium">Sector</th>}
                            <th className="pb-2 text-right font-medium">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredHoldings.map((h, i) => (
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
                              <td className="py-2.5" style={{ color: "var(--ink-secondary)" }}>
                                {formatGrade(h.Grade)}
                              </td>
                              <td className="py-2.5" style={{ color: "var(--ink-muted)" }}>
                                {h.Zone || "—"}
                              </td>
                              {viewMode === "full" && (
                                <td className="py-2.5" style={{ color: "var(--ink-muted)" }}>
                                  {h.Sector || "—"}
                                </td>
                              )}
                              <td className="py-2.5 text-right font-medium">
                                ₹{Number(h.Current_Value || 0).toLocaleString("en-IN")}
                              </td>
                            </tr>
                          ))}
                          {filteredHoldings.length === 0 && (
                            <tr>
                              <td
                                colSpan={viewMode === "full" ? 5 : 4}
                                className="py-8 text-center"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                No holdings match the selected filter.
                              </td>
                            </tr>
                          )}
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
                Switch to <span className="font-medium" style={{ color: "var(--ink)" }}>Full</span> in the top bar for deeper fundamental metrics.
              </p>
              <div className="fl-card rounded-3xl overflow-x-auto">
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
                      {viewMode === "full" && (
                        <>
                          <th className="px-6 py-4 font-medium">Sector</th>
                          <th className="px-6 py-4 font-medium">D/E</th>
                          <th className="px-6 py-4 font-medium">ROE %</th>
                          <th className="px-6 py-4 font-medium">P/E</th>
                        </>
                      )}
                      <th className="px-6 py-4 text-right font-medium">Price</th>
                      <th className="px-6 py-4 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortlist.map((row, idx) => (
                      <tr
                        key={idx}
                        style={{
                          borderBottom: "1px solid var(--border)",
                          filter: isGuest && idx >= 2 ? "blur(5px)" : "none",
                          userSelect: isGuest && idx >= 2 ? "none" : "auto",
                          pointerEvents: isGuest && idx >= 2 ? "none" : "auto",
                        }}
                      >
                        <td className="px-6 py-4 font-semibold" style={{ color: "var(--accent)" }}>
                          {row.Conviction_Score}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-semibold">{row.Company}</div>
                          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                            {row.NSE_Sym}
                          </div>
                        </td>
                        <td className="px-6 py-4" style={{ color: "var(--ink-secondary)" }}>
                          {row.Zone}
                        </td>
                        <td className="px-6 py-4 font-medium" style={{ color: "var(--ink-secondary)" }}>
                          {row.ROCE}%
                        </td>
                        {viewMode === "full" && (
                          <>
                            <td className="px-6 py-4 text-xs" style={{ color: "var(--ink-muted)" }}>
                              {row.Sector || "—"}
                            </td>
                            <td className="px-6 py-4" style={{ color: "var(--ink-muted)" }}>
                              {row.Debt_to_Equity ?? "—"}
                            </td>
                            <td className="px-6 py-4" style={{ color: "var(--ink-muted)" }}>
                              {row.ROE != null ? `${row.ROE}%` : "—"}
                            </td>
                            <td className="px-6 py-4" style={{ color: "var(--ink-muted)" }}>
                              {row.PE ?? "—"}
                            </td>
                          </>
                        )}
                        <td className="px-6 py-4 text-right font-semibold">₹{row.Live_Price}</td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => jumpToForecast(row.NSE_Sym, "IN")}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full fl-pill-active text-xs font-medium hover:opacity-85"
                          >
                            Forecast <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isGuest && shortlist.length > 2 && (
                  <div
                    className="px-6 py-4 flex items-center justify-between gap-4 text-xs"
                    style={{ background: "var(--surface-muted)", borderTop: "1px solid var(--border)" }}
                  >
                    <span style={{ color: "var(--ink-muted)" }}>
                      Showing 2 of {shortlist.length} ranked opportunities in Guest Preview.
                    </span>
                    <button onClick={handleLogout} className="px-4 py-1.5 rounded-full fl-pill-active font-semibold">
                      Unlock All
                    </button>
                  </div>
                )}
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
                      className={`fl-tab-btn px-4 py-1.5 rounded-full text-xs font-semibold ${
                        market === m ? "fl-pill-active" : ""
                      }`}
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
                  className="px-6 py-2 rounded-full fl-pill-active text-sm font-semibold hover:opacity-90"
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
                <div className="relative">
                  <div
                    style={{
                      filter: isForecastLocked ? "blur(7px)" : "none",
                      pointerEvents: isForecastLocked ? "none" : "auto",
                    }}
                  >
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
                              <td className="px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                                {forecast.currency}
                                {h.bear}
                              </td>
                              <td className="px-6 py-3.5 font-semibold">
                                {forecast.currency}
                                {h.base}
                              </td>
                              <td className="px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>
                                {forecast.currency}
                                {h.bull}
                              </td>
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
                  </div>
                  {isForecastLocked && (
                    <GuestLockOverlay
                      title="2 Free Forecasts Used"
                      subtitle="Guest preview allows 2 live Monte Carlo forecasts. Sign in for unlimited India & US analysis."
                      onSignIn={handleLogout}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* CORE PICKS & US WATCHLIST */}
          {(page === "india" || page === "us") && (
            <div className="relative">
              <div style={{ filter: isGuest ? "blur(6px)" : "none", pointerEvents: isGuest ? "none" : "auto" }}>
                <ScreenerView
                  title={page === "india" ? "Core Picks Screener" : "US Watchlist"}
                  rows={page === "india" ? indiaList : usList}
                  market={page === "india" ? "IN" : "US"}
                  viewMode={viewMode}
                  onForecast={jumpToForecast}
                />
              </div>
              {isGuest && (
                <GuestLockOverlay
                  title={page === "india" ? "Core Picks Locked" : "US Watchlist Locked"}
                  subtitle="Full equity screeners and conviction zones are available to Portfolio Lead accounts."
                  onSignIn={handleLogout}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {/* Plain-English Guide Drawer */}
      {showGuide && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowGuide(false)} />
          <div
            className="relative w-full max-w-md h-full p-6 overflow-y-auto fl-card border-l"
            style={{ background: "var(--surface-solid)" }}
          >
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2.5">
                <FinLogicsLogo size={24} />
                <h2 className="text-lg font-semibold">Fin-Logics Guide</h2>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs mb-6" style={{ color: "var(--ink-muted)" }}>
              Plain-English definitions for the ratings, ratios, and forecast bands used across the workspace.
            </p>
            <div className="space-y-4">
              {GUIDE_ITEMS.map((item) => (
                <div
                  key={item.term}
                  className="p-4 rounded-2xl"
                  style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
                >
                  <div className="text-sm font-semibold mb-1" style={{ color: "var(--ink)" }}>
                    {item.term}
                  </div>
                  <div className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                    {item.desc}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function GuestLockOverlay({ title, subtitle, onSignIn }) {
  return (
    <div
      className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center rounded-3xl"
      style={{
        background: "color-mix(in srgb, var(--bg) 55%, transparent)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
      }}
    >
      <div className="px-6 py-5 rounded-3xl fl-card max-w-xs" style={{ background: "var(--surface-solid)" }}>
        <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: "var(--accent)" }}>
          Guest Preview
        </div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-xs mt-1 mb-4" style={{ color: "var(--ink-muted)" }}>
          {subtitle}
        </p>
        <button onClick={onSignIn} className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90">
          Sign in for full access
        </button>
      </div>
    </div>
  );
}

function LoginScreen({ theme, notice, onToggleTheme, onLogin }) {
  const [username, setUsername] = useState("aravind");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const submit = (e) => {
    e.preventDefault();
    const record = USERS[username.trim().toLowerCase()];
    if (!record || record.pass !== password) {
      setError("Invalid username or passcode.");
      return;
    }
    onLogin({ username: username.trim().toLowerCase(), name: record.name, role: record.role });
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm fl-card rounded-3xl p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2.5">
            <FinLogicsLogo size={32} />
            <div>
              <div className="text-lg font-bold tracking-tight leading-none">
                Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
              </div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--ink-muted)" }}>
                Structured Equity Intelligence
              </div>
            </div>
          </div>
          <button
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center"
            style={{ color: "var(--ink)" }}
          >
            {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        </div>

        {notice && (
          <div
            className="mb-4 px-3.5 py-2.5 rounded-2xl text-xs"
            style={{
              background: "color-mix(in srgb, var(--accent) 10%, transparent)",
              color: "var(--accent)",
              border: "1px solid color-mix(in srgb, var(--accent) 25%, transparent)",
            }}
          >
            {notice}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>
              Username
            </label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="aravind or guest"
              className="mt-1 w-full px-4 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
              style={{ color: "var(--ink)" }}
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>
              Passcode
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full px-4 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
              style={{ color: "var(--ink)" }}
            />
          </div>
          {error && (
            <p className="text-xs" style={{ color: "var(--accent)" }}>
              {error}
            </p>
          )}
          <button type="submit" className="w-full py-2.5 rounded-full fl-pill-active text-sm font-semibold hover:opacity-90">
            Sign in
          </button>
        </form>

        <p className="text-[11px] mt-5 text-center" style={{ color: "var(--ink-muted)" }}>
          Demo users: <span className="font-medium">aravind</span> / <span className="font-medium">finlogics</span> •{" "}
          <span className="font-medium">guest</span> / <span className="font-medium">client123</span>
        </p>
      </div>
    </div>
  );
}

function KpiCard({ label, value, accent, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className="fl-card rounded-3xl p-6 text-left w-full"
      style={{
        borderColor: active ? "var(--accent)" : undefined,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <div className="text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>
        {label}
      </div>
      <div
        className="text-2xl font-semibold mt-1.5 tracking-tight"
        style={{ color: accent ? "var(--accent)" : "var(--ink)" }}
      >
        {value}
      </div>
    </button>
  );
}

function ScreenerView({ title, rows, market, viewMode, onForecast }) {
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
              {viewMode === "full" && (
                <>
                  <th className="px-6 py-3.5 font-medium">ROCE %</th>
                  <th className="px-6 py-3.5 font-medium">P/E</th>
                </>
              )}
              <th className="px-6 py-3.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 60).map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                <td className="px-6 py-3.5">
                  <div className="font-semibold">{r.Company}</div>
                  <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    {r.Sym_Clean || r.Symbol}
                  </div>
                </td>
                <td className="px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>
                  {r.Zone}
                </td>
                <td className="px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                  {r.Sector}
                </td>
                {viewMode === "full" && (
                  <>
                    <td className="px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                      {r.ROCE != null ? `${r.ROCE}%` : "—"}
                    </td>
                    <td className="px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                      {r.PE ?? "—"}
                    </td>
                  </>
                )}
                <td className="px-6 py-3.5 text-right">
                  <button
                    onClick={() => onForecast(r.Sym_Clean || r.Symbol, market)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full fl-pill-active text-xs font-medium hover:opacity-85"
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