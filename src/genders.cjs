const genders = ['woman', 'man', 'nonbinary'];

// The share of each gender among the characters and in the time they speak.
function shares(characters, chosen) {
	const speech = characters.reduce((sum, character) => sum + character.speech, 0);
	const percent = (part, total) => total ? 100 * part / total : 0;
	return [...genders, ''].map(gender => {
		const group = characters.filter(({ name }) => (chosen[name] ?? '') === gender);
		return {
			gender, count: group.length, characters: percent(group.length, characters.length),
			speech: percent(group.reduce((sum, character) => sum + character.speech, 0), speech)
		};
	});
}

module.exports = { genders, shares };
