const fs = require("fs-extra");
const path = require("path");

module.exports = {
  config: {
    name: "gf",
    version: "1.5",
    author: "𝐍𝐢 𝐒 𝐚𝐍",
    countDown: 5,
    role: 0,
    shortDescription: "Auto no-prefix GF media",
    category: "media"
  },

  onStart: async function () {},

  onChat: async function ({ api, event, message }) {
    if (event.body?.toLowerCase().trim() !== "gf") return;

    const cacheDir = path.join(__dirname, "cache");
    await fs.ensureDir(cacheDir);
    let filePath = "";

    try {
      api.setMessageReaction("⏳", event.messageID, () => {}, true);

      const res = await fetch("https://www.noobs-api.pro.bd/gf", {
        method: "GET",
        headers: { Accept: "application/json" }
      });

      const data = await res.json();
      const item = data?.data || data;
      const url = item?.url;
      const title = item?.title || "GF";

      if (!url) {
        api.setMessageReaction("❌", event.messageID, () => {}, true);
        return message.reply("❌ Link pai nai.");
      }

      const mediaRes = await fetch(url);
      const buf = Buffer.from(await mediaRes.arrayBuffer());
      const ext = url.includes(".mp4") ? ".mp4" : ".jpg";
      filePath = path.join(cacheDir, `gf_${Date.now()}${ext}`);
      await fs.writeFile(filePath, buf);

      await message.reply({
        body: `💖 ${title}`,
        attachment: fs.createReadStream(filePath)
      });

      api.setMessageReaction("💖", event.messageID, () => {}, true);
    } catch (err) {
      api.setMessageReaction("❌", event.messageID, () => {}, true);
      return message.reply(`❌ ${err.message}`);
    } finally {
      if (filePath) setTimeout(() => fs.remove(filePath).catch(() => {}), 5000);
    }
  }
};
