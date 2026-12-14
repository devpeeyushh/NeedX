import { STATUS } from '../utils/status'

export default function MapLegend({ routes = false }) {
  return <div className="map-legend" aria-label="Map legend">
    {Object.entries(STATUS).map(([key, value]) => <span key={key}><i className={`status-dot dot-${key}`} />{value.label}</span>)}
    {routes && <><span><i className="legend-route spillover" /> Demand spillover</span><span><i className="legend-route" /> Stock transfer</span></>}
  </div>
}

