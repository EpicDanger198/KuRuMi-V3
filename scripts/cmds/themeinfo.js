const axios = require("axios");

// kurumi-fca errors are often { error, originalError } with no .message
function errText(e) {
  if (!e) return "Unknown error";
  if (typeof e === "string") return e;
  return e.error || e.message || e.originalError || JSON.stringify(e);
}

module.exports = {
  config: {
    name: "themeinfo",
    version: "2.5.0",
    author: "N1SA9",
    countDown: 3,
    role: 2,
    description: "Get current thread theme info with direct image",
    category: "owner",
    guide: {
      en: "{pn} - Get current thread theme info with image"
    }
  },

  onStart: async function ({ message, api, event }) {
    try {
      // 1. Get theme ID from thread info
      const info = await api.getThreadInfo(event.threadID);
      const themeID = info?.threadTheme?.id || info?.threadTheme?.theme_fbid;

      if (!themeID) return message.reply("❌ This thread has no custom theme set.");

      if (typeof api.getThreadTheme !== "function") {
        return message.reply(`🆔 Theme ID: ${themeID}\n⚠️ Your FCA has no getThreadTheme(), so details can't be loaded.`);
      }

      // 2. Get theme details
      const theme = (await api.getThreadTheme(themeID)) || {};
      const colors = (Array.isArray(theme.colors) ? theme.colors : [theme.colors]).filter(Boolean);

      // 3. Build message
      let msg = `✅ Theme Information:\n`;
      msg += `🆔 ID: ${theme.id || themeID}\n`;
      msg += `🎨 Name: ${theme.name || "Unknown"}\n`;
      msg += `📝 Description: ${theme.description || "No description"}\n`;
      msg += `🎨 Colors: ${colors.length ? colors.join(", ") : "Unknown"}\n`;

      // 4. Background image as attachment
      const attachments = [];
      const bgUrl = typeof theme.backgroundImage === "string"
        ? theme.backgroundImage
        : theme.backgroundImage?.uri || theme.backgroundImage?.url;

      if (bgUrl) {
        try {
          if (global.utils?.getStreamFromURL) {
            attachments.push(await global.utils.getStreamFromURL(bgUrl, "theme_bg.png"));
          } else {
            const res = await axios.get(bgUrl, { responseType: "stream" });
            res.data.path = "theme_bg.png"; // FCA needs a file name to detect type
            attachments.push(res.data);
          }
        } catch (err) {
          console.log("Failed to load background image:", errText(err));
          msg += `🖼️ Background Image: Failed to load\n`;
        }
      }

      // 5. Send (retry without image if attachment fails)
      if (attachments.length) {
        try {
          return await message.reply({ body: msg, attachment: attachments });
        } catch (e) {
          return message.reply(msg + `🖼️ Image: ${bgUrl}`);
        }
      }
      return message.reply(msg);
    } catch (err) {
      console.error(err);
      return message.reply("❌ An error occurred: " + errText(err));
    }
  }
};
