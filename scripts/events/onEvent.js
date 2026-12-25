// This file used to try to manually loop over global.KuRuMiV3.onEvent and
// call "item.onStart(...)" on each entry - but KuRuMiV3.onEvent only ever
// holds command-name STRINGS (not objects with their own onStart), and the
// real dispatch for those onEvent hooks already happens in
// bot/handler/handlerEvents.js's own onEvent() function, which correctly
// looks each name up in KuRuMiV3.commands and calls command.onEvent(...).
// That old code was therefore a no-op on every real run (it explicitly
// skipped string entries) while still doing pointless work on every single
// event. Kept as a harmless no-op below so nothing breaks if anything still
// references this file by name.
module.exports = {
	config: {
		name: "onEvent",
		version: "1.2",
		author: "N1SA9",
		description: "No-op placeholder - real onEvent dispatch lives in bot/handler/handlerEvents.js",
		category: "events"
	},

	onStart: async () => {}
};
