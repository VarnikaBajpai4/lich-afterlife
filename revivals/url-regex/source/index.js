'use strict';
const ipRegex = require('ip-regex');
const tlds = require('tlds');

module.exports = options => {
	options = {
		strict: true,
		...options
	};

	const protocol = `(?:(?:[a-z]+:)?//)${options.strict ? '' : '?'}`;
	// `\S+@` matches the same text as the old `\S+(?::\S*)?@`. The old form let the engine split the
	// text at every colon and scan to the end again, which made "a:a:a:...@" slow.
	const auth = '(?:\\S+@)?';
	const ip = ipRegex.v4().source;
	const host = '(?:[a-z\\u00a1-\\uffff0-9]+(?:[-_]+[a-z\\u00a1-\\uffff0-9]+)*)';
	// The same labels as before (a letter or digit at each end, hyphens between), written so the
	// engine has one way to split them.
	const domain = '(?:\\.[a-z\\u00a1-\\uffff0-9]+(?:-+[a-z\\u00a1-\\uffff0-9]+)*)*';
	const tld = `(?:\\.${options.strict ? '(?:[a-z\\u00a1-\\uffff]{2,})' : `(?:${tlds.sort((a, b) => b.length - a.length).join('|')})`})\\.?`;
	const port = '(?::\\d{2,5})?';
	const path = '(?:[/?#][^\\s"]*)?';
	// A match never starts inside a run of host characters, so the engine tries one start per word
	// instead of one per character.
	const start = '(?<![a-z\\u00a1-\\uffff0-9])';
	// Without strict, the protocol may be empty, so a match that starts where a run of non-space
	// characters starts has already tried every user:password@ part in that run. A later start in
	// the same run would only scan to the same @ again, so it skips that part, and the time stays
	// linear in the input length.
	const lead = options.strict ?
		`${start}(?:${protocol}|www\\.)${auth}` :
		`(?:(?<!\\S)(?:${protocol}|www\\.)${auth}|${start}(?:${protocol}|www\\.))`;
	const regex = `${lead}(?:localhost|${ip}|${host}${domain}${tld})${port}${path}`;

	return options.exact ? new RegExp(`(?:^${regex}$)`, 'i') : new RegExp(regex, 'ig');
};
