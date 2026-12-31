/**
 * Metro config for the Agent Hub monorepo.
 * The mobile app imports the shared protocol + design-system packages that live
 * outside apps/mobile, so the repo root is added to watchFolders.
 */
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch all files in the monorepo root
config.watchFolders = [workspaceRoot];

// 2. Resolve modules from both the app and the monorepo node_modules
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

module.exports = config;
