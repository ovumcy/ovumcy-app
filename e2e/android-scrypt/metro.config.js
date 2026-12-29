const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

// The sources, the vectors and node_modules are those of the repository.
const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, "../..")];

module.exports = config;
