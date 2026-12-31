const {withMainApplication,withAppBuildGradle,withDangerousMod}=require('expo/config-plugins');
const fs=require('node:fs');const path=require('node:path');
module.exports=function withAgentHubPreview(config){
 config=withMainApplication(config,c=>{
  const s=c.modResults.contents;
  if(!s.includes('AgentHubPreviewPackage()')){
   const anchor=/PackageList\(this\)\.packages\.apply\s*\{/;
   if(!anchor.test(s))throw Error('Could not register isolated preview package safely; inspect generated MainApplication.');
   c.modResults.contents=s.replace(anchor,m=>m+'\n          add(ai.agenthub.app.AgentHubPreviewPackage())');
  }return c;
 });
 config=withAppBuildGradle(config,c=>{
  const s=c.modResults.contents;
  if(!s.includes('androidx.webkit:webkit:')){
   if(!/dependencies\s*\{/.test(s))throw Error('Could not add AndroidX WebKit safely.');
   c.modResults.contents=s.replace(/dependencies\s*\{/,m=>m+'\n    implementation("androidx.webkit:webkit:1.12.1")');
  }return c;
 });
 return withDangerousMod(config,['android',async c=>{
  const folder=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/ai/agenthub/app');
  fs.mkdirSync(folder,{recursive:true});fs.copyFileSync(path.join(__dirname,'native/AgentHubPreviewPackage.java'),path.join(folder,'AgentHubPreviewPackage.java'));
  return c;
 }]);
};

