import type * as L from 'leaflet';

export type MarkerKey = 'yellow' | 'red' | 'blue' | 'none';

export interface ElevationSample {
  distKm: number;
  ele: number;
  lat: number;
  lon: number;
}

export interface TrailSegment {
  name: string;
  points: ([number, number] | [number, number, number])[];
}

export interface GroupedTrail {
  groupId: number;
  name: string;
  description: string;
  distance: number;
  color: string;
  markerKey: MarkerKey;
  markerLabel: string;
  markerIconUrl: string;
  segments: TrailSegment[];
  startPoint: [number, number] | null;
  elevationProfile: ElevationSample[];
  elevationGain: number | null;
  elevationLoss: number | null;
  minEle: number | null;
  maxEle: number | null;
}

export interface TrackInfo {
  elevation_loss_m?: number;
}

export interface TrackProperties {
  id: number;
  groupId: number;
  name: string;
  description: string;
  label: string;
  distance: number;
  color: string;
  elevation_loss_m?: number;
  track_info?: TrackInfo;
}

export interface TrackFeature {
  type: 'Feature';
  id: number;
  geometry: {
    type: 'LineString' | 'MultiLineString';
    coordinates: unknown;
  };
  properties: TrackProperties;
}

export type LayerId = 'light' | 'topo' | 'satellite';

export type GroupPolylines = Map<number, L.Polyline[]>;
