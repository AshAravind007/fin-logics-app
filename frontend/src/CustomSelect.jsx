import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export default function CustomSelect({ value, options, onChange, placeholder = "Select..." }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const selected = options.find((o) => (typeof o === "string" ? o === value : o.value === value));
  const label = selected ? (typeof selected === "string" ? selected : selected.label) : placeholder;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3.5 py-2.5 rounded-full fl-pill-bar text-sm flex items-center justify-between gap-2 fl-hover-glow"
        style={{ color: "var(--ink)", background: "var(--surface-solid)" }}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} style={{ color: "var(--ink-muted)" }} />
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 mt-1.5 z-50 rounded-2xl p-1.5 shadow-xl max-h-60 overflow-y-auto"
          style={{ background: "var(--surface-solid)", border: "1px solid var(--border)" }}
        >
          {options.map((opt) => {
            const val = typeof opt === "string" ? opt : opt.value;
            const txt = typeof opt === "string" ? opt : opt.label;
            const active = val === value;
            return (
              <button
                key={val}
                type="button"
                onClick={() => {
                  onChange(val);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 rounded-xl text-xs sm:text-sm transition-colors"
                style={{
                  background: active ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "transparent",
                  color: active ? "var(--accent)" : "var(--ink)",
                  fontWeight: active ? 600 : 400,
                }}
              >
                {txt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}