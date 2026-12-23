const fs = require('node:fs');
const path = require('node:path');

function artifactPath(filename) {
    const output = path.join(__dirname, 'TestResults');
    fs.mkdirSync(output, { recursive: true });
    return path.join(output, filename);
}

module.exports = { artifactPath };
