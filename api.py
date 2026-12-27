from io import BytesIO
from pathlib import Path
import numpy as np
import pandas as pd
import yfinance as yf
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Fin-logics API", version="6.0")

# Allow React dev server & GitHub Pages to talk to this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).parent
MASTER_CSV = BASE_DIR / "paisa_master_data_CLEAN.csv"
SHORTLIST_CSV = BASE_DIR / "ranked_shortlist.csv"


def load_master() -> pd.DataFrame:
    if not MASTER_CSV.exists():
        return pd.DataFrame()
    df = pd.read_csv(MASTER_CSV)
    df["Sym_Clean"] = (
        df["Symbol"]
        .astype(str)
        .str.replace(r"^(NSE:|BSE:|BOM:|NASDAQ:|NYSE:|NYSEARCA:)", "", regex=True)
        .str.strip()
        .str.upper()
    )
    return df


def load_zerodha_bytes(data: bytes, filename: str) -> pd.DataFrame:
    bio = BytesIO(data)
    if filename.lower().endswith((".xlsx", ".xls")):
        xls = pd.ExcelFile(bio)
        sheet = "Equity" if "Equity" in xls.sheet_names else xls.sheet_names[0]
        raw = pd.read_excel(xls, sheet_name=sheet, header=None)
        header_idx = next(
            (i for i, r in raw.iterrows() if "Symbol" in [str(v).strip() for v in r.values]),
            None,
        )
        if header_idx is None:
            raise ValueError("Could not find 'Symbol' header row in Excel file.")
        df = pd.read_excel(xls, sheet_name=sheet, header=header_idx)
        df = df.dropna(axis=1, how="all").dropna(how="all")
        df.columns = [str(c).strip() for c in df.columns]
        return df[df["Symbol"].notna()].copy()

    df = pd.read_csv(bio)
    df.columns = [str(c).strip().replace('"', "") for c in df.columns]
    return df


def compute_forecast(raw_sym: str, market: str):
    sym = raw_sym.replace("NSE:", "").replace("BSE:", "").replace("US:", "").strip().upper()
    ticker = sym if market.upper() == "US" or sym.endswith((".NS", ".BO")) else f"{sym}.NS"
    curr = "$" if market.upper() == "US" else "₹"

    hist = yf.download(ticker, period="2y", progress=False)
    if hist is None or len(hist) < 210:
        raise HTTPException(status_code=404, detail=f"Not enough history for {ticker}")
    if isinstance(hist.columns, pd.MultiIndex):
        hist.columns = hist.columns.get_level_values(0)

    df = hist.copy()
    close = df["Close"].squeeze()
    high = df["High"].squeeze()
    low = df["Low"].squeeze()

    df["DMA20"] = close.rolling(20).mean()
    df["DMA50"] = close.rolling(50).mean()
    df["DMA200"] = close.rolling(200).mean()

    delta = close.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    df["RSI14"] = 100 - (100 / (1 + (gain / loss.replace(0, np.nan))))

    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    df["MACD"] = ema12 - ema26
    df["Signal"] = df["MACD"].ewm(span=9, adjust=False).mean()

    tr = pd.concat([high - low, (high - close.shift(1)).abs(), (low - close.shift(1)).abs()], axis=1).max(axis=1)
    df["ATR14"] = tr.rolling(14).mean()
    df["LogRet"] = np.log(close / close.shift(1))
    df = df.dropna()

    latest = df.iloc[-1]
    last_price = float(latest["Close"])
    atr = float(latest["ATR14"])
    stop_loss = max(0.0, last_price - 2 * atr)

    score = 50
    strengths, risks = [], []
    if last_price > float(latest["DMA200"]):
        score += 15; strengths.append("Above 200-DMA (long-term uptrend)")
    else:
        score -= 15; risks.append("Below 200-DMA (weak long-term trend)")

    if float(latest["DMA20"]) > float(latest["DMA50"]):
        score += 10; strengths.append("20-DMA > 50-DMA (bullish swing)")
    else:
        score -= 10; risks.append("20-DMA < 50-DMA (cooling momentum)")

    rsi = float(latest["RSI14"])
    if 40 <= rsi <= 65:
        score += 10; strengths.append(f"RSI {rsi:.1f} (balanced momentum)")
    elif rsi < 35:
        score += 5; strengths.append(f"RSI {rsi:.1f} (oversold rebound zone)")
    elif rsi > 75:
        score -= 10; risks.append(f"RSI {rsi:.1f} (overbought pullback risk)")

    if float(latest["MACD"]) > float(latest["Signal"]):
        score += 10; strengths.append("MACD bullish crossover")
    else:
        score -= 5; risks.append("MACD below signal line")

    mu = float(df["LogRet"].mean())
    sigma = float(df["LogRet"].std())
    adj_mu = np.clip(mu, -0.001, 0.0012)
    rng = np.random.default_rng(42)

    horizons = []
    for label, days in [("1W", 5), ("1M", 21), ("1Q", 63), ("1Y", 252)]:
        shocks = rng.normal(loc=adj_mu - 0.5 * sigma**2, scale=sigma, size=(1000, days))
        end_prices = last_price * np.exp(shocks.sum(axis=1))
        bear, base, bull = np.percentile(end_prices, [15, 50, 85])
        horizons.append({
            "horizon": label,
            "bear": round(float(bear), 2),
            "base": round(float(base), 2),
            "bull": round(float(bull), 2),
            "expectedPct": round(float(((base - last_price) / last_price) * 100), 1),
            "probPositive": round(float((end_prices > last_price).mean() * 100), 1),
        })

    recent = df.tail(120)
    series = [
        {"date": idx.strftime("%Y-%m-%d"), "close": round(float(r["Close"]), 2), "dma50": round(float(r["DMA50"]), 2), "dma200": round(float(r["DMA200"]), 2)}
        for idx, r in recent.iterrows()
    ]

    return {
        "ticker": ticker,
        "symbol": sym,
        "currency": curr,
        "price": round(last_price, 2),
        "stopLoss": round(stop_loss, 2),
        "rsi": round(rsi, 1),
        "confluence": max(0, min(100, int(score))),
        "strengths": strengths or ["No clear bullish trigger yet"],
        "risks": risks or ["No major technical red flags"],
        "horizons": horizons,
        "series": series,
    }


@app.get("/api/shortlist")
def get_shortlist():
    if not SHORTLIST_CSV.exists():
        return []
    df = pd.read_csv(SHORTLIST_CSV).fillna("")
    return df.to_dict(orient="records")


@app.get("/api/screener/{region}")
def get_screener(region: str):
    df = load_master()
    if df.empty:
        return []
    reg = region.upper()
    if reg == "IN":
        sub = df[(df["Region"] == "IN") & (df["Grade"] == "A_Green")].fillna("")
    else:
        sub = df[(df["Region"] == "US") & (df["Grade"].isin(["A_Green", "B_Blue"]))].fillna("")
    return sub.to_dict(orient="records")


@app.get("/api/forecast/{market}/{symbol}")
def get_forecast(market: str, symbol: str):
    return compute_forecast(symbol, market)


@app.post("/api/audit")
async def audit_portfolio(file: UploadFile = File(...)):
    data = await file.read()
    z_df = load_zerodha_bytes(data, file.filename)
    master = load_master()

    sym_col = "Symbol" if "Symbol" in z_df.columns else z_df.columns[0]
    z_df["Sym_Clean"] = z_df[sym_col].astype(str).str.strip().str.upper()

    if not master.empty:
        in_df = master[master["Region"] == "IN"]
        grade_map = in_df[in_df["Grade"] != "All"].groupby("Sym_Clean")["Grade"].first().to_dict()
        zone_map = in_df.groupby("Sym_Clean")["Zone"].first().to_dict()
        sector_map = in_df.groupby("Sym_Clean")["Sector"].first().to_dict()
    else:
        grade_map, zone_map, sector_map = {}, {}, {}

    z_df["Grade"] = z_df["Sym_Clean"].map(grade_map).fillna("ETF / Unlisted")
    z_df["Zone"] = z_df["Sym_Clean"].map(zone_map).fillna("-")
    z_df["Sector"] = z_df["Sym_Clean"].map(sector_map).fillna(z_df.get("Sector", "-"))

    qty_col = "Quantity Available" if "Quantity Available" in z_df.columns else None
    ltp_col = "Previous Closing Price" if "Previous Closing Price" in z_df.columns else None
    if qty_col and ltp_col:
        z_df["Current_Value"] = (
            pd.to_numeric(z_df[qty_col], errors="coerce").fillna(0)
            * pd.to_numeric(z_df[ltp_col], errors="coerce").fillna(0)
        ).round(0)
    else:
        z_df["Current_Value"] = 0

    sector_totals = z_df.groupby("Sector")["Current_Value"].sum().reset_index().to_dict(orient="records")
    return {
        "totalValue": float(z_df["Current_Value"].sum()),
        "count": len(z_df),
        "aGreen": int((z_df["Grade"] == "A_Green").sum()),
        "bBlue": int((z_df["Grade"] == "B_Blue").sum()),
        "dRed": int((z_df["Grade"] == "D_Red").sum()),
        "sectorExposure": sector_totals,
        "holdings": z_df.fillna("").to_dict(orient="records"),
    }