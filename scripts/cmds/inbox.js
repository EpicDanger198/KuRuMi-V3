module.exports = {
	config: {
		name: "inbox",
		aliases: ["in"],
		version: "2.0.0",
		author: "N1SA9",
		countDown: 5,
		role: 2,
		category: "owner",
		description: "List recent Messenger conversations for bot admins",
		guide: {
			en: "{pn} [1-20]"
		}
	},

	onStart: async function ({ api, args, message }) {
		const requestedLimit = args[0] === undefined ? 10 : Number(args[0]);
		if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 20)
			return message.reply("Usage: inbox [1-20]");
		if (typeof api.getThreadList !== "function")
			return message.reply("❌ The active FCA adapter does not support inbox listing.");

		try {
			const threads = await api.getThreadList(requestedLimit, null, ["INBOX"]);
			if (!Array.isArray(threads))
				throw new Error("The FCA adapter returned an invalid inbox list.");
			if (!threads.length)
				return message.reply("📭 No inbox conversations were returned.");

			const lines = threads.map((thread, index) => {
				const name = String(thread.name || thread.threadID || "Unknown");
				const isGroup = Boolean(thread.isGroup ?? ((thread.participantIDs || thread.participants || []).length > 2));
				const snippet = String(thread.snippet || "").replace(/\s+/g, " ").trim();
				return `${index + 1}. ${name} [${isGroup ? "Group" : "DM"}]${snippet ? `\n   ${snippet.slice(0, 140)}` : ""}`;
			});
			return message.reply(`📥 Recent inbox conversations:\n\n${lines.join("\n\n")}`);
		} catch (error) {
			console.error("[inbox] failed to list conversations:", error);
			return message.reply(`❌ Could not load the inbox: ${error.message}`);
		}
	}
};
