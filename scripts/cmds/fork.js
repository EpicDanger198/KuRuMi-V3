const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const moment = require("moment-timezone");
const { createCanvas, loadImage } = require("canvas");
// Fonts (and the roundRect/fitFont helpers below) used to be duplicated between fork.js,
// profile2.js and welcome.js - now all canvas commands share one copy. See scripts/cmds/lib/canvasFonts.js.
const { STACK, MONO, loadFonts, roundRect, fitFont } = require("./lib/canvasFonts.js");

// ───────── settings ─────────
const REPO = "EpicDanger198/KuRuMi-V3";
const REPO_URL = `https://github.com/${REPO}.git`;
const TITLE = "KuRuMi V3";
const IMG_URL = ""; // chaile onno pic er link dite paro, khali thakle niche embed kora Kurumi pic use hobe
const W = 1280;
const H = 720;

const font = (size, weight = "bold") => `${weight} ${size}px ${STACK}`;

// ───────── github stats (10 min cache) ─────────
let statCache = { t: 0, data: null };
async function getStats() {
	if (statCache.data && Date.now() - statCache.t < 10 * 60 * 1000) return statCache.data;
	try {
		const { data } = await axios.get(`https://api.github.com/repos/${REPO}`, {
			timeout: 8000,
			headers: { "User-Agent": "KuRuMiV3-bot", Accept: "application/vnd.github+json" }
		});
		statCache = {
			t: Date.now(),
			data: {
				stars: data.stargazers_count,
				forks: data.forks_count,
				lang: data.language || "JavaScript",
				updated: data.pushed_at || data.updated_at
			}
		};
		return statCache.data;
	} catch (e) {
		return statCache.data || null;
	}
}

const fmt = n => (n == null ? "—" : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n));

// ───────── helpers (roundRect/fitFont are shared - see lib/canvasFonts.js) ─────────
function starIcon(ctx, x, y, r, color) {
	ctx.save();
	ctx.fillStyle = color;
	ctx.beginPath();
	for (let i = 0; i < 10; i++) {
		const a = -Math.PI / 2 + (i * Math.PI) / 5;
		const rr = i % 2 ? r * 0.45 : r;
		ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
	}
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

function forkIcon(ctx, x, y, s, color) {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = s * 0.16;
	ctx.lineCap = "round";
	const dot = (dx, dy) => { ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, s * 0.17, 0, Math.PI * 2); ctx.fill(); };
	dot(-0.4, -0.6); dot(0.4, -0.6); dot(0, 0.65);
	ctx.beginPath();
	ctx.moveTo(x - 0.4 * s, y - 0.45 * s);
	ctx.quadraticCurveTo(x - 0.4 * s, y + 0.1 * s, x, y + 0.15 * s);
	ctx.quadraticCurveTo(x + 0.4 * s, y + 0.1 * s, x + 0.4 * s, y - 0.45 * s);
	ctx.moveTo(x, y + 0.15 * s);
	ctx.lineTo(x, y + 0.5 * s);
	ctx.stroke();
	ctx.restore();
}

function codeIcon(ctx, x, y, s, color) {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.lineWidth = s * 0.16;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.beginPath();
	ctx.moveTo(x - 0.25 * s, y - 0.45 * s); ctx.lineTo(x - 0.7 * s, y); ctx.lineTo(x - 0.25 * s, y + 0.45 * s);
	ctx.moveTo(x + 0.25 * s, y - 0.45 * s); ctx.lineTo(x + 0.7 * s, y); ctx.lineTo(x + 0.25 * s, y + 0.45 * s);
	ctx.stroke();
	ctx.restore();
}

// Kurumi er clock (roman numeral)
function drawClock(ctx, x, y, r, alpha, hands = true, bezel = false) {
	const nums = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.strokeStyle = "#ffc457";
	ctx.fillStyle = "#ffc457";
	ctx.lineWidth = 3;
	ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
	ctx.lineWidth = 1.5;
	if (!bezel) { ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.stroke(); }
	for (let i = 0; i < 60; i++) {
		if (bezel && i % 5 === 0) continue;
		const a = (i / 60) * Math.PI * 2;
		const l = bezel ? 5 : i % 5 ? r * 0.04 : r * 0.08;
		ctx.lineWidth = i % 5 ? 1.5 : 3;
		ctx.beginPath();
		ctx.moveTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2));
		ctx.lineTo(x + Math.cos(a) * (r - 2 - l), y + Math.sin(a) * (r - 2 - l));
		ctx.stroke();
	}
	ctx.font = `bold ${bezel ? 15 : Math.round(r * 0.11)}px "PfpSans", serif`;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	nums.forEach((n, i) => {
		const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
		const nr = bezel ? r - 15 : r * 0.68;
		ctx.save();
		ctx.translate(x + Math.cos(a) * nr, y + Math.sin(a) * nr);
		if (bezel) ctx.rotate(a + Math.PI / 2);
		ctx.fillText(n, 0, 0);
		ctx.restore();
	});
	if (hands) {
		const t = moment().tz("Asia/Dhaka");
		const hA = ((t.hours() % 12) + t.minutes() / 60) / 12 * Math.PI * 2 - Math.PI / 2;
		const mA = t.minutes() / 60 * Math.PI * 2 - Math.PI / 2;
		ctx.lineCap = "round";
		ctx.lineWidth = 6;
		ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(hA) * r * 0.4, y + Math.sin(hA) * r * 0.4); ctx.stroke();
		ctx.lineWidth = 4;
		ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(mA) * r * 0.6, y + Math.sin(mA) * r * 0.6); ctx.stroke();
		ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
	}
	ctx.restore();
}

async function getImage() {
	if (IMG_URL) {
		try {
			const res = await axios.get(IMG_URL, { responseType: "arraybuffer", timeout: 15000 });
			return await loadImage(Buffer.from(res.data));
		} catch (e) {}
	}
	return loadImage(Buffer.from(KURUMI_IMG, "base64"));
}

// ───────── banner ─────────
async function drawBanner(stats) {
	const canvas = createCanvas(W, H);
	const ctx = canvas.getContext("2d");
	const img = await getImage();

	// blurred pic background
	const tiny = createCanvas(24, 14);
	const tctx = tiny.getContext("2d");
	tctx.drawImage(img, 0, img.height * 0.2, img.width, img.height * 0.56, 0, 0, 24, 14);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(tiny, 0, 0, W, H);
	const dark = ctx.createRadialGradient(W / 2, H * 0.4, 100, W / 2, H / 2, W * 0.75);
	dark.addColorStop(0, "rgba(40,4,10,0.72)");
	dark.addColorStop(1, "rgba(6,0,2,0.94)");
	ctx.fillStyle = dark;
	ctx.fillRect(0, 0, W, H);

	// big faint clock behind
	drawClock(ctx, W - 140, 130, 250, 0.13);

	// embers
	for (let i = 0; i < 90; i++) {
		const x = Math.random() * W, y = Math.random() * H * 0.7, r = Math.random() * 2.4 + 0.4;
		ctx.save();
		ctx.fillStyle = Math.random() < 0.6 ? "rgba(255,90,60,0.9)" : "rgba(255,200,90,0.9)";
		ctx.shadowColor = "#ff4a2e";
		ctx.shadowBlur = 10;
		ctx.globalAlpha = Math.random() * 0.7 + 0.2;
		ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
		ctx.restore();
	}

	// crimson grid floor
	const horizon = 500, vx = W / 2;
	ctx.save();
	const floor = ctx.createLinearGradient(0, horizon, 0, H);
	floor.addColorStop(0, "rgba(255,40,70,0)");
	floor.addColorStop(1, "rgba(255,40,70,0.16)");
	ctx.fillStyle = floor;
	ctx.fillRect(0, horizon, W, H - horizon);
	ctx.strokeStyle = "rgba(255,60,80,0.5)";
	ctx.lineWidth = 1.5;
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 8;
	for (let i = -20; i <= 20; i++) {
		ctx.beginPath(); ctx.moveTo(vx, horizon); ctx.lineTo(vx + i * 140, H); ctx.stroke();
	}
	for (let i = 1; i <= 10; i++) {
		const t = Math.pow(i / 10, 2.2);
		ctx.globalAlpha = 0.2 + t * 0.8;
		ctx.beginPath(); ctx.moveTo(0, horizon + t * (H - horizon)); ctx.lineTo(W, horizon + t * (H - horizon)); ctx.stroke();
	}
	ctx.restore();

	// card
	const cx = 100, cy = 95, cw = 1080, ch = 440, cr = 36;
	ctx.save();
	ctx.shadowColor = "rgba(0,0,0,0.9)";
	ctx.shadowBlur = 60;
	ctx.shadowOffsetY = 40;
	ctx.fillStyle = "#000";
	roundRect(ctx, cx + 10, cy + 10, cw, ch, cr);
	ctx.fill();
	ctx.restore();
	for (let d = 22; d > 0; d--) {
		ctx.fillStyle = `rgb(${120 - d * 3},${12 + d},${24 - d / 2})`;
		roundRect(ctx, cx + d, cy + d, cw, ch, cr);
		ctx.fill();
	}
	const face = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
	face.addColorStop(0, "rgba(62,10,22,0.96)");
	face.addColorStop(1, "rgba(16,3,8,0.97)");
	ctx.fillStyle = face;
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.fill();

	// gloss + shine
	ctx.save();
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.clip();
	const gloss = ctx.createLinearGradient(cx, cy, cx, cy + ch * 0.55);
	gloss.addColorStop(0, "rgba(255,255,255,0.11)");
	gloss.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = gloss;
	ctx.fillRect(cx, cy, cw, ch * 0.55);
	ctx.translate(cx + cw * 0.66, cy);
	ctx.rotate(0.45);
	const shine = ctx.createLinearGradient(0, 0, 90, 0);
	shine.addColorStop(0, "rgba(255,255,255,0)");
	shine.addColorStop(0.5, "rgba(255,255,255,0.06)");
	shine.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = shine;
	ctx.fillRect(0, -100, 90, ch + 300);
	ctx.restore();

	// red-gold border
	const border = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
	border.addColorStop(0, "#ffc457");
	border.addColorStop(0.5, "#ff2a4b");
	border.addColorStop(1, "#ffc457");
	ctx.save();
	ctx.strokeStyle = border;
	ctx.lineWidth = 4;
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 25;
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.stroke();
	ctx.restore();

	// ── pic with clock bezel ──
	const ax = cx + 235, ay = cy + ch / 2, ar = 150;
	ctx.save();
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 50;
	const ring = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
	ring.addColorStop(0, "#ffe29a");
	ring.addColorStop(0.5, "#c8891f");
	ring.addColorStop(1, "#ffe29a");
	ctx.fillStyle = ring;
	ctx.beginPath(); ctx.arc(ax, ay, ar + 44, 0, Math.PI * 2); ctx.fill();
	ctx.restore();
	ctx.fillStyle = "#1a0408";
	ctx.beginPath(); ctx.arc(ax, ay, ar + 36, 0, Math.PI * 2); ctx.fill();
	drawClock(ctx, ax, ay, ar + 34, 0.95, false, true);
	ctx.fillStyle = "#c8891f";
	ctx.beginPath(); ctx.arc(ax, ay, ar + 5, 0, Math.PI * 2); ctx.fill();

	ctx.save();
	ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
	ctx.drawImage(img, ax - ar, ay - ar, ar * 2, ar * 2);
	const shade = ctx.createRadialGradient(ax - ar * 0.4, ay - ar * 0.5, ar * 0.1, ax, ay, ar * 1.05);
	shade.addColorStop(0, "rgba(255,255,255,0.18)");
	shade.addColorStop(0.5, "rgba(255,255,255,0)");
	shade.addColorStop(1, "rgba(0,0,0,0.45)");
	ctx.fillStyle = shade;
	ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
	ctx.restore();

	// ── text side ──
	const tx = cx + 500;
	const maxW = cx + cw - 50 - tx;
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";

	ctx.save();
	ctx.fillStyle = "#ffc457";
	ctx.shadowColor = "#ff8a2e";
	ctx.shadowBlur = 12;
	ctx.font = font(22);
	ctx.fillText("G I T H U B   R E P O S I T O R Y", tx, cy + 70);
	ctx.restore();

	// top-right badge
	const badge = stats && stats.updated ? `UPDATED ${moment(stats.updated).fromNow().toUpperCase()}` : "OPEN SOURCE";
	ctx.font = font(17);
	const bw = ctx.measureText(badge).width + 36;
	const bx = cx + cw - bw - 40, by = cy - 17;
	ctx.save();
	const bgB = ctx.createLinearGradient(bx, by, bx, by + 34);
	bgB.addColorStop(0, "#ff3b5c");
	bgB.addColorStop(1, "#8a0018");
	ctx.fillStyle = bgB;
	ctx.strokeStyle = "#ffc457";
	ctx.lineWidth = 2;
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 12;
	roundRect(ctx, bx, by, bw, 34, 17);
	ctx.fill(); ctx.stroke();
	ctx.restore();
	ctx.fillStyle = "#fff";
	ctx.fillText(badge, bx + 18, by + 23);

	// 3D title
	const titleY = cy + 160;
	const size = fitFont(ctx, TITLE, maxW, 92, 40);
	const depth = Math.round(size / 9);
	for (let i = depth; i > 0; i--) {
		ctx.fillStyle = `rgb(${150 - i * 8},${10 + i},${25})`;
		ctx.fillText(TITLE, tx + i * 0.9, titleY + i * 0.9);
	}
	ctx.save();
	const tg = ctx.createLinearGradient(tx, titleY - size, tx, titleY);
	tg.addColorStop(0, "#fff6dc");
	tg.addColorStop(0.55, "#ffd27a");
	tg.addColorStop(1, "#ff7a3d");
	ctx.fillStyle = tg;
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 20;
	ctx.fillText(TITLE, tx, titleY);
	ctx.restore();

	const ul = ctx.createLinearGradient(tx, 0, tx + maxW, 0);
	ul.addColorStop(0, "#ffc457");
	ul.addColorStop(0.6, "#ff2a4b");
	ul.addColorStop(1, "rgba(255,42,75,0)");
	ctx.save();
	ctx.fillStyle = ul;
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 12;
	roundRect(ctx, tx, titleY + 20, maxW, 5, 3);
	ctx.fill();
	ctx.restore();

	// repo path
	ctx.fillStyle = "rgba(255,255,255,0.88)";
	fitFont(ctx, REPO.replace("/", " / "), maxW, 26, 16, MONO);
	ctx.fillText(REPO.replace("/", " / "), tx, titleY + 68);

	// stat chips
	const chips = [
		{ icon: "star", text: `${fmt(stats && stats.stars)} Stars` },
		{ icon: "fork", text: `${fmt(stats && stats.forks)} Forks` },
		{ icon: "code", text: (stats && stats.lang) || "JavaScript" }
	];
	let chx = tx;
	const chy = titleY + 95;
	ctx.font = font(20);
	chips.forEach(c => {
		const w = ctx.measureText(c.text).width + 66;
		ctx.save();
		ctx.fillStyle = "rgba(255,255,255,0.06)";
		ctx.strokeStyle = "rgba(255,196,87,0.55)";
		ctx.lineWidth = 1.5;
		roundRect(ctx, chx, chy, w, 46, 23);
		ctx.fill(); ctx.stroke();
		ctx.restore();
		const ix = chx + 26, iy = chy + 23;
		if (c.icon === "star") starIcon(ctx, ix, iy, 11, "#ffc457");
		if (c.icon === "fork") forkIcon(ctx, ix, iy, 14, "#ffc457");
		if (c.icon === "code") codeIcon(ctx, ix, iy, 14, "#ffc457");
		ctx.fillStyle = "#fff";
		ctx.font = font(20);
		ctx.fillText(c.text, chx + 46, chy + 30);
		chx += w + 12;
	});

	// fork button
	const btY = chy + 72, btH = 56;
	ctx.font = font(22);
	const btText = "FORK NOW";
	const btW = ctx.measureText(btText).width + 92;
	ctx.save();
	const bg = ctx.createLinearGradient(tx, btY, tx + btW, btY + btH);
	bg.addColorStop(0, "#ff3b5c");
	bg.addColorStop(1, "#a3001c");
	ctx.fillStyle = bg;
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 25;
	roundRect(ctx, tx, btY, btW, btH, 28);
	ctx.fill();
	ctx.restore();
	ctx.save();
	roundRect(ctx, tx, btY, btW, btH, 28);
	ctx.clip();
	ctx.fillStyle = "rgba(255,255,255,0.18)";
	ctx.fillRect(tx, btY, btW, btH / 2);
	ctx.restore();
	ctx.fillStyle = "#fff";
	ctx.font = font(22);
	ctx.fillText(btText, tx + 28, btY + 36);
	// arrow
	const arX = tx + btW - 46, arY = btY + btH / 2;
	ctx.save();
	ctx.strokeStyle = "#fff";
	ctx.lineWidth = 3.5;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.beginPath();
	ctx.moveTo(arX, arY); ctx.lineTo(arX + 22, arY);
	ctx.moveTo(arX + 13, arY - 9); ctx.lineTo(arX + 22, arY); ctx.lineTo(arX + 13, arY + 9);
	ctx.stroke();
	ctx.restore();

	ctx.fillStyle = "rgba(255,220,180,0.75)";
	const urlTxt = `github.com/${REPO}`;
	fitFont(ctx, urlTxt, maxW - btW - 24, 18, 12, MONO);
	ctx.fillText(urlTxt, tx + btW + 22, btY + 35);

	// footer
	ctx.save();
	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.8)";
	ctx.shadowColor = "#ff2a4b";
	ctx.shadowBlur = 10;
	ctx.font = font(22);
	ctx.fillText("─  Made by N1SA9 EditZ  ─", W / 2, H - 38);
	ctx.restore();

	return canvas.toBuffer("image/png");
}

async function sendRepo(message) {
	const out = path.join(__dirname, "cache", `fork_${Date.now()}.png`);
	try {
		await fs.ensureDir(path.dirname(out));
		const [stats] = await Promise.all([getStats(), loadFonts()]);
		await fs.writeFile(out, await drawBanner(stats));
		await message.reply({
			body: `🚀 𝗞𝘂𝗥𝘂𝗠𝗶 𝗩3 𝗥𝗲𝗽𝗼
${stats ? `\n⭐ Stars: ${fmt(stats.stars)}  |  🍴 Forks: ${fmt(stats.forks)}\n` : ""}
🔗 Fork Here:
${REPO_URL}

— ɴiនꫝɴ✘Ꭼᴅɪᴛᴢ ⸙`,
			attachment: fs.createReadStream(out)
		});
	} catch (err) {
		console.error("[fork]", err);
		return message.reply(`🚀 𝗞𝘂𝗥𝘂𝗠𝗶 𝗩3 𝗥𝗲𝗽𝗼\n\n🔗 Fork Here:\n${REPO_URL}\n\n— ɴiនꫝɴ✘Ꭼᴅɪᴛᴢ ⸙`);
	} finally {
		setTimeout(() => fs.remove(out).catch(() => {}), 10000);
	}
}

module.exports = {
	config: {
		name: "fork",
		aliases: ["repo"],
		version: "3.0",
		author: "N1SA9",
		countDown: 5,
		role: 0,
		shortDescription: "Send repo with 3D banner",
		longDescription: "KuRuMi V3 repo info with canvas banner",
		category: "info",
		guide: "{pn} | prefix chara: fork / repo"
	},

	onLoad: function () {
		loadFonts().catch(() => {});
	},

	onStart: async function ({ message }) {
		return sendRepo(message);
	},

	onChat: async function ({ event, message }) {
		const text = event.body?.toLowerCase().trim();
		if (text !== "fork" && text !== "repo") return;
		return sendRepo(message);
	}
};

// ───────── embedded Kurumi image (jpg, base64) ─────────
const KURUMI_IMG = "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";
