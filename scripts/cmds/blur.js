module.exports = {
    config: {
        name: "blur",
        version: "2.0",
        author: "N1SA9",
        countDown: 3,
        role: 0,
        description: {
            en: "𝗕𝗹𝘂𝗿 𝗜𝗺𝗮𝗴𝗲"
        },
        category: "𝗜𝗠𝗔𝗚𝗘",
        guide: {
            en: "{pn} [ImgReply/imgLink]"
        }
    },

    onStart: async function ({ api, args, message, event }) {
        try {
            const [imageInput, requestedBlurLevel] = args.join(" ").split("|").map(item => item.trim());
            const repliedImage = event.messageReply?.attachments?.find(item => item.type === "photo");
            const imageUrl = repliedImage?.url || imageInput;
            const blurLevel = requestedBlurLevel || "5";

            if (!imageUrl)
                return message.reply("❎ | Please reply to an image or provide an image URL.");

            api.setMessageReaction("⏳", event.messageID, () => {}, true);
            const waitMsg = await message.reply("⏳ | Please wait...");
            const imgStream = `https://rubish-apihub.onrender.com/rubish/edit-blur?url=${encodeURIComponent(imageUrl)}&blurLevel=${encodeURIComponent(blurLevel)}&apikey=rubish69`;
            const attachment = await global.utils.getStreamFromURL(imgStream);

            await message.unsend(waitMsg.messageID);
            api.setMessageReaction("✅", event.messageID, () => {}, true);
            return message.reply({
                body: "✅ | Here's your blurred image.",
                attachment
            });
        } catch (error) {
            console.log(error);
            message.reply(`❎ | 𝙴𝚛𝚛𝚘𝚛: ${error.message}`);
      }
    }
};
