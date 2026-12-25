const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");
const { createCanvas } = require("canvas");

const PER_PAGE = 7;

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

function formatNumber(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

async function fetchNpmData(pkgName) {
  const encoded = pkgName.startsWith("@")
    ? `@${encodeURIComponent(pkgName.slice(1).split("/")[0])}/${encodeURIComponent(
        pkgName.split("/")[1] || ""
      )}`
    : encodeURIComponent(pkgName);

  const [metaRes, dlWeekRes, dlMonthRes, dlYearRes] = await Promise.all([
    axios.get(`https://registry.npmjs.org/${encoded}`, {
      timeout: 20000,
      headers: { Accept: "application/json", "User-Agent": "KuRuMiV3-npm-cmd" }
    }),
    axios
      .get(`https://api.npmjs.org/downloads/point/last-week/${encoded}`, {
        timeout: 15000
      })
      .catch(() => ({ data: { downloads: 0 } })),
    axios
      .get(`https://api.npmjs.org/downloads/point/last-month/${encoded}`, {
        timeout: 15000
      })
      .catch(() => ({ data: { downloads: 0 } })),
    axios
      .get(`https://api.npmjs.org/downloads/point/last-year/${encoded}`, {
        timeout: 15000
      })
      .catch(() => ({ data: { downloads: 0 } }))
  ]);

  const meta = metaRes.data || {};
  const latestTag = meta["dist-tags"]?.latest || "";
  const latestPkg = (latestTag && meta.versions?.[latestTag]) || {};
  const depsObj = latestPkg.dependencies || {};
  const depEntries = Object.entries(depsObj).map(([name, version]) => ({
    name,
    version
  }));

  const versionList = Object.keys(meta.versions || {}).reverse();
  const timeMap = meta.time || {};
  const updatedAt =
    latestTag && timeMap[latestTag] ? timeMap[latestTag] : timeMap.modified || "";

  const repoUrl =
    typeof meta.repository === "string"
      ? meta.repository
      : meta.repository?.url || latestPkg.repository?.url || "";

  const authorName =
    typeof latestPkg.author === "string"
      ? latestPkg.author
      : latestPkg.author?.name ||
        (typeof meta.author === "string" ? meta.author : meta.author?.name) ||
        "N/A";

  return {
    name: meta.name || pkgName,
    latest: latestTag || "N/A",
    description: meta.description || latestPkg.description || "No description",
    license: latestPkg.license || meta.license || "N/A",
    author: authorName,
    homepage: latestPkg.homepage || meta.homepage || "",
    repoUrl: repoUrl.replace(/^git\+/, "").replace(/\.git$/, ""),
    npmUrl: `https://www.npmjs.com/package/${meta.name || pkgName}`,
    keywords: Array.isArray(meta.keywords) ? meta.keywords.slice(0, 8) : [],
    updatedAt: updatedAt ? String(updatedAt).replace("T", " ").slice(0, 16) : "N/A",
    totalVersions: versionList.length,
    versions: versionList,
    deps: depEntries,
    downloads: {
      week: dlWeekRes.data?.downloads ?? 0,
      month: dlMonthRes.data?.downloads ?? 0,
      year: dlYearRes.data?.downloads ?? 0
    }
  };
}

async function renderNpmCard(info, depsSlice, page, totalPages, startIndex) {
  const width = 920;
  const headerH = 250;
  const rowH = 62;
  const footerH = 54;
  const height = headerH + depsSlice.length * rowH + footerH + 24;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#111318";
  ctx.fillRect(0, 0, width, height);

  drawRoundRect(ctx, 24, 20, width - 48, headerH - 30, 16);
  ctx.fillStyle = "#191d26";
  ctx.fill();
  ctx.strokeStyle = "#2d3545";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawRoundRect(ctx, 46, 44, 106, 56, 10);
  ctx.fillStyle = "#cb3837";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 36px Arial";
  ctx.fillText("npm", 63, 85);

  ctx.fillStyle = "#f3f4f6";
  ctx.font = "bold 30px Arial";
  ctx.fillText(info.name, 174, 72);

  ctx.fillStyle = "#9ca3af";
  ctx.font = "18px Arial";
  ctx.fillText(
    `v${info.latest}  •  License: ${info.license}  •  ${info.totalVersions} versions`,
    174,
    102
  );

  ctx.fillStyle = "#d1d5db";
  ctx.font = "18px Arial";
  const descLines = wrapLines(ctx, info.description, width - 96, 2);
  let dy = 136;
  for (const l of descLines) {
    ctx.fillText(l, 46, dy);
    dy += 24;
  }

  const pills = [
    `7d: ${formatNumber(info.downloads.week)}`,
    `30d: ${formatNumber(info.downloads.month)}`,
    `1y: ${formatNumber(info.downloads.year)}`,
    `Deps: ${info.deps.length}`
  ];
  let px = 46;
  const py = 188;
  for (const p of pills) {
    ctx.font = "bold 15px Arial";
    const pw = ctx.measureText(p).width + 24;
    drawRoundRect(ctx, px, py, pw, 32, 8);
    ctx.fillStyle = "#242a37";
    ctx.fill();
    ctx.strokeStyle = "#374151";
    ctx.stroke();
    ctx.fillStyle = "#f87171";
    ctx.fillText(p, px + 12, py + 22);
    px += pw + 12;
  }

  drawRoundRect(ctx, width - 176, 44, 128, 34, 10);
  ctx.fillStyle = "#242a37";
  ctx.fill();
  ctx.fillStyle = "#e5e7eb";
  ctx.font = "bold 16px Arial";
  ctx.fillText(`Page ${page}/${totalPages}`, width - 156, 67);

  const startY = headerH + 6;
  if (!depsSlice.length) {
    drawRoundRect(ctx, 24, startY, width - 48, 72, 12);
    ctx.fillStyle = "#191d26";
    ctx.fill();
    ctx.fillStyle = "#9ca3af";
    ctx.font = "19px Arial";
    ctx.fillText("No runtime dependencies found.", 46, startY + 43);
  } else {
    for (let i = 0; i < depsSlice.length; i++) {
      const dep = depsSlice[i];
      const ry = startY + i * rowH;

      drawRoundRect(ctx, 24, ry, width - 48, rowH - 10, 10);
      ctx.fillStyle = "#191d26";
      ctx.fill();
      ctx.strokeStyle = "#2a3140";
      ctx.stroke();

      ctx.fillStyle = "#f3f4f6";
      ctx.font = "bold 19px Arial";
      ctx.fillText(`${startIndex + i + 1}. ${dep.name}`, 44, ry + 33);

      ctx.fillStyle = "#60a5fa";
      ctx.font = "bold 18px Arial";
      const vw = ctx.measureText(dep.version).width;
      ctx.fillText(dep.version, width - 46 - vw, ry + 33);
    }
  }

  ctx.fillStyle = "#9ca3af";
  ctx.font = "15px Arial";
  ctx.fillText(
    `Author: ${info.author}  •  Updated: ${info.updatedAt}  •  ${info.npmUrl}`,
    28,
    height - 20
  );

  return canvas.toBuffer("image/png");
}

async function sendNpmPage({ api, event, info, page, unsendMessageID }) {
  const totalPages = Math.max(1, Math.ceil(info.deps.length / PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * PER_PAGE;
  const pageDeps = info.deps.slice(startIndex, startIndex + PER_PAGE);

  const cacheDir = path.join(__dirname, "cache");
  await fs.ensureDir(cacheDir);
  const outPath = path.join(cacheDir, `npm_p${safePage}_${Date.now()}.png`);

  const buffer = await renderNpmCard(info, pageDeps, safePage, totalPages, startIndex);
  await fs.writeFile(outPath, buffer);

  const lines = [
    `📦 npm Info: ${info.name} (v${info.latest})`,
    `📝 ${info.description}`,
    `📊 Downloads → 7d: ${formatNumber(info.downloads.week)} | 30d: ${formatNumber(
      info.downloads.month
    )} | 1y: ${formatNumber(info.downloads.year)}`,
    `📜 License: ${info.license} | 👤 Author: ${info.author} | 🕒 ${info.updatedAt}`,
    info.repoUrl ? `🐙 Repo: ${info.repoUrl}` : "",
    info.homepage ? `🌐 Homepage: ${info.homepage}` : "",
    info.keywords.length ? `🏷️ Tags: ${info.keywords.join(", ")}` : "",
    `🔗 ${info.npmUrl}`,
    "",
    info.deps.length
      ? `Dependencies (Page ${safePage}/${totalPages}):\n` +
        pageDeps
          .map((d, i) => `${startIndex + i + 1}. ${d.name} (${d.version})`)
          .join("\n")
      : "Dependencies: None",
    `\nReply: n/p (deps page) | d (all deps) | v (recent versions)`
  ]
    .filter(Boolean)
    .join("\n");

  if (!global.KuRuMiV3.onReply) global.KuRuMiV3.onReply = new Map();

  return api.sendMessage(
    {
      body: lines,
      attachment: fs.createReadStream(outPath)
    },
    event.threadID,
    (err, sentInfo) => {
      setTimeout(() => {
        fs.remove(outPath).catch(() => {});
      }, 6000);

      if (!err && sentInfo?.messageID) {
        if (unsendMessageID) {
          unsendSafe(api, unsendMessageID);
          global.KuRuMiV3.onReply.delete(unsendMessageID);
        }

        global.KuRuMiV3.onReply.set(sentInfo.messageID, {
          commandName: "npm",
          messageID: sentInfo.messageID,
          author: event.senderID,
          info,
          page: safePage
        });
      }
    },
    event.messageID
  );
}

module.exports = {
  config: {
    name: "npm",
    aliases: ["npmcheck", "pkginfo"],
    version: "1.1",
    author: "N1SA9",
    countDown: 5,
    role: 0,
    shortDescription: "Check all npm package details & downloads",
    longDescription: "Fetches npm registry metadata, downloads, and dependencies with auto-unsend reply pagination",
    category: "utility",
    guide: "{pn} <package-name>"
  },

  onStart: async function ({ api, event, args }) {
    const { threadID, messageID } = event;
    const pkgName = args.join(" ").trim();

    if (!pkgName) {
      reactMsg(api, messageID, "❌");
      return api.sendMessage(
        "❌ npm প্যাকেজের নাম দাও। যেমন: `npm axios` বা `npm @discordjs/core`",
        threadID,
        messageID
      );
    }

    reactMsg(api, messageID, "⏳");

    try {
      const info = await fetchNpmData(pkgName);
      await sendNpmPage({ api, event, info, page: 1 });
      reactMsg(api, messageID, "✅");
    } catch (err) {
      reactMsg(api, messageID, "❌");
      const status = err?.response?.status;
      if (status === 404) {
        return api.sendMessage(
          `❌ "${pkgName}" নামে কোনো npm প্যাকেজ পাওয়া যায়নি।`,
          threadID,
          messageID
        );
      }
      return api.sendMessage(
        `❌ npm info আনতে সমস্যা হয়েছে: ${err.message}`,
        threadID,
        messageID
      );
    }
  },

  onReply: async function ({ api, event, Reply }) {
    if (!Reply || Reply.commandName !== "npm") return;
    if (String(event.senderID) !== String(Reply.author)) return;

    const cmd = (event.body || "").trim().toLowerCase();
    const { info, page, messageID: botMsgID } = Reply;
    const totalPages = Math.max(1, Math.ceil(info.deps.length / PER_PAGE));

    if (cmd === "b" || cmd === "back") {
      reactMsg(api, event.messageID, "⏳");
      await sendNpmPage({ api, event, info, page, unsendMessageID: botMsgID });
      reactMsg(api, event.messageID, "✅");
      return;
    }

    if (cmd === "n" || cmd === "next") {
      if (page >= totalPages) {
        reactMsg(api, event.messageID, "❌");
        return api.sendMessage("❌ এটা শেষ পেজ।", event.threadID, event.messageID);
      }
      reactMsg(api, event.messageID, "⏳");
      await sendNpmPage({ api, event, info, page: page + 1, unsendMessageID: botMsgID });
      reactMsg(api, event.messageID, "✅");
      return;
    }

    if (cmd === "p" || cmd === "prev" || cmd === "previous") {
      if (page <= 1) {
        reactMsg(api, event.messageID, "❌");
        return api.sendMessage("❌ এটা প্রথম পেজ।", event.threadID, event.messageID);
      }
      reactMsg(api, event.messageID, "⏳");
      await sendNpmPage({ api, event, info, page: page - 1, unsendMessageID: botMsgID });
      reactMsg(api, event.messageID, "✅");
      return;
    }

    if (cmd === "d" || cmd === "deps") {
      const text = info.deps.length
        ? `📚 All Dependencies (${info.name}):\n\n` +
          info.deps.slice(0, 50).map((d, i) => `${i + 1}. ${d.name}: ${d.version}`).join("\n") +
          `\n\nReply 'b' to go back.`
        : `📚 কোনো dependency নেই।`;

      return api.sendMessage(text, event.threadID, (err, sentInfo) => {
        if (!err && sentInfo?.messageID) {
          unsendSafe(api, botMsgID);
          global.KuRuMiV3.onReply.delete(botMsgID);
          global.KuRuMiV3.onReply.set(sentInfo.messageID, {
            ...Reply,
            messageID: sentInfo.messageID
          });
        }
      }, event.messageID);
    }

    if (cmd === "v" || cmd === "versions") {
      const recent = info.versions.slice(0, 20);
      const text =
        `🏷️ Recent Versions (${info.name} — total ${info.totalVersions}):\n\n` +
        recent.join(", ") +
        `\n\nReply 'b' to go back.`;

      return api.sendMessage(text, event.threadID, (err, sentInfo) => {
        if (!err && sentInfo?.messageID) {
          unsendSafe(api, botMsgID);
          global.KuRuMiV3.onReply.delete(botMsgID);
          global.KuRuMiV3.onReply.set(sentInfo.messageID, {
            ...Reply,
            messageID: sentInfo.messageID
          });
        }
      }, event.messageID);
    }
  }
};
