// Local declarations for @mapbox/polyline (the package ships no types).
declare module '@mapbox/polyline' {
  export function encode(coordinates: [number, number][], precision?: number): string;
  export function decode(str: string, precision?: number): [number, number][];
  const polyline: { encode: typeof encode; decode: typeof decode };
  export default polyline;
}
