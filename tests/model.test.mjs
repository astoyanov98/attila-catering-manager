import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import ts from 'typescript';
mkdirSync('.test-build',{recursive:true});
writeFileSync('.test-build/model.mjs',ts.transpileModule(readFileSync('src/model.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText);
const M=await import('../.test-build/model.mjs');
const base={id:'a',client_name:'Сватба Иванови',client_phone:'',event_date:'2027-03-10',event_time:'18:00',event_time_to:null,items:[],payment_method:'',address:'',guests:80,price_per_guest:25,total_price:2000,deposit:500,deposit_paid_on:null,balance_paid_on:null,cost:900,menu:'',notes:'',status:'planned'};

test('colours follow the Cleaning Ideas meaning',()=>{
  assert.equal(M.presentation(base,'2027-03-01').tone,'blue');
  assert.equal(M.presentation(base,'2027-03-11').tone,'orange');
  assert.equal(M.presentation({...base,status:'done'},'2027-03-11').tone,'red');
  assert.equal(M.presentation({...base,status:'done',deposit_paid_on:'2027-02-01',balance_paid_on:'2027-03-10'},'2027-03-11').tone,'green');
  assert.equal(M.presentation({...base,status:'cancelled'},'2027-03-11').tone,'gray');
});

test('received and outstanding money',()=>{
  assert.equal(M.received(base),0);
  assert.equal(M.received({...base,deposit_paid_on:'2027-02-01'}),500);
  assert.equal(M.outstanding({...base,deposit_paid_on:'2027-02-01'}),1500);
  assert.equal(M.outstanding({...base,balance_paid_on:'2027-03-10'}),0);
});

test('month profit uses event revenue, catering cost and other expenses; cancelled ignored',()=>{
  const list=[base,{...base,id:'b',status:'cancelled',total_price:9999},{...base,id:'c',event_date:'2027-04-01'}];
  const t=M.monthTotals(list,[{id:'e',spent_on:'2027-03-05',category:'Гориво',title:'Бус',amount:100,catering_id:null}],'2027-03');
  assert.deepEqual([t.revenue,t.costs,t.profit,t.count],[2000,1000,1000,1]);
});

test('upcoming lists only planned caterings in the window, sorted',()=>{
  const list=[{...base,id:'x',event_date:'2027-03-04'},{...base,id:'y',event_date:'2027-03-02'},{...base,id:'z',event_date:'2027-03-20'},{...base,id:'d',event_date:'2027-03-03',status:'done'}];
  assert.deepEqual(M.upcoming(list,'2027-03-01',3).map(c=>c.id),['y','x']);
});

test('form: total from guests x price, validation in Bulgarian',()=>{
  const f={client_name:' Фирма ',client_phone:'',event_date:'2027-05-01',event_time:'',address:'',guests:'40',price_per_guest:'22,5',total_price:'',deposit:'200',deposit_paid_on:'',balance_paid_on:'',cost:'',menu:'',notes:'',status:'planned'};
  const r=M.cateringFromForm(f);assert.equal(r.total_price,900);assert.equal(r.client_name,'Фирма');
  assert.throws(()=>M.cateringFromForm({...f,deposit:'5000'}),/Капарото/);
  assert.throws(()=>M.cateringFromForm({...f,client_name:''}),/клиент/);
});

test('calendar grid starts on Monday',()=>{
  const g=M.monthGrid(2026,11);assert.equal(g.length%7,0);assert.equal(g[1],'2026-12-01');
  assert.equal(M.sofiaToday(new Date('2026-12-08T22:30:00Z')),'2026-12-09');
});

test('catering contents: item total becomes the price when none is given; time range',()=>{
  const f={client_name:'Елизиум',client_phone:'',event_date:'2026-12-10',event_time:'19:00',event_time_to:'19:30',address:'',guests:'',price_per_guest:'',total_price:'',deposit:'',deposit_paid_on:'',balance_paid_on:'',cost:'',menu:'',notes:'',status:'planned',payment_method:'bank'};
  const r=M.cateringFromForm(f,[{name:'Мини сандвичи',quantity:'60',price:'1,5'},{name:' ',quantity:'',price:''},{name:'Плато',quantity:'',price:'45'}]);
  assert.equal(r.items.length,2);assert.equal(r.items[1].quantity,1);assert.equal(r.total_price,135);assert.equal(r.payment_method,'bank');
  assert.equal(M.timeRange(r),'19:00–19:30');
  assert.throws(()=>M.cateringFromForm(f,[{name:'X',quantity:'-1',price:''}]),/количеството/);
});
