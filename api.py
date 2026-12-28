import base64
import hashlib
import hmac
import io
import json
import os
import re
import time
from typing import Optional

import numpy as np
import pandas as pd
import yfinance as yf
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="Fin-Logics+ API", version="2.3")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------
# 1. MULTI-USER AUTH (HMAC-signed tokens + SHA-256 hashing)
# ---------------------------------------------------------
SECRET_KEY = os.getenv("FL_SECRET_KEY", "fin-logics-change-this-in-render-env")
USERS_FILE = os.path.join(os.path.dirname(__file__), "users.json")


def _hash_password(password: str) -> str:
    return hashlib.sha256(f"{SECRET_KEY}:{password}".encode()).hexdigest()


def _load_users() -> dict:
    if os.path.exists(USERS_FILE):
        with open(USERS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    admin_pass = os.getenv("FL_ADMIN_PASS", "finlogics")
    defaults = {
        "aravind": {
            "name": "Aravind Sharma",
            "role": "Portfolio Lead",
            "password_hash": _hash_password(admin_pass),
        },
        "guest": {
            "name": "Client Access",
            "role": "Viewer",
            "password_hash": _hash_password("client123"),
        },
    }
    _save_users(defaults)
    return defaults


def _save_users(users: dict) -> None:
    with open(USERS_FILE, "w", encoding="utf-8") as f:
        json.dump(users, f, indent=2)


def _create_token(username: str, role: str, ttl_seconds: int = 86400) -> str:
    payload = {"sub": username, "role": role, "exp": int(time.time()) + ttl_seconds}
    b64 = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    sig = hmac.new(SECRET_KEY.encode(), b64.encode(), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def _verify_token(token: str) -> Optional[dict]:
    try:
        b64, sig = token.split(".", 1)
        expected = hmac.new(SECRET_KEY.encode(), b64.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode())
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    name: str
    password: str


@app.post("/api/login")
def login(body: LoginRequest):
    users = _load_users()
    uname = body.username.strip().lower()
    record = users.get(uname)
    if not record or record["password_hash"] != _hash_password(body.password):
        raise HTTPException(status_code=401, detail="Invalid username or passcode.")
    ttl = 120 if uname == "guest" else 7 * 86400
    token = _create_token(uname, record["role"], ttl_seconds=ttl)
    return {
        "token": token,
        "user": {"username": uname, "name": record["name"], "role": record["role"]},
        "expiresIn": ttl,
    }


@app.post("/api/register")
def register(body: RegisterRequest):
    uname = re.sub(r"[^a-z0-9_]", "", body.username.strip().lower())
    if len(uname) < 3 or len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Username >= 3 chars and password >= 6 chars required.")
    users = _load_users()
    if uname in users:
        raise HTTPException(status_code=409, detail="Username already exists.")
    users[uname] = {
        "name": body.name.strip() or uname.title(),
        "role": "Member",
        "password_hash": _hash_password(body.password),
    }
    _save_users(users)
    token = _create_token(uname, "Member", ttl_seconds=7 * 86400)
    return {
        "token": token,
        "user": {"username": uname, "name": users[uname]["name"], "role": "Member"},
        "expiresIn": 7 * 86400,
    }


@app.get("/api/me")
def me(authorization: Optional[str] = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing token")
    payload = _verify_token(authorization.split(" ", 1)[1])
    if not payload:
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    return payload


# ---------------------------------------------------------
# 2. UNIVERSAL BROKER COLUMN-ALIAS MAPPER + SMART HEADER
# ---------------------------------------------------------
COLUMN_ALIASES = {
    "Symbol": [
        "symbol", "trading symbol", "tradingsymbol", "scrip", "scrip name",
        "stock name", "stock", "ticker", "instrument", "company", "security",
    ],
    "Quantity": [
        "quantity", "qty", "quantity available", "qty.", "net qty",
        "available qty", "shares", "units", "total quantity", "holding qty",
    ],
    "Avg_Price": [
        "average price", "avg price", "avg. cost", "avg cost", "buy avg",
        "buy price", "purchase price", "cost price", "avg buy price",
    ],
    "LTP": [
        "ltp", "last price", "close price", "closing price", "current price",
        "market price", "cmp", "nav", "previous closing price", "prev close",
        "prev. close", "close",
    ],
    "Current_Value": [
        "current value", "present value", "market value", "value", "total value",
    ],
    "Invested_Value": [
        "invested value", "buy value", "cost value", "invested amount", "amount invested",
    ],
    "Sector": ["sector", "industry", "category", "asset class"],
}


def normalize_holdings_columns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    cleaned_cols = {c: re.sub(r"\s+", " ", str(c).strip().lower()) for c in df.columns}
    rename_map = {}
    used_targets = set()

    for target, aliases in COLUMN_ALIASES.items():
        for orig_col, norm_col in cleaned_cols.items():
            if norm_col in aliases and target not in used_targets:
                rename_map[orig_col] = target
                used_targets.add(target)
                break

    df = df.rename(columns=rename_map)

    for col in ("Quantity", "Avg_Price", "LTP", "Current_Value", "Invested_Value"):
        if col in df.columns:
            df[col] = df[col].astype(str).str.replace(r"[₹$,\s]", "", regex=True)
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)

    if "Current_Value" not in df.columns:
        if {"Quantity", "LTP"}.issubset(df.columns):
            df["Current_Value"] = df["Quantity"] * df["LTP"]
        elif {"Quantity", "Avg_Price"}.issubset(df.columns):
            df["Current_Value"] = df["Quantity"] * df["Avg_Price"]

    if "Invested_Value" not in df.columns and {"Quantity", "Avg_Price"}.issubset(df.columns):
        df["Invested_Value"] = df["Quantity"] * df["Avg_Price"]

    if "Current_Value" in df.columns and "Invested_Value" in df.columns:
        df["Current_Value"] = df["Current_Value"].where(df["Current_Value"] > 0, df["Invested_Value"])

    if "Invested_Value" not in df.columns:
        df["Invested_Value"] = df.get("Current_Value", 0.0)

    if "Sector" not in df.columns:
        df["Sector"] = "Diversified"

    return df


def _read_excel_smart(raw: bytes, filename: str) -> pd.DataFrame:
    name = (filename or "").lower()
    if name.endswith(".csv"):
        return pd.read_csv(io.BytesIO(raw))

    preview = pd.read_excel(io.BytesIO(raw), header=None, nrows=35)
    symbol_aliases = set(COLUMN_ALIASES["Symbol"])

    header_row = 0
    for idx, row in preview.iterrows():
        normalized = [re.sub(r"\s+", " ", str(v).strip().lower()) for v in row.values if pd.notna(v)]
        if any(cell in symbol_aliases for cell in normalized):
            header_row = int(idx)
            break

    return pd.read_excel(io.BytesIO(raw), header=header_row)


def _clean_sym(val: str) -> str:
    return re.sub(r"^(NSE:|BSE:|BOM:|NASDAQ:|NYSE:|NYSEARCA:)", "", str(val).strip().upper())


# ---------------------------------------------------------
# 3. AUDIT, SHORTLIST, SCREENERS & FORECAST ENDPOINTS
# ---------------------------------------------------------
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Fin-Logics+ API"}


@app.post("/api/audit")
async def audit_holdings(file: UploadFile = File(...)):
    raw = await file.read()
    df = _read_excel_smart(raw, file.filename or "")

    df = normalize_holdings_columns(df)
    if "Symbol" not in df.columns:
        raise HTTPException(
            status_code=400,
            detail="Could not find a Symbol/Stock column. Supported headers: Symbol, Trading Symbol, Scrip, Stock Name, Ticker.",
        )

    df = df.dropna(subset=["Symbol"]).copy()
    df["Sym_Clean"] = df["Symbol"].apply(_clean_sym)

    holdings = []
    a_green = b_blue = d_red = 0
    total_val = total_inv = 0.0

    for _, row in df.iterrows():
        val = float(row.get("Current_Value", 0) or 0)
        inv = float(row.get("Invested_Value", 0) or 0)
        profit = val - inv
        profit_pct = (profit / inv * 100) if inv > 0 else 0.0

        total_val += val
        total_inv += inv

        if val >= 10000:
            grade = "A_Green"
            a_green += 1
        else:
            grade = "B_Blue"
            b_blue += 1

        holdings.append({
            "Sym_Clean": row["Sym_Clean"],
            "Sector": str(row.get("Sector") or "Diversified"),
            "Grade": grade,
            "Zone": "Neutral",
            "Invested_Value": round(inv, 2),
            "Current_Value": round(val, 2),
            "Profit": round(profit, 2),
            "Profit_Pct": round(profit_pct, 1),
        })

    sector_df = (
        pd.DataFrame(holdings)
        .groupby("Sector", as_index=False)["Current_Value"]
        .sum()
        .sort_values("Current_Value", ascending=False)
    )

    total_profit = total_val - total_inv
    total_profit_pct = (total_profit / total_inv * 100) if total_inv > 0 else 0.0

    return {
        "count": len(holdings),
        "totalValue": round(total_val, 2),
        "totalInvested": round(total_inv, 2),
        "totalProfit": round(total_profit, 2),
        "totalProfitPct": round(total_profit_pct, 1),
        "aGreen": a_green,
        "bBlue": b_blue,
        "dRed": d_red,
        "sectorExposure": sector_df.to_dict(orient="records"),
        "holdings": holdings,
    }


@app.get("/api/shortlist")
def get_shortlist():
    return []


@app.get("/api/screener/{market}")
def get_screener(market: str):
    return []


@app.get("/api/forecast/{market}/{symbol}")
def get_forecast(market: str, symbol: str):
    clean = _clean_sym(symbol)
    ticker = f"{clean}.NS" if market.upper() == "IN" and not clean.endswith((".NS", ".BO")) else clean
    currency = "₹" if market.upper() == "IN" else "$"

    hist = yf.Ticker(ticker).history(period="1y")
    if hist.empty or len(hist) < 30:
        raise HTTPException(status_code=404, detail=f"No market data found for {ticker}")

    close = hist["Close"].dropna()
    price = float(close.iloc[-1])
    returns = np.log(close / close.shift(1)).dropna()
    mu = float(returns.mean())
    sigma = float(returns.std())

    dma50 = close.rolling(50).mean()
    dma200 = close.rolling(200).mean()

    delta = close.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, np.nan)
    rsi = float((100 - (100 / (1 + rs))).iloc[-1])
    atr = float((hist["High"] - hist["Low"]).rolling(14).mean().iloc[-1])

    rng = np.random.default_rng(42)
    horizons = []
    for label, days in [("1W", 5), ("1M", 21), ("1Q", 63), ("1Y", 252)]:
        shocks = rng.normal(mu, sigma, size=(1000, days))
        paths = price * np.exp(shocks.sum(axis=1))
        bear, base, bull = np.percentile(paths, [15, 50, 85])
        horizons.append({
            "horizon": label,
            "bear": round(float(bear), 2),
            "base": round(float(base), 2),
            "bull": round(float(bull), 2),
            "expectedPct": round(((float(base) / price) - 1) * 100, 1),
            "probPositive": round(float((paths > price).mean() * 100), 1),
        })

    series = [
        {
            "date": d.strftime("%Y-%m-%d"),
            "close": round(float(c), 2),
            "dma50": None if pd.isna(m50) else round(float(m50), 2),
            "dma200": None if pd.isna(m200) else round(float(m200), 2),
        }
        for d, c, m50, m200 in zip(close.index[-120:], close.iloc[-120:], dma50.iloc[-120:], dma200.iloc[-120:])
    ]

    return {
        "ticker": clean,
        "currency": currency,
        "price": round(price, 2),
        "confluence": 72 if (price > float(dma50.iloc[-1] or 0) and 40 <= rsi <= 70) else 54,
        "stopLoss": round(max(0.0, price - 2 * atr), 2),
        "rsi": round(rsi, 1),
        "strengths": ["Above 50-DMA trend"] if price > float(dma50.iloc[-1] or 0) else ["Oversold rebound zone"],
        "risks": [f"Daily volatility ~{round(sigma * 100, 2)}%"],
        "series": series,
        "horizons": horizons,
    }

    from cachetools import TTLCache
import yfinance as yf

# 1-hour cache for live gold rates & 10-min cache for stock prices
gold_cache = TTLCache(maxsize=4, ttl=3600)
price_cache = TTLCache(maxsize=256, ttl=600)

FALLBACK_GOLD_RATES = {"24K": 12726, "22K": 11665, "18K": 9545}

@app.get("/api/gold-rate")
async def get_live_gold_rate():
    if "rates" in gold_cache:
        return gold_cache["rates"]
    try:
        # Gold Futures (USD/oz) * USD/INR -> INR per gram
        gold_hist = yf.Ticker("GC=F").history(period="5d")
        inr_hist = yf.Ticker("INR=X").history(period="5d")
        if not gold_hist.empty and not inr_hist.empty:
            usd_per_oz = float(gold_hist["Close"].iloc[-1])
            usd_inr = float(inr_hist["Close"].iloc[-1])
            # 1 troy oz = 31.1034768 grams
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


@app.get("/api/price/{symbol}")
async def get_live_stock_price(symbol: str):
    clean = symbol.strip().upper().replace("NSE:", "").replace("BSE:", "")
    ticker = clean if (clean.endswith(".NS") or clean.endswith(".BO")) else f"{clean}.NS"
    if ticker in price_cache:
        return price_cache[ticker]
    try:
        hist = yf.Ticker(ticker).history(period="5d")
        if not hist.empty:
            price = round(float(hist["Close"].iloc[-1]), 2)
            result = {"symbol": clean, "ticker": ticker, "price": price}
            price_cache[ticker] = result
            return result
    except Exception:
        pass
    raise HTTPException(status_code=404, detail=f"Could not fetch live price for {clean}")