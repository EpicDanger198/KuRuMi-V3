module.exports = {
	config: {
		name: "goiadmin",
		author: "N1SA9",
		role: 0,
		shortDescription: " ",
		longDescription: "",
		category: "BOT",
		guide: "{pn}"
	},

	onChat: function ({ api, event }) {
		const adminId = "61590560488192";
		if (String(event.senderID) === adminId) return;

		const mentionIds = Object.keys(event.mentions || {});
		if (!mentionIds.includes(adminId)) return;

		const msg = [
			"Nisan বস এখন বিজি জা বলার আমাকে বলতে পারেন_!!😼🥰",
			"এতো মিনশন নাহ দিয়া সিংগেল NisaN রে একটা গফ দে 😒 😏",
			"Mantion_না দিয়ে সিরিয়াস প্রেম করতে চাইলে ইনবক্স",
			"মেনশন দিসনা পারলে একটা গফ দে",
			"Mantion_দিস না বাঁলপাঁক্না NI S AN প্রচুর বিজি 🥵🥀🤐"
		];

		return api.sendMessage(
			{ body: msg[Math.floor(Math.random() * msg.length)] },
			event.threadID,
			event.messageID
		);
	},

	onStart: async function () {}
};
