import type { Plan } from '@/lib/types';
import { mealNames } from '@/lib/defaults';
export default function MealBudgetPanel({plan}:{plan:Plan}) {
  if (!plan.mealBudget) return null;
  const items=(['breakfast','lunch','dinner'] as const).filter(type=>plan.preferences.meals.includes(type));
  return <section className="panel meal-budget-panel"><div className="section-title"><div><h2>钱花在哪一餐？</h2><p>{plan.preferences.budgetMode==='unlimited'?'按营养目标搭配，不限制采购金额。':'普通早餐以约20%预算为目标，优先留钱给午餐。'}同一食材的采购费按餐次用量分摊。</p></div></div><div className="meal-cost-bar">{items.map(type=><span key={type} className={type} style={{width:`${plan.cost?plan.mealBudget![type]/plan.cost*100:0}%`}}/>)}</div><div className="meal-cost-grid">{items.map(type=><div key={type}><span className={`meal-cost-dot ${type}`}/><span>{mealNames[type]}</span><strong>¥{plan.mealBudget![type].toFixed(2)}</strong><small>{plan.cost?Math.round(plan.mealBudget![type]/plan.cost*100):0}%</small></div>)}</div>{plan.mealBudget.fixedBreakfast>0&&<p className="form-note">早餐中含必选食物约 ¥{plan.mealBudget.fixedBreakfast.toFixed(2)}，这些固定开销单独保留。</p>}</section>;
}
