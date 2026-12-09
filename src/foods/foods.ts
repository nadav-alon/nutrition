import type { core, nutrition } from 'data-platform'
import type { OnRefused, Unsubscribe } from '../refusals.ts'

/** What a Food is made of when it is added: its name, where it is eaten or bought, the label of one Serving, and that Serving's Nutrition. */
export interface FoodFields {
  name: string
  place?: string
  servingLabel?: string
  perServing: nutrition.Nutrition
  /** The volume of one Serving when the Food is a Drink; absent means it adds nothing to hydration. */
  mlPerServing?: nutrition.Milliliters
  /** Whether the Nutrition is a guess rather than read off a label or source. */
  estimated: boolean
  /** The Catalogue Item this Food is made from; at most one live Food links to a given Item. */
  itemId?: core.ItemId
}

/** Changes to a Food: what is given replaces what was there, and `null` clears the place, serving label, volume per Serving or Item link. */
export interface FoodChanges {
  name?: string
  place?: string | null
  servingLabel?: string | null
  perServing?: nutrition.Nutrition
  mlPerServing?: nutrition.Milliliters | null
  estimated?: boolean
  itemId?: core.ItemId | null
}

/** A live Item of the Household's catalogue, which a Food can be linked to. */
export interface FoodItem {
  id: core.ItemId
  name: string
}

/** A live Food as the Household sees it. */
export interface SavedFood extends FoodFields {
  id: nutrition.FoodId
}

/**
 * The Household's Foods. A Food is soft-deleted rather than removed; a soft-deleted Food is never
 * listed, and the Log Entries that point at it keep their snapshot.
 */
export interface Foods {
  /**
   * Calls `listener` with every live Food, ordered by name, and again after each change. The first
   * call is the current list, so an empty list means the Household has no Foods. A listening failure is
   * passed to `onError`, after which no more lists arrive. Returns how to stop.
   */
  watch(listener: (foods: readonly SavedFood[]) => void, onError?: (error: Error) => void): () => void
  /**
   * Calls `listener` with every live Item of the catalogue, ordered by name, and again after each change; the first
   * call is the current list. Which of them already have a Food is for the caller to work out from `watch`.
   * A listening failure is passed to `onError`, after which no more lists arrive. Returns how to stop.
   */
  watchItems(listener: (items: readonly FoodItem[]) => void, onError?: (error: Error) => void): () => void
  /**
   * Calls `onRefused` each time the server later refuses an `add`, `edit`, `softDelete` or `restore` that had
   * already resolved on the local write, which rolls the Food back out of the list. Refusals from
   * before the subscription are not replayed.
   */
  watchRefusals(onRefused: OnRefused): Unsubscribe
  /** Saves a new Food and returns its id. */
  add(fields: FoodFields): Promise<nutrition.FoodId>
  /** Applies `changes` to a Food. Rejects when there is no such live Food. */
  edit(id: nutrition.FoodId, changes: FoodChanges): Promise<void>
  /** Soft-deletes a Food. Log Entries that point at it are untouched. Rejects when there is no such live Food. */
  softDelete(id: nutrition.FoodId): Promise<void>
  /** Brings a soft-deleted Food back into the list. Restoring a live Food is a no-op. Rejects when there is no such Food. */
  restore(id: nutrition.FoodId): Promise<void>
}

/** The order `Foods.watch` lists in. */
export function byName(a: SavedFood, b: SavedFood): number {
  return a.name.localeCompare(b.name)
}

/** The order `Foods.watchItems` lists in. */
export function byItemName(a: FoodItem, b: FoodItem): number {
  return a.name.localeCompare(b.name)
}

/** The Food among `foods` with the same name and place as `fields`, ignoring case and surrounding space; undefined when there is none. */
export function findSameFood(foods: readonly SavedFood[], fields: Pick<FoodFields, 'name' | 'place'>): SavedFood | undefined {
  const key = (name: string, place: string | undefined) => `${name.trim().toLowerCase()}\n${(place ?? '').trim().toLowerCase()}`
  const wanted = key(fields.name, fields.place)
  return foods.find((food) => key(food.name, food.place) === wanted)
}
