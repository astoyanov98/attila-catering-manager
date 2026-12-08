import {useMemo, useState} from 'react';
import {eur, itemsTotal, piecePrice, shortCategory, type Item, type Product, type RawItem} from './model';
import {Icon} from './icons';

const n = (v: string) => Number(v.replace(',', '.'));
export const rawFromItems = (items: Item[] | undefined, products: Product[]): RawItem[] =>
  (items ?? []).map((i) => {
    const p = i.product_id ? products.find((x) => x.id === i.product_id) : undefined;
    return {name: i.name, quantity: String(i.quantity), price: i.price === null ? '' : String(i.price), product_id: i.product_id, category: i.category, step: p?.pack_size ?? 1};
  });
export const rawTotal = (items: RawItem[]) =>
  itemsTotal(items.filter((i) => i.name.trim()).map((i) => ({quantity: n(i.quantity) || 0, price: i.price ? n(i.price) || 0 : null})));

/** Articles of a catering: pick from the menu by category, change the count, the price is calculated at once. */
export function ItemsEditor({products, items, setItems}: {products: Product[]; items: RawItem[]; setItems: (v: RawItem[]) => void}) {
  const active = useMemo(() => products.filter((p) => p.active), [products]);
  const categories = useMemo(() => [...new Set(active.map((p) => p.category))], [active]);
  const [picker, setPicker] = useState(items.length === 0 && active.length > 0);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const category = cat || categories[0] || '';
  const search = q.trim().toLocaleLowerCase('bg');
  const list = search ? active.filter((p) => p.name.toLocaleLowerCase('bg').includes(search)) : active.filter((p) => p.category === category);
  const inCart = (p: Product) => items.find((i) => i.product_id === p.id);

  const update = (k: number, patch: Partial<RawItem>) => setItems(items.map((it, j) => (j === k ? {...it, ...patch} : it)));
  const add = (p: Product) => {
    const k = items.findIndex((i) => i.product_id === p.id);
    if (k >= 0) update(k, {quantity: String((n(items[k].quantity) || 0) + p.pack_size)});
    else setItems([...items, {name: p.name, category: p.category, product_id: p.id, quantity: String(p.pack_size), price: String(piecePrice(p)), step: p.pack_size}]);
  };
  const step = (k: number, dir: 1 | -1) => {
    const it = items[k], s = it.step ?? 1, cur = n(it.quantity) || 0;
    // Round to the pack: 50 → 60 / 30 for packs of 30.
    const next = dir > 0 ? Math.floor(cur / s) * s + s : Math.ceil(cur / s) * s - s;
    if (next <= 0) setItems(items.filter((_, j) => j !== k));
    else update(k, {quantity: String(next)});
  };
  const sum = rawTotal(items);

  return <div className="items-edit">
    <div className="items-head"><span>Артикули</span>{sum > 0 && <strong>{eur(sum)}</strong>}</div>
    {items.length > 0 && <ul className="picked">
      {items.map((it, k) => {
        const line = (n(it.quantity) || 0) * (it.price ? n(it.price) || 0 : 0);
        return <li key={k}>
          <div className="pk-top">
            {it.product_id ? <strong>{it.name}</strong> : <input aria-label="Позиция" placeholder="Име на позицията" value={it.name} onChange={(e) => update(k, {name: e.target.value})}/>}
            <button type="button" className="iconbtn ghost small-x" aria-label={'Премахни ' + it.name} onClick={() => setItems(items.filter((_, j) => j !== k))}><Icon name="close" size={14}/></button>
          </div>
          <div className="pk-bottom">
            {it.product_id ? <small>{eur(n(it.price) || 0)} / бр.</small>
              : <label className="inline-price"><input aria-label="Цена за брой" inputMode="decimal" placeholder="0,00" value={it.price} onChange={(e) => update(k, {price: e.target.value})}/><small>€/бр.</small></label>}
            <div className="stepper">
              <button type="button" aria-label="По-малко" onClick={() => step(k, -1)}>−</button>
              <input aria-label="Брой" inputMode="numeric" value={it.quantity} onChange={(e) => update(k, {quantity: e.target.value.replace(/[^\d.,]/g, '')})}/>
              <button type="button" aria-label="Повече" onClick={() => step(k, 1)}>+</button>
            </div>
            <span className="line-total">{line > 0 ? eur(line) : '—'}</span>
          </div>
        </li>;
      })}
    </ul>}

    {picker && active.length > 0 ? <div className="picker">
      <div className="picker-search"><Icon name="search" size={16}/><input placeholder="Търси артикул…" value={q} onChange={(e) => setQ(e.target.value)}/></div>
      {!search && <div className="cat-chips">{categories.map((c) => <button type="button" key={c} className={c === category ? 'active' : ''} onClick={() => setCat(c)}>{shortCategory(c)}</button>)}</div>}
      <ul className="product-list">
        {list.map((p) => { const got = inCart(p); return <li key={p.id}><button type="button" onClick={() => add(p)}>
          <span className="pl-main"><strong>{p.name}</strong><small>{p.pack_size > 1 ? `${p.pack_size} бр. · ${eur(p.pack_price)} · ${eur(piecePrice(p))}/бр.` : eur(p.pack_price)}</small></span>
          <span className={'pl-add' + (got ? ' on' : '')}>{got ? got.quantity : '+'}</span>
        </button></li>; })}
        {list.length === 0 && <li className="muted small pad">Няма такъв артикул.</li>}
      </ul>
      <div className="picker-foot">
        <button type="button" className="link quiet" onClick={() => setItems([...items, {name: '', quantity: '1', price: '', step: 1}])}>+ Друга позиция</button>
        <button type="button" className="outline" onClick={() => { setPicker(false); setQ(''); }}>Готово</button>
      </div>
    </div> : <button type="button" className="add-item" onClick={() => setPicker(true)}>+ Добави артикул</button>}
    {active.length === 0 && <button type="button" className="link quiet" onClick={() => setItems([...items, {name: '', quantity: '1', price: '', step: 1}])}>+ Позиция</button>}
  </div>;
}

/** Read-only list: name, count × piece price, line total and the sum. */
export function ItemList({items, total}: {items: Item[]; total?: number | null}) {
  const sum = itemsTotal(items);
  return <ul className="item-list">
    {items.map((i, k) => <li key={k}>
      <span className="il-name">{i.name}<small>{i.quantity} бр.{i.price !== null ? ' × ' + eur(i.price) : ''}</small></span>
      <span className="il-total">{i.price !== null ? eur(i.quantity * i.price) : ''}</span>
    </li>)}
    {sum > 0 && <li className="il-sum"><span>Артикули</span><strong>{eur(sum)}</strong></li>}
    {total && Math.abs(total - sum) > 0.005 ? <li className="il-sum"><span>{total > sum ? 'Общо с доставка' : 'Общо'}</span><strong>{eur(total)}</strong></li> : null}
  </ul>;
}
