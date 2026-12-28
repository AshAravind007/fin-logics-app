import React, { useState } from "react";
import { Calculator, FileUp, AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";

const API_BASE = "https://fin-logics-app.onrender.com/api";

export default function TaxAndCasLab({ holdings = [] }) {
  // Phase 3: Tax Optimizer state
  const [realizedLtcg, setRealizedLtcg] = useState(0);
  const [realizedStcg, setRealizedStcg] = useState(0);
  const [taxResult, setTaxResult] = useState(null);
  const [taxLoading, setTaxLoading] = useState(false);
  const [taxError, setTaxError] = useState("");

  // Phase 4: CAS X-Ray state
  const [casFile, setCasFile] = useState(null);
  const [casPassword, setCasPassword] = useState("");
  const [casResult, setCasResult] = useState(null);
  const [casLoading, setCasLoading] = useState(false);
  const [casError, setCasError] = useState("");

  const fmt = (n) =>
    "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

  const runTaxOptimizer = async () => {
    setTaxError("");
    if (!holdings.length) {
      setTaxError("Upload your broker Excel/CSV in the Portfolio Audit tab first.");
      return;
    }
    setTaxLoading(true);
    try {
      const payload = {
        holdings: holdings.map((h) => ({
          symbol: h.Symbol || h.symbol || h.Stock || "UNKNOWN",
          invested_value: Number(h.Invested_Value ?? h.invested_value ?? 0),
          current_value: Number(h.Current_Value ?? h.current_value ?? 0),
          holding_days: Number(h.Holding_Days ?? h.holding_days ?? 400),
        })),
        realized_ltcg_ytd: Number(realizedLtcg || 0),
        realized_stcg_ytd: Number(realizedStcg || 0),
      };

      const res = await fetch(`${API_BASE}/ai/tax-optimizer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Tax optimizer failed");
      setTaxResult(data);
    } catch (err) {
      setTaxError(err.message);
    } finally {
      setTaxLoading(false);
    }
  };

  const runCasXray = async () => {
    setCasError("");
    if (!casFile) {
      setCasError("Please select a CAMS/KFintech CAS PDF file.");
      return;
    }
    setCasLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", casFile);
      formData.append("password", casPassword);

      const res = await fetch(`${API_BASE}/ai/cas-xray`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "CAS PDF parsing failed");
      setCasResult(data);
    } catch (err) {
      setCasError(err.message);
    } finally {
      setCasLoading(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: "1.5rem", marginTop: "1.5rem" }}>
      {/* PHASE 3: TAX OPTIMIZER */}
      <div style={{ padding: "1.25rem", borderRadius: "12px", border: "1px solid #334155", background: "rgba(15,23,42,0.6)" }}>
        <h3 style={{ display: "flex", alignItems: "center", gap: "0.5rem", margin: "0 0 0.75rem" }}>
          <Calculator size={18} /> Phase 3: Tax-Loss Harvesting & LTCG/STCG Optimizer
        </h3>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "flex-end", marginBottom: "1rem" }}>
          <label style={{ display: "flex", flexDirection: "column", fontSize: "0.85rem", gap: "0.25rem" }}>
            Realized LTCG this FY (₹)
            <input
              type="number"
              value={realizedLtcg}
              onChange={(e) => setRealizedLtcg(e.target.value)}
              style={{ padding: "0.45rem 0.6rem", borderRadius: "6px", border: "1px solid #475569", background: "#0f172a", color: "#fff" }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", fontSize: "0.85rem", gap: "0.25rem" }}>
            Realized STCG this FY (₹)
            <input
              type="number"
              value={realizedStcg}
              onChange={(e) => setRealizedStcg(e.target.value)}
              style={{ padding: "0.45rem 0.6rem", borderRadius: "6px", border: "1px solid #475569", background: "#0f172a", color: "#fff" }}
            />
          </label>
          <button
            onClick={runTaxOptimizer}
            disabled={taxLoading}
            style={{ padding: "0.55rem 1rem", borderRadius: "8px", border: "none", background: "#2563eb", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", gap: "0.4rem" }}
          >
            {taxLoading && <Loader2 size={15} className="animate-spin" />}
            Run Tax Optimizer
          </button>
        </div>

        {taxError && <p style={{ color: "#f87171", fontSize: "0.85rem" }}>{taxError}</p>}

        {taxResult && (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.75rem" }}>
              <div style={{ padding: "0.75rem", borderRadius: "8px", background: "#1e293b" }}>
                <div style={{ fontSize: "0.75rem", opacity: 0.75 }}>Remaining LTCG Tax-Free</div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#4ade80" }}>{fmt(taxResult.remaining_ltcg_exemption)}</div>
              </div>
              <div style={{ padding: "0.75rem", borderRadius: "8px", background: "#1e293b" }}>
                <div style={{ fontSize: "0.75rem", opacity: 0.75 }}>Harvestable Loss</div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#fbbf24" }}>{fmt(taxResult.harvestable_loss_total)}</div>
              </div>
              <div style={{ padding: "0.75rem", borderRadius: "8px", background: "#1e293b" }}>
                <div style={{ fontSize: "0.75rem", opacity: 0.75 }}>Est. Tax if Sold All</div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#f87171" }}>{fmt(taxResult.estimated_tax_if_exit_all)}</div>
              </div>
            </div>

            {taxResult.loss_harvest_candidates?.length > 0 && (
              <div>
                <h4 style={{ margin: "0.5rem 0 0.25rem", fontSize: "0.9rem" }}>Loss Harvesting Candidates</h4>
                <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem" }}>
                  {taxResult.loss_harvest_candidates.map((c, i) => (
                    <li key={i}>
                      <strong>{c.symbol}</strong> ({c.type}): {fmt(c.loss)} — est. tax saved ~{fmt(c.tax_saving_est)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* PHASE 4: CAS PDF OVERLAP X-RAY */}
      <div style={{ padding: "1.25rem", borderRadius: "12px", border: "1px solid #334155", background: "rgba(15,23,42,0.6)" }}>
        <h3 style={{ display: "flex", alignItems: "center", gap: "0.5rem", margin: "0 0 0.75rem" }}>
          <FileUp size={18} /> Phase 4: CAS PDF Overlap X-Ray (CAMS / KFintech)
        </h3>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "center", marginBottom: "1rem" }}>
          <input
            type="file"
            accept=".pdf"
            onChange={(e) => setCasFile(e.target.files?.[0] || null)}
            style={{ fontSize: "0.85rem" }}
          />
          <input
            type="password"
            placeholder="PDF password (if any)"
            value={casPassword}
            onChange={(e) => setCasPassword(e.target.value)}
            style={{ padding: "0.45rem 0.6rem", borderRadius: "6px", border: "1px solid #475569", background: "#0f172a", color: "#fff" }}
          />
          <button
            onClick={runCasXray}
            disabled={casLoading}
            style={{ padding: "0.55rem 1rem", borderRadius: "8px", border: "none", background: "#7c3aed", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", gap: "0.4rem" }}
          >
            {casLoading && <Loader2 size={15} className="animate-spin" />}
            Scan CAS PDF
          </button>
        </div>

        {casError && <p style={{ color: "#f87171", fontSize: "0.85rem" }}>{casError}</p>}

        {casResult && (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            <div style={{ display: "flex", gap: "1.5rem", fontSize: "0.9rem" }}>
              <span>Total MF Value: <strong>{fmt(casResult.total_mf_value)}</strong></span>
              <span>Schemes Found: <strong>{casResult.scheme_count}</strong></span>
            </div>

            {casResult.overlap_alerts?.length > 0 ? (
              <div style={{ padding: "0.75rem", borderRadius: "8px", background: "rgba(251,191,36,0.12)", border: "1px solid #f59e0b" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600, marginBottom: "0.3rem" }}>
                  <AlertTriangle size={15} /> Overlap Alerts
                </div>
                <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem" }}>
                  {casResult.overlap_alerts.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#4ade80", fontSize: "0.85rem" }}>
                <CheckCircle2 size={15} /> No duplicate AMC schemes detected.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}