const { createCanvas } = require("canvas");
const GIFEncoder = require("gif-encoder-2");
const fs = require("fs-extra");
const os = require("os");
const { execSync } = require("child_process");

const W = 860, H = 1070;
const FRAMES = 30, DELAY = 60;
const ROW = 42;

const BG = "#f2f2f7", CARD = "#ffffff", SEP = "#e5e5ea", TRACK = "#e5e5ea";
const TEXT = "#000000", LABEL = "#8e8e93";
const BLUE = "#007aff", GREEN = "#34c759", ORANGE = "#ff9500", RED = "#ff3b30";

function formatBytes(bytes) {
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

function detectHost() {
  const e = process.env;
  if (e.RAILWAY_ENVIRONMENT_NAME || e.RAILWAY_PROJECT_NAME) return { provider: "Railway", name: e.RAILWAY_PROJECT_NAME || os.hostname() };
  if (e.RENDER) return { provider: "Render", name: e.RENDER_SERVICE_NAME || os.hostname() };
  if (e.REPL_ID || e.REPL_SLUG) return { provider: "Replit", name: e.REPL_SLUG || os.hostname() };
  if (e.VERCEL) return { provider: "Vercel", name: e.VERCEL_URL || os.hostname() };
  if (e.KOYEB_APP_NAME || e.KOYEB_SERVICE_NAME) return { provider: "Koyeb", name: e.KOYEB_APP_NAME || os.hostname() };
  if (e.DYNO) return { provider: "Heroku", name: e.DYNO };
  if ((e.PREFIX || "").includes("com.termux")) return { provider: "Termux (Android)", name: os.hostname() };
  if (process.platform === "win32") return { provider: "Windows PC", name: os.hostname() };
  return { provider: "VPS / Local", name: os.hostname() };
}

// MongoDB check. অন্য DB হলে এই function বদলান।
async function dbInfo() {
  let mongoose;
  try {
    mongoose = require("mongoose");
  } catch (_) {
    return { status: "Not detected", ping: "-", name: "-" };
  }
  const c = mongoose.connection;
  const states = { 0: "Disconnected", 1: "Connected", 2: "Connecting", 3: "Disconnecting" };
  const status = states[c.readyState] || "Unknown";
  let ping = "-";
  if (c.readyState === 1) {
    try {
      const t0 = Date.now();
      await Promise.race([
        c.db.admin().ping(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 2000))
      ]);
      ping = `${Date.now() - t0} ms`;
    } catch (_) {
      ping = "timeout";
    }
  }
  return { status, ping, name: c.name || "-" };
}

async function getStats() {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const usedMem = totalMem - os.freemem();
  const ramPercent = Math.round((usedMem / totalMem) * 100);
  const loadAvg = os.loadavg()[0];
  const disk = getDisk();
  const host = detectHost();
  const db = await dbInfo();

  return {
    host: host.name,
    provider: host.provider,
    platform: `${os.platform()} (${os.arch()})`,
    serverUptime: fmtTime(os.uptime()),
    botUptime: fmtTime(process.uptime()),
    pid: process.pid,
    nodeVer: process.version,
    botMem: formatBytes(process.memoryUsage().rss),
    cpuModel: cpus.length ? cpus[0].model.replace(/\s+/g, " ").slice(0, 30) : "Unknown",
    cores: cpus.length,
    loadStr: loadAvg.toFixed(2),
    ramStr: `${formatBytes(usedMem)} / ${formatBytes(totalMem)}`,
    ramPercent,
    diskStr: disk ? `${formatGB(disk.used)} / ${formatGB(disk.total)}` : "N/A",
    diskPercent: disk ? disk.percent : 0,
    db
  };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clamp(v) {
  return Math.min(Math.max(v, 0), 1);
}

function easeOut(p) {
  return 1 - Math.pow(1 - p, 3);
}

function text(ctx, str, x, y, o = {}) {
  ctx.save();
  ctx.font = `${o.weight || "normal"} ${o.size || 15}px sans-serif`;
  ctx.fillStyle = o.color || TEXT;
  ctx.textAlign = o.align || "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(String(str), x, y);
  ctx.restore();
}

function card(ctx, x, y, w, h, r = 20) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.07)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = CARD;
  rr(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();
}

function ring(ctx, cx, cy, r, progress, color) {
  ctx.save();
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.strokeStyle = TRACK;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  if (progress > 0) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(progress));
    ctx.stroke();
  }
  ctx.restore();
}

function group(ctx, x, y, w, rows) {
  const h = rows.length * ROW;
  card(ctx, x, y, w, h, 16);
  rows.forEach((row, i) => {
    const ry = y + i * ROW;
    text(ctx, row.l, x + 18, ry + 26, { size: 16 });
    text(ctx, row.v, x + w - 18, ry + 26, { size: 16, color: row.color || LABEL, align: "right" });
    if (i < rows.length - 1) {
      ctx.save();
      ctx.strokeStyle = SEP;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 18, ry + ROW);
      ctx.lineTo(x + w, ry + ROW);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function section(ctx, label, x, y) {
  text(ctx, label.toUpperCase(), x + 18, y, { size: 13, weight: "bold", color: LABEL });
}

function animate(ctx, p, dy, fn) {
  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(0, (1 - p) * dy);
  fn();
  ctx.restore();
}

function renderFrame(ctx, s, f) {
  const x01 = f / (FRAMES - 1);
  const st = (i) => easeOut(clamp(x01 * 1.5 - i * 0.12));
  const pulse = Math.sin((f / FRAMES) * Math.PI * 2);

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  text(ctx, "System", 32, 62, { size: 34, weight: "bold" });
  text(ctx, "Uptime Monitor · N1SA9EDITZ", 32, 88, { size: 14, color: LABEL });

  ctx.save();
  ctx.fillStyle = "#e8f8ec";
  rr(ctx, W - 160, 40, 136, 32, 16);
  ctx.fill();
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.arc(W - 142, 56, 5 + pulse * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  text(ctx, "Online", W - 128, 61, { size: 14, weight: "bold", color: GREEN });

  animate(ctx, st(0), 24, () => {
    card(ctx, 24, 108, 812, 140, 22);
    text(ctx, "HOST", 48, 138, { size: 12, weight: "bold", color: LABEL });
    text(ctx, s.host, 48, 170, { size: 26, weight: "bold" });
    text(ctx, `${s.provider} · ${s.platform}`, 48, 194, { size: 14, color: LABEL });
    text(ctx, `Uptime  ${s.serverUptime}`, 48, 226, { size: 14, weight: "bold", color: BLUE });

    text(ctx, "USERS", 580, 138, { size: 12, weight: "bold", color: LABEL });
    text(ctx, s.users, 580, 178, { size: 28, weight: "bold" });
    text(ctx, "THREADS", 706, 138, { size: 12, weight: "bold", color: LABEL });
    text(ctx, s.threads, 706, 178, { size: 28, weight: "bold" });
  });

  animate(ctx, st(1), 24, () => {
    const p = st(1);
    const items = [
      { x: 24, title: "Memory", pct: s.ramPercent, sub: s.ramStr, color: BLUE },
      { x: 438, title: "Disk", pct: s.diskPercent, sub: s.diskStr, color: GREEN }
    ];
    items.forEach((c) => {
      card(ctx, c.x, 264, 398, 180, 22);
      const cx = c.x + 98, cy = 354;
      ring(ctx, cx, cy, 58, (c.pct / 100) * p, c.color);
      text(ctx, `${Math.round(c.pct * p)}%`, cx, cy + 8, { size: 22, weight: "bold", align: "center" });
      text(ctx, c.title, c.x + 184, 322, { size: 18, weight: "bold" });
      text(ctx, c.sub, c.x + 184, 350, { size: 14, color: LABEL });
    });
  });

  animate(ctx, st(2), 24, () => {
    section(ctx, "Server", 24, 472);
    group(ctx, 24, 480, 812, [
      { l: "Uptime", v: s.serverUptime },
      { l: "CPU", v: `${s.cpuModel} (${s.cores})` },
      { l: "Load", v: s.loadStr, color: ORANGE },
      { l: "Platform", v: s.platform }
    ]);
  });

  animate(ctx, st(3), 24, () => {
    section(ctx, "Bot", 24, 680);
    group(ctx, 24, 688, 812, [
      { l: "Uptime", v: s.botUptime },
      { l: "PID", v: s.pid },
      { l: "Memory", v: s.botMem },
      { l: "Node.js", v: s.nodeVer }
    ]);
  });

  animate(ctx, st(4), 24, () => {
    section(ctx, "Database", 24, 888);
    const connected = s.db.status === "Connected";
    group(ctx, 24, 896, 812, [
      { l: "Status", v: s.db.status, color: connected ? GREEN : RED },
      { l: "Ping", v: s.db.ping },
      { l: "Name", v: s.db.name }
    ]);
  });

  text(ctx, "Developer: N1SA9EDITZ", W / 2, 1052, { size: 13, color: LABEL, align: "center" });
}

module.exports = {
  config: {
    name: "uptime3",
    aliases: ["upt3"],
    version: "2.1",
    usePrefix: false,
    author: "N1SA9",
    role: 0,
    shortDescription: { en: "iOS style system monitor." },
    longDescription: { en: "iOS style GIF with host, provider, DB status, RAM, disk, CPU, bot and server info." },
    category: "system",
    guide: { en: "uptime3" }
  },

  onStart: async function ({ api, event, usersData, threadsData }) {
    try {
      const allUsers = await usersData.getAll();
      const allThreads = await threadsData.getAll();
      const stats = await getStats();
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

      const gifPath = __dirname + `/uptime3_${Date.now()}.gif`;
      fs.writeFileSync(gifPath, encoder.out.getData());

      const caption = `🖥️ 𝗦𝗬𝗦𝗧𝗘𝗠 𝗠𝗢𝗡𝗜𝗧𝗢𝗥 𝟯\n\n🏠 𝗛𝗼𝘀𝘁: ${stats.host} (${stats.provider})\n🤖 𝗕𝗼𝘁: ${stats.botUptime}\n🖥️ 𝗦𝗲𝗿𝘃𝗲𝗿: ${stats.serverUptime}\n💾 𝗥𝗔𝗠: ${stats.ramStr} (${stats.ramPercent}%)\n💽 𝗗𝗶𝘀𝗸: ${stats.diskStr}\n🗄️ 𝗗𝗕: ${stats.db.status} (${stats.db.ping})\n👥 𝗨𝘀𝗲𝗿𝘀: ${stats.users}\n💬 𝗧𝗵𝗿𝗲𝗮𝗱𝘀: ${stats.threads}\n\n👨‍💻 𝗗𝗲𝘃𝗲𝗹𝗼𝗽𝗲𝗿: N1SA9EDITZ`;

      return api.sendMessage(
        { body: caption, attachment: fs.createReadStream(gifPath) },
        event.threadID,
        () => fs.unlinkSync(gifPath)
      );
    } catch (error) {
      console.error("Uptime3 Error:", error);
      api.sendMessage("❌ Uptime info fetch করতে সমস্যা হয়েছে।", event.threadID);
    }
  }
};