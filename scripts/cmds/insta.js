const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");

const baseApiUrl = async () => {
  const base = await axios.get(
    `https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json`,
    { timeout: 15000 }
  );
  return String(base.data?.mostakimv2 || "").replace(/\/+$/, "");
};

module.exports = {
  config: {
    name: "insta",
    aliases: ["ig", "igstalk", "instastalk"],
    version: "1.0",
    author: "𝐍𝐢 𝐒 𝐚𝐍",
    countDown: 5,
    role: 0,
    shortDescription: {
      en: "Lookup public Instagram profile info",
      bn: "পাবলিক Instagram প্রোফাইলের তথ্য দেখুন"
    },
    longDescription: {
      en: "Fetches public Instagram profile stats and bio from Ghost API via baseApiUrl",
      bn: "baseApiUrl দিয়ে Ghost API থেকে Instagram প্রোফাইলের তথ্য এনে পাঠায়"
    },
    category: "info",
    guide: {
      en: "{pn} <username>",
      bn: "{pn} <ইউজারনেম>"
    }
  },

  onStart: async function ({ api, event, args, message }) {
    const react = (emoji) => {
      try {
        api.setMessageReaction(emoji, event.messageID, () => {}, true);
      } catch (_) {}
    };

    const username = args.join(" ").trim().replace(/^@/, "");
    if (!username) {
      react("❌");
      return message.reply("❌ Instagram ইউজারনেম দাও। যেমন: `insta instagram`");
    }

    const cacheDir = path.join(__dirname, "cache");
    await fs.ensureDir(cacheDir);
    const avatarPath = path.join(cacheDir, `ig_${Date.now()}.jpg`);

    react("⏳");

    try {
      const baseUrl = await baseApiUrl();
      if (!baseUrl) {
        react("❌");
        return message.reply("❌ Base API URL পাওয়া যায়নি।");
      }

      const apiUrl = `${baseUrl}/insta?id=${encodeURIComponent(username)}`;
      const res = await axios.get(apiUrl, {
        headers: { Accept: "application/json" },
        timeout: 25000
      });

      const data = res.data;
      const user = data?.user || data;

      if (!data || data.status === false || (!user?.username && !user?.full_name)) {
        react("❌");
        return message.reply("❌ প্রোফাইল পাওয়া যায়নি বা API রেসপন্স দেয়নি।");
      }

      const formatVal = (val) =>
        val === null || val === undefined || val === "" ? "N/A" : val;

      const bio = user.biography || user.bio || "N/A";
      const profileUrl =
        user.profile_url || `https://www.instagram.com/${user.username || username}/`;

      const body =
        `📸 **Instagram Profile Lookup**\n\n` +
        `👤 **Username:** ${formatVal(user.username || username)}\n` +
        `🏷️ **Name:** ${formatVal(user.full_name || user.name)}\n` +
        `👥 **Followers:** ${formatVal(user.followers)}\n` +
        `➡️ **Following:** ${formatVal(user.following)}\n` +
        `🖼️ **Posts:** ${formatVal(user.posts)}\n` +
        `📝 **Bio:** ${bio}\n` +
        `🔗 **Profile:** ${profileUrl}`;

      const avatarUrl =
        user.profile_pic_url_hd || user.profile_pic_url || user.avatar || "";

      let hasAvatar = false;
      if (avatarUrl && /^https?:\/\//i.test(avatarUrl)) {
        try {
          const imgRes = await axios.get(avatarUrl, {
            responseType: "arraybuffer",
            timeout: 15000
          });
          await fs.writeFile(avatarPath, Buffer.from(imgRes.data));
          hasAvatar = true;
        } catch (_) {
          hasAvatar = false;
        }
      }

      if (hasAvatar) {
        await message.reply({
          body,
          attachment: fs.createReadStream(avatarPath)
        });
      } else {
        await message.reply(body);
      }

      react("✅");
    } catch (err) {
      console.error("INSTA CMD ERROR:", err);
      react("❌");
      await message.reply(`❌ প্রোফাইল আনতে সমস্যা হয়েছে: ${err.message}`);
    } finally {
      setTimeout(() => {
        fs.remove(avatarPath).catch(() => {});
      }, 6000);
    }
  }
};
