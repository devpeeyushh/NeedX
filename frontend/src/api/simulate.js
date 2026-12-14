import { apiFetch } from './client'

export function compareSimulation(scenario, seed, signal, settings) {
  return apiFetch('/simulate/compare', {
    method: 'POST',
    body: JSON.stringify({ scenario, seed, settings }),
    signal,
  })
}
