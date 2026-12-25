module.exports = {
  config: {
    name: "profilelock",
    aliases: ["plock"],
    version: "2.4.73",
    author: "N1SA9",
    countDown: 5,
    role: 2,
    description: {
      en: "Lock or unlock your Facebook profile"
    },
    category: "owner",
    guide: {
      en: "{pn} on → Lock your profile\n"
        + "{pn} off → Unlock your profile\n"
        + "{pn} → Check current profile lock status"
    }
  },

  langs: {
    en: {
      invalidArgs: "⚠️ Use: {pn} on/off or leave empty to check status",
      locked: "🔒 Your profile is currently LOCKED.",
      unlocked: "🔓 Your profile is currently UNLOCKED.",
      successLock: "✅ Successfully LOCKED your profile!",
      successUnlock: "✅ Successfully UNLOCKED your profile!",
      error: "❌ Failed to change profile lock status: %1",
      statusError: "❌ Failed to get profile lock status: %1"
    }
  },

  onStart: async function ({ api, args, message }) {
    try {
      const action = String(args[0] || "").toLowerCase();

      if (action === "status" || !action) {
        return message.reply("This FCA API cannot read the current profile-lock state. Use `profilelock on` or `profilelock off` to set it.");
      }

      if (!["on", "off"].includes(action)) {
        return message.reply("Use: profilelock on | profilelock off");
      }

      if (typeof api.setProfileLock !== "function")
        return message.reply("The active FCA adapter does not support profile locking.");

      const shouldLock = action === "on";
      await api.setProfileLock(shouldLock);
      return message.reply(shouldLock
        ? "✅ Profile lock enabled."
        : "✅ Profile lock disabled.");
    } catch (error) {
      console.error("[profilelock] request failed:", error);
      return message.reply(`❌ Could not update profile lock: ${error.message}`);
    }
  }
};