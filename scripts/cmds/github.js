const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");
const { createCanvas, loadImage } = require("canvas");

const PER_PAGE = 7;

function reactMsg(api, messageID, emoji) {
  try {
    api.setMessageReaction(emoji, messageID, () => {}, true);
  } catch (_) {}
}

function getHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "KuRuMiV3-GitHub-Checker"
  };
  const token =
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    global.KuRuMiV3?.config?.githubToken ||
    "";
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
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

function computeTopLanguages(repos, limit = 5) {
  const map = new Map();
  for (const r of repos || []) {
    if (!r?.language) continue;
    map.set(r.language, (map.get(r.language) || 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function formatEvent(ev) {
  const repoName = ev?.repo?.name || "unknown/repo";
  const time = ev?.created_at ? ev.created_at.replace("T", " ").slice(0, 16) : "";
  switch (ev?.type) {
    case "PushEvent": {
      const commits = ev?.payload?.commits?.length || ev?.payload?.size || 0;
      return `Push (${commits} commit) → ${repoName} [${time}]`;
    }
    case "CreateEvent":
      return `Create ${ev?.payload?.ref_type || "item"} ${ev?.payload?.ref || ""} → ${repoName} [${time}]`;
    case "WatchEvent":
      return `Starred → ${repoName} [${time}]`;
    case "ForkEvent":
      return `Forked → ${repoName} [${time}]`;
    case "PullRequestEvent":
      return `PR ${ev?.payload?.action || ""} → ${repoName} [${time}]`;
    case "IssuesEvent":
      return `Issue ${ev?.payload?.action || ""} → ${repoName} [${time}]`;
    case "ReleaseEvent":
      return `Release ${ev?.payload?.release?.tag_name || ""} → ${repoName} [${time}]`;
    default:
      return `${ev?.type || "Event"} → ${repoName} [${time}]`;
  }
}

async function fetchAvatar(url) {
  if (!url) return null;
  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 12000,
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    const buf = Buffer.from(res.data);
    return buf.length > 300 ? buf : null;
  } catch (_) {
    return null;
  }
}

async function renderGitHubCard(user, repos, orgs, events, page, totalPages, startIndex) {
  const width = 940;
  const headerH = 275;
  const rowH = 92;
  const footerH = 56;
  const height = headerH + repos.length * rowH + footerH + 24;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0d1117";
  ctx.fillRect(0, 0, width, height);

  // Header panel
  drawRoundRect(ctx, 24, 20, width - 48, headerH - 32, 16);
  ctx.fillStyle = "#161b22";
  ctx.fill();
  ctx.strokeStyle = "#30363d";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Avatar
  const avX = 48;
  const avY = 42;
  const avR = 64;
  ctx.save();
  ctx.beginPath();
  ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
  ctx.clip();
  const avBuf = await fetchAvatar(user.avatar_url);
  if (avBuf) {
    try {
      const img = await loadImage(avBuf);
      ctx.drawImage(img, avX, avY, avR * 2, avR * 2);
    } catch (_) {
      ctx.fillStyle = "#21262d";
      ctx.fillRect(avX, avY, avR * 2, avR * 2);
    }
  } else {
    ctx.fillStyle = "#21262d";
    ctx.fillRect(avX, avY, avR * 2, avR * 2);
  }
  ctx.restore();

  // User info
  const infoX = 202;
  ctx.fillStyle = "#f0f6fc";
  ctx.font = "bold 30px Arial";
  ctx.fillText(user.name || user.login, infoX, 78);

  ctx.fillStyle = "#8b949e";
  ctx.font = "20px Arial";
  ctx.fillText(
    `@${user.login}  •  ${user.type || "User"}${user.hireable ? "  •  Hireable" : ""}`,
    infoX,
    110
  );

  if (user.bio) {
    ctx.fillStyle = "#c9d1d9";
    ctx.font = "18px Arial";
    const bioLines = wrapLines(ctx, user.bio, width - infoX - 60, 2);
    let by = 142;
    for (const line of bioLines) {
      ctx.fillText(line, infoX, by);
      by += 24;
    }
  }

  // Stats pills
  const totalStars = (repos || []).reduce((s, r) => s + (r.stargazers_count || 0), 0);
  const totalForks = (repos || []).reduce((s, r) => s + (r.forks_count || 0), 0);

  const stats = [
    `Repos: ${user.public_repos ?? 0}`,
    `Stars: ${totalStars}`,
    `Forks: ${totalForks}`,
    `Followers: ${user.followers ?? 0}`,
    `Following: ${user.following ?? 0}`,
    `Orgs: ${(orgs || []).length}`
  ];
  let sx = 48;
  const sy = 192;
  for (const st of stats) {
    ctx.font = "bold 15px Arial";
    const sw = ctx.measureText(st).width + 22;
    if (sx + sw > width - 48) break;
    drawRoundRect(ctx, sx, sy, sw, 30, 8);
    ctx.fillStyle = "#21262d";
    ctx.fill();
    ctx.strokeStyle = "#30363d";
    ctx.stroke();
    ctx.fillStyle = "#58a6ff";
    ctx.fillText(st, sx + 11, sy + 20);
    sx += sw + 10;
  }

  // Top Languages bar
  const topLangs = computeTopLanguages(repos, 5);
  if (topLangs.length) {
    ctx.fillStyle = "#8b949e";
    ctx.font = "15px Arial";
    const langText = `Top Languages: ${topLangs.map(([l, c]) => `${l} (${c})`).join("  •  ")}`;
    ctx.fillText(langText, 48, 238);
  }

  // Page badge top-right
  drawRoundRect(ctx, width - 178, 42, 130, 34, 10);
  ctx.fillStyle = "#21262d";
  ctx.fill();
  ctx.fillStyle = "#c9d1d9";
  ctx.font = "bold 16px Arial";
  ctx.fillText(`Page ${page}/${totalPages}`, width - 158, 65);

  // Repositories list
  const startY = headerH + 6;
  for (let i = 0; i < repos.length; i++) {
    const repo = repos[i];
    const idx = startIndex + i + 1;
    const ry = startY + i * rowH;

    drawRoundRect(ctx, 24, ry, width - 48, rowH - 12, 12);
    ctx.fillStyle = "#161b22";
    ctx.fill();
    ctx.strokeStyle = "#30363d";
    ctx.stroke();

    ctx.fillStyle = "#58a6ff";
    ctx.font = "bold 21px Arial";
    ctx.fillText(`${idx}. ${repo.name}`, 44, ry + 32);

    if (repo.private) {
      const nameW = ctx.measureText(`${idx}. ${repo.name}`).width;
      drawRoundRect(ctx, 44 + nameW + 12, ry + 13, 76, 24, 10);
      ctx.fillStyle = "#30363d";
      ctx.fill();
      ctx.fillStyle = "#f0f6fc";
      ctx.font = "bold 13px Arial";
      ctx.fillText("Private", 54 + nameW + 12, ry + 30);
    }

    ctx.fillStyle = "#8b949e";
    ctx.font = "16px Arial";
    const desc = repo.description || "No description";
    const dLines = wrapLines(ctx, desc, width - 260, 1);
    ctx.fillText(dLines[0] || "", 44, ry + 60);

    const meta = [
      repo.language ? `● ${repo.language}` : "",
      `★ ${repo.stargazers_count ?? 0}`,
      `⑂ ${repo.forks_count ?? 0}`
    ]
      .filter(Boolean)
      .join("   ");
    ctx.fillStyle = "#c9d1d9";
    ctx.font = "bold 16px Arial";
    const mw = ctx.measureText(meta).width;
    ctx.fillText(meta, width - 48 - mw, ry + 46);
  }

  // Footer
  ctx.fillStyle = "#8b949e";
  ctx.font = "16px Arial";
  const created = user.created_at ? user.created_at.slice(0, 10) : "N/A";
  const loc = user.location || "N/A";
  ctx.fillText(
    `📍 ${loc}  •  🗓️ Joined: ${created}  •  ⚡ Events: ${(events || []).length}  •  ${user.html_url}`,
    28,
    height - 20
  );

  return canvas.toBuffer("image/png");
}

async function sendGitHubPage({ api, event, user, repos, orgs, events, page }) {
  const totalPages = Math.max(1, Math.ceil(repos.length / PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * PER_PAGE;
  const pageRepos = repos.slice(startIndex, startIndex + PER_PAGE);

  const cacheDir = path.join(__dirname, "cache");
  await fs.ensureDir(cacheDir);
  const outPath = path.join(cacheDir, `gh_${user.login}_p${safePage}_${Date.now()}.png`);

  const buffer = await renderGitHubCard(
    user,
    pageRepos,
    orgs,
    events,
    safePage,
    totalPages,
    startIndex
  );
  await fs.writeFile(outPath, buffer);

  const totalStars = (repos || []).reduce((s, r) => s + (r.stargazers_count || 0), 0);
  const totalForks = (repos || []).reduce((s, r) => s + (r.forks_count || 0), 0);

  const lines = [
    `🐙 GitHub Info: ${user.name || user.login} (@${user.login})`,
    `📦 Repos: ${user.public_repos ?? 0} | ⭐ Stars: ${totalStars} | ⑂ Forks: ${totalForks}`,
    `👥 Followers: ${user.followers ?? 0} | Following: ${user.following ?? 0} | 🏢 Orgs: ${(orgs || []).length}`,
    user.company ? `🏢 Company: ${user.company}` : "",
    user.location ? `📍 Location: ${user.location}` : "",
    user.blog ? `🌐 Blog: ${user.blog}` : "",
    `🔗 ${user.html_url}`,
    "",
    ...pageRepos.map(
      (r, i) =>
        `${startIndex + i + 1}. ${r.name} (★ ${r.stargazers_count ?? 0}${r.language ? ` • ${r.language}` : ""})`
    ),
    `\nReply: 1-${repos.length} (repo info) | e (events) | o (orgs) | n/p (page) • Page ${safePage}/${totalPages}`
  ]
    .filter((x) => x !== "")
    .join("\n");

  if (!global.KuRuMiV3.onReply) global.KuRuMiV3.onReply = new Map();

  return api.sendMessage(
    {
      body: lines,
      attachment: fs.createReadStream(outPath)
    },
    event.threadID,
    (err, info) => {
      setTimeout(() => {
        fs.remove(outPath).catch(() => {});
      }, 6000);

      if (!err && info?.messageID) {
        global.KuRuMiV3.onReply.set(info.messageID, {
          commandName: "github",
          messageID: info.messageID,
          author: event.senderID,
          user,
          repos,
          orgs,
          events,
          page: safePage
        });
      }
    },
    event.messageID
  );
}

function formatRepoDetail(repo) {
  return [
    `📁 Repo: ${repo.full_name}`,
    `📝 Desc: ${repo.description || "N/A"}`,
    `💻 Language: ${repo.language || "N/A"} | 🌿 Branch: ${repo.default_branch || "main"}`,
    `⭐ Stars: ${repo.stargazers_count ?? 0} | ⑂ Forks: ${repo.forks_count ?? 0} | 👁️ Watchers: ${repo.watchers_count ?? 0}`,
    `🐛 Open Issues: ${repo.open_issues_count ?? 0} | 📦 Size: ${repo.size ?? 0} KB`,
    `📜 License: ${repo.license?.name || "None"}`,
    `🕒 Pushed: ${repo.pushed_at ? repo.pushed_at.replace("T", " ").slice(0, 16) : "N/A"}`,
    `🔗 ${repo.html_url}`,
    `📋 Clone: ${repo.clone_url}`,
    `\nReply 'b' to go back to list.`
  ].join("\n");
}

module.exports = {
  config: {
    name: "github",
    aliases: ["gh", "gitinfo"],
    version: "1.1",
    author: "N1SA9",
    countDown: 5,
    role: 0,
    shortDescription: "Check GitHub profile, repos, languages, orgs & events",
    longDescription: "Fetches GitHub profile, repos, top languages, orgs, recent events, and repo details with reply navigation",
    category: "utility",
    guide: "{pn} <username> [repo]"
  },

  onStart: async function ({ api, event, args }) {
    const { threadID, messageID } = event;
    const rawInput = (args[0] || "").trim();
    const repoArg = (args[1] || "").trim();

    if (!rawInput) {
      reactMsg(api, messageID, "❌");
      return api.sendMessage(
        "❌ GitHub username দাও। যেমন: `github N1SA9EDITZ` বা `github N1SA9EDITZ Bruxa-Vault`",
        threadID,
        messageID
      );
    }

    const username = rawInput
      .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
      .replace(/\/.*$/, "")
      .replace(/^@/, "");

    reactMsg(api, messageID, "⏳");

    try {
      const headers = getHeaders();
      const [userRes, reposRes, orgsRes, eventsRes] = await Promise.all([
        axios.get(`https://api.github.com/users/${encodeURIComponent(username)}`, {
          headers,
          timeout: 20000
        }),
        axios.get(
          `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`,
          { headers, timeout: 25000 }
        ),
        axios
          .get(`https://api.github.com/users/${encodeURIComponent(username)}/orgs`, {
            headers,
            timeout: 15000
          })
          .catch(() => ({ data: [] })),
        axios
          .get(
            `https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=20`,
            { headers, timeout: 15000 }
          )
          .catch(() => ({ data: [] }))
      ]);

      const user = userRes.data;
      const repos = Array.isArray(reposRes.data) ? reposRes.data : [];
      const orgs = Array.isArray(orgsRes.data) ? orgsRes.data : [];
      const events = Array.isArray(eventsRes.data) ? eventsRes.data : [];

      if (repoArg) {
        const found = repos.find(
          (r) =>
            r.name.toLowerCase() === repoArg.toLowerCase() ||
            r.full_name.toLowerCase() === repoArg.toLowerCase()
        );
        if (!found) {
          reactMsg(api, messageID, "❌");
          return api.sendMessage(`❌ "${repoArg}" নামে কোনো repo পাওয়া যায়নি।`, threadID, messageID);
        }
        reactMsg(api, messageID, "✅");
        return api.sendMessage(formatRepoDetail(found), threadID, messageID);
      }

      await sendGitHubPage({ api, event, user, repos, orgs, events, page: 1 });
      reactMsg(api, messageID, "✅");
    } catch (err) {
      reactMsg(api, messageID, "❌");
      const status = err?.response?.status;
      if (status === 404) {
        return api.sendMessage(`❌ "${username}" নামে কোনো GitHub অ্যাকাউন্ট পাওয়া যায়নি।`, threadID, messageID);
      }
      if (status === 403) {
        return api.sendMessage(
          "⚠️ GitHub API rate limit hit হয়েছে। `GITHUB_TOKEN` সেট করলে লিমিট বাড়বে।",
          threadID,
          messageID
        );
      }
      return api.sendMessage(`❌ GitHub info আনতে সমস্যা হয়েছে: ${err.message}`, threadID, messageID);
    }
  },

  onReply: async function ({ api, event, Reply }) {
    if (!Reply || Reply.commandName !== "github") return;
    if (String(event.senderID) !== String(Reply.author)) return;

    const raw = (event.body || "").trim();
    const cmd = raw.toLowerCase();
    const { user, repos, orgs, events, page } = Reply;
    const totalPages = Math.max(1, Math.ceil(repos.length / PER_PAGE));

    if (cmd === "b" || cmd === "back") {
      reactMsg(api, event.messageID, "⏳");
      await sendGitHubPage({ api, event, user, repos, orgs, events, page });
      reactMsg(api, event.messageID, "✅");
      return;
    }

    if (cmd === "n" || cmd === "next") {
      if (page >= totalPages) {
        reactMsg(api, event.messageID, "❌");
        return api.sendMessage("❌ এটা শেষ পেজ।", event.threadID, event.messageID);
      }
      reactMsg(api, event.messageID, "⏳");
      await sendGitHubPage({ api, event, user, repos, orgs, events, page: page + 1 });
      reactMsg(api, event.messageID, "✅");
      return;
    }

    if (cmd === "p" || cmd === "prev" || cmd === "previous") {
      if (page <= 1) {
        reactMsg(api, event.messageID, "❌");
        return api.sendMessage("❌ এটা প্রথম পেজ।", event.threadID, event.messageID);
      }
      reactMsg(api, event.messageID, "⏳");
      await sendGitHubPage({ api, event, user, repos, orgs, events, page: page - 1 });
      reactMsg(api, event.messageID, "✅");
      return;
    }

    if (cmd === "e" || cmd === "events") {
      const list = (events || []).slice(0, 10).map((ev, i) => `${i + 1}. ${formatEvent(ev)}`);
      const text = list.length
        ? `⚡ Recent Events (@${user.login}):\n\n${list.join("\n")}\n\nReply 'b' to go back.`
        : `⚡ কোনো সাম্প্রতিক পাবলিক ইভেন্ট পাওয়া যায়নি।`;
      return api.sendMessage(text, event.threadID, (err, info) => {
        if (!err && info?.messageID) {
          global.KuRuMiV3.onReply.set(info.messageID, { ...Reply, messageID: info.messageID });
        }
      }, event.messageID);
    }

    if (cmd === "o" || cmd === "orgs") {
      const list = (orgs || []).map((o, i) => `${i + 1}. ${o.login} — ${o.description || "Organization"}`);
      const text = list.length
        ? `🏢 Organizations (@${user.login}):\n\n${list.join("\n")}\n\nReply 'b' to go back.`
        : `🏢 কোনো Organization পাওয়া যায়নি।`;
      return api.sendMessage(text, event.threadID, (err, info) => {
        if (!err && info?.messageID) {
          global.KuRuMiV3.onReply.set(info.messageID, { ...Reply, messageID: info.messageID });
        }
      }, event.messageID);
    }

    const pick = parseInt(raw, 10);
    if (!Number.isNaN(pick) && String(pick) === raw) {
      if (pick < 1 || pick > repos.length) {
        reactMsg(api, event.messageID, "❌");
        return api.sendMessage(`❌ 1 থেকে ${repos.length} এর মধ্যে নাম্বার দাও।`, event.threadID, event.messageID);
      }
      const repo = repos[pick - 1];
      reactMsg(api, event.messageID, "✅");
      return api.sendMessage(formatRepoDetail(repo), event.threadID, (err, info) => {
        if (!err && info?.messageID) {
          global.KuRuMiV3.onReply.set(info.messageID, { ...Reply, messageID: info.messageID });
        }
      }, event.messageID);
    }
  }
};
