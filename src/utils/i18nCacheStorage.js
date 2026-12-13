import { dataBridge } from './dataBridge.js'
import { i18nCacheKey } from './i18nCache.js'

export function createPersistentTranslationCacheStorage(target) {
  const key = i18nCacheKey(target)
  return {
    load: () => dataBridge.load(key),
    save: payload => dataBridge.save(key, payload),
    remove: () => dataBridge.remove(key)
  }
}
