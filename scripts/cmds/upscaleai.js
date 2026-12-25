const axios = require("axios");

const baseApiUrl = async () => {
  const base = await axios.get("https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json");
  return base.data.dipto || base.data.api;
};

module.exports = {
	config: {
		name: "upscaleai",
aliases: ["upscale"],
		version: "1.0",
		author: "N1SA9",
		countDown: 15,
		role: 0,
		longDescription: "Upscale your image.",
		category: "utility",
		guide: {
			en: "{pn} reply to an image"
		}
	},

	onStart: async  ({ message, args, event, api }) => {
		let imageUrl;

		if (event.type === "message_reply") {
			const replyAttachment = event.messageReply.attachments[0];

			if (["photo", "sticker"].includes(replyAttachment?.type)) {
				imageUrl = replyAttachment.url;
			} else {
				return api.sendMessage(
					{ body: "❌ | Reply must be an image." },
					event.threadID,event.messageID
				);
			}
		} else if (args[0]?.match(/(https?:\/\/.*\.(?:png|jpg|jpeg))/g)) {
			imageUrl = args[0];
		} else {
			return api.sendMessage({ body: "❌ | Reply to an image." }, event.threadID,event.messageID);
		}

		try {
			const k = await axios.get(`${await baseApiUrl()}/4k?imageUrl=${encodeURIComponent(imageUrl)}`);

			message.reply("✅ | Please wait...");

			const resultUrl = k.data.dipto || k.data.url;

			message.reply({ body: "✅ | Image Upscaled.", attachment: (await axios.get(resultUrl, { responseType: "stream" })).data });
		} catch (error) {
			message.reply("❌ | Error: " + error.message);
		}
	}
};
