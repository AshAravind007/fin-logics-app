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
        sectorExposure: Array.isArray(data.sectorExposure) ? data.sectorExposure : [],
        holdings: data.holdings,
      });
      setSelectedSector(null);
      setSelectedGrade(null);
    } catch (err) {
      alert("Upload failed: " + err.message);
      console.error(err);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };