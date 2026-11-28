import { describe, expect, it } from 'vitest'
import { nutrition } from 'data-platform'
import type { Fixture } from 'data-platform/local'
import { DEFAULT_SCENARIO, SCENARIO_NAMES, scenarioName, uxScenario, validateFixtures } from './ux-scenarios.ts'

const NOW = new Date(2026, 10, 27, 18, 0)

/** The fixtures a scenario writes, once `seedFixtures` has checked each against the platform's schemas. */
async function seeded(name: (typeof SCENARIO_NAMES)[number]): Promise<readonly Fixture[]> {
  const { fixtures } = uxScenario(scenarioName(name), NOW)
  await validateFixtures(fixtures)
  return fixtures
}

const inCollection = (fixtures: readonly Fixture[], prefix: string) => fixtures.filter((f) => f.collection.startsWith(prefix))
const day = (d: Date) => d.toDateString()

describe('scenarioName', () => {
  it('defaults to owner-with-items', () => {
    expect(DEFAULT_SCENARIO).toBe('owner-with-items')
  })

  it('refuses an unknown scenario, naming the known ones', () => {
    expect(() => scenarioName('nope')).toThrow(/"nope".*owner-with-items, new-member, sync-queued, sync-clear/)
  })
})

describe('owner-with-items', () => {
  it('passes the platform schemas', async () => {
    await expect(seeded('owner-with-items')).resolves.not.toHaveLength(0)
  })

  it('has a Member with Targets set', async () => {
    const fixtures = await seeded('owner-with-items')
    const { users } = uxScenario(scenarioName('owner-with-items'), NOW)
    expect(fixtures.find((f) => f.collection === 'members' && f.id === users[0]!.uid)).toBeDefined()
    expect(fixtures.find((f) => f.collection === nutrition.NUTRITION_TARGETS_COLLECTION && f.id === users[0]!.uid)).toBeDefined()
  })

  it('has several Foods', async () => {
    expect(inCollection(await seeded('owner-with-items'), nutrition.FOODS_COLLECTION).length).toBeGreaterThan(1)
  })

  it('logs on today and an earlier Day, across more than one Meal Type, with an estimated Quick Entry', async () => {
    const entries = inCollection(await seeded('owner-with-items'), nutrition.NUTRITION_LOGS_COLLECTION).map((f) => f.data as nutrition.LogEntry)
    const days = new Set(entries.map((e) => day(e.eatenAt as Date)))
    expect(days.has(day(NOW))).toBe(true)
    expect(days.size).toBeGreaterThan(1)
    expect(new Set(entries.map((e) => e.mealType)).size).toBeGreaterThan(1)
    expect(entries.some((e) => e.source.kind === 'quick' && e.estimated === true)).toBe(true)
  })
})

describe('new-member', () => {
  it('has a Member and nothing else of the Member’s', async () => {
    const fixtures = await seeded('new-member')
    const { users } = uxScenario(scenarioName('new-member'), NOW)
    expect(users).toHaveLength(1)
    expect(fixtures.find((f) => f.collection === 'members' && f.id === users[0]!.uid)).toBeDefined()
    expect(fixtures.filter((f) => ['meta', 'members'].includes(f.collection))).toHaveLength(fixtures.length)
  })
})

describe('sync-queued', () => {
  it('passes the platform schemas, with the switch on and entries not yet in Google Health', async () => {
    const fixtures = await seeded('sync-queued')
    expect(fixtures.find((f) => f.collection === nutrition.NUTRITION_SETTINGS_COLLECTION)?.data).toEqual({ googleHealthSync: true })
    const entries = inCollection(fixtures, nutrition.NUTRITION_LOGS_COLLECTION).map((f) => f.data as nutrition.LogEntry)
    expect(entries.length).toBeGreaterThan(1)
    expect(entries.every((e) => e.googleHealthId === undefined)).toBe(true)
  })
})

describe('sync-clear', () => {
  it('passes the platform schemas, with the switch on and every entry already in Google Health', async () => {
    const fixtures = await seeded('sync-clear')
    expect(fixtures.find((f) => f.collection === nutrition.NUTRITION_SETTINGS_COLLECTION)?.data).toEqual({ googleHealthSync: true })
    const entries = inCollection(fixtures, nutrition.NUTRITION_LOGS_COLLECTION).map((f) => f.data as nutrition.LogEntry)
    expect(entries.every((e) => e.googleHealthId !== undefined)).toBe(true)
  })
})
