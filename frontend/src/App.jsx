import React, { useEffect, useMemo, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { auth, db, googleProvider } from "./firebase";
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
  Printer,
  ShieldAlert,
  Sparkles,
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

const GRADE_LABELS = {
  A_Green: "Core Compounder",
  B_Blue: "Growth Watch",
  C_Yellow: "Hold / Neutral",
  D_Red: "Review Exit",
};

const ASSET_CATEGORIES = ["Gold", "FD", "PF / EPF", "Cash / Savings", "Land / Property", "Stock", "Other"];

const GOLD_RATES_PER_GRAM = {
  "24K": 12726,
  "22K": 11665,
  "18K": 9545,
};

const calcCurrentValue = (asset) => {
  if (asset.category === "Gold" && Number(asset.grams) > 0) {
    const rate = GOLD_RATES_PER_GRAM[asset.purity || "22K"] || GOLD_RATES_PER_GRAM["22K"];
    return Math.round(Number(asset.grams) * rate);
  }
  if (asset.category === "FD" && Number(asset.amount) > 0 && Number(asset.rate) > 0 && asset.startDate) {
    const years = Math.max(0, (Date.now() - new Date(asset.startDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25));
    return Math.round(Number(asset.amount) * Math.pow(1 + Number(asset.rate) / 100 / 4, 4 * years));
  }
  if (asset.category === "PF / EPF" && Number(asset.amount) > 0 && Number(asset.rate) > 0 && asset.startDate) {
    const years = Math.max(0, (Date.now() - new Date(asset.startDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25));
    return Math.round(Number(asset.amount) * Math.pow(1 + Number(asset.rate) / 100, years));
  }
  if (asset.category === "Land / Property" && Number(asset.estimatedValue) > 0) {
    return Number(asset.estimatedValue);
  }
  return Number(asset.amount || 0);
};

const NAV_ITEMS = [
  { id: "audit", label: "Audit", icon: BarChart3 },
  { id: "wealth", label: "Wealth", icon: Wallet },
  { id: "ailab", label: "AI Lab", icon: Sparkles },
  { id: "shortlist", label: "Shortlist", icon: TrendingUp },
  { id: "forecast", label: "Forecast Lab", icon: Activity },
  { id: "india", label: "Core Picks", icon: Layers },
  { id: "us", label: "US Watchlist", icon: Globe },
];

const GUIDE_ITEMS = [
  {
    term: "What-If Crash Simulator",
    desc: "Drag the Equity, Gold, and Cash sliders in AI Lab to stress-test your real portfolio against market drops or rebalancing.",
  },
  {
    term: "Portfolio Roast & Memo",
    desc: "Plain-English executive summary of your strengths, leaks, and concentration risk—ready to save or print as a PDF.",
  },
  {
    term: "Real-Time Gold / FD / PF",
    desc: "Gold uses approximate per-gram rates by purity; FD compounds quarterly; PF compounds annually from your start date.",
  },
  {
    term: "Stop-Loss (2×ATR)",
    desc: "Volatility-adjusted exit guard placed two Average True Ranges below price to avoid normal market noise.",
  },
];

function FinLogicsLogo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" aria-label="Fin-Logics logo">
      <path d="M27.5 64.5L39.5 47.5L52.5 59.5L71.5 34.5" stroke="var(--ink)" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M55.5 35.5L73.5 32.5L71.5 50.5" stroke="var(--ink)" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17.5" cy="74.5" r="7.5" fill="var(--accent)" />
    </svg>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem("fl-theme") || "light");
  const [page, setPage] = useState("wealth");
  const [viewMode, setViewMode] = useState("brief");
  const [showGuide, setShowGuide] = useState(false);

  const [audit, setAudit] = useState(null);
  const [shortlist, setShortlist] = useState([]);
  const [indiaList, setIndiaList] = useState([]);
  const [usList, setUsList] = useState([]);
  const [uploading, setUploading] = useState(false);

  const [selectedSector, setSelectedSector] = useState(null);
  const [selectedGrade, setSelectedGrade] = useState(null);

  // Real-time Wealth state synced with Firestore onSnapshot
  const [manualAssets, setManualAssets] = useState([]);
  const [newAsset, setNewAsset] = useState({
    category: "Gold",
    name: "",
    amount: "",
    grams: "",
    purity: "22K",
    rate: "7.0",
    startDate: "",
    estimatedValue: "",
    request: "",
  });

  // Phase 1: What-If Crash & Rebalance Simulator state
  const [eqShock, setEqShock] = useState(0); // -30% to +30%
  const [goldShock, setGoldShock] = useState(0); // -20% to +30%
  const [cashToEq, setCashToEq] = useState(0); // ₹ moved from Cash to Equity

  // Guest preview state
  const isGuest = user?.isGuest === true;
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
    const t = setTimeout(() => setShowSplash(false), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("fl-theme", theme);
  }, [theme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setUser({
          uid: fbUser.uid,
          email: fbUser.email,
          name: fbUser.displayName || fbUser.email?.split("@")[0] || "Investor",
          isGuest: false,
        });
      } else {
        setUser((prev) => (prev?.isGuest ? prev : null));
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || user.isGuest || !user.uid) return;
    const ref = doc(db, "wealth", user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().items)) {
          setManualAssets(snap.data().items);
        } else {
          setManualAssets([]);
        }
      },
      (err) => console.error("Firestore onSnapshot error:", err)
    );
    return () => unsub();
  }, [user]);

  const saveWealthToCloud = async (nextItems) => {
    setManualAssets(nextItems);
    if (!user || user.isGuest || !user.uid) {
      localStorage.setItem("fl-guest-wealth", JSON.stringify(nextItems));
      return;
    }
    try {
      await setDoc(doc(db, "wealth", user.uid), { items: nextItems });
    } catch (err) {
      console.error("Firestore save error:", err);
      alert("Could not save to cloud: " + err.message);
    }
  };

  useEffect(() => {
    if (!isGuest) {
      setGuestSecondsLeft(null);
      return;
    }
    const updateTimer = () => {
      const expiresAt = Number(localStorage.getItem("fl-guest-expires") || 0);
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setGuestSecondsLeft(remaining);
      if (remaining <= 0) {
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
  }, [isGuest]);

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

  const wealthMetrics = useMemo(() => {
    let invested = 0;
    let current = 0;
    const catMap = {};
    manualAssets.forEach((a) => {
      const inv = Number(a.amount || 0);
      const cur = calcCurrentValue(a);
      invested += inv;
      current += cur;
      catMap[a.category] = (catMap[a.category] || 0) + cur;
    });
    return {
      invested,
      current,
      profit: current - invested,
      profitPct: invested > 0 ? ((current - invested) / invested) * 100 : 0,
      byCategory: Object.entries(catMap).map(([name, value]) => ({ name, value })),
    };
  }, [manualAssets]);

  // Unified Buckets for AI Lab (Phase 1 Simulator + Phase 2 Roast/Memo)
  const unifiedBuckets = useMemo(() => {
    let equity = Number(audit?.totalValue || 0);
    let gold = 0;
    let safe = 0; // PF / EPF + FD
    let cash = 0;
    let land = 0;
    let other = 0;

    manualAssets.forEach((a) => {
      const cur = calcCurrentValue(a);
      if (a.category === "Stock") equity += cur;
      else if (a.category === "Gold") gold += cur;
      else if (a.category === "PF / EPF" || a.category === "FD") safe += cur;
      else if (a.category === "Cash / Savings") cash += cur;
      else if (a.category === "Land / Property") land += cur;
      else other += cur;
    });

    const total = equity + gold + safe + cash + land + other;
    return { equity, gold, safe, cash, land, other, total };
  }, [audit, manualAssets]);

  const simResult = useMemo(() => {
    const moved = Math.min(unifiedBuckets.cash, Math.max(0, Number(cashToEq || 0)));
    const newEq = Math.round((unifiedBuckets.equity + moved) * (1 + eqShock / 100));
    const newGold = Math.round(unifiedBuckets.gold * (1 + goldShock / 100));
    const newCash = Math.round(unifiedBuckets.cash - moved);
    const newTotal = newEq + newGold + unifiedBuckets.safe + newCash + unifiedBuckets.land + unifiedBuckets.other;
    const delta = newTotal - unifiedBuckets.total;
    const deltaPct = unifiedBuckets.total > 0 ? (delta / unifiedBuckets.total) * 100 : 0;
    const mix = [
      { name: "Equity", value: newEq },
      { name: "Gold", value: newGold },
      { name: "PF & FD", value: unifiedBuckets.safe },
      { name: "Cash", value: newCash },
      { name: "Land", value: unifiedBuckets.land },
      { name: "Other", value: unifiedBuckets.other },
    ].filter((x) => x.value > 0);
    return { newEq, newGold, newCash, newTotal, delta, deltaPct, mix };
  }, [unifiedBuckets, eqShock, goldShock, cashToEq]);

  const roastMemo = useMemo(() => {
    const { equity, gold, safe, cash, land, total } = unifiedBuckets;
    const pct = (v) => (total > 0 ? Math.round((v / total) * 100) : 0);
    const eqPct = pct(equity);
    const safePct = pct(safe + cash + gold);
    const strengths = [];
    const risks = [];
    const actions = [];

    if (safePct >= 25) strengths.push(`Solid defensive cushion: ${safePct}% sits in Gold, PF/FD, or Cash.`);
    else risks.push(`Thin safety buffer: only ${safePct}% is in defensive assets (Gold/PF/FD/Cash).`);

    if (eqPct >= 40 && eqPct <= 75) strengths.push(`Balanced growth engine: ${eqPct}% allocated to equities.`);
    else if (eqPct > 75) risks.push(`High equity concentration (${eqPct}%): a 20% market dip could shave ~₹${Math.round(equity * 0.2).toLocaleString("en-IN")}.`);
    else if (total > 0) risks.push(`Equity weight is low (${eqPct}%): long-term inflation-beating growth may lag.`);

    if (pct(cash) > 15) {
      actions.push(`Deploy part of your idle Cash (${pct(cash)}%) gradually into index funds or core compounders.`);
    }
    if (gold === 0 && total > 0) {
      actions.push(`Consider adding 5–10% Gold as a hedge against INR depreciation and equity volatility.`);
    }
    if (audit?.holdings?.length > 0) {
      const worst = [...audit.holdings].sort((a, b) => Number(a.Profit || 0) - Number(b.Profit || 0))[0];
      if (worst && Number(worst.Profit) < 0) {
        actions.push(`Review ${worst.Sym_Clean} (largest unrealized drag at ₹${Number(worst.Profit).toLocaleString("en-IN")}).`);
      }
    }
    if (land > 0) strengths.push(`Real-asset diversification: ${pct(land)}% held in Land / Property.`);

    return {
      date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
      eqPct,
      safePct,
      strengths: strengths.length ? strengths : ["Add broker holdings or Wealth entries to unlock strengths."],
      risks: risks.length ? risks : ["No major concentration flags detected yet."],
      actions: actions.length ? actions : ["Your mix looks reasonably balanced—keep tracking monthly."],
    };
  }, [unifiedBuckets, audit]);

  const handleAddManualAsset = (e) => {
    e.preventDefault();
    const amt = Number(newAsset.amount);
    if (!newAsset.name.trim() || !amt || amt <= 0) return;
    const entry = {
      id: Date.now(),
      category: newAsset.category,
      name: newAsset.name.trim(),
      amount: amt,
      grams: newAsset.category === "Gold" ? Number(newAsset.grams || 0) : null,
      purity: newAsset.category === "Gold" ? newAsset.purity : null,
      rate: newAsset.category === "FD" || newAsset.category === "PF / EPF" ? Number(newAsset.rate || 0) : null,
      startDate: newAsset.category === "FD" || newAsset.category === "PF / EPF" ? newAsset.startDate : null,
      estimatedValue: newAsset.category === "Land / Property" ? Number(newAsset.estimatedValue || amt) : null,
      request: newAsset.request.trim(),
    };
    saveWealthToCloud([entry, ...manualAssets]);
    setNewAsset({ ...newAsset, name: "", amount: "", grams: "", startDate: "", estimatedValue: "", request: "" });
  };

  const handleDeleteManualAsset = (id) => {
    saveWealthToCloud(manualAssets.filter((item) => item.id !== id));
  };

  const isForecastLocked =
    isGuest && forecast && !guestFcList.includes(String(forecast.ticker).toUpperCase()) && guestFcList.length >= 2;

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
        totalInvested: Number(data.totalInvested || data.totalValue || 0),
        totalProfit: Number(data.totalProfit || 0),
        totalProfitPct: Number(data.totalProfitPct || 0),
        sectorExposure: Array.isArray(data.sectorExposure) ? data.sectorExposure : [],
        holdings: data.holdings,
      });
      setSelectedSector(null);
      setSelectedGrade(null);
    } catch (err) {
      alert("Upload failed: " + err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleLogout = async () => {
    localStorage.removeItem("fl-guest-expires");
    localStorage.removeItem("fl-guest-fc");
    setGuestFcList([]);
    setSessionExpiredMsg("");
    setManualAssets([]);
    if (!isGuest) await signOut(auth).catch(() => {});
    setUser(null);
  };

  const splashElement = showSplash || !authReady ? (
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
          onGuestLogin={() => {
            setSessionExpiredMsg("");
            localStorage.setItem("fl-guest-expires", String(Date.now() + 2 * 60 * 1000));
            localStorage.removeItem("fl-guest-fc");
            setGuestFcList([]);
            setUser({ uid: "guest", name: "Guest Preview", isGuest: true });
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen">
      {splashElement}

      <header className="sticky top-0 z-50 fl-header print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <button onClick={() => setPage("audit")} className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight whitespace-nowrap" style={{ color: "var(--ink)" }}>
            <FinLogicsLogo size={26} />
            <span>Fin-Logics<span style={{ color: "var(--accent)" }}>+</span></span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden md:flex p-0.5 rounded-full fl-pill-bar">
              {["brief", "full"].map((m) => (
                <button key={m} onClick={() => setViewMode(m)} className={`fl-tab-btn px-3 py-1 rounded-full text-[11px] font-medium capitalize ${viewMode === m ? "fl-pill-active" : ""}`}>
                  {m}
                </button>
              ))}
            </div>

            {isGuest && guestSecondsLeft !== null && (
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full fl-pill-bar text-[11px] font-semibold tabular-nums" style={{ color: guestSecondsLeft <= 30 ? "var(--accent)" : "var(--ink)" }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: guestSecondsLeft <= 30 ? "var(--accent)" : "#10b981" }} />
                {String(Math.floor(guestSecondsLeft / 60)).padStart(2, "0")}:{String(guestSecondsLeft % 60).padStart(2, "0")}
              </div>
            )}

            <button onClick={() => setShowGuide(true)} title="Guide" className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium" style={{ color: "var(--ink)" }}>
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <button onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))} aria-label="Toggle theme" className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center" style={{ color: "var(--ink)" }}>
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            <label className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer whitespace-nowrap" style={{ color: "var(--ink)" }}>
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">{uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>

            <button onClick={handleLogout} title={`Sign out (${user.name})`} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center" style={{ color: "var(--ink-muted)" }}>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-16">
        <div className="flex justify-start sm:justify-center mb-6 sm:mb-10 overflow-x-auto pb-1 print:hidden">
          <nav className="inline-flex items-center gap-1 p-1 sm:p-1.5 rounded-full fl-pill-bar">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setPage(id)}
                className={`fl-tab-btn inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-medium whitespace-nowrap ${
                  page === id ? "fl-pill-active" : ""
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        <div key={page} className="page-transition">
          {/* AI LAB: PHASE 1 (CRASH & REBALANCE SIMULATOR) + PHASE 2 (PORTFOLIO ROAST & PDF MEMO) */}
          {page === "ailab" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <div>
                  <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight flex items-center gap-2.5">
                    AI Lab <Sparkles className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </h1>
                  <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
                    Stress-test your real portfolio and generate a printable executive memo.
                  </p>
                </div>
                <button
                  onClick={() => window.print()}
                  className="print:hidden inline-flex items-center gap-2 px-4 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF Memo
                </button>
              </div>

              {/* Phase 1: What-If Simulator */}
              <div className="grid lg:grid-cols-3 gap-4 sm:gap-6 mb-8">
                <div className="lg:col-span-2 fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-4">Phase 1 · "What-If" Crash & Rebalance Simulator</h3>
                  <div className="space-y-5">
                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span style={{ color: "var(--ink-secondary)" }}>Nifty / Equity Move</span>
                        <span className="font-semibold" style={{ color: eqShock >= 0 ? "#10b981" : "var(--accent)" }}>
                          {eqShock > 0 ? `+${eqShock}%` : `${eqShock}%`}
                        </span>
                      </div>
                      <input type="range" min="-30" max="30" step="1" value={eqShock} onChange={(e) => setEqShock(Number(e.target.value))} className="w-full accent-[#F95738]" />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span style={{ color: "var(--ink-secondary)" }}>Gold Move</span>
                        <span className="font-semibold" style={{ color: goldShock >= 0 ? "#10b981" : "var(--accent)" }}>
                          {goldShock > 0 ? `+${goldShock}%` : `${goldShock}%`}
                        </span>
                      </div>
                      <input type="range" min="-20" max="30" step="1" value={goldShock} onChange={(e) => setGoldShock(Number(e.target.value))} className="w-full accent-[#F95738]" />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span style={{ color: "var(--ink-secondary)" }}>Deploy Cash → Equity</span>
                        <span className="font-semibold">₹{Number(cashToEq).toLocaleString("en-IN")}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={Math.max(50000, unifiedBuckets.cash)}
                        step="5000"
                        value={cashToEq}
                        onChange={(e) => setCashToEq(Number(e.target.value))}
                        className="w-full accent-[#F95738]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mt-6 pt-5" style={{ borderTop: "1px solid var(--border)" }}>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>Current Net Worth</div>
                      <div className="text-base sm:text-lg font-semibold">₹{unifiedBuckets.total.toLocaleString("en-IN")}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>Simulated Net Worth</div>
                      <div className="text-base sm:text-lg font-semibold">₹{simResult.newTotal.toLocaleString("en-IN")}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>Impact</div>
                      <div className="text-base sm:text-lg font-semibold" style={{ color: simResult.delta >= 0 ? "#10b981" : "var(--accent)" }}>
                        {simResult.delta >= 0 ? "+" : ""}₹{simResult.delta.toLocaleString("en-IN")} ({simResult.deltaPct.toFixed(1)}%)
                      </div>
                    </div>
                  </div>
                </div>

                <div className="fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-3">Simulated Allocation</h3>
                  {simResult.mix.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>Add stocks or Wealth entries first.</p>
                  ) : (
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart style={{ outline: "none" }}>
                          <Pie data={simResult.mix} dataKey="value" nameKey="name" innerRadius={46} outerRadius={76} stroke="none">
                            {simResult.mix.map((_, idx) => (
                              <Cell key={idx} fill={pieColors[idx % pieColors.length]} style={{ outline: "none" }} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {/* Phase 2: One-Click Portfolio Roast & Executive Memo */}
              <div className="fl-card rounded-3xl p-6 sm:p-8" style={{ borderLeft: "4px solid var(--accent)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: "var(--accent)" }}>
                      Phase 2 · Executive Audit Memo
                    </div>
                    <h2 className="text-xl font-semibold mt-0.5">Portfolio Roast — {user.name}</h2>
                  </div>
                  <span className="text-xs" style={{ color: "var(--ink-muted)" }}>Generated {roastMemo.date}</span>
                </div>

                <div className="grid md:grid-cols-3 gap-5 text-xs sm:text-sm">
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2" style={{ color: "#10b981" }}>Strengths</h4>
                    <ul className="space-y-1.5" style={{ color: "var(--ink-secondary)" }}>
                      {roastMemo.strengths.map((s, i) => <li key={i}>• {s}</li>)}
                    </ul>
                  </div>
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2" style={{ color: "var(--accent)" }}>Risks & Leaks</h4>
                    <ul className="space-y-1.5" style={{ color: "var(--ink-secondary)" }}>
                      {roastMemo.risks.map((r, i) => <li key={i}>• {r}</li>)}
                    </ul>
                  </div>
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2">Suggested Next Moves</h4>
                    <ul className="space-y-1.5" style={{ color: "var(--ink-secondary)" }}>
                      {roastMemo.actions.map((a, i) => <li key={i}>• {a}</li>)}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PORTFOLIO AUDIT */}
          {page === "audit" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Portfolio Audit</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6 sm:mb-8" style={{ color: "var(--ink-muted)" }}>
                Zero broker passwords. Upload Zerodha, Groww, Upstox, Angel One, Dhan, or custom spreadsheets to see P&L and sector risk.
              </p>

              {!audit ? (
                <div className="fl-card rounded-3xl p-8 sm:p-16 text-center">
                  <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)" }}>
                    <Upload className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold">Upload Holdings (.xlsx / .csv)</h3>
                  <p className="text-xs sm:text-sm mt-1 max-w-sm mx-auto" style={{ color: "var(--ink-muted)" }}>
                    Click Upload in the top bar, or jump to{" "}
                    <button onClick={() => setPage("wealth")} className="underline font-medium" style={{ color: "var(--ink)" }}>Wealth</button>{" "}
                    to track Gold, FD, PF, Cash & Land in real time.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
                    <KpiCard label="Current Value" value={`₹${audit.totalValue.toLocaleString("en-IN")}`} active={!selectedGrade && !selectedSector} onClick={() => { setSelectedGrade(null); setSelectedSector(null); }} />
                    <KpiCard label="Total Invested" value={`₹${audit.totalInvested.toLocaleString("en-IN")}`} />
                    <KpiCard label="Total Profit / Loss" value={`${audit.totalProfit >= 0 ? "+" : ""}₹${audit.totalProfit.toLocaleString("en-IN")} (${audit.totalProfitPct}%)`} color={audit.totalProfit >= 0 ? "#10b981" : "var(--accent)"} />
                    <KpiCard label="Review Exit" value={audit.dRed} accent active={selectedGrade === "D_Red"} onClick={() => setSelectedGrade((g) => (g === "D_Red" ? null : "D_Red"))} />
                  </div>

                  <div className="grid lg:grid-cols-2 gap-4 sm:gap-6 mb-8">
                    <div className="fl-card rounded-3xl p-5 sm:p-6">
                      <h3 className="text-sm font-semibold mb-4">Sector Exposure (₹)</h3>
                      <div className="h-56 sm:h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart style={{ outline: "none" }}>
                            <Pie data={audit.sectorExposure} dataKey="Current_Value" nameKey="Sector" innerRadius={56} outerRadius={88} stroke="none" onClick={(e) => setSelectedSector((prev) => (prev === e?.Sector ? null : e?.Sector))}>
                              {audit.sectorExposure.map((entry, idx) => (
                                <Cell key={idx} fill={pieColors[idx % pieColors.length]} fillOpacity={selectedSector && entry.Sector !== selectedSector ? 0.25 : 1} style={{ outline: "none", cursor: "pointer" }} />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={tooltipStyle} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="fl-card rounded-3xl p-5 sm:p-6 overflow-x-auto max-h-80">
                      <h3 className="text-sm font-semibold mb-4 inline-flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" style={{ color: "var(--accent)" }} /> Holdings P&L ({filteredHoldings.length})
                      </h3>
                      <table className="w-full text-xs min-w-[380px]">
                        <thead>
                          <tr className="text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                            <th className="pb-2 font-medium">Symbol</th>
                            <th className="pb-2 text-right font-medium">Invested</th>
                            <th className="pb-2 text-right font-medium">Current</th>
                            <th className="pb-2 text-right font-medium">P&L</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredHoldings.map((h, i) => {
                            const p = Number(h.Profit || 0);
                            return (
                              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                                <td className="py-2.5 font-semibold"><button onClick={() => jumpToForecast(h.Sym_Clean, "IN")} style={{ color: "var(--ink)" }}>{h.Sym_Clean}</button></td>
                                <td className="py-2.5 text-right" style={{ color: "var(--ink-muted)" }}>₹{Number(h.Invested_Value || 0).toLocaleString("en-IN")}</td>
                                <td className="py-2.5 text-right font-medium">₹{Number(h.Current_Value || 0).toLocaleString("en-IN")}</td>
                                <td className="py-2.5 text-right font-semibold" style={{ color: p >= 0 ? "#10b981" : "var(--accent)" }}>{p >= 0 ? "+" : ""}₹{p.toLocaleString("en-IN")} ({Number(h.Profit_Pct || 0)}%)</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* SMART DYNAMIC WEALTH TRACKER */}
          {page === "wealth" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Wealth Tracker</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                Real-time Firestore sync. Live estimates for Gold (grams/purity), FD compounding, PF accrual, and Land.
              </p>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                <KpiCard label="Current Wealth" value={`₹${wealthMetrics.current.toLocaleString("en-IN")}`} accent />
                <KpiCard label="Invested" value={`₹${wealthMetrics.invested.toLocaleString("en-IN")}`} />
                <KpiCard label="Est. Profit" value={`${wealthMetrics.profit >= 0 ? "+" : ""}₹${wealthMetrics.profit.toLocaleString("en-IN")} (${wealthMetrics.profitPct.toFixed(1)}%)`} color={wealthMetrics.profit >= 0 ? "#10b981" : "var(--accent)"} />
                <KpiCard label="Total Net Worth" value={`₹${((audit?.totalValue || 0) + wealthMetrics.current).toLocaleString("en-IN")}`} />
              </div>

              <form onSubmit={handleAddManualAsset} className="fl-card rounded-3xl p-5 sm:p-6 mb-6">
                <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                  <Plus className="w-4 h-4" style={{ color: "var(--accent)" }} /> Add {newAsset.category}
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <select value={newAsset.category} onChange={(e) => setNewAsset({ ...newAsset, category: e.target.value })} className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)", background: "var(--surface-solid)" }}>
                    {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>

                  <input
                    value={newAsset.name}
                    onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })}
                    placeholder={newAsset.category === "Gold" ? "e.g., Gold Coin / Chain" : newAsset.category === "FD" ? "e.g., SBI FD" : newAsset.category === "Land / Property" ? "e.g., Tirunelveli Plot" : "Name / Label"}
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)" }}
                  />

                  <input type="number" min="1" value={newAsset.amount} onChange={(e) => setNewAsset({ ...newAsset, amount: e.target.value })} placeholder="Amount invested (₹)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />

                  {newAsset.category === "Gold" && (
                    <>
                      <input type="number" step="0.01" min="0.1" value={newAsset.grams} onChange={(e) => setNewAsset({ ...newAsset, grams: e.target.value })} placeholder="Weight (grams)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <select value={newAsset.purity} onChange={(e) => setNewAsset({ ...newAsset, purity: e.target.value })} className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)", background: "var(--surface-solid)" }}>
                        <option value="22K">22K (~₹{GOLD_RATES_PER_GRAM["22K"]}/g)</option>
                        <option value="24K">24K (~₹{GOLD_RATES_PER_GRAM["24K"]}/g)</option>
                        <option value="18K">18K (~₹{GOLD_RATES_PER_GRAM["18K"]}/g)</option>
                      </select>
                    </>
                  )}

                  {(newAsset.category === "FD" || newAsset.category === "PF / EPF") && (
                    <>
                      <input type="number" step="0.05" value={newAsset.rate} onChange={(e) => setNewAsset({ ...newAsset, rate: e.target.value })} placeholder="Interest rate (% p.a.)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.startDate} onChange={(e) => setNewAsset({ ...newAsset, startDate: e.target.value })} className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "Land / Property" && (
                    <input type="number" min="1" value={newAsset.estimatedValue} onChange={(e) => setNewAsset({ ...newAsset, estimatedValue: e.target.value })} placeholder="Est. current value (₹)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                  )}

                  <input value={newAsset.request} onChange={(e) => setNewAsset({ ...newAsset, request: e.target.value })} placeholder="Note (optional)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                </div>

                {newAsset.category === "Gold" && Number(newAsset.grams) > 0 && Number(newAsset.amount) > 0 && (
                  <div className="mt-3 text-xs" style={{ color: "var(--ink-secondary)" }}>
                    Estimated live value: <strong>₹{calcCurrentValue(newAsset).toLocaleString("en-IN")}</strong>{" "}
                    (Est. P&L: <strong style={{ color: calcCurrentValue(newAsset) - Number(newAsset.amount) >= 0 ? "#10b981" : "var(--accent)" }}>₹{(calcCurrentValue(newAsset) - Number(newAsset.amount)).toLocaleString("en-IN")}</strong>)
                  </div>
                )}

                <div className="mt-4 flex justify-end">
                  <button type="submit" className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90">Save Investment</button>
                </div>
              </form>

              <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
                <div className="fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-4">Allocation by Type</h3>
                  {wealthMetrics.byCategory.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>Add an entry above to see your mix.</p>
                  ) : (
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart style={{ outline: "none" }}>
                          <Pie data={wealthMetrics.byCategory} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} stroke="none">
                            {wealthMetrics.byCategory.map((_, idx) => <Cell key={idx} fill={pieColors[idx % pieColors.length]} style={{ outline: "none" }} />)}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2 fl-card rounded-3xl p-5 sm:p-6 overflow-x-auto">
                  <h3 className="text-sm font-semibold mb-4">Your Real-Time Entries ({manualAssets.length})</h3>
                  {manualAssets.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>No investments added yet.</p>
                  ) : (
                    <table className="w-full text-xs sm:text-sm min-w-[500px]">
                      <thead>
                        <tr className="text-[11px] uppercase tracking-wider text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                          <th className="pb-2.5 font-medium">Type</th>
                          <th className="pb-2.5 font-medium">Name</th>
                          <th className="pb-2.5 text-right font-medium">Invested</th>
                          <th className="pb-2.5 text-right font-medium">Current</th>
                          <th className="pb-2.5 text-right font-medium">Profit</th>
                          <th className="pb-2.5 text-right font-medium" />
                        </tr>
                      </thead>
                      <tbody>
                        {manualAssets.map((item) => {
                          const inv = Number(item.amount || 0);
                          const cur = calcCurrentValue(item);
                          const prof = cur - inv;
                          const pct = inv > 0 ? (prof / inv) * 100 : 0;
                          return (
                            <tr key={item.id} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td className="py-3 text-xs font-medium" style={{ color: "var(--accent)" }}>{item.category}</td>
                              <td className="py-3 font-semibold">{item.name}{item.grams ? <span className="ml-1 text-[11px]" style={{ color: "var(--ink-muted)" }}>({item.grams}g {item.purity})</span> : null}</td>
                              <td className="py-3 text-right" style={{ color: "var(--ink-muted)" }}>₹{inv.toLocaleString("en-IN")}</td>
                              <td className="py-3 text-right font-semibold">₹{cur.toLocaleString("en-IN")}</td>
                              <td className="py-3 text-right font-semibold" style={{ color: prof >= 0 ? "#10b981" : "var(--accent)" }}>{prof >= 0 ? "+" : ""}₹{prof.toLocaleString("en-IN")} ({pct.toFixed(1)}%)</td>
                              <td className="py-3 text-right"><button onClick={() => handleDeleteManualAsset(item.id)} aria-label="Delete" className="p-1.5 rounded-full hover:opacity-70" style={{ color: "var(--ink-muted)" }}><Trash2 className="w-3.5 h-3.5" /></button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SHORTLIST */}
          {page === "shortlist" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Ranked Shortlist</h1>
              <div className="fl-card rounded-3xl overflow-x-auto mt-6">
                <table className="w-full text-xs sm:text-sm min-w-[560px]">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wider text-left" style={{ color: "var(--ink-muted)", background: "var(--surface-muted)", borderBottom: "1px solid var(--border)" }}>
                      <th className="px-4 sm:px-6 py-4 font-medium">Score</th>
                      <th className="px-4 sm:px-6 py-4 font-medium">Company</th>
                      <th className="px-4 sm:px-6 py-4 font-medium">Zone</th>
                      <th className="px-4 sm:px-6 py-4 font-medium">ROCE %</th>
                      <th className="px-4 sm:px-6 py-4 text-right font-medium">Price</th>
                      <th className="px-4 sm:px-6 py-4 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortlist.map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid var(--border)", filter: isGuest && idx >= 2 ? "blur(5px)" : "none" }}>
                        <td className="px-4 sm:px-6 py-3.5 font-semibold" style={{ color: "var(--accent)" }}>{row.Conviction_Score}</td>
                        <td className="px-4 sm:px-6 py-3.5"><div className="font-semibold">{row.Company}</div><div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>{row.NSE_Sym}</div></td>
                        <td className="px-4 sm:px-6 py-3.5">{row.Zone}</td>
                        <td className="px-4 sm:px-6 py-3.5">{row.ROCE}%</td>
                        <td className="px-4 sm:px-6 py-3.5 text-right font-semibold">₹{row.Live_Price}</td>
                        <td className="px-4 sm:px-6 py-3.5 text-right"><button onClick={() => jumpToForecast(row.NSE_Sym, "IN")} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full fl-pill-active text-xs font-medium">Forecast <ArrowRight className="w-3 h-3" /></button></td>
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
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Forecast Lab</h1>
              <div className="flex flex-wrap gap-2.5 sm:gap-3 my-6">
                <div className="flex p-1 rounded-full fl-pill-bar">
                  {["IN", "US"].map((m) => (
                    <button key={m} onClick={() => setMarket(m)} className={`fl-tab-btn px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold ${market === m ? "fl-pill-active" : ""}`}>{m === "IN" ? "India (NSE)" : "US"}</button>
                  ))}
                </div>
                <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && runForecast()} placeholder="BEL, JPM, NVDA..." className="px-4 py-2 rounded-full fl-pill-bar text-sm focus:outline-none w-40 sm:w-48" style={{ color: "var(--ink)" }} />
                <button onClick={() => runForecast()} className="px-5 sm:px-6 py-2 rounded-full fl-pill-active text-sm font-semibold">{fcLoading ? "Loading..." : "Analyze"}</button>
              </div>
              {fcError && <div className="fl-card rounded-2xl p-4 text-sm mb-6" style={{ color: "var(--accent)" }}>{fcError}</div>}
              {forecast && (
                <div className="relative">
                  <div style={{ filter: isForecastLocked ? "blur(7px)" : "none" }}>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                      <KpiCard label="Price" value={`${forecast.currency}${forecast.price.toLocaleString()}`} />
                      <KpiCard label="Confluence" value={`${forecast.confluence} / 100`} accent />
                      <KpiCard label="Stop-Loss (2×ATR)" value={`${forecast.currency}${forecast.stopLoss.toLocaleString()}`} />
                      <KpiCard label="RSI (14)" value={forecast.rsi} />
                    </div>
                    <div className="fl-card rounded-3xl p-4 sm:p-6">
                      <div className="h-56 sm:h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={forecast.series}>
                            <XAxis dataKey="date" hide />
                            <YAxis domain={["auto", "auto"]} stroke="var(--chart-grid)" fontSize={11} />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Area type="monotone" dataKey="close" stroke="var(--chart-line)" fill="var(--chart-fill)" strokeWidth={2} />
                            <Area type="monotone" dataKey="dma50" stroke="var(--accent)" fill="none" strokeWidth={1.6} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>
                  {isForecastLocked && <GuestLockOverlay title="2 Free Forecasts Used" subtitle="Sign in for unlimited India & US analysis." onSignIn={handleLogout} />}
                </div>
              )}
            </div>
          )}

          {(page === "india" || page === "us") && (
            <ScreenerView title={page === "india" ? "Core Picks Screener" : "US Watchlist"} rows={page === "india" ? indiaList : usList} market={page === "india" ? "IN" : "US"} viewMode={viewMode} onForecast={jumpToForecast} />
          )}
        </div>
      </main>

      {showGuide && (
        <div className="fixed inset-0 z-[100] flex justify-end print:hidden">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowGuide(false)} />
          <div className="relative w-full max-w-md h-full p-6 overflow-y-auto fl-card border-l" style={{ background: "var(--surface-solid)" }}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold">Fin-Logics Guide</h2>
              <button onClick={() => setShowGuide(false)} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-4">
              {GUIDE_ITEMS.map((item) => (
                <div key={item.term} className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
                  <div className="text-sm font-semibold mb-1">{item.term}</div>
                  <div className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>{item.desc}</div>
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
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center rounded-3xl" style={{ background: "color-mix(in srgb, var(--bg) 55%, transparent)", backdropFilter: "blur(6px)" }}>
      <div className="px-6 py-5 rounded-3xl fl-card max-w-xs" style={{ background: "var(--surface-solid)" }}>
        <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: "var(--accent)" }}>Guest Preview</div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-xs mt-1 mb-4" style={{ color: "var(--ink-muted)" }}>{subtitle}</p>
        <button onClick={onSignIn} className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold">Sign in</button>
      </div>
    </div>
  );
}

function LoginScreen({ theme, notice, onToggleTheme, onGuestLogin }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGoogle = async () => {
    setError(""); setLoading(true);
    try { await signInWithPopup(auth, googleProvider); } catch (err) { setError(err.message.replace("Firebase: ", "")); } finally { setLoading(false); }
  };

  const submit = async (e) => {
    e.preventDefault(); setError(""); setLoading(true);
    try {
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) { setError(err.message.replace("Firebase: ", "")); } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-5 sm:p-6">
      <div className="w-full max-w-sm fl-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2.5">
            <FinLogicsLogo size={32} />
            <div>
              <div className="text-lg font-bold tracking-tight leading-none">Fin-Logics<span style={{ color: "var(--accent)" }}>+</span></div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--ink-muted)" }}>Noise out. Logic in.</div>
            </div>
          </div>
          <button onClick={onToggleTheme} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center">{theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}</button>
        </div>
        {notice && <div className="mb-4 px-3.5 py-2.5 rounded-2xl text-xs" style={{ color: "var(--accent)" }}>{notice}</div>}
        <button onClick={handleGoogle} disabled={loading} className="w-full mb-4 py-2.5 rounded-full fl-pill-bar text-sm font-medium">Continue with Google</button>
        <form onSubmit={submit} className="space-y-3">
          {isSignUp && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="w-full px-4 py-2.5 rounded-2xl fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />}
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" className="w-full px-4 py-2.5 rounded-2xl fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (6+ chars)" className="w-full px-4 py-2.5 rounded-2xl fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
          {error && <p className="text-xs" style={{ color: "var(--accent)" }}>{error}</p>}
          <button type="submit" disabled={loading} className="w-full py-2.5 rounded-full fl-pill-active text-sm font-semibold">{loading ? "Please wait..." : isSignUp ? "Create Account" : "Sign in"}</button>
        </form>
        <div className="mt-4 flex items-center justify-between text-[11px]" style={{ color: "var(--ink-muted)" }}>
          <button onClick={() => setIsSignUp((v) => !v)} className="underline">{isSignUp ? "Have an account?" : "Create account"}</button>
          <button onClick={onGuestLogin} className="underline font-medium" style={{ color: "var(--ink)" }}>2-min Guest Demo</button>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, accent, active, color, onClick }) {
  return (
    <button onClick={onClick} className="fl-card rounded-3xl p-4 sm:p-6 text-left w-full" style={{ borderColor: active ? "var(--accent)" : undefined, cursor: onClick ? "pointer" : "default" }}>
      <div className="text-[10px] sm:text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>{label}</div>
      <div className="text-lg sm:text-xl font-semibold mt-1 tracking-tight" style={{ color: color || (accent ? "var(--accent)" : "var(--ink)") }}>{value}</div>
    </button>
  );
}

function ScreenerView({ title, rows, market, onForecast }) {
  return (
    <div>
      <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">{title}</h1>
      <div className="fl-card rounded-3xl overflow-x-auto mt-6">
        <table className="w-full text-xs sm:text-sm min-w-[460px]">
          <tbody>
            {rows.slice(0, 60).map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                <td className="px-4 sm:px-6 py-3.5 font-semibold">{r.Company}</td>
                <td className="px-4 sm:px-6 py-3.5">{r.Zone}</td>
                <td className="px-4 sm:px-6 py-3.5 text-right"><button onClick={() => onForecast(r.Sym_Clean || r.Symbol, market)} className="px-3 py-1.5 rounded-full fl-pill-active text-xs font-medium">Forecast</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}