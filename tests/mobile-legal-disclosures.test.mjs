/** Legal documents are local, complete in both languages, and readable pre-auth. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const source = read('apps/mobile/src/legal/policy.ts').replace(/^export\s+/gm, '');
const ctx = {};
vm.runInNewContext(stripTypeScriptTypes(source, { mode: 'transform' }) + '\nthis.documents=LEGAL_DOCUMENTS; this.parse=getLegalDocument; this.notice=LEGAL_REVIEW_NOTICE;', ctx);
assert.equal(ctx.parse('terms'), 'terms');
assert.equal(ctx.parse('privacy'), 'privacy');
assert.equal(ctx.parse('invalid'), null);
assert.equal(ctx.parse(['terms']), null);
for (const id of ['terms','privacy']) {
  const doc = ctx.documents[id];
  assert.ok(doc.sections.length >= 7);
  for (const local of [doc.title, doc.subtitle, doc.summary, ...doc.sections.flatMap(s => [s.title,s.body]), ...doc.links.map(l=>l.title)]) {
    assert.ok(local.en.trim() && local.ar.trim(), id + ' missing translation');
    assert.match(local.ar, /[\u0600-\u06ff]/u);
  }
  assert.ok(doc.links.every(link => link.url.startsWith('https://')));
}
const terms = ctx.documents.terms.sections.map(s=>s.body.en).join('\n');
const privacy = ctx.documents.privacy.sections.map(s=>s.body.en).join('\n');
assert.match(terms,/general VPS/);
assert.match(terms,/parent or guardian/);
assert.match(terms,/without your explicit permission/);
assert.match(privacy,/configured Agent Hub gateway/);
assert.match(privacy,/not end-to-end encrypted from the relay/);
assert.match(privacy,/Supabase/);
assert.match(privacy,/Railway is not a current default/);
assert.match(privacy,/No one-click full account or cloud-data deletion/);
assert.match(ctx.notice.en,/require approval before public release/);
const layout = read('apps/mobile/app/_layout.tsx');
assert.ok(layout.includes("'/legal/terms','/legal/privacy'"),'signed-out whitelist must allow legal documents');
assert.ok(layout.includes('name="legal/[document]"'));
for (const screen of ['welcome','login','settings']) assert.ok(read('apps/mobile/app/'+screen+'.tsx').includes('<LegalLinks'),screen+' has no legal links');
assert.match(read('apps/mobile/src/components/LegalLinks.tsx'),/pathname: '\/legal\/\[document\]'/);
assert.match(read('apps/mobile/app/legal/[document].tsx'),/setLanguage\(item\)/);
console.log('PASS bilingual policy completeness, draft/data-flow disclosures, public legal routes and navigation');
