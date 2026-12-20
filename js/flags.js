// Feature flags with URL overrides: ?ff=debug,dist2:off,daily:0
// The cut-line features (daily, dist2, stories) each have a flag.
export const DEFAULT_FLAGS = {daily: true, // daily route, emoji share, streak (cut line step 1)
	dist2: true, // "about 2 links away" band, approximate (cut line step 2)
	stories: true, // path stories on results (cut line step 3)
	sameRoom: true, ghosts: true, // recorded human runs from data/ghosts.json in Duel mode, before the Bot
	collapse: true, // sections start collapsed
	debug: false, // debug panel and timing overlay
};

export function parseFlags(search, defaults = DEFAULT_FLAGS) {const flags = { ...defaults };
	const overrides = {};
	const raw = new URLSearchParams(search || '').get('ff');
	if (raw) {for (const part of raw.split(',')) {const [k, v] = part.split(':');
			if (!(k in defaults)) continue;
			const on = v === undefined ? true : !['0', 'off', 'false', 'no'].includes(String(v).toLowerCase());
			flags[k] = on;
			overrides[k] = on;}}
	return { flags, overrides };}

export const { flags: FLAGS, overrides: FLAG_OVERRIDES } =
	typeof location !== 'undefined' ? parseFlags(location.search) : { flags: { ...DEFAULT_FLAGS }, overrides: {} };
