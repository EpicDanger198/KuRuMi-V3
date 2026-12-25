const { createCanvas, loadImage } = require("canvas");
const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");

const W = 900, H = 560;
const BG = "#e0e5ec";
const LIGHT = "rgba(255,255,255,0.95)";
const DARK = "rgba(163,177,198,0.9)";
const TEXT = "#3d4166";
const SUB = "#7d82a3";
const ACCENT = "#6d5dfc";
const ACCENT2 = "#3ec5ff";

const baseApiUrl = async () => {
  const response = await axios.get("https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json", { timeout: 10000 });
  const apiUrl = response.data?.api;
  if (typeof apiUrl !== "string" || !/^https?:\/\//i.test(apiUrl))
    throw new Error("The profile data service returned an invalid API URL.");
  return apiUrl.replace(/\/+$/, "");
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatMoney(num) {
  num = Number(num);
  if (!Number.isFinite(num)) num = 0;
  const units = ["", "K", "M", "B", "T", "Q", "Qi", "Sx", "Sp", "Oc", "N", "D"];
  let unit = 0;
  while (num >= 1000 && ++unit < units.length) num /= 1000;
  return num.toFixed(1).replace(/\.0$/, "") + units[unit];
}

function fit(ctx, text, maxW) {
  let t = String(text ?? "");
  while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -1);
  return t;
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

function label(ctx, text, x, y) {
  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}

function value(ctx, text, x, y, maxW, size = 17) {
  ctx.save();
  ctx.fillStyle = TEXT;
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(fit(ctx, text, maxW), x, y);
  ctx.restore();
}

function item(ctx, lbl, val, x, y, maxW) {
  label(ctx, lbl, x, y);
  value(ctx, val, x, y + 24, maxW);
}

async function makeCard(d) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Main card
  neuCard(ctx, 30, 30, W - 60, H - 60, 32, 12);

  ctx.save();
  ctx.fillStyle = TEXT;
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("User Profile", 60, 85);
  ctx.restore();

  // Avatar well (pressed-in look) + avatar
  const ax = 185, ay = 240, ar = 100;
  neuCard(ctx, ax - ar - 14, ay - ar - 14, (ar + 14) * 2, (ar + 14) * 2, ar + 14, 6);

  const ringGrad = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
  ringGrad.addColorStop(0, ACCENT);
  ringGrad.addColorStop(1, ACCENT2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar + 4, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();
  ctx.restore();

  try {
    const img = await loadImage(d.avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, ax - ar, ay - ar, ar * 2, ar * 2);
    ctx.restore();
  } catch (_) {}

  ctx.save();
  ctx.fillStyle = TEXT;
  ctx.font = "bold 24px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(fit(ctx, d.name, 280), ax, 390);
  ctx.fillStyle = ACCENT;
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(d.genderText, ax, 416);
  ctx.restore();

  // Info panel (pressed-in well)
  neuCard(ctx, 330, 75, 540, 300, 24, 6);
  const c1 = 365, c2 = 630, maxW = 220;
  item(ctx, "UID", d.uid, c1, 120, maxW);
  item(ctx, "Class", d.position, c2, 120, maxW);
  item(ctx, "Username", d.vanity, c1, 190, maxW);
  item(ctx, "Nickname", d.nick, c2, 190, maxW);
  item(ctx, "Birthday", d.birthday, c1, 260, maxW);
  item(ctx, "Friend with bot", d.friend, c2, 260, maxW);
  item(ctx, "Profile URL", d.profileUrl, c1, 330, 470);

  // Stats card
  neuCard(ctx, 330, 395, 540, 100, 24, 8);
  const stats = [
    ["Money", `$${d.money}`],
    ["Rank", `#${d.rank}/${d.total}`],
    ["Money rank", `#${d.moneyRank}/${d.total}`],
    ["Baby teach", `${d.babyTeach}`]
  ];
  stats.forEach(([l, v], i) => {
    const sx = 330 + 68 + i * 134;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = SUB;
    ctx.font = "bold 11px sans-serif";
    ctx.fillText(l.toUpperCase(), sx, 428);
    ctx.fillStyle = ACCENT;
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(fit(ctx, v, 120), sx, 462);
    ctx.restore();
  });

  ctx.save();
  ctx.fillStyle = SUB;
  ctx.font = "13px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Developer: N1SA9EDITZ", 50, H - 50);
  ctx.textAlign = "right";
  ctx.fillText("Powered by N1SA9", W - 50, H - 50);
  ctx.restore();

  return canvas.toBuffer("image/png");
}

module.exports = {
  config: {
    name: "spy2",
    aliases: ["whoishe2", "whoami2"],
    version: "3.0",
    role: 0,
    author: "N1SA9",
    description: "Get user information and profile photo (neumorphic style)",
    category: "information",
    countDown: 10
  },

  onStart: async function ({ event, message, usersData, api, args }) {
    const uid1 = event.senderID;
    const uid2 = Object.keys(event.mentions || {})[0];
    let uid;

    if (args[0]) {
      if (/^\d+$/.test(args[0])) uid = args[0];
      else {
        const match = args[0].match(/profile\.php\?id=(\d+)/);
        if (match) uid = match[1];
      }
    }
    if (!uid) {
      uid = event.type === "message_reply" ? event.messageReply?.senderID : uid2 || uid1;
    }
    if (!/^\d{1,100}$/.test(String(uid || "")))
      return message.reply("❌ Could not identify a user. Reply to their message, mention them, or provide a numeric Facebook ID.");
    uid = String(uid);

    let babyTeach = 0;
    try {
      const response = await axios.get(`${await baseApiUrl()}/baby?list=all`, { timeout: 10000 });
      const teacherList = response.data?.teacher?.teacherList;
      if (Array.isArray(teacherList))
        babyTeach = teacherList.find(teacher => teacher?.[uid])?.[uid] || 0;
    } catch (error) {
      console.warn("[spy2] Baby-teach data is unavailable:", error.message);
      babyTeach = "Unavailable";
    }

    let userInfo;
    try {
      userInfo = await api.getUserInfo(uid);
    } catch (error) {
      console.error("[spy2] Facebook profile lookup failed:", error);
      return message.reply("❌ Could not fetch that Facebook profile. Check the ID or try again when the bot account is online.");
    }
    const info = userInfo?.[uid];
    if (!info?.name)
      return message.reply("❌ Facebook did not return profile information for that user. Check the ID or try again later.");
    const avatarUrl = await usersData.getAvatarUrl(uid).catch(error => {
      console.warn("[spy2] Could not load the profile picture:", error.message);
      return path.join(process.cwd(), "assets", "images", "logo.png");
    });

    let genderText;
    switch (info.gender) {
      case 1:
      case "FEMALE": genderText = "Girl 🙋🏻‍♀️"; break;
      case 2:
      case "MALE": genderText = "Boy 🙋🏻‍♂️"; break;
      default: genderText = "Unknown";
    }

    const userData = await usersData.get(uid);
    const money = Number(userData?.money) || 0;
    const allUser = await usersData.getAll();
    const userList = Array.isArray(allUser) ? allUser : [];
    const rank = userList.slice().sort((a, b) => b.exp - a.exp).findIndex(user => String(user.userID) === uid) + 1;
    const moneyRank = userList.slice().sort((a, b) => b.money - a.money).findIndex(user => String(user.userID) === uid) + 1;

    const buffer = await makeCard({
      avatarUrl,
      name: String(info.name),
      genderText,
      uid,
      position: info.type ? info.type.toUpperCase() : "Normal User",
      vanity: info.vanity || "None",
      nick: info.alternateName || "None",
      birthday: info.isBirthday !== false ? info.isBirthday : "Private",
      friend: info.isFriend ? "Yes ✅" : "No ❎",
      profileUrl: info.profileUrl,
      money: formatMoney(money),
      rank,
      moneyRank,
      total: allUser.length,
      babyTeach
    });

    const imgPath = path.join(__dirname, `spy2_${Date.now()}.png`);
    await fs.writeFile(imgPath, buffer);
    return message.reply({
      body: `🕵️ User info: ${info.name}`,
      attachment: fs.createReadStream(imgPath)
    }, () => fs.unlinkSync(imgPath));
  }
};