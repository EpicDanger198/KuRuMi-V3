const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");
const { createCanvas, loadImage } = require("canvas");

const PER_PAGE = 7;

const baseApiUrl = async () => {
  const base = await axios.get(
    "https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json",
    { timeout: 15000 }
  );
  return String(base.data?.mostakimv2 || "").trim().replace(/\/+$/, "");
};

function reactMsg(api, messageID, emoji) {
  try {
    api.setMessageReaction(emoji, messageID, () => {}, true);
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

function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";

  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
        return lines;
      }
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function fetchBuffer(url, timeout = 12000) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout,
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    const buf = Buffer.from(res.data);
    return buf.length > 300 ? buf : null;
  } catch (_) {
    return null;
  }
}

function extractVideoUrl(item) {
  if (!item) return "";
  if (item.url && /^https?:\/\//i.test(item.url)) return item.url;
  if (item.link && /^https?:\/\//i.test(item.link)) return item.link;
  if (item.videoId) return `https://www.youtube.com/watch?v=${item.videoId}`;
  return "";
}

function resolveMediaUrl(rawUrl, baseUrl) {
  if (!rawUrl) return "";
  const str = String(rawUrl).trim();
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(str)) {
    return str.replace(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i, baseUrl);
  }
  if (/^https?:\/\//i.test(str)) return str;
  return `${baseUrl}/${str.replace(/^\/+/, "")}`;
}

async function renderMobileYouTubePage(query, items, page, totalPages, startIndex) {
  const width = 760;
  const topBarH = 82;
  const chipBarH = 62;
  const bottomNavH = 92;
  const rowH = 196;
  const padX = 20;

  const listHeight = items.length * rowH + 24;
  const height = topBarH + chipBarH + listHeight + bottomNavH;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0f0f0f";
  ctx.fillRect(0, 0, width, height);

  // Top Header
  ctx.fillStyle = "#0f0f0f";
  ctx.fillRect(0, 0, width, topBarH);

  ctx.strokeStyle = "#f1f1f1";
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const ly = 28 + i * 11;
    ctx.beginPath();
    ctx.moveTo(22, ly);
    ctx.lineTo(48, ly);
    ctx.stroke();
  }

  // Red YT logo
  drawRoundRect(ctx, 68, 23, 52, 36, 9);
  ctx.fillStyle = "#ff0000";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(89, 31);
  ctx.lineTo(89, 51);
  ctx.lineTo(105, 41);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px Arial";
  ctx.fillText("YouTube", 129, 51);

  ctx.fillStyle = "#aaaaaa";
  ctx.font = "bold 14px Arial";
  ctx.fillText("BD", 244, 34);

  // Page pill
  drawRoundRect(ctx, 560, 22, 180, 38, 12);
  ctx.fillStyle = "#272727";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 17px Arial";
  ctx.fillText(`Page ${page}/${totalPages}`, 595, 47);

  // Filter chips
  const chips = ["All", "Videos", "Recently uploaded", "4K", "Music"];
  let cx = padX;
  for (let i = 0; i < chips.length; i++) {
    const active = i === 1;
    ctx.font = "bold 18px Arial";
    const cw = ctx.measureText(chips[i]).width + 30;
    drawRoundRect(ctx, cx, topBarH + 10, cw, 40, 10);
    ctx.fillStyle = active ? "#f1f1f1" : "#272727";
    ctx.fill();
    ctx.fillStyle = active ? "#0f0f0f" : "#f1f1f1";
    ctx.fillText(chips[i], cx + 15, topBarH + 36);
    cx += cw + 12;
  }

  // Rows
  const listStartY = topBarH + chipBarH + 12;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const realIndex = startIndex + i + 1;
    const y = listStartY + i * rowH;

    const thumbX = padX;
    const thumbY = y + 6;
    const thumbW = 310;
    const thumbH = 174;

    ctx.save();
    drawRoundRect(ctx, thumbX, thumbY, thumbW, thumbH, 14);
    ctx.clip();

    const thumbUrl =
      item.thumbnail ||
      item.image ||
      item.cover ||
      (Array.isArray(item.thumbnails) ? item.thumbnails[0]?.url : "") ||
      "";

    const thumbBuf = await fetchBuffer(thumbUrl, 12000);
    if (thumbBuf) {
      try {
        const img = await loadImage(thumbBuf);
        ctx.drawImage(img, thumbX, thumbY, thumbW, thumbH);
      } catch (_) {
        ctx.fillStyle = "#262626";
        ctx.fillRect(thumbX, thumbY, thumbW, thumbH);
      }
    } else {
      ctx.fillStyle = "#262626";
      ctx.fillRect(thumbX, thumbY, thumbW, thumbH);
    }
    ctx.restore();

    // Index badge
    drawRoundRect(ctx, thumbX + 8, thumbY + 8, 38, 24, 6);
    ctx.fillStyle = "rgba(15,15,15,0.84)";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px Arial";
    ctx.fillText(`#${realIndex}`, thumbX + 14, thumbY + 25);

    // Duration / timestamp badge
    const duration = item.timestamp || item.duration || item.length || "";
    if (duration) {
      const label = `♪ ${duration}`;
      ctx.font = "bold 16px Arial";
      const bw = ctx.measureText(label).width + 18;
      const bx = thumbX + thumbW - bw - 10;
      const by = thumbY + thumbH - 34;
      drawRoundRect(ctx, bx, by, bw, 26, 6);
      ctx.fillStyle = "rgba(10,10,10,0.88)";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, bx + 9, by + 19);
    }

    // Metadata
    const rx = thumbX + thumbW + 18;
    const rw = width - rx - 46;

    ctx.fillStyle = "#f1f1f1";
    ctx.font = "bold 24px Arial";
    const titleLines = wrapLines(ctx, item.title || "Untitled", rw, 2);
    let ty = y + 32;
    for (const line of titleLines) {
      ctx.fillText(line, rx, ty);
      ty += 30;
    }

    const views = item.views || item.viewCount || "";
    const uploaded = item.ago || item.uploaded || "";
    const meta = [views, uploaded].filter(Boolean).join(" • ");
    ctx.fillStyle = "#aaaaaa";
    ctx.font = "18px Arial";
    ctx.fillText(meta || "YouTube Video", rx, ty + 4);

    const chY = ty + 38;
    const channelName =
      item.author?.name || item.channel || item.author || "Channel";
    const chAvatarUrl = item.author?.thumbnail || item.channelThumbnail || "";

    ctx.save();
    ctx.beginPath();
    ctx.arc(rx + 15, chY - 6, 15, 0, Math.PI * 2);
    ctx.clip();
    const avBuf = await fetchBuffer(chAvatarUrl, 8000);
    let drewAv = false;
    if (avBuf) {
      try {
        const avImg = await loadImage(avBuf);
        ctx.drawImage(avImg, rx, chY - 21, 30, 30);
        drewAv = true;
      } catch (_) {}
    }
    if (!drewAv) {
      ctx.fillStyle = "#333333";
      ctx.fillRect(rx, chY - 21, 30, 30);
    }
    ctx.restore();

    ctx.fillStyle = "#cccccc";
    ctx.font = "18px Arial";
    const shortCh =
      channelName.length > 22 ? `${channelName.slice(0, 21)}…` : channelName;
    ctx.fillText(`${shortCh}  ✓`, rx + 38, chY);

    const desc = item.description || query;
    ctx.fillStyle = "#8e8e8e";
    ctx.font = "16px Arial";
    const descLines = wrapLines(ctx, desc, rw, 1);
    if (descLines[0]) {
      ctx.fillText(descLines[0], rx, chY + 28);
    }

    ctx.fillStyle = "#d4d4d4";
    for (let d = 0; d < 3; d++) {
      ctx.beginPath();
      ctx.arc(width - 28, y + 26 + d * 9, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bottom Navigation Bar
  const navY = height - bottomNavH;
  ctx.fillStyle = "#0f0f0f";
  ctx.fillRect(0, navY, width, bottomNavH);
  ctx.fillStyle = "#272727";
  ctx.fillRect(0, navY, width, 1.5);

  const navItems = [
    { label: "Home", icon: "⌂" },
    { label: "Shorts", icon: "▶" },
    { label: "+", icon: "+" },
    { label: "Subscriptions", icon: "▤" },
    { label: "You", icon: "◉" }
  ];
  const step = width / navItems.length;
  navItems.forEach((n, idx) => {
    const centerX = step * idx + step / 2;
    ctx.fillStyle = idx === 0 ? "#ffffff" : "#b3b3b3";
    ctx.font = n.icon === "+" ? "bold 36px Arial" : "bold 24px Arial";
    const iw = ctx.measureText(n.icon).width;
    ctx.fillText(n.icon, centerX - iw / 2, navY + 42);

    ctx.font = "14px Arial";
    const lw = ctx.measureText(n.label).width;
    ctx.fillText(n.label, centerX - lw / 2, navY + 72);
  });

  return canvas.toBuffer("image/png");
}

async function sendPage({ api, event, query, list, page }) {
  const totalPages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * PER_PAGE;
  const pageItems = list.slice(startIndex, startIndex + PER_PAGE);

  const cacheDir = path.join(__dirname, "cache");
  await fs.ensureDir(cacheDir);
  const outPath = path.join(cacheDir, `yts_p${safePage}_${Date.now()}.png`);

  const buffer = await renderMobileYouTubePage(
    query,
    pageItems,
    safePage,
    totalPages,
    startIndex
  );
  await fs.writeFile(outPath, buffer);

  const namesList = pageItems
    .map((item, idx) => `${startIndex + idx + 1}. ${item?.title || "Untitled"}`)
    .join("\n");

  const body =
    `🎬 ${query}\n\n${namesList}` +
    `\n\nReply: 1-${list.length} (download) | n (next) | p (prev)` +
    `\nPage ${safePage}/${totalPages}`;

  if (!global.KuRuMiV3.onReply) global.KuRuMiV3.onReply = new Map();

  return api.sendMessage(
    {
      body,
      attachment: fs.createReadStream(outPath)
    },
    event.threadID,
    (err, info) => {
      setTimeout(() => {
        fs.remove(outPath).catch(() => {});
      }, 6000);

      if (!err && info?.messageID) {
        global.KuRuMiV3.onReply.set(info.messageID, {
          commandName: "ytsearch",
          messageID: info.messageID,
          author: event.senderID,
          query,
          list,
          page: safePage
        });
      }
    },
    event.messageID
  );
}

async function downloadSelectedVideo({ baseUrl, item, cacheDir }) {
  const videoUrl = extractVideoUrl(item);
  if (!videoUrl) {
    throw new Error("Video URL পাওয়া যায়নি।");
  }

  const ytdlEndpoint = `${baseUrl}/m/ytDL?url=${encodeURIComponent(videoUrl)}`;
  const res = await axios.get(ytdlEndpoint, {
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    timeout: 60000
  });

  const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
  if (!data || data.status === false) {
    throw new Error(data?.message || data?.error || "ytDL API রেসপন্স দেয়নি।");
  }

  const rawMediaUrl =
    data.downloadUrl ||
    data.videoUrl ||
    data.mp4 ||
    data.url ||
    data.data?.downloadUrl ||
    data.data?.videoUrl ||
    data.data?.url ||
    "";

  if (!rawMediaUrl) {
    throw new Error("ytDL থেকে ভিডিও লিঙ্ক পাওয়া যায়নি।");
  }

  const mediaUrl = resolveMediaUrl(rawMediaUrl, baseUrl);
  const title = data.title || item?.title || "YouTube Video";

  const filePath = path.join(cacheDir, `yt_dl_${Date.now()}.mp4`);
  const mediaRes = await axios.get(mediaUrl, {
    responseType: "stream",
    timeout: 180000,
    maxRedirects: 5,
    headers: {
      Accept: "application/json, video/mp4, */*",
      "User-Agent": "Mozilla/5.0"
    }
  });

  const contentType = String(mediaRes.headers?.["content-type"] || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const chunks = [];
    for await (const chunk of mediaRes.data) chunks.push(chunk);
    const json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const nestedUrl = json?.downloadUrl || json?.videoUrl || json?.url || "";
    if (!nestedUrl) throw new Error("Stream JSON-এ ভিডিও লিঙ্ক নেই।");
    const finalUrl = resolveMediaUrl(nestedUrl, baseUrl);
    const finalRes = await axios.get(finalUrl, {
      responseType: "stream",
      timeout: 180000,
      maxRedirects: 5,
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    const writer = fs.createWriteStream(filePath);
    await new Promise((resolve, reject) => {
      finalRes.data.pipe(writer);
      writer.on("finish", resolve);
      writer.on("error", reject);
    });
  } else {
    const writer = fs.createWriteStream(filePath);
    await new Promise((resolve, reject) => {
      mediaRes.data.pipe(writer);
      writer.on("finish", resolve);
      writer.on("error", reject);
    });
  }

  const stat = await fs.stat(filePath);
  if (stat.size < 1024) {
    await fs.remove(filePath).catch(() => {});
    throw new Error("ভিডিও ফাইল খালি বা করাপ্টেড এসেছে।");
  }

  return { filePath, title, sizeMB: (stat.size / (1024 * 1024)).toFixed(2) };
}

module.exports = {
  config: {
    name: "ytsearch",
    aliases: ["yts", "ytfind"],
    version: "2.7",
    author: "𝐍𝐢 𝐒 𝐚𝐍",
    countDown: 5,
    role: 0,
    shortDescription: "Mobile YouTube canvas list with n/p & /m/ytDL auto download",
    longDescription: "Searches YouTube via /mostakim/ytSearch, 7/page, reply n/p or number to download via /m/ytDL",
    category: "media",
    guide: "{pn} <query> (reply: n, p, or 1-N)"
  },

  onReply: async function ({ api, event, Reply }) {
    if (!Reply) return;

    const { author, query, list, page } = Reply;
    if (String(event.senderID) !== String(author)) return;

    const { body, threadID, messageID } = event;
    if (!body) return;

    const raw = body.trim();
    const cmd = raw.toLowerCase();
    const totalPages = Math.max(1, Math.ceil(list.length / PER_PAGE));

    if (cmd === "n" || cmd === "next") {
      if (page >= totalPages) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage("❌ এটা শেষ পেজ।", threadID, messageID);
      }
      try {
        reactMsg(api, messageID, "⏳");
        await sendPage({ api, event, query, list, page: page + 1 });
        reactMsg(api, messageID, "✅");
      } catch (err) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage(`❌ পেজ লোড করতে সমস্যা হয়েছে: ${err.message}`, threadID, messageID);
      }
      return;
    }

    if (cmd === "p" || cmd === "prev" || cmd === "previous") {
      if (page <= 1) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage("❌ এটা প্রথম পেজ।", threadID, messageID);
      }
      try {
        reactMsg(api, messageID, "⏳");
        await sendPage({ api, event, query, list, page: page - 1 });
        reactMsg(api, messageID, "✅");
      } catch (err) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage(`❌ পেজ লোড করতে সমস্যা হয়েছে: ${err.message}`, threadID, messageID);
      }
      return;
    }

    const pick = parseInt(raw, 10);
    if (!Number.isNaN(pick) && String(pick) === raw) {
      if (pick < 1 || pick > list.length) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage(`❌ 1 থেকে ${list.length} এর মধ্যে নাম্বার দাও।`, threadID, messageID);
      }

      const item = list[pick - 1];
      const cacheDir = path.join(__dirname, "cache");
      await fs.ensureDir(cacheDir);
      let filePath = "";

      reactMsg(api, messageID, "⬇️");
      api.sendMessage(`⬇️ ডাউনলোড হচ্ছে: ${item?.title || "Video"}...`, threadID, async (err, waitInfo) => {
        try {
          const baseUrl = await baseApiUrl();
          if (!baseUrl) throw new Error("Base API URL পাওয়া যায়নি।");

          const dl = await downloadSelectedVideo({ baseUrl, item, cacheDir });
          filePath = dl.filePath;

          api.sendMessage(
            {
              body: `🎬 ${dl.title}\n📦 Size: ${dl.sizeMB} MB`,
              attachment: fs.createReadStream(filePath)
            },
            threadID,
            () => {
              reactMsg(api, messageID, "✅");
              if (waitInfo?.messageID) api.unsendMessage(waitInfo.messageID).catch(() => {});
              if (filePath) setTimeout(() => fs.remove(filePath).catch(() => {}), 8000);
            },
            messageID
          );
        } catch (dlErr) {
          reactMsg(api, messageID, "❌");
          if (waitInfo?.messageID) api.unsendMessage(waitInfo.messageID).catch(() => {});
          if (filePath) setTimeout(() => fs.remove(filePath).catch(() => {}), 5000);

          api.sendMessage(
            `❌ ডাউনলোড ব্যর্থ: ${dlErr.message}`,
            threadID,
            messageID
          );
        }
      }, messageID);
    }
  },

  onStart: async function ({ api, event, args }) {
    const { threadID, messageID } = event;
    const query = args.join(" ").trim();

    if (!query) {
      reactMsg(api, messageID, "❌");
      return api.sendMessage("❌ সার্চ কিওয়ার্ড দাও। যেমন: `ytsearch Alan Walker Faded`", threadID, messageID);
    }

    reactMsg(api, messageID, "⏳");

    try {
      const baseUrl = await baseApiUrl();
      if (!baseUrl) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage("❌ Base API URL পাওয়া যায়নি।", threadID, messageID);
      }

      const apiUrl = `${baseUrl}/mostakim/ytSearch?search=${encodeURIComponent(query)}`;
      const res = await axios.get(apiUrl, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
        timeout: 30000
      });

      const payload = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
      const list = Array.isArray(payload)
        ? payload
        : payload?.data || payload?.results || payload?.videos || [];

      if (!Array.isArray(list) || list.length === 0) {
        reactMsg(api, messageID, "❌");
        return api.sendMessage("❌ কোনো YouTube ভিডিও পাওয়া যায়নি।", threadID, messageID);
      }

      await sendPage({ api, event, query, list, page: 1 });
      reactMsg(api, messageID, "✅");
    } catch (err) {
      reactMsg(api, messageID, "❌");
      return api.sendMessage(`❌ সার্চ করতে সমস্যা হয়েছে: ${err.message}`, threadID, messageID);
    }
  }
};
