// @vitest-environment node
import { afterAll } from 'vitest'
import { core } from 'data-platform'
import { memberEmulator } from '../test/emulator.ts'
import { firestoreWaterLog } from './firestore-water-log.ts'
import { waterLogContract } from './water-log.contract.ts'

const emulator = memberEmulator()

afterAll(() => emulator.close())

waterLogContract('firestoreWaterLog', async () => firestoreWaterLog(await emulator.freshClient(), core.uid('member')))
