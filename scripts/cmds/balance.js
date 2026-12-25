const { createCanvas, loadImage } = require("canvas");
const GIFEncoder = require("gif-encoder-2");
const fs = require("fs-extra");
const path = require("path");

const DELAY = 120, FRAMES = 12, SCALE = 2;
const BG = "#e0e5ec", LIGHT = "rgba(255,255,255,0.95)", DARK = "rgba(163,177,198,0.9)";
const TEXT = "#3d4166", SUB = "#7d82a3";
const ACCENT = "#6d5dfc", ACCENT2 = "#3ec5ff";
const MEDALS = ["#e0a100", "#9aa3b5", "#b87333"];

const TOP_DEFAULT = 5, TOP_MAX = 15, TAG_MAX = 3;
const CARD_W = 460, CARD_H = 300, CARD_GAP = 22;
const ROW_H = 84, BOARD_HEADER = 90, BOARD_FOOTER = 60;

const formatBoldSerif = (text) => {
  const map = {
    a: "𝐚", b: "𝐛", c: "𝐜", d: "𝐝", e: "𝐞", f: "𝐟", g: "𝐠", h: "𝐡", i: "𝐢", j: "𝐣",
    k: "𝐤", l: "𝐥", m: "𝐦", n: "𝐧", o: "𝐨", p: "𝐩", q: "𝐪", r: "𝐫", s: "𝐬", t: "𝐭",
    u: "𝐮", v: "𝐯", w: "𝐰", x: "𝐱", y: "𝐲", z: "𝐳",
    A: "𝐀", B: "𝐁", C: "𝐂", D: "𝐃", E: "𝐄", F: "𝐅", G: "𝐆", H: "𝐇", I: "𝐈", J: "𝐉",
    K: "𝐊", L: "𝐋", M: "𝐌", N: "𝐍", O: "𝐎", P: "𝐏", Q: "𝐐", R: "𝐑", S: "𝐒", T: "𝐓",
    U: "𝐔", V: "𝐕", W: "𝐖", X: "𝐗", Y: "𝐘", Z: "𝐙",
    "0": "𝟎", "1": "𝟏", "2": "𝟐", "3": "𝟑", "4": "𝟒", "5": "𝟓", "6": "𝟔", "7": "𝟕", "8": "𝟖", "9": "𝟗",
    "$": "$", ".": ".", ",": ",", ":": ":", "-": "-", " ": " "
  };
  return String(text).split("").map(c => map[c] || c).join("");
};

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

function formatMoney(n) {
  return "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
}

// UID থেকে virtual card number (display only)
function cardNumber(uid) {
  const digits = String(uid).replace(/\D/g, "").padStart(16, "0").slice(-16);
  return ("4" + digits.slice(1)).match(/.{1,4}/g).join(" ");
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

// Raised neumorphic surface
function neuCard(ctx, x, y, w, h, r, depth = 10) {
  ctx.save();
  ctx.fillStyle = BG;
  ctx.shadowColor = DARK;
  ctx.shadowOffsetX = depth;
  ctx.shadowOffsetY = depth;
  ctx.shadowBlur = depth * 2;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.shadowColor = LIGHT;
  ctx.shadowOffsetX = -depth;
  ctx.shadowOffsetY = -depth;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();
}

function fit(ctx, t, maxW) {
  let s = String(t ?? "");
  while (s.length > 1 && ctx.measureText(s).width > maxW) s = s.slice(0, -1);
  return s;
}

function text(ctx, str, x, y, o = {}) {
  ctx.save();
  ctx.font = o.font || "16px sans-serif";
  ctx.fillStyle = o.color || TEXT;
  ctx.textAlign = o.align || "left";
  ctx.textBaseline = "alphabetic";
  const s = o.maxW ? fit(ctx, str, o.maxW) : String(str);
  ctx.fillText(s, x, y);
  ctx.restore();
}

async function loadAvatar(url) {
  try { return await loadImage(url); } catch (_) { return null; }
}

function drawBg(ctx, W, H) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
}

function drawAvatar(ctx, img, cx, cy, r, initial) {
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, ACCENT);
  g.addColorStop(1, ACCENT2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = "#c9d0dc";
    ctx.fill();
    ctx.fillStyle = TEXT;
    ctx.font = `bold ${r}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(initial || "?").toUpperCase(), cx, cy);
  }
  ctx.restore();
}

async function encodeGif(W, H, drawFn) {
  const canvas = createCanvas(W * SCALE, H * SCALE);
  const ctx = canvas.getContext("2d");
  const encoder = new GIFEncoder(W * SCALE, H * SCALE);
  encoder.setDelay(DELAY);
  encoder.setQuality(10);
  encoder.setRepeat(0);
  encoder.start();
  for (let f = 0; f < FRAMES; f++) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W * SCALE, H * SCALE);
    ctx.scale(SCALE, SCALE);
    drawFn(ctx, f / FRAMES);
    encoder.addFrame(ctx);
  }
  encoder.finish();
  return encoder.out.getData();
}

function drawVirtualCard(ctx, c, x, y, p) {
  const w = CARD_W, h = CARD_H;
  const ease = 1 - Math.pow(1 - p, 3);

  neuCard(ctx, x, y, w, h, 24, 12);

  text(ctx, "KURUMI BANK", x + 26, y + 40, { font: "bold 18px sans-serif", color: ACCENT });
  text(ctx, `RANK #${c.rank}`, x + w - 26, y + 40, { font: "bold 15px sans-serif", color: ACCENT2, align: "right" });

  // chip
  ctx.save();
  const cg = ctx.createLinearGradient(x + 26, y + 62, x + 72, y + 98);
  cg.addColorStop(0, "#f5d67a");
  cg.addColorStop(1, "#d4a017");
  ctx.fillStyle = cg;
  roundRect(ctx, x + 26, y + 62, 46, 36, 6);
  ctx.fill();
  ctx.restore();

  // balance block (উপরে, নম্বরের সাথে মিশবে না)
  text(ctx, "AVAILABLE BALANCE", x + 26, y + 120, { font: "bold 12px sans-serif", color: SUB });
  text(ctx, formatMoney(c.money * ease), x + 26, y + 152, { font: "bold 30px sans-serif", color: TEXT, maxW: 250 });

  drawAvatar(ctx, c.img, x + w - 74, y + 118, 42, c.name[0]);

  // নিচের অংশ: নম্বর, নাম, ধরন
  text(ctx, c.number, x + 26, y + h - 74, { font: "bold 22px monospace", color: TEXT, maxW: w - 52 });
  text(ctx, c.name.toUpperCase(), x + 26, y + h - 34, { font: "bold 16px sans-serif", color: TEXT, maxW: 250 });
  text(ctx, "VIRTUAL", x + w - 26, y + h - 34, { font: "bold 13px sans-serif", color: SUB, align: "right" });
}

function drawBoardRow(ctx, r, i, x, y, w, p) {
  const q = clamp01(p * 1.6 - i * 0.12);
  const ease = 1 - Math.pow(1 - q, 3);
  const rx = x + (1 - ease) * 40;
  const rh = ROW_H - 12;
  const medal = MEDALS[i] || SUB;

  ctx.save();
  ctx.globalAlpha = ease;
  neuCard(ctx, rx, y, w, rh, 16, 6);
  text(ctx, `#${i + 1}`, rx + 22, y + rh / 2 + 7, { font: "bold 20px sans-serif", color: medal });
  drawAvatar(ctx, r.img, rx + 90, y + rh / 2, 24, r.name[0]);
  text(ctx, r.name, rx + 132, y + 30, { font: "bold 18px sans-serif", color: TEXT, maxW: 230 });
  text(ctx, r.number, rx + 132, y + 56, { font: "bold 14px monospace", color: SUB });
  text(ctx, formatMoney(r.money * q), rx + w - 20, y + rh / 2 + 8, { font: "bold 20px sans-serif", color: ACCENT, align: "right" });
  ctx.restore();
}

function renderCards(entries) {
  const W = CARD_W + 60;
  const H = 30 + entries.length * (CARD_H + CARD_GAP) + 10;
  return encodeGif(W, H, (ctx, p) => {
    drawBg(ctx, W, H);
    entries.forEach((e, i) => {
      const q = clamp01(p * 1.4 - i * 0.15);
      const y = 30 + i * (CARD_H + CARD_GAP);
      drawVirtualCard(ctx, e, 30, y, q);
    });
  });
}

function renderBoard(rows, n, myRank, total) {
  const W = 640;
  const H = BOARD_HEADER + rows.length * ROW_H + BOARD_FOOTER;
  return encodeGif(W, H, (ctx, p) => {
    drawBg(ctx, W, H);
    text(ctx, `TOP ${n} RICHEST`, 30, 56, { font: "bold 26px sans-serif", color: TEXT });
    rows.forEach((r, i) => {
      drawBoardRow(ctx, r, i, 24, BOARD_HEADER + i * ROW_H, W - 48, p);
    });
    text(ctx, `Your rank: #${myRank}/${total}`, 30, H - 26, { font: "bold 15px sans-serif", color: ACCENT });
    text(ctx, "Developer: N1SA9EDITZ", W - 30, H - 26, { font: "13px sans-serif", color: SUB, align: "right" });
  });
}

function rankOf(sorted, uid) {
  const idx = sorted.findIndex(u => u.uid === uid);
  return idx === -1 ? "-" : idx + 1;
}

async function handleTop(args, { message, usersData, event }) {
  let n = TOP_DEFAULT;
  if (args[1] === "all") n = TOP_MAX;
  else if (args[1] && !isNaN(parseInt(args[1]))) n = parseInt(args[1]);
  n = Math.min(Math.max(n, 1), TOP_MAX);

  const all = (await usersData.getAll()).map(u => ({
    uid: String(u.userID),
    name: u.name,
    money: Number(u.money || 0)
  }));
  all.sort((a, b) => b.money - a.money);

  const rows = [];
  for (const u of all.slice(0, n)) {
    const name = u.name || (await usersData.getName(u.uid).catch(() => null)) || u.uid;
    const avatarUrl = await usersData.getAvatarUrl(u.uid).catch(() => null);
    rows.push({
      name,
      money: u.money,
      number: cardNumber(u.uid),
      img: avatarUrl ? await loadAvatar(avatarUrl) : null
    });
  }

  const buffer = await renderBoard(rows, n, rankOf(all, String(event.senderID)), all.length);
  const gifPath = path.join(__dirname, `balance_top_${Date.now()}.gif`);
  await fs.writeFile(gifPath, buffer);

  return message.reply({
    body: formatBoldSerif(`🏆 Top ${n} richest`),
    attachment: fs.createReadStream(gifPath)
  }, () => fs.unlinkSync(gifPath));
}

async function handleCards({ api, usersData, event, getLang }) {
  const all = (await usersData.getAll()).map(u => ({
    uid: String(u.userID),
    money: Number(u.money || 0)
  }));
  all.sort((a, b) => b.money - a.money);

  const senderId = String(event.senderID);
  let targets = Object.keys(event.mentions || {}).slice(0, TAG_MAX).map(String);
  let replyTo = event.messageID;

  if (!targets.length && event.messageReply) {
    targets = [String(event.messageReply.senderID)];
    replyTo = event.messageReply.messageID;
  }
  if (!targets.length) targets = [senderId];

  const entries = [];
  const mentions = [];
  let body = "";

  for (let i = 0; i < targets.length; i++) {
    const uid = targets[i];
    const money = Number((await usersData.get(uid, "money")) || 0);
    const mentionName = (event.mentions?.[uid] || "").replace("@", "");
    const name = mentionName || (await usersData.getName(uid)) || uid;
    const avatarUrl = await usersData.getAvatarUrl(uid).catch(() => null);

    entries.push({
      name,
      money,
      number: cardNumber(uid),
      rank: rankOf(all, uid),
      img: avatarUrl ? await loadAvatar(avatarUrl) : null
    });

    if (i > 0) body += "\n";
    if (uid === senderId) {
      body += formatBoldSerif(getLang("money", money));
    } else {
      const tagText = `@${name}`;
      mentions.push({ tag: tagText, id: uid, fromIndex: body.length });
      body += `${tagText}: ${formatBoldSerif(formatMoney(money))}`;
    }
  }

  const buffer = await renderCards(entries);
  const gifPath = path.join(__dirname, `balance_${Date.now()}.gif`);
  await fs.writeFile(gifPath, buffer);

  return api.sendMessage({
    body,
    mentions,
    attachment: fs.createReadStream(gifPath)
  }, event.threadID, () => {
    try { fs.unlinkSync(gifPath); } catch (_) {}
  }, replyTo);
}

module.exports = {
  config: {
    name: "balance",
    aliases: ["bal"],
    version: "4.1",
    author: "N1SA9",
    countDown: 5,
    role: 0,
    description: {
      vi: "xem thẻ số dư, tag người khác, hoặc bảng top giàu nhất",
      en: "view virtual card balance, tag others, or show richest top list"
    },
    category: "economy",
    guide: {
      vi: "   {pn}: xem thẻ của bạn"
        + "\n   {pn} @tag: xem thẻ người được tag"
        + "\n   {pn} top: top 5 giàu nhất"
        + "\n   {pn} top <số>: top n (tối đa 15)"
        + "\n   {pn} top all: top 15",
      en: "   {pn}: view your card"
        + "\n   {pn} @tag: view the tagged person's card"
        + "\n   {pn} top: top 5 richest"
        + "\n   {pn} top <number>: top n (max 15)"
        + "\n   {pn} top all: top 15"
    }
  },

  langs: {
    vi: {
      money: "Bạn đang có %1$",
      moneyOf: "%1 đang có %2$"
    },
    en: {
      money: "You have %1$",
      moneyOf: "%1 has %2$"
    }
  },

  onStart: async function (ctx) {
    const sub = (ctx.args[0] || "").toLowerCase();
    if (sub === "top") return handleTop(ctx.args, ctx);
    return handleCards(ctx);
  }
};