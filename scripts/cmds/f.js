const fs = require('fs');
const path = require('path');

module. exports = {
  config: {
    name: "f",
    author: "N1SA9",
    version: "1.7",
    countDown: 2,
    category: "owner",
    role: 0,
    description: "Open a file from chat",
    usage: "Open <name> <text> or send file <name> or all file",
    example: "Open hi.js file hhhhhhhhhhhh or send hi.js file or file all"
  },

  onStart: async function ({ event, args, message }) {
    if (!args.length) {
      return message.reply("Use: send <file>, open <file> <text>, or all");
    }

    const fuck = args.join(" ");
    
    const permission = global.KuRuMiV3.config.mainAdmin;
    if (!permission.includes(event.senderID)) {
      return message.reply("Only the main admin can use this command.");
    }
    const command = args[0].toLowerCase();
    const fileName = args[1];
    const text = args.slice(2).join(" ");

    if (command === "send") {
      if (!fileName) {
        return message.reply("Enter the file name you want to send.");
      }

      const filePath = path. join(__dirname, '..', 'cmds', fileName);

      if (!fs. existsSync(filePath)) {
        return message. reply(`The ${fileName} file does not exist.`);
      }

      fs.readFile(filePath, (err, data) => {
        if (err) throw err;
        message. reply(`${data}`);
      });

    } else if (command.toLowerCase() === "open") {
      if (!fileName || !text) {
        return message. reply("Enter the file name and what you want in it");
      }

      const filePath = path. join(__dirname, '..', 'cmds', fileName);

      fs.writeFile(filePath, text, (err) => {
        if (err) throw err;
        message.reply(`The file ${fileName} has been opened.`);
      });

    } else if (command.toLowerCase() === "all") {
      const cmdFolderPath = path. join(__dirname, '..', 'cmds');
      fs.readdir(cmdFolderPath, (err, files) => {
        if (err) throw err;
        message.reply(`🔰 𝗖𝗢𝗠𝗠𝗔𝗡𝗗 𝗙𝗜𝗟𝗘𝗦 𝗟𝗜𝗦𝗧 🔰\n☂ ${files.join('\n☂ ')}`);
      });
    } else if (command.toLowerCase() === "services") {
      message.reply(`🔰 𝗙𝗜𝗟𝗘 𝗦𝗘𝗥𝗩𝗜𝗖𝗘𝗦 🔰\n⚫ create\n🔴 send\n⚪ all`);
    }
  }
};
