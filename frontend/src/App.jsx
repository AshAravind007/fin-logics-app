import React, { useEffect, useMemo, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Globe,
  Layers,
  LogOut,
  Moon,
  Plus,
  ShieldAlert,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  Wallet,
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

const ASSET_CATEGORIES = ["Stock", "PF / EPF", "Cash / FD", "Gold", "Land / Property", "Other"];

const formatGrade = (raw) => GRADE_LABELS[raw] || raw || "—";

const NAV_ITEMS = [
  { id: "audit", label: "Audit", icon: BarChart3 },
  { id: "wealth", label: "Wealth", icon: Wallet },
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
    desc: "Quality companies showing solid fundamentals worth tracking for better valuation or technical entry points.",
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

// Faithful vector SVG recreation of your uploaded Fin-Logics logo (auto Light / Dark mode)
function FinLogicsLogo({ size = 30 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Fin-Logics logo"
    >
      <path
        d="M27.5 64.5L39.5 47.5L52.5 59.5L71.5 34.5"
        stroke="var(--ink)"
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M55.5 35.5L73.5 32.5L71.5 50.5"
        stroke="var(--ink)"
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="17.5" cy="74.5" r="7.5" fill="var(--accent)" />
    </svg>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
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

  // Manual Wealth & Investments (synced with Firebase Firestore)
  const [manualAssets, setManualAssets] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("fl-manual-assets") || "[]");
    } catch {
      return [];
    }
  });
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [newAsset, setNewAsset] = useState({
    category: "PF / EPF",
    name: "",
    amount: "",
    request: "",
  });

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
    const t = setTimeout(() => setShowSplash(false), 1600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("fl-theme", theme);
  }, [theme]);

  // Load saved wealth entries from Firebase Firestore when user signs in
  useEffect(() => {
    if (!user || user.username === "guest") {
      setCloudLoaded(true);
      return;
    }
    const loadFromCloud = async () => {
      try {
        const snap = await getDoc(doc(db, "wealth", user.username));
        if (snap.exists() && Array.isArray(snap.data().items)) {
          setManualAssets(snap.data().items);
          localStorage.setItem("fl-manual-assets", JSON.stringify(snap.data().items));
        }
      } catch (err) {
        console.error("Firestore load error:", err);
      } finally {
        setCloudLoaded(true);
      }
    };
    loadFromCloud();
  }, [user]);

  // Auto-save wealth entries to both localStorage (instant) and Firestore (permanent)
  useEffect(() => {
    localStorage.setItem("fl-manual-assets", JSON.stringify(manualAssets));
    if (!user || user.username === "guest" || !cloudLoaded) return;
    setDoc(doc(db, "wealth", user.username), { items: manualAssets }).catch((err) =>
      console.error("Firestore save error:", err)
    );
  }, [manualAssets, user, cloudLoaded]);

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
        setSessionExpiredMsg("Your 2-minute guest preview has ended. Sign in for full access.");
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

  const manualTotal = useMemo(
    () => manualAssets.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [manualAssets]
  );

  const manualByCategory = useMemo(() => {
    const map = {};
    manualAssets.forEach((a) => {
      map[a.category] = (map[a.category] || 0) + Number(a.amount || 0);
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [manualAssets]);

  const handleAddManualAsset = (e) => {
    e.preventDefault();
    const amt = Number(newAsset.amount);
    if (!newAsset.name.trim() || !amt || amt <= 0) return;
    setManualAssets((prev) => [
      {
        id: Date.now(),
        category: newAsset.category,
        name: newAsset.name.trim(),
        amount: amt,
        request: newAsset.request.trim(),
      },
      ...prev,
    ]);
    setNewAsset({ category: newAsset.category, name: "", amount: "", request: "" });
  };

  const handleDeleteManualAsset = (id) => {
    setManualAssets((prev) => prev.filter((item) => item.id !== id));
  };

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
      if (!res.ok || !Array.isArray(data?.holdings)) {
        alert(data?.detail || "Could not parse this file. Check that it has a Symbol/Stock column.");
        return;
      }
      setAudit({
        ...data,
        totalValue: Number(data.totalValue || 0),
        sectorExposure: Array.isArray(data.sectorExposure) ? data.sectorExposure : [],
        holdings: data.holdings,
      });
      setSelectedSector(null);
      setSelectedGrade(null);
    } catch (err) {
      alert("Upload failed: " + err.message);
      console.error(err);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("fl-user");
    localStorage.removeItem("fl-guest-expires");
    localStorage.removeItem("fl-guest-fc");
    setUser(null);
    setGuestFcList([]);
    setCloudLoaded(false);
    setSessionExpiredMsg("");
  };

  const splashElement = showSplash ? (
    <div className="fl-splash-overlay" aria-hidden="true">
      <div className="fl-splash-content">
        <FinLogicsLogo size={68} />
        <div className="text-2xl font-bold tracking-tight" style={{ color: "var(--ink)" }}>
          Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
        </div>
      </div>
    </div>
  ) : null;

  if (!user) {
    return (
      <>
        {splashElement}
        <LoginScreen
          theme={theme}
          notice={sessionExpiredMsg}
          onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
          onLogin={(loggedInUser) => {
            setSessionExpiredMsg("");
            setCloudLoaded(false);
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
      </>
    );
  }

  return (
    <div className="min-h-screen">
      {splashElement}

      {/* Top Header */}
      <header className="sticky top-0 z-50 fl-header">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <button
            onClick={() => setPage("audit")}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight whitespace-nowrap"
            style={{ color: "var(--ink)" }}
          >
            <FinLogicsLogo size={26} />
            <span>
              Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
            </span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Brief / Full Switch */}
            <div className="hidden md:flex p-0.5 rounded-full fl-pill-bar">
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

            {/* Guest Countdown */}
            {isGuest && guestSecondsLeft !== null && (
              <div
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full fl-pill-bar text-[11px] font-semibold tabular-nums"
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

            {/* Guide */}
            <button
              onClick={() => setShowGuide(true)}
              title="Guide"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium"
              style={{ color: "var(--ink)" }}
            >
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Guide</span>
            </button>

            {/* Theme */}
            <button
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center"
              style={{ color: "var(--ink)" }}
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            {/* Broker-agnostic Upload */}
            <label
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{ color: "var(--ink)" }}
            >
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">
                {uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}
              </span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>

            {/* Sign out */}
            <button
              onClick={handleLogout}
              title={`Sign out (${user.name})`}
              className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center"
              style={{ color: "var(--ink-muted)" }}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-16">
        {/* Scroll-friendly Nav Tabs Bar */}
        <div className="flex justify-start sm:justify-center mb-6 sm:mb-10 overflow-x-auto pb-1">
          <nav className="inline-flex items-center gap-1 p-1 sm:p-1.5 rounded-full fl-pill-bar">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = page === id;
              return (
                <button
                  key={id}
                  onClick={() => setPage(id)}
                  className={`fl-tab-btn inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-medium whitespace-nowrap ${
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

        <div key={page} className="page-transition">
          {/* PORTFOLIO AUDIT */}
          {page === "audit" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Portfolio Audit</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6 sm:mb-8" style={{ color: "var(--ink-muted)" }}>
                Works with Zerodha, Groww, Upstox, Angel One, Dhan & custom spreadsheets. Click any widget or slice to filter.
              </p>

              {!audit ? (
                <div className="fl-card rounded-3xl p-8 sm:p-16 text-center">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4"
                    style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)" }}
                  >
                    <Upload className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold">Upload Holdings (.xlsx / .csv)</h3>
                  <p className="text-xs sm:text-sm mt-1 max-w-sm mx-auto" style={{ color: "var(--ink-muted)" }}>
                    Click the upload icon in the top-right bar, or open the{" "}
                    <button onClick={() => setPage("wealth")} className="underline font-medium" style={{ color: "var(--ink)" }}>
                      Wealth
                    </button>{" "}
                    tab to add stocks, PF, cash, gold, or land manually.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
                    <KpiCard
                      label="Broker Holdings"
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

                  <div className="grid lg:grid-cols-2 gap-4 sm:gap-6 mb-8">
                    <div className="fl-card rounded-3xl p-5 sm:p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-semibold">Sector Exposure (₹)</h3>
                        <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                          Tap slice to filter
                        </span>
                      </div>
                      <div className="h-56 sm:h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart style={{ outline: "none" }}>
                            <Pie
                              data={audit.sectorExposure}
                              dataKey="Current_Value"
                              nameKey="Sector"
                              innerRadius={56}
                              outerRadius={88}
                              stroke="none"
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

                    <div className="fl-card rounded-3xl p-5 sm:p-6 overflow-x-auto max-h-80">
                      <h3 className="text-sm font-semibold mb-4 inline-flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" style={{ color: "var(--accent)" }} />
                        Holdings Snapshot ({filteredHoldings.length})
                      </h3>
                      <table className="w-full text-xs min-w-[340px]">
                        <thead>
                          <tr
                            className="text-left"
                            style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}
                          >
                            <th className="pb-2 font-medium">Symbol</th>
                            <th className="pb-2 font-medium">Rating</th>
                            <th className="pb-2 font-medium">Zone</th>
                            <th className="pb-2 text-right font-medium">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredHoldings.map((h, i) => (
                            <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td className="py-2.5 font-semibold">
                                <button onClick={() => jumpToForecast(h.Sym_Clean, "IN")} style={{ color: "var(--ink)" }}>
                                  {h.Sym_Clean}
                                </button>
                              </td>
                              <td className="py-2.5" style={{ color: "var(--ink-secondary)" }}>
                                {formatGrade(h.Grade)}
                              </td>
                              <td className="py-2.5" style={{ color: "var(--ink-muted)" }}>
                                {h.Zone || "—"}
                              </td>
                              <td className="py-2.5 text-right font-medium">
                                ₹{Number(h.Current_Value || 0).toLocaleString("en-IN")}
                              </td>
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

          {/* WEALTH & MANUAL INVESTMENTS */}
          {page === "wealth" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Wealth Tracker</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                Synced to Firebase Firestore. Add stocks, PF / EPF, cash, gold, land, or any other investment.
              </p>

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-6">
                <KpiCard label="Manual Assets" value={`₹${manualTotal.toLocaleString("en-IN")}`} accent />
                <KpiCard
                  label="Combined Net Worth"
                  value={`₹${((audit?.totalValue || 0) + manualTotal).toLocaleString("en-IN")}`}
                />
                <KpiCard label="Entries Tracked" value={manualAssets.length} />
              </div>

              <form onSubmit={handleAddManualAsset} className="fl-card rounded-3xl p-5 sm:p-6 mb-6">
                <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                  <Plus className="w-4 h-4" style={{ color: "var(--accent)" }} /> Add Investment
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <select
                    value={newAsset.category}
                    onChange={(e) => setNewAsset({ ...newAsset, category: e.target.value })}
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)", background: "var(--surface-solid)" }}
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    value={newAsset.name}
                    onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })}
                    placeholder="Name (e.g., EPF, Gold, Plot)"
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)" }}
                  />
                  <input
                    type="number"
                    min="1"
                    value={newAsset.amount}
                    onChange={(e) => setNewAsset({ ...newAsset, amount: e.target.value })}
                    placeholder="Amount invested (₹)"
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)" }}
                  />
                  <input
                    value={newAsset.request}
                    onChange={(e) => setNewAsset({ ...newAsset, request: e.target.value })}
                    placeholder="Request / note (optional)"
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)" }}
                  />
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90"
                  >
                    Save Investment
                  </button>
                </div>
              </form>

              <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
                <div className="fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-4">Allocation by Type</h3>
                  {manualByCategory.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>
                      Add an entry above to see your mix.
                    </p>
                  ) : (
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart style={{ outline: "none" }}>
                          <Pie
                            data={manualByCategory}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={76}
                            stroke="none"
                          >
                            {manualByCategory.map((_, idx) => (
                              <Cell key={idx} fill={pieColors[idx % pieColors.length]} style={{ outline: "none" }} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2 fl-card rounded-3xl p-5 sm:p-6 overflow-x-auto">
                  <h3 className="text-sm font-semibold mb-4">Your Entries ({manualAssets.length})</h3>
                  {manualAssets.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>
                      No manual investments added yet.
                    </p>
                  ) : (
                    <table className="w-full text-xs sm:text-sm min-w-[460px]">
                      <thead>
                        <tr
                          className="text-[11px] uppercase tracking-wider text-left"
                          style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}
                        >
                          <th className="pb-2.5 font-medium">Type</th>
                          <th className="pb-2.5 font-medium">Name</th>
                          <th className="pb-2.5 font-medium">Request / Note</th>
                          <th className="pb-2.5 text-right font-medium">Invested</th>
                          <th className="pb-2.5 text-right font-medium" />
                        </tr>
                      </thead>
                      <tbody>
                        {manualAssets.map((item) => (
                          <tr key={item.id} style={{ borderBottom: "1px solid var(--border)" }}>
                            <td className="py-3 text-xs font-medium" style={{ color: "var(--accent)" }}>
                              {item.category}
                            </td>
                            <td className="py-3 font-semibold">{item.name}</td>
                            <td className="py-3 text-xs" style={{ color: "var(--ink-muted)" }}>
                              {item.request || "—"}
                            </td>
                            <td className="py-3 text-right font-semibold">
                              ₹{Number(item.amount).toLocaleString("en-IN")}
                            </td>
                            <td className="py-3 text-right">
                              <button
                                onClick={() => handleDeleteManualAsset(item.id)}
                                aria-label="Delete"
                                className="p-1.5 rounded-full hover:opacity-70"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* RANKED SHORTLIST */}
          {page === "shortlist" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Ranked Shortlist</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                Switch to <span className="font-medium" style={{ color: "var(--ink)" }}>Full</span> on desktop for deeper fundamental metrics.
              </p>
              <div className="fl-card rounded-3xl overflow-x-auto">
                <table className="w-full text-xs sm:text-sm min-w-[560px]">
                  <thead>
                    <tr
                      className="text-[11px] uppercase tracking-wider text-left"
                      style={{
                        color: "var(--ink-muted)",
                        background: "var(--surface-muted)",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <th className="px-4 sm:px-6 py-4 font-medium">Score</th>
                      <th className="px-4 sm:px-6 py-4 font-medium">Company</th>
                      <th className="px-4 sm:px-6 py-4 font-medium">Zone</th>
                      <th className="px-4 sm:px-6 py-4 font-medium">ROCE %</th>
                      {viewMode === "full" && (
                        <>
                          <th className="px-4 sm:px-6 py-4 font-medium">Sector</th>
                          <th className="px-4 sm:px-6 py-4 font-medium">D/E</th>
                          <th className="px-4 sm:px-6 py-4 font-medium">ROE %</th>
                          <th className="px-4 sm:px-6 py-4 font-medium">P/E</th>
                        </>
                      )}
                      <th className="px-4 sm:px-6 py-4 text-right font-medium">Price</th>
                      <th className="px-4 sm:px-6 py-4 text-right font-medium">Action</th>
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
                        <td className="px-4 sm:px-6 py-3.5 font-semibold" style={{ color: "var(--accent)" }}>
                          {row.Conviction_Score}
                        </td>
                        <td className="px-4 sm:px-6 py-3.5">
                          <div className="font-semibold">{row.Company}</div>
                          <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                            {row.NSE_Sym}
                          </div>
                        </td>
                        <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>
                          {row.Zone}
                        </td>
                        <td className="px-4 sm:px-6 py-3.5 font-medium" style={{ color: "var(--ink-secondary)" }}>
                          {row.ROCE}%
                        </td>
                        {viewMode === "full" && (
                          <>
                            <td className="px-4 sm:px-6 py-3.5 text-xs" style={{ color: "var(--ink-muted)" }}>
                              {row.Sector || "—"}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                              {row.Debt_to_Equity ?? "—"}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                              {row.ROE != null ? `${row.ROE}%` : "—"}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                              {row.PE ?? "—"}
                            </td>
                          </>
                        )}
                        <td className="px-4 sm:px-6 py-3.5 text-right font-semibold">₹{row.Live_Price}</td>
                        <td className="px-4 sm:px-6 py-3.5 text-right">
                          <button
                            onClick={() => jumpToForecast(row.NSE_Sym, "IN")}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full fl-pill-active text-xs font-medium"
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
                    className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs"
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
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Forecast Lab</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                1,000-path Monte Carlo cones across 1W / 1M / 1Q / 1Y for India (NSE) and US equities.
              </p>

              <div className="flex flex-wrap gap-2.5 sm:gap-3 mb-6 sm:mb-8">
                <div className="flex p-1 rounded-full fl-pill-bar">
                  {["IN", "US"].map((m) => (
                    <button
                      key={m}
                      onClick={() => setMarket(m)}
                      className={`fl-tab-btn px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold ${
                        market === m ? "fl-pill-active" : ""
                      }`}
                    >
                      {m === "IN" ? "India (NSE)" : "US"}
                    </button>
                  ))}
                </div>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === "Enter" && runForecast()}
                  placeholder="BEL, JPM, NVDA..."
                  className="px-4 py-2 rounded-full fl-pill-bar text-sm focus:outline-none w-40 sm:w-48"
                  style={{ color: "var(--ink)" }}
                />
                <button
                  onClick={() => runForecast()}
                  className="px-5 sm:px-6 py-2 rounded-full fl-pill-active text-sm font-semibold hover:opacity-90"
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
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                      <KpiCard label="Price" value={`${forecast.currency}${forecast.price.toLocaleString()}`} />
                      <KpiCard label="Confluence" value={`${forecast.confluence} / 100`} accent />
                      <KpiCard label="Stop-Loss (2×ATR)" value={`${forecast.currency}${forecast.stopLoss.toLocaleString()}`} />
                      <KpiCard label="RSI (14)" value={forecast.rsi} />
                    </div>

                    <div className="fl-card rounded-2xl p-4 sm:p-5 mb-6" style={{ borderLeft: "4px solid var(--accent)" }}>
                      <p className="text-sm font-semibold mb-1">Insight — {forecast.ticker}</p>
                      <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                        Strength: {forecast.strengths.join(" • ")}
                      </p>
                      <p className="text-xs mt-1" style={{ color: "var(--ink-muted)" }}>
                        Risk: {forecast.risks.join(" • ")}
                      </p>
                    </div>

                    <div className="fl-card rounded-3xl p-4 sm:p-6 mb-6">
                      <h3 className="text-sm font-semibold mb-4">Trend Structure (Close vs 50 & 200 DMA)</h3>
                      <div className="h-56 sm:h-64">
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

                    <div className="fl-card rounded-3xl overflow-x-auto">
                      <table className="w-full text-xs sm:text-sm min-w-[460px]">
                        <thead>
                          <tr
                            className="text-[11px] uppercase tracking-wider text-left"
                            style={{
                              color: "var(--ink-muted)",
                              background: "var(--surface-muted)",
                              borderBottom: "1px solid var(--border)",
                            }}
                          >
                            <th className="px-4 sm:px-6 py-3.5 font-medium">Horizon</th>
                            <th className="px-4 sm:px-6 py-3.5 font-medium">Bear (P15)</th>
                            <th className="px-4 sm:px-6 py-3.5 font-medium">Base (P50)</th>
                            <th className="px-4 sm:px-6 py-3.5 font-medium">Bull (P85)</th>
                            <th className="px-4 sm:px-6 py-3.5 font-medium">Expected %</th>
                            <th className="px-4 sm:px-6 py-3.5 text-right font-medium">Prob. Positive</th>
                          </tr>
                        </thead>
                        <tbody>
                          {forecast.horizons.map((h) => (
                            <tr key={h.horizon} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td className="px-4 sm:px-6 py-3.5 font-semibold">{h.horizon}</td>
                              <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                                {forecast.currency}
                                {h.bear}
                              </td>
                              <td className="px-4 sm:px-6 py-3.5 font-semibold">
                                {forecast.currency}
                                {h.base}
                              </td>
                              <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>
                                {forecast.currency}
                                {h.bull}
                              </td>
                              <td
                                className="px-4 sm:px-6 py-3.5 font-medium"
                                style={{ color: h.expectedPct >= 0 ? "#10b981" : "var(--accent)" }}
                              >
                                {h.expectedPct}%
                              </td>
                              <td className="px-4 sm:px-6 py-3.5 text-right font-semibold">{h.probPositive}%</td>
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
  const [username, setUsername] = useState("");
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
    <div className="min-h-screen flex items-center justify-center p-5 sm:p-6">
      <div className="w-full max-w-sm fl-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2.5">
            <FinLogicsLogo size={32} />
            <div>
              <div className="text-lg font-bold tracking-tight leading-none">
                Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
              </div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--ink-muted)" }}>
                Noise out. Logic in.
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
              placeholder="Enter username"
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
          Guest preview: <span className="font-medium">guest</span> / <span className="font-medium">client123</span>
        </p>
      </div>
    </div>
  );
}

function KpiCard({ label, value, accent, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className="fl-card rounded-3xl p-4 sm:p-6 text-left w-full"
      style={{
        borderColor: active ? "var(--accent)" : undefined,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <div className="text-[10px] sm:text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>
        {label}
      </div>
      <div
        className="text-lg sm:text-2xl font-semibold mt-1 tracking-tight"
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
      <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">{title}</h1>
      <p className="text-xs sm:text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
        Showing {rows.length} entries. Click any stock to open its Forecast Lab cone.
      </p>
      <div className="fl-card rounded-3xl overflow-x-auto max-h-[70vh] overflow-y-auto">
        <table className="w-full text-xs sm:text-sm min-w-[460px]">
          <thead className="sticky top-0" style={{ background: "var(--surface-solid)" }}>
            <tr
              className="text-[11px] uppercase tracking-wider text-left"
              style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}
            >
              <th className="px-4 sm:px-6 py-3.5 font-medium">Company</th>
              <th className="px-4 sm:px-6 py-3.5 font-medium">Zone</th>
              <th className="px-4 sm:px-6 py-3.5 font-medium">Sector</th>
              {viewMode === "full" && (
                <>
                  <th className="px-4 sm:px-6 py-3.5 font-medium">ROCE %</th>
                  <th className="px-4 sm:px-6 py-3.5 font-medium">P/E</th>
                </>
              )}
              <th className="px-4 sm:px-6 py-3.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 60).map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                <td className="px-4 sm:px-6 py-3.5">
                  <div className="font-semibold">{r.Company}</div>
                  <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                    {r.Sym_Clean || r.Symbol}
                  </div>
                </td>
                <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-secondary)" }}>
                  {r.Zone}
                </td>
                <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                  {r.Sector}
                </td>
                {viewMode === "full" && (
                  <>
                    <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                      {r.ROCE != null ? `${r.ROCE}%` : "—"}
                    </td>
                    <td className="px-4 sm:px-6 py-3.5" style={{ color: "var(--ink-muted)" }}>
                      {r.PE ?? "—"}
                    </td>
                  </>
                )}
                <td className="px-4 sm:px-6 py-3.5 text-right">
                  <button
                    onClick={() => onForecast(r.Sym_Clean || r.Symbol, market)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full fl-pill-active text-xs font-medium hover:opacity-85"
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