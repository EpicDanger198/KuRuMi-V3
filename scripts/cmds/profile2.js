const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const moment = require("moment-timezone");
const { createCanvas, loadImage } = require("canvas");
// Fonts, roundRect and the avatar fetch used to be duplicated between profile2.js, fork.js and
// welcome.js - now all canvas commands share one copy. See scripts/cmds/lib/canvasFonts.js.
const { STACK, loadFonts, roundRect, fitFont: fitFontShared, getAvatar: getAvatarShared } = require("./lib/canvasFonts.js");

const W = 1280;
const H = 720;

const font = (size, weight = "bold") => `${weight} ${size}px ${STACK}`;

// kept with profile2's original (ctx, text, maxW, start, min, weight) call shape -
// delegates to the shared implementation with this file's own default STACK
function fitFont(ctx, text, maxW, start, min, weight = "bold") {
	return fitFontShared(ctx, text, maxW, start, min, STACK, weight);
}

const getAvatar = (uid) => getAvatarShared(uid, 720);

async function getTargetUid(event, args) {
	// 1) reply kora message
	if (event.messageReply && event.messageReply.senderID) return event.messageReply.senderID;
	// 2) mention
	const mentionIds = Object.keys(event.mentions || {});
	if (mentionIds.length) return mentionIds[0];
	// 3) uid / fb link
	if (args && args[0]) {
		if (/^\d+$/.test(args[0])) return args[0];
		if (/facebook\.com|fb\.com/i.test(args[0]) && global.utils && global.utils.findUid) {
			try { return await global.utils.findUid(args[0]); } catch (e) {}
		}
	}
	// 4) je command dise
	return event.senderID;
}

async function getName(uid, event, usersData, api) {
	if (event.mentions && event.mentions[uid]) return event.mentions[uid].replace(/^@/, "").trim();
	try {
		const n = await usersData.getName(uid);
		if (n) return n;
	} catch (e) {}
	try {
		const info = await api.getUserInfo(uid);
		if (info && info[uid] && info[uid].name) return info[uid].name;
	} catch (e) {}
	return "Facebook User";
}

// ───────── 3D card drawing ─────────
async function drawCard({ name, uid, avatar }) {
	const canvas = createCanvas(W, H);
	const ctx = canvas.getContext("2d");
	const now = moment().tz("Asia/Dhaka");

	// background
	const bg = ctx.createRadialGradient(W / 2, H * 0.35, 40, W / 2, H * 0.5, W * 0.8);
	bg.addColorStop(0, "#2a0f4d");
	bg.addColorStop(0.5, "#120726");
	bg.addColorStop(1, "#05020c");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, W, H);

	// stars
	for (let i = 0; i < 150; i++) {
		ctx.fillStyle = `rgba(255,255,255,${(Math.random() * 0.8).toFixed(2)})`;
		ctx.beginPath();
		ctx.arc(Math.random() * W, Math.random() * H * 0.62, Math.random() * 1.8, 0, Math.PI * 2);
		ctx.fill();
	}

	// 3D neon grid floor
	const horizon = 470;
	const vx = W / 2;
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
		ctx.beginPath();
		ctx.moveTo(vx, horizon);
		ctx.lineTo(vx + i * 140, H);
		ctx.stroke();
	}
	for (let i = 1; i <= 12; i++) {
		const t = Math.pow(i / 12, 2.2);
		const y = horizon + t * (H - horizon);
		ctx.globalAlpha = 0.2 + t * 0.8;
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(W, y);
		ctx.stroke();
	}
	ctx.restore();

	// horizon glow
	const hg = ctx.createLinearGradient(0, horizon - 40, 0, horizon + 10);
	hg.addColorStop(0, "rgba(255,47,209,0)");
	hg.addColorStop(1, "rgba(255,47,209,0.35)");
	ctx.fillStyle = hg;
	ctx.fillRect(0, horizon - 40, W, 50);

	// card position
	const cx = 150, cy = 115, cw = 980, ch = 400, cr = 36;

	// drop shadow
	ctx.save();
	ctx.shadowColor = "rgba(0,0,0,0.85)";
	ctx.shadowBlur = 60;
	ctx.shadowOffsetY = 40;
	ctx.fillStyle = "#000";
	roundRect(ctx, cx + 10, cy + 10, cw, ch, cr);
	ctx.fill();
	ctx.restore();

	// 3D extrusion (card thickness)
	for (let d = 22; d > 0; d--) {
		ctx.fillStyle = `rgb(${70 - d * 2},20,${130 - d * 3})`;
		roundRect(ctx, cx + d, cy + d, cw, ch, cr);
		ctx.fill();
	}

	// front face
	const face = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
	face.addColorStop(0, "rgba(44,22,88,1)");
	face.addColorStop(1, "rgba(14,9,38,1)");
	ctx.fillStyle = face;
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.fill();

	// glass gloss
	ctx.save();
	roundRect(ctx, cx, cy, cw, ch, cr);
	ctx.clip();
	const gloss = ctx.createLinearGradient(cx, cy, cx, cy + ch * 0.55);
	gloss.addColorStop(0, "rgba(255,255,255,0.13)");
	gloss.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = gloss;
	ctx.fillRect(cx, cy, cw, ch * 0.55);
	// diagonal shine
	ctx.translate(cx + cw * 0.62, cy);
	ctx.rotate(0.45);
	const shine = ctx.createLinearGradient(0, 0, 90, 0);
	shine.addColorStop(0, "rgba(255,255,255,0)");
	shine.addColorStop(0.5, "rgba(255,255,255,0.07)");
	shine.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = shine;
	ctx.fillRect(0, -100, 90, ch + 300);
	ctx.restore();

	// neon border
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

	// ── avatar (3D sphere + orbit ring) ──
	const ax = cx + 210, ay = cy + ch / 2, ar = 140;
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
	orbit(Math.PI, Math.PI * 2); // pichoner orbit

	ctx.save();
	ctx.shadowColor = "#00e5ff";
	ctx.shadowBlur = 45;
	const ring = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
	ring.addColorStop(0, "#00e5ff");
	ring.addColorStop(0.5, "#b14cff");
	ring.addColorStop(1, "#ff2fd1");
	ctx.fillStyle = ring;
	ctx.beginPath();
	ctx.arc(ax, ay, ar + 16, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	ctx.fillStyle = "#0b0618";
	ctx.beginPath();
	ctx.arc(ax, ay, ar + 6, 0, Math.PI * 2);
	ctx.fill();

	ctx.save();
	ctx.beginPath();
	ctx.arc(ax, ay, ar, 0, Math.PI * 2);
	ctx.clip();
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
	// sphere shading = 3D look
	const shade = ctx.createRadialGradient(ax - ar * 0.4, ay - ar * 0.5, ar * 0.1, ax, ay, ar * 1.05);
	shade.addColorStop(0, "rgba(255,255,255,0.25)");
	shade.addColorStop(0.45, "rgba(255,255,255,0)");
	shade.addColorStop(1, "rgba(0,0,0,0.5)");
	ctx.fillStyle = shade;
	ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
	ctx.restore();

	orbit(0, Math.PI); // samner orbit
	ctx.save();
	ctx.fillStyle = "#ff2fd1";
	ctx.shadowColor = "#ff2fd1";
	ctx.shadowBlur = 20;
	ctx.beginPath();
	ctx.arc(ax + (ar + 48) * Math.cos(0.9) * Math.cos(-0.35) - (ar + 48) * 0.28 * Math.sin(0.9) * Math.sin(-0.35),
		ay + (ar + 48) * Math.cos(0.9) * Math.sin(-0.35) + (ar + 48) * 0.28 * Math.sin(0.9) * Math.cos(-0.35), 7, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	// ── text side ──
	const tx = cx + 430;
	const maxW = cx + cw - 60 - tx;
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";

	// label
	ctx.save();
	ctx.fillStyle = "#00e5ff";
	ctx.shadowColor = "#00e5ff";
	ctx.shadowBlur = 12;
	ctx.font = font(24);
	ctx.fillText("P R O F I L E   C A R D", tx, cy + 85);
	ctx.restore();

	// 3D name
	const nameY = cy + 175;
	const size = fitFont(ctx, name, maxW, 76, 30);
	const depth = Math.max(6, Math.round(size / 8));
	for (let i = depth; i > 0; i--) {
		ctx.fillStyle = `rgb(${95 - i * 5},20,${170 - i * 9})`;
		ctx.fillText(name, tx + i * 0.9, nameY + i * 0.9);
	}
	ctx.save();
	const tg = ctx.createLinearGradient(tx, nameY - size, tx, nameY);
	tg.addColorStop(0, "#ffffff");
	tg.addColorStop(1, "#8ff4ff");
	ctx.fillStyle = tg;
	ctx.shadowColor = "#00e5ff";
	ctx.shadowBlur = 18;
	ctx.fillText(name, tx, nameY);
	ctx.restore();

	// neon underline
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

	// info rows
	const rows = [
		["UID", String(uid)],
		["DATE", now.format("DD MMMM YYYY")],
		["TIME", now.format("hh:mm A")]
	];
	rows.forEach(([k, v], i) => {
		const y = nameY + 85 + i * 48;
		ctx.fillStyle = "#ff2fd1";
		ctx.font = font(24);
		ctx.fillText(k, tx, y);
		ctx.fillStyle = "rgba(255,255,255,0.9)";
		fitFont(ctx, v, maxW - 110, 26, 16, "normal");
		ctx.fillText(v, tx + 110, y);
	});

	// badge
	const badge = "NISAN EDITZ";
	ctx.font = font(20);
	const bw = ctx.measureText(badge).width + 40;
	const bx = cx + cw - bw - 30, by = cy + 25;
	ctx.save();
	ctx.fillStyle = "rgba(177,76,255,0.25)";
	ctx.strokeStyle = "#b14cff";
	ctx.lineWidth = 2;
	ctx.shadowColor = "#b14cff";
	ctx.shadowBlur = 14;
	roundRect(ctx, bx, by, bw, 38, 19);
	ctx.fill();
	ctx.stroke();
	ctx.restore();
	ctx.fillStyle = "#fff";
	ctx.fillText(badge, bx + 20, by + 26);

	// footer
	ctx.save();
	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.75)";
	ctx.shadowColor = "#b14cff";
	ctx.shadowBlur = 10;
	ctx.font = font(22);
	ctx.fillText("─  Made by Nisan EditZ  ─", W / 2, H - 40);
	ctx.restore();

	return canvas.toBuffer("image/png");
}

// ───────── command ─────────
module.exports = {
	config: {
		name: "pfp2",
		aliases: ["card2", "profile2"],
		version: "1.0",
		author: "N1SA9",
		countDown: 5,
		role: 0,
		usePrefix: "awto",
		category: "image",
		shortDescription: "3D neon profile card",
		guide: "{pn} | {pn} @mention | reply kore {pn} | {pn} <uid / fb link>"
	},

	// bot start hole age thekei font download kore rakhe
	onLoad: function () {
		loadFonts().catch(() => {});
	},

	onStart: async function ({ api, event, args = [], message, usersData }) {
		const cacheDir = path.join(__dirname, "cache");
		await fs.ensureDir(cacheDir);
		const out = path.join(cacheDir, `pfp_${event.senderID}_${Date.now()}.png`);

		try {
			try { api.setMessageReaction("⏳", event.messageID, () => {}, true); } catch (e) {}

			const uid = await getTargetUid(event, args);
			const [name, avatar] = await Promise.all([
				getName(uid, event, usersData, api),
				getAvatar(uid),
				loadFonts()
			]);

			const img = await drawCard({ name, uid, avatar });
			await fs.writeFile(out, img);

			await message.reply({
				body: `✨• [ 𝐏𝐑𝐎𝐅𝐈𝐋𝐄 𝐂𝐀𝐑𝐃 ] •✨
╰‣ 𝐍𝐚𝐦𝐞: ${name}
╰‣ 𝐔𝐈𝐃: ${uid}
━━━━━━━━━━━━━━━`,
				attachment: fs.createReadStream(out)
			});

			try { api.setMessageReaction("✅", event.messageID, () => {}, true); } catch (e) {}
		} catch (err) {
			console.error("[pfp]", err);
			try { api.setMessageReaction("❌", event.messageID, () => {}, true); } catch (e) {}
			return message.reply("❌ Card banate problem hoise: " + err.message);
		} finally {
			setTimeout(() => fs.remove(out).catch(() => {}), 10000);
		}
	},

	// prefix chara "pfp" likhleo kaj korbe
	onChat: async function (ctx) {
		const body = (ctx.event.body || "").trim();
		if (!/^pfp(\s|$)/i.test(body)) return;
		const args = body.split(/\s+/).slice(1);
		return this.onStart({ ...ctx, args });
	}
};