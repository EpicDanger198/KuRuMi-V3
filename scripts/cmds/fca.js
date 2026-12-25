const fs = require("fs-extra");
const path = require("path");
const { fcaList, defaultFca } = require("../fca.js");

const CONFIG_PATH = path.join(process.cwd(), "config.json");

function packageForConfig(config) {
	const selected = config.fcaPackage || config.fcaType;
	if (!selected)
		return defaultFca;
	if (fcaList[selected])
		return fcaList[selected].package;
	const match = Object.values(fcaList).find(adapter => adapter.package === selected);
	return match ? match.package : defaultFca;
}

function buildList() {
	return Object.entries(fcaList).map(([key, adapter]) =>
		`• ${key} → ${adapter.package}${adapter.alias ? " (compatibility alias)" : ""}`
	).join("\n");
}

async function restartBot(threadID = "0") {
	const restartDir = path.join(__dirname, "tmp");
	await fs.ensureDir(restartDir);
	await fs.writeFile(path.join(restartDir, "restart.txt"), `${threadID} ${Date.now()}`);
	process.exit(2);
}

module.exports = {
	config: {
		name: "fca",
		aliases: [],
		version: "3.0.0",
		author: "N1SA9",
		countDown: 5,
		role: 2,
		description: "View and switch between the supported FCA adapters",
		category: "owner",
		guide: {
			en: "{pn} status | list | switch <kurumi|unofficial|fbchatapi>"
		}
	},

	onStart: async function ({ message, args, event }) {
		const action = String(args[0] || "").toLowerCase();
		if (!action || action === "list") {
			return message.reply(`Supported FCA adapters:\n${buildList()}\n\nSwitch with: fca switch <key>`);
		}

		try {
			const config = await fs.readJson(CONFIG_PATH);
			if (!config || typeof config !== "object" || Array.isArray(config))
				throw new Error("config.json must contain a JSON object.");

			if (action === "status") {
				const current = packageForConfig(config);
				return message.reply(`Saved FCA adapter: ${current}${current === "fb-chat-api" ? " (fca-unofficial compatibility alias)" : ""}`);
			}

			if (action !== "switch")
				return message.reply("Use: fca status, fca list, or fca switch <kurumi|unofficial|fbchatapi>");

			const input = String(args[1] || "").toLowerCase();
			const key = Object.keys(fcaList).find(adapterKey =>
				adapterKey === input ||
				adapterKey === input.replace(/-/g, "") ||
				fcaList[adapterKey].package === input
			);
			const adapter = fcaList[key];
			if (!adapter)
				return message.reply(`Unknown FCA adapter "${input}". Available keys: ${Object.keys(fcaList).join(", ")}`);

			try {
				require.resolve(adapter.module);
			} catch {
				return message.reply(`Required FCA module "${adapter.module}" is not installed.`);
			}

			config.fcaPackage = adapter.package;
			await fs.writeJson(CONFIG_PATH, config, { spaces: 2 });
			if (global.KuRuMiV3?.config)
				global.KuRuMiV3.config.fcaPackage = adapter.package;
			await message.reply(`Saved ${adapter.package}${adapter.alias ? " (compatibility alias via fca-unofficial)" : ""}. Restarting the bot now.`);
			await restartBot(event.threadID);
		} catch (error) {
			console.error("[fca] adapter switch failed:", error);
			return message.reply(`FCA switch failed: ${error.message}`);
		}
	}
};
