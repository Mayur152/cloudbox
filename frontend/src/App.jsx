import { useEffect, useRef, useState } from "react";
import {
  Box,
  Play,
  Square,
  RotateCw,
  Trash2,
  Terminal,
  Plus,
  Cpu,
  HardDrive,
  RefreshCw,
  X,
  Activity,
  Server,
} from "lucide-react";

const API_BASE = "http://127.0.0.1:8001";
const WS_BASE = "ws://127.0.0.1:8001";

export default function App() {
  const [containers, setContainers] = useState([]);
  const [dockerConnected, setDockerConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    image: "nginx:alpine",
    name: "",
    cpu_limit: 0.5,
    mem_limit_mb: 256,
    host_port: 8080,
    container_port: 80,
  });

  const wsRef = useRef(null);
  const logEndRef = useRef(null);

  const fetchContainers = async () => {
    try {
      const hRes = await fetch(`${API_BASE}/api/health`);
      const hData = await hRes.json();
      setDockerConnected(Boolean(hData.docker_connected));

      if (hData.docker_connected) {
        const res = await fetch(`${API_BASE}/api/containers`);
        if (!res.ok) throw new Error("Failed to load containers");
        const data = await res.json();
        setContainers(data.containers || []);
        setError("");
      } else {
        setError("Docker Desktop is not reachable.");
      }
    } catch (err) {
      setError(err.message || "Backend unreachable on port 8001.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContainers();
    const timer = setInterval(fetchContainers, 4000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selected) {
      if (wsRef.current) wsRef.current.close();
      setLogs([]);
      setStats(null);
      return;
    }

    setLogs([`[CloudBox] Connecting to log stream for ${selected.name} (${selected.id})...\n`]);
    if (wsRef.current) wsRef.current.close();

    const ws = new WebSocket(`${WS_BASE}/ws/logs/${selected.id}`);
    wsRef.current = ws;

    ws.onmessage = (e) => {
      setLogs((prev) => [...prev.slice(-400), e.data]);
    };
    ws.onclose = () => {
      setLogs((prev) => [...prev, "\n[CloudBox] Log stream closed.\n"]);
    };

    const fetchStats = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/containers/${selected.id}/stats`);
        if (res.ok) setStats(await res.json());
      } catch {}
    };
    fetchStats();
    const statTimer = setInterval(fetchStats, 2500);

    return () => {
      clearInterval(statTimer);
      ws.close();
    };
  }, [selected?.id]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleAction = async (id, action) => {
    try {
      const res = await fetch(`${API_BASE}/api/containers/${id}/${action}`, { method: "POST" });
      if (!res.ok) {
        const d = await res.json();
        setError(d.detail || `Failed to ${action} container`);
      } else {
        if (action === "remove" && selected?.id === id) setSelected(null);
        await fetchContainers();
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/containers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: form.image,
          name: form.name || null,
          cpu_limit: Number(form.cpu_limit),
          mem_limit_mb: Number(form.mem_limit_mb),
          host_port: form.host_port ? Number(form.host_port) : null,
          container_port: form.container_port ? Number(form.container_port) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || "Failed to deploy container");
        return;
      }
      setShowCreate(false);
      setForm({ ...form, name: "" });
      await fetchContainers();
      if (data.container) setSelected(data.container);
    } catch (err) {
      setError(err.message);
    }
  };

  const runningCount = containers.filter((c) => c.status === "running").length;

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-6 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30">
              <Box className="w-6 h-6 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">CloudBox</h1>
              <p className="text-xs text-slate-400">
                Self-Hosted Docker Container &amp; Live Log Manager
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs">
              <span
                className={`w-2 h-2 rounded-full ${
                  dockerConnected ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                }`}
              />
              <span className="text-slate-300">
                {dockerConnected ? `Docker Online · ${runningCount}/${containers.length} running` : "Docker Offline"}
              </span>
            </div>

            <button
              onClick={fetchContainers}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Deploy Container
            </button>
          </div>
        </header>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex justify-between items-center">
            <span>{error}</span>
            <button onClick={() => setError("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          <div className="lg:col-span-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm font-semibold">Containers ({containers.length})</h2>
              </div>
              <span className="text-[11px] text-slate-500">Click a row to stream logs</span>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-slate-400">Loading containers...</div>
            ) : containers.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                No containers yet. Click <strong>Deploy Container</strong> to spin up your first box.
              </div>
            ) : (
              <div className="space-y-2.5">
                {containers.map((c) => {
                  const isRunning = c.status === "running";
                  const isSelected = selected?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => setSelected(c)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-wrap items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-indigo-950/30 border-indigo-500/50"
                          : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-100 truncate">
                            {c.name}
                          </span>
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                              isRunning
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                : "bg-slate-800 text-slate-400 border-slate-700"
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-1 flex flex-wrap gap-3">
                          <span>{c.image}</span>
                          <span>ID: {c.id}</span>
                          {c.cpu_limit > 0 && <span>CPU: {c.cpu_limit}c</span>}
                          {c.mem_limit_mb > 0 && <span>RAM: {c.mem_limit_mb}MB</span>}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!isRunning ? (
                          <button
                            onClick={() => handleAction(c.id, "start")}
                            className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                            title="Start"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleAction(c.id, "stop")}
                            className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 cursor-pointer"
                            title="Stop"
                          >
                            <Square className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleAction(c.id, "restart")}
                          className="p-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 cursor-pointer"
                          title="Restart"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleAction(c.id, "remove")}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold">
                  {selected ? `Logs: ${selected.name}` : "Live Log Stream"}
                </h2>
              </div>
              {selected && (
                <span className="text-[10px] font-mono text-slate-400">{selected.id}</span>
              )}
            </div>

            {selected && stats && (
              <div className="grid grid-cols-2 gap-2.5 mb-3">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-indigo-400" />
                  <div>
                    <div className="text-[10px] text-slate-400">CPU Usage</div>
                    <div className="text-sm font-bold tabular-nums">{stats.cpu_percent}%</div>
                  </div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-cyan-400" />
                  <div>
                    <div className="text-[10px] text-slate-400">Memory</div>
                    <div className="text-sm font-bold tabular-nums">
                      {stats.mem_used_mb} MB
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="h-80 overflow-y-auto bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-[11px] text-emerald-300 whitespace-pre-wrap break-words">
              {!selected ? (
                <span className="text-slate-500">Select a container to attach live stdout/stderr logs.</span>
              ) : (
                <>
                  {logs.join("")}
                  <div ref={logEndRef} />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {showCreate && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCreate(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-bold">Deploy New Container</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="text-slate-400">Docker Image</span>
                <input
                  required
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder="nginx:alpine"
                  className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </label>

              <label className="block">
                <span className="text-slate-400">Container Name (optional)</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="my-web-box"
                  className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-400">CPU Limit (cores)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={form.cpu_limit}
                    onChange={(e) => setForm({ ...form, cpu_limit: e.target.value })}
                    className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">RAM Limit (MB)</span>
                  <input
                    type="number"
                    min="64"
                    step="64"
                    value={form.mem_limit_mb}
                    onChange={(e) => setForm({ ...form, mem_limit_mb: e.target.value })}
                    className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-400">Host Port</span>
                  <input
                    type="number"
                    value={form.host_port}
                    onChange={(e) => setForm({ ...form, host_port: e.target.value })}
                    placeholder="8080"
                    className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Container Port</span>
                  <input
                    type="number"
                    value={form.container_port}
                    onChange={(e) => setForm({ ...form, container_port: e.target.value })}
                    placeholder="80"
                    className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                Deploy
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
