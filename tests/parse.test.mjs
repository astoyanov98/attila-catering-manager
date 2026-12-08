import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import ts from 'typescript';
mkdirSync('.test-build',{recursive:true});
writeFileSync('.test-build/parse.mjs',ts.transpileModule(readFileSync('supabase/functions/inbound-email/parse.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText);
const {parseRequest}=await import('../.test-build/parse.mjs');
const today='2026-12-08';
test('numeric date, time with ч, guests, phone',()=>{
  assert.deepEqual(parseRequest('Здравейте, искаме кетъринг на 18.12 от 19:15ч за 35 души. Тел: 0888 123 456',today),{date:'2026-12-18',time:'19:15',guests:35,phone:'0888 123 456'});
});
test('date without year in the past goes to next year; named month',()=>{
  assert.equal(parseRequest('за 05.01',today).date,'2027-01-05');
  assert.equal(parseRequest('на 20 декември за 50 гости',today).date,'2026-12-20');
  assert.equal(parseRequest('на 3 март 2027',today).date,'2027-03-03');
});
test('a time like 18.30ч is not taken as a date',()=>{
  const p=parseRequest('Събитието е в 18.30ч на 14.02',today);assert.equal(p.date,'2027-02-14');assert.equal(p.time,'18:30');
});
test('nothing found stays empty',()=>{
  assert.deepEqual(parseRequest('Здравейте, колко струва кетъринг?',today),{date:null,time:null,guests:null,phone:''});
});
test('+359 phone and hours without minutes',()=>{
  const p=parseRequest('Обадете се на +359 87 688 8129, започваме в 19 часа',today);assert.equal(p.phone,'+359 87 688 8129');assert.equal(p.time,'19:00');
});
const {isCateringRequest}=await import('../.test-build/parse.mjs');
test('only catering requests become requests',()=>{
  const m=(from,subject,text,headers=[])=>isCateringRequest({from,subject,text,headers},today);
  assert.equal(m('ivan@gmail.com','Запитване','Здравейте, искаме кетъринг за 40 души'),true);
  assert.equal(m('ivan@gmail.com','Здравейте','На 20.12 от 19:00 сме 30'),true);
  assert.equal(m('reservations@elysium.example','Order','12.12'),true);
  assert.equal(m('noreply@bank.bg','Извлечение','Вашето извлечение е готово'),false);
  assert.equal(m('shop@store.bg','Промоции','Купете сега',[{Name:'List-Unsubscribe',Value:'<mailto:x>'}]),false);
  assert.equal(m('billing@hosting.bg','Фактура 123','Фактура за декември'),false);
  assert.equal(m('friend@gmail.com','Здрасти','Как си?'),false);
});
