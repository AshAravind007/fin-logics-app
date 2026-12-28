import io
import math
import tempfile
import traceback
from pathlib import Path
from typing import List, Optional

import numpy as np
import pandas as pd
import yfinance as yf
from cachetools import TTLCache
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

app = FastAPI(title="Fin-Logics+ API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent

gold_cache = TTLCache(maxsize=4, ttl=3600)
price_cache = TTLCache(maxsize=256, ttl=600)
forecast_cache = TTLCache(maxsize=128, ttl=600)

FALLBACK_GOLD_RATES = {"24K": 12726, "22K": 11665, "18K": 9545}


def _flatten_yf(df: pd.DataFrame) -> pd.DataFrame:
    """Flatten MultiIndex columns returned by newer yfinance versions."""
    if df is None or df.empty:
        return df
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = [c[0] for c in df.columns]
    return df


def _safe_float(val, default=0.0) -> float:
    try:
        if isinstance(val, pd.Series):
            val = val.iloc[-1]
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return default
        return f
    except Exception:
        return default


def _safe_clean_value(v):
    if v is None:
        return None
    if isinstance(v, (float, np.floating)):
        if math.isnan(v) or math.isinf(v):
            return None
        return float(v)
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.bool_,)):
        return bool(v)
    return v


def _load_csv_records(filename: str):
    path = BASE_DIR / filename
    if not path.exists():
        return []
    df = None
    for enc in ("utf-8-sig", "utf-8", "latin1"):
        try:
            df = pd.read_csv(path, encoding=enc)
            break
        except Exception:
            continue
    if df is None:
        return []

    df.columns = [str(c).strip() for c in df.columns]
    df = df.replace([np.inf, -np.inf], np.nan)
    records = df.to_dict(orient="records")
    return [{k: _safe_clean_value(v) for k, v in row.items()} for row in records]


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.get("/api/debug")
async def debug_files():
    out = {"base_dir": str(BASE_DIR), "files": {}}
    for fname in ("ranked_shortlist.csv", "paisa_master_data_CLEAN.csv"):
        p = BASE_DIR / fname
        if p.exists():
            try:
                rows = _load_csv_records(fname)
                out["files"][fname] = {
                    "exists": True,
                    "rows": len(rows),
                    "columns": list(rows[0].keys()) if rows else [],
                }
            except Exception as e:
                out["files"][fname] = {"exists": True, "error": str(e)}
        else:
            out["files"][fname] = {"exists": False}
    return out


# --- RANKED SHORTLIST ---
@app.get("/api/shortlist")
async def get_shortlist():
    try:
        return _load_csv_records("ranked_shortlist.csv")
    except Exception as e:
        return JSONResponse(status_code=500, content={"detail": f"Shortlist error: {str(e)}"})


# --- CORE PICKS (IN) & US WATCHLIST (US) ---
@app.get("/api/screener/{market}")
async def get_screener(market: str):
    try:
        m = market.strip().upper()
        rows = _load_csv_records("paisa_master_data_CLEAN.csv")
        if not rows:
            return []

        filtered = []
        for r in rows:
            mkt_val = str(r.get("Market") or r.get("Country") or r.get("Exchange") or "").upper()
            sym_val = str(r.get("Symbol") or r.get("Sym_Clean") or r.get("NSE_Sym") or "").upper()
            if not mkt_val:
                if m == "IN":
                    filtered.append(r)
                elif m == "US" and any(x in sym_val for x in ["NASDAQ", "NYSE", "AMEX"]):
                    filtered.append(r)
            elif m == "IN" and any(x in mkt_val for x in ["IN", "NSE", "BSE", "INDIA"]):
                filtered.append(r)
            elif m == "US" and any(x in mkt_val for x in ["US", "NASDAQ", "NYSE"]):
                filtered.append(r)

        return filtered if filtered else rows
    except Exception as e:
        return JSONResponse(status_code=500, content={"detail": f"Screener error: {str(e)}"})


# --- LIVE DAILY GOLD RATES (INR/GRAM) ---
@app.get("/api/gold-rate")
async def get_live_gold_rate():
    if "rates" in gold_cache:
        return gold_cache["rates"]
    try:
        gold_hist = _flatten_yf(yf.Ticker("GC=F").history(period="5d"))
        inr_hist = _flatten_yf(yf.Ticker("INR=X").history(period="5d"))
        if not gold_hist.empty and not inr_hist.empty:
            usd_per_oz = _safe_float(gold_hist["Close"].iloc[-1])
            usd_inr = _safe_float(inr_hist["Close"].iloc[-1])
            if usd_per_oz > 0 and usd_inr > 0:
                inr_per_gram_24k = round((usd_per_oz * usd_inr) / 31.1034768)
                rates = {
                    "24K": inr_per_gram_24k,
                    "22K": round(inr_per_gram_24k * (22 / 24)),
                    "18K": round(inr_per_gram_24k * (18 / 24)),
                    "source": "live",
                }
                gold_cache["rates"] = rates
                return rates
    except Exception:
        pass
    return {**FALLBACK_GOLD_RATES, "source": "fallback"}


# --- LIVE STOCK PRICE ---
@app.get("/api/price/{symbol}")
async def get_live_stock_price(symbol: str):
    clean = symbol.strip().upper().replace("NSE:", "").replace("BSE:", "")
    ticker = clean if (clean.endswith(".NS") or clean.endswith(".BO")) else f"{clean}.NS"
    if ticker in price_cache:
        return price_cache[ticker]
    try:
        hist = _flatten_yf(yf.Ticker(ticker).history(period="5d"))
        if not hist.empty:
            price = round(_safe_float(hist["Close"].iloc[-1]), 2)
            if price > 0:
                result = {"symbol": clean, "ticker": ticker, "price": price}
                price_cache[ticker] = result
                return result
    except Exception:
        pass
    return JSONResponse(status_code=404, content={"detail": f"Could not fetch live price for {clean}"})


# --- FORECAST LAB ---
@app.get("/api/forecast/{market}/{symbol}")
async def get_forecast(market: str, symbol: str):
    m = market.strip().upper()
    clean = (
        symbol.strip()
        .upper()
        .replace("NSE:", "")
        .replace("BSE:", "")
        .replace("NASDAQ:", "")
        .replace("NYSE:", "")
        .replace("NYSEARCA:", "")
    )
    ticker = clean if (m == "US" or clean.endswith(".NS") or clean.endswith(".BO")) else f"{clean}.NS"
    cache_key = f"{m}:{ticker}"
    if cache_key in forecast_cache:
        return forecast_cache[cache_key]

    try:
        df = _flatten_yf(yf.Ticker(ticker).history(period="1y"))
        if df is None or df.empty or len(df) < 20:
            # Fallback to yfinance.download if Ticker.history returns empty
            df = _flatten_yf(yf.download(ticker, period="1y", progress=False))

        if df is None or df.empty or len(df) < 20:
            return JSONResponse(status_code=404, content={"detail": f"No sufficient price history for {clean} ({ticker})"})

        close = df["Close"].astype(float)
        high = df["High"].astype(float)
        low = df["Low"].astype(float)

        price = round(_safe_float(close.iloc[-1]), 2)
        dma50_s = close.rolling(50).mean()
        dma200_s = close.rolling(200).mean()

        delta = close.diff()
        gain = delta.clip(lower=0).rolling(14).mean()
        loss = (-delta.clip(upper=0)).rolling(14).mean()
        rs = gain / loss.replace(0, np.nan)
        rsi_val = _safe_float((100 - (100 / (1 + rs))).iloc[-1], default=50.0)
        rsi = round(rsi_val, 1)

        high_low = high - low
        high_close = (high - close.shift()).abs()
        low_close = (low - close.shift()).abs()
        tr = pd.concat([high_low, high_close, low_close], axis=1).max(axis=1)
        atr = _safe_float(tr.rolling(14).mean().iloc[-1], default=price * 0.04)
        stop_loss = round(max(0.0, price - 2 * atr), 2)

        d50_last = _safe_float(dma50_s.iloc[-1], default=0.0)
        d200_last = _safe_float(dma200_s.iloc[-1], default=0.0)

        confluence = 50
        if d50_last > 0 and price > d50_last:
            confluence += 20
        if d200_last > 0 and price > d200_last:
            confluence += 15
        if 40 <= rsi <= 68:
            confluence += 15
        elif rsi > 75:
            confluence -= 10
        confluence = max(10, min(98, confluence))

        series = []
        tail = df.tail(120)
        tail_dma50 = dma50_s.tail(120)
        for idx, row in tail.iterrows():
            d50 = _safe_float(tail_dma50.loc[idx], default=0.0)
            date_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
            series.append({
                "date": date_str,
                "close": round(_safe_float(row["Close"]), 2),
                "dma50": round(d50, 2) if d50 > 0 else None,
            })

        result = {
            "ticker": clean,
            "market": m,
            "currency": "$" if m == "US" else "₹",
            "price": price,
            "confluence": confluence,
            "stopLoss": stop_loss,
            "rsi": rsi,
            "series": series,
        }
        forecast_cache[cache_key] = result
        return result
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"detail": f"Forecast error for {clean}: {str(e)}", "trace": traceback.format_exc()[-300:]},
        )


# --- PORTFOLIO AUDIT (.xlsx / .csv) ---
@app.post("/api/audit")
async def audit_portfolio(file: UploadFile = File(...)):
    contents = await file.read()
    fname = (file.filename or "").lower()
    try:
        if fname.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(contents))
        else:
            df = pd.read_excel(io.BytesIO(contents))
    except Exception as e:
        return JSONResponse(status_code=400, content={"detail": f"Could not read file: {str(e)}"})

    df.columns = [str(c).strip() for c in df.columns]
    cols_lower = {c.lower(): c for c in df.columns}

    def find_col(candidates):
        for cand in candidates:
            for k, orig in cols_lower.items():
                if cand in k:
                    return orig
        return None

    sym_col = find_col(["symbol", "stock", "scrip", "instrument", "ticker", "name"])
    qty_col = find_col(["qty", "quantity", "units", "shares"])
    avg_col = find_col(["avg", "buy price", "purchase price", "cost price"])
    inv_col = find_col(["invested", "buy value", "cost value"])
    cur_col = find_col(["current", "present value", "market value", "cur. val", "ltp"])
    sec_col = find_col(["sector", "industry"])

    if not sym_col:
        return JSONResponse(status_code=400, content={"detail": "Missing Symbol/Stock column."})

    holdings = []
    sector_map = {}
    total_invested = 0.0
    total_value = 0.0

    for _, row in df.iterrows():
        raw_sym = str(row.get(sym_col, "")).strip()
        if not raw_sym or raw_sym.lower() in ("nan", "none", "total"):
            continue
        sym_clean = raw_sym.replace("NSE:", "").replace("BSE:", "").replace("-EQ", "").strip().upper()
        qty = _safe_float(row.get(qty_col)) if qty_col else 0.0
        avg = _safe_float(row.get(avg_col)) if avg_col else 0.0

        inv = _safe_float(row.get(inv_col)) if inv_col and pd.notnull(row.get(inv_col)) else (qty * avg)
        cur = _safe_float(row.get(cur_col)) if cur_col and pd.notnull(row.get(cur_col)) else inv
        if cur_col and "ltp" in cur_col.lower() and qty > 0:
            cur = cur * qty

        profit = cur - inv
        profit_pct = round((profit / inv) * 100, 2) if inv > 0 else 0.0
        sector = str(row[sec_col]).strip() if sec_col and pd.notnull(row.get(sec_col)) else "Equity"
        grade = "A_Green" if profit_pct >= 20 else "B_Blue" if profit_pct >= 5 else "C_Yellow" if profit_pct >= -10 else "D_Red"

        total_invested += inv
        total_value += cur
        sector_map[sector] = sector_map.get(sector, 0.0) + cur

        holdings.append({
            "Sym_Clean": sym_clean,
            "Symbol": sym_clean,
            "Sector": sector,
            "Grade": grade,
            "Qty": qty,
            "Invested_Value": round(inv, 2),
            "Current_Value": round(cur, 2),
            "Profit": round(profit, 2),
            "Profit_Pct": profit_pct,
        })

    total_profit = total_value - total_invested
    total_profit_pct = round((total_profit / total_invested) * 100, 2) if total_invested > 0 else 0.0
    d_red = sum(1 for h in holdings if h["Grade"] == "D_Red")

    return {
        "count": len(holdings),
        "totalInvested": round(total_invested, 2),
        "totalValue": round(total_value, 2),
        "totalProfit": round(total_profit, 2),
        "totalProfitPct": total_profit_pct,
        "dRed": d_red,
        "sectorExposure": [{"Sector": k, "Current_Value": round(v, 2)} for k, v in sector_map.items()],
        "holdings": holdings,
    }


# --- PHASE 3: TAX-LOSS HARVESTING & LTCG/STCG OPTIMIZER ---
class HoldingTaxItem(BaseModel):
    symbol: str
    invested_value: float
    current_value: float
    holding_days: Optional[int] = 400


class TaxOptimizerRequest(BaseModel):
    holdings: List[HoldingTaxItem]
    realized_ltcg_ytd: float = 0.0
    realized_stcg_ytd: float = 0.0


@app.post("/api/ai/tax-optimizer")
async def tax_optimizer(payload: TaxOptimizerRequest):
    LTCG_EXEMPTION = 125000.0
    LTCG_RATE = 0.125
    STCG_RATE = 0.20

    ltcg_unrealized = 0.0
    stcg_unrealized = 0.0
    harvest_candidates = []
    ltcg_harvest_candidates = []

    for h in payload.holdings:
        pnl = h.current_value - h.invested_value
        is_ltcg = (h.holding_days or 0) > 365
        if is_ltcg:
            if pnl >= 0:
                ltcg_unrealized += pnl
                ltcg_harvest_candidates.append({
                    "symbol": h.symbol,
                    "gain": round(pnl, 2),
                    "holding_days": h.holding_days,
                    "action": "Tax-gain harvest (sell & rebuy)" if pnl > 0 else "Hold",
                })
            else:
                harvest_candidates.append({
                    "symbol": h.symbol,
                    "loss": round(pnl, 2),
                    "type": "LTCL",
                    "tax_saving_est": round(abs(pnl) * LTCG_RATE, 2),
                })
        else:
            if pnl >= 0:
                stcg_unrealized += pnl
            else:
                harvest_candidates.append({
                    "symbol": h.symbol,
                    "loss": round(pnl, 2),
                    "type": "STCL",
                    "tax_saving_est": round(abs(pnl) * STCG_RATE, 2),
                })

    remaining_exemption = max(0.0, LTCG_EXEMPTION - payload.realized_ltcg_ytd)
    taxable_ltcg = max(0.0, (payload.realized_ltcg_ytd + ltcg_unrealized) - LTCG_EXEMPTION)
    total_tax_if_sold_now = (taxable_ltcg * LTCG_RATE) + ((payload.realized_stcg_ytd + stcg_unrealized) * STCG_RATE)
    total_harvestable_loss = sum(abs(c["loss"]) for c in harvest_candidates)

    return {
        "ltcg_exemption_limit": LTCG_EXEMPTION,
        "remaining_ltcg_exemption": round(remaining_exemption, 2),
        "ltcg_unrealized": round(ltcg_unrealized, 2),
        "stcg_unrealized": round(stcg_unrealized, 2),
        "estimated_tax_if_exit_all": round(total_tax_if_sold_now, 2),
        "harvestable_loss_total": round(total_harvestable_loss, 2),
        "loss_harvest_candidates": sorted(harvest_candidates, key=lambda x: x["loss"]),
        "ltcg_booking_candidates": sorted(ltcg_harvest_candidates, key=lambda x: x["gain"], reverse=True)[:10],
    }


# --- PHASE 4: CAMS / KFINTECH CAS PDF OVERLAP X-RAY ---
@app.post("/api/ai/cas-xray")
async def cas_xray(file: UploadFile = File(...), password: str = Form("")):
    if not file.filename.lower().endswith(".pdf"):
        return JSONResponse(status_code=400, content={"detail": "Please upload a valid CAS PDF file."})

    contents = await file.read()
    try:
        import casparser

        with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
            tmp.write(contents)
            tmp_path = tmp.name

        data = casparser.read_cas_pdf(tmp_path, password, output="dict")
        schemes = []
        total_value = 0.0

        for folio in data.get("folios", []):
            amc = folio.get("amc", "Unknown AMC")
            for s in folio.get("schemes", []):
                val = _safe_float(s.get("valuation", {}).get("value", 0))
                if val > 0:
                    total_value += val
                    schemes.append({
                        "scheme": s.get("scheme", "Unnamed Scheme"),
                        "amc": amc,
                        "value": round(val, 2),
                        "isin": s.get("isin", ""),
                    })

        amc_counts = {}
        for s in schemes:
            amc_counts[s["amc"]] = amc_counts.get(s["amc"], 0) + 1

        overlap_alerts = [
            f"{amc}: {cnt} separate schemes held (check for overlapping underlying stocks)"
            for amc, cnt in amc_counts.items()
            if cnt >= 2
        ]

        return {
            "total_mf_value": round(total_value, 2),
            "scheme_count": len(schemes),
            "schemes": sorted(schemes, key=lambda x: x["value"], reverse=True),
            "overlap_alerts": overlap_alerts,
        }
    except Exception as e:
        return JSONResponse(status_code=400, content={"detail": f"Failed to parse CAS PDF: {str(e)}"})