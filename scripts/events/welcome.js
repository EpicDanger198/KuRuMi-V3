const { getTime, drive } = global.utils;
const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const moment = require("moment-timezone");

// canvas na thakle shudhu text welcome jabe, card chara
// Fonts/roundRect/getAvatar are shared with profile2.js, fork.js, etc. - see scripts/cmds/lib/canvasFonts.js.
// This file keeps its own try/catch around the require: if the native "canvas" module fails to
// build on some host, welcome.js must still work (text-only welcome, no card) instead of crashing
// the whole bot on startup.
let canvasLib = null;
exports.canvasLib = canvasLib;
let canvasFonts = null;
try {
	canvasLib = require("canvas");
	canvasFonts = require("../cmds/lib/canvasFonts.js");
} catch { canvasLib = null; canvasFonts = null; }

if (!global.temp.welcomeEvent) global.temp.welcomeEvent = {};

const TMP_DIR = path.join(__dirname, "cache");
exports.TMP_DIR = TMP_DIR;
const MAX_CARDS = 5;           // ek message e max koyta card
exports.MAX_CARDS = MAX_CARDS;
const W = 1280;
const H = 720;

const STACK = canvasFonts ? canvasFonts.STACK : `sans-serif`;
const font = (size, weight = "bold") => `${weight} ${size}px ${STACK}`;

function loadFonts() {
	if (!canvasLib || !canvasFonts) return Promise.resolve();
	return canvasFonts.loadFonts().catch(e => console.error("⚠️ welcome font load failed:", e.message));
}
loadFonts(); // bot start hotei font ready kore rakhe (shared cache - pfp/fork command gulao reuse kore)

// ---------- NISAN REST API card ----------
const WELCOME_API = "https://nisan-rest-api.vercel.app/api/welcome";

async function getApiCard({ name, threadName, members, memberNum, addedBy, session, userID, avatarUrl }) {
	const params = new URLSearchParams({
		name: String(name || "New Member"),
		uid: String(userID || ""),
		threadname: String(threadName || "this group"),
		members: String(members || ""),
		membernum: String(memberNum || ""),
		addedby: String(addedBy || ""),
		session: String(session || "")
	});
	if (avatarUrl) params.set("avatar", String(avatarUrl));
	const res = await axios.get(`${WELCOME_API}?${params.toString()}`, {
		responseType: "arraybuffer",
		timeout: 20000,
		validateStatus: () => true
	});
	const type = String(res.headers["content-type"] || "");
	const buf = Buffer.from(res.data || []);
	if (res.status !== 200 || !type.startsWith("image/") || buf.length < 1000) {
		throw new Error(`API ${res.status} ${type}`);
	}
	return buf;
}

// ---------- avatar ----------
// FB_PICTURE_TOKEN env e dile oita use hobe
const FB_PICTURE_TOKEN = process.env.FB_PICTURE_TOKEN || "6628568379|c1e620fa708a1d5696fb991c1bde5662";

function avatarURLs(userID) {
	const base = `https://graph.facebook.com/${userID}/picture?width=720&height=720`;
	return [`${base}&access_token=${encodeURIComponent(FB_PICTURE_TOKEN)}`, base];
}

async function getProfilePictureUrl(api, userID) {
	if (typeof api.getUserInfo === "function") {
		try {
			const info = await api.getUserInfo(userID);
			const pictureUrl = info?.[userID]?.thumbSrc;
			if (typeof pictureUrl === "string" && pictureUrl.startsWith("https://"))
				return pictureUrl;
		} catch (err) {
			console.error(`⚠️ [welcome] profile picture lookup failed for ${userID}:`, err.message);
		}
	}
	if (typeof api.getAvatarUser === "function") {
		try {
			const avatars = await api.getAvatarUser(userID);
			const picture = avatars?.[userID];
			const pictureUrl = typeof picture === "string" ? picture : picture?.url;
			if (typeof pictureUrl === "string" && pictureUrl.startsWith("https://"))
				return pictureUrl;
		} catch (err) {
			console.error(`⚠️ [welcome] avatar URL lookup failed for ${userID}:`, err.message);
		}
	}
	return "";
}

async function getAvatar(userID, avatarUrl) {
	const urls = [...new Set([avatarUrl, ...avatarURLs(userID)].filter(Boolean))];
	for (const url of urls) {
		try {
			const res = await axios.get(url, {
				responseType: "arraybuffer",
				timeout: 15000,
				maxRedirects: 5,
				headers: { "User-Agent": "Mozilla/5.0" }
			});
			const buf = Buffer.from(res.data);
			if (buf.length > 1000) return await canvasLib.loadImage(buf); // choto response = error page
		} catch (err) {
			console.error("⚠️ avatar fetch failed:", err.message);
		}
	}
	return null;
}

// ---------- helpers ----------
function ordinal(n) {
	if (n % 10 === 1 && n % 100 !== 11) return n + "st";
	if (n % 10 === 2 && n % 100 !== 12) return n + "nd";
	if (n % 10 === 3 && n % 100 !== 13) return n + "rd";
	return n + "th";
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

function fitFont(ctx, text, maxW, start, min, weight = "bold") {
	let size = start;
	while (size > min) {
		ctx.font = font(size, weight);
		if (ctx.measureText(text).width <= maxW) break;
		size -= 2;
	}
	ctx.font = font(size, weight);
	return size;
}

// lomba hole "..." diye kete dey (ctx.font age set thakte hobe)
function ellipsize(ctx, text, maxW) {
	if (ctx.measureText(text).width <= maxW) return text;
	const chars = Array.from(text);
	while (chars.length && ctx.measureText(chars.join("") + "…").width > maxW) chars.pop();
	return chars.join("").trim() + "…";
}

function peopleIcon(ctx, x, y, s, color) {
	ctx.save();
	ctx.fillStyle = color;
	ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.26, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.arc(x + s * 0.35, y - s * 0.22, s * 0.22, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(x - s * 0.3, y + s * 0.42, s * 0.48, s * 0.3, 0, Math.PI, 0); ctx.fill();
	ctx.beginPath(); ctx.ellipse(x + s * 0.38, y + s * 0.42, s * 0.38, s * 0.26, 0, Math.PI, 0); ctx.fill();
	ctx.restore();
}

function sunIcon(ctx, x, y, s, color) {
	ctx.save();
	ctx.fillStyle = color;
	ctx.strokeStyle = color;
	ctx.lineWidth = s * 0.12;
	ctx.lineCap = "round";
	ctx.beginPath(); ctx.arc(x, y, s * 0.3, 0, Math.PI * 2); ctx.fill();
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		ctx.beginPath();
		ctx.moveTo(x + Math.cos(a) * s * 0.45, y + Math.sin(a) * s * 0.45);
		ctx.lineTo(x + Math.cos(a) * s * 0.65, y + Math.sin(a) * s * 0.65);
		ctx.stroke();
	}
	ctx.restore();
}

function moonIcon(ctx, x, y, s, color, bg) {
	ctx.save();
	ctx.fillStyle = color;
	ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = bg;
	ctx.beginPath(); ctx.arc(x + s * 0.28, y - s * 0.2, s * 0.45, 0, Math.PI * 2); ctx.fill();
	ctx.restore();
}

function clockIcon(ctx, x, y, s, color) {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.lineWidth = s * 0.12;
	ctx.lineCap = "round";
	ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, Math.PI * 2); ctx.stroke();
	ctx.beginPath(); ctx.moveTo(x, y - s * 0.32); ctx.lineTo(x, y); ctx.lineTo(x + s * 0.24, y + s * 0.14); ctx.stroke();
	ctx.restore();
}

// ---------- 3D welcome card ----------
async function buildCard({ fullName, threadName, memberCount, sessionName, isNight, inviterName, userID, avatarUrl, outputPath }) {
	await loadFonts();
	const { createCanvas } = canvasLib;
	const canvas = createCanvas(W, H);
	const ctx = canvas.getContext("2d");
	const now = moment().tz("Asia/Dhaka");
	const name = String(fullName || "New Member").trim() || "New Member";
	const group = String(threadName || "").trim() || "this group";

	// background
	const bg = ctx.createRadialGradient(W / 2, H * 0.35, 40, W / 2, H * 0.5, W * 0.8);
	bg.addColorStop(0, "#2a0f4d");
	bg.addColorStop(0.5, "#120726");
	bg.addColorStop(1, "#05020c");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, W, H);

	for (let i = 0; i < 120; i++) {
		ctx.fillStyle = `rgba(255,255,255,${(Math.random() * 0.8).toFixed(2)})`;
		ctx.beginPath();
		ctx.arc(Math.random() * W, Math.random() * H * 0.62, Math.random() * 1.8, 0, Math.PI * 2);
		ctx.fill();
	}

	// confetti 🎉
	const confColors = ["#00e5ff", "#ff2fd1", "#ffd43b", "#7cff6b", "#b14cff", "#ff6b6b"];
	for (let i = 0; i < 70; i++) {
		const x = Math.random() * W, y = Math.random() * H * 0.95;
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(Math.random() * Math.PI);
		ctx.globalAlpha = 0.35 + Math.random() * 0.5;
		ctx.fillStyle = confColors[i % confColors.length];
		if (i % 3 === 0) { ctx.beginPath(); ctx.arc(0, 0, 3 + Math.random() * 3, 0, Math.PI * 2); ctx.fill(); }
		else ctx.fillRect(-6, -2.5, 12 + Math.random() * 6, 5);
		ctx.restore();
	}

	// neon grid floor
	const horizon = 490, vx = W / 2;
	ctx.save();
	const floor = ctx.createLinearGradient(0, horizon, 0, H);
	floor.addColorStop(0, "rgba(0,229,255,0)");
	floor.addColorStop(1, "rgba(0,229,255,0.14)");
	ctx.fillStyle = floor;
	ctx.fillRect(0, horizon, W, H - horizon);
	ctx.strokeStyle = "rgba(0,229,255,0.5)";
	ctx.lineWidth = 1.5;
	ctx.shadowColor = "#00e5ff";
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
	const cx = 100, cy = 95, cw = 1080, ch = 430, cr = 36;
	ctx.save();
	ctx.shadowColor = "rgba(0,0,0,0.85)";
	ctx.shadowBlur = 60;
	ctx.shadowOffsetY = 40;
	ctx.fillStyle = "#000";
	roundRect(ctx, cx + 10, cy + 10, cw, ch, cr);
	ctx.fill();
	ctx.restore();
	for (let d = 22; d > 0; d--) {
		ctx.fillStyle = `rgb(${70 - d * 2},20,${130 - d * 3})`;
		roundRect(ctx, cx + d, cy + d, cw, ch, cr);
		ctx.fill();
	}
	const faceBg = "rgb(30,15,62)";
	const face = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
	face.addColorStop(0, "rgba(44,22,88,1)");
	face.addColorStop(1, "rgba(14,9,38,1)");
	ctx.fillStyle = face;
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.fill();

	ctx.save();
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.clip();
	const gloss = ctx.createLinearGradient(cx, cy, cx, cy + ch * 0.55);
	gloss.addColorStop(0, "rgba(255,255,255,0.13)");
	gloss.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = gloss;
	ctx.fillRect(cx, cy, cw, ch * 0.55);
	ctx.translate(cx + cw * 0.64, cy);
	ctx.rotate(0.45);
	const shine = ctx.createLinearGradient(0, 0, 90, 0);
	shine.addColorStop(0, "rgba(255,255,255,0)");
	shine.addColorStop(0.5, "rgba(255,255,255,0.07)");
	shine.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = shine;
	ctx.fillRect(0, -100, 90, ch + 300);
	ctx.restore();

	const border = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
	border.addColorStop(0, "#00e5ff");
	border.addColorStop(0.5, "#b14cff");
	border.addColorStop(1, "#ff2fd1");
	ctx.save();
	ctx.strokeStyle = border;
	ctx.lineWidth = 4;
	ctx.shadowColor = "#b14cff";
	ctx.shadowBlur = 25;
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.stroke();
	ctx.restore();

	// ── avatar (3D sphere + orbit) ──
	const ax = cx + 220, ay = cy + ch / 2, ar = 140;
	const orbit = (from, to) => {
		ctx.save();
		ctx.strokeStyle = "rgba(0,229,255,0.85)";
		ctx.lineWidth = 3;
		ctx.shadowColor = "#00e5ff";
		ctx.shadowBlur = 15;
		ctx.beginPath();
		ctx.ellipse(ax, ay, ar + 48, (ar + 48) * 0.28, -0.35, from, to);
		ctx.stroke();
		ctx.restore();
	};
	orbit(Math.PI, Math.PI * 2);

	ctx.save();
	ctx.shadowColor = "#00e5ff";
	ctx.shadowBlur = 45;
	const ring = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
	ring.addColorStop(0, "#00e5ff");
	ring.addColorStop(0.5, "#b14cff");
	ring.addColorStop(1, "#ff2fd1");
	ctx.fillStyle = ring;
	ctx.beginPath(); ctx.arc(ax, ay, ar + 16, 0, Math.PI * 2); ctx.fill();
	ctx.restore();
	ctx.fillStyle = "#0b0618";
	ctx.beginPath(); ctx.arc(ax, ay, ar + 6, 0, Math.PI * 2); ctx.fill();

	const avatar = await getAvatar(userID, avatarUrl);
	ctx.save();
	ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
	if (avatar) {
		ctx.drawImage(avatar, ax - ar, ay - ar, ar * 2, ar * 2);
	} else {
		const ph = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
		ph.addColorStop(0, "#3a1d6e");
		ph.addColorStop(1, "#0f3a5a");
		ctx.fillStyle = ph;
		ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
		ctx.fillStyle = "#fff";
		ctx.font = font(130);
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText((Array.from(name)[0] || "?").toUpperCase(), ax, ay + 6);
	}
	const shade = ctx.createRadialGradient(ax - ar * 0.4, ay - ar * 0.5, ar * 0.1, ax, ay, ar * 1.05);
	shade.addColorStop(0, "rgba(255,255,255,0.25)");
	shade.addColorStop(0.45, "rgba(255,255,255,0)");
	shade.addColorStop(1, "rgba(0,0,0,0.5)");
	ctx.fillStyle = shade;
	ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
	ctx.restore();

	orbit(0, Math.PI);
	ctx.save();
	ctx.fillStyle = "#ff2fd1";
	ctx.shadowColor = "#ff2fd1";
	ctx.shadowBlur = 20;
	const ox = (ar + 48) * Math.cos(0.9), oy = (ar + 48) * 0.28 * Math.sin(0.9), rot = -0.35;
	ctx.beginPath();
	ctx.arc(ax + ox * Math.cos(rot) - oy * Math.sin(rot), ay + ox * Math.sin(rot) + oy * Math.cos(rot), 7, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	// ── text side ──
	const tx = cx + 440;
	const maxW = cx + cw - 50 - tx;
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";

	// top badge
	const badge = "NEW MEMBER";
	ctx.font = font(18);
	const bw = ctx.measureText(badge).width + 40;
	const bx = cx + cw - bw - 40, by = cy - 17;
	ctx.save();
	const bgB = ctx.createLinearGradient(bx, by, bx, by + 34);
	bgB.addColorStop(0, "#c45cff");
	bgB.addColorStop(1, "#6a17b8");
	ctx.fillStyle = bgB;
	ctx.strokeStyle = "#00e5ff";
	ctx.lineWidth = 2;
	ctx.shadowColor = "#b14cff";
	ctx.shadowBlur = 14;
	roundRect(ctx, bx, by, bw, 34, 17);
	ctx.fill(); ctx.stroke();
	ctx.restore();
	ctx.fillStyle = "#fff";
	ctx.fillText(badge, bx + 20, by + 24);

	// label
	ctx.save();
	ctx.fillStyle = "#00e5ff";
	ctx.shadowColor = "#00e5ff";
	ctx.shadowBlur = 12;
	ctx.font = font(24);
	ctx.fillText("W E L C O M E", tx, cy + 72);
	ctx.restore();

	// 3D name
	const nameY = cy + 152;
	const size = fitFont(ctx, name, maxW, 72, 34);
	const shownName = ellipsize(ctx, name, maxW);
	const depth = Math.max(6, Math.round(size / 8));
	for (let i = depth; i > 0; i--) {
		ctx.fillStyle = `rgb(${95 - i * 5},20,${170 - i * 9})`;
		ctx.fillText(shownName, tx + i * 0.9, nameY + i * 0.9);
	}
	ctx.save();
	const tg = ctx.createLinearGradient(tx, nameY - size, tx, nameY);
	tg.addColorStop(0, "#ffffff");
	tg.addColorStop(1, "#8ff4ff");
	ctx.fillStyle = tg;
	ctx.shadowColor = "#00e5ff";
	ctx.shadowBlur = 18;
	ctx.fillText(shownName, tx, nameY);
	ctx.restore();

	const ul = ctx.createLinearGradient(tx, 0, tx + maxW, 0);
	ul.addColorStop(0, "#00e5ff");
	ul.addColorStop(0.6, "#ff2fd1");
	ul.addColorStop(1, "rgba(255,47,209,0)");
	ctx.save();
	ctx.fillStyle = ul;
	ctx.shadowColor = "#ff2fd1";
	ctx.shadowBlur = 12;
	roundRect(ctx, tx, nameY + 22, maxW, 5, 3);
	ctx.fill();
	ctx.restore();

	// "to <group name>"
	const gY = nameY + 72;
	ctx.font = font(26, "normal");
	ctx.fillStyle = "rgba(255,255,255,0.75)";
	const toTxt = "to  ";
	ctx.fillText(toTxt, tx, gY);
	const toW = ctx.measureText(toTxt).width;
	ctx.save();
	fitFont(ctx, group, maxW - toW, 30, 22);
	ctx.fillStyle = "#ff8ae6";
	ctx.shadowColor = "#ff2fd1";
	ctx.shadowBlur = 12;
	ctx.fillText(ellipsize(ctx, group, maxW - toW), tx + toW, gY);
	ctx.restore();

	// chips
	const chips = [
		{ icon: "people", text: memberCount > 0 ? `${ordinal(memberCount)} Member` : "New Member" },
		{ icon: isNight ? "moon" : "sun", text: sessionName },
		{ icon: "clock", text: now.format("hh:mm A") }
	];
	let chx = tx;
	const chy = gY + 30;
	chips.forEach(c => {
		ctx.font = font(20);
		const w = ctx.measureText(c.text).width + 66;
		if (chx + w > tx + maxW) return;
		ctx.save();
		ctx.fillStyle = "rgba(255,255,255,0.07)";
		ctx.strokeStyle = "rgba(0,229,255,0.55)";
		ctx.lineWidth = 1.5;
		roundRect(ctx, chx, chy, w, 46, 23);
		ctx.fill(); ctx.stroke();
		ctx.restore();
		const ix = chx + 26, iy = chy + 23;
		if (c.icon === "people") peopleIcon(ctx, ix, iy, 16, "#00e5ff");
		if (c.icon === "sun") sunIcon(ctx, ix, iy, 18, "#ffd43b");
		if (c.icon === "moon") moonIcon(ctx, ix, iy, 16, "#ffd43b", faceBg);
		if (c.icon === "clock") clockIcon(ctx, ix, iy, 18, "#ff8ae6");
		ctx.fillStyle = "#fff";
		ctx.font = font(20);
		ctx.fillText(c.text, chx + 46, chy + 30);
		chx += w + 12;
	});

	// added by
	if (inviterName) {
		const iY = chy + 92;
		ctx.font = font(22, "normal");
		ctx.fillStyle = "rgba(255,255,255,0.6)";
		const lbl = "Added by  ";
		ctx.fillText(lbl, tx, iY);
		const lw = ctx.measureText(lbl).width;
		ctx.font = font(22);
		ctx.fillStyle = "#8ff4ff";
		ctx.fillText(ellipsize(ctx, inviterName, maxW - lw), tx + lw, iY);
	}

	// footer
	ctx.save();
	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.78)";
	ctx.shadowColor = "#b14cff";
	ctx.shadowBlur = 10;
	ctx.font = font(22);
	ctx.fillText(`─  Have a nice ${sessionName.toLowerCase()}!  •  ${now.format("DD MMMM YYYY")}  ─`, W / 2, H - 38);
	ctx.restore();

	await fs.writeFile(outputPath, canvas.toBuffer("image/png"));
}
exports.buildCard = buildCard;

module.exports = {
	TMP_DIR,
	MAX_CARDS,
	canvasLib,
	getApiCard,
	buildCard,
	config: {
		name: "welcome",
		version: "4.0",
		author: "Nisan",
		category: "events"
	},

	langs: {
		en: {
			session1: "🌅 morning",
			session2: "☀️ noon",
			session3: "🌇 afternoon",
			session4: "🌙 evening",
			multiple1: "you",
			multiple2: "you guys",
			defaultWelcomeMessage: `📌এ গ্রুপে জয়েন হওয়ার জন্য আপনাকে অসংখ্য ধন্যবাদ😊❤️\n\n╔━━❖❖👑❖❖━━╗\n ✨{userNameTag}🎀\n╚━━❖❖🤗❖❖━━╝\n\n  🥰❖😍❖☺️❖🤗❖😘\n💞💞𝗪𝗘𝗟𝗖𝗢𝗠𝗘💞💞\n
          ┊┊┊┊┊💜
           ┊┊┊┊♥️
          ┊┊┊🖤
          ┊┊🤍
          ┊💚
                    💛 \n\n『 {boxName} 』\n\n𒁍⃝⃝🥰গ্রুঁপেঁরঁ পঁক্ষঁ থেঁকেঁ♥⃝🪽\n\n𒁍⃝⃝꧁𝗪𝗘𝗟𝗟𝗖𝗢𝗠𝗘꧂♥⃝🪽\n\n📪এর গ্রুপে আপনাকে স্বাগতম।🌹\n\n📌এই গ্রুপের পক্ষ থেকে আপনাকে ভালোবাসা অবিরাম,আমার গ্রুপটি ভালো লাগলে গ্রুপের সাথে থাকুন।(ধন্যবাদ)\n𒁍⃝⃝🥰আ্ঁপ্ঁনি্ঁ এ্ঁই্ঁ গু্ঁরু্ঁপে্ঁর্ঁ👥{memberCount}না্ঁম্ব্ঁর্ঁ মে্ঁম্বা্ঁর্ঁ.\n\n🌹মনে রাখবেন সবাই একই গ্রুপে আছি মানে সবাই আমরা একে অপর এর ভাই বোন 🫂🥰\n\n🔰আশা করি সারা জীবন আমাদের পাশে থাকবেন🥰\n\n🙂যেকোনো প্রয়োজনে মেসেজ দিন⤵️\n╔━━━❖❖👑❖❖━━━╗\n✨গুরুপের এডমিনকে🎀\n╚━━━❖❖🤗❖❖━━━╝\n\n😘Love You My All New Members🤗\n💫 Have a nice {session}!\n\n👤 Added by: {inviter}`
		}
	},

	onStart: async ({ threadsData, message, event, api, getLang }) => {
		if (event.logMessageType !== "log:subscribe") return;
		console.log("👋 [welcome] subscribe event received:", {
			threadID: event.threadID,
			author: event.author,
			addedParticipants: event.logMessageData?.addedParticipants?.length || 0
		});

		const hours = parseInt(getTime("HH"), 10);
		const { threadID } = event;
		const { nickNameBot } = global.KuRuMiV3.config;
		const prefix = global.utils.getPrefix(threadID);
		const dataAddedParticipants = (event.logMessageData?.addedParticipants || []).map(user => ({
			userFbId: user.userFbId || user.id || user.userID,
			fullName: user.fullName || user.name || "New Member"
		})).filter(user => user.userFbId);
		if (dataAddedParticipants.length === 0) {
			console.warn("⚠️ [welcome] subscribe event has no valid addedParticipants");
			return;
		}

		if (dataAddedParticipants.some(item => item.userFbId == api.getCurrentUserID())) {
			if (nickNameBot) api.changeNickname(nickNameBot, threadID, api.getCurrentUserID());
			return message.send(
				`🤖 Thank you Baby for inviting me! 🌟\n🚀 Let's get started! Here's some useful information:\n- Bot Prefix: ${prefix} \n- To discover the list of available commands, type: ${prefix}help\n📚 Need assistance or have questions? Feel free to reach out admins anytime. Enjoy your time in the group! 🌈✨`
			);
		}

		if (!global.temp.welcomeEvent[threadID]) {
			global.temp.welcomeEvent[threadID] = { joinTimeout: null, dataAddedParticipants: [] };
		}
		global.temp.welcomeEvent[threadID].dataAddedParticipants.push(...dataAddedParticipants);
		clearTimeout(global.temp.welcomeEvent[threadID].joinTimeout);

		global.temp.welcomeEvent[threadID].joinTimeout = setTimeout(async function () {
			const cardFiles = [];
			const newUsers = global.temp.welcomeEvent[threadID]?.dataAddedParticipants || [];
			delete global.temp.welcomeEvent[threadID];

			try {
				let threadData = await threadsData.get(threadID);
				if (!threadData) {
					console.warn("⚠️ [welcome] thread data missing, creating:", threadID);
					threadData = await threadsData.create(threadID);
				}
				if (!threadData) {
					throw new Error(`thread data could not be created for ${threadID}`);
				}
				if (threadData.settings?.sendWelcomeMessage == false) return;

				threadData.data = threadData.data || {};
				threadData.settings = threadData.settings || {};
				const dataBanned = threadData.data.banned_ban || [];
				const threadName = threadData.threadName || "this group";
				const userName = [], mentions = [], allowed = [];
				const seen = new Set();

				for (const user of newUsers) {
					if (seen.has(user.userFbId)) continue;
					seen.add(user.userFbId);
					if (dataBanned.some(item => item.id == user.userFbId)) continue;
					userName.push(user.fullName);
					mentions.push({ tag: user.fullName, id: user.userFbId });
					allowed.push(user);
				}
				if (userName.length === 0) return;
				const multiple = allowed.length > 1;

				const inviterID = event.author || event.logMessageData?.inviter || event.senderID;
				let inviterName = "Unknown User";
				try {
					if (!inviterID) throw new Error("inviter ID is missing");
					const info = await api.getUserInfo(inviterID);
					inviterName = info[inviterID]?.name || "Unknown User";
				} catch {}

				let memberCount = 0;
				try {
					const threadInfo = await api.getThreadInfo(threadID);
					memberCount = threadInfo.participantIDs.length;
				} catch {}
				if (!memberCount && Array.isArray(threadData.members)) {
					memberCount = threadData.members.filter(member => member.inGroup !== false).length;
				}

				const sessionKey = hours <= 10 ? "session1" : hours <= 12 ? "session2" : hours <= 18 ? "session3" : "session4";
				const session = getLang(sessionKey);
				const sessionWord = session.replace(/^\S+\s/, "");
				const sessionName = sessionWord.charAt(0).toUpperCase() + sessionWord.slice(1);

				let { welcomeMessage = getLang("defaultWelcomeMessage") } = threadData.data;
				const form = {
					mentions: welcomeMessage.match(/\{userNameTag\}/g) ? mentions : null
				};

				welcomeMessage = welcomeMessage
					.replace(/\{userName\}|\{userNameTag\}/g, userName.join(", "))
					.replace(/\{boxName\}|\{threadName\}/g, threadName)
					.replace(/\{multiple\}/g, multiple ? getLang("multiple2") : getLang("multiple1"))
					.replace(/\{session\}/g, session)
					.replace(/\{inviter\}/g, inviterName)
					.replace(/\{memberCount\}/g, memberCount || "");

				const loveLine = "😘Love You My All New Members🤗";
				form.body = `𒁍⃝⃝♥️আসসালামু আলাইকুম♥⃝🪽\n\n${welcomeMessage}\n\n${welcomeMessage.includes(loveLine) ? "" : loveLine + "\n"}📌Welcome Set Your Nickname `;

				const attachments = [];
				if (threadData.data.welcomeAttachment) {
					const results = await Promise.allSettled(
						threadData.data.welcomeAttachment.map(file => drive.getFile(file, "stream"))
					);
					for (const result of results) {
						if (result.status === "fulfilled") attachments.push(result.value);
					}
				}

				await fs.ensureDir(TMP_DIR);
				const cardUsers = allowed.slice(0, MAX_CARDS);
				for (const [i, user] of cardUsers.entries()) {
					const outPath = path.join(TMP_DIR, `welcome_card_${user.userFbId}_${Date.now()}.png`);
					const addedBy = inviterID == user.userFbId ? "" : inviterName;
					const memberNum = memberCount ? memberCount - (allowed.length - 1 - i) : "";
					const avatarUrl = await getProfilePictureUrl(api, user.userFbId);
					try {
						const buf = await getApiCard({
							name: user.fullName,
							threadName,
							members: memberCount,
							memberNum,
							addedBy,
							session: sessionWord,
							userID: user.userFbId,
							avatarUrl
						});
						await fs.writeFile(outPath, buf);
						cardFiles.push(outPath);
						attachments.push(fs.createReadStream(outPath));
						continue;
					} catch (err) {
						console.error("⚠️ welcome API failed, local card use hobe:", err.message);
					}
					if (canvasLib) {
						try {
							await buildCard({
								fullName: user.fullName,
								threadName,
								memberCount: memberNum || memberCount,
								sessionName,
								isNight: sessionKey === "session4",
								inviterName: addedBy || null,
								userID: user.userFbId,
								avatarUrl,
								outputPath: outPath
							});
							cardFiles.push(outPath);
							attachments.push(fs.createReadStream(outPath));
						} catch (err) {
							console.error("❌ welcome card error:", err.message);
						}
					}
				}

				if (attachments.length) form.attachment = attachments;
				await message.send(form);
				console.log("✅ [welcome] message sent:", threadID, "members:", allowed.length);
			} catch (err) {
				console.error("❌ welcome event error:", err);
			} finally {
				setTimeout(() => cardFiles.forEach(file => fs.unlink(file).catch(() => {})), 30000);
			}
		}, 1500);
	}
};


