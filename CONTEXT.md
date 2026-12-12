# Nutrition

A PWA for logging what one Member eats against their daily Targets, with every Log Entry pushed to
Google Health. The third app on the data platform
([nadav-alon/data-platform](https://github.com/nadav-alon/data-platform)), sharing the Household with
the home catalogue and recipes. Platform terms (Household, Member, Soft delete, Food, Nutrition, Log
Entry, Targets) are defined in the platform's `CONTEXT.md` and used here unchanged.

## Language

**Nutrition**:
The macros of some amount of food: kcal, protein, carbs and fat. A value other records carry, never
a thing of its own.
_Avoid_: macros (as a noun for the record), nutrients

**Food**:
A dish or product the Household has saved that is not a Recipe ("canteen schnitzel"), with the
Nutrition of one Serving. Edited only in this app.
_Avoid_: meal, item, product

**Item**:
A thing in the Household's catalogue, as the platform defines it; it may carry barcodes. A Food may be linked to the one Item it is made from, at most one live Food per Item; the Food form chooses among the Items no other Food has, and the Food list shows the linked Item.
_Avoid_: using it for a Food

**Barcode**:
The number printed on a product, which an Item may carry. A new Food started from an Item with a barcode is prefilled from what Open Food Facts knows of it: name, serving label and per-Serving Nutrition, left Estimated for the Member to check. A barcode Open Food Facts does not know, or a failed lookup, leaves the form empty.
_Avoid_: EAN, product code

**Serving**:
One portion of a Food, as its serving label describes it ("1 plate"). Log Entries count in
Servings, fractions allowed.
_Avoid_: portion, unit

**Estimated**:
Said of a Food or a Log Entry whose Nutrition is a guess rather than read off a label or source. A Log Entry copies it from its Food (or Quick Entry) when logged and keeps it, even if the Food is corrected later.
_Avoid_: approximate, guessed

**Log Entry**:
One thing the Member ate: when, which Meal Type, how many Servings, and a snapshot of its name and
Nutrition totals, so editing a Food later never rewrites what was logged.
_Avoid_: meal, record, diary entry

**Quick Entry**:
A Log Entry with no saved Food behind it: a name and Nutrition typed once, and optionally a volume per Serving, which makes it a Drink.
_Avoid_: one-off, ad-hoc entry

**Estimate link**:
A `#/log?…` link, carrying a name, place, per-Serving Nutrition and an Estimated flag, that opens the Log screen's Quick Entry form prefilled. Nothing is saved until the Member saves.
_Avoid_: deep link, prefill link

**Recents**:
The distinct things the Member logged lately, Foods and Quick Entries alike, offered for logging again: those eaten under the current Meal Type first, then the most often logged, ties by most recent.
Logging a Quick Entry again makes a new Quick Entry with the same name, Nutrition, volume per Serving and Estimated flag.
_Avoid_: history, favourites

**Meal Type**:
Breakfast, lunch, dinner or snack. Guessed from the local time eaten (before 11:00 breakfast, before
16:00 lunch, until 21:30 dinner, after that snack), always editable.
_Avoid_: meal, category

**Day**:
A local calendar day, midnight to midnight. A Log Entry belongs to the Day its eaten time falls in;
the app shows one Day at a time, today by default, and steps to earlier ones.
_Avoid_: date, diary page

**Targets**:
The Member's daily goals for kcal, protein, carbs and fat, each optional. Private to that Member,
and independent of Google Health's own goals.
_Avoid_: goals, budget, limits

**Water Entry**:
An amount of plain water the Member drank, in ml, at a time. It belongs to the Day its drunk time falls in, is Soft deleted like a Log Entry, and is never part of a meal or of Nutrition.
_Avoid_: water log, glass

**Drink**:
A Log Entry whose Food or Quick Entry has a volume per Serving. Its ml (volume times Servings) counts toward the Day's hydration alongside the Water Entries.
_Avoid_: beverage

**Hydration Target**:
The Member's optional daily goal for water, in ml, set with the other Targets. The Day's hydration, Water Entries plus Drinks, is shown against it.
_Avoid_: water goal

**Water buttons**:
The Glass and Bottle buttons on the Day, each adding a Water Entry of a size in ml. The Member sets the sizes on the Targets screen under a Water buttons heading; they are sizes, not Targets.
