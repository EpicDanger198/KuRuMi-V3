const { createCanvas } = require("canvas");
const GIFEncoder = require("gif-encoder-2");
const fs = require("fs-extra");
const os = require("os");
const { execSync } = require("child_process");

const W = 820, H = 500;
const FRAMES = 36, DELAY = 70;
const TEXT = "#ffffff";
const SUB = "rgba(255,255,255,0.72)";
const A1 = "#4facfe", A2 = "#00f2fe", A3 = "#f093fb";

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes.toFixed(1)} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes < 1024 ** 4) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${(bytes / 1024 ** 4).toFixed(2)} TB`;
}

function formatDiskGB(gb) {
  if (gb < 1) return `${(gb * 1024).toFixed(1)} MB`;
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

  return {
    botUptime: fmtTime(process.uptime()),
    serverUptime: fmtTime(os.uptime()),
    cpuModel: cpus.length ? `${cpus[0].model.replace(/\s+/g, " ")} (${cpus.length} cores)` : "Unknown",
    loadStr: loadAvg.toFixed(2),
    loadPercent,
    usedStr: formatBytes(usedMem),
    totalStr: formatBytes(totalMem),
    ramPercent,
    diskUsedStr: disk ? formatDiskGB(disk.used) : "N/A",
    diskTotalStr: disk ? formatDiskGB(disk.total) : "N/A",
    diskPercent: disk ? disk.percent : 0,
    procMemStr: formatBytes(process.memoryUsage().rss),
    platform: `${os.platform()} (${os.arch()})`,
    nodeVer: process.version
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

function drawBackground(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1e1b4b");
  g.addColorStop(0.5, "#0f2b4a");
  g.addColorStop(1, "#2a0f3d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const blobs = [
    { x: 150, y: 120, r: 180, c: "rgba(79,172,254,0.55)", dx: 40, dy: 30 },
    { x: 680, y: 380, r: 200, c: "rgba(240,147,251,0.45)", dx: -50, dy: 25 },
    { x: 620, y: 80, r: 140, c: "rgba(0,242,254,0.35)", dx: 30, dy: -40 }
  ];
  const twoPi = Math.PI * 2;
  blobs.forEach((b, i) => {
    const bx = b.x + Math.cos(t * twoPi + i) * b.dx;
    const by = b.y + Math.sin(t * twoPi + i) * b.dy;
    const rg = ctx.createRadialGradient(bx, by, 0, bx, by, b.r);
    rg.addColorStop(0, b.c);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  });
}

function glassCard(ctx, x, y, w, h, r) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.shadowColor = "transparent";
  const shine = ctx.createLinearGradient(0, y, 0, y + h);
  shine.addColorStop(0, "rgba(255,255,255,0.22)");
  shine.addColorStop(0.5, "rgba(255,255,255,0.02)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = shine;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = 1.2;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.restore();
}

function track(ctx, x, y, w, h, r) {
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, pct, progress) {
  track(ctx, x, y, w, h, h / 2);
  const fillW = Math.max(h, (w * pct / 100) * progress);
  const g = ctx.createLinearGradient(x, 0, x + fillW, 0);
  g.addColorStop(0, A2);
  g.addColorStop(1, A3);
  ctx.save();
  ctx.fillStyle = g;
  roundRect(ctx, x, y, fillW, h, h / 2);
  ctx.fill();
  ctx.restore();
}

function drawRing(ctx, cx, cy, r, pct, progress, text) {
  ctx.save();
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const end = -Math.PI / 2 + Math.PI * 2 * (pct / 100) * progress;
  const g = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  g.addColorStop(0, A1);
  g.addColorStop(1, A3);
  ctx.strokeStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, end);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = TEXT;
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
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function renderFrame(ctx, s, f) {
  const t = f / FRAMES;
  const twoPi = Math.PI * 2;
  const ease = 1 - Math.pow(1 - Math.min(t * 1.6, 1), 3);

  drawBackground(ctx, t);

  const hx = 30, hy = 24, hw = W - 60, hh = 78;
  glassCard(ctx, hx, hy, hw, hh, 22);
  ctx.save();
  ctx.fillStyle = TEXT;
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("UPTIME DASHBOARD", hx + 28, hy + 46);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = A2;
  ctx.shadowColor = A2;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(hx + hw - 40, hy + 39, 7 + Math.sin(t * twoPi) * 2, 0, twoPi);
  ctx.fill();
  ctx.restore();

  const cw = 230, ch = 150, gap = 24;
  const startX = 30, rows = [126, 300];
  const cards = [
    { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
    { col: 0, row: 1 }, { col: 1, row: 1 }, { col: 2, row: 1 }
  ];

  cards.forEach((c, i) => {
    const x = startX + c.col * (cw + gap);
    const y = rows[c.row];
    const phase = t * twoPi + i * 0.8;
    const bob = Math.sin(phase) * 4;
    const ry = Math.sin(phase) * 0.05;
    const cx = x + cw / 2, cy = y + ch / 2 + bob;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.transform(1, ry, -ry * 0.4, 1 - Math.abs(ry) * 0.3, 0, 0);
    ctx.translate(-cx, -cy);

    const y0 = y + bob;
    glassCard(ctx, x, y0, cw, ch, 20);
    const px = x + 22;

    if (i === 0) {
      label(ctx, "Bot Uptime", px, y0 + 36);
      value(ctx, s.botUptime, px, y0 + 80, 20);
      label(ctx, "Node.js", px, y0 + 116);
      value(ctx, s.nodeVer, px, y0 + 136, 14);
    } else if (i === 1) {
      label(ctx, "Server Uptime", px, y0 + 36);
      value(ctx, s.serverUptime, px, y0 + 80, 20);
      label(ctx, "System", px, y0 + 116);
      value(ctx, s.platform, px, y0 + 136, 14);
    } else if (i === 2) {
      drawRing(ctx, px + 48, y0 + 75, 38, s.ramPercent, ease, "RAM");
      label(ctx, "Used", px + 110, y0 + 56);
      value(ctx, s.usedStr, px + 110, y0 + 76, 14);
      label(ctx, "Total", px + 110, y0 + 106);
      value(ctx, s.totalStr, px + 110, y0 + 126, 14);
    } else if (i === 3) {
      drawRing(ctx, px + 48, y0 + 75, 38, s.diskPercent, ease, "DISK");
      label(ctx, "Used", px + 110, y0 + 56);
      value(ctx, s.diskUsedStr, px + 110, y0 + 76, 14);
      label(ctx, "Total", px + 110, y0 + 106);
      value(ctx, s.diskTotalStr, px + 110, y0 + 126, 14);
    } else if (i === 4) {
      label(ctx, "CPU", px, y0 + 36);
      value(ctx, s.cpuModel.slice(0, 26), px, y0 + 60, 13);
      label(ctx, `Load ${s.loadStr}`, px, y0 + 100);
      drawBar(ctx, px, y0 + 114, cw - 44, 14, s.loadPercent, ease);
    } else {
      label(ctx, "Users", px, y0 + 36);
      value(ctx, String(s.users), px, y0 + 74, 28);
      label(ctx, "Threads", px + 110, y0 + 36);
      value(ctx, String(s.threads), px + 110, y0 + 74, 28);
      label(ctx, "Bot memory", px, y0 + 116);
      value(ctx, s.procMemStr, px, y0 + 136, 14);
    }
    ctx.restore();
  });

  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "14px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Developer: N1SA9EDITZ", 34, H - 22);
  ctx.textAlign = "right";
  ctx.fillText("Powered by N1SA9", W - 34, H - 22);
  ctx.restore();
}

module.exports = {
  config: {
    name: "uptime",
    aliases: ["upt", "up"],
    version: "4.1",
    usePrefix: false,
    author: "N1SA9",
    role: 0,
    shortDescription: { en: "Glass style animated uptime dashboard." },
    longDescription: { en: "Glassmorphism animated GIF dashboard with bot/server uptime, RAM, Disk, CPU, Users, Threads." },
    category: "system",
    guide: { en: "uptime" }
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

      const gifPath = __dirname + `/uptime_${Date.now()}.gif`;
      fs.writeFileSync(gifPath, encoder.out.getData());

      const caption = `📊 𝗨𝗣𝗧𝗜𝗠𝗘 𝗗𝗔𝗦𝗛𝗕𝗢𝗔𝗥𝗗\n\n🤖 𝗕𝗼𝘁: ${stats.botUptime}\n🖥️ 𝗦𝗲𝗿𝘃𝗲𝗿: ${stats.serverUptime}\n💾 𝗥𝗔𝗠: ${stats.usedStr} / ${stats.totalStr}\n💽 𝗗𝗶𝘀𝗸: ${stats.diskUsedStr} / ${stats.diskTotalStr}\n👥 𝗨𝘀𝗲𝗿𝘀: ${stats.users}\n💬 𝗧𝗵𝗿𝗲𝗮𝗱𝘀: ${stats.threads}\n\n👨‍💻 𝗗𝗲𝘃𝗲𝗹𝗼𝗽𝗲𝗿: N1SA9EDITZ`;

      return api.sendMessage(
        { body: caption, attachment: fs.createReadStream(gifPath) },
        event.threadID,
        () => fs.unlinkSync(gifPath)
      );
    } catch (error) {
      console.error("Uptime Error:", error);
      api.sendMessage("❌ Uptime info fetch করতে সমস্যা হয়েছে।", event.threadID);
    }
  }
};