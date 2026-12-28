import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wifi,
  Activity,
  Radio,
  ShieldCheck,
  RefreshCw,
  Search,
  Download,
  Code2,
  Copy,
  Check,
  X,
  ArrowUpDown,
  Zap,
  Signal,
  AlertTriangle,
  CheckCircle2,
  Info,
  Terminal,
  Server
} from 'lucide-react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';

// --- Reference Backend & Scanner Code for the Export Modal ---

const PYTHON_SCANNER_CODE = `import subprocess
import re
import time
import requests
from datetime import datetime

API_URL = "http://localhost:5000/api/scans"

def signal_percent_to_dbm(percent):
    # Standard approximation converting Windows 0-100% quality to dBm
    return round((percent / 2) - 100, 1)

def scan_wifi():
    result = subprocess.run(
        ["netsh", "wlan", "show", "networks", "mode=bssid"],
        capture_output=True, text=True, shell=True
    )
    output = result.stdout
    networks = []
    current_ssid = ""

    for line in output.splitlines():
        line = line.strip()
        ssid_match = re.match(r"^SSID \\d+ : (.+)$", line)
        if ssid_match:
            current_ssid = ssid_match.group(1).strip()
            continue

        bssid_match = re.match(r"^BSSID \\d+ : (.+)$", line)
        if bssid_match:
            networks.append({
                "ssid": current_ssid or "Hidden Network",
                "bssid": bssid_match.group(1).strip(),
                "signalPercent": 0,
                "rssiDbm": -100,
                "channel": 0,
                "band": "2.4 GHz"
            })
            continue

        if networks:
            sig_match = re.match(r"^Signal\\s*:\\s*(\\d+)%$", line)
            if sig_match:
                pct = int(sig_match.group(1))
                networks[-1]["signalPercent"] = pct
                networks[-1]["rssiDbm"] = signal_percent_to_dbm(pct)
                continue

            ch_match = re.match(r"^Channel\\s*:\\s*(\\d+)$", line)
            if ch_match:
                ch = int(ch_match.group(1))
                networks[-1]["channel"] = ch
                networks[-1]["band"] = "5 GHz" if ch > 14 else "2.4 GHz"

    return networks

def calculate_interference_index(networks):
    if not networks:
        return 0, {}

    channel_counts = {}
    interference_score = 0.0

    for net in networks:
        ch = net["channel"]
        channel_counts[str(ch)] = channel_counts.get(str(ch), 0) + 1

    for i in range(len(networks)):
        for j in range(i + 1, len(networks)):
            a, b = networks[i], networks[j]
            if a["band"] != b["band"]:
                continue

            weight = (a["signalPercent"] + b["signalPercent"]) / 200.0
            diff = abs(a["channel"] - b["channel"])

            if diff == 0:
                interference_score += 10 * weight
            elif a["band"] == "2.4 GHz" and diff <= 4:
                interference_score += (5 - diff) * 1.5 * weight

    return min(100, round(interference_score, 1)), channel_counts

def run_scanner(interval=5):
    print("Starting Wi-Fi Signal Interference Scanner...")
    while True:
        nets = scan_wifi()
        index, channel_counts = calculate_interference_index(nets)
        payload = {
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "networkCount": len(nets),
            "interferenceIndex": index,
            "channelCounts": channel_counts,
            "networks": nets
        }
        try:
            res = requests.post(API_URL, json=payload, timeout=5)
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Scanned {len(nets)} APs | Index: {index} | HTTP {res.status_code}")
        except Exception as e:
            print(f"API error (is backend running?): {e}")
        time.sleep(interval)

if __name__ == "__main__":
    run_scanner(interval=5)
`;

const NODE_BACKEND_CODE = `const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const MONGO_URI = "mongodb://127.0.0.1:27017/wifi_analyzer";

mongoose.connect(MONGO_URI)
  .then(() => console.log("Connected to MongoDB"))
  .catch((err) => console.error("MongoDB connection error:", err));

const ScanSchema = new mongoose.Schema({
  timestamp: { type: Date, default: Date.now },
  networkCount: Number,
  interferenceIndex: Number,
  channelCounts: { type: Map, of: Number },
  networks: [
    {
      ssid: String,
      bssid: String,
      signalPercent: Number,
      rssiDbm: Number,
      channel: Number,
      band: String
    }
  ]
});

const Scan = mongoose.model("Scan", ScanSchema);

app.post("/api/scans", async (req, res) => {
  try {
    const scan = new Scan(req.body);
    await scan.save();
    res.status(201).json(scan);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get("/api/scans", async (req, res) => {
  try {
    const scans = await Scan.find().sort({ timestamp: -1 }).limit(20);
    res.json(scans.reverse());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = 5000;
app.listen(PORT, () => console.log(\`Backend running on http://localhost:\${PORT}\`));
`;

// --- Simulation & RF Analysis Logic ---

const CHANNELS_24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const CHANNELS_5 = [36, 40, 44, 48, 149, 153, 157, 161];
const NON_OVERLAPPING_24 = [1, 6, 11];

const SAMPLE_SSIDS = [
  { ssid: 'ACT_FiberNet_2.4G', bssid: 'A4:2B:8C:11:4F:01', band: '2.4 GHz', baseChannel: 6, baseSignal: 88 },
  { ssid: 'ACT_FiberNet_5G', bssid: 'A4:2B:8C:11:4F:02', band: '5 GHz', baseChannel: 36, baseSignal: 84 },
  { ssid: 'JioFiber-992A', bssid: 'D8:47:32:90:12:CA', band: '2.4 GHz', baseChannel: 6, baseSignal: 76 },
  { ssid: 'JioFiber-992A_5G', bssid: 'D8:47:32:90:12:CB', band: '5 GHz', baseChannel: 149, baseSignal: 71 },
  { ssid: 'Airtel_Xstream_Home', bssid: 'C0:56:27:44:9B:10', band: '2.4 GHz', baseChannel: 1, baseSignal: 68 },
  { ssid: 'Airtel_Xstream_5G', bssid: 'C0:56:27:44:9B:11', band: '5 GHz', baseChannel: 44, baseSignal: 62 },
  { ssid: 'TP-Link_Studio_Ext', bssid: '50:C7:BF:22:7E:88', band: '2.4 GHz', baseChannel: 4, baseSignal: 64 },
  { ssid: 'Neighbor_Flat302', bssid: 'F4:F2:6D:81:3C:44', band: '2.4 GHz', baseChannel: 6, baseSignal: 59 },
  { ssid: 'Hathway_Broadband', bssid: '14:CC:20:AA:55:19', band: '2.4 GHz', baseChannel: 8, baseSignal: 52 },
  { ssid: 'OnePlus_Hotspot_5G', bssid: '9E:2A:71:D4:09:FE', band: '5 GHz', baseChannel: 149, baseSignal: 47 },
  { ssid: 'Hidden Network', bssid: '02:1A:11:F0:88:23', band: '2.4 GHz', baseChannel: 11, baseSignal: 43 },
  { ssid: 'Mesh_Node_Living', bssid: 'B8:27:EB:66:40:12', band: '2.4 GHz', baseChannel: 1, baseSignal: 74 },
  { ssid: 'Mesh_Node_Living_5G', bssid: 'B8:27:EB:66:40:13', band: '5 GHz', baseChannel: 36, baseSignal: 69 },
  { ssid: 'Office_Guest_WiFi', bssid: '68:FF:7B:19:CD:51', band: '2.4 GHz', baseChannel: 5, baseSignal: 49 },
  { ssid: 'SmartTV_Direct', bssid: '3C:5A:B4:77:01:90', band: '2.4 GHz', baseChannel: 11, baseSignal: 38 },
  { ssid: 'DLink_DIR825_5G', bssid: '78:32:1B:9E:21:60', band: '5 GHz', baseChannel: 157, baseSignal: 41 }
];

const signalPercentToDbm = (percent) => Math.round((percent / 2) - 100);

const calculateNetworkInterference = (networks) => {
  const impacts = new Array(networks.length).fill(0);
  let totalScore = 0;

  for (let i = 0; i < networks.length; i++) {
    for (let j = i + 1; j < networks.length; j++) {
      const a = networks[i];
      const b = networks[j];
      if (a.band !== b.band) continue;

      const weight = (a.signalPercent + b.signalPercent) / 200.0;
      const diff = Math.abs(a.channel - b.channel);
      let pairScore = 0;

      if (diff === 0) {
        pairScore = 10 * weight; // Co-channel interference
      } else if (a.band === '2.4 GHz' && diff <= 4) {
        pairScore = (5 - diff) * 1.5 * weight; // Adjacent-channel overlap
      }

      if (pairScore > 0) {
        totalScore += pairScore;
        impacts[i] += pairScore;
        impacts[j] += pairScore;
      }
    }
  }

  const normalizedIndex = Math.min(100, Number(totalScore.toFixed(1)));

  const enriched = networks.map((net, idx) => ({
    ...net,
    impactScore: Number(impacts[idx].toFixed(1)),
    impactLevel: impacts[idx] >= 12 ? 'High' : impacts[idx] >= 5 ? 'Moderate' : 'Low'
  }));

  return { normalizedIndex, enriched };
};

const generateSimulatedScan = (scanNumber = 1) => {
  // Pick 11 to 16 networks with slight realistic RSSI & occasional channel drift
  const networks = SAMPLE_SSIDS.filter(() => Math.random() > 0.14).map((tpl) => {
    const jitter = Math.floor(Math.random() * 19) - 9; // -9% to +9%
    const signalPercent = Math.max(18, Math.min(98, tpl.baseSignal + jitter));
    const rssiDbm = signalPercentToDbm(signalPercent);

    // Occasional minor channel reassignment on 2.4GHz
    let channel = tpl.baseChannel;
    if (tpl.band === '2.4 GHz' && Math.random() > 0.85) {
      const candidates = [1, 4, 5, 6, 8, 11];
      channel = candidates[Math.floor(Math.random() * candidates.length)];
    }

    return {
      ssid: tpl.ssid,
      bssid: tpl.bssid,
      band: tpl.band,
      channel,
      signalPercent,
      rssiDbm
    };
  });

  const { normalizedIndex, enriched } = calculateNetworkInterference(networks);
  const now = new Date();
  const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return {
    id: `scan-${scanNumber}-${Date.now()}`,
    timestamp: now.toISOString(),
    timeLabel,
    networkCount: enriched.length,
    interferenceIndex: normalizedIndex,
    networks: enriched
  };
};

// Build initial historical scans so the trend chart looks rich immediately
const createInitialHistory = () => {
  const history = [];
  const now = Date.now();
  for (let i = 7; i >= 0; i--) {
    const scan = generateSimulatedScan(8 - i);
    const ts = new Date(now - i * 5000);
    scan.timestamp = ts.toISOString();
    scan.timeLabel = ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    history.push(scan);
  }
  return history;
};

// --- Main Application Component ---

export default function App() {
  const [scanHistory, setScanHistory] = useState(() => createInitialHistory());
  const [autoScan, setAutoScan] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [bandFilter, setBandFilter] = useState('All'); // 'All' | '2.4 GHz' | '5 GHz'
  const [searchQuery, setSearchQuery] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'impactScore', direction: 'desc' });
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [activeCodeTab, setActiveCodeTab] = useState('python'); // 'python' | 'node' | 'json'
  const [copiedKey, setCopiedKey] = useState(null);

  const latestScan = scanHistory[scanHistory.length - 1];

  const triggerScan = useCallback(() => {
    setIsScanning(true);
    setTimeout(() => {
      setScanHistory((prev) => {
        const next = generateSimulatedScan(prev.length + 1);
        return [...prev.slice(-14), next]; // Keep last 15 scans
      });
      setIsScanning(false);
    }, 350);
  }, []);

  useEffect(() => {
    if (!autoScan) return;
    const interval = setInterval(triggerScan, 5000);
    return () => clearInterval(interval);
  }, [autoScan, triggerScan]);

  // Filtered & sorted networks for the table
  const filteredNetworks = useMemo(() => {
    if (!latestScan) return [];
    let list = latestScan.networks.filter((net) => {
      const matchesBand = bandFilter === 'All' || net.band === bandFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        net.ssid.toLowerCase().includes(q) ||
        net.bssid.toLowerCase().includes(q) ||
        `ch ${net.channel}`.includes(q) ||
        String(net.channel) === q;
      return matchesBand && matchesSearch;
    });

    list.sort((a, b) => {
      const aVal = a[sortConfig.key];
      const bVal = b[sortConfig.key];
      if (typeof aVal === 'string') {
        return sortConfig.direction === 'asc'
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }
      return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });

    return list;
  }, [latestScan, bandFilter, searchQuery, sortConfig]);

  // Channel congestion analytics
  const channelStats = useMemo(() => {
    if (!latestScan) return { chartData: [], mostCongested: null, bestChannel: null };

    const counts = {};
    const nets = latestScan.networks;

    nets.forEach((n) => {
      counts[n.channel] = (counts[n.channel] || 0) + 1;
    });

    const relevantChannels =
      bandFilter === '2.4 GHz'
        ? CHANNELS_24
        : bandFilter === '5 GHz'
        ? CHANNELS_5
        : [...CHANNELS_24, ...CHANNELS_5];

    const chartData = relevantChannels
      .filter((ch) => counts[ch] > 0 || (bandFilter !== '5 GHz' && NON_OVERLAPPING_24.includes(ch)))
      .map((ch) => {
        const band = ch > 14 ? '5 GHz' : '2.4 GHz';
        return {
          channel: ch,
          label: `Ch ${ch}`,
          count: counts[ch] || 0,
          band,
          isNonOverlapping: band === '2.4 GHz' && NON_OVERLAPPING_24.includes(ch)
        };
      });

    // Most congested across all detected networks
    let mostCongested = { channel: 6, count: 0, band: '2.4 GHz' };
    Object.entries(counts).forEach(([chStr, count]) => {
      const ch = Number(chStr);
      if (count > mostCongested.count) {
        mostCongested = { channel: ch, count, band: ch > 14 ? '5 GHz' : '2.4 GHz' };
      }
    });

    // Best non-overlapping 2.4 GHz channel (1, 6, 11)
    let best24 = { channel: 1, score: Infinity };
    NON_OVERLAPPING_24.forEach((ch) => {
      const overlapLoad = nets
        .filter((n) => n.band === '2.4 GHz')
        .reduce((acc, n) => {
          const diff = Math.abs(n.channel - ch);
          if (diff === 0) return acc + 10 * (n.signalPercent / 100);
          if (diff <= 4) return acc + (5 - diff) * 1.5 * (n.signalPercent / 100);
          return acc;
        }, 0);
      if (overlapLoad < best24.score) {
        best24 = { channel: ch, score: overlapLoad };
      }
    });

    // Best 5 GHz channel (least crowded)
    let best5 = { channel: 36, count: Infinity };
    CHANNELS_5.forEach((ch) => {
      const c = counts[ch] || 0;
      if (c < best5.count) best5 = { channel: ch, count: c };
    });

    const bestChannel =
      bandFilter === '5 GHz'
        ? { channel: best5.channel, band: '5 GHz', note: `${best5.count} AP(s) detected` }
        : { channel: best24.channel, band: '2.4 GHz', note: `Non-overlapping · Alt: 5G Ch ${best5.channel}` };

    return { chartData, mostCongested, bestChannel };
  }, [latestScan, bandFilter]);

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  const getIndexStatus = (index) => {
    if (index >= 60) return { label: 'High Interference', color: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-200', dot: 'bg-rose-500' };
    if (index >= 30) return { label: 'Moderate', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500' };
    return { label: 'Low Interference', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' };
  };

  const getSignalColor = (pct) => {
    if (pct >= 75) return 'bg-emerald-500';
    if (pct >= 50) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  const copyToClipboard = (text, key) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(latestScan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wifi-scan-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const status = getIndexStatus(latestScan.interferenceIndex);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Wifi className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Wi-Fi Signal Interference Analyzer
              </h1>
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <span className={`inline-block w-2 h-2 rounded-full ${autoScan ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                {autoScan ? 'Auto-scanning every 5s' : 'Simulated RF telemetry ready'} · Last scan: {latestScan.timeLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Auto-Scan Toggle */}
            <button
              onClick={() => setAutoScan((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border transition-all ${
                autoScan
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className={`w-8 h-4.5 rounded-full relative transition-colors flex items-center px-0.5 ${autoScan ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                <span className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm transform transition-transform ${autoScan ? 'translate-x-3.5' : 'translate-x-0'}`} />
              </span>
              Auto-Scan (5s)
            </button>

            {/* Run Live Scan Button */}
            <button
              onClick={triggerScan}
              disabled={isScanning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-medium shadow-sm transition-colors disabled:opacity-70"
            >
              <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
              {isScanning ? 'Scanning...' : 'Run Live Scan'}
            </button>

            {/* View Project Code / Export */}
            <button
              onClick={() => setShowCodeModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium shadow-sm transition-colors"
            >
              <Code2 className="w-4 h-4" />
              <span className="hidden sm:inline">Project Code & Export</span>
              <span className="sm:hidden">Code</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Top KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Interference Index */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Interference Index
              </span>
              <div className="p-2 rounded-lg bg-slate-100 text-slate-600">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">
                {latestScan.interferenceIndex}
              </span>
              <span className="text-sm font-medium text-slate-400">/ 100</span>
            </div>
            <div className="mt-3">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${status.bg} ${status.color} ${status.border}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                {status.label}
              </span>
            </div>
          </div>

          {/* Detected Access Points */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Detected Access Points
              </span>
              <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
                <Radio className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">
                {latestScan.networkCount}
              </span>
              <span className="text-sm font-medium text-slate-400">APs active</span>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {latestScan.networks.filter((n) => n.band === '2.4 GHz').length} on 2.4 GHz ·{' '}
              {latestScan.networks.filter((n) => n.band === '5 GHz').length} on 5 GHz
            </p>
          </div>

          {/* Most Congested Channel */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Most Congested Channel
              </span>
              <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">
                Ch {channelStats.mostCongested?.channel}
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                {channelStats.mostCongested?.band}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {channelStats.mostCongested?.count} overlapping networks detected
            </p>
          </div>

          {/* Recommended Best Channel */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recommended Channel
              </span>
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-emerald-700">
                Ch {channelStats.bestChannel?.channel}
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                {channelStats.bestChannel?.band}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {channelStats.bestChannel?.note}
            </p>
          </div>
        </section>

        {/* Interactive Filter & Search Toolbar */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
            {['All', '2.4 GHz', '5 GHz'].map((band) => (
              <button
                key={band}
                onClick={() => setBandFilter(band)}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                  bandFilter === band
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {band}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SSID, BSSID, or channel..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
          </div>
        </section>

        {/* Charts Row */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Interference Trend Line Chart */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Interference Trend</h2>
                <p className="text-xs text-slate-500">Rolling history of last {scanHistory.length} scans (max 15)</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                Live Index
              </span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={scanHistory} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px'
                    }}
                    formatter={(val) => [`${val} / 100`, 'Interference Index']}
                  />
                  <ReferenceLine y={60} stroke="#f43f5e" strokeDasharray="4 4" label={{ value: 'High', position: 'insideTopRight', fill: '#e11d48', fontSize: 10 }} />
                  <ReferenceLine y={30} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Mod', position: 'insideTopRight', fill: '#d97706', fontSize: 10 }} />
                  <Line
                    type="monotone"
                    dataKey="interferenceIndex"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#2563eb', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 6, fill: '#1d4ed8' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Channel Congestion Bar Chart */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Channel Congestion</h2>
                <p className="text-xs text-slate-500">
                  Access points per channel · Emerald bars mark 2.4 GHz non-overlapping (1, 6, 11)
                </p>
              </div>
              <div className="hidden sm:flex items-center gap-3 text-[11px] font-medium text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Ch 1/6/11
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Overlap
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> 5 GHz
                </span>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={channelStats.chartData} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px'
                    }}
                    formatter={(value, name, props) => [
                      `${value} AP(s)`,
                      props.payload.isNonOverlapping
                        ? `${props.payload.band} (Non-overlapping)`
                        : props.payload.band
                    ]}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={42}>
                    {channelStats.chartData.map((entry, idx) => (
                      <Cell
                        key={`cell-${idx}`}
                        fill={
                          entry.band === '5 GHz'
                            ? '#3b82f6'
                            : entry.isNonOverlapping
                            ? '#10b981'
                            : '#f59e0b'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Detected Access Points Table */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Detected Access Points</h2>
              <p className="text-xs text-slate-500">
                Showing {filteredNetworks.length} of {latestScan.networkCount} networks · Click column headers to sort
              </p>
            </div>
            <button
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors w-fit"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {[
                    { key: 'ssid', label: 'SSID' },
                    { key: 'bssid', label: 'BSSID' },
                    { key: 'band', label: 'Band' },
                    { key: 'channel', label: 'Channel' },
                    { key: 'signalPercent', label: 'Signal %' },
                    { key: 'rssiDbm', label: 'RSSI (dBm)' },
                    { key: 'impactScore', label: 'Interference Impact' }
                  ].map((col) => (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      className="px-5 py-3 cursor-pointer hover:bg-slate-100 transition-colors select-none whitespace-nowrap"
                    >
                      <span className="inline-flex items-center gap-1">
                        {col.label}
                        <ArrowUpDown className={`w-3 h-3 ${sortConfig.key === col.key ? 'text-blue-600' : 'text-slate-400'}`} />
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredNetworks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      <Info className="w-5 h-5 mx-auto mb-2 text-slate-400" />
                      No access points match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredNetworks.map((net) => {
                    const impactBadge =
                      net.impactLevel === 'High'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : net.impactLevel === 'Moderate'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                    return (
                      <tr key={net.bssid} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-5 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Signal className="w-4 h-4 text-slate-400" />
                            <span>{net.ssid}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {net.bssid}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                              net.band === '5 GHz'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {net.band}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 font-medium text-slate-700 whitespace-nowrap">
                          Ch {net.channel}
                          {net.band === '2.4 GHz' && NON_OVERLAPPING_24.includes(net.channel) && (
                            <CheckCircle2 className="w-3.5 h-3.5 inline ml-1.5 text-emerald-500" title="Non-overlapping channel" />
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2.5 min-w-[120px]">
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${getSignalColor(net.signalPercent)}`}
                                style={{ width: `${net.signalPercent}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold text-slate-700 w-9 text-right">
                              {net.signalPercent}%
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                          {net.rssiDbm} dBm
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${impactBadge}`}>
                            {net.impactScore} pts · {net.impactLevel}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Export / View Project Code Modal */}
      {showCodeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-4xl max-h-[85vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Project Source Code & Export</h3>
                <p className="text-xs text-slate-500">
                  Copy the local Python scanner or Node.js/MongoDB backend to connect real Windows `netsh` telemetry
                </p>
              </div>
              <button
                onClick={() => setShowCodeModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="px-6 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1">
                <button
                  onClick={() => setActiveCodeTab('python')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                    activeCodeTab === 'python'
                      ? 'border-blue-600 text-blue-700 bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Terminal className="w-4 h-4" />
                  scanner.py
                </button>
                <button
                  onClick={() => setActiveCodeTab('node')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                    activeCodeTab === 'node'
                      ? 'border-blue-600 text-blue-700 bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Server className="w-4 h-4" />
                  server.js
                </button>
                <button
                  onClick={() => setActiveCodeTab('json')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                    activeCodeTab === 'json'
                      ? 'border-blue-600 text-blue-700 bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Download className="w-4 h-4" />
                  Latest Scan JSON
                </button>
              </div>

              <div className="flex items-center gap-2 pb-2">
                {activeCodeTab === 'json' && (
                  <button
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .json
                  </button>
                )}
                <button
                  onClick={() =>
                    copyToClipboard(
                      activeCodeTab === 'python'
                        ? PYTHON_SCANNER_CODE
                        : activeCodeTab === 'node'
                        ? NODE_BACKEND_CODE
                        : JSON.stringify(latestScan, null, 2),
                      activeCodeTab
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors"
                >
                  {copiedKey === activeCodeTab ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Code
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Code Viewer */}
            <div className="flex-1 overflow-auto bg-slate-950 p-5">
              <pre className="text-xs font-mono text-slate-100 leading-relaxed whitespace-pre">
                {activeCodeTab === 'python'
                  ? PYTHON_SCANNER_CODE
                  : activeCodeTab === 'node'
                  ? NODE_BACKEND_CODE
                  : JSON.stringify(latestScan, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
