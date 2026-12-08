import { Bike, Bus, Car, Footprints, Plane, TrainFront } from 'lucide-react';
import type { TravelMode } from '../../types/trip';

export const MODE_OPTIONS = [
  { value: 'train', label: 'Train', icon: TrainFront },
  { value: 'car_cab', label: 'Car / Cab', icon: Car },
  { value: 'bus', label: 'Bus', icon: Bus },
  { value: 'flight', label: 'Flight', icon: Plane },
  { value: 'bike_two_wheeler', label: 'Bike / Two-Wheeler', icon: Bike },
  { value: 'walking', label: 'Walking', icon: Footprints },
] satisfies { value: TravelMode; label: string; icon: typeof TrainFront }[];
