import type { nutrition } from 'data-platform'
import { roundForDisplay } from './foods/supporting-line.ts'

/** The four Nutrition values as a labelled grid. */
export function NutritionGrid({ nutrition: value, label }: { nutrition: nutrition.Nutrition; label?: string }) {
  const rows = [
    ['Calories', `${roundForDisplay(value.kcal)} kcal`],
    ['Protein', `${roundForDisplay(value.proteinG)} g`],
    ['Carbs', `${roundForDisplay(value.carbsG)} g`],
    ['Fat', `${roundForDisplay(value.fatG)} g`],
  ] as const
  return (
    <dl class="nutrition-grid" aria-label={label}>
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
