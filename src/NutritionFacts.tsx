import type { nutrition } from 'data-platform'
import { roundForDisplay } from './foods/supporting-line.ts'

/** The four nutrition facts as a labelled grid: the one presentation Log Entry and the confirm step share. */
export function NutritionFacts({ facts, label }: { facts: nutrition.Nutrition; label?: string }) {
  const rows = [
    ['Calories', `${roundForDisplay(facts.kcal)} kcal`],
    ['Protein', `${roundForDisplay(facts.proteinG)} g`],
    ['Carbs', `${roundForDisplay(facts.carbsG)} g`],
    ['Fat', `${roundForDisplay(facts.fatG)} g`],
  ] as const
  return (
    <dl class="nutrition-facts" aria-label={label}>
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
