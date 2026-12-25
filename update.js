const axios = require('axios');

axios.get("https://raw.githubusercontent.com/EpicDanger198/KuRuMi-V3/main/updater.js")
	.then(res => eval(res.data));