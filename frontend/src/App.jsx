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
import CustomSelect from "./CustomSelect";
import TaxAndCasLab from "./TaxAndCasLab";
import {
  Activity, ArrowRight, BarChart3, BookOpen, Globe, Layers, LogOut,
  Moon, Plus, Printer, RefreshCw, ShieldAlert, Sparkles, Sun, Trash2,
  TrendingUp, Upload, Users, Wallet, X,
} from "lucide-react";
import {
  Area, AreaChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

const API_BASE = "https://fin-logics-app.onrender.com/api";
const ASSET_CATEGORIES = ["Gold", "Stock", "PF / EPF", "FD", "Cash / Savings", "Land / Property", "Other"];
const FAMILY_PROFILES = ["All", "Self", "Spouse", "Parents"];
const DEFAULT_GOLD_RATES = { "24K": 12726, "22K": 11665, "18K": 9545 };

const WALKTHROUGH_STEPS = [
  { title: "Welcome to Fin-Logics+", body: "A privacy-first portfolio audit & wealth tracker. Zero broker passwords required." },
  { title: "1. Upload Broker Holdings", body: "Click Upload .xlsx in the header to audit Zerodha, Groww, Upstox, Angel One, or custom CSV/Excel files." },
  { title: "2. Dynamic Wealth Tab", body: "Track Gold (grams/purity + live rate), Manual Stocks, PF/EPF, FD, Cash, and Land with live profit math." },
  { title: "3. Family Profiles", body: "Filter Wealth across All, Self, Spouse, and Parents under one login with a unified Net Worth donut." },
  { title: "4. AI Lab (Phases 1–4)", body: "Stress-test your net worth with What-If sliders, export a PDF memo, optimize taxes, and scan CAS PDFs." },
  { title: "5. Forecast Lab", body: "Run 1,000-path Monte Carlo cones (1W–1Y) for India (NSE) and US equities." },
  { title: "6. Re-open Anytime", body: "Open the Guide drawer in the header anytime to revisit terms or restart this walkthrough." },
];

const NAV_ITEMS = [
  { id: "audit", label: "Audit", icon: BarChart3 },
  { id: "wealth", label: "Wealth", icon: Wallet },
  { id: "ailab", label: "AI Lab", icon: Sparkles },
  { id: "shortlist", label: "Shortlist", icon: TrendingUp },
  { id: "forecast", label: "Forecast Lab", icon: Activity },
  { id: "india", label: "Core Picks", icon: Layers },
  { id: "us", label: "US Watchlist", icon: Globe },
];

const calcCurrentValue = (asset, goldRates = DEFAULT_GOLD_RATES) => {
  const inv = Number(asset.amount || 0);
  if (asset.category === "Gold" && Number(asset.grams) > 0) {
    const rate = Number(asset.customRate) > 0 ? Number(asset.customRate) : (goldRates[asset.purity || "22K"] || DEFAULT_GOLD_RATES["22K"]);
    return Math.round(Number(asset.grams) * rate);
  }
  if (asset.category === "Stock" && Number(asset.qty) > 0 && Number(asset.livePrice) > 0) {
    return Math.round(Number(asset.qty) * Number(asset.livePrice));
  }
  if (asset.category === "FD" && inv > 0 && Number(asset.rate) > 0 && asset.startDate) {
    const endMs = asset.maturityDate ? Math.min(Date.now(), new Date(asset.maturityDate).getTime()) : Date.now();
    const years = Math.max(0, (endMs - new Date(asset.startDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25));
    return Math.round(inv * Math.pow(1 + Number(asset.rate) / 100 / 4, 4 * years));
  }
  if (asset.category === "PF / EPF" && inv > 0) {
    const r = Number(asset.rate || 8.25) / 100;
    const years = asset.startDate ? Math.max(0, (Date.now() - new Date(asset.startDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25)) : 0;
    const months = Math.floor(years * 12);
    const monthly = Number(asset.monthlyContribution || 0);
    const base = inv * Math.pow(1 + r, years);
    const contribFV = monthly > 0 && r > 0 ? monthly * ((Math.pow(1 + r / 12, months) - 1) / (r / 12)) : monthly * months;
    return Math.round(base + contribFV);
  }
  if (asset.category === "Land / Property") {
    if (Number(asset.area) > 0 && Number(asset.ratePerUnit) > 0) return Math.round(Number(asset.area) * Number(asset.ratePerUnit));
    if (Number(asset.estimatedValue) > 0) return Number(asset.estimatedValue);
  }
  return inv;
};

const calcCagr = (cost, current, purchaseYear) => {
  const yrs = new Date().getFullYear() - Number(purchaseYear || 0);
  if (cost > 0 && current > 0 && yrs >= 1) return ((Math.pow(current / cost, 1 / yrs) - 1) * 100).toFixed(1);
  return null;
};

function FinLogicsLogo({ size = 28 }) {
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
  const [showGuide, setShowGuide] = useState(false);

  // Walkthrough Tour
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  // Data
  const [audit, setAudit] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [goldRates, setGoldRates] = useState(DEFAULT_GOLD_RATES);
  const [goldLoading, setGoldLoading] = useState(false);
  const [activeProfile, setActiveProfile] = useState("All");

  // Lazy-loaded screeners
  const [shortlist, setShortlist] = useState(null);
  const [indiaList, setIndiaList] = useState(null);
  const [usList, setUsList] = useState(null);

  // Wealth state
  const [manualAssets, setManualAssets] = useState([]);
  const [newAsset, setNewAsset] = useState({
    profile: "Self", category: "Gold", name: "", amount: "",
    grams: "", purity: "22K", customRate: "",
    symbol: "", qty: "", avgPrice: "", livePrice: "",
    rate: "8.25", startDate: "", maturityDate: "", monthlyContribution: "",
    purchaseYear: "", estimatedValue: "", area: "", ratePerUnit: "", request: "",
  });

  // Guest preview
  const isGuest = user?.isGuest === true;
  const [guestSecondsLeft, setGuestSecondsLeft] = useState(null);
  const [sessionExpiredMsg, setSessionExpiredMsg] = useState("");

  // Phase 1 Simulator
  const [eqShock, setEqShock] = useState(0);
  const [goldShock, setGoldShock] = useState(0);
  const [cashToEq, setCashToEq] = useState(0);

  // Forecast Lab
  const [market, setMarket] = useState("IN");
  const [symbol, setSymbol] = useState("BEL");
  const [forecast, setForecast] = useState(null);
  const [fcLoading, setFcLoading] = useState(false);
  const [fcError, setFcError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 350);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("fl-theme", theme);
  }, [theme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setUser({ uid: fbUser.uid, email: fbUser.email, name: fbUser.displayName || fbUser.email?.split("@")[0] || "Investor", isGuest: false });
      } else {
        setUser((prev) => (prev?.isGuest ? prev : null));
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Auto-run 7-step Walkthrough once for first-time users
  useEffect(() => {
    if (user && !localStorage.getItem("fl-tour-done")) {
      setTourStep(0);
      setTourOpen(true);
    }
  }, [user]);

  // Firestore real-time sync OR Guest localStorage reload
  useEffect(() => {
    if (!user) return;
    if (user.isGuest) {
      try {
        setManualAssets(JSON.parse(localStorage.getItem("fl-guest-wealth") || "[]"));
      } catch {
        setManualAssets([]);
      }
      return;
    }
    const unsub = onSnapshot(doc(db, "wealth", user.uid), (snap) => {
      setManualAssets(snap.exists() && Array.isArray(snap.data().items) ? snap.data().items : []);
    });
    return () => unsub();
  }, [user]);

  // Guest timer (PAUSES while Walkthrough Tour is open!)
  useEffect(() => {
    if (!isGuest) {
      setGuestSecondsLeft(null);
      return;
    }
    if (tourOpen) return;
    const id = setInterval(() => {
      setGuestSecondsLeft((prev) => {
        const next = (prev ?? 120) - 1;
        if (next <= 0) {
          setUser(null);
          setSessionExpiredMsg("Your 2-minute guest preview has ended. Sign in for full access.");
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isGuest, tourOpen]);

  // Lazy-load screener APIs only when tab is opened
  useEffect(() => {
    if (!user) return;
    if (page === "shortlist" && shortlist === null) {
      fetch(`${API_BASE}/shortlist`).then((r) => r.json()).then(setShortlist).catch(() => setShortlist([]));
    }
    if (page === "india" && indiaList === null) {
      fetch(`${API_BASE}/screener/IN`).then((r) => r.json()).then(setIndiaList).catch(() => setIndiaList([]));
    }
    if (page === "us" && usList === null) {
      fetch(`${API_BASE}/screener/US`).then((r) => r.json()).then(setUsList).catch(() => setUsList([]));
    }
  }, [page, user]);

  const fetchGoldRates = async () => {
    setGoldLoading(true);
    try {
      const res = await fetch(`${API_BASE}/gold-rate`);
      if (res.ok) setGoldRates(await res.json());
    } finally {
      setGoldLoading(false);
    }
  };

  const fetchManualStockPrice = async () => {
    if (!newAsset.symbol.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/price/IN/${newAsset.symbol.trim().toUpperCase()}`);
      if (!res.ok) throw new Error("Ticker not found");
      const d = await res.json();
      setNewAsset((prev) => ({
        ...prev,
        livePrice: String(d.price),
        name: prev.name || d.symbol,
        amount: prev.amount || (Number(prev.qty) > 0 && Number(prev.avgPrice) > 0 ? String(Math.round(Number(prev.qty) * Number(prev.avgPrice))) : ""),
      }));
    } catch (err) {
      alert("Could not fetch NSE price: " + err.message);
    }
  };

  const saveWealth = async (nextItems) => {
    setManualAssets(nextItems);
    if (!user || user.isGuest) {
      localStorage.setItem("fl-guest-wealth", JSON.stringify(nextItems));
      return;
    }
    await setDoc(doc(db, "wealth", user.uid), { items: nextItems });
  };

  const handleAddAsset = (e) => {
    e.preventDefault();
    const inv = Number(newAsset.amount || (Number(newAsset.qty) * Number(newAsset.avgPrice)) || 0);
    if (!newAsset.name.trim() || inv <= 0) return;
    const entry = { id: Date.now(), ...newAsset, amount: inv };
    saveWealth([entry, ...manualAssets]);
    setNewAsset((prev) => ({
      ...prev, name: "", amount: "", grams: "", customRate: "", symbol: "", qty: "", avgPrice: "", livePrice: "",
      startDate: "", maturityDate: "", monthlyContribution: "", purchaseYear: "", estimatedValue: "", area: "", ratePerUnit: "", request: "",
    }));
  };

  const visibleAssets = useMemo(
    () => (activeProfile === "All" ? manualAssets : manualAssets.filter((a) => (a.profile || "Self") === activeProfile)),
    [manualAssets, activeProfile]
  );

  const wealthMetrics = useMemo(() => {
    let invested = 0, current = 0;
    const catMap = {};
    visibleAssets.forEach((a) => {
      const inv = Number(a.amount || 0);
      const cur = calcCurrentValue(a, goldRates);
      invested += inv;
      current += cur;
      catMap[a.category] = (catMap[a.category] || 0) + cur;
    });
    if (activeProfile === "All" && audit?.totalValue) {
      catMap["Broker Equities"] = (catMap["Broker Equities"] || 0) + Number(audit.totalValue);
    }
    return {
      invested, current, profit: current - invested,
      profitPct: invested > 0 ? ((current - invested) / invested) * 100 : 0,
      netWorth: current + (activeProfile === "All" ? Number(audit?.totalValue || 0) : 0),
      byCategory: Object.entries(catMap).map(([name, value]) => ({ name, value })),
    };
  }, [visibleAssets, goldRates, audit, activeProfile]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/audit`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      setAudit(data);
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const runForecast = async (mkt = market, sym = symbol) => {
    setFcLoading(true);
    setFcError("");
    try {
      const res = await fetch(`${API_BASE}/forecast/${mkt}/${sym.trim().toUpperCase()}`);
      if (!res.ok) throw new Error("Could not load forecast");
      setForecast(await res.json());
    } catch (err) {
      setFcError(err.message);
      setForecast(null);
    } finally {
      setFcLoading(false);
    }
  };

  const finishTour = () => {
    localStorage.setItem("fl-tour-done", "1");
    setTourOpen(false);
  };

  const pieColors = theme === "dark"
    ? ["#EB0028", "#FFFFFF", "#94A3B8", "#64748B", "#475569", "#334155"]
    : ["#111111", "#F95738", "#6B7280", "#9CA3AF", "#D1D5DB", "#E5E7EB"];

  if (!authReady || showSplash) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <FinLogicsLogo size={48} />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        theme={theme}
        notice={sessionExpiredMsg}
        onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        onGuestLogin={() => {
          setSessionExpiredMsg("");
          setGuestSecondsLeft(120);
          setUser({ uid: "guest", name: "Guest Preview", isGuest: true });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-50 fl-header print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <button onClick={() => setPage("wealth")} className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight" style={{ color: "var(--ink)" }}>
            <FinLogicsLogo size={26} />
            <span>Fin-Logics<span style={{ color: "var(--accent)" }}>+</span></span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {isGuest && guestSecondsLeft !== null && (
              <div className="px-2.5 py-1 rounded-full fl-pill-bar text-[11px] font-semibold tabular-nums" style={{ color: tourOpen ? "#10b981" : guestSecondsLeft <= 30 ? "var(--accent)" : "var(--ink)" }}>
                {tourOpen ? "Paused · " : ""}
                {String(Math.floor(guestSecondsLeft / 60)).padStart(2, "0")}:{String(guestSecondsLeft % 60).padStart(2, "0")}
              </div>
            )}
            <button onClick={() => setShowGuide(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium fl-hover-glow">
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} /> Guide
            </button>
            <button onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center">
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer fl-hover-glow">
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">{uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>
            <button onClick={async () => { if (!isGuest) await signOut(auth).catch(() => {}); setUser(null); }} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center">
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-16">
        <div className="flex justify-start sm:justify-center mb-6 overflow-x-auto pb-1 print:hidden">
          <nav className="inline-flex items-center gap-1 p-1 rounded-full fl-pill-bar">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setPage(id)} className={`fl-tab-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap ${page === id ? "fl-pill-active" : ""}`}>
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </nav>
        </div>

        <div key={page} className="page-transition">
          {/* WEALTH TAB */}
          {page === "wealth" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Wealth Tracker</h1>
                  <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--ink-muted)" }}>Family profiles, unified Net Worth, and live calculations.</p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-full fl-pill-bar">
                  <Users className="w-3.5 h-3.5 ml-2 mr-1" style={{ color: "var(--ink-muted)" }} />
                  {FAMILY_PROFILES.map((p) => (
                    <button key={p} onClick={() => setActiveProfile(p)} className={`px-3 py-1 rounded-full text-xs font-medium ${activeProfile === p ? "fl-pill-active" : ""}`}>{p}</button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                <KpiCard label="Unified Net Worth" value={`₹${wealthMetrics.netWorth.toLocaleString("en-IN")}`} accent />
                <KpiCard label="Manual Current" value={`₹${wealthMetrics.current.toLocaleString("en-IN")}`} />
                <KpiCard label="Manual Invested" value={`₹${wealthMetrics.invested.toLocaleString("en-IN")}`} />
                <KpiCard label="Est. Profit" value={`${wealthMetrics.profit >= 0 ? "+" : ""}₹${wealthMetrics.profit.toLocaleString("en-IN")} (${wealthMetrics.profitPct.toFixed(1)}%)`} color={wealthMetrics.profit >= 0 ? "#10b981" : "var(--accent)"} />
              </div>

              <form onSubmit={handleAddAsset} className="fl-card rounded-3xl p-5 sm:p-6 mb-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold flex items-center gap-2"><Plus className="w-4 h-4" style={{ color: "var(--accent)" }} /> Add {newAsset.category}</h3>
                  {newAsset.category === "Gold" && (
                    <button type="button" onClick={fetchGoldRates} className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full fl-pill-bar">
                      <RefreshCw className={`w-3 h-3 ${goldLoading ? "animate-spin" : ""}`} /> Fetch Live Gold Rate
                    </button>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <CustomSelect value={newAsset.profile} options={["Self", "Spouse", "Parents"]} onChange={(v) => setNewAsset({ ...newAsset, profile: v })} />
                  <CustomSelect value={newAsset.category} options={ASSET_CATEGORIES} onChange={(v) => setNewAsset({ ...newAsset, category: v })} />
                  <input value={newAsset.name} onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })} placeholder="Name / Label" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                  <input type="number" value={newAsset.amount} onChange={(e) => setNewAsset({ ...newAsset, amount: e.target.value })} placeholder="Amount invested (₹)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />

                  {newAsset.category === "Gold" && (
                    <>
                      <input type="number" step="0.01" value={newAsset.grams} onChange={(e) => setNewAsset({ ...newAsset, grams: e.target.value })} placeholder="Weight (grams)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <CustomSelect value={newAsset.purity} options={["22K", "24K", "18K"]} onChange={(v) => setNewAsset({ ...newAsset, purity: v })} />
                      <input type="number" value={newAsset.customRate} onChange={(e) => setNewAsset({ ...newAsset, customRate: e.target.value })} placeholder={`Rate/g override (₹${goldRates[newAsset.purity]})`} className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "Stock" && (
                    <>
                      <input value={newAsset.symbol} onChange={(e) => setNewAsset({ ...newAsset, symbol: e.target.value.toUpperCase() })} placeholder="NSE Symbol (e.g., BEL)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="number" value={newAsset.qty} onChange={(e) => setNewAsset({ ...newAsset, qty: e.target.value })} placeholder="Quantity" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="number" value={newAsset.avgPrice} onChange={(e) => setNewAsset({ ...newAsset, avgPrice: e.target.value })} placeholder="Avg Buy Price (₹)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <button type="button" onClick={fetchManualStockPrice} className="px-4 py-2.5 rounded-full fl-pill-bar text-xs font-semibold fl-hover-glow">
                        {newAsset.livePrice ? `Live: ₹${newAsset.livePrice}` : "Get Live NSE Price"}
                      </button>
                    </>
                  )}

                  {newAsset.category === "PF / EPF" && (
                    <>
                      <input type="number" step="0.05" value={newAsset.rate} onChange={(e) => setNewAsset({ ...newAsset, rate: e.target.value })} placeholder="Rate % (default 8.25)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="number" value={newAsset.monthlyContribution} onChange={(e) => setNewAsset({ ...newAsset, monthlyContribution: e.target.value })} placeholder="Monthly contrib (opt.)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.startDate} onChange={(e) => setNewAsset({ ...newAsset, startDate: e.target.value })} className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "FD" && (
                    <>
                      <input type="number" step="0.05" value={newAsset.rate} onChange={(e) => setNewAsset({ ...newAsset, rate: e.target.value })} placeholder="Interest rate % p.a." className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.startDate} onChange={(e) => setNewAsset({ ...newAsset, startDate: e.target.value })} className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.maturityDate} onChange={(e) => setNewAsset({ ...newAsset, maturityDate: e.target.value })} className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "Land / Property" && (
                    <>
                      <input type="number" value={newAsset.purchaseYear} onChange={(e) => setNewAsset({ ...newAsset, purchaseYear: e.target.value })} placeholder="Purchase year" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="number" value={newAsset.estimatedValue} onChange={(e) => setNewAsset({ ...newAsset, estimatedValue: e.target.value })} placeholder="Est. value (₹)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="number" value={newAsset.area} onChange={(e) => setNewAsset({ ...newAsset, area: e.target.value })} placeholder="Area (cents/sqft)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                      <input type="number" value={newAsset.ratePerUnit} onChange={(e) => setNewAsset({ ...newAsset, ratePerUnit: e.target.value })} placeholder="Rate per unit (₹)" className="px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                    </>
                  )}
                </div>

                <div className="mt-4 flex justify-end">
                  <button type="submit" className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold">Save Investment</button>
                </div>
              </form>

              <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
                <div className="fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-4">Unified Net Worth Allocation</h3>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={wealthMetrics.byCategory} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} stroke="none">
                          {wealthMetrics.byCategory.map((_, idx) => <Cell key={idx} fill={pieColors[idx % pieColors.length]} />)}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-2 fl-card rounded-3xl p-5 sm:p-6 overflow-x-auto">
                  <h3 className="text-sm font-semibold mb-4">Entries ({visibleAssets.length})</h3>
                  <table className="w-full text-xs sm:text-sm min-w-[520px]">
                    <thead>
                      <tr className="text-[11px] uppercase tracking-wider text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                        <th className="pb-2">Profile / Type</th>
                        <th className="pb-2">Name</th>
                        <th className="pb-2 text-right">Invested</th>
                        <th className="pb-2 text-right">Current</th>
                        <th className="pb-2 text-right">Profit / CAGR</th>
                        <th className="pb-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {visibleAssets.map((item) => {
                        const inv = Number(item.amount || 0);
                        const cur = calcCurrentValue(item, goldRates);
                        const prof = cur - inv;
                        const pct = inv > 0 ? (prof / inv) * 100 : 0;
                        const cagr = item.category === "Land / Property" ? calcCagr(inv, cur, item.purchaseYear) : null;
                        return (
                          <tr key={item.id} style={{ borderBottom: "1px solid var(--border)" }}>
                            <td className="py-3 text-xs"><span className="font-medium" style={{ color: "var(--accent)" }}>{item.category}</span><div style={{ color: "var(--ink-muted)" }}>{item.profile || "Self"}</div></td>
                            <td className="py-3 font-semibold">{item.name}{item.grams ? ` (${item.grams}g ${item.purity})` : ""}</td>
                            <td className="py-3 text-right">₹{inv.toLocaleString("en-IN")}</td>
                            <td className="py-3 text-right font-semibold">₹{cur.toLocaleString("en-IN")}</td>
                            <td className="py-3 text-right font-semibold" style={{ color: prof >= 0 ? "#10b981" : "var(--accent)" }}>
                              {prof >= 0 ? "+" : ""}₹{prof.toLocaleString("en-IN")} ({pct.toFixed(1)}%){cagr ? ` · ${cagr}% CAGR` : ""}
                            </td>
                            <td className="py-3 text-right">
                              <button onClick={() => saveWealth(manualAssets.filter((x) => x.id !== item.id))}><Trash2 className="w-3.5 h-3.5" style={{ color: "var(--ink-muted)" }} /></button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* AI LAB: PHASES 1, 2, 3, 4 */}
          {page === "ailab" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight flex items-center gap-2">AI Lab <Sparkles className="w-6 h-6" style={{ color: "var(--accent)" }} /></h1>
                <button onClick={() => window.print()} className="print:hidden inline-flex items-center gap-2 px-4 py-2 rounded-full fl-pill-active text-xs font-semibold">
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF Memo
                </button>
              </div>
              <div className="fl-card rounded-3xl p-6 mb-6">
                <h3 className="text-sm font-semibold mb-4">Phase 1 · What-If Crash & Rebalance Simulator</h3>
                <div className="grid md:grid-cols-3 gap-5 text-xs">
                  <label>Nifty / Equity ({eqShock}%)<input type="range" min="-30" max="30" value={eqShock} onChange={(e) => setEqShock(Number(e.target.value))} className="w-full accent-[#F95738] mt-1" /></label>
                  <label>Gold ({goldShock}%)<input type="range" min="-20" max="30" value={goldShock} onChange={(e) => setGoldShock(Number(e.target.value))} className="w-full accent-[#F95738] mt-1" /></label>
                  <label>Cash → Equity (₹{cashToEq.toLocaleString("en-IN")})<input type="range" min="0" max="200000" step="5000" value={cashToEq} onChange={(e) => setCashToEq(Number(e.target.value))} className="w-full accent-[#F95738] mt-1" /></label>
                </div>
              </div>
              <TaxAndCasLab apiBase={API_BASE} auditHoldings={audit?.holdings || []} />
            </div>
          )}

          {/* AUDIT */}
          {page === "audit" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight mb-6">Portfolio Audit</h1>
              {!audit ? (
                <div className="fl-card rounded-3xl p-12 text-center text-sm" style={{ color: "var(--ink-muted)" }}>Upload Holdings (.xlsx / .csv) from the top bar.</div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard label="Current Value" value={`₹${audit.totalValue.toLocaleString("en-IN")}`} />
                  <KpiCard label="Total Invested" value={`₹${audit.totalInvested.toLocaleString("en-IN")}`} />
                  <KpiCard label="Total P&L" value={`${audit.totalProfit >= 0 ? "+" : ""}₹${audit.totalProfit.toLocaleString("en-IN")} (${audit.totalProfitPct}%)`} color={audit.totalProfit >= 0 ? "#10b981" : "var(--accent)"} />
                  <KpiCard label="Review Exit" value={audit.dRed} accent />
                </div>
              )}
            </div>
          )}

          {/* FORECAST */}
          {page === "forecast" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight mb-4">Forecast Lab</h1>
              <div className="flex flex-wrap gap-2 mb-6">
                <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className="px-4 py-2 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
                <button onClick={() => runForecast()} className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold">{fcLoading ? "Loading..." : "Analyze"}</button>
              </div>
              {fcError && <p className="text-xs mb-4" style={{ color: "var(--accent)" }}>{fcError}</p>}
              {forecast && (
                <div className="fl-card rounded-3xl p-6 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={forecast.series}>
                      <XAxis dataKey="date" hide /><YAxis domain={["auto", "auto"]} /><Tooltip />
                      <Area type="monotone" dataKey="close" stroke="var(--chart-line)" fill="var(--chart-fill)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Guide Drawer with Restart Walkthrough */}
      {showGuide && (
        <div className="fixed inset-0 z-[100] flex justify-end print:hidden">
          <div className="absolute inset-0 bg-black/30" onClick={() => setShowGuide(false)} />
          <div className="relative w-full max-w-md h-full p-6 fl-card border-l" style={{ background: "var(--surface-solid)" }}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-semibold">Fin-Logics Guide</h2>
              <button onClick={() => setShowGuide(false)}><X className="w-4 h-4" /></button>
            </div>
            <button onClick={() => { setShowGuide(false); setTourStep(0); setTourOpen(true); }} className="w-full py-2.5 rounded-full fl-pill-active text-xs font-semibold">
              Start 7-Step Walkthrough Tour
            </button>
          </div>
        </div>
      )}

      {/* 7-Step Interactive Walkthrough Modal */}
      {tourOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-sm fl-card rounded-3xl p-6" style={{ background: "var(--surface-solid)" }}>
            <div className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: "var(--accent)" }}>
              Step {tourStep + 1} of {WALKTHROUGH_STEPS.length}
            </div>
            <h3 className="text-lg font-semibold">{WALKTHROUGH_STEPS[tourStep].title}</h3>
            <p className="text-xs sm:text-sm mt-2 mb-6" style={{ color: "var(--ink-secondary)" }}>{WALKTHROUGH_STEPS[tourStep].body}</p>
            <div className="flex items-center justify-between">
              <button onClick={finishTour} className="text-xs underline" style={{ color: "var(--ink-muted)" }}>Skip tour</button>
              <div className="flex gap-2">
                {tourStep > 0 && <button onClick={() => setTourStep((s) => s - 1)} className="px-3.5 py-1.5 rounded-full fl-pill-bar text-xs">Back</button>}
                {tourStep < WALKTHROUGH_STEPS.length - 1 ? (
                  <button onClick={() => setTourStep((s) => s + 1)} className="px-4 py-1.5 rounded-full fl-pill-active text-xs font-semibold">Next</button>
                ) : (
                  <button onClick={finishTour} className="px-4 py-1.5 rounded-full fl-pill-active text-xs font-semibold">Finish</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LoginScreen({ theme, notice, onToggleTheme, onGuestLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);

  const submit = async (e) => {
    e.preventDefault(); setError("");
    try {
      if (isSignUp) await createUserWithEmailAndPassword(auth, email.trim(), password);
      else await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) { setError(err.message.replace("Firebase: ", "")); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm fl-card rounded-3xl p-7">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2"><FinLogicsLogo size={28} /><span className="font-bold">Fin-Logics<span style={{ color: "var(--accent)" }}>+</span></span></div>
          <button onClick={onToggleTheme}>{theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}</button>
        </div>
        {notice && <p className="text-xs mb-3" style={{ color: "var(--accent)" }}>{notice}</p>}
        <button onClick={() => signInWithPopup(auth, googleProvider).catch((err) => setError(err.message))} className="w-full py-2.5 rounded-full fl-pill-bar text-sm font-medium mb-4">Continue with Google</button>
        <form onSubmit={submit} className="space-y-3">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
          {error && <p className="text-xs" style={{ color: "var(--accent)" }}>{error}</p>}
          <button type="submit" className="w-full py-2.5 rounded-full fl-pill-active text-sm font-semibold">{isSignUp ? "Create Account" : "Sign in"}</button>
        </form>
        <div className="mt-4 flex justify-between text-[11px]" style={{ color: "var(--ink-muted)" }}>
          <button onClick={() => setIsSignUp((v) => !v)} className="underline">{isSignUp ? "Have an account?" : "Create account"}</button>
          <button onClick={onGuestLogin} className="underline font-medium" style={{ color: "var(--ink)" }}>2-min Guest Demo</button>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, accent, color }) {
  return (
    <div className="fl-card rounded-3xl p-4 sm:p-6">
      <div className="text-[10px] sm:text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>{label}</div>
      <div className="text-lg sm:text-xl font-semibold mt-1" style={{ color: color || (accent ? "var(--accent)" : "var(--ink)") }}>{value}</div>
    </div>
  );
}

{page === "forecast" && (
  <div>
    <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Forecast Lab</h1>
    <div className="flex flex-wrap gap-2.5 my-6">
      <div className="flex p-1 rounded-full fl-pill-bar">
        {["IN", "US"].map((m) => (
          <button
            key={m}
            onClick={() => setMarket(m)}
            className={`fl-tab-btn px-3.5 py-1.5 rounded-full text-xs font-semibold ${market === m ? "fl-pill-active" : ""}`}
          >
            {m === "IN" ? "India (NSE)" : "US"}
          </button>
        ))}
      </div>
      <input
        value={symbol}
        onChange={(e) => setSymbol(e.target.value.toUpperCase())}
        onKeyDown={(e) => e.key === "Enter" && runForecast(market, symbol)}
        placeholder="BEL, JPM, NVDA..."
        className="px-4 py-2 rounded-full fl-pill-bar text-sm focus:outline-none w-44"
        style={{ color: "var(--ink)" }}
      />
      <button onClick={() => runForecast(market, symbol)} className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold">
        {fcLoading ? "Loading..." : "Analyze"}
      </button>
    </div>

    {fcError && <div className="fl-card rounded-2xl p-4 text-sm mb-6" style={{ color: "var(--accent)" }}>{fcError}</div>}

    {forecast && (
      <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          <KpiCard label="Price" value={`${forecast.currency}${forecast.price.toLocaleString()}`} />
          <KpiCard label="Confluence" value={`${forecast.confluence} / 100`} accent />
          <KpiCard label="Stop-Loss (2×ATR)" value={`${forecast.currency}${forecast.stopLoss.toLocaleString()}`} />
          <KpiCard label="RSI (14)" value={forecast.rsi} />
        </div>
        <div className="fl-card rounded-3xl p-4 sm:p-6">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={forecast.series}>
                <XAxis dataKey="date" hide />
                <YAxis domain={["auto", "auto"]} stroke="var(--chart-grid)" fontSize={11} />
                <Tooltip />
                <Area type="monotone" dataKey="close" stroke="var(--chart-line)" fill="var(--chart-fill)" strokeWidth={2} />
                <Area type="monotone" dataKey="dma50" stroke="var(--accent)" fill="none" strokeWidth={1.6} />
                <Area type="monotone" dataKey="dma200" stroke="var(--ink-muted)" fill="none" strokeDasharray="4 4" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </>
    )}
  </div>
)}

{page === "shortlist" && (
  <div>
    <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight mb-6">Ranked Shortlist</h1>
    <div className="fl-card rounded-3xl overflow-x-auto">
      {shortlist === null ? (
        <p className="p-8 text-xs text-center" style={{ color: "var(--ink-muted)" }}>Loading shortlist...</p>
      ) : shortlist.length === 0 ? (
        <p className="p-8 text-xs text-center" style={{ color: "var(--ink-muted)" }}>No shortlist rows returned by /api/shortlist yet.</p>
      ) : (
        <table className="w-full text-xs sm:text-sm min-w-[540px]">
          <thead>
            <tr className="text-[11px] uppercase text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
              <th className="px-5 py-3">Score</th>
              <th className="px-5 py-3">Company</th>
              <th className="px-5 py-3">Zone</th>
              <th className="px-5 py-3 text-right">Price</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {shortlist.map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                <td className="px-5 py-3 font-semibold" style={{ color: "var(--accent)" }}>{r.Conviction_Score}</td>
                <td className="px-5 py-3 font-semibold">{r.Company}</td>
                <td className="px-5 py-3">{r.Zone}</td>
                <td className="px-5 py-3 text-right">₹{r.Live_Price}</td>
                <td className="px-5 py-3 text-right">
                  <button onClick={() => { setMarket("IN"); setSymbol(r.NSE_Sym); setPage("forecast"); runForecast("IN", r.NSE_Sym); }} className="px-3 py-1 rounded-full fl-pill-active text-xs">Forecast</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  </div>
)}

{(page === "india" || page === "us") && (() => {
  const rows = page === "india" ? indiaList : usList;
  const mkt = page === "india" ? "IN" : "US";
  return (
    <div>
      <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight mb-6">
        {page === "india" ? "Core Picks Screener" : "US Watchlist"}
      </h1>
      <div className="fl-card rounded-3xl overflow-x-auto">
        {rows === null ? (
          <p className="p-8 text-xs text-center" style={{ color: "var(--ink-muted)" }}>Loading screener...</p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-xs text-center" style={{ color: "var(--ink-muted)" }}>No rows returned by /api/screener/{mkt} yet.</p>
        ) : (
          <table className="w-full text-xs sm:text-sm min-w-[460px]">
            <tbody>
              {rows.slice(0, 60).map((r, i) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                  <td className="px-5 py-3 font-semibold">{r.Company}</td>
                  <td className="px-5 py-3">{r.Zone}</td>
                  <td className="px-5 py-3 text-right">
                    <button onClick={() => { setMarket(mkt); setSymbol(r.Sym_Clean || r.Symbol); setPage("forecast"); runForecast(mkt, r.Sym_Clean || r.Symbol); }} className="px-3 py-1 rounded-full fl-pill-active text-xs">Forecast</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
})()}