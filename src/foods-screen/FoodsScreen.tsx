import { nutrition } from 'data-platform'
import { useEffect, useState } from 'preact/hooks'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SearchBar } from 'household-ui/ui/SearchBar.tsx'
import Add from '~icons/material-symbols/add'
import { StatusScreen } from '../StatusScreen.tsx'
import { errorMessage } from '../error-message.ts'
import type { FoodItem, Foods, SavedFood } from '../foods/foods.ts'
import { estimatedMark } from '../foods/EstimatedMark.tsx'
import { matches } from '../foods/matches.ts'
import { supportingLine } from '../foods/supporting-line.ts'
import { FoodForm } from './FoodForm.tsx'

export interface FoodsScreenProps {
  foods: Foods
  /** The open form: `'new'` to add a Food, a Food's id to edit it, none for the list. */
  form?: 'new' | nutrition.FoodId
  /** Called when the Member opens the form to add a Food, or to edit the one with this id. */
  onOpenForm: (form: 'new' | nutrition.FoodId) => void
  /** Called when the form is done: after a save or delete, or when the Member backs out of it. */
  onCloseForm: () => void
}

/** `line` with the name of the Item `food` is linked to; a link to an Item that is not live is ignored. */
function withItem(line: string, { itemId }: SavedFood, items: readonly FoodItem[]): string {
  const item = items.find((candidate) => candidate.id === itemId)
  return item === undefined ? line : `${line} · ${item.name}`
}

/** The Household's Foods: listed by name with place and per-Serving kcal and protein, Estimated ones marked. */
export function FoodsScreen({ foods, form, onOpenForm, onCloseForm }: FoodsScreenProps) {
  const [list, setList] = useState<readonly SavedFood[] | null>(null)
  const [items, setItems] = useState<readonly FoodItem[] | null>(null)
  const [query, setQuery] = useState('')
  const [listError, setListError] = useState<string | null>(null)

  useEffect(() => {
    return foods.watch(setList, (error) => setListError(errorMessage(error, 'Could not load Foods.')))
  }, [foods])

  useEffect(() => {
    return foods.watchItems(setItems, (error) => setListError(errorMessage(error, 'Could not load Items.')))
  }, [foods])

  // The list is a navigation destination and has no Back; the form, opened from it, does.
  const leave = form === undefined ? undefined : onCloseForm
  /** The Items `food` may be linked to: those no other Food has. */
  const itemsFor = (food: SavedFood | undefined) => {
    const taken = new Set(list?.filter((other) => other.id !== food?.id).map((other) => other.itemId))
    return (items ?? []).filter((item) => !taken.has(item.id))
  }
  if (listError !== null) return <StatusScreen onBack={leave} alert>{listError}</StatusScreen>
  if (list === null || items === null) return <StatusScreen onBack={leave} />
  if (form === 'new') return <FoodForm key="new" foods={foods} items={itemsFor(undefined)} onDone={onCloseForm} />
  if (form !== undefined) {
    const food = list.find((candidate) => candidate.id === form)
    if (food === undefined) {
      return (
        <StatusScreen onBack={onCloseForm}>
          <p>That Food is no longer there.</p>
        </StatusScreen>
      )
    }
    return <FoodForm key={food.id} foods={foods} food={food} items={itemsFor(food)} onDone={onCloseForm} />
  }
  const shown = list.filter((food) => matches(food, query))
  return (
    <main class="screen foods">
      <SearchBar label="Search foods" value={query} onChange={setQuery} />
      {list.length === 0 ? (
        <p>No Foods yet.</p>
      ) : shown.length === 0 ? (
        <p>No Foods match.</p>
      ) : (
        <ul class="food-list">
          {shown.map((food) => (
            <ListRow
              key={food.id}
              headline={food.name}
              supporting={withItem(supportingLine(food), food, items)}
              onActivate={() => onOpenForm(food.id)}
              trailing={estimatedMark(food.estimated)}
            />
          ))}
        </ul>
      )}
      <Fab extended symbol={Add} label="Add food" onClick={() => onOpenForm('new')} />
    </main>
  )
}
