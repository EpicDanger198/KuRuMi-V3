const fs = require("fs-extra");
const accountSwitch = require("../../bot/login/accountSwitch.js");

function getConfig() {
	return global.KuRuMiV3.config;
}

function saveConfig() {
	fs.writeFileSync(global.client.dirConfig, JSON.stringify(getConfig(), null, 2));
}

function getMode(config) {
	if (!config.twoIdMode || typeof config.twoIdMode !== "object" || Array.isArray(config.twoIdMode))
		config.twoIdMode = { enable: false };
	return config.twoIdMode;
}

function scheduleRestart() {
	setTimeout(() => process.exit(2), 1500);
}

async function switchTo(account, message) {
	const state = accountSwitch.readState();
	const current = global.KuRuMiV3.currentAccount || state.currentAccount;
	if (current === account)
		return message.reply(`The bot is already using the ${account} account.`);

	if (account === "secondary" && !accountSwitch.inspectSecondaryAccount().valid)
		return message.reply("Secondary account cookies are missing or invalid. Save a valid appstate first.");

	accountSwitch.writeState({
		currentAccount: account,
		switchCount: state.switchCount + 1
	});

	try {
		await message.reply(`Switching to the ${account} account. The bot will restart shortly.`);
	} finally {
		scheduleRestart();
	}
}

module.exports = {
	config: {
		name: "accountswitch",
		aliases: ["accswitch"],
		version: "3.0.0",
		author: "N1SA9",
		countDown: 5,
		role: 2,
		description: "Manage and switch between primary and secondary accounts",
		category: "owner",
		guide: {
			en: "{pn} status - Show account mode and active account\n"
				+ "{pn} enable | disable - Enable or disable account switching\n"
				+ "{pn} switch - Switch to the other account\n"
				+ "{pn} primary | secondary - Switch to a specific account\n"
				+ "{pn} test secondary - Check whether secondary appstate is configured\n"
				+ "Configure secondary appstate in the authenticated Dashboard under Account Switch."
		}
	},

	onStart: async function ({ args, message }) {
		const config = getConfig();
		const mode = getMode(config);
		const action = String(args[0] || "").toLowerCase();

		if (!action)
			return message.SyntaxError();

		if (action === "status") {
			const state = accountSwitch.readState();
			const secondary = accountSwitch.inspectSecondaryAccount();
			const primaryConfigured = fs.existsSync(global.client.dirAccount) &&
				fs.statSync(global.client.dirAccount).size > 0;
			return message.reply(
				`Account Switch Status\n` +
				`Mode: ${mode.enable === true ? "Enabled" : "Disabled"}\n` +
				`Current account: ${(global.KuRuMiV3.currentAccount || state.currentAccount).toUpperCase()}\n` +
				`Switch count: ${global.KuRuMiV3.accountSwitchCount ?? state.switchCount}\n` +
				`Primary appstate: ${primaryConfigured ? "Configured" : "Not configured"}\n` +
				`Secondary appstate: ${secondary.valid ? "Configured" : "Not configured"}\n` +
				`Automatic switching on errors is not supported; switching is manual.`
			);
		}

		if (action === "enable") {
			mode.enable = true;
			saveConfig();
			return message.reply("Account switching is enabled. Add a valid secondary appstate in the Dashboard before switching.");
		}

		if (action === "disable") {
			mode.enable = false;
			saveConfig();
			const state = accountSwitch.readState();
			if ((global.KuRuMiV3.currentAccount || state.currentAccount) === "secondary") {
				accountSwitch.writeState({ ...state, currentAccount: "primary" });
				try {
					await message.reply("Account switching is disabled. Restarting with the primary account.");
				} finally {
					scheduleRestart();
				}
				return;
			}
			return message.reply("Account switching is disabled.");
		}

		if (action === "test" && String(args[1] || "").toLowerCase() === "secondary") {
			const secondary = accountSwitch.inspectSecondaryAccount();
			return message.reply(secondary.valid
				? "Secondary appstate structure is valid. Facebook login is confirmed only when switching and restarting."
				: "Secondary appstate is missing or invalid. Configure a cookie array containing c_user and xs in the Dashboard.");
		}

		if (action === "autoswitch")
			return message.reply("Automatic switching on errors is not supported. Use `accountswitch switch` for a manual switch.");

		if (mode.enable !== true)
			return message.reply("Account switching is disabled. Use `accountswitch enable` first.");

		if (action === "switch") {
			const state = accountSwitch.readState();
			const current = global.KuRuMiV3.currentAccount || state.currentAccount;
			return switchTo(current === "primary" ? "secondary" : "primary", message);
		}

		if (action === "primary" || action === "secondary")
			return switchTo(action, message);

		return message.SyntaxError();
	}
};
