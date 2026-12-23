// The address of one of the app's pages, written the way Chromium writes it.
// On Windows it always shows the drive in capitals, even if the app was started from c:\.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
module.exports = name => pathToFileURL(path.join(__dirname, name)).href.replace(/^file:\/\/\/[a-z]:/, start => 'file:///' + start.at(-2).toUpperCase() + ':');
