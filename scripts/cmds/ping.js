const os = require("os");
const fs = require("fs-extra");
const path = require("path");
const { performance } = require("perf_hooks");
const { createCanvas } = require("canvas");

function reactMsg(api, messageID, emoji) {
  try {
    api.setMessageReaction(emoji, messageID, () => {}, true);
  } catch (_) {}
}

function unsendSafe(api, messageID) {
  if (!messageID) return;
  try {
    api.unsendMessage(messageID, () => {});
  } catch (_) {}
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${rem}s`);
  return parts.join(" ");
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function measureEventLoopLag(timeoutMs = 120) {
  return new Promise((resolve) => {
    const start = performance.now();
    setTimeout(() => {
      const lag = Math.max(0, Math.round(performance.now() - start - timeoutMs));
      resolve(lag);
    }, timeoutMs);
  });
}

function getPingTheme(ms) {
  if (ms <= 80) return { label: "ULTRA", color: "#22c55e", glow: "rgba(34,197,94,0.22)" };
  if (ms <= 220) return { label: "SMOOTH", color: "#38bdf8", glow: "rgba(56,189,248,0.22)" };
  if (ms <= 500) return { label: "MODERATE", color: "#f59e0b", glow: "rgba(245,158,11,0.22)" };
  return { label: "HIGH", color: "#ef4444", glow: "rgba(239,68,68,0.24)" };
}

async function renderWatchPingCanvas(data) {
  const width = 920;
  const height = 520;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "#070a10";
  ctx.fillRect(0, 0, width, height);

  const theme = getPingTheme(data.pingMs);

  // Outer watch bezel card
  drawRoundRect(ctx, 24, 20, width - 48, height - 40, 28);
  ctx.fillStyle = "#0e1420";
  ctx.fill();
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left circular speedometer / watch dial
  const cx = 245;
  const cy = 260;
  const radius = 172;

  const grad = ctx.createRadialGradient(cx, cy, 25, cx, cy, radius + 24);
  grad.addColorStop(0, theme.glow);
  grad.addColorStop(1, "rgba(7,10,16,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 24, 0, Math.PI * 2);
  ctx.fill();

  // Dial base
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#090d16";
  ctx.fill();
  ctx.lineWidth = 14;
  ctx.strokeStyle = "#1a2436";
  ctx.stroke();

  // Speedometer arc (135 deg to 405 deg)
  const startAngle = (135 * Math.PI) / 180;
  const sweep = (270 * Math.PI) / 180;
  const maxScale = 1000;
  const ratio = Math.min(1, Math.max(0.02, data.pingMs / maxScale));

  ctx.beginPath();
  ctx.arc(cx, cy, radius - 18, startAngle, startAngle + sweep * ratio);
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.strokeStyle = theme.color;
  ctx.stroke();

  // Tick marks around dial
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const ang = startAngle + sweep * t;
    const isMajor = i % 5 === 0;
    const rOuter = radius - 34;
    const rInner = rOuter - (isMajor ? 18 : 9);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
    ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
    ctx.lineWidth = isMajor ? 3 : 1.5;
    ctx.strokeStyle = isMajor ? "#cbd5e1" : "#475569";
    ctx.stroke();
  }

  // Needle
  const needleAng = startAngle + sweep * ratio;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleAng) * 18, cy - Math.sin(needleAng) * 18);
  ctx.lineTo(cx + Math.cos(needleAng) * (radius - 46), cy + Math.sin(needleAng) * (radius - 46));
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#f8fafc";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 9, 0, Math.PI * 2);
  ctx.fillStyle = theme.color;
  ctx.fill();

  // Center readout
  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 14px Arial";
  const topTag = theme.label;
  const topTagW = ctx.measureText(topTag).width;
  ctx.fillText(topTag, cx - topTagW / 2, cy - 42);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 54px Arial";
  const numStr = String(data.pingMs);
  const numW = ctx.measureText(numStr).width;
  ctx.fillText(numStr, cx - numW / 2, cy + 56);

  ctx.fillStyle = theme.color;
  ctx.font = "bold 18px Arial";
  const unitW = ctx.measureText("MS PING").width;
  ctx.fillText("MS PING", cx - unitW / 2, cy + 84);

  // Right telemetry panel
  const rx = 460;
  const rw = width - rx - 56;

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 28px Arial";
  ctx.fillText("KuRuMiV3 Watch", rx, 76);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "16px Arial";
  ctx.fillText(`Loop Lag: ${data.loopLag}ms  •  Node ${process.version}`, rx, 106);

  const cards = [
    { label: "UPTIME", value: data.uptime, accent: "#22c55e" },
    { label: "RAM RSS", value: data.rss, accent: "#38bdf8" },
    { label: "HEAP USED", value: data.heap, accent: "#a855f7" },
    { label: "COMMANDS", value: String(data.cmdCount), accent: "#f59e0b" }
  ];

  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = rx + col * (rw / 2 + 8);
    const y = 132 + row * 108;
    const w = rw / 2 - 8;
    const h = 94;

    drawRoundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = "#131c2e";
    ctx.fill();
    ctx.strokeStyle = "#24324a";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = c.accent;
    ctx.font = "bold 13px Arial";
    ctx.fillText(c.label, x + 16, y + 28);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 25px Arial";
    ctx.fillText(c.value, x + 16, y + 68);
  });

  // Bottom bar inside right panel
  const by = 360;
  drawRoundRect(ctx, rx, by, rw, 84, 14);
  ctx.fillStyle = "#131c2e";
  ctx.fill();
  ctx.strokeStyle = "#24324a";
  ctx.stroke();

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "16px Arial";
  ctx.fillText(`OS: ${os.platform()}/${os.arch()}  •  CPUs: ${os.cpus().length}`, rx + 18, by + 32);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "15px Arial";
  ctx.fillText(`Load: ${data.load1m}  •  Reply 'r' to refresh`, rx + 18, by + 62);

  return canvas.toBuffer("image/png");
}

async function sendWatchPing({ api, event, startTime, unsendMessageID }) {
  const loopLag = await measureEventLoopLag(100);
  const rttMs = startTime ? Math.max(1, Date.now() - startTime) : loopLag;
  const pingMs = Math.max(loopLag, Math.min(rttMs, 999));

  const mem = process.memoryUsage();
  const KuRuMi = global.KuRuMiV3 || {};
  const load = os.loadavg ? os.loadavg()[0] : 0;

  const data = {
    pingMs,
    loopLag,
    uptime: formatDuration(process.uptime()),
    rss: formatMB(mem.rss || 0),
    heap: formatMB(mem.heapUsed || 0),
    cmdCount: KuRuMi.commands?.size || 0,
    load1m: Number.isFinite(load) ? load.toFixed(2) : "0.00"
  };

  const cacheDir = path.join(__dirname, "cache");
  await fs.ensureDir(cacheDir);
  const outPath = path.join(cacheDir, `ping_watch_${Date.now()}.png`);

  const buf = await renderWatchPingCanvas(data);
  await fs.writeFile(outPath, buf);

  const theme = getPingTheme(pingMs);
  const body =
    `⌚ Ping: ${pingMs}ms (${theme.label}) | Lag: ${loopLag}ms\n` +
    `⏱️ Uptime: ${data.uptime} | 💾 RAM: ${data.rss}\n` +
    `Reply 'r' to refresh.`;

  if (!global.KuRuMiV3.onReply) global.KuRuMiV3.onReply = new Map();

  return api.sendMessage(
    { body, attachment: fs.createReadStream(outPath) },
    event.threadID,
    (err, sentInfo) => {
      setTimeout(() => fs.remove(outPath).catch(() => {}), 6000);

      if (!err && sentInfo?.messageID) {
        if (unsendMessageID) {
          unsendSafe(api, unsendMessageID);
          global.KuRuMiV3.onReply.delete(unsendMessageID);
        }
        global.KuRuMiV3.onReply.set(sentInfo.messageID, {
          commandName: "ping",
          messageID: sentInfo.messageID,
          author: event.senderID
        });
      }
    },
    event.messageID
  );
}

module.exports = {
  config: {
    name: "ping",
    aliases: ["latency", "p"],
    version: "2.0",
    author: "N1SA9",
    countDown: 3,
    role: 0,
    shortDescription: "Smartwatch speedometer bot ping canvas",
    longDescription: "Displays bot event-loop/RTT ping on a watch-style speedometer canvas with auto-unsend refresh",
    category: "utility",
    guide: "{pn}"
  },

  onStart: async function ({ api, event }) {
    const startTime = Date.now();
    reactMsg(api, event.messageID, "⏳");
    try {
      await sendWatchPing({ api, event, startTime });
      reactMsg(api, event.messageID, "✅");
    } catch (err) {
      reactMsg(api, event.messageID, "❌");
      return api.sendMessage(`❌ Ping error: ${err.message}`, event.threadID, event.messageID);
    }
  },

  onReply: async function ({ api, event, Reply }) {
    if (!Reply || Reply.commandName !== "ping") return;
    if (String(event.senderID) !== String(Reply.author)) return;

    const cmd = (event.body || "").trim().toLowerCase();
    if (cmd !== "r" && cmd !== "reload" && cmd !== "ping") return;

    const startTime = Date.now();
    reactMsg(api, event.messageID, "⏳");
    try {
      await sendWatchPing({
        api,
        event,
        startTime,
        unsendMessageID: Reply.messageID
      });
      reactMsg(api, event.messageID, "✅");
    } catch (err) {
      reactMsg(api, event.messageID, "❌");
      return api.sendMessage(`❌ Refresh error: ${err.message}`, event.threadID, event.messageID);
    }
  }
};
