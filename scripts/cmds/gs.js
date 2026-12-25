const axios = require("axios");
const fs = require("fs");
const path = require("path");

const GoatStor = "https://goatstore.vercel.app";
const COMMAND_NAME = "goatstore";
const AUTO_UNSEND_MS = 2 * 60 * 1000;
const LIST_HINT = "\n\n↩️ Reply with an ID to view\n↩️ Reply install <ID> to install";
const ITEM_HINT = "\n\n↩️ Reply install to install this command\n💝 React to like this command";

const box = (content) => "╭──『 🐐𝗚𝗼𝗮𝘁𝗦𝘁𝗼𝗿𝗲 』──╮\n" + content + "\n╰──────────────╯";

const parseID = (value) => {
  const id = parseInt(value, 10);
  return Number.isNaN(id) ? null : id;
};

const toFileName = (name, id) => {
  const clean = String(name || "").trim().replace(/\.js$/i, "").replace(/[^a-zA-Z0-9_-]/g, "");
  return `${clean || `cmd${id}`}.js`;
};

const pickText = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "object") {
    if (typeof value.en === "string" && value.en.trim()) return value.en.trim();
    const first = Object.values(value).find((v) => typeof v === "string" && v.trim());
    return first ? first.trim() : "";
  }
  return "";
};

const getDescription = (cfg) =>
  pickText(cfg.longDescription) || pickText(cfg.shortDescription) || pickText(cfg.description) || "No description";

const describe = (item) =>
  item.description && String(item.description).trim() ? item.description : "No description";

const errorText = (err) => {
  if (err && err.response && err.response.status === 404) return "\n[⚠️]➜ Command not found.";
  const status = err && err.response && err.response.status ? `HTTP ${err.response.status}` : "";
  const reason = [status, err && err.message].filter(Boolean).join(" - ");
  return "\n[⚠️]➜ An unexpected error occurred." + (reason ? `\n📌 ${reason}` : "");
};

const dropMessage = (ctx, messageID) => {
  global.KuRuMiV3.onReply.delete(messageID);
  global.KuRuMiV3.onReaction.delete(messageID);
  try {
    ctx.api.unsendMessage(messageID, () => {});
  } catch (e) {}
};

const reply = (ctx, content, onSent) =>
  ctx.message.reply(content, (err, info) => {
    if (err || !info) return;
    setTimeout(() => dropMessage(ctx, info.messageID), AUTO_UNSEND_MS);
    if (onSent) onSent(info);
  });

const sendWithReply = (ctx, content, data) =>
  reply(ctx, box(content), (info) => {
    global.KuRuMiV3.onReply.set(info.messageID, {
      commandName: COMMAND_NAME,
      messageID: info.messageID,
      author: ctx.event.senderID,
      ...data
    });
    if (data.type === "item") {
      global.KuRuMiV3.onReaction.set(info.messageID, {
        commandName: COMMAND_NAME,
        messageID: info.messageID,
        author: ctx.event.senderID,
        type: "like",
        itemID: data.itemID
      });
    }
  });

const fetchItem = async (id) => (await axios.get(`${GoatStor}/api/item/${id}`)).data;

const buildItemText = (item) => {
  const added = new Date(item.createdAt).toLocaleString("en-US", { timeZone: "Asia/Dhaka" });
  return (
    "\n" +
    `╭─❯ 👑 𝗡𝗮𝗺𝗲\n╰ ${item.itemName}\n\n` +
    `╭─❯ 🆔 𝗜𝗗\n╰ ${item.itemID}\n\n` +
    `╭─❯ ⚙️ 𝗧𝘆𝗽𝗲\n╰ ${item.type || "Unknown"}\n\n` +
    `╭─❯ 📝 𝗗𝗲𝘀𝗰𝗿𝗶𝗽𝘁𝗶𝗼𝗻\n╰ ${describe(item)}\n\n` +
    `╭─❯ 👨‍💻 𝗔𝘂𝘁𝗵𝗼𝗿\n╰ ${item.authorName}\n\n` +
    `╭─❯ 📅 𝗔𝗱𝗱𝗲𝗱\n╰ ${added}\n\n` +
    `╭─❯ 👀 𝗩𝗶𝗲𝘄𝘀\n╰ ${item.views}\n\n` +
    `╭─❯ 💝 𝗟𝗶𝗸𝗲𝘀\n╰ ${item.likes}\n\n` +
    `╭─❯ 🔗 𝗥𝗮𝘄 𝗟𝗶𝗻𝗸\n╰ ${GoatStor}/raw/${item.rawID}` +
    ITEM_HINT
  );
};

const showItem = async (ctx, itemID) => {
  const item = await fetchItem(itemID);
  return sendWithReply(ctx, buildItemText(item), {
    type: "item",
    itemID: item.itemID !== undefined ? item.itemID : itemID
  });
};

const likeItem = async (ctx, itemID) => {
  const { data } = await axios.post(`${GoatStor}/api/items/${itemID}/like`);
  if (data.success) {
    return reply(
      ctx,
      box(`\n╭─❯ ✨ 𝗦𝘁𝗮𝘁𝘂𝘀\n╰ Successfully liked!\n\n╭─❯ 💝 𝗧𝗼𝘁𝗮𝗹 𝗟𝗶𝗸𝗲𝘀\n╰ ${data.likes}`)
    );
  }
  return reply(ctx, box("\n[⚠️]➜ Failed to like the command."));
};

const loadCommand = (ctx, name) => {
  const { api, threadModel, userModel, dashBoardModel, globalModel, threadsData, usersData, dashBoardData, globalData, getLang } = ctx;
  return global.utils.loadScripts(
    "cmds",
    name,
    global.utils.log,
    global.KuRuMiV3.configCommands,
    api,
    threadModel,
    userModel,
    dashBoardModel,
    globalModel,
    threadsData,
    usersData,
    dashBoardData,
    globalData,
    getLang
  );
};

const writeAndLoad = async (ctx, fileName, code) => {
  const name = fileName.slice(0, -3);
  const filePath = path.join(process.cwd(), "scripts", "cmds", fileName);
  const backup = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;

  fs.writeFileSync(filePath, code);
  const result = loadCommand(ctx, name);

  if (!result || result.status !== "success") {
    if (backup !== null) {
      fs.writeFileSync(filePath, backup);
      try {
        loadCommand(ctx, name);
      } catch (e) {}
    } else {
      fs.unlinkSync(filePath);
    }
    const reason = result && result.error ? `${result.error.name}: ${result.error.message}` : "Unknown error";
    return reply(ctx, `❌ | Failed to install command "${name}"\n${reason}`);
  }

  return reply(ctx, `✅ | Installed command "${name}" successfully, the command file is saved at /scripts/cmds/${fileName}`);
};

const installItem = async (ctx, itemID) => {
  const item = await fetchItem(itemID);
  const fileName = toFileName(item.itemName, item.itemID);
  const filePath = path.join(process.cwd(), "scripts", "cmds", fileName);

  const { data: code } = await axios.get(`${GoatStor}/raw/${item.rawID}`, {
    responseType: "text",
    transformResponse: [(d) => d]
  });

  if (typeof code !== "string" || !code.trim()) {
    return reply(ctx, "❌ | Failed to download the command code.");
  }

  if (fs.existsSync(filePath)) {
    return reply(
      ctx,
      "⚠️ | The command file already exists, are you sure you want to overwrite the old command file?\nReact to this message to continue",
      (info) => {
        global.KuRuMiV3.onReaction.set(info.messageID, {
          commandName: COMMAND_NAME,
          messageID: info.messageID,
          author: ctx.event.senderID,
          type: "install",
          fileName,
          code
        });
      }
    );
  }

  return writeAndLoad(ctx, fileName, code);
};

module.exports = {
  config: {
    name: "goatstore",
    aliases: ["gs", "market"], // "cmdstore" removed: it collides with the separate cmdstore.js command
    version: "0.0.5",
    role: 2,
    author: "N1SA9",
    shortDescription: {
      en: "📌 Goatstore - Your Command Marketplace"
    },
    longDescription: {
      en: "📌 Browse, search, upload, and manage your commands in the GoatStore marketplace with easy sharing cmds."
    },
    category: "𝗠𝗮𝗿𝗸𝗲𝘁",
    cooldowns: 0
  },

  onStart: async (ctx) => {
    const { event, args } = ctx;
    const send = (content) => reply(ctx, box(content));

    try {
      if (!args[0]) {
        return send(
          "\n" +
          `╭─❯ ${event.body} search <query>\n├ 🔍 Search commands\n╰ Example: search music\n\n` +
          `╭─❯ ${event.body} show <ID>\n├ 📦 View command details\n╰ Example: show 1\n\n` +
          `╭─❯ ${event.body} install <ID>\n├ 📥 Install a command\n╰ Example: install 1\n\n` +
          `╭─❯ ${event.body} page <number>\n├ 📄 Browse commands\n╰ Example: page 1\n\n` +
          `╭─❯ ${event.body} trending\n├ 🔥 View trending\n╰ Most popular commands\n\n` +
          `╭─❯ ${event.body} status\n├ 📊 View statistics\n╰ Marketplace insights\n\n` +
          `╭─❯ ${event.body} like <ID>\n├ 💝 Like a command\n╰ Example: like 1\n\n` +
          `╭─❯ ${event.body} upload <name>\n├ ⬆️ Upload command\n╰ Example: upload goatStor\n\n` +
          "💫 𝗧𝗶𝗽: Reply to any list with an ID to view it, or reply install <ID> to install it"
        );
      }

      const command = args[0].toLowerCase();

      switch (command) {
        case "show": {
          const itemID = parseID(args[1]);
          if (itemID === null) return send("\n[⚠️]➜ Please provide a valid item ID.");
          return await showItem(ctx, itemID);
        }

        case "install": {
          const itemID = parseID(args[1]);
          if (itemID === null) return send("\n[⚠️]➜ Please provide a valid item ID.");
          return await installItem(ctx, itemID);
        }

        case "page": {
          const page = parseInt(args[1]) || 1;
          const { data: { items, total } } = await axios.get(`${GoatStor}/api/items?page=${page}&limit=5`);
          const totalPages = Math.ceil(total / 5);
          if (page <= 0 || page > totalPages) {
            return send("\n[⚠️]➜ Invalid page number.");
          }
          const itemsList = items.map((item, index) =>
            `╭─❯ ${index + 1}. 📦 ${item.itemName}\n` +
            `├ 🆔 𝗜𝗗: ${item.itemID}\n` +
            `├ ⚙️ 𝗧𝘆𝗽𝗲: ${item.type}\n` +
            `├ 📝 𝗗𝗲𝘀𝗰𝗿𝗶𝗽𝘁𝗶𝗼𝗻: ${describe(item)}\n` +
            `├ 👀 𝗩𝗶𝗲𝘄𝘀: ${item.views}\n` +
            `├ 💝 𝗟𝗶𝗸𝗲𝘀: ${item.likes}\n` +
            `╰ 👨‍💻 𝗔𝘂𝘁𝗵𝗼𝗿: ${item.authorName}\n`
          ).join("\n");
          return sendWithReply(ctx, `\n📄 𝗣𝗮𝗴𝗲 ${page}/${totalPages}\n\n${itemsList}${LIST_HINT}`, { type: "list" });
        }

        case "search": {
          const query = args.slice(1).join(" ");
          if (!query) return send("\n[⚠️]➜ Please provide a search query.");
          const { data } = await axios.get(`${GoatStor}/api/items?search=${encodeURIComponent(query)}&limit=100`);
          const results = [...data.items].sort(
            (a, b) => (Number(b.views) || 0) - (Number(a.views) || 0) || (Number(b.likes) || 0) - (Number(a.likes) || 0)
          );
          if (!results.length) return send("\n❌ No matching results found.");
          const searchList = results.slice(0, 5).map((item, index) =>
            `╭─❯ ${index + 1}. 📦 ${item.itemName}\n` +
            `├ 🆔 𝗜𝗗: ${item.itemID}\n` +
            `├ ⚙️ 𝗧𝘆𝗽𝗲: ${item.type}\n` +
            `├ 👀 𝗩𝗶𝗲𝘄𝘀: ${item.views}\n` +
            `├ 💝 𝗟𝗶𝗸𝗲𝘀: ${item.likes}\n` +
            `╰ 👨‍💻 𝗔𝘂𝘁𝗵𝗼𝗿: ${item.authorName}\n`
          ).join("\n");
          return sendWithReply(ctx, `\n📝 Query: "${query}"\n\n${searchList}${LIST_HINT}`, { type: "list" });
        }

        case "trending": {
          const { data } = await axios.get(`${GoatStor}/api/trending`);
          const trendingList = data.slice(0, 5).map((item, index) =>
            `╭─❯ ${index + 1}. 🔥 ${item.itemName}\n` +
            `├ 🆔 𝗜𝗗: ${item.itemID}\n` +
            `├ 💝 𝗟𝗶𝗸𝗲𝘀: ${item.likes}\n` +
            `╰ 👀 𝗩𝗶𝗲𝘄𝘀: ${item.views}\n`
          ).join("\n");
          return sendWithReply(ctx, `\n${trendingList}${LIST_HINT}`, { type: "list" });
        }

        case "status": {
          const { data: stats } = await axios.get(`${GoatStor}/api/stats`);
          const hosting = stats.hosting || {};
          const up = hosting.uptime || {};
          const system = hosting.system || {};
          const activity = stats.activity || {};
          const topAuthors = Array.isArray(stats.topAuthors) ? stats.topAuthors : [];
          const topViewed = Array.isArray(stats.topViewed) ? stats.topViewed : [];

          const uptimePairs = [
            ["years", "y"],
            ["months", "mo"],
            ["days", "d"],
            ["hours", "h"],
            ["minutes", "m"],
            ["seconds", "s"]
          ];
          const uptimeStr = uptimePairs
            .filter(([key]) => up[key] !== undefined && up[key] !== null)
            .map(([key, unit]) => `${up[key]}${unit}`)
            .join(" ") || "N/A";

          const overview = [
            `📦 Total Commands: ${stats.totalCommands ?? 0}`,
            `💝 Total Likes: ${stats.totalLikes ?? 0}`,
            `👥 Live Visitors: ${activity.liveVisitors ?? 0}`,
            `📡 Daily API Requests: ${activity.dailyApiRequests ?? 0}`,
            `🙋 Daily API Users: ${activity.dailyApiUsers ?? 0}`,
            `⏰ Uptime: ${uptimeStr}`
          ].map((line, i, arr) => `${i === arr.length - 1 ? "╰─❯" : i === 0 ? "╭─❯" : "├─❯"} ${line}`).join("\n");

          const systemLines = [
            `🔧 ${system.platform || "Unknown"}${system.arch ? ` (${system.arch})` : ""}`,
            `📌 Node ${system.nodeVersion || "Unknown"}`
          ];
          if (system.cpuCores !== undefined) systemLines.push(`🖥️ CPU Cores: ${system.cpuCores}`);
          const systemText = systemLines.map((line, i, arr) => `${i === arr.length - 1 ? "╰" : "├"} ${line}`).join("\n");

          let text = `\n${overview}\n\n`;

          if (topAuthors.length) {
            const authorList = topAuthors.map((a, i) => `${i + 1}. ${a._id || "Unknown"} (${a.count})`).join("\n");
            text += `══『 🌟 Top Authors 』══\n${authorList}\n\n`;
          }

          if (topViewed.length) {
            const viewedList = topViewed.map((v, i) => `${i + 1}. ${v.itemName} 𝗜𝗗: ${v.itemID}\n 𝗩𝗶𝗲𝘄𝘀: ${v.views}`).join("\n\n");
            text += `══『 🔥 Most Viewed 』══\n${viewedList}\n\n`;
          }

          text += `      🌐 𝗛𝗼𝘀𝘁𝗶𝗻𝗴 𝗜𝗻𝗳𝗼\n╭─❯ 💻 𝗦𝘆𝘀𝘁𝗲𝗺\n${systemText}`;
          return send(text);
        }

        case "like": {
          const itemID = parseID(args[1]);
          if (itemID === null) return send("\n[⚠️]➜ Please provide a valid item ID.");
          return await likeItem(ctx, itemID);
        }

        case "upload": {
          const commandName = args[1];
          if (!commandName) return send("\n[⚠️]➜ Please provide a command name.");
          const commandPath = path.join(process.cwd(), "scripts", "cmds", `${commandName}.js`);
          if (!fs.existsSync(commandPath)) return send(`\n❌ File '${commandName}.js' not found`);
          const code = fs.readFileSync(commandPath, "utf8");
          let commandFile;
          try {
            commandFile = require(commandPath);
          } catch (err) {
            return send("\n[⚠️]➜ Invalid command file.");
          }
          const cfg = commandFile.config || {};
          const uploadData = {
            itemName: cfg.name || commandName,
            description: getDescription(cfg),
            type: "GoatBot",
            code,
            authorName: cfg.author || event.senderID || "Unknown"
          };
          const response = await axios.post(`${GoatStor}/v1/paste`, uploadData);
          if (response.data.success) {
            const { itemID, link } = response.data;
            return send(
              "\n" +
              `╭─❯ ✅ 𝗦𝘁𝗮𝘁𝘂𝘀\n╰ command uploaded successfully\n\n` +
              `╭─❯ 👑 𝗡𝗮𝗺𝗲\n╰ ${uploadData.itemName}\n\n` +
              `╭─❯ 🆔 𝗜𝗗\n╰ ${itemID}\n\n` +
              `╭─❯ 👨‍💻 𝗔𝘂𝘁𝗵𝗼𝗿\n╰ ${uploadData.authorName}\n\n` +
              `╭─❯ 🔗 𝗥𝗮𝘄 𝗟𝗶𝗻𝗸\n╰ ${link}`
            );
          }
          return send("\n[⚠️]➜ Failed to upload the command.");
        }

        default:
          return send("\n[⚠️]➜ Invalid subcommand. Type the command without arguments for options");
      }
    } catch (err) {
      console.error("GoatStore Error:", err);
      return send(errorText(err));
    }
  },

  onReply: async (ctx) => {
    const { event, Reply } = ctx;
    if (event.senderID !== Reply.author) return;

    const body = (event.body || "").trim();
    const idMatch = body.match(/^(?:show\s*)?(\d+)$/i);
    const installMatch = body.match(/^install\s*(\d+)$/i);
    const likeMatch = body.match(/^like\s*(\d+)?$/i);
    const bareInstall = /^install$/i.test(body);

    let action = null;

    if (idMatch) {
      action = () => showItem(ctx, parseInt(idMatch[1], 10));
    } else if (installMatch) {
      action = () => installItem(ctx, parseInt(installMatch[1], 10));
    } else if (bareInstall && Reply.type === "item") {
      action = () => installItem(ctx, Reply.itemID);
    } else if (likeMatch) {
      const likeID = likeMatch[1] ? parseInt(likeMatch[1], 10) : Reply.itemID;
      if (likeID !== undefined && likeID !== null) action = () => likeItem(ctx, likeID);
    }

    if (!action) {
      return reply(ctx, box("\n[⚠️]➜ Reply with an ID to view, or install <ID> to install."));
    }

    dropMessage(ctx, Reply.messageID);

    try {
      return await action();
    } catch (err) {
      console.error("GoatStore Reply Error:", err);
      return reply(ctx, box(errorText(err)));
    }
  },

  onReaction: async (ctx) => {
    const { event, Reaction } = ctx;
    if (!event.reaction || event.userID !== Reaction.author) return;

    if (Reaction.type === "like") {
      global.KuRuMiV3.onReaction.delete(Reaction.messageID);
      try {
        return await likeItem(ctx, Reaction.itemID);
      } catch (err) {
        console.error("GoatStore Like Error:", err);
        return reply(ctx, box(errorText(err)));
      }
    }

    if (Reaction.type !== "install") return;

    global.KuRuMiV3.onReaction.delete(Reaction.messageID);

    try {
      return await writeAndLoad(ctx, Reaction.fileName, Reaction.code);
    } catch (err) {
      console.error("GoatStore Install Error:", err);
      return reply(ctx, "❌ | An error occurred while installing the command.");
    }
  }
};
