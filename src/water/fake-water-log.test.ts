import { fakeWaterLog } from './fake-water-log.ts'
import { waterLogContract } from './water-log.contract.ts'

waterLogContract('fakeWaterLog', async () => fakeWaterLog())
