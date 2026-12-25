const fs = require('fs');
const dataPath = __dirname + '/short_reactions.json'; // was a bare relative path — depended on the process's cwd

let shortReactData = {};

try {
  const data = fs.readFileSync(dataPath, 'utf-8');
  shortReactData = JSON.parse(data);
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Error reading short_reactions.json:', error.message);
  try { fs.writeFileSync(dataPath, JSON.stringify(shortReactData, null, 2)); } catch (_) {}
}

module.exports = {
  config: {
    name: "shortreact",
    category: "utility",
    role: 2,
    author: "N1SA9"
  },

  onChat: async function({ api, message, event }) {
    const msgText = (event.body || "").toLowerCase();
    const groupId = event.threadID;

    if (shortReactData[groupId]) {
      for (const emoji in shortReactData[groupId]) {
        if (shortReactData[groupId][emoji].some(word => msgText.includes(word))) {
          api.setMessageReaction(emoji, event.messageID, () => {}, true);
          break;
        }
      }
    }
  },

  onStart: async function({ message, args, event }) {
    if (!fs.existsSync(dataPath)) {
      fs.writeFileSync(dataPath, JSON.stringify(shortReactData, null, 2));
    }

    if (args.length < 3 || args[1] !== "=>") {
      return message.reply("Invalid format. Use: `!command word1,word2,word3... => 🙂`");
    }

    const emoji = args[0];
    const words = args.slice(2).join(' ').split(',').map(word => word.trim());
    const groupId = event.threadID;

    if (!shortReactData[groupId]) {
      shortReactData[groupId] = {};
    }

    if (!shortReactData[groupId][emoji]) {
      shortReactData[groupId][emoji] = words;
    } else {
      shortReactData[groupId][emoji] = shortReactData[groupId][emoji].concat(words);
    }

    fs.writeFileSync(dataPath, JSON.stringify(shortReactData, null, 2));

    message.reply(`Added reaction: ${words.join(", ")} => ${emoji}`);
  }
};
