const MAX_GEOMETRY_COLLECTION_DEPTH = 5;

function isFinitePosition(value: unknown): value is number[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3) {
    return false;
  }
  const [lng, lat, alt] = value;
  // Allow finite unwrapped longitudes (e.g. MapLibre world copies or antimeridian polygons)
  if (typeof lng !== "number" || !Number.isFinite(lng)) {
    return false;
  }
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    return false;
  }
  if (alt !== undefined && (typeof alt !== "number" || !Number.isFinite(alt))) {
    return false;
  }
  return true;
}

function isPositionList(value: unknown, minLength: number): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length >= minLength &&
    value.every(isFinitePosition)
  );
}

function isClosedLinearRing(value: unknown): boolean {
  if (!isPositionList(value, 4)) return false;
  const first = value[0];
  const last = value[value.length - 1];
  return (
    first.length === last.length &&
    first.every((coord, idx) => coord === last[idx])
  );
}

function isPolygonCoords(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.every(isClosedLinearRing)
  );
}

function validateGeoJsonGeometry(
  value: unknown,
  depth: number
): value is GeoJSON.Geometry {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  switch (record.type) {
    case "Point":
      return isFinitePosition(record.coordinates);
    case "MultiPoint":
      return isPositionList(record.coordinates, 1);
    case "LineString":
      return isPositionList(record.coordinates, 2);
    case "MultiLineString":
      return (
        Array.isArray(record.coordinates) &&
        record.coordinates.length >= 1 &&
        record.coordinates.every((line) => isPositionList(line, 2))
      );
    case "Polygon":
      return isPolygonCoords(record.coordinates);
    case "MultiPolygon":
      return (
        Array.isArray(record.coordinates) &&
        record.coordinates.length >= 1 &&
        record.coordinates.every(isPolygonCoords)
      );
    case "GeometryCollection":
      return (
        depth < MAX_GEOMETRY_COLLECTION_DEPTH &&
        Array.isArray(record.geometries) &&
        record.geometries.every((child) =>
          validateGeoJsonGeometry(child, depth + 1)
        )
      );
    default:
      return false;
  }
}

/**
 * Validates GeoJSON Geometry objects (Point, MultiPoint, LineString,
 * MultiLineString, Polygon, MultiPolygon, GeometryCollection).
 * Keeps recursion depth internal so this predicate is safe with Array.prototype.filter.
 */
export function isValidGeoJsonGeometry(
  value: unknown
): value is GeoJSON.Geometry {
  return validateGeoJsonGeometry(value, 0);
}
