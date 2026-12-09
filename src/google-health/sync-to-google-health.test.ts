import { describe, expect, it } from 'vitest'
import { nutrition } from 'data-platform'
import { servings } from '../log/servings.ts'
import { fakeLogStore } from '../log/fake-log-store.ts'
import { entryOf, schnitzel } from '../log/log-store.contract.ts'
import { fakeWaterLog } from '../water/fake-water-log.ts'
import { fakeGoogleHealth } from './fake-google-health.ts'
import { HealthRequestError } from './google-health.ts'
import type { DataPointName } from './google-health.ts'
import { syncToGoogleHealth } from './sync-to-google-health.ts'

const at = (hour: number) => new Date(`2026-11-27T${hour}:00:00Z`)

describe('syncToGoogleHealth', () => {
  it('pushes a new entry and records its data point', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth({ connected: true })
    await logStore.create(schnitzel)
    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created).toHaveLength(1)
    expect(await logStore.unsynced()).toEqual([])
  })

  it('replaces the data point of an edited entry', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth({ connected: true })
    const id = await logStore.create(schnitzel)
    await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)
    await logStore.update(await entryOf(logStore, id), { mealType: 'dinner' })
    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created.map((point) => point.entry.mealType)).toEqual(['dinner'])
    expect(await logStore.unsynced()).toEqual([])
  })

  it('retries a replace whose create failed without removing the old data point again', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth({ connected: true })
    const id = await logStore.create(schnitzel)
    await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)
    await logStore.update(await entryOf(logStore, id), { mealType: 'dinner' })
    const error = new HealthRequestError(503, 'Unavailable')
    const removed: DataPointName[] = []
    // Like Google Health, rejects a name that is already gone.
    const strict = {
      ...health,
      remove: async (names: readonly DataPointName[]) => {
        for (const name of names) {
          if (removed.includes(name)) throw new HealthRequestError(404, 'Not found')
          removed.push(name)
        }
        await health.remove(names)
      },
    }
    const failingCreate = { ...strict, create: async () => Promise.reject(error) }
    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, failingCreate)).toEqual({
      status: 'failed',
      pushed: 0,
      queued: 1,
      error,
    })
    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, strict)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created.map((point) => point.entry.mealType)).toEqual(['dinner'])
    expect(await logStore.unsynced()).toEqual([])
  })

  it('removes the data point of a deleted entry', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth({ connected: true })
    const id = await logStore.create(schnitzel)
    await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)
    await logStore.softDelete(id)
    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created).toEqual([])
    expect(await logStore.unsynced()).toEqual([])
  })

  it('does nothing when not connected, and reports what is queued', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth()
    await logStore.create(schnitzel)
    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'not-connected', queued: 1 })
    expect(health.created).toEqual([])
    expect(await logStore.unsynced()).toHaveLength(1)
  })

  it('stops at the first failure, reporting the typed error, and the next run picks up where it stopped', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth({ connected: true })
    await logStore.create({ ...schnitzel, eatenAt: at(10) })
    await logStore.create({ ...schnitzel, eatenAt: at(11) })
    await logStore.create({ ...schnitzel, eatenAt: at(12) })
    const error = new HealthRequestError(429, 'Quota exceeded')
    // Lets the first create through, then queues a failure for the second.
    const failingSecond = {
      ...health,
      create: async (entry: Parameters<typeof health.create>[0]) => {
        const name = await health.create(entry)
        health.fail(error)
        return name
      },
    }

    const stopped = await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, failingSecond)
    expect(stopped).toEqual({ status: 'failed', pushed: 1, queued: 2, error })
    expect(health.created).toHaveLength(1)
    expect((await logStore.unsynced()).map(({ work, entry }) => [work, entry.eatenAt])).toEqual([
      ['create', at(11)],
      ['create', at(12)],
    ])

    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'synced', pushed: 2, queued: 0 })
    expect(health.created).toHaveLength(3)
  })

  it('keeps an entry queued when removing its data point fails, and retries it on the next run', async () => {
    const logStore = fakeLogStore()
    const health = fakeGoogleHealth({ connected: true })
    const id = await logStore.create(schnitzel)
    await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)
    await logStore.softDelete(id)
    const error = new HealthRequestError(500, 'Boom')
    health.fail(error)

    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'failed', pushed: 0, queued: 1, error })
    expect(health.created).toHaveLength(1)
    expect((await logStore.unsynced()).map(({ work }) => work)).toEqual(['remove'])

    expect(await syncToGoogleHealth({ log: logStore, water: fakeWaterLog() }, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created).toEqual([])
  })
})

describe('syncToGoogleHealth hydration', () => {
  const juice = { ...schnitzel, name: 'Juice', mlPerServing: nutrition.milliliters(250), servings: servings(2) }
  const glass = { drankAt: at(9), amountMl: nutrition.milliliters(200) }

  it('pushes a water entry as one hydration data point, and its deletion removes it', async () => {
    const stores = { log: fakeLogStore(), water: fakeWaterLog() }
    const health = fakeGoogleHealth({ connected: true })
    const id = await stores.water.create(glass)
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.hydrated.map(({ point }) => point)).toEqual([glass])
    expect(health.created).toEqual([])
    await stores.water.softDelete(id)
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.hydrated).toEqual([])
    expect(await stores.water.unsynced()).toEqual([])
  })

  it('pushes a drink as its nutrition data point and a hydration data point of its volume times servings', async () => {
    const stores = { log: fakeLogStore(), water: fakeWaterLog() }
    const health = fakeGoogleHealth({ connected: true })
    await stores.log.create(juice)
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'synced', pushed: 2, queued: 0 })
    expect(health.created.map(({ entry }) => entry.name)).toEqual(['Juice'])
    expect(health.hydrated.map(({ point }) => [point.amountMl, point.drankAt])).toEqual([[500, juice.eatenAt]])
  })

  it('rounds a drink\'s fractional volume to whole ml', async () => {
    const stores = { log: fakeLogStore(), water: fakeWaterLog() }
    const health = fakeGoogleHealth({ connected: true })
    await stores.log.create({ ...juice, mlPerServing: nutrition.milliliters(333), servings: servings(0.5) })
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'synced', pushed: 2, queued: 0 })
    expect(health.hydrated.map(({ point }) => point.amountMl)).toEqual([167])
  })

  it('pushes no hydration for a Log Entry that is not a drink', async () => {
    const stores = { log: fakeLogStore(), water: fakeWaterLog() }
    const health = fakeGoogleHealth({ connected: true })
    await stores.log.create(schnitzel)
    await syncToGoogleHealth(stores, health)
    expect(health.hydrated).toEqual([])
  })

  it('replaces both data points of an edited drink, and removes both when it is deleted', async () => {
    const stores = { log: fakeLogStore(), water: fakeWaterLog() }
    const health = fakeGoogleHealth({ connected: true })
    const id = await stores.log.create(juice)
    await syncToGoogleHealth(stores, health)
    await stores.log.update(await entryOf(stores.log, id), { servings: servings(3) })
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'synced', pushed: 2, queued: 0 })
    expect(health.hydrated.map(({ point }) => point.amountMl)).toEqual([750])
    expect(health.created).toHaveLength(1)
    await stores.log.softDelete(id)
    await syncToGoogleHealth(stores, health)
    expect(health.hydrated).toEqual([])
    expect(health.created).toEqual([])
  })

  it('retries unsynced hydration on the next run, counting it in the queue', async () => {
    const stores = { log: fakeLogStore(), water: fakeWaterLog() }
    const health = fakeGoogleHealth()
    await stores.water.create(glass)
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'not-connected', queued: 1 })
    await health.connect()
    const error = new HealthRequestError(503, 'Unavailable')
    health.fail(error)
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'failed', pushed: 0, queued: 1, error })
    expect(await syncToGoogleHealth(stores, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.hydrated).toHaveLength(1)
  })
})
