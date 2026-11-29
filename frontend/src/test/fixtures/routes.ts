/** Small route files for parser and screen tests. */
export const GPX_TRACK = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Prionia &amp; Mytikas</name></metadata>
  <rte><rtept lat="39.0" lon="21.0"/><rtept lat="39.1" lon="21.1"/></rte>
  <trk><name>Prionia – Mytikas</name>
    <trkseg>
      <trkpt lat="40.08391" lon="22.42000"><ele>1100</ele></trkpt>
      <trkpt lat="40.08400" lon="22.41000"><ele>1200</ele></trkpt>
    </trkseg>
    <trkseg>
      <trkpt lat="40.08500" lon="22.39000"/>
      <trkpt lat="40.08571" lon="22.35861"/>
    </trkseg>
  </trk>
</gpx>`;

export const GPX_ROUTE_ONLY = `<gpx xmlns="http://www.topografix.com/GPX/1/1"><rte>
  <rtept lat="40.1" lon="22.1"></rtept><rtept lat="40.2" lon="22.2"></rtept><rtept lat="40.3" lon="22.3"></rtept>
</rte></gpx>`;

export const KML_LINE = `<?xml version="1.0"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Line</name>
<LineString><coordinates>
  22.1,40.1,0 22.2,40.2,0
  22.3,40.3,0
</coordinates></LineString></Placemark></Document></kml>`;

export const GEOJSON_MULTI = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [22, 40] } },
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiLineString',
        coordinates: [
          [
            [22.1, 40.1],
            [22.2, 40.2],
          ],
          [
            [22.3, 40.3],
            [22.4, 40.4],
          ],
        ],
      },
    },
  ],
});

export const GPX_EMPTY = `<gpx xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="40" lon="22"/></gpx>`;
