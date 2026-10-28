'use client';
import { useState } from 'react';
import { Check, ShoppingBasket, X } from 'lucide-react';
import { foodById } from '@/data/foods';
import { categoryNames } from '@/lib/defaults';
import type { Plan, PriceMap, PurchaseSpec, ShoppingItem } from '@/lib/types';

const quantity = (n: number, id: string) => id === 'egg' ? `${Math.round(n / 50)}个（${Math.round(n)}g）` : `${Math.round(n)}${foodById[id].category === 'drink' && id !== 'coffee' ? 'ml' : 'g'}`;
export default function ShoppingList({ plan, prices, checked, onCheck, onSave, onReset }: {
  plan: Plan; prices: PriceMap; checked: string[]; onCheck: (ids: string[]) => void;
  onSave: (id: string, price: number, spec: PurchaseSpec) => void; onReset: (id: string) => void;
}) {
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [mode, setMode] = useState<'pack' | 'weight'>('pack');
  const [grams, setGrams] = useState('500'), [price, setPrice] = useState('0'), [label, setLabel] = useState(''), [error, setError] = useState('');
  function edit(item: ShoppingItem) {
    setEditing(item); setMode(item.purchaseMode === 'weight' ? 'weight' : 'pack');
    setGrams(String(item.purchaseGrams)); setPrice(String(item.purchasePrice)); setLabel(item.purchaseLabel); setError('');
  }
  const bought = checked.filter(id => plan.shopping.some(i => i.foodId === id));
  const leftovers = plan.shopping.reduce((s, i) => s + Math.max(0, i.cost - i.consumedCost), 0);
  return <>
    <div className="shopping-layout"><section className="panel shopping-panel">
      <div className="shopping-status"><span>{bought.length} / {plan.shopping.length} 项已购买</span><button className="text-button" onClick={() => onCheck(bought.length === plan.shopping.length ? [] : plan.shopping.map(i => i.foodId))}>{bought.length === plan.shopping.length ? '清空勾选' : '全部勾选'}</button></div>
      {Object.entries(categoryNames).map(([category, name]) => {
        const items = plan.shopping.filter(i => foodById[i.foodId].category === category);
        return items.length > 0 && <div className="shopping-category" key={category}><h3>{name}<span>{items.length} 项</span></h3>{items.map(i => <div className={`shopping-row pack-row ${checked.includes(i.foodId) ? 'checked' : ''}`} key={i.foodId}>
          <label className="shopping-check"><input type="checkbox" checked={checked.includes(i.foodId)} onChange={() => onCheck(checked.includes(i.foodId) ? checked.filter(id => id !== i.foodId) : [...checked, i.foodId])}/><span className="custom-check"><Check size={13}/></span><span><strong>{foodById[i.foodId].name}</strong><small>本周用 {quantity(i.grams, i.foodId)}{i.fixedGrams > 0 ? ' · 含必选' : ''}</small><small className="purchase-line">{i.purchaseMode === 'pantry' ? '家里已有 · 仅计本周用量' : i.purchaseMode === 'pack' ? `买 ${i.packCount} ${i.purchaseLabel} · 共 ${quantity(i.purchasedGrams, i.foodId)}` : `散称购买 ${quantity(i.purchasedGrams, i.foodId)}`}</small>{i.leftoverGrams > 0 && <small>剩余 {quantity(i.leftoverGrams, i.foodId)} · 留到下次使用</small>}</span></label>
          <div className="shopping-price"><button className="price-link" onClick={() => edit(i)}>¥{i.purchasePrice.toFixed(2)} / {i.purchaseLabel}<span>修改规格与价格</span></button>{(prices[i.foodId] !== undefined || plan.preferences.packageSizes?.[i.foodId]) && <button className="reset-price" onClick={() => onReset(i.foodId)}>恢复参考规格</button>}</div><strong className="item-total">¥{i.cost.toFixed(2)}</strong>
        </div>)}</div>;
      })}
    </section><aside className="shopping-aside panel"><span className="icon-tile"><ShoppingBasket size={22}/></span><h3>采购小账本</h3><div className="ledger-row"><span>本次采购预算</span><strong>{plan.preferences.budgetMode==='unlimited'?'不设预算':`¥${plan.preferences.budget.toFixed(2)}`}</strong></div><div className="ledger-total"><span>计入预算的采购</span><strong>¥{plan.cost.toFixed(2)}</strong></div><div className="ledger-row"><span>长期储备补货</span><strong>¥{(plan.reserveCost??0).toFixed(2)}</strong></div><div className="ledger-row"><span>本次结账合计</span><strong>¥{(plan.checkoutCost??plan.cost).toFixed(2)}</strong></div><div className="ledger-row"><span>其中剩余食材价值</span><strong>约 ¥{leftovers.toFixed(2)}</strong></div><p>{plan.preferences.budgetMode==='unlimited'?'按营养目标推荐，费用仅作采购参考':`预算还余 ¥${(plan.preferences.budget-plan.cost).toFixed(2)}`}</p><div className="shopping-explainer"><strong>照着商超包装来买</strong><p>包装食材向上取整买整份；散称按25g取整。米面燕麦等长期储备单独列入结账，但暂不占用本次预算；剩余食材留到下次使用。</p><p>基础油盐酱醋默认家里已有，仅计本周消耗。参考规格和价格非实时行情，可按你常去的商超修改，下一次规划会沿用。</p><p>重量按可食用生重，米面按干重；带骨、带皮食材请按可食部分换算规格。</p></div></aside></div>
    {editing && <div className="modal-overlay" onClick={() => setEditing(null)}><form className="recipe-modal panel purchase-editor" role="dialog" aria-modal="true" aria-label={`修改${foodById[editing.foodId].name}采购规格`} onClick={e => e.stopPropagation()} onSubmit={e => {
      e.preventDefault(); const net = Number(grams), cost = Number(price);
      if (!grams.trim() || !price.trim() || !Number.isFinite(net) || net < 1 || net > 20000 || !Number.isFinite(cost) || cost < 0 || cost > 10000 || !label.trim() || label.trim().length > 50) { setError('请填写有效规格（1–20000g/ml）、单位名称与价格（0–10000元）。'); return; }
      if (editing.foodId === 'egg' && net % 50 !== 0) { setError('鸡蛋请按整数个设置，每个约50g，例如10个填500g。'); return; }
      const normalized = cost / net * foodById[editing.foodId].unitGrams;
      if (normalized > 10000) { setError('折算后的计价单位价格超过10000元，请检查规格。'); return; }
      onSave(editing.foodId, normalized, { mode, grams: net, label: label.trim() }); setEditing(null);
    }}><button className="modal-close icon-button" type="button" aria-label="关闭采购规格" onClick={() => setEditing(null)}><X size={20}/></button><h2>{foodById[editing.foodId].name}采购规格</h2><p>填商超价签上的一份净含量和价格。修改后立即重算采购额；重新生成菜单时也会使用。</p><div className="form-grid"><label className="field"><span>购买方式</span><select aria-label="购买方式" value={mode} onChange={e => setMode(e.target.value as 'pack' | 'weight')}><option value="pack">整份 / 整包购买</option><option value="weight">散称购买</option></select></label><label className="field"><span>每个计价单位净含量（g / ml）</span><input aria-label="采购净含量" type="number" min="1" max="20000" value={grams} onChange={e => setGrams(e.target.value)}/></label><label className="field"><span>计价单位名称</span><input aria-label="采购单位名称" maxLength={50} value={label} onChange={e => setLabel(e.target.value)} placeholder="例如：盒（400g）"/></label><label className="field"><span>每单位价格（元）</span><input aria-label="采购单位价格" type="number" min="0" max="10000" step=".01" value={price} onChange={e => setPrice(e.target.value)}/></label></div>{editing.purchaseMode === 'pantry' && <p className="form-note">这是家里已有的调味料，整瓶价格用于折算本周消耗。</p>}{error && <p className="notice error" role="alert">{error}</p>}<button className="button primary" type="submit">保存规格与价格<Check size={17}/></button></form></div>}
  </>;
}
