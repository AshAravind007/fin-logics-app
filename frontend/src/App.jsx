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
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  Users,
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
const ASSET_CATEGORIES = ["Gold", "Stock", "PF / EPF", "FD", "Cash / Savings", "Land / Property", "Other"];
const FAMILY_PROFILES = ["All", "Self", "Spouse", "Parents"];
const DEFAULT_GOLD_RATES = { "24K": 12726, "22K": 11665, "18K": 9545 };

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
    term: "Core Compounder",
    desc: "High-conviction businesses with strong return on capital, healthy balance sheets, and consistent earnings momentum.",
  },
  {
    term: "Stop-Loss (2×ATR)",
    desc: "Volatility-adjusted exit guard placed two Average True Ranges below price to avoid normal market noise.",
  },
  {
    term: "P15 / P50 / P85 Cones",
    desc: "Monte Carlo probability bands: Bear (15th percentile), Base median (50th), and Bull (85th) outcomes over 1W–1Y.",
  },
  {
    term: "Real-Time Gold / FD / PF",
    desc: "Gold uses live/override per-gram rates by purity; FD compounds quarterly; PF compounds annually with optional monthly contributions.",
  },
  {
    term: "What-If Simulator",
    desc: "Drag the Equity, Gold, and Cash sliders in AI Lab to stress-test your real portfolio against market moves or rebalancing.",
  },
  {
    term: "Tax & CAS X-Ray",
    desc: "Estimate LTCG/STCG harvesting savings and scan CAMS/KFintech CAS PDFs for potential overlap with direct stocks.",
  },
];

const WALKTHROUGH_STEPS = [
  { title: "Welcome to Fin-Logics+", body: "A privacy-first portfolio audit & wealth tracker. Zero broker passwords required." },
  { title: "1. Upload Broker Holdings", body: "Click Upload .xlsx in the header to audit Zerodha, Groww, Upstox, Angel One, or custom CSV/Excel files." },
  { title: "2. Dynamic Wealth Tab", body: "Track Gold (grams/purity + live rate), Manual Stocks, PF/EPF, FD, Cash, and Land with live profit math." },
  { title: "3. Family Profiles", body: "Filter Wealth across All, Self, Spouse, and Parents under one login with a unified Net Worth donut." },
  { title: "4. AI Lab (Phases 1–4)", body: "Stress-test your net worth with What-If sliders, export a PDF memo, optimize taxes, and scan CAS PDFs." },
  { title: "5. Forecast Lab", body: "Run 1,000-path Monte Carlo cones (1W–1Y) for India (NSE) and US equities." },
  { title: "6. Re-open Anytime", body: "Open the Guide drawer in the header anytime to revisit terms or restart this walkthrough." },
];

const calcCurrentValue = (asset, goldRates = DEFAULT_GOLD_RATES) => {
  const inv = Number(asset.amount || 0);
  if (asset.category === "Gold" && Number(asset.grams) > 0) {
    const rate =
      Number(asset.customRate) > 0
        ? Number(asset.customRate)
        : goldRates[asset.purity || "22K"] || DEFAULT_GOLD_RATES["22K"];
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
    const years = asset.startDate
      ? Math.max(0, (Date.now() - new Date(asset.startDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25))
      : 0;
    const months = Math.floor(years * 12);
    const monthly = Number(asset.monthlyContribution || 0);
    const base = inv * Math.pow(1 + r, years);
    const contribFV =
      monthly > 0 && r > 0 ? monthly * ((Math.pow(1 + r / 12, months) - 1) / (r / 12)) : monthly * months;
    return Math.round(base + contribFV);
  }
  if (asset.category === "Land / Property") {
    if (Number(asset.area) > 0 && Number(asset.ratePerUnit) > 0) {
      return Math.round(Number(asset.area) * Number(asset.ratePerUnit));
    }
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
  const [page, setPage] = useState("audit");
  const [viewMode, setViewMode] = useState("brief");
  const [showGuide, setShowGuide] = useState(false);

  // Walkthrough Tour
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  // Audit
  const [audit, setAudit] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [selectedSector, setSelectedSector] = useState(null);
  const [selectedGrade, setSelectedGrade] = useState(null);

  // Wealth
  const [manualAssets, setManualAssets] = useState([]);
  const [goldRates, setGoldRates] = useState(DEFAULT_GOLD_RATES);
  const [goldLoading, setGoldLoading] = useState(false);
  const [activeProfile, setActiveProfile] = useState("All");
  const [newAsset, setNewAsset] = useState({
    profile: "Self",
    category: "Gold",
    name: "",
    amount: "",
    grams: "",
    purity: "22K",
    customRate: "",
    symbol: "",
    qty: "",
    avgPrice: "",
    livePrice: "",
    rate: "8.25",
    startDate: "",
    maturityDate: "",
    monthlyContribution: "",
    purchaseYear: "",
    estimatedValue: "",
    area: "",
    ratePerUnit: "",
    request: "",
  });

  // Lazy-loaded screeners
  const [shortlist, setShortlist] = useState(null);
  const [indiaList, setIndiaList] = useState(null);
  const [usList, setUsList] = useState(null);

  // Guest preview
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

  // AI Lab Phase 1 Simulator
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
    if (user && !localStorage.getItem("fl-tour-done")) {
      setTourStep(0);
      setTourOpen(true);
    }
  }, [user]);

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

  // Guest timer pauses while Walkthrough Tour is open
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
          localStorage.removeItem("fl-guest-fc");
          setGuestFcList([]);
          setUser(null);
          setSessionExpiredMsg("Your 2-minute guest preview has ended. Sign in for full access.");
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isGuest, tourOpen]);

  // Lazy-load screeners only when tab is opened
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

  useEffect(() => {
    if (user && page === "forecast" && !forecast) runForecast(market, symbol);
  }, [page, user]);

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

  const visibleAssets = useMemo(
    () => (activeProfile === "All" ? manualAssets : manualAssets.filter((a) => (a.profile || "Self") === activeProfile)),
    [manualAssets, activeProfile]
  );

  const wealthMetrics = useMemo(() => {
    let invested = 0;
    let current = 0;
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
      invested,
      current,
      profit: current - invested,
      profitPct: invested > 0 ? ((current - invested) / invested) * 100 : 0,
      netWorth: current + (activeProfile === "All" ? Number(audit?.totalValue || 0) : 0),
      byCategory: Object.entries(catMap).map(([name, value]) => ({ name, value })),
    };
  }, [visibleAssets, goldRates, audit, activeProfile]);

  const unifiedBuckets = useMemo(() => {
    let equity = Number(audit?.totalValue || 0);
    let gold = 0;
    let safe = 0;
    let cash = 0;
    let land = 0;
    let other = 0;
    manualAssets.forEach((a) => {
      const cur = calcCurrentValue(a, goldRates);
      if (a.category === "Stock") equity += cur;
      else if (a.category === "Gold") gold += cur;
      else if (a.category === "PF / EPF" || a.category === "FD") safe += cur;
      else if (a.category === "Cash / Savings") cash += cur;
      else if (a.category === "Land / Property") land += cur;
      else other += cur;
    });
    const total = equity + gold + safe + cash + land + other;
    return { equity, gold, safe, cash, land, other, total };
  }, [audit, manualAssets, goldRates]);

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
    return { newTotal, delta, deltaPct, mix };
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
    else if (total > 0) risks.push(`Thin safety buffer: only ${safePct}% is in defensive assets (Gold/PF/FD/Cash).`);

    if (eqPct >= 40 && eqPct <= 75) strengths.push(`Balanced growth engine: ${eqPct}% allocated to equities.`);
    else if (eqPct > 75) risks.push(`High equity concentration (${eqPct}%): a 20% dip could shave ~₹${Math.round(equity * 0.2).toLocaleString("en-IN")}.`);
    else if (total > 0) risks.push(`Equity weight is low (${eqPct}%): long-term inflation-beating growth may lag.`);

    if (pct(cash) > 15) actions.push(`Deploy part of your idle Cash (${pct(cash)}%) gradually into index funds or core compounders.`);
    if (gold === 0 && total > 0) actions.push("Consider adding 5–10% Gold as a hedge against equity volatility.");
    if (land > 0) strengths.push(`Real-asset diversification: ${pct(land)}% held in Land / Property.`);

    if (audit?.holdings?.length > 0) {
      const worst = [...audit.holdings].sort((a, b) => Number(a.Profit || 0) - Number(b.Profit || 0))[0];
      if (worst && Number(worst.Profit) < 0) {
        actions.push(`Review ${worst.Sym_Clean} (largest unrealized drag at ₹${Number(worst.Profit).toLocaleString("en-IN")}).`);
      }
    }

    return {
      date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
      strengths: strengths.length ? strengths : ["Add broker holdings or Wealth entries to unlock strengths."],
      risks: risks.length ? risks : ["No major concentration flags detected yet."],
      actions: actions.length ? actions : ["Your mix looks reasonably balanced—keep tracking monthly."],
    };
  }, [unifiedBuckets, audit]);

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
        amount:
          prev.amount ||
          (Number(prev.qty) > 0 && Number(prev.avgPrice) > 0
            ? String(Math.round(Number(prev.qty) * Number(prev.avgPrice)))
            : ""),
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
    const inv = Number(newAsset.amount || Number(newAsset.qty) * Number(newAsset.avgPrice) || 0);
    if (!newAsset.name.trim() || inv <= 0) return;
    const entry = { id: Date.now(), ...newAsset, amount: inv };
    saveWealth([entry, ...manualAssets]);
    setNewAsset((prev) => ({
      ...prev,
      name: "",
      amount: "",
      grams: "",
      customRate: "",
      symbol: "",
      qty: "",
      avgPrice: "",
      livePrice: "",
      startDate: "",
      maturityDate: "",
      monthlyContribution: "",
      purchaseYear: "",
      estimatedValue: "",
      area: "",
      ratePerUnit: "",
      request: "",
    }));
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

  const isForecastLocked =
    isGuest && forecast && !guestFcList.includes(String(forecast.ticker).toUpperCase()) && guestFcList.length >= 2;

  const runForecast = async (targetMarket = market, targetSym = symbol) => {
    if (!targetSym.trim()) return;
    setFcLoading(true);
    setFcError("");
    try {
      const res = await fetch(`${API_BASE}/forecast/${targetMarket}/${targetSym.trim().toUpperCase()}`);
      if (!res.ok) throw new Error(`Could not load data for ${targetSym} on ${targetMarket}`);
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

  const jumpToForecast = (sym, mkt = "IN") => {
    const clean = String(sym).replace(/^(NSE:|BSE:|BOM:|NASDAQ:|NYSE:|NYSEARCA:)/, "").trim();
    setMarket(mkt);
    setSymbol(clean);
    setPage("forecast");
    runForecast(mkt, clean);
  };

  const handleLogout = async () => {
    localStorage.removeItem("fl-guest-fc");
    setGuestFcList([]);
    setSessionExpiredMsg("");
    if (!isGuest) await signOut(auth).catch(() => {});
    setUser(null);
  };

  const finishTour = () => {
    localStorage.setItem("fl-tour-done", "1");
    setTourOpen(false);
  };

  if (!authReady || showSplash) {
    return (
      <div className="min-h-screen flex items-center justify-center flex-col gap-3">
        <FinLogicsLogo size={56} />
        <div className="text-xl font-bold tracking-tight" style={{ color: "var(--ink)" }}>
          Fin-Logics<span style={{ color: "var(--accent)" }}>+</span>
        </div>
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
          setGuestFcList([]);
          setUser({ uid: "guest", name: "Guest Preview", isGuest: true });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-50 fl-header print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <button
            onClick={() => setPage("audit")}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight whitespace-nowrap"
            style={{ color: "var(--ink)" }}
          >
            <FinLogicsLogo size={26} />
            <span>Fin-Logics<span style={{ color: "var(--accent)" }}>+</span></span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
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

            {isGuest && guestSecondsLeft !== null && (
              <div
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full fl-pill-bar text-[11px] font-semibold tabular-nums"
                style={{ color: tourOpen ? "#10b981" : guestSecondsLeft <= 30 ? "var(--accent)" : "var(--ink)" }}
              >
                {tourOpen ? "Paused · " : ""}
                {String(Math.floor(guestSecondsLeft / 60)).padStart(2, "0")}:{String(guestSecondsLeft % 60).padStart(2, "0")}
              </div>
            )}

            <button onClick={() => setShowGuide(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium fl-hover-glow">
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <button onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center">
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer fl-hover-glow whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">
                {uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}
              </span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>

            <button onClick={handleLogout} title={`Sign out (${user.name})`} className="w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center" style={{ color: "var(--ink-muted)" }}>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-16">
        <div className="flex justify-start sm:justify-center mb-6 sm:mb-8 overflow-x-auto pb-1 print:hidden">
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
          {/* PORTFOLIO AUDIT */}
          {page === "audit" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Portfolio Audit</h1>
              <p className="text-xs sm:text-sm mt-1.5 mb-6" style={{ color: "var(--ink-muted)" }}>
                Zero broker passwords. Upload Zerodha, Groww, Upstox, Angel One, Dhan, or custom spreadsheets to see P&L and sector risk.
              </p>

              {!audit ? (
                <div className="fl-card rounded-3xl p-8 sm:p-16 text-center">
                  <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)" }}>
                    <Upload className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold">Upload Holdings (.xlsx / .csv)</h3>
                  <p className="text-xs sm:text-sm mt-1 max-w-sm mx-auto" style={{ color: "var(--ink-muted)" }}>
                    Click Upload in the top bar, or open{" "}
                    <button onClick={() => setPage("wealth")} className="underline font-medium" style={{ color: "var(--ink)" }}>Wealth</button>{" "}
                    to track Gold, Stocks, FD, PF, Cash & Land.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                    <KpiCard label="Current Value" value={`₹${audit.totalValue.toLocaleString("en-IN")}`} active={!selectedGrade && !selectedSector} onClick={() => { setSelectedGrade(null); setSelectedSector(null); }} />
                    <KpiCard label="Total Invested" value={`₹${audit.totalInvested.toLocaleString("en-IN")}`} />
                    <KpiCard label="Total Profit / Loss" value={`${audit.totalProfit >= 0 ? "+" : ""}₹${audit.totalProfit.toLocaleString("en-IN")} (${audit.totalProfitPct}%)`} color={audit.totalProfit >= 0 ? "#10b981" : "var(--accent)"} />
                    <KpiCard label="Review Exit" value={audit.dRed} accent active={selectedGrade === "D_Red"} onClick={() => setSelectedGrade((g) => (g === "D_Red" ? null : "D_Red"))} />
                  </div>

                  {(selectedSector || selectedGrade) && (
                    <div className="mb-4 flex items-center gap-2 text-xs">
                      <span className="px-3 py-1 rounded-full fl-pill-bar font-medium">
                        Filtered: {selectedSector || selectedGrade} ({filteredHoldings.length} of {audit.count})
                      </span>
                      <button onClick={() => { setSelectedSector(null); setSelectedGrade(null); }} className="underline" style={{ color: "var(--accent)" }}>
                        Clear filter
                      </button>
                    </div>
                  )}

                  <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
                    <div className="fl-card rounded-3xl p-5 sm:p-6">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-semibold">Sector Exposure (₹)</h3>
                        <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>Click slice to filter</span>
                      </div>
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={audit.sectorExposure}
                              dataKey="Current_Value"
                              nameKey="Sector"
                              innerRadius={56}
                              outerRadius={86}
                              stroke="none"
                              onClick={(e) => setSelectedSector((prev) => (prev === e?.Sector ? null : e?.Sector))}
                              style={{ cursor: "pointer" }}
                            >
                              {audit.sectorExposure.map((entry, idx) => (
                                <Cell
                                  key={idx}
                                  fill={pieColors[idx % pieColors.length]}
                                  fillOpacity={selectedSector && entry.Sector !== selectedSector ? 0.25 : 1}
                                  style={{ cursor: "pointer" }}
                                />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={tooltipStyle} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {audit.sectorExposure.map((s, idx) => (
                          <button
                            key={s.Sector}
                            onClick={() => setSelectedSector((prev) => (prev === s.Sector ? null : s.Sector))}
                            className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full fl-pill-bar"
                          >
                            <span className="w-2 h-2 rounded-full" style={{ background: pieColors[idx % pieColors.length] }} />
                            {s.Sector}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="fl-card rounded-3xl p-5 sm:p-6 overflow-x-auto max-h-96">
                      <h3 className="text-sm font-semibold mb-4 inline-flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" style={{ color: "var(--accent)" }} />
                        Holdings P&L ({filteredHoldings.length})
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
                                <td className="py-2.5 font-semibold">
                                  <button onClick={() => jumpToForecast(h.Sym_Clean, "IN")} style={{ color: "var(--ink)" }}>
                                    {h.Sym_Clean}
                                  </button>
                                </td>
                                <td className="py-2.5 text-right" style={{ color: "var(--ink-muted)" }}>₹{Number(h.Invested_Value || 0).toLocaleString("en-IN")}</td>
                                <td className="py-2.5 text-right font-medium">₹{Number(h.Current_Value || 0).toLocaleString("en-IN")}</td>
                                <td className="py-2.5 text-right font-semibold" style={{ color: p >= 0 ? "#10b981" : "var(--accent)" }}>
                                  {p >= 0 ? "+" : ""}₹{p.toLocaleString("en-IN")} ({Number(h.Profit_Pct || 0)}%)
                                </td>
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

          {/* WEALTH TRACKER */}
          {page === "wealth" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Wealth Tracker</h1>
                  <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
                    Family profiles, unified Net Worth, and live calculations.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-full fl-pill-bar">
                  <Users className="w-3.5 h-3.5 ml-2 mr-1" style={{ color: "var(--ink-muted)" }} />
                  {FAMILY_PROFILES.map((p) => (
                    <button key={p} onClick={() => setActiveProfile(p)} className={`px-3 py-1 rounded-full text-xs font-medium ${activeProfile === p ? "fl-pill-active" : ""}`}>
                      {p}
                    </button>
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
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Plus className="w-4 h-4" style={{ color: "var(--accent)" }} /> Add {newAsset.category}
                  </h3>
                  {newAsset.category === "Gold" && (
                    <button type="button" onClick={fetchGoldRates} className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full fl-pill-bar fl-hover-glow">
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
                  <button type="submit" className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90">Save Investment</button>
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
                        <Tooltip contentStyle={tooltipStyle} />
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
                            <td className="py-3 text-xs">
                              <span className="font-medium" style={{ color: "var(--accent)" }}>{item.category}</span>
                              <div style={{ color: "var(--ink-muted)" }}>{item.profile || "Self"}</div>
                            </td>
                            <td className="py-3 font-semibold">{item.name}{item.grams ? ` (${item.grams}g ${item.purity})` : ""}</td>
                            <td className="py-3 text-right">₹{inv.toLocaleString("en-IN")}</td>
                            <td className="py-3 text-right font-semibold">₹{cur.toLocaleString("en-IN")}</td>
                            <td className="py-3 text-right font-semibold" style={{ color: prof >= 0 ? "#10b981" : "var(--accent)" }}>
                              {prof >= 0 ? "+" : ""}₹{prof.toLocaleString("en-IN")} ({pct.toFixed(1)}%){cagr ? ` · ${cagr}% CAGR` : ""}
                            </td>
                            <td className="py-3 text-right">
                              <button onClick={() => saveWealth(manualAssets.filter((x) => x.id !== item.id))}>
                                <Trash2 className="w-3.5 h-3.5" style={{ color: "var(--ink-muted)" }} />
                              </button>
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
                <div>
                  <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight flex items-center gap-2">
                    AI Lab <Sparkles className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </h1>
                  <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
                    Stress-test your real portfolio, generate an executive memo, harvest tax losses, and scan CAS PDFs.
                  </p>
                </div>
                <button onClick={() => window.print()} className="print:hidden inline-flex items-center gap-2 px-4 py-2 rounded-full fl-pill-active text-xs font-semibold">
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF Memo
                </button>
              </div>

              <div className="grid lg:grid-cols-3 gap-4 sm:gap-6 mb-6">
                <div className="lg:col-span-2 fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-4">Phase 1 · What-If Crash & Rebalance Simulator</h3>
                  <div className="space-y-4 text-xs">
                    <label className="block">
                      <div className="flex justify-between mb-1"><span>Nifty / Equity Move</span><strong>{eqShock > 0 ? `+${eqShock}%` : `${eqShock}%`}</strong></div>
                      <input type="range" min="-30" max="30" value={eqShock} onChange={(e) => setEqShock(Number(e.target.value))} className="w-full accent-[#F95738]" />
                    </label>
                    <label className="block">
                      <div className="flex justify-between mb-1"><span>Gold Move</span><strong>{goldShock > 0 ? `+${goldShock}%` : `${goldShock}%`}</strong></div>
                      <input type="range" min="-20" max="30" value={goldShock} onChange={(e) => setGoldShock(Number(e.target.value))} className="w-full accent-[#F95738]" />
                    </label>
                    <label className="block">
                      <div className="flex justify-between mb-1"><span>Deploy Cash → Equity</span><strong>₹{cashToEq.toLocaleString("en-IN")}</strong></div>
                      <input type="range" min="0" max={Math.max(50000, unifiedBuckets.cash)} step="5000" value={cashToEq} onChange={(e) => setCashToEq(Number(e.target.value))} className="w-full accent-[#F95738]" />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-3 mt-5 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                    <div><div className="text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>Current</div><div className="font-semibold">₹{unifiedBuckets.total.toLocaleString("en-IN")}</div></div>
                    <div><div className="text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>Simulated</div><div className="font-semibold">₹{simResult.newTotal.toLocaleString("en-IN")}</div></div>
                    <div><div className="text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>Impact</div><div className="font-semibold" style={{ color: simResult.delta >= 0 ? "#10b981" : "var(--accent)" }}>{simResult.delta >= 0 ? "+" : ""}₹{simResult.delta.toLocaleString("en-IN")} ({simResult.deltaPct.toFixed(1)}%)</div></div>
                  </div>
                </div>
                <div className="fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-3">Simulated Allocation</h3>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={simResult.mix} dataKey="value" nameKey="name" innerRadius={44} outerRadius={72} stroke="none">
                          {simResult.mix.map((_, idx) => <Cell key={idx} fill={pieColors[idx % pieColors.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="fl-card rounded-3xl p-6 mb-6" style={{ borderLeft: "4px solid var(--accent)" }}>
                <div className="flex flex-wrap justify-between gap-2 mb-4">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: "var(--accent)" }}>Phase 2 · Executive Audit Memo</div>
                    <h2 className="text-lg font-semibold">Portfolio Roast — {user.name}</h2>
                  </div>
                  <span className="text-xs" style={{ color: "var(--ink-muted)" }}>Generated {roastMemo.date}</span>
                </div>
                <div className="grid md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2" style={{ color: "#10b981" }}>Strengths</h4>
                    <ul className="space-y-1">{roastMemo.strengths.map((s, i) => <li key={i}>• {s}</li>)}</ul>
                  </div>
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2" style={{ color: "var(--accent)" }}>Risks & Leaks</h4>
                    <ul className="space-y-1">{roastMemo.risks.map((r, i) => <li key={i}>• {r}</li>)}</ul>
                  </div>
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2">Suggested Next Moves</h4>
                    <ul className="space-y-1">{roastMemo.actions.map((a, i) => <li key={i}>• {a}</li>)}</ul>
                  </div>
                </div>
              </div>

              <TaxAndCasLab apiBase={API_BASE} auditHoldings={audit?.holdings || []} />
            </div>
          )}

          {/* SHORTLIST */}
          {page === "shortlist" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight mb-6">Ranked Shortlist</h1>
              <div className="fl-card rounded-3xl overflow-x-auto">
                {shortlist === null ? (
                  <p className="p-10 text-xs text-center" style={{ color: "var(--ink-muted)" }}>Loading shortlist...</p>
                ) : shortlist.length === 0 ? (
                  <p className="p-10 text-xs text-center" style={{ color: "var(--ink-muted)" }}>No shortlist rows returned by /api/shortlist yet.</p>
                ) : (
                  <table className="w-full text-xs sm:text-sm min-w-[540px]">
                    <thead>
                      <tr className="text-[11px] uppercase text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                        <th className="px-5 py-3">Score</th>
                        <th className="px-5 py-3">Company</th>
                        <th className="px-5 py-3">Zone</th>
                        {viewMode === "full" && <th className="px-5 py-3">ROCE %</th>}
                        <th className="px-5 py-3 text-right">Price</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shortlist.map((r, i) => (
                        <tr key={i} style={{ borderBottom: "1px solid var(--border)", filter: isGuest && i >= 2 ? "blur(5px)" : "none" }}>
                          <td className="px-5 py-3 font-semibold" style={{ color: "var(--accent)" }}>{r.Conviction_Score}</td>
                          <td className="px-5 py-3 font-semibold">{r.Company}</td>
                          <td className="px-5 py-3">{r.Zone}</td>
                          {viewMode === "full" && <td className="px-5 py-3">{r.ROCE}%</td>}
                          <td className="px-5 py-3 text-right">₹{r.Live_Price}</td>
                          <td className="px-5 py-3 text-right">
                            <button onClick={() => jumpToForecast(r.NSE_Sym, "IN")} className="inline-flex items-center gap-1 px-3 py-1 rounded-full fl-pill-active text-xs">
                              Forecast <ArrowRight className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* FORECAST LAB */}
          {page === "forecast" && (
            <div>
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Forecast Lab</h1>
              <p className="text-xs sm:text-sm mt-1 mb-6" style={{ color: "var(--ink-muted)" }}>
                1,000-path Monte Carlo cones across 1W / 1M / 1Q / 1Y for India (NSE) and US equities.
              </p>

              <div className="flex flex-wrap gap-2.5 my-6">
                <div className="flex p-1 rounded-full fl-pill-bar">
                  {["IN", "US"].map((m) => (
                    <button key={m} onClick={() => setMarket(m)} className={`fl-tab-btn px-3.5 py-1.5 rounded-full text-xs font-semibold ${market === m ? "fl-pill-active" : ""}`}>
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
                <div className="relative">
                  <div style={{ filter: isForecastLocked ? "blur(7px)" : "none" }}>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                      <KpiCard label="Price" value={`${forecast.currency}${forecast.price.toLocaleString()}`} />
                      <KpiCard label="Confluence" value={`${forecast.confluence} / 100`} accent />
                      <KpiCard label="Stop-Loss (2×ATR)" value={`${forecast.currency}${forecast.stopLoss.toLocaleString()}`} />
                      <KpiCard label="RSI (14)" value={forecast.rsi} />
                    </div>
                    <div className="fl-card rounded-3xl p-4 sm:p-6 mb-6">
                      <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={forecast.series}>
                            <XAxis dataKey="date" hide />
                            <YAxis domain={["auto", "auto"]} stroke="var(--chart-grid)" fontSize={11} />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Area type="monotone" dataKey="close" stroke="var(--chart-line)" fill="var(--chart-fill)" strokeWidth={2} />
                            <Area type="monotone" dataKey="dma50" stroke="var(--accent)" fill="none" strokeWidth={1.6} />
                            <Area type="monotone" dataKey="dma200" stroke="var(--ink-muted)" fill="none" strokeDasharray="4 4" />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                    {Array.isArray(forecast.horizons) && (
                      <div className="fl-card rounded-3xl p-5 overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left uppercase" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                              <th className="pb-2">Horizon</th>
                              <th className="pb-2 text-right">Bear (P15)</th>
                              <th className="pb-2 text-right">Base (P50)</th>
                              <th className="pb-2 text-right">Bull (P85)</th>
                              <th className="pb-2 text-right">Prob. Up</th>
                            </tr>
                          </thead>
                          <tbody>
                            {forecast.horizons.map((h) => (
                              <tr key={h.horizon} style={{ borderBottom: "1px solid var(--border)" }}>
                                <td className="py-2.5 font-semibold">{h.horizon}</td>
                                <td className="py-2.5 text-right">{forecast.currency}{h.bear}</td>
                                <td className="py-2.5 text-right font-semibold">{forecast.currency}{h.base} ({h.expectedPct}%)</td>
                                <td className="py-2.5 text-right">{forecast.currency}{h.bull}</td>
                                <td className="py-2.5 text-right font-semibold" style={{ color: h.probPositive >= 50 ? "#10b981" : "var(--accent)" }}>{h.probPositive}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  {isForecastLocked && <GuestLockOverlay title="2 Free Forecasts Used" subtitle="Sign in for unlimited India & US analysis." onSignIn={handleLogout} />}
                </div>
              )}
            </div>
          )}

          {/* CORE PICKS & US WATCHLIST */}
          {(page === "india" || page === "us") && (() => {
            const rows = page === "india" ? indiaList : usList;
            const mkt = page === "india" ? "IN" : "US";
            return (
              <div className="relative">
                <div style={{ filter: isGuest ? "blur(6px)" : "none" }}>
                  <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight mb-6">
                    {page === "india" ? "Core Picks Screener" : "US Watchlist"}
                  </h1>
                  <div className="fl-card rounded-3xl overflow-x-auto">
                    {rows === null ? (
                      <p className="p-10 text-xs text-center" style={{ color: "var(--ink-muted)" }}>Loading screener...</p>
                    ) : rows.length === 0 ? (
                      <p className="p-10 text-xs text-center" style={{ color: "var(--ink-muted)" }}>No rows returned by /api/screener/{mkt} yet.</p>
                    ) : (
                      <table className="w-full text-xs sm:text-sm min-w-[460px]">
                        <tbody>
                          {rows.slice(0, 60).map((r, i) => (
                            <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td className="px-5 py-3 font-semibold">{r.Company}</td>
                              <td className="px-5 py-3">{r.Zone}</td>
                              <td className="px-5 py-3 text-right">
                                <button onClick={() => jumpToForecast(r.Sym_Clean || r.Symbol, mkt)} className="px-3 py-1 rounded-full fl-pill-active text-xs">Forecast</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
                {isGuest && <GuestLockOverlay title={page === "india" ? "Core Picks Locked" : "US Watchlist Locked"} subtitle="Available to signed-in accounts." onSignIn={handleLogout} />}
              </div>
            );
          })()}
        </div>
      </main>

      {/* Guide Drawer */}
      {showGuide && (
        <div className="fixed inset-0 z-[100] flex justify-end print:hidden">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowGuide(false)} />
          <div className="relative w-full max-w-md h-full p-6 overflow-y-auto fl-card border-l" style={{ background: "var(--surface-solid)" }}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-semibold">Fin-Logics Guide</h2>
              <button onClick={() => setShowGuide(false)}><X className="w-4 h-4" /></button>
            </div>
            <button onClick={() => { setShowGuide(false); setTourStep(0); setTourOpen(true); }} className="w-full mb-5 py-2.5 rounded-full fl-pill-active text-xs font-semibold">
              Start 7-Step Walkthrough Tour
            </button>
            <div className="space-y-3">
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

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      setError(err.message.replace("Firebase: ", ""));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm fl-card rounded-3xl p-7">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2">
            <FinLogicsLogo size={28} />
            <span className="font-bold">Fin-Logics<span style={{ color: "var(--accent)" }}>+</span></span>
          </div>
          <button onClick={onToggleTheme}>{theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}</button>
        </div>
        {notice && <p className="text-xs mb-3" style={{ color: "var(--accent)" }}>{notice}</p>}
        <button onClick={() => signInWithPopup(auth, googleProvider).catch((err) => setError(err.message))} disabled={loading} className="w-full py-2.5 rounded-full fl-pill-bar text-sm font-medium mb-4">
          Continue with Google
        </button>
        <form onSubmit={submit} className="space-y-3">
          {isSignUp && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="w-full px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />}
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (6+ chars)" className="w-full px-4 py-2.5 rounded-full fl-pill-bar text-sm" style={{ color: "var(--ink)" }} />
          {error && <p className="text-xs" style={{ color: "var(--accent)" }}>{error}</p>}
          <button type="submit" disabled={loading} className="w-full py-2.5 rounded-full fl-pill-active text-sm font-semibold">
            {loading ? "Please wait..." : isSignUp ? "Create Account" : "Sign in"}
          </button>
        </form>
        <div className="mt-4 flex justify-between text-[11px]" style={{ color: "var(--ink-muted)" }}>
          <button onClick={() => setIsSignUp((v) => !v)} className="underline">{isSignUp ? "Have an account?" : "Create account"}</button>
          <button onClick={onGuestLogin} className="underline font-medium" style={{ color: "var(--ink)" }}>2-min Guest Demo</button>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, accent, active, color, onClick }) {
  return (
    <button
      onClick={onClick}
      className="fl-card rounded-3xl p-4 sm:p-6 text-left w-full"
      style={{ borderColor: active ? "var(--accent)" : undefined, cursor: onClick ? "pointer" : "default" }}
    >
      <div className="text-[10px] sm:text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--ink-muted)" }}>{label}</div>
      <div className="text-lg sm:text-xl font-semibold mt-1" style={{ color: color || (accent ? "var(--accent)" : "var(--ink)") }}>{value}</div>
    </button>
  );
}