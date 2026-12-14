import { useEffect, useState } from 'react'
import { apiFetch } from './client'

export async function fetchHospitals(signal, includeInventory) {
  const data = await apiFetch(includeInventory ? '/network' : '/network?include_inventory=false', { signal })
  return data.nodes.map(node => ({
    id: node.id,
    name: node.name,
    type: node.type,
    lat: node.lat,
    lng: node.lon,
    status: node.status,
    criticalItem: node.critical_medicine,
    daysRemaining: node.lowest_days_remaining,
    fullInventory: node.full_inventory,
  }))
}

export function useNetwork({ includeInventory = true } = {}) {
  const [state, setState] = useState({ hospitals: [], loading: true, error: '' })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchHospitals(controller.signal, includeInventory)
      .then(hospitals => setState({ hospitals, loading: false, error: '' }))
      .catch(error => {
        if (!controller.signal.aborted) setState(current => ({ ...current, loading: false, error: error.message }))
      })
    return () => controller.abort()
  }, [includeInventory, revision])

  return {
    ...state,
    refresh: () => {
      setState(current => ({ ...current, loading: true, error: '' }))
      setRevision(value => value + 1)
    },
  }
}

export function fetchRecommendation(hospitalId, signal) {
  return apiFetch(`/recommendations/${hospitalId}`, { signal })
}

export function applyIntervention(hospitalId, action) {
  return apiFetch(`/interventions/${hospitalId}`, { method: 'POST', body: JSON.stringify(action) })
}
