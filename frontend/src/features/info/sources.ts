/** Static list of data sources and licences (T-506; matches PLAN §12.2 + OSM / Copernicus / Protomaps). */
export interface DataSource {
  id: string;
  name: string;
  url: string;
  licence: string;
  licenceUrl: string;
}

export const DATA_SOURCES: DataSource[] = [
  {
    id: 'osm',
    name: 'OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    licence: 'ODbL-1.0',
    licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  },
  {
    id: 'openmeteo',
    name: 'Open-Meteo',
    url: 'https://open-meteo.com/',
    licence: 'CC-BY-4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    id: 'ors',
    name: 'openrouteservice (HeiGIT)',
    url: 'https://openrouteservice.org/',
    licence: 'CC-BY-4.0 (routing data © OpenStreetMap contributors)',
    licenceUrl: 'https://openrouteservice.org/terms-of-service/',
  },
  {
    id: 'effis',
    name: 'EFFIS / Copernicus Emergency Management Service',
    url: 'https://forest-fire.emergency.copernicus.eu/',
    licence: 'CC-BY-4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    id: 'gbif',
    name: 'GBIF.org',
    url: 'https://www.gbif.org/',
    licence: 'CC-BY-4.0 / CC0 (per dataset)',
    licenceUrl: 'https://www.gbif.org/terms',
  },
  {
    id: 'protomaps',
    name: 'Protomaps basemap',
    url: 'https://protomaps.com/',
    licence: 'ODbL-1.0 (data © OpenStreetMap contributors); BSD-3-Clause (style)',
    licenceUrl: 'https://github.com/protomaps/basemaps',
  },
];
