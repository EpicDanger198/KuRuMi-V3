const fs = require('fs');
const path = require('path');
const moment = require('moment-timezone');

// Local bot logo (see assets/images/logo.png) - included alongside the remote
// owner photos below so "info" can also show the bot's own picture.
const LOCAL_LOGO = path.join(__dirname, "..", "..", "assets", "images", "logo.png");

module.exports = {
	config: {
		name: "info",
		version: "2.4",
		author: "N1SA9",
		countDown: 5,
		role: 0,
		usePrefix: "awto",
		category: "owner"
	},

	onStart: async function ({ message }) {
		// 👑 OWNER INFO (Nisan)
		const owner = {
			name: "𝐍𝐢 𝐒 𝐚𝐍",
			age: "𝟐𝟎+",
			status: "𝐒𝐢𝐧𝐠𝐥𝐞",
			number: "𝟎𝟏𝟕𝐱𝐱𝐱𝐱𝐱𝟗𝟖",
			telegram: "https://t.me/nisan_editz",
			facebook: "https://m.me/nisan4x.5g",
			instagram: "i'm_editz_x2.0",
			role: "𝐀𝐝𝐦𝐢𝐧",
			img: [
				"https://files.catbox.moe/4odpv8.jpg",
				"https://graph.facebook.com/61590560488192/picture?height=720&width=720&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662"
			]
		};

		// ✅ Safe image select - remote photo URLs plus the local bot logo
		const validImgs = owner.img.filter(url => url && url.startsWith("http"));
		if (fs.existsSync(LOCAL_LOGO)) validImgs.push(LOCAL_LOGO);
		const selectedImg = validImgs[Math.floor(Math.random() * validImgs.length)];
		const selectedAttachment = selectedImg
			? (selectedImg.startsWith("http") ? await global.utils.getStreamFromURL(selectedImg) : fs.createReadStream(selectedImg))
			: null;

		// 🕒 Time
		const now = moment().tz('Asia/Dhaka');
		const date = now.format('MMMM Do YYYY');
		const time = now.format('h:mm:ss A');

		// ⚙️ Uptime
		const uptime = process.uptime();
		const seconds = Math.floor(uptime % 60);
		const minutes = Math.floor((uptime / 60) % 60);
		const hours = Math.floor((uptime / 3600) % 24);
		const days = Math.floor(uptime / 86400);
		const uptimeString = `${days}d ${hours}h ${minutes}m ${seconds}s`;

		// 📩 Reply
		return message.reply({
			body: `✨• [ 𝐁𝐨𝐭 𝐈𝐍𝐅𝐎𝐑𝐌𝐀𝐓𝐈𝐎𝐍 ]✨
╰‣ 𝐁𝐨𝐭 𝐍𝐚𝐦𝐞: ${global.KuRuMiV3.config.nickNameBot}
╰‣ 𝐏𝐫𝐞𝐟𝐢𝐱: ${global.KuRuMiV3.config.prefix}

━━━━━━━━━━━━━━━
👤 • [ 𝐎𝐖𝐍𝐄𝐑 𝐈𝐍𝐅𝐎𝐑𝐌𝐀𝐓𝐈𝐎𝐍 ]
╰‣ 𝐍𝐚𝐦𝐞:亗 ${owner.name} 亗
╰‣ 𝐀𝐠𝐞: ${owner.age}
╰‣ 𝐏𝐨𝐭𝐢𝐨𝐧: ${owner.role}
╰‣ 𝐒𝐭𝐚𝐭𝐮𝐬: ${owner.status}
╰‣ 𝐖𝐡𝐚𝐭𝐬𝐚𝐩𝐩: ${owner.number}
╰‣ 𝐓𝐞𝐥𝐞𝐠𝐫𝐚𝐦: ${owner.telegram}
╰‣ 𝐅𝐚𝐜𝐞𝐛𝐨𝐨𝐤: ${owner.facebook}
╰‣ 𝐈𝐧𝐬𝐭𝐚𝐠𝐫𝐚𝐦: @${owner.instagram}

━━━━━━━━━━━━━━━
╰‣𝐃𝐚𝐭𝐞: ${date}
╰‣ 𝐓𝐢𝐦𝐞: ${time}
╰‣ 𝐔𝐩𝐭𝐢𝐦𝐞: ${uptimeString}
━━━━━━━━━━━━━━━`,
			attachment: selectedAttachment
		});
	},

	onChat: async function ({ event, message }) {
		if (event.body && event.body.toLowerCase() === "info") {
			return this.onStart({ message });
		}
	}
};
