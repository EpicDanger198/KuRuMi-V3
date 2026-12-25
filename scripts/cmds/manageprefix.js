// Ported from a GoatBot-style command (ST: handler, global.GoatBot) to KuRuMiV3 conventions
// (onStart, global.KuRuMiV3). Also: the config.json "usePrefix" block (enable / adminUsePrefix)
// this command edits used to be dead config - bot/handler/handlerEvents.js never read it, so
// nothing this command set ever actually changed bot behaviour. handlerEvents.js now reads
// config.usePrefix.enable (global no-prefix-required switch) and config.usePrefix.adminUsePrefix
// (bot admins / specific UIDs exempt from needing the prefix) before falling back to the
// existing per-thread "prefix" command / per-command config.usePrefix logic.
//
// Note: there is also a separate, per-THREAD "prefix" command (scripts/cmds/prefix.js) that
// controls ON/OFF/AWTO mode for one group chat at a time. This command controls the GLOBAL,
// bot-wide switch and the admin/specific-UID exemption list instead - the two are independent
// and both are respected by the dispatcher.
const fs = require("fs-extra");

function getUsePrefixConfig() {
	const config = global.KuRuMiV3.config;
	if (!config.usePrefix) config.usePrefix = { enable: true, adminUsePrefix: { enable: false, specificUids: [] } };
	if (!config.usePrefix.adminUsePrefix) config.usePrefix.adminUsePrefix = { enable: false, specificUids: [] };
	if (!Array.isArray(config.usePrefix.adminUsePrefix.specificUids)) config.usePrefix.adminUsePrefix.specificUids = [];
	return config.usePrefix;
}

function saveConfig() {
	fs.writeFileSync(global.client.dirConfig, JSON.stringify(global.KuRuMiV3.config, null, 2));
	// config.json is watched (see KuRuMi.js) and auto-syncs to GitHub a few seconds after this write.
}

module.exports = {
	config: {
		name: "manageprefix",
		aliases: ["mp"],
		version: "2.5",
		author: "N1SA9",
		countDown: 5,
		role: 2, // bot admin only
		description: "Manage the bot-wide (global) prefix requirement settings",
		category: "admin",
		guide: {
			en: "   {pn} status - Show current global prefix settings\n"
				+ "   {pn} global <true|false> - Require the prefix bot-wide (false = prefix never required, for anyone)\n"
				+ "   {pn} admin <true|false> - Let bot admins skip the prefix entirely\n"
				+ "   {pn} adduid <uid> - Add a specific UID to the no-prefix-needed list\n"
				+ "   {pn} removeuid <uid> - Remove a specific UID from the no-prefix-needed list\n"
				+ "   {pn} listuid - List all specific UIDs in the no-prefix-needed list\n\n"
				+ "Note: this is separate from the per-group `{p}prefix -mode` command, which only\n"
				+ "affects one chat at a time. This command is the bot-wide switch."
		}
	},

	onStart: async function ({ message, args }) {
		const usePrefix = getUsePrefixConfig();

		if (!args[0])
			return message.reply("Please specify an action. Use 'status', 'global', 'admin', 'adduid', 'removeuid', or 'listuid'.");

		switch (args[0].toLowerCase()) {
			case "status": {
				const globalPrefix = usePrefix.enable !== false ? "✅ Enabled" : "❌ Disabled (prefix never required anywhere)";
				const adminPrefix = usePrefix.adminUsePrefix.enable ? "✅ Enabled (admins can skip the prefix)" : "❌ Disabled";
				const specificUids = usePrefix.adminUsePrefix.specificUids.length > 0
					? usePrefix.adminUsePrefix.specificUids.join(", ")
					: "None";

				return message.reply(
					`🔧 Global Prefix Settings\n\n` +
					`📌 Prefix required bot-wide: ${globalPrefix}\n` +
					`👑 Admins exempt from prefix: ${adminPrefix}\n` +
					`👥 Specific no-prefix UIDs: ${specificUids}\n\n` +
					`ℹ️ Current prefix: "${global.KuRuMiV3.config.prefix}"`
				);
			}

			case "global": {
				if (!args[1] || !["true", "false"].includes(args[1].toLowerCase()))
					return message.reply("Please specify 'true' or 'false' for the global prefix setting.");

				usePrefix.enable = args[1].toLowerCase() === "true";
				saveConfig();
				return message.reply(`✅ Global prefix requirement has been ${usePrefix.enable ? "enabled" : "disabled"}.`);
			}

			case "admin": {
				if (!args[1] || !["true", "false"].includes(args[1].toLowerCase()))
					return message.reply("Please specify 'true' or 'false' for the admin prefix-exemption setting.");

				usePrefix.adminUsePrefix.enable = args[1].toLowerCase() === "true";
				saveConfig();
				return message.reply(`✅ Admin prefix exemption has been ${usePrefix.adminUsePrefix.enable ? "enabled" : "disabled"}.`);
			}

			case "adduid": {
				if (!args[1])
					return message.reply("Please provide a UID to add to the no-prefix-needed list.");

				const uid = args[1];
				if (!usePrefix.adminUsePrefix.specificUids.includes(uid)) {
					usePrefix.adminUsePrefix.specificUids.push(uid);
					saveConfig();
					return message.reply(`✅ UID ${uid} has been added to the no-prefix-needed list.`);
				}
				return message.reply(`⚠️ UID ${uid} is already in the no-prefix-needed list.`);
			}

			case "removeuid": {
				if (!args[1])
					return message.reply("Please provide a UID to remove from the no-prefix-needed list.");

				const uid = args[1];
				const index = usePrefix.adminUsePrefix.specificUids.indexOf(uid);
				if (index > -1) {
					usePrefix.adminUsePrefix.specificUids.splice(index, 1);
					saveConfig();
					return message.reply(`✅ UID ${uid} has been removed from the no-prefix-needed list.`);
				}
				return message.reply(`⚠️ UID ${uid} is not in the no-prefix-needed list.`);
			}

			case "listuid": {
				const uids = usePrefix.adminUsePrefix.specificUids;
				if (uids.length === 0)
					return message.reply("📝 No specific UIDs are currently in the no-prefix-needed list.");

				return message.reply(`📝 Specific UIDs (no prefix required):\n${uids.map((uid, index) => `${index + 1}. ${uid}`).join("\n")}`);
			}

			default:
				return message.reply("Invalid action. Use 'status', 'global', 'admin', 'adduid', 'removeuid', or 'listuid'.");
		}
	}
};
