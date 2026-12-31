// Build the exact application terminal HTML for the independent Android WebView test.
// No test routes, credentials or bridges are inserted into the production APK.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2] || '.');
const ts = require(require.resolve('typescript',{paths:[path.join(root,'apps/mobile'),root]}));
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
};
const {buildTerminalHtml} = require(path.join(root,'apps/mobile/src/terminal/terminal-html.ts'));
fs.writeFileSync(process.argv[3], buildTerminalHtml(15));
