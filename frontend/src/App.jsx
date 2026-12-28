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
import TaxAndCasLab from "./TaxAndCasLab";
import CustomSelect from "./CustomSelect";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Compass,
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
const FAMILY_PROFILES = ["Self", "Spouse", "Parents"];

const DEFAULT_GOLD_RATES = {
  "24K": 12726,
  "22K": 11665,
  "18K": 9545,
};

const TOUR_STEPS = [
  {
    page: "audit",
    title: "Portfolio Audit",
    badge: "Step 1 of 7",
    description:
      "Upload any broker holdings spreadsheet (.xlsx / .csv from Zerodha, Groww, Upstox, Angel One, or Dhan) using the Upload button in the top bar. You'll get instant P&L KPIs, an interactive sector exposure donut chart, and a filterable holdings table—with zero broker passwords.",
  },
  {
    page: "wealth",
    title: "Smart Wealth Tracker",
    badge: "Step 2 of 7",
    description:
      "Track everything outside your broker: Gold (grams & purity with live daily rates + local rate override), manual Stocks (with live NSE price fetch), FD quarterly compounding, PF/EPF annual accrual, Cash, and Land (with CAGR%). Switch family profiles (Self, Spouse, Parents) under one login.",
  },
  {
    page: "ailab",
    title: "AI Lab (Phases 1–4)",
    badge: "Step 3 of 7",
    description:
      "Stress-test your unified net worth with Phase 1 Crash & Rebalance sliders, print a Phase 2 Portfolio Roast executive memo as a PDF, run the Phase 3 LTCG/STCG Tax-Loss Harvesting Optimizer, and scan CAMS/KFintech CAS PDFs for overlap in Phase 4.",
  },
  {
    page: "shortlist",
    title: "Ranked Shortlist",
    badge: "Step 4 of 7",
    description:
      "Your high-conviction Indian stock shortlist ranked by Conviction Score, valuation Zone, and ROCE%. Click Forecast on any row to jump straight into technicals and trend analysis.",
  },
  {
    page: "forecast",
    title: "Forecast Lab",
    badge: "Step 5 of 7",
    description:
      "Enter any NSE or US ticker (e.g., BEL, JPM, NVDA) to view live price, Confluence score, 2×ATR volatility stop-loss, RSI (14), and 50-day moving average trend charts.",
  },
  {
    page: "india",
    title: "Core Picks Screener",
    badge: "Step 6 of 7",
    description:
      "Browse core Indian equity candidates filtered by zone and fundamentals. Click any row's Forecast button to inspect its chart in the Forecast Lab.",
  },
  {
    page: "us",
    title: "US Watchlist",
    badge: "Step 7 of 7",
    description:
      "Keep an eye on top US stocks and ETFs alongside your Indian portfolio. Switch between India and US anytime inside the Forecast Lab. You can replay this tour anytime from the Guide button.",
  },
];

const calcYearsSince = (dateStr) => {
  if (!dateStr) return 0;
  return Math.max(0, (Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24 * 365.25));
};

const calcCurrentValue = (asset, goldRates = DEFAULT_GOLD_RATES) => {
  if (asset.category === "Gold" && Number(asset.grams) > 0) {
    const customRate = Number(asset.customRate || 0);
    const rate = customRate > 0 ? customRate : goldRates[asset.purity || "22K"] || goldRates["22K"];
    return Math.round(Number(asset.grams) * rate);
  }
  if (asset.category === "Stock" && Number(asset.qty) > 0 && Number(asset.livePrice) > 0) {
    return Math.round(Number(asset.qty) * Number(asset.livePrice));
  }
  if (asset.category === "FD" && Number(asset.amount) > 0 && Number(asset.rate) > 0 && asset.startDate) {
    const years = calcYearsSince(asset.startDate);
    return Math.round(Number(asset.amount) * Math.pow(1 + Number(asset.rate) / 100 / 4, 4 * years));
  }
  if (asset.category === "PF / EPF" && Number(asset.amount) > 0) {
    const r = Number(asset.rate || 8.25) / 100;
    const years = asset.startDate ? calcYearsSince(asset.startDate) : 0;
    const baseGrown = Number(asset.amount) * Math.pow(1 + r, years);
    const monthly = Number(asset.monthlyContrib || 0);
    if (monthly > 0 && years > 0) {
      const months = Math.floor(years * 12);
      const mr = r / 12;
      const sipVal = monthly * ((Math.pow(1 + mr, months) - 1) / mr);
      return Math.round(baseGrown + sipVal);
    }
    return Math.round(baseGrown);
  }
  if (asset.category === "Land / Property") {
    const areaVal = Number(asset.area || 0) * Number(asset.localRate || 0);
    if (areaVal > 0) return Math.round(areaVal);
    if (Number(asset.estimatedValue) > 0) return Math.round(Number(asset.estimatedValue));
  }
  return Math.round(Number(asset.amount || 0));
};

const calcLandCagr = (asset, currentVal) => {
  const cost = Number(asset.amount || 0);
  const buyYear = Number(asset.purchaseYear || 0);
  const currentYear = new Date().getFullYear();
  const yrs = currentYear - buyYear;
  if (cost <= 0 || buyYear <= 1900 || yrs <= 0 || currentVal <= 0) return null;
  return (Math.pow(currentVal / cost, 1 / yrs) - 1) * 100;
};

const extractRows = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.rows)) return data.rows;
  return [];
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
    term: "Tax Optimizer & CAS X-Ray",
    desc: "In AI Lab, estimate LTCG/STCG tax liability, flag loss-harvesting candidates, and scan CAMS/KFintech CAS PDFs for overlap.",
  },
  {
    term: "Real-Time Gold / FD / PF / Land",
    desc: "Gold fetches daily rates (with optional local rate override). FD compounds quarterly; PF compounds annually (default 8.25%) with optional monthly SIP; Land computes CAGR%.",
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

  // Walkthrough / Tour state
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  const [audit, setAudit] = useState(null);
  const [shortlist, setShortlist] = useState([]);
  const [indiaList, setIndiaList] = useState([]);
  const [usList, setUsList] = useState([]);
  const [loadingTab, setLoadingTab] = useState({});
  const [tabError, setTabError] = useState({});
  const [loadedTabs, setLoadedTabs] = useState({});
  const [uploading, setUploading] = useState(false);

  const [selectedSector, setSelectedSector] = useState(null);
  const [selectedGrade, setSelectedGrade] = useState(null);

  const [goldRates, setGoldRates] = useState(DEFAULT_GOLD_RATES);
  const [goldSource, setGoldSource] = useState("default");
  const [profileFilter, setProfileFilter] = useState("All");

  const [manualAssets, setManualAssets] = useState([]);
  const [fetchingPrice, setFetchingPrice] = useState(false);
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
    monthlyContrib: "",
    purchaseYear: "",
    estimatedValue: "",
    area: "",
    areaUnit: "cents",
    localRate: "",
    request: "",
  });

  const [eqShock, setEqShock] = useState(0);
  const [goldShock, setGoldShock] = useState(0);
  const [cashToEq, setCashToEq] = useState(0);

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

  // Auto-launch walkthrough for first-time users (and guest demo)
  useEffect(() => {
    if (!user || showSplash) return;
    const tourKey = user.isGuest ? "fl-tour-done-guest" : `fl-tour-done-${user.uid}`;
    if (!localStorage.getItem(tourKey)) {
      setTourStep(0);
      setPage(TOUR_STEPS[0].page);
      setTourOpen(true);
    }
  }, [user, showSplash]);

  const startTour = () => {
    setShowGuide(false);
    setTourStep(0);
    setPage(TOUR_STEPS[0].page);
    setTourOpen(true);
  };

  const closeTour = () => {
    if (user) {
      const tourKey = user.isGuest ? "fl-tour-done-guest" : `fl-tour-done-${user.uid}`;
      localStorage.setItem(tourKey, "1");
    }
    setTourOpen(false);
  };

  const goToTourStep = (nextIdx) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    setTourStep(clamped);
    setPage(TOUR_STEPS[clamped].page);
  };

  // Fetch live daily Gold rates
  useEffect(() => {
    if (!user) return;
    fetch(`${API_BASE}/gold-rate`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data["24K"] && data["22K"]) {
          setGoldRates({ "24K": data["24K"], "22K": data["22K"], "18K": data["18K"] });
          setGoldSource(data.source || "live");
        }
      })
      .catch(() => {});
  }, [user]);

  // Firestore real-time Wealth sync
  useEffect(() => {
    if (!user) return;
    if (user.isGuest) {
      try {
        const saved = JSON.parse(localStorage.getItem("fl-guest-wealth") || "[]");
        setManualAssets(Array.isArray(saved) ? saved : []);
      } catch {
        setManualAssets([]);
      }
      return;
    }
    if (!user.uid) return;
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

  const fetchManualStockPrice = async () => {
    const sym = newAsset.symbol.trim().toUpperCase();
    if (!sym) return;
    setFetchingPrice(true);
    try {
      const res = await fetch(`${API_BASE}/price/${encodeURIComponent(sym)}`);
      if (!res.ok) throw new Error(`No live price found for ${sym}`);
      const data = await res.json();
      setNewAsset((prev) => ({
        ...prev,
        symbol: data.symbol || sym,
        name: prev.name || data.symbol || sym,
        livePrice: String(data.price),
      }));
    } catch (err) {
      alert(err.message);
    } finally {
      setFetchingPrice(false);
    }
  };

  // Guest timer — PAUSES automatically while the walkthrough (tourOpen) is active
  useEffect(() => {
    if (!isGuest) {
      setGuestSecondsLeft(null);
      return;
    }
    const id = setInterval(() => {
      if (tourOpen) {
        // Push expiration forward by 1 second so timer stays frozen during walkthrough
        const currentExp = Number(localStorage.getItem("fl-guest-expires") || Date.now() + 120000);
        localStorage.setItem("fl-guest-expires", String(currentExp + 1000));
        return;
      }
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
    }, 1000);

    // Initialize display immediately
    const exp = Number(localStorage.getItem("fl-guest-expires") || 0);
    if (exp > 0) setGuestSecondsLeft(Math.max(0, Math.ceil((exp - Date.now()) / 1000)));

    return () => clearInterval(id);
  }, [isGuest, tourOpen]);

  // Resilient tab loader for Shortlist, Core Picks, US Watchlist
  const fetchTabData = async (tabKey, endpoint, setter) => {
    setLoadingTab((prev) => ({ ...prev, [tabKey]: true }));
    setTabError((prev) => ({ ...prev, [tabKey]: "" }));
    try {
      const res = await fetch(`${API_BASE}${endpoint}`);
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const json = await res.json();
      const rows = extractRows(json);
      setter(rows);
      setLoadedTabs((prev) => ({ ...prev, [tabKey]: true }));
    } catch (err) {
      setTabError((prev) => ({ ...prev, [tabKey]: "Could not load data yet. Render may be waking up—click Retry." }));
    } finally {
      setLoadingTab((prev) => ({ ...prev, [tabKey]: false }));
    }
  };

  useEffect(() => {
    if (!user) return;
    if (page === "shortlist" && !loadedTabs.shortlist && !loadingTab.shortlist) {
      fetchTabData("shortlist", "/shortlist", setShortlist);
    }
    if (page === "india" && !loadedTabs.india && !loadingTab.india) {
      fetchTabData("india", "/screener/IN", setIndiaList);
    }
    if (page === "us" && !loadedTabs.us && !loadingTab.us) {
      fetchTabData("us", "/screener/US", setUsList);
    }
  }, [page, user, loadedTabs]);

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

  const filteredWealthAssets = useMemo(() => {
    if (profileFilter === "All") return manualAssets;
    return manualAssets.filter((a) => (a.profile || "Self") === profileFilter);
  }, [manualAssets, profileFilter]);

  const wealthMetrics = useMemo(() => {
    let invested = 0;
    let current = 0;
    const catMap = {};

    if (audit?.totalValue && (profileFilter === "All" || profileFilter === "Self")) {
      catMap["Broker Stocks"] = (catMap["Broker Stocks"] || 0) + Number(audit.totalValue || 0);
    }

    filteredWealthAssets.forEach((a) => {
      const inv = Number(a.amount || 0);
      const cur = calcCurrentValue(a, goldRates);
      invested += inv;
      current += cur;
      catMap[a.category] = (catMap[a.category] || 0) + cur;
    });

    const brokerVal = profileFilter === "All" || profileFilter === "Self" ? Number(audit?.totalValue || 0) : 0;

    return {
      invested,
      current,
      profit: current - invested,
      profitPct: invested > 0 ? ((current - invested) / invested) * 100 : 0,
      netWorth: current + brokerVal,
      byCategory: Object.entries(catMap).map(([name, value]) => ({ name, value })),
    };
  }, [filteredWealthAssets, audit, profileFilter, goldRates]);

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

    if (pct(cash) > 15) actions.push(`Deploy part of your idle Cash (${pct(cash)}%) gradually into index funds or core compounders.`);
    if (gold === 0 && total > 0) actions.push(`Consider adding 5–10% Gold as a hedge against INR depreciation and equity volatility.`);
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
    const isStock = newAsset.category === "Stock";
    const derivedStockAmt =
      isStock && Number(newAsset.qty) > 0 && Number(newAsset.avgPrice) > 0
        ? Number(newAsset.qty) * Number(newAsset.avgPrice)
        : 0;
    const amt = Number(newAsset.amount || derivedStockAmt);
    const label = newAsset.name.trim() || (isStock ? newAsset.symbol.trim().toUpperCase() : "");
    if (!label || !amt || amt <= 0) return;

    const entry = {
      id: Date.now(),
      profile: newAsset.profile || "Self",
      category: newAsset.category,
      name: label,
      amount: amt,
      grams: newAsset.category === "Gold" ? Number(newAsset.grams || 0) : null,
      purity: newAsset.category === "Gold" ? newAsset.purity : null,
      customRate: newAsset.category === "Gold" && Number(newAsset.customRate) > 0 ? Number(newAsset.customRate) : null,
      symbol: isStock ? newAsset.symbol.trim().toUpperCase() : null,
      qty: isStock ? Number(newAsset.qty || 0) : null,
      avgPrice: isStock ? Number(newAsset.avgPrice || 0) : null,
      livePrice: isStock ? Number(newAsset.livePrice || 0) : null,
      rate: newAsset.category === "FD" || newAsset.category === "PF / EPF" ? Number(newAsset.rate || 8.25) : null,
      startDate: newAsset.category === "FD" || newAsset.category === "PF / EPF" ? newAsset.startDate : null,
      maturityDate: newAsset.category === "FD" ? newAsset.maturityDate : null,
      monthlyContrib: newAsset.category === "PF / EPF" ? Number(newAsset.monthlyContrib || 0) : null,
      purchaseYear: newAsset.category === "Land / Property" ? Number(newAsset.purchaseYear || 0) : null,
      estimatedValue: newAsset.category === "Land / Property" ? Number(newAsset.estimatedValue || amt) : null,
      area: newAsset.category === "Land / Property" ? Number(newAsset.area || 0) : null,
      areaUnit: newAsset.category === "Land / Property" ? newAsset.areaUnit : null,
      localRate: newAsset.category === "Land / Property" ? Number(newAsset.localRate || 0) : null,
      request: newAsset.request.trim(),
    };

    saveWealthToCloud([entry, ...manualAssets]);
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
      monthlyContrib: "",
      purchaseYear: "",
      estimatedValue: "",
      area: "",
      localRate: "",
      request: "",
    }));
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
    setTourOpen(false);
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
            localStorage.removeItem("fl-tour-done-guest");
            setGuestFcList([]);
            setUser({ uid: "guest", name: "Guest Preview", isGuest: true });
          }}
        />
      </>
    );
  }

  const currentTour = TOUR_STEPS[tourStep];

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
              <div
                title={tourOpen ? "Timer paused during walkthrough" : "Guest preview time remaining"}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full fl-pill-bar text-[11px] font-semibold tabular-nums"
                style={{ color: tourOpen ? "#10b981" : guestSecondsLeft <= 30 ? "var(--accent)" : "var(--ink)" }}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${tourOpen ? "" : "animate-pulse"}`} style={{ background: tourOpen ? "#10b981" : guestSecondsLeft <= 30 ? "var(--accent)" : "#10b981" }} />
                {String(Math.floor(guestSecondsLeft / 60)).padStart(2, "0")}:{String(guestSecondsLeft % 60).padStart(2, "0")}
                {tourOpen && <span className="text-[9px] ml-0.5 uppercase">Paused</span>}
              </div>
            )}

            <button onClick={() => setShowGuide(true)} title="Guide" className="fl-tab-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full fl-pill-bar text-xs font-medium" style={{ color: "var(--ink)" }}>
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <button onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))} aria-label="Toggle theme" className="fl-tab-btn w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center" style={{ color: "var(--ink)" }}>
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            <label className="fl-tab-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium cursor-pointer whitespace-nowrap" style={{ color: "var(--ink)" }}>
              <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">{uploading ? "Loading..." : audit ? `${audit.count} Holdings` : "Upload .xlsx"}</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>

            <button onClick={handleLogout} title={`Sign out (${user.name})`} className="fl-tab-btn w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center" style={{ color: "var(--ink-muted)" }}>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-24">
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
          {/* AI LAB */}
          {page === "ailab" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <div>
                  <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight flex items-center gap-2.5">
                    AI Lab <Sparkles className="w-6 h-6" style={{ color: "var(--accent)" }} />
                  </h1>
                  <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--ink-muted)" }}>
                    Stress-test your real portfolio, optimize taxes, scan CAS overlap, and print an executive memo.
                  </p>
                </div>
                <button onClick={() => window.print()} className="print:hidden inline-flex items-center gap-2 px-4 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90">
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF Memo
                </button>
              </div>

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
                      <input type="range" min="0" max={Math.max(50000, unifiedBuckets.cash)} step="5000" value={cashToEq} onChange={(e) => setCashToEq(Number(e.target.value))} className="w-full accent-[#F95738]" />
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

              <div className="fl-card rounded-3xl p-6 sm:p-8" style={{ borderLeft: "4px solid var(--accent)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: "var(--accent)" }}>Phase 2 · Executive Audit Memo</div>
                    <h2 className="text-xl font-semibold mt-0.5">Portfolio Roast — {user.name}</h2>
                  </div>
                  <span className="text-xs" style={{ color: "var(--ink-muted)" }}>Generated {roastMemo.date}</span>
                </div>
                <div className="grid md:grid-cols-3 gap-5 text-xs sm:text-sm">
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2" style={{ color: "#10b981" }}>Strengths</h4>
                    <ul className="space-y-1.5" style={{ color: "var(--ink-secondary)" }}>{roastMemo.strengths.map((s, i) => <li key={i}>• {s}</li>)}</ul>
                  </div>
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2" style={{ color: "var(--accent)" }}>Risks & Leaks</h4>
                    <ul className="space-y-1.5" style={{ color: "var(--ink-secondary)" }}>{roastMemo.risks.map((r, i) => <li key={i}>• {r}</li>)}</ul>
                  </div>
                  <div className="p-4 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                    <h4 className="font-semibold mb-2">Suggested Next Moves</h4>
                    <ul className="space-y-1.5" style={{ color: "var(--ink-secondary)" }}>{roastMemo.actions.map((a, i) => <li key={i}>• {a}</li>)}</ul>
                  </div>
                </div>
              </div>

              <div className="print:hidden">
                <TaxAndCasLab holdings={audit?.holdings || []} />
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
                    to track Gold, Stocks, FD, PF, Cash & Land in real time.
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
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Wealth Tracker</h1>
                <div className="inline-flex items-center gap-1 p-1 rounded-full fl-pill-bar">
                  <Users className="w-3.5 h-3.5 ml-2 mr-1" style={{ color: "var(--accent)" }} />
                  {["All", ...FAMILY_PROFILES].map((p) => (
                    <button key={p} onClick={() => setProfileFilter(p)} className={`fl-tab-btn px-3 py-1 rounded-full text-xs font-medium ${profileFilter === p ? "fl-pill-active" : ""}`}>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs sm:text-sm mb-6" style={{ color: "var(--ink-muted)" }}>
                Real-time Firestore sync · Live Gold rates ({goldSource === "live" ? "Live" : "Ref"}): 24K ₹{goldRates["24K"].toLocaleString("en-IN")}/g · 22K ₹{goldRates["22K"].toLocaleString("en-IN")}/g · 18K ₹{goldRates["18K"].toLocaleString("en-IN")}/g
              </p>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                <KpiCard label="Current Wealth" value={`₹${wealthMetrics.current.toLocaleString("en-IN")}`} accent />
                <KpiCard label="Total Invested" value={`₹${wealthMetrics.invested.toLocaleString("en-IN")}`} />
                <KpiCard
                  label="Est. Profit"
                  value={`${wealthMetrics.profit >= 0 ? "+" : ""}₹${wealthMetrics.profit.toLocaleString("en-IN")} (${wealthMetrics.profitPct.toFixed(1)}%)`}
                  color={wealthMetrics.profit >= 0 ? "#10b981" : "var(--accent)"}
                />
                <KpiCard label="Total Net Worth" value={`₹${wealthMetrics.netWorth.toLocaleString("en-IN")}`} />
              </div>

              <form onSubmit={handleAddManualAsset} className="fl-card rounded-3xl p-5 sm:p-6 mb-6">
                <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                  <Plus className="w-4 h-4" style={{ color: "var(--accent)" }} /> Add {newAsset.category}
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <CustomSelect
                    value={newAsset.profile}
                    onChange={(val) => setNewAsset({ ...newAsset, profile: val })}
                    options={FAMILY_PROFILES}
                  />

                  <CustomSelect
                    value={newAsset.category}
                    onChange={(val) => setNewAsset({ ...newAsset, category: val })}
                    options={ASSET_CATEGORIES}
                  />

                  <input
                    value={newAsset.name}
                    onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })}
                    placeholder={
                      newAsset.category === "Gold" ? "e.g., Gold Coin / Chain"
                        : newAsset.category === "FD" ? "e.g., SBI FD"
                        : newAsset.category === "Cash / Savings" ? "e.g., HDFC Savings"
                        : newAsset.category === "Land / Property" ? "e.g., Tirunelveli Plot"
                        : newAsset.category === "Stock" ? "Company Name (optional)"
                        : "Name / Label"
                    }
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)" }}
                  />

                  <input
                    type="number"
                    min="1"
                    value={newAsset.amount}
                    onChange={(e) => setNewAsset({ ...newAsset, amount: e.target.value })}
                    placeholder={newAsset.category === "Land / Property" ? "Purchase Cost (₹)" : newAsset.category === "FD" ? "Principal (₹)" : newAsset.category === "PF / EPF" ? "Current / Opening Balance (₹)" : "Amount invested (₹)"}
                    className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none"
                    style={{ color: "var(--ink)" }}
                  />

                  {newAsset.category === "Gold" && (
                    <>
                      <input type="number" step="0.01" min="0.1" value={newAsset.grams} onChange={(e) => setNewAsset({ ...newAsset, grams: e.target.value })} placeholder="Weight (grams)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <CustomSelect
                        value={newAsset.purity}
                        onChange={(val) => setNewAsset({ ...newAsset, purity: val })}
                        options={[
                          { value: "22K", label: `22K (₹${goldRates["22K"]}/g)` },
                          { value: "24K", label: `24K (₹${goldRates["24K"]}/g)` },
                          { value: "18K", label: `18K (₹${goldRates["18K"]}/g)` },
                        ]}
                      />
                      <input type="number" min="1" value={newAsset.customRate} onChange={(e) => setNewAsset({ ...newAsset, customRate: e.target.value })} placeholder="Override rate ₹/g (optional)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "Stock" && (
                    <>
                      <div className="flex gap-2">
                        <input value={newAsset.symbol} onChange={(e) => setNewAsset({ ...newAsset, symbol: e.target.value.toUpperCase() })} placeholder="NSE Symbol (e.g. BEL)" className="w-full px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                        <button type="button" onClick={fetchManualStockPrice} disabled={fetchingPrice} title="Fetch live price" className="px-3 rounded-2xl fl-pill-active text-xs font-semibold inline-flex items-center gap-1">
                          <RefreshCw className={`w-3.5 h-3.5 ${fetchingPrice ? "animate-spin" : ""}`} />
                        </button>
                      </div>
                      <input type="number" step="0.01" min="0.01" value={newAsset.qty} onChange={(e) => setNewAsset({ ...newAsset, qty: e.target.value })} placeholder="Qty" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="number" step="0.01" min="0.01" value={newAsset.avgPrice} onChange={(e) => setNewAsset({ ...newAsset, avgPrice: e.target.value })} placeholder="Avg Buy Price (₹)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="number" step="0.01" min="0.01" value={newAsset.livePrice} onChange={(e) => setNewAsset({ ...newAsset, livePrice: e.target.value })} placeholder="Live Price (auto)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "FD" && (
                    <>
                      <input type="number" step="0.05" value={newAsset.rate} onChange={(e) => setNewAsset({ ...newAsset, rate: e.target.value })} placeholder="Interest rate (% p.a.)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.startDate} onChange={(e) => setNewAsset({ ...newAsset, startDate: e.target.value })} title="Start Date" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.maturityDate} onChange={(e) => setNewAsset({ ...newAsset, maturityDate: e.target.value })} title="Maturity Date (optional)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "PF / EPF" && (
                    <>
                      <input type="number" step="0.05" value={newAsset.rate} onChange={(e) => setNewAsset({ ...newAsset, rate: e.target.value })} placeholder="Rate % (default 8.25%)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="date" value={newAsset.startDate} onChange={(e) => setNewAsset({ ...newAsset, startDate: e.target.value })} title="Start Date" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="number" min="0" value={newAsset.monthlyContrib} onChange={(e) => setNewAsset({ ...newAsset, monthlyContrib: e.target.value })} placeholder="Monthly contrib. ₹ (optional)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  {newAsset.category === "Land / Property" && (
                    <>
                      <input type="number" min="1950" max="2026" value={newAsset.purchaseYear} onChange={(e) => setNewAsset({ ...newAsset, purchaseYear: e.target.value })} placeholder="Purchase Year (e.g. 2020)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="number" min="1" value={newAsset.estimatedValue} onChange={(e) => setNewAsset({ ...newAsset, estimatedValue: e.target.value })} placeholder="Est. current value (₹)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="number" step="0.01" min="0" value={newAsset.area} onChange={(e) => setNewAsset({ ...newAsset, area: e.target.value })} placeholder="Area (cents / sq.ft, opt.)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                      <input type="number" min="0" value={newAsset.localRate} onChange={(e) => setNewAsset({ ...newAsset, localRate: e.target.value })} placeholder="Local rate / unit (opt.)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                    </>
                  )}

                  <input value={newAsset.request} onChange={(e) => setNewAsset({ ...newAsset, request: e.target.value })} placeholder="Note (optional)" className="px-3.5 py-2.5 rounded-2xl fl-pill-bar text-sm focus:outline-none" style={{ color: "var(--ink)" }} />
                </div>

                {newAsset.category === "Gold" && Number(newAsset.grams) > 0 && Number(newAsset.amount) > 0 && (
                  <div className="mt-3 text-xs" style={{ color: "var(--ink-secondary)" }}>
                    Estimated live value: <strong>₹{calcCurrentValue(newAsset, goldRates).toLocaleString("en-IN")}</strong>{" "}
                    (Est. P&L: <strong style={{ color: calcCurrentValue(newAsset, goldRates) - Number(newAsset.amount) >= 0 ? "#10b981" : "var(--accent)" }}>₹{(calcCurrentValue(newAsset, goldRates) - Number(newAsset.amount)).toLocaleString("en-IN")}</strong>)
                  </div>
                )}

                <div className="mt-4 flex justify-end">
                  <button type="submit" className="px-5 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90">Save Investment</button>
                </div>
              </form>

              <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
                <div className="fl-card rounded-3xl p-5 sm:p-6">
                  <h3 className="text-sm font-semibold mb-4">Unified Net Worth Allocation</h3>
                  {wealthMetrics.byCategory.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>Upload holdings or add an entry above to see your mix.</p>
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
                  <h3 className="text-sm font-semibold mb-4">
                    Your Real-Time Entries ({filteredWealthAssets.length}){profileFilter !== "All" ? ` · ${profileFilter}` : ""}
                  </h3>
                  {filteredWealthAssets.length === 0 ? (
                    <p className="text-xs py-12 text-center" style={{ color: "var(--ink-muted)" }}>No investments added yet.</p>
                  ) : (
                    <table className="w-full text-xs sm:text-sm min-w-[540px]">
                      <thead>
                        <tr className="text-[11px] uppercase tracking-wider text-left" style={{ color: "var(--ink-muted)", borderBottom: "1px solid var(--border)" }}>
                          <th className="pb-2.5 font-medium">Type</th>
                          <th className="pb-2.5 font-medium">Name</th>
                          <th className="pb-2.5 text-right font-medium">Invested</th>
                          <th className="pb-2.5 text-right font-medium">Current</th>
                          <th className="pb-2.5 text-right font-medium">Profit / Loss</th>
                          <th className="pb-2.5 text-right font-medium" />
                        </tr>
                      </thead>
                      <tbody>
                        {filteredWealthAssets.map((item) => {
                          const inv = Number(item.amount || 0);
                          const cur = calcCurrentValue(item, goldRates);
                          const prof = cur - inv;
                          const pct = inv > 0 ? (prof / inv) * 100 : 0;
                          const cagr = item.category === "Land / Property" ? calcLandCagr(item, cur) : null;
                          return (
                            <tr key={item.id} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td className="py-3 text-xs font-medium" style={{ color: "var(--accent)" }}>
                                {item.category}
                                <div className="text-[10px]" style={{ color: "var(--ink-muted)" }}>{item.profile || "Self"}</div>
                              </td>
                              <td className="py-3 font-semibold">
                                {item.name}
                                {item.grams ? <span className="ml-1 text-[11px]" style={{ color: "var(--ink-muted)" }}>({item.grams}g {item.purity})</span> : null}
                                {item.category === "Stock" && item.qty ? <span className="ml-1 text-[11px]" style={{ color: "var(--ink-muted)" }}>({item.qty} qty)</span> : null}
                                {cagr !== null ? <span className="ml-1 text-[11px]" style={{ color: "#10b981" }}>({cagr.toFixed(1)}% CAGR)</span> : null}
                              </td>
                              <td className="py-3 text-right" style={{ color: "var(--ink-muted)" }}>₹{inv.toLocaleString("en-IN")}</td>
                              <td className="py-3 text-right font-semibold">₹{cur.toLocaleString("en-IN")}</td>
                              <td className="py-3 text-right font-semibold" style={{ color: prof >= 0 ? "#10b981" : "var(--accent)" }}>
                                {prof >= 0 ? "+" : ""}₹{prof.toLocaleString("en-IN")} ({pct.toFixed(1)}%)
                              </td>
                              <td className="py-3 text-right">
                                <button onClick={() => handleDeleteManualAsset(item.id)} aria-label="Delete" className="p-1.5 rounded-full hover:opacity-70" style={{ color: "var(--ink-muted)" }}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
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
              <div className="flex items-center justify-between mb-6">
                <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">Ranked Shortlist</h1>
                <button
                  onClick={() => fetchTabData("shortlist", "/shortlist", setShortlist)}
                  className="fl-tab-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingTab.shortlist ? "animate-spin" : ""}`} /> Refresh
                </button>
              </div>
              <div className="fl-card rounded-3xl overflow-x-auto">
                {loadingTab.shortlist && shortlist.length === 0 ? (
                  <p className="p-12 text-center text-sm" style={{ color: "var(--ink-muted)" }}>Loading shortlist from Render...</p>
                ) : tabError.shortlist && shortlist.length === 0 ? (
                  <p className="p-12 text-center text-sm" style={{ color: "var(--accent)" }}>{tabError.shortlist}</p>
                ) : shortlist.length === 0 ? (
                  <p className="p-12 text-center text-sm" style={{ color: "var(--ink-muted)" }}>No shortlist rows returned yet. Click Refresh after the backend wakes up.</p>
                ) : (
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
                )}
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
            <ScreenerView
              title={page === "india" ? "Core Picks Screener" : "US Watchlist"}
              rows={page === "india" ? indiaList : usList}
              loading={loadingTab[page]}
              error={tabError[page]}
              onRetry={() => fetchTabData(page, page === "india" ? "/screener/IN" : "/screener/US", page === "india" ? setIndiaList : setUsList)}
              market={page === "india" ? "IN" : "US"}
              onForecast={jumpToForecast}
            />
          )}
        </div>
      </main>

      {/* INTERACTIVE WALKTHROUGH OVERLAY */}
      {tourOpen && currentTour && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-[400px] z-[110] print:hidden">
          <div className="fl-card rounded-3xl p-5 shadow-2xl border" style={{ background: "var(--surface-solid)", borderColor: "color-mix(in srgb, var(--accent) 45%, var(--border))" }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full" style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}>
                {currentTour.badge}
              </span>
              <button onClick={closeTour} className="text-xs font-medium hover:underline" style={{ color: "var(--ink-muted)" }}>
                Skip tour
              </button>
            </div>
            <h3 className="text-base font-semibold mb-1.5" style={{ color: "var(--ink)" }}>{currentTour.title}</h3>
            <p className="text-xs leading-relaxed mb-4" style={{ color: "var(--ink-secondary)" }}>{currentTour.description}</p>

            {/* Progress dots */}
            <div className="flex items-center gap-1.5 mb-4">
              {TOUR_STEPS.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => goToTourStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className="h-1.5 rounded-full transition-all duration-200"
                  style={{
                    width: idx === tourStep ? 20 : 6,
                    background: idx === tourStep ? "var(--accent)" : "var(--border)",
                  }}
                />
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                onClick={() => goToTourStep(tourStep - 1)}
                disabled={tourStep === 0}
                className="fl-tab-btn inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
              {tourStep < TOUR_STEPS.length - 1 ? (
                <button
                  onClick={() => goToTourStep(tourStep + 1)}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90"
                >
                  Next <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  onClick={closeTour}
                  className="px-4 py-1.5 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90"
                >
                  Finish Tour
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* GUIDE DRAWER */}
      {showGuide && (
        <div className="fixed inset-0 z-[100] flex justify-end print:hidden">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowGuide(false)} />
          <div className="relative w-full max-w-md h-full p-6 overflow-y-auto fl-card border-l" style={{ background: "var(--surface-solid)" }}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold">Fin-Logics Guide</h2>
              <button onClick={() => setShowGuide(false)} className="fl-tab-btn w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>

            <button
              onClick={startTour}
              className="w-full mb-5 py-2.5 px-4 rounded-2xl fl-pill-active text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90"
            >
              <Compass className="w-4 h-4" /> Start Interactive Walkthrough
            </button>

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
          <button onClick={onToggleTheme} className="fl-tab-btn w-8 h-8 rounded-full fl-pill-bar inline-flex items-center justify-center">{theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}</button>
        </div>
        {notice && <div className="mb-4 px-3.5 py-2.5 rounded-2xl text-xs" style={{ color: "var(--accent)" }}>{notice}</div>}
        <button onClick={handleGoogle} disabled={loading} className="fl-tab-btn w-full mb-4 py-2.5 rounded-full fl-pill-bar text-sm font-medium">Continue with Google</button>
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

function ScreenerView({ title, rows, loading, error, onRetry, market, onForecast }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight">{title}</h1>
        <button onClick={onRetry} className="fl-tab-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full fl-pill-bar text-xs font-medium">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      <div className="fl-card rounded-3xl overflow-x-auto">
        {loading && rows.length === 0 ? (
          <p className="p-12 text-center text-sm" style={{ color: "var(--ink-muted)" }}>Loading screener data from Render...</p>
        ) : error && rows.length === 0 ? (
          <p className="p-12 text-center text-sm" style={{ color: "var(--accent)" }}>{error}</p>
        ) : rows.length === 0 ? (
          <p className="p-12 text-center text-sm" style={{ color: "var(--ink-muted)" }}>No rows returned yet. Click Refresh after the backend wakes up.</p>
        ) : (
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
        )}
      </div>
    </div>
  );
}