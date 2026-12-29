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
  Layers,
  Sparkles,
  Command,
  CornerDownLeft,
} from "lucide-react";

const API_BASE = "http://127.0.0.1:8001";
const WS_BASE = "ws://127.0.0.1:8001";

const TEMPLATES = [
  {
    label: "Nginx Web",
    image: "nginx:alpine",
    name: "cloudbox-nginx",
    cpu_limit: 0.5,
    mem_limit_mb: 128,
    host_port: 8080,
    container_port: 80,
  },
  {
    label: "Redis Cache",
    image: "redis:alpine",
    name: "cloudbox-redis",
    cpu_limit: 0.5,
    mem_limit_mb: 256,
    host_port: 6379,
    container_port: 6379,
  },
  {
    label: "PostgreSQL",
    image: "postgres:16-alpine",
    name: "cloudbox-pg",
    cpu_limit: 1.0,
    mem_limit_mb: 512,
    host_port: 5432,
    container_port: 5432,
    env: { POSTGRES_PASSWORD: "cloudbox_dev_password" },
  },
  {
    label: "Python HTTP",
    image: "python:3.12-alpine",
    name: "cloudbox-pyhttp",
    cpu_limit: 0.5,
    mem_limit_mb: 128,
    host_port: 8090,
    container_port: 8090,
    command: "python3 -m http.server 8090",
  },
];

export default function App() {
  const [containers, setContainers] = useState([]);
  const [images, setImages] = useState([]);
  const [dockerConnected, setDockerConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState("containers"); // containers | images
  const [panelTab, setPanelTab] = useState("logs"); // logs | shell
  const [selected, setSelected] = useState(null);
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(null);
  const [shellInput, setShellInput] = useState("");
  const [shellHistory, setShellHistory] = useState([]);
  const [shellBusy, setShellBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    image: "nginx:alpine",
    name: "",
    cpu_limit: 0.5,
    mem_limit_mb: 256,
    host_port: 8080,
    container_port: 80,
    command: "",
    env: null,
  });

  const wsRef = useRef(null);
  const logEndRef = useRef(null);
  const shellEndRef = useRef(null);

  const fetchAll = async () => {
    try {
      const hRes = await fetch(`${API_BASE}/api/health`);
      const hData = await hRes.json();
      setDockerConnected(Boolean(hData.docker_connected));

      if (hData.docker_connected) {
        const [cRes, iRes] = await Promise.all([
          fetch(`${API_BASE}/api/containers`),
          fetch(`${API_BASE}/api/images`),
        ]);
        if (!cRes.ok) throw new Error("Failed to load containers");
        const cData = await cRes.json();
        setContainers(cData.containers || []);
        if (iRes.ok) {
          const iData = await iRes.json();
          setImages(iData.images || []);
        }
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
    fetchAll();
    const timer = setInterval(fetchAll, 4000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selected) {
      if (wsRef.current) wsRef.current.close();
      setLogs([]);
      setStats(null);
      setShellHistory([]);
      return;
    }

    setLogs([`[CloudBox] Connecting to log stream for ${selected.name} (${selected.id})...\n`]);
    setShellHistory([]);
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

  useEffect(() => {
    shellEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [shellHistory]);

  const handleAction = async (id, action) => {
    try {
      const res = await fetch(`${API_BASE}/api/containers/${id}/${action}`, { method: "POST" });
      if (!res.ok) {
        const d = await res.json();
        setError(d.detail || `Failed to ${action} container`);
      } else {
        if (action === "remove" && selected?.id === id) setSelected(null);
        await fetchAll();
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
          command: form.command || null,
          env: form.env || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || "Failed to deploy container");
        return;
      }
      setShowCreate(false);
      setForm({ ...form, name: "", command: "", env: null });
      await fetchAll();
      if (data.container) {
        setActiveTab("containers");
        setSelected(data.container);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExec = async (e) => {
    e.preventDefault();
    if (!selected || !shellInput.trim() || shellBusy) return;
    const cmd = shellInput.trim();
    setShellInput("");
    setShellBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/containers/${selected.id}/exec`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: cmd }),
      });
      const data = await res.json();
      if (!res.ok) {
        setShellHistory((prev) => [
          ...prev,
          { cmd, output: `[Error] ${data.detail || "Command failed"}`, exit_code: 1 },
        ]);
      } else {
        setShellHistory((prev) => [...prev, { cmd, output: data.output || "(no output)", exit_code: data.exit_code }]);
      }
    } catch (err) {
      setShellHistory((prev) => [...prev, { cmd, output: `[Error] ${err.message}`, exit_code: 1 }]);
    } finally {
      setShellBusy(false);
    }
  };

  const handlePrune = async () => {
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${API_BASE}/api/system/prune`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Prune failed");
      setNotice(
        `Cleaned ${data.containers_deleted} stopped container(s) & ${data.images_deleted} dangling image(s) — reclaimed ${data.reclaimed_mb} MB.`
      );
      await fetchAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const applyTemplate = (t) => {
    setForm({
      image: t.image,
      name: t.name,
      cpu_limit: t.cpu_limit,
      mem_limit_mb: t.mem_limit_mb,
      host_port: t.host_port,
      container_port: t.container_port,
      command: t.command || "",
      env: t.env || null,
    });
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
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">CloudBox</h1>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  v1.1
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Self-Hosted Docker Container, Shell &amp; Live Log Manager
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
              onClick={fetchAll}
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

        {/* Tabs */}
        <div className="flex items-center justify-between gap-4">
          <div className="inline-flex bg-slate-900 border border-slate-800 rounded-xl p-1 text-xs">
            <button
              onClick={() => setActiveTab("containers")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                activeTab === "containers"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              Containers ({containers.length})
            </button>
            <button
              onClick={() => setActiveTab("images")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                activeTab === "images"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Images ({images.length})
            </button>
          </div>

          {activeTab === "images" && (
            <button
              onClick={handlePrune}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-medium cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Prune Stopped &amp; Dangling
            </button>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex justify-between items-center">
            <span>{error}</span>
            <button onClick={() => setError("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex justify-between items-center">
            <span>{notice}</span>
            <button onClick={() => setNotice("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === "containers" ? (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
            {/* Container List */}
            <div className="lg:col-span-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-indigo-400" />
                  <h2 className="text-sm font-semibold">Containers</h2>
                </div>
                <span className="text-[11px] text-slate-500">Click a row to attach logs / shell</span>
              </div>

              {loading ? (
                <div className="py-10 text-center text-xs text-slate-400">Loading containers...</div>
              ) : containers.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                  No containers yet. Click <strong>Deploy Container</strong> to spin up a template.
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

            {/* Right Panel: Logs / Shell */}
            <div className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div className="inline-flex bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]">
                  <button
                    onClick={() => setPanelTab("logs")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                      panelTab === "logs"
                        ? "bg-slate-800 text-emerald-300 font-medium"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Terminal className="w-3 h-3" />
                    Logs
                  </button>
                  <button
                    onClick={() => setPanelTab("shell")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                      panelTab === "shell"
                        ? "bg-slate-800 text-indigo-300 font-medium"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Command className="w-3 h-3" />
                    Exec Shell
                  </button>
                </div>
                {selected && (
                  <span className="text-[10px] font-mono text-slate-400 truncate max-w-[140px]">
                    {selected.name}
                  </span>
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

              {panelTab === "logs" ? (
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
              ) : (
                <div className="flex flex-col h-80 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-2.5">
                    {!selected ? (
                      <span className="text-slate-500">Select a running container to execute shell commands.</span>
                    ) : shellHistory.length === 0 ? (
                      <span className="text-slate-500">
                        Try: <code className="text-indigo-300">ls -la</code>,{" "}
                        <code className="text-indigo-300">ps aux</code>, or{" "}
                        <code className="text-indigo-300">cat /etc/os-release</code>
                      </span>
                    ) : (
                      shellHistory.map((item, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="text-indigo-300">$ {item.cmd}</div>
                          <pre
                            className={`whitespace-pre-wrap break-words ${
                              item.exit_code === 0 ? "text-slate-200" : "text-rose-300"
                            }`}
                          >
                            {item.output}
                          </pre>
                        </div>
                      ))
                    )}
                    <div ref={shellEndRef} />
                  </div>
                  <form
                    onSubmit={handleExec}
                    className="border-t border-slate-800 p-2 flex items-center gap-2 bg-slate-900/50"
                  >
                    <span className="text-indigo-400 font-mono text-xs pl-1">$</span>
                    <input
                      disabled={!selected || shellBusy}
                      value={shellInput}
                      onChange={(e) => setShellInput(e.target.value)}
                      placeholder={selected ? "Enter command..." : "Select a container first"}
                      className="flex-1 bg-transparent text-xs font-mono text-slate-100 focus:outline-none disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!selected || shellBusy}
                      className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 cursor-pointer"
                    >
                      <CornerDownLeft className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Images View */
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
            <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              Local Docker Images ({images.length})
            </h2>
            {images.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">No local images found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 pr-4">Tag(s)</th>
                      <th className="py-2 pr-4">Image ID</th>
                      <th className="py-2 text-right">Size</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {images.map((img) => (
                      <tr key={img.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-4 text-slate-100">{img.tags.join(", ")}</td>
                        <td className="py-2.5 pr-4 text-slate-400">{img.id}</td>
                        <td className="py-2.5 text-right text-cyan-300">{img.size_mb} MB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Deploy Container Modal */}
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

            {/* One-Click Templates */}
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                Quick Templates
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    className="text-left px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-indigo-950/50 border border-slate-800 hover:border-indigo-500/40 text-[11px] text-slate-200 cursor-pointer"
                  >
                    <span className="font-semibold block">{t.label}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{t.image}</span>
                  </button>
                ))}
              </div>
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
