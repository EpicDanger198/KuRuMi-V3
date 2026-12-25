const IMAGE_URL = "https://files.catbox.moe/7pl10a.jpg";

// Per-thread settings are stored under data.* so they never overwrite other thread data.
const PATH_IMAGE = "data.prefixImage";
const PATH_MODE = "data.prefixMode";

// Mode values: true = ON, false = OFF, "awto" = per-command (default when unset)
const MODE_LABEL = { true: "ON", false: "OFF", awto: "AWTO" };

module.exports = {
  config: {
    name: "prefix",
    version: "4.1",
    author: "N1SA9",
    countDown: 5,
    role: 0,
    category: "TOOLS",
    shortDescription: "Control the command prefix behaviour",
    guide: "{pn} | {pn} -i on/off | {pn} -mode on/off/awto (admin)"
  },

  onStart: async function ({ args, threadsData, event, message, role }) {
    const threadID = event.threadID;
    const first = args[0]?.toLowerCase();
    const second = args[1]?.toLowerCase();

    // ---- image preview toggle (everyone) ----
    if (first === "-i" || first === "-image") {
      if (second === "on") {
        await threadsData.set(threadID, true, PATH_IMAGE);
        return message.reply("✅ Image preview ENABLED");
      }
      if (second === "off") {
        await threadsData.set(threadID, false, PATH_IMAGE);
        return message.reply("❌ Image preview DISABLED");
      }
      return message.reply("Usage:\nprefix -i on\nprefix -i off");
    }

    // ---- mode control (group admin / bot admin only) ----
    if (first === "-mode") {
      if (role < 1) {
        return message.reply("⛔ Only group admins can change the prefix mode.");
      }
      if (!["on", "off", "false", "awto"].includes(second)) {
        return message.reply(
          "⚙️ ADMIN MODE SYSTEM\n\n" +
          "👉 prefix -mode on   (prefix always required)\n" +
          "👉 prefix -mode off  (prefix never required)\n" +
          "👉 prefix -mode awto (each command decides)"
        );
      }
      const value = second === "on" ? true : second === "awto" ? "awto" : false;
      await threadsData.set(threadID, value, PATH_MODE);
      return message.reply(`✅ Prefix mode updated: ${MODE_LABEL[value]}`);
    }

    // ---- default: show status ----
    const mode = await threadsData.get(threadID, PATH_MODE);
    const imageOn = await threadsData.get(threadID, PATH_IMAGE);
    return message.reply(
      "⚙️ PREFIX SYSTEM\n\n" +
      `Current mode: ${MODE_LABEL[mode] || "AWTO (default)"}\n` +
      `Image preview: ${imageOn ? "ON" : "OFF"}\n\n` +
      "USER:\nprefix -i on / prefix -i off\n\n" +
      "ADMIN:\nprefix -mode on / off / awto"
    );
  },

  // Shows bot info when someone types "prefix" in chat.
  // Command gating itself is done in the handler, not here.
  onChat: async function ({ event, message, threadsData, usersData }) {
    const { threadID, body } = event;
    if (!body || body.trim().toLowerCase() !== "prefix") return;

    const cfg = global.KuRuMiV3.config;
    const mode = await threadsData.get(threadID, PATH_MODE);
    const imageEnabled = await threadsData.get(threadID, PATH_IMAGE);

    const adminID = cfg.adminBot?.[0];
    const adminData = adminID ? await usersData.get(adminID) : null;

    const text =
      `• ${cfg.nickNameBot || "KuRuMi-V3"}\n` +
      `• Prefix: ${cfg.prefix}\n` +
      `• Mode: ${MODE_LABEL[mode] || "AWTO (default)"}\n` +
      `• Admin: ${adminData?.name || "Admin"}\n` +
      (adminID ? `• Profile: https://www.facebook.com/profile.php?id=${adminID}\n` : "") +
      "• Have a great day!";

    if (imageEnabled) {
      try {
        const attachment = await global.utils.getStreamFromURL(IMAGE_URL);
        return message.reply({ body: text, attachment });
      } catch (err) {
        // image host down: fall back to text only
      }
    }
    return message.reply(text);
  }
};
