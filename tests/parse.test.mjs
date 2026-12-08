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

const {parseOrder,priceItems,findItems}=await import('../.test-build/parse.mjs');
const products=JSON.parse(readFileSync('tests/menu.fixture.json','utf8')).map((r,i)=>({id:'p'+i,category:r.category,name:r.name,pack_size:Number((r.pack.match(/\d+/)??['1'])[0]),pack_price:Number(r.price)}));
const bg=`КЕТЪРИНГ ПОРЪЧКА CAT-10.12.2026-19.30-EG

Зала: Elysium Garden
Дата и час: 2026-12-10 19:30
Име: Дона Стефанова
Телефон: +359898367330
Имейл: Dona@example.com

АРТИКУЛ | БРОЙ | ЦЕНА ЗА БРОЙ | ОБЩО
Хапки с пушена сьомга | 60 | 1.30 € | 78.00 €
Хапки с прошуто крудо | 60 | 1.25 € | 75.00 €
Тарталети със сьомга | 50 | 1.40 € | 70.00 €
Тарталети с прошуто | 80 | 1.40 € | 112.00 €
Тарталети със синьо сирене | 60 | 1.40 € | 84.00 €
Кюфтенца и чери домат | 60 | 1.20 € | 72.00 €
Мини бургер | 70 | 2.60 € | 182.00 €
Мини бургер – вегетариански | 40 | 2.50 € | 100.00 €
Мини кроасан | 50 | 2.30 € | 115.00 €
Мини кроасан – вегетариански | 50 | 2.20 € | 110.00 €

АРТИКУЛИ: 998.00 €
ДОСТАВКА: Безплатна
ОБЩА ЦЕНА: 998.00 €

Бележки: Fortrea

Заявка за потвърждение. Не е извършено онлайн плащане.

Начин на плащане: Банков превод (след издаване на фактура)`;
test('venue order email (Bulgarian): fields, items mapped to the menu',()=>{
  const o=parseOrder(bg);
  assert.equal(o.code,'CAT-10.12.2026-19.30-EG');assert.equal(o.name,'Дона Стефанова');assert.equal(o.email,'dona@example.com');
  assert.equal(o.date,'2026-12-10');assert.equal(o.time,'19:30');assert.equal(o.venue,'Elysium Garden');assert.equal(o.total,998);assert.equal(o.notes,'Fortrea');
  assert.match(o.payment,/Банков превод/);
  const items=priceItems(o.items,products);
  assert.deepEqual(items.map(i=>i.name),['Премиум хапки с пушена сьомга','Премиум хапки с прошуто крудо','Тарталети със сьомга','Тарталети с прошуто','Тарталети със синьо сирене','Шишчета с коктейлни кюфтенца и чери домат','Мини бургер','Мини вегетариански бургер','Мини кроасан','Мини вегетариански кроасан']);
  assert.equal(items.reduce((s,i)=>s+i.quantity*i.price,0),998);
});
test('venue order email (English): items mapped to Bulgarian menu names',()=>{
  const o=parseOrder(`CATERING ORDER REQUEST CAT-26.12.2026-14.00-LR

Venue: Living Room
Date and time: 2026-12-26 14:00
Name: Ирена Шопова
Phone: +4917657972859
Email: irena@example.com

ITEM | QUANTITY | UNIT PRICE | TOTAL
Smoked salmon canapés | 20 | €1.30 | €26.00
Prosciutto crudo canapés | 20 | €1.25 | €25.00
Mini croissant | 20 | €2.30 | €46.00
Homemade banitsa | 20 | €1.00 | €20.00
Serving platters (elliptical, oval, square, rectangular) | 4 | €2.50 | €10.00
Mini croissant – vegetarian | 10 | €2.20 | €22.00

ITEMS SUBTOTAL: €149.00
DELIVERY: €10.00
TOTAL: €159.00

Notes:

Request awaiting confirmation. No online payment has been made.

Payment method: Cash (at the venue)`);
  assert.equal(o.total,159);assert.equal(o.notes,'');assert.equal(o.date,'2026-12-26');assert.equal(o.time,'14:00');assert.equal(o.payment,'Cash (at the venue)');
  assert.deepEqual(priceItems(o.items,products).map(i=>i.name),['Премиум хапки с пушена сьомга','Премиум хапки с прошуто крудо','Мини кроасан','Мини домашна баница с масло и сирене','Плата елипсовидни, овални, квадратни, правоъгълни','Мини вегетариански кроасан']);
});
test('free-form email lists take menu prices',()=>{
  const items=findItems('Здравейте,\nискаме:\n60 бр. хапки със сьомга\nМини бургер - 20 бр.\nпица маргарита x 2\nблагодаря, ще сме 40 души',products);
  assert.deepEqual(items.map(i=>[i.name,i.quantity,i.price]),[['Премиум хапки с пушена сьомга',60,1.3],['Мини бургер',20,2.6],['Пица Маргарита',2,16]]);
});
