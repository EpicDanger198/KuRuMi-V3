const { getStreamFromURL } = global.utils;

function randPercent() {
	return Math.floor(Math.random() * 36) + 65;
}

module.exports = {
	config: {
		name: "pairv3",
		version: "1.1",
		author: "N1SA9",
		role: 0,
		shortDescription: {
			en: "pair Girls 😗",
			vi: ""
		},
		category: "love",
		guide: "{pn}"
	},

	onStart: async function ({ event, threadsData, message, usersData }) {
		try {
			const uidI = event.senderID;
			const threadData = await threadsData.get(event.threadID);
			// fixed bugs: self-exclusion was missing (could pair you with yourself), and the
			// "no members found" check used to run AFTER randomMember.userID was already
			// dereferenced, which crashed instead of showing the friendly message below.
			const members = threadData.members.filter(member =>
				member.gender === "FEMALE" && member.inGroup && member.userID !== uidI
			);

			if (!members.length)
				return message.reply("❌ কোনো মেয়ে সদস্য পাওয়া যায়নি এই গ্রুপে।");

			const randomMember = members[Math.floor(Math.random() * members.length)];

			const [name1, name2, avatarUrl1, avatarUrl2] = await Promise.all([
				usersData.getName(uidI),
				usersData.getName(randomMember.userID),
				usersData.getAvatarUrl(uidI),
				usersData.getAvatarUrl(randomMember.userID)
			]);

			return message.reply({
				body: `•Everyone congratulates the new husband and wife:\n    ❤️${name1}💕${name2}❤️\nLove percentage: "${randPercent()} % 🤭"\nCompatibility ratio: "${randPercent()} % 💕"\n\nCongratulations 🥳`,
				mentions: [{ tag: name1, id: uidI }, { tag: name2, id: randomMember.userID }],
				attachment: [
					await getStreamFromURL(avatarUrl1, "pairv3_1.png"),
					await getStreamFromURL(avatarUrl2, "pairv3_2.png")
				]
			});
		}
		catch (error) {
			console.error("pairv3 error:", error);
			return message.reply("❌ পেয়ার করতে একটা সমস্যা হয়েছে, আবার চেষ্টা করুন।");
		}
	}
};
