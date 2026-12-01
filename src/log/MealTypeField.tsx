import { nutrition } from 'data-platform'
import { SegmentedButton } from 'household-ui/ui/SegmentedButton.tsx'
import { mealTypeLabel } from './meal-type-label.ts'

const options = nutrition.MEAL_TYPES.map((type) => ({ value: type, label: mealTypeLabel(type) }))

/** The Meal Type choice: one segmented button over the platform's Meal Types. */
export function MealTypeField({ value, onChange }: { value: nutrition.MealType; onChange: (type: nutrition.MealType) => void }) {
  return <SegmentedButton label="Meal type" options={options} value={value} onChange={onChange} fill />
}
