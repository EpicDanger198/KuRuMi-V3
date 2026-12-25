// Ported from a GoatBot-style command (global.GoatBot) to KuRuMiV3 conventions.
//
// The original was written against a "threadApproval" config object and a per-thread
// "thread.approved" field that don't exist anywhere in KuRuMiV3's dispatcher - nothing ever
// read them, so none of its approve/reject/cancel actions actually changed bot behaviour.
// KuRuMiV3's REAL, already-wired approval gate lives in bot/handler/handlerAction.js:
//   if (global.KuRuMiV3.config.approval) { only run commands in threads listed in
//     globalData.get("approved", "data", {}).approved }
// This command now manages exactly that: config.approval (the bot-wide on/off switch) and the
// globalData "approved" thread-id list, so every action here actually takes effect.
const PAGE_SIZE = 10;

async function getApprovedSet(globalData) {
	const data = (await globalData.get("approved", "data", {}).catch(() => ({}))) || {};
	if (!Array.isArray(data.approved)) data.approved = [];
	return data;
}

async function saveApprovedSet(globalData, data) {
	await globalData.set("approved", data, "data");
}

function saveConfig() {
	const fs = require("fs-extra");
	fs.writeFileSync(global.client.dirConfig, JSON.stringify(global.KuRuMiV3.config, null, 2));
	// config.json is watched (see KuRuMi.js) and auto-syncs to GitHub a few seconds after this write.
}

async function describeThreads(api, threadIDs) {
	const out = [];
	for (const threadID of threadIDs) {
		try {
			const info = await api.getThreadInfo(threadID);
			out.push({
				threadID,
				threadName: info.threadName || "Unknown",
				memberCount: info.participantIDs?.length || 0
			});
		}
		catch (err) {
			out.push({ threadID, threadName: "Unknown Thread", memberCount: 0 });
		}
	}
	return out;
}

function renderList(title, items, page, totalPages, approvedSet) {
	const lines = items.map((t, i) => {
		const num = (page - 1) * PAGE_SIZE + i + 1;
		const mark = approvedSet.includes(t.threadID) ? "✅" : "❌";
		return `${num}. ${mark} ${t.threadName}\n   👥 ${t.memberCount} members\n   🆔 ${t.threadID}`;
	}).join("\n\n");
	return `${title} (Page ${page}/${totalPages || 1})\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n${lines || "(none)"}\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`
		+ "💡 Reply: 'a 1 2' approve, 'r 1 2' reject+leave, 'c 1 2' cancel approval, 'p <page>' page, 'list'/'approved'/'pending'";
}

module.exports = {
	config: {
		name: "mthread",
		aliases: ["threadapprove", "tapprove"],
		version: "2.5",
		author: "N1SA9",
		countDown: 5,
		role: 2,
		description: "Enable/disable the thread-approval system and approve, reject or cancel threads",
		category: "admin",
		guide: {
			en: "{pn} - Show pending threads with interactive menu\n"
				+ "{pn} enable | disable - Turn the whole approval system on/off\n"
				+ "{pn} list - Show all threads with approval status\n"
				+ "{pn} approved - Show only approved threads\n"
				+ "{pn} pending - Show only pending threads\n"
				+ "{pn} p <page> - Navigate pages\n"
				+ "{pn} a <numbers> - Approve specific threads\n"
				+ "{pn} r <numbers> - Reject threads (and leave the group)\n"
				+ "{pn} c <numbers> - Cancel approval (move back to pending)\n"
				+ "{pn} auto - Auto approve all pending threads"
		}
	},

	onStart: async function ({ args, message, api, globalData }) {
		const config = global.KuRuMiV3.config;
		const action = (args[0] || "").toLowerCase();

		if (action === "enable" || action === "disable") {
			config.approval = action === "enable";
			saveConfig();
			return message.reply(config.approval
				? "✅ Thread approval system ENABLED - the bot will now only respond in approved threads."
				: "❌ Thread approval system DISABLED - the bot will respond in every thread.");
		}

		if (!config.approval)
			return message.reply("❌ | Thread approval system is currently disabled.\nUse `{pn} enable` to turn it on.".replace("{pn}", "mthread"));

		const allThreads = global.db.allThreadData || [];
		const approvedData = await getApprovedSet(globalData);

		if (action === "auto") {
			let count = 0;
			for (const thread of allThreads) {
				if (!approvedData.approved.includes(thread.threadID)) {
					approvedData.approved.push(thread.threadID);
					count++;
				}
			}
			await saveApprovedSet(globalData, approvedData);
			return message.reply(`✅ Auto-approved ${count} pending thread(s).`);
		}

		let titleType = "pending";
		let page = 1;
		let threadIDs;

		if (action === "list") { titleType = "all"; threadIDs = allThreads.map(t => t.threadID); }
		else if (action === "approved") { titleType = "approved"; threadIDs = allThreads.map(t => t.threadID).filter(id => approvedData.approved.includes(id)); }
		else if (action === "pending" || !action) { titleType = "pending"; threadIDs = allThreads.map(t => t.threadID).filter(id => !approvedData.approved.includes(id)); }
		else if (action === "p" && args[1]) { page = parseInt(args[1]) || 1; titleType = "pending"; threadIDs = allThreads.map(t => t.threadID).filter(id => !approvedData.approved.includes(id)); }
		else return message.SyntaxError();

		const totalPages = Math.max(1, Math.ceil(threadIDs.length / PAGE_SIZE));
		if (page < 1 || page > totalPages) return message.reply(`❌ Invalid page. Available pages: 1-${totalPages}`);

		const pageIDs = threadIDs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
		const threadDetails = await describeThreads(api, pageIDs);

		const titleMap = { all: "📋 ALL THREADS", approved: "✅ APPROVED THREADS", pending: "📋 PENDING THREADS" };
		const replyMessage = renderList(titleMap[titleType], threadDetails, page, totalPages, approvedData.approved);

		message.reply(replyMessage, (err, info) => {
			if (!err) {
				global.KuRuMiV3.onReply.set(info.messageID, {
					commandName: "mthread",
					author: api.getCurrentUserID(),
					threadIDs, page, totalPages, titleType
				});
			}
		});
	},

	onReply: async function ({ args, message, api, globalData, Reply }) {
		const { author, threadIDs, totalPages, titleType } = Reply;
		if (api.getCurrentUserID() !== author) return;

		const config = global.KuRuMiV3.config;
		if (!config.approval) return message.reply("❌ | Thread approval system has been disabled.");

		const reply = args.join(" ").toLowerCase().trim();
		const parts = reply.split(" ");
		const action = parts[0];
		const approvedData = await getApprovedSet(globalData);

		if (action === "p") {
			const newPage = parseInt(parts[1]);
			if (isNaN(newPage) || newPage < 1 || newPage > totalPages)
				return message.reply(`❌ Invalid page. Available pages: 1-${totalPages}`);

			const pageIDs = threadIDs.slice((newPage - 1) * PAGE_SIZE, newPage * PAGE_SIZE);
			const threadDetails = await describeThreads(api, pageIDs);
			const titleMap = { all: "📋 ALL THREADS", approved: "✅ APPROVED THREADS", pending: "📋 PENDING THREADS" };
			const replyMessage = renderList(titleMap[titleType], threadDetails, newPage, totalPages, approvedData.approved);

			return message.reply(replyMessage, (err, info) => {
				if (!err) global.KuRuMiV3.onReply.set(info.messageID, { commandName: "mthread", author, threadIDs, page: newPage, totalPages, titleType });
			});
		}

		if (["approved", "pending", "list"].includes(action)) {
			// re-run the base command with this filter
			return module.exports.onStart({ args: [action], message, api, globalData });
		}

		if (["a", "r", "c"].includes(action)) {
			const numbers = parts.slice(1).map(n => parseInt(n)).filter(n => !isNaN(n));
			if (!numbers.length) return message.reply("❌ Invalid command. Use 'a <numbers>', 'r <numbers>', 'c <numbers>', 'p <page>'.");

			const invalid = numbers.filter(n => n < 1 || n > threadIDs.length);
			if (invalid.length) return message.reply(`❌ Invalid numbers: ${invalid.join(", ")}.`);

			const targets = numbers.map(n => threadIDs[n - 1]);
			const results = [];

			for (const threadID of targets) {
				if (action === "a") {
					if (!approvedData.approved.includes(threadID)) approvedData.approved.push(threadID);
					results.push(`✅ Approved: ${threadID}`);
					if (config.threadApproval?.sendThreadMessage !== false) {
						api.sendMessage("🎉 This thread has been approved! The bot will now respond to commands here.", threadID).catch(() => {});
					}
				}
				else if (action === "r") {
					approvedData.approved = approvedData.approved.filter(id => id !== threadID);
					results.push(`❌ Rejected (leaving group): ${threadID}`);
					api.sendMessage("❌ This thread has been rejected by an admin. The bot is leaving the group.", threadID)
						.catch(() => {})
						.finally(() => setTimeout(() => api.removeUserFromGroup(api.getCurrentUserID(), threadID).catch(() => {}), 2000));
				}
				else if (action === "c") {
					approvedData.approved = approvedData.approved.filter(id => id !== threadID);
					results.push(`🔄 Approval cancelled (moved to pending): ${threadID}`);
				}
			}

			await saveApprovedSet(globalData, approvedData);
			return message.reply(results.join("\n"));
		}

		return message.reply("❌ Invalid command. Use 'a <numbers>', 'r <numbers>', 'c <numbers>', 'p <page>', 'approved', 'pending', 'list'.");
	}
};
