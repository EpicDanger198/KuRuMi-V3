const PROFILE_COST = 5000;

module.exports = {
  config: {
    name: "profile",
    aliases: ["pfp", "pp"],
    version: "1.2",
    author: "N1SA9",
    countDown: 5,
    role: 0,
    requiredMoney: PROFILE_COST,
    description: {
      en: "Get profile image (cost 5000)"
    },
    category: "image",
    guide: {
      en: "{pn} @tag | userID | reply | facebook url"
    }
  },

  langs: {
    en: {
      notEnoughMoney: "⚠️ You need 5000$ to use this command!",
      error: "⚠️ Error: %1",
      refundError: "⚠️ The image could not be sent and your balance refund failed. Please contact an admin."
    }
  },

  onStart: async function ({ event, message, usersData, args, getLang }) {

    const userData = await usersData.get(event.senderID);
    const money = Number(userData.money || 0);

    if (money < PROFILE_COST)
      return message.reply(getLang("notEnoughMoney"));

    const getAvatarUrl = async (uid) => await usersData.getAvatarUrl(uid);
    const uid = Object.keys(event.mentions || {})[0] || args[0] || event.senderID;
    let avt;
    let charged = false;

    try {
      if (event.type === "message_reply") {
        avt = await getAvatarUrl(event.messageReply.senderID);
      }
      else if (args.join(" ").includes("facebook.com")) {
        const match = args.join(" ").match(/(\d+)/);
        if (match) avt = await getAvatarUrl(match[0]);
        else throw new Error("Invalid Facebook URL.");
      }
      else {
        avt = await getAvatarUrl(uid);
      }

      const attachment = await global.utils.getStreamFromURL(avt);
      await usersData.set(event.senderID, { money: money - PROFILE_COST });
      charged = true;
      await message.reply({
        body: "",
        attachment
      });

    } catch (error) {
      if (charged) {
        try {
          await usersData.set(event.senderID, { money });
        } catch (refundError) {
          console.error("[profile] failed to refund after send error:", refundError);
          return message.reply(getLang("refundError"));
        }
      }
      return message.reply(getLang("error", error.message));
    }
  }
};
