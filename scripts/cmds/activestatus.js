// Ported from a GoatBot-style command (ST: handler) to KuRuMiV3 conventions (onStart).
// api.setActiveStatus is a real kurumi-fca function, so this one just needed the handler
// name fixed - KuRuMiV3's loader only ever calls onStart, never ST.
const { getPrefix } = global.utils;

module.exports = {
	config: {
		name: "activestatus",
		aliases: ["active", "onlinestatus"],
		version: "2.5",
		author: "N1SA9",
		countDown: 3,
		role: 2,
		description: "Set your active status on/off on Facebook",
		category: "owner",
		guide: {
			en: "{pn} on - Turn on active status\n{pn} off - Turn off active status\n{pn} status - Check current status"
		}
	},

	onStart: async function ({ message, args, api, event }) {
		const action = args[0];

		if (!action) {
			return message.reply(`📱 Active Status Commands:\n\n• ${getPrefix(event.threadID)}activestatus on - Turn on active status\n• ${getPrefix(event.threadID)}activestatus off - Turn off active status\n\nThe active FCA API does not provide a status-read method.`);
		}

		try {
			switch (action.toLowerCase()) {
				case "on": {
					if (typeof api.setActiveStatus !== "function")
						return message.reply("The active FCA adapter does not support active-status changes.");
					await api.setActiveStatus(true);
					return message.reply("✅ Active status turned ON");
				}

				case "off": {
					if (typeof api.setActiveStatus !== "function")
						return message.reply("The active FCA adapter does not support active-status changes.");
					await api.setActiveStatus(false);
					return message.reply("✅ Active status turned OFF");
				}

				case "status": {
					return message.reply("The active FCA API cannot read the current status. Use `activestatus on` or `activestatus off` to set it.");
				}

				default:
					return message.reply("❌ Invalid action! Use: on, off, or status");
			}
		}
		catch (error) {
			console.error("Active Status Error:", error);
			return message.reply(`❌ Could not update active status: ${error.message}`);
		}
	}
};
