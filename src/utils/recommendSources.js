// Keep successful sources available when another source fails. Retrying a degraded
// result only repeats failed jobs; explicit refresh still requests every source.
export function createSourceLoader() {
  const values = new Map()
  const failures = new Map()
  const owners = new Map()
  let generation = 0
  async function load(jobs, retryOnly = false) {
    const ticket = ++generation
    const outcomes = await Promise.all(jobs.map(async ({ key, request }) => {
      if (retryOnly && values.has(key) && !failures.has(key)) return { key, value: values.get(key), cached: true }
      owners.set(key, ticket)
      try { return { key, value: await request() } }
      catch (error) { return { key, error } }
    }))
    for (const outcome of outcomes) {
      if (outcome.cached || owners.get(outcome.key) !== ticket) continue
      if (outcome.error) failures.set(outcome.key, outcome.error)
      else {
        values.set(outcome.key, outcome.value)
        failures.delete(outcome.key)
      }
    }
    return {
      results: jobs.filter(job => values.has(job.key)).map(job => values.get(job.key)),
      failed: jobs.filter(job => failures.has(job.key)).length
    }
  }
  return { load }
}
