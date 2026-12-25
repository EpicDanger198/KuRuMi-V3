const crypto = require("crypto");

const MAX_NOTES = 50;
const MAX_NOTE_LENGTH = 1000;

module.exports = {
	config: {
		name: "note",
		aliases: [],
		version: "3.0.0",
		author: "N1SA9",
		countDown: 3,
		role: 2,
		description: "Create and manage private bot-admin notes",
		category: "owner",
		guide: {
			en: "{pn} add <text> | {pn} list | {pn} show <id> | {pn} update <id> <text> | {pn} delete <id>"
		}
	},

	onStart: async function ({ message, args, event, globalData }) {
		if (!globalData || typeof globalData.get !== "function" || typeof globalData.set !== "function")
			return message.reply("❌ Persistent note storage is unavailable.");

		const senderID = String(event.senderID || "");
		if (!senderID)
			return message.reply("❌ Could not identify the note owner.");

		const storageKey = `ownerNotes_${senderID}`;
		const action = String(args[0] || "list").toLowerCase();
		try {
			const stored = await globalData.get(storageKey, "data", []);
			const notes = Array.isArray(stored) ? stored : [];

			if (["add", "create"].includes(action)) {
				const text = args.slice(1).join(" ").trim();
				if (!text)
					return message.reply("Usage: note add <text>");
				if (text.length > MAX_NOTE_LENGTH)
					return message.reply(`❌ Notes must be ${MAX_NOTE_LENGTH} characters or fewer.`);
				if (notes.length >= MAX_NOTES)
					return message.reply(`❌ You can keep at most ${MAX_NOTES} notes.`);

				let id = crypto.randomBytes(4).toString("hex");
				while (notes.some(note => note.id === id))
					id = crypto.randomBytes(4).toString("hex");
				notes.push({ id, text, createdAt: Date.now() });
				await globalData.set(storageKey, notes, "data");
				return message.reply(`✅ Note saved. ID: ${id}`);
			}

			if (["list", "check"].includes(action)) {
				if (!notes.length)
					return message.reply("You have no saved notes. Add one with: note add <text>");
				return message.reply(`📝 Your saved notes:\n${notes.map(note =>
					`• ${note.id}: ${String(note.text).replace(/\s+/g, " ").slice(0, 120)}`
				).join("\n")}`);
			}

			if (action === "show") {
				const note = notes.find(item => item.id === args[1]);
				return note
					? message.reply(`📝 Note ${note.id}\n${note.text}`)
					: message.reply("❌ Note ID not found.");
			}

			if (action === "update") {
				const note = notes.find(item => item.id === args[1]);
				const text = args.slice(2).join(" ").trim();
				if (!note)
					return message.reply("❌ Note ID not found.");
				if (!text)
					return message.reply("Usage: note update <id> <text>");
				if (text.length > MAX_NOTE_LENGTH)
					return message.reply(`❌ Notes must be ${MAX_NOTE_LENGTH} characters or fewer.`);
				note.text = text;
				note.updatedAt = Date.now();
				await globalData.set(storageKey, notes, "data");
				return message.reply(`✅ Note ${note.id} updated.`);
			}

			if (["delete", "remove"].includes(action)) {
				const index = notes.findIndex(note => note.id === args[1]);
				if (index < 0)
					return message.reply("❌ Note ID not found.");
				const [deleted] = notes.splice(index, 1);
				await globalData.set(storageKey, notes, "data");
				return message.reply(`✅ Note ${deleted.id} deleted.`);
			}

			return message.reply("Use: note add <text>, note list, note show <id>, note update <id> <text>, or note delete <id>.");
		} catch (error) {
			console.error("[note] persistent storage operation failed:", error);
			return message.reply(`❌ Could not access saved notes: ${error.message}`);
		}
	}
};
