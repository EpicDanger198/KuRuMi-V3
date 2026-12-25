const { createCanvas } = require("canvas");
const GIFEncoder = require("gif-encoder-2");
const fs = require("fs-extra");
const os = require("os");
const { execSync } = require("child_process");

const W = 860, H = 540;
const FRAMES = 30, DELAY = 60;

const BG = "#070714";
const BG_GRID = "rgba(0,240,255,0.06)";
const CARD = "#11112a";
const CARD_BORDER = "rgba(0,240,255,0.45)";
const NEON_CYAN = "#00f0ff";
const NEON_PINK = "#ff2bd6";
const NEON_PURPLE = "#8a2bff";
const TEXT = "#e8f7ff";
const SUB = "#7fa8c9";
const TRACK = "#1b1b38";

const ramHistory = [];
const HISTORY_MAX = 30;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes.toFixed(0)} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function formatGB(gb) {
  if (gb < 1) return `${(gb * 1024).toFixed(0)} MB`;
  if (gb < 1024) return `${gb.toFixed(1)} GB`;
  return `${(gb / 1024).toFixed(2)} TB`;
}

function fmtTime(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return `${d}d ${h}h ${m}m ${s}s`;
}

function getDisk() {
  try {
    const out = execSync("df / --output=used,size -BGB 2>/dev/null | tail -1").toString().trim();
    const p = out.split(/\s+/);
    const used = parseFloat(p[0]);
    const total = parseFloat(p[1]);
    if (!isNaN(used) && !isNaN(total) && total > 0) {
      return { used, total, percent: Math.round((used / total) * 100) };
    }
  } catch (_) {}
  return null;
}

function getStats() {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const usedMem = totalMem - os.freemem();
  const ramPercent = Math.round((usedMem / totalMem) * 100);

  const loadAvg = os.loadavg()[0];
  const loadPercent = cpus.length ? Math.min(Math.round((loadAvg / cpus.length) * 100), 100) : 0;

  const disk = getDisk();
  const procMem = process.memoryUsage().rss;

  ramHistory.push(ramPercent);
  if (ramHistory.length > HISTORY_MAX) ramHistory.shift();

  return {
    botUptime: fmtTime(process.uptime()),
    serverUptime: fmtTime(os.uptime()),
    nodeVer: process.version,
    platform: `${os.platform()} (${os.arch()})`,
    cpuModel: cpus.length ? `${cpus[0].model.replace(/\s+/g, " ")}` : "Unknown",
    cores: cpus.length,
    loadStr: loadAvg.toFixed(2),
    loadPercent,
    usedStr: formatBytes(usedMem),
    totalStr: formatBytes(totalMem),
    ramPercent,
    diskUsedStr: disk ? formatGB(disk.used) : "N/A",
    diskTotalStr: disk ? formatGB(disk.total) : "N/A",
    diskPercent: disk ? disk.percent : 0,
    procMemStr: formatBytes(procMem),
    history: ramHistory.length >= 2 ? [...ramHistory] : [ramPercent, ramPercent]
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function neonCard(ctx, x, y, w, h, r) {
  ctx.save();
  ctx.fillStyle = CARD;
  ctx.shadowColor = "rgba(0,240,255,0.35)";
  ctx.shadowBlur = 18;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = CARD_BORDER;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.restore();
}

function track(ctx, x, y, w, h, r) {
  ctx.save();
  ctx.fillStyle = TRACK;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();
}

function neonBar(ctx, x, y, w, h, pct, progress) {
  track(ctx, x, y, w, h, h / 2);
  const fillW = Math.max(h, (w * pct / 100) * progress);
  const g = ctx.createLinearGradient(x, 0, x + fillW, 0);
  g.addColorStop(0, NEON_CYAN);
  g.addColorStop(1, NEON_PINK);
  ctx.save();
  ctx.shadowColor = NEON_PINK;
  ctx.shadowBlur = 12;
  ctx.fillStyle = g;
  roundRect(ctx, x, y, fillW, h, h / 2);
  ctx.fill();
  ctx.restore();
}

function ring(ctx, cx, cy, r, pct, progress, text) {
  ctx.save();
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.strokeStyle = TRACK;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const end = -Math.PI / 2 + Math.PI * 2 * (pct / 100) * progress;
  const g = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  g.addColorStop(0, NEON_CYAN);
  g.addColorStop(1, NEON_PINK);
  ctx.strokeStyle = g;
  ctx.shadowColor = NEON_CYAN;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, end);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = TEXT;
  ctx.shadowColor = NEON_CYAN;
  ctx.shadowBlur = 8;
  ctx.font = "bold 18px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${Math.round(pct * progress)}%`, cx, cy);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, cx, cy + r + 22);
  ctx.restore();
}

function spark(ctx, x, y, w, h, data, progress) {
  track(ctx, x, y, w, h, 12);
  const count = Math.max(2, Math.floor(data.length * progress));
  const pts = [];
  for (let i = 0; i < count; i++) {
    const px = x + 10 + (i / (data.length - 1)) * (w - 20);
    const py = y + h - 8 - (data[i] / 100) * (h - 16);
    pts.push([px, py]);
  }
  ctx.save();
  const fill = ctx.createLinearGradient(0, y, 0, y + h);
  fill.addColorStop(0, "rgba(255,43,214,0.35)");
  fill.addColorStop(1, "rgba(138,43,255,0)");
  ctx.beginPath();
  ctx.moveTo(pts[0][0], y + h - 8);
  pts.forEach(([px, py]) => ctx.lineTo(px, py));
  ctx.lineTo(pts[pts.length - 1][0], y + h - 8);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  const stroke = ctx.createLinearGradient(x, 0, x + w, 0);
  stroke.addColorStop(0, NEON_CYAN);
  stroke.addColorStop(1, NEON_PINK);
  ctx.strokeStyle = stroke;
  ctx.shadowColor = NEON_PINK;
  ctx.shadowBlur = 8;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.stroke();

  const [lx, ly] = pts[pts.length - 1];
  ctx.fillStyle = NEON_CYAN;
  ctx.shadowColor = NEON_CYAN;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(lx, ly, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function label(ctx, text, x, y) {
  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}

function value(ctx, text, x, y, size = 18) {
  ctx.save();
  ctx.fillStyle = TEXT;
  ctx.shadowColor = "rgba(0,240,255,0.5)";
  ctx.shadowBlur = 6;
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function grid(ctx, offset) {
  ctx.save();
  ctx.strokeStyle = BG_GRID;
  ctx.lineWidth = 1;
  for (let x = -40 + (offset % 40); x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = -40 + (offset % 40); y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}

function renderFrame(ctx, s, f) {
  const t = f / FRAMES;
  const twoPi = Math.PI * 2;
  const ease = 1 - Math.pow(1 - Math.min(t * 1.5, 1), 3);

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  grid(ctx, t * 40);

  const hx = 26, hy = 22, hw = W - 52, hh = 70;
  neonCard(ctx, hx, hy, hw, hh, 20);
  ctx.save();
  roundRect(ctx, hx, hy, hw, hh, 20);
  ctx.clip();
  const sweep = (t * (hw + 200)) % (hw + 200) - 100;
  const sg = ctx.createLinearGradient(hx + sweep - 60, 0, hx + sweep + 60, 0);
  sg.addColorStop(0, "rgba(255,43,214,0)");
  sg.addColorStop(0.5, "rgba(255,43,214,0.25)");
  sg.addColorStop(1, "rgba(255,43,214,0)");
  ctx.fillStyle = sg;
  ctx.fillRect(hx, hy, hw, hh);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = NEON_CYAN;
  ctx.shadowColor = NEON_CYAN;
  ctx.shadowBlur = 16;
  ctx.font = "bold 24px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("UPTIME DASHBOARD", hx + 26, hy + 44);
  ctx.restore();

  const pulse = 6 + Math.sin(t * twoPi) * 2;
  ctx.save();
  ctx.fillStyle = NEON_PINK;
  ctx.shadowColor = NEON_PINK;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(hx + hw - 34, hy + hh / 2, pulse, 0, twoPi);
  ctx.fill();
  ctx.restore();

  const cw = 255, ch = 150, gap = 18;
  const startX = (W - (cw * 3 + gap * 2)) / 2;
  const rows = [110, 278];

  const cards = [
    { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
    { col: 0, row: 1 }, { col: 1, row: 1 }, { col: 2, row: 1 }
  ];

  cards.forEach((c, i) => {
    const x = startX + c.col * (cw + gap);
    const y = rows[c.row];
    const phase = t * twoPi + i * 0.9;
    const bob = Math.sin(phase) * 3;
    const ry = Math.sin(phase) * 0.045;
    const cx = x + cw / 2, cy = y + ch / 2 + bob;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.transform(1, ry, -ry * 0.4, 1 - Math.abs(ry) * 0.25, 0, 0);
    ctx.translate(-cx, -cy);

    const cy0 = y + bob;
    neonCard(ctx, x, cy0, cw, ch, 20);
    const px = x + 20;

    if (i === 0) {
      label(ctx, "Bot Uptime", px, cy0 + 32);
      value(ctx, s.botUptime, px, cy0 + 70, 18);
      label(ctx, "Node.js", px, cy0 + 110);
      value(ctx, s.nodeVer, px, cy0 + 130, 14);
    } else if (i === 1) {
      label(ctx, "Server Uptime", px, cy0 + 32);
      value(ctx, s.serverUptime, px, cy0 + 70, 18);
      label(ctx, "System", px, cy0 + 110);
      value(ctx, s.platform, px, cy0 + 130, 14);
    } else if (i === 2) {
      ring(ctx, px + 48, cy0 + 70, 38, s.ramPercent, ease, "RAM");
      label(ctx, "Used", px + 110, cy0 + 50);
      value(ctx, s.usedStr, px + 110, cy0 + 70, 14);
      label(ctx, "Total", px + 110, cy0 + 100);
      value(ctx, s.totalStr, px + 110, cy0 + 120, 14);
    } else if (i === 3) {
      ring(ctx, px + 48, cy0 + 70, 38, s.diskPercent, ease, "DISK");
      label(ctx, "Used", px + 110, cy0 + 50);
      value(ctx, s.diskUsedStr, px + 110, cy0 + 70, 14);
      label(ctx, "Total", px + 110, cy0 + 100);
      value(ctx, s.diskTotalStr, px + 110, cy0 + 120, 14);
    } else if (i === 4) {
      label(ctx, "CPU", px, cy0 + 32);
      value(ctx, s.cpuModel.slice(0, 28), px, cy0 + 54, 13);
      label(ctx, `Load ${s.loadStr}  ·  ${s.cores} cores`, px, cy0 + 88);
      neonBar(ctx, px, cy0 + 100, cw - 40, 14, s.loadPercent, ease);
      value(ctx, `${Math.round(s.loadPercent * ease)}%`, px, cy0 + 136, 13);
    } else {
      label(ctx, "Users", px, cy0 + 32);
      value(ctx, String(s.users), px, cy0 + 72, 28);
      label(ctx, "Threads", px + 115, cy0 + 32);
      value(ctx, String(s.threads), px + 115, cy0 + 72, 28);
      label(ctx, "Bot memory", px, cy0 + 112);
      value(ctx, s.procMemStr, px, cy0 + 132, 14);
    }
    ctx.restore();
  });

  const sx = 26, sy = 446, sw = W - 52, sh = 60;
  neonCard(ctx, sx, sy, sw, sh, 16);
  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("RAM TREND (LIVE)", sx + 20, sy + 22);
  ctx.restore();
  spark(ctx, sx + 170, sy + 10, sw - 190, sh - 20, s.history, ease);

  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "13px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Developer: N1SA9EDITZ", 30, H - 16);
  ctx.textAlign = "right";
  ctx.fillStyle = NEON_PINK;
  ctx.fillText("Powered by N1SA9", W - 30, H - 16);
  ctx.restore();
}

module.exports = {
  config: {
    name: "uptime2",
    aliases: ["upt2"],
    version: "1.1",
    usePrefix: false,
    author: "N1SA9",
    role: 0,
    shortDescription: { en: "Neon dark uptime dashboard v2." },
    longDescription: { en: "Dark neon animated GIF dashboard with live RAM trend, CPU, disk, users and threads." },
    category: "system",
    guide: { en: "uptime2" }
  },

  onStart: async function ({ api, event, usersData, threadsData }) {
    try {
      const allUsers = await usersData.getAll();
      const allThreads = await threadsData.getAll();
      const stats = getStats();
      stats.users = allUsers.length;
      stats.threads = allThreads.length;

      const canvas = createCanvas(W, H);
      const ctx = canvas.getContext("2d");

      const encoder = new GIFEncoder(W, H);
      encoder.setDelay(DELAY);
      encoder.setQuality(10);
      encoder.setRepeat(0);
      encoder.start();

      for (let f = 0; f < FRAMES; f++) {
        renderFrame(ctx, stats, f);
        encoder.addFrame(ctx);
      }
      encoder.finish();

      const gifPath = __dirname + `/uptime2_${Date.now()}.gif`;
      fs.writeFileSync(gifPath, encoder.out.getData());

      const caption = `📊 𝗨𝗣𝗧𝗜𝗠𝗘 𝗗𝗔𝗦𝗛𝗕𝗢𝗔𝗥𝗗 𝟮\n\n🤖 𝗕𝗼𝘁: ${stats.botUptime}\n🖥️ 𝗦𝗲𝗿𝘃𝗲𝗿: ${stats.serverUptime}\n💾 𝗥𝗔𝗠: ${stats.usedStr} / ${stats.totalStr} (${stats.ramPercent}%)\n💽 𝗗𝗶𝘀𝗸: ${stats.diskUsedStr} / ${stats.diskTotalStr}\n👥 𝗨𝘀𝗲𝗿𝘀: ${stats.users}\n💬 𝗧𝗵𝗿𝗲𝗮𝗱𝘀: ${stats.threads}\n\n👨‍💻 𝗗𝗲𝘃𝗲𝗹𝗼𝗽𝗲𝗿: N1SA9EDITZ`;

      return api.sendMessage(
        { body: caption, attachment: fs.createReadStream(gifPath) },
        event.threadID,
        () => fs.unlinkSync(gifPath)
      );
    } catch (error) {
      console.error("Uptime2 Error:", error);
      api.sendMessage("❌ Uptime info fetch করতে সমস্যা হয়েছে।", event.threadID);
    }
  }
};