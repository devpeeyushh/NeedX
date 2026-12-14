import { Droplets, Truck, Waves } from 'lucide-react'

export const SCENARIOS = {
  oxygen: { name: 'Oxygen shortage', Icon: Droplets, description: 'Three facilities start low on medical oxygen. Follow the effects as demand moves through the network.' },
  flood: { name: 'Coastal flooding', Icon: Waves, description: 'Damage starting stock in a selected latitude band and delay local deliveries.' },
  disruption: { name: 'Disrupted deliveries', Icon: Truck, description: 'Supplier trucks take longer and deliver smaller orders across all 50 supplies.' },
}
