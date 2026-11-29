import { describe, expect, it } from 'vitest';
import { parseXml } from '../../lib/geo/miniDom';
import { decodeToLonLat } from '../../lib/geo/polyline';
import {
  GEOJSON_MULTI,
  GPX_EMPTY,
  GPX_ROUTE_ONLY,
  GPX_TRACK,
  KML_LINE,
} from '../../test/fixtures/routes';
import { domParseXml, parseRouteText, RouteParseError } from './parseRoute';

const parsers = [
  ['worker mini-DOM', parseXml],
  ['DOMParser', domParseXml],
] as const;

describe.each(parsers)('parseRouteText with %s', (_name, xml) => {
  it('prefers GPX tracks over routes and concatenates segments at full resolution', () => {
    const r = parseRouteText('walk.gpx', GPX_TRACK, xml);
    expect(r.points).toBe(4);
    const coords = decodeToLonLat(r.polyline);
    expect(coords[0]).toEqual([22.42, 40.08391]);
    expect(coords[3]).toEqual([22.35861, 40.08571]);
  });

  it('falls back to GPX routes when there is no track', () => {
    expect(parseRouteText('r.gpx', GPX_ROUTE_ONLY, xml).points).toBe(3);
  });

  it('reads KML LineStrings', () => {
    const r = parseRouteText('line.kml', KML_LINE, xml);
    expect(decodeToLonLat(r.polyline)).toEqual([
      [22.1, 40.1],
      [22.2, 40.2],
      [22.3, 40.3],
    ]);
  });

  it('rejects files without a line', () => {
    expect(() => parseRouteText('w.gpx', GPX_EMPTY, xml)).toThrow(RouteParseError);
  });
});

describe('parseRouteText', () => {
  it('reads GeoJSON MultiLineStrings and ignores points', () => {
    expect(parseRouteText('a.geojson', GEOJSON_MULTI, parseXml).points).toBe(4);
  });

  it('detects the format from content when the extension is unknown', () => {
    expect(parseRouteText('track.txt', GPX_TRACK, parseXml).points).toBe(4);
  });

  it('reports unsupported and invalid files with codes', () => {
    expect(() => parseRouteText('x.txt', 'hello', parseXml)).toThrow(
      expect.objectContaining({ code: 'parse.unsupported' }) as Error,
    );
    expect(() => parseRouteText('x.geojson', '{bad', parseXml)).toThrow(
      expect.objectContaining({ code: 'parse.invalid' }) as Error,
    );
    expect(() => parseRouteText('x.gpx', '<gpx><trk></gpx>', parseXml)).toThrow(
      expect.objectContaining({ code: 'parse.invalid' }) as Error,
    );
  });
});

describe('miniDom', () => {
  it('resolves namespaces, entities and CDATA', () => {
    const doc = parseXml(
      '<a xmlns="urn:x" xmlns:b="urn:b"><b:c id="1">x &amp; y</b:c><d><![CDATA[<z>]]></d></a>',
    );
    expect(doc.documentElement?.namespaceURI).toBe('urn:x');
    const c = doc.getElementsByTagNameNS('urn:b', 'c')[0];
    expect(c?.getAttribute('id')).toBe('1');
    expect(c?.textContent).toBe('x & y');
    expect(doc.getElementsByTagName('d')[0]?.textContent).toBe('<z>');
    expect(c?.parentNode).toBe(doc.documentElement);
  });
});
