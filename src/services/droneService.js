import { network } from '../network/networkLayer'

// Drones. For now every drone is simulated by the backend. Live position: DRONE_STATUS in network/alertLive.js.
export const droneService = {
  list: (propertyId) => network.get('/drones/list', { propertyId }),
  create: (propertyId, drone) => network.post('/drones/create', drone, { propertyId }),
  remove: (propertyId, droneId) => network.delete('/drones/delete', { propertyId, droneId }),
  // x and y = a laser square (drone coordinates); nothing = where the lasers see a person now
  dispatch: (propertyId, droneId, x, y) => network.post('/drones/dispatch', x === undefined ? {} : { x, y }, { propertyId, droneId }),
  recall: (propertyId, droneId) => network.post('/drones/recall', {}, { propertyId, droneId }),
  flights: (propertyId, droneId, take = 20) => network.get('/drones/list-flight-logs', { propertyId, droneId, take }),
}
