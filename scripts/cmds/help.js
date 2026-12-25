const AUTHOR = "N1SA9";
const IMAGE_URL = "https://files.catbox.moe/7pl10a.jpg";

// Fancy font for headers only (command names stay plain so they can be copied)
const FANCY = {
  A:'ꫝ',B:'𝙱',C:'𝙲',D:'𝙳',E:'𝙴',F:'𝙵',G:'𝙶',H:'𝙷',I:'𝙸',J:'𝙹',K:'𝙺',L:'𝙻',M:'𝙼',
  N:'𝙽',O:'𝙾',P:'𝙿',Q:'𝚀',R:'𝚁',S:'𝚂',T:'𝚃',U:'𝚄',V:'𝚅',W:'𝚆',X:'𝚇',Y:'𝚈',Z:'𝚉',
  a:'𝚊',b:'𝚋',c:'𝚌',d:'𝚍',e:'𝚎',f:'𝚏',g:'𝚐',h:'𝚑',i:'𝚒',j:'𝚓',k:'𝚔',l:'𝚕',m:'𝚖',
  n:'ɴ',o:'𝚘',p:'𝚙',q:'𝚚',r:'𝚛',s:'𝚜',t:'𝚝',u:'𝚞',v:'𝚟',w:'𝚠',x:'𝚡',y:'𝚢',z:'𝚣',
  0:'𝟶',1:'𝟷',2:'𝟸',3:'𝟹',4:'𝟺',5:'𝟻',6:'𝟼',7:'𝟽',8:'𝟾',9:'𝟿'
};
const fancy = (t) => Array.from(String(t)).map(c => FANCY[c] || c).join("");

const ROLE_LABEL = { 0: "Everyone", 1: "Group Admin", 2: "Bot Admin" };

// Registry is global.KuRuMiV3 (commands: name -> module, aliases: alias -> name)
function registry() {
  return global.KuRuMiV3;
}

// Every command the user is allowed to see, de-duplicated by real name
function visibleCommands(role) {
  const seen = new Map();
  for (const [key, cmd] of registry().commands) {
    const cfg = cmd?.config;
    if (!cfg || cfg.name !== key) continue;     // skip alias keys
    if ((cfg.role ?? 0) > role) continue;       // hide what this user cannot run
    seen.set(cfg.name, cfg);
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// aliases map is alias -> commandName, so reverse-lookup per command
function aliasesOf(name) {
  const out = [];
  for (const [alias, target] of registry().aliases) {
    if (target === name) out.push(alias);
  }
  return out.sort();
}

function groupByCategory(cfgs) {
  const groups = {};
  for (const cfg of cfgs) {
    const cat = (cfg.category || "others").toLowerCase();
    (groups[cat] = groups[cat] || []).push(cfg.name);
  }
  return Object.keys(groups).sort().map(cat => ({ cat, names: groups[cat].sort() }));
}

function getGuide(cfg, prefix) {
  let guide = cfg.guide;
  if (guide && typeof guide === "object") guide = guide.en || Object.values(guide)[0];
  if (typeof guide !== "string" || !guide.trim()) return `${prefix}${cfg.name}`;
  return guide
    .replace(/\{pn\}/g, `${prefix}${cfg.name}`)
    .replace(/\{n\}/g, cfg.name)
    .replace(/\{p\}/g, prefix);
}

function buildOverview(cfgs, prefix) {
  const groups = groupByCategory(cfgs);
  let msg = "╭───────『 " + fancy("HELP PANEL") + " 』───────╮\n\n";
  for (const { cat, names } of groups) {
    msg += `📂 ${fancy(cat.toUpperCase())} (${names.length})\n`;
    msg += `   ${names.join(" • ")}\n\n`;
  }
  msg += "╰──────────────────────────────╯\n";
  msg += `🔰 Total commands: ${cfgs.length}\n`;
  msg += `📌 ${prefix}help <command>   — details\n`;
  msg += `📌 ${prefix}help <category>  — list a category\n`;
  msg += `👤 Author: ${AUTHOR}`;
  return msg;
}

function buildCategory(cat, cfgs, prefix) {
  const names = cfgs.map(c => c.name).sort();
  return (
    `📂 ${fancy(cat.toUpperCase())} (${names.length})\n\n` +
    names.map(n => `• ${n}`).join("\n") +
    `\n\n📌 ${prefix}help <command> for details`
  );
}

function buildDetail(cfg, prefix) {
  const aliases = aliasesOf(cfg.name);
  const role = cfg.role ?? 0;
  const description = cfg.longDescription || cfg.shortDescription || "No description available";
  return (
    `╭───『 ${fancy("CMD DETAILS")} 』───╮\n\n` +
    `📛 Name: ${cfg.name}\n` +
    `🔁 Aliases: ${aliases.length ? aliases.join(", ") : "None"}\n` +
    `📂 Category: ${cfg.category || "others"}\n` +
    `👑 Role: ${ROLE_LABEL[role] || role}\n` +
    `⏱️ Cooldown: ${cfg.countDown || 0}s\n` +
    `👤 Author: ${cfg.author || "Unknown"}\n\n` +
    `📝 Description:\n${description}\n\n` +
    `📌 Usage:\n${getGuide(cfg, prefix)}\n\n` +
    `╰──────────────────────────╯`
  );
}

async function replyWithImage(message, body) {
  try {
    const attachment = await global.utils.getStreamFromURL(IMAGE_URL);
    return message.reply({ body, attachment });
  } catch (err) {
    return message.reply(body); // image host down: send text only
  }
}

module.exports = {
  config: {
    name: "help",
    version: "5.0",
    author: "N1SA9",
    role: 0,
    category: "info",
    shortDescription: "Show all commands",
    longDescription: "Show every command you can use, a category, or details for one command",
    guide: "{pn} | {pn} <category> | {pn} <command>"
  },

  onStart: async function ({ message, args, role = 0, prefix }) {
    const p = prefix || global.KuRuMiV3.config.prefix;
    const cfgs = visibleCommands(role);

    // ===== overview =====
    if (!args[0]) {
      return replyWithImage(message, buildOverview(cfgs, p));
    }

    const query = args[0].toLowerCase();

    // ===== category =====
    const categoryCmds = cfgs.filter(c => (c.category || "others").toLowerCase() === query);
    if (categoryCmds.length) {
      return message.reply(buildCategory(query, categoryCmds, p));
    }

    // ===== single command (name or alias) =====
    const realName = registry().commands.get(query)?.config.name
      || registry().aliases.get(query);
    const cmd = realName && registry().commands.get(realName);
    const cfg = cmd?.config;

    // hide commands the user cannot run, same as if they did not exist
    if (!cfg || (cfg.role ?? 0) > role) {
      return message.reply(`❌ Command "${query}" not found. Try ${p}help`);
    }

    return message.reply(buildDetail(cfg, p));
  }
};
