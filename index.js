const { spawn } = require("child_process");

let botProcess;

function startBot() {
    console.log("[ SYSTEM ] Starting KuRuMi.js with optimized memory management...");

    // রেন্ডারের ফ্রি টিয়ারের কথা মাথায় রেখে মেমোরি লিমিট বাড়িয়ে ৪৪৬ এমবি বা উপযুক্ত সীমায় সেট করা হলো
    botProcess = spawn("node", ["--max-old-space-size=446", "--trace-warnings", "--async-stack-traces", "KuRuMi.js"], {
        cwd: __dirname,
        stdio: "inherit",
        shell: true
    });

    botProcess.on("close", (codeExit) => {
        console.log(`[ SYSTEM ] Bot exited with code ${codeExit}`);
        console.log("[ SYSTEM ] Restarting bot in 5s...");
        setTimeout(() => startBot(), 5000);
    });

    botProcess.on("error", (err) => {
        console.error("[ SYSTEM ] Bot error:", err);
    });
}

// Handle termination signals
process.on("SIGTERM", () => {
    if (botProcess) botProcess.kill();
    process.exit(0);
});

startBot();
