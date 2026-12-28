import React, { useState } from "react";
import { FileUp, Scissors, Layers } from "lucide-react";

export default function TaxAndCasLab({ apiBase, auditHoldings = [] }) {
  // Phase 3: Tax Optimizer
  const [ltcgUsed, setLtcgUsed] = useState(0);
  const [taxResult, setTaxResult] = useState(null);
  const [taxLoading, setTaxLoading] = useState(false);
  const [taxErr, setTaxErr] = useState("");

  // Phase 4: CAS X-Ray
  const [casFile, setCasFile] = useState(null);
  const [casPwd, setCasPwd] = useState("");
  const [casResult, setCasResult] = useState(null);
  const [casLoading, setCasLoading] = useState(false);
  const [casErr, setCasErr] = useState("");

  const runTaxOptimizer = async () => {
    setTaxErr("");
    if (!auditHoldings.length) {
      setTaxErr("Upload a broker holdings file (.xlsx/.csv) in the header first.");
      return;
    }
    setTaxLoading(true);
    try {
      const payload = {
        holdings: auditHoldings.map((h) => ({
          symbol: h.Sym_Clean,
          invested: Number(h.Invested_Value || 0),
          current: Number(h.Current_Value || 0),
          days_held: Number(h.Days_Held || 400),
        })),
        ltcg_exempt_used: Number(ltcgUsed || 0),
      };
      const res = await fetch(`${apiBase}/ai/tax-optimizer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Tax optimizer failed");
      setTaxResult(data);
    } catch (err) {
      setTaxErr(err.message);
    } finally {
      setTaxLoading(false);
    }
  };

  const runCasXray = async (e) => {
    e.preventDefault();
    setCasErr("");
    if (!casFile) {
      setCasErr("Select your CAMS or KFintech CAS PDF first.");
      return;
    }
    setCasLoading(true);
    try {
      const form = new FormData();
      form.append("file", casFile);
      form.append("password", casPwd);
      form.append("direct_symbols", JSON.stringify(auditHoldings.map((h) => h.Sym_Clean)));
      const res = await fetch(`${apiBase}/ai/cas-xray`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "CAS parsing failed");
      setCasResult(data);
    } catch (err) {
      setCasErr(err.message);
    } finally {
      setCasLoading(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-4 sm:gap-6 mt-8">
      {/* Phase 3 */}
      <div className="fl-card rounded-3xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-1">
          <Scissors className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <h3 className="text-sm font-semibold">Phase 3 · Tax-Loss Harvesting & LTCG/STCG</h3>
        </div>
        <p className="text-xs mb-4" style={{ color: "var(--ink-muted)" }}>
          Checks unrealized losses and your remaining ₹1.25L annual LTCG exemption.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 mb-4">
          <input
            type="number"
            min="0"
            value={ltcgUsed}
            onChange={(e) => setLtcgUsed(e.target.value)}
            placeholder="LTCG exemption already used (₹)"
            className="flex-1 min-w-[180px] px-4 py-2 rounded-full fl-pill-bar text-xs focus:outline-none"
            style={{ color: "var(--ink)" }}
          />
          <button
            onClick={runTaxOptimizer}
            disabled={taxLoading}
            className="px-4 py-2 rounded-full fl-pill-active text-xs font-semibold hover:opacity-90"
          >
            {taxLoading ? "Analyzing..." : "Optimize Tax"}
          </button>
        </div>

        {taxErr && <p className="text-xs mb-3" style={{ color: "var(--accent)" }}>{taxErr}</p>}

        {taxResult && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                <div style={{ color: "var(--ink-muted)" }}>Est. Tax Savings</div>
                <div className="text-base font-semibold" style={{ color: "#10b981" }}>
                  ₹{taxResult.estimatedTaxSavings.toLocaleString("en-IN")}
                </div>
              </div>
              <div className="p-3 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                <div style={{ color: "var(--ink-muted)" }}>Remaining ₹1.25L LTCG</div>
                <div className="text-base font-semibold">
                  ₹{taxResult.remainingLtCgExemption.toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            {taxResult.harvestCandidates.length > 0 && (
              <div>
                <div className="font-semibold mb-1.5">Loss-Harvest Candidates</div>
                <div className="space-y-1">
                  {taxResult.harvestCandidates.slice(0, 5).map((c) => (
                    <div key={c.symbol} className="flex justify-between px-3 py-1.5 rounded-xl" style={{ background: "var(--surface-muted)" }}>
                      <span><strong>{c.symbol}</strong> ({c.bucket})</span>
                      <span style={{ color: "var(--accent)" }}>-₹{c.loss.toLocaleString("en-IN")} · save ~₹{c.est_tax_saved}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[11px]" style={{ color: "var(--ink-muted)" }}>{taxResult.note}</p>
          </div>
        )}
      </div>

      {/* Phase 4 */}
      <div className="fl-card rounded-3xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-1">
          <Layers className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <h3 className="text-sm font-semibold">Phase 4 · CAMS/KFintech CAS Overlap X-Ray</h3>
        </div>
        <p className="text-xs mb-4" style={{ color: "var(--ink-muted)" }}>
          Upload your CAS PDF to scan mutual fund schemes and flag overlaps with your direct stocks.
        </p>

        <form onSubmit={runCasXray} className="space-y-2.5 mb-4">
          <label className="flex items-center gap-2 px-4 py-2.5 rounded-full fl-pill-bar text-xs cursor-pointer fl-hover-glow" style={{ color: "var(--ink)" }}>
            <FileUp className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
            <span className="truncate">{casFile ? casFile.name : "Choose CAS PDF (.pdf)"}</span>
            <input type="file" accept=".pdf" onChange={(e) => setCasFile(e.target.files?.[0] || null)} className="hidden" />
          </label>
          <div className="flex gap-2.5">
            <input
              type="password"
              value={casPwd}
              onChange={(e) => setCasPwd(e.target.value)}
              placeholder="PDF password (usually PAN)"
              className="flex-1 px-4 py-2 rounded-full fl-pill-bar text-xs focus:outline-none"
              style={{ color: "var(--ink)" }}
            />
            <button type="submit" disabled={casLoading} className="px-4 py-2 rounded-full fl-pill-active text-xs font-semibold">
              {casLoading ? "Scanning..." : "Run X-Ray"}
            </button>
          </div>
        </form>

        {casErr && <p className="text-xs mb-3" style={{ color: "var(--accent)" }}>{casErr}</p>}

        {casResult && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                <div style={{ color: "var(--ink-muted)" }}>Schemes Found</div>
                <div className="text-base font-semibold">{casResult.schemeCount}</div>
              </div>
              <div className="p-3 rounded-2xl" style={{ background: "var(--surface-muted)" }}>
                <div style={{ color: "var(--ink-muted)" }}>Total MF Value</div>
                <div className="text-base font-semibold">₹{casResult.totalMutualFundValue.toLocaleString("en-IN")}</div>
              </div>
            </div>
            {casResult.overlaps.length > 0 && (
              <div>
                <div className="font-semibold mb-1.5">Potential Direct-Stock Overlaps</div>
                <div className="space-y-1">
                  {casResult.overlaps.map((o) => (
                    <div key={o.symbol} className="px-3 py-1.5 rounded-xl" style={{ background: "var(--surface-muted)" }}>
                      <strong>{o.symbol}</strong> — {o.matchedSchemes.length ? o.matchedSchemes.join(", ") : "Theme match"}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[11px]" style={{ color: "var(--ink-muted)" }}>{casResult.note}</p>
          </div>
        )}
      </div>
    </div>
  );
}