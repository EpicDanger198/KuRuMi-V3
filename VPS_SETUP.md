# KuRuMi-V3 — VPS Setup (Ubuntu 22.04 / 24.04)

## 1. Install Node 20 + git
    sudo apt update && sudo apt install -y curl git unzip build-essential
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt install -y nodejs
    node -v   # should show v20.x

## 2. Extract and install
    cd ~ && unzip KuRuMi-V3-fixed.zip && cd KuRuMi-V3-main
    npm install

## 3. Change the dashboard password (IMPORTANT)
Edit config.json -> dashBoard.passwordProtection.password, and set a session secret:
    export SESSION_SECRET="$(openssl rand -hex 32)"

## 4. Run forever with pm2
    sudo npm i -g pm2
    PORT=8080 SESSION_SECRET="$SESSION_SECRET" pm2 start index.js --name kurumi
    pm2 save && pm2 startup     # run the command it prints
    pm2 logs kurumi             # live logs

## 5. Open the dashboard
    sudo ufw allow 8080/tcp
    http://YOUR_VPS_IP:8080/login

Upload a new appstate from the dashboard if Facebook login fails.

## Notes
- If Gmail/Drive tokens are expired, the bot still runs (mail/Drive features are disabled).
- Restart from the dashboard or `pm2 restart kurumi`.
- For HTTPS, put Nginx/Caddy in front of port 8080 and then set `cookie.secure` to true in dashboard/app.js.
