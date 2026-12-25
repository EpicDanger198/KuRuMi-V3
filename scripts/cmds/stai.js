// Messenger-side entry point for STAI (see bot/stagent.js for the actual
// multi-provider agent logic, also used by the dashboard's chat box).
// Owner-only per config.json's "stai.notes".
const { STAgent, formatStaiError, makeGlobalDataHistoryStore } = require("../../bot/stagent.js");

module.exports = {
	config: {
		name: "stai",
		aliases: ["ai"],
		version: "1.0",
		author: "N1SA9",
		countDown: 5,
		role: 2,
		description: "Chat with STAI, the bot's built-in multi-provider AI assistant",
		category: "owner",
		guide: {
			en: "{pn} <message> - chat with STAI\n{pn} -provider openrouter|groq|stfree - switch/check the active AI provider"
		}
	},

	onStart: async function (params) {
		const { message, args, event, globalData } = params;
		try {
			const agent = new STAgent(params);
			// args already has the prefix/command name stripped off by the dispatcher
			// (same convention scripts/cmds/gemini.js uses) - the "-provider X" switch
			// branch inside STAgent.handle() reads args directly and returns before
			// event.body is ever used, so this is safe for both chat and switch.
			await agent.handle({
				...params,
				args,
				event: { ...event, body: args.join(" ") || event.body },
				staiHistoryData: makeGlobalDataHistoryStore(globalData)
			});
		} catch (err) {
			console.error("STAI command error:", err);
			await message.reply(formatStaiError(err));
		}
	}
};
