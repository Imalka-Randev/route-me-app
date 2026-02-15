/**
 * Routing Service for RouteMe App
 * Uses OpenRouteService API for route calculation
 */

const ORS_API_BASE = 'https://api.openrouteservice.org/v2';

// Map transport modes to ORS profiles
const TRANSPORT_PROFILES = {
    car: 'driving-car',
    walk: 'foot-walking',
    bike: 'cycling-regular',
};

/**
 * Decode polyline string to coordinates array
 * @param {string} encoded - Encoded polyline string
 * @param {boolean} is3D - Whether polyline includes elevation
 * @returns {Array} Array of [latitude, longitude] coordinates
 */
function decodePolyline(encoded, is3D = false) {
    const points = [];
    let index = 0;
    const len = encoded.length;
    let lat = 0;
    let lng = 0;

    while (index < len) {
        let b;
        let shift = 0;
        let result = 0;

        do {
            b = encoded.charCodeAt(index++) - 63;
            result |= (b & 0x1f) << shift;
            shift += 5;
        } while (b >= 0x20);

        const deltaLat = ((result & 1) ? ~(result >> 1) : (result >> 1));
        lat += deltaLat;

        shift = 0;
        result = 0;

        do {
            b = encoded.charCodeAt(index++) - 63;
            result |= (b & 0x1f) << shift;
            shift += 5;
        } while (b >= 0x20);

        const deltaLng = ((result & 1) ? ~(result >> 1) : (result >> 1));
        lng += deltaLng;

        points.push([lat / 1e5, lng / 1e5]);

        // Skip elevation if 3D
        if (is3D) {
            shift = 0;
            result = 0;
            do {
                b = encoded.charCodeAt(index++) - 63;
                result |= (b & 0x1f) << shift;
                shift += 5;
            } while (b >= 0x20);
        }
    }

    return points;
}

/**
 * Get route between two points
 * @param {Object} origin - {latitude, longitude}
 * @param {Object} destination - {latitude, longitude}
 * @param {string} mode - Transport mode: 'car', 'walk', or 'bike'
 * @param {Object} options - Additional options like avoid_polygons
 * @param {string} apiKey - OpenRouteService API key
 * @returns {Promise<Object>} Route data with coordinates, distance, duration, steps
 */
export async function getRoute(origin, destination, mode = 'car', options = {}, apiKey = null) {
    try {
        const key = apiKey || process.env.EXPO_PUBLIC_OPENROUTESERVICE_API_KEY;

        console.log("📍 Requesting Route:", { origin, destination, mode, hasKey: !!key });

        if (!key) {
            console.warn('OpenRouteService API key not configured. Using fallback route.');
            return getFallbackRoute(origin, destination, mode);
        }

        // Force 'driving-car' profile for walking to match road paths, as requested by user.
        // But keep mode as 'walk' for UI logic.
        const profile = (mode === 'walk' || !TRANSPORT_PROFILES[mode])
            ? TRANSPORT_PROFILES.car
            : TRANSPORT_PROFILES[mode];

        const coordinates = [
            [origin.longitude, origin.latitude],
            [destination.longitude, destination.latitude]
        ];

        // Request GeoJSON format explicitly to match response parsing logic
        const url = `${ORS_API_BASE}/directions/${profile}/geojson`;

        const body = {
            coordinates,
            instructions: true,
            preference: 'recommended',
            units: 'km',
            ...options // Merge additional options (e.g., options.options.avoid_polygons)
        };

        console.log("POST URL:", url);
        if (options && options.options && options.options.avoid_polygons) {
            console.log("🚫 Sending Avoidance Polygons:", JSON.stringify(options.options.avoid_polygons));
        }

        console.log("POST URL:", url);
        // console.log("POST Body:", JSON.stringify(body));

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Accept': 'application/json, application/geo+json, application/gpx+xml, img/png; charset=utf-8',
                'Authorization': key,
                'Content-Type': 'application/json; charset=utf-8'
            },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('❌ ORS API Error:', response.status, errorText);

            // If avoidance fails (e.g. impossible to route), fall back to normal route logic call or fallback line
            if (options.options && options.options.avoid_polygons) {
                throw new Error("Rerouting impossible with constraints");
            }
            return getFallbackRoute(origin, destination, mode);
        }

        const data = await response.json();
        console.log("✅ ORS Response Data:", JSON.stringify(data));

        if (data.error) {
            console.error("ORS Returned Logic Error:", data.error);
            throw new Error("ORS Error: " + JSON.stringify(data.error));
        }

        if (!data.features || data.features.length === 0) {
            throw new Error('No route found');
        }

        // Helper to parse a single feature into our route object format
        const parseFeature = (feature) => {
            const geometry = feature.geometry;
            const properties = feature.properties;
            const segments = properties.segments || [];

            let coordinates_decoded;
            if (typeof geometry.coordinates === 'string') {
                coordinates_decoded = decodePolyline(geometry.coordinates);
            } else {
                coordinates_decoded = geometry.coordinates.map(coord => ({
                    latitude: coord[1],
                    longitude: coord[0]
                }));
            }

            const steps = [];
            segments.forEach(segment => {
                if (segment.steps) {
                    segment.steps.forEach(step => {
                        steps.push({
                            instruction: step.instruction,
                            distance: step.distance,
                            duration: step.duration,
                            type: step.type,
                            name: step.name || ''
                        });
                    });
                }
            });

            // Adjust Duration for Walking (since we used car profile)
            let finalDuration = properties.summary.duration;
            if (mode === 'walk') {
                // Manually calculate duration based on 5km/h (approx 1.4 m/s)
                // properties.summary.distance is in km, convert to m first? Or assume it's consistent.
                // properties.summary.distance is in km usually? Let's check.
                // API was sent 'units: km'.
                // So distance is km.
                // 5 km/h = 5000 m / 3600 s = 1.38 m/s
                // Time = Distance / Speed
                // Duration = (DistKM * 1000) / 1.4
                finalDuration = (properties.summary.distance * 1000) / 1.4;

                // Update the summary object too so UI picks it up
                properties.summary.duration = finalDuration;
            }

            return {
                coordinates: coordinates_decoded,
                distance: properties.summary.distance,
                duration: finalDuration,
                steps,
                mode,
                summary: properties.summary // Keep full summary (now updated)
            };
        };

        const allRoutes = data.features.map(parseFeature);
        const bestRoute = allRoutes[0];

        // Attach other routes as alternatives
        if (allRoutes.length > 1) {
            bestRoute.alternatives = allRoutes.slice(1);
        } else {
            bestRoute.alternatives = [];
        }

        return bestRoute;

    } catch (error) {
        console.error('Error fetching route:', error);
        throw error; // Re-throw to handle in UI
    }
}

/**
 * Check if the calculated route passes through any closures
 * and if the closure is active at the time of arrival.
 * 
 * @param {Array} routeCoordinates - Array of {latitude, longitude} points
 * @param {Array} closures - Array of closure objects
 * @param {number} startTime - Javascript timestamp (Date.now())
 * @returns {Array} List of closures that block the route and are active
 */
export function checkRouteIntersections(routeCoordinates, closures, startTime = Date.now()) {
    const blockedClosures = [];
    // Define the Square size (same as visual) approx 100m size (0.0009 deg)
    const BOX_SIZE = 0.0009;

    // console.log(`🔍 Checking intersections: ${routeCoordinates.length} segments vs ${closures.length} closures`);

    // Check intersection with Segments (Lines between points)
    for (let i = 0; i < routeCoordinates.length - 1; i++) {
        const p1 = routeCoordinates[i];
        const p2 = routeCoordinates[i + 1];

        // Route Point Structure Check (Handle array [lon, lat] vs object {latitude, longitude})
        const lat1 = p1.latitude || p1[1];
        const lng1 = p1.longitude || p1[0];
        const lat2 = p2.latitude || p2[1];
        const lng2 = p2.longitude || p2[0];

        closures.forEach(closure => {
            const cLat = parseFloat(closure.latitude);
            const cLng = parseFloat(closure.longitude);

            // IGNORE CROSSINGS -> They are not "incidents" or blocks for routing purposes
            if (closure.type === 'crossing') return;

            // Define the Square (Bounding Box)
            const box = {
                minLat: cLat - BOX_SIZE,
                maxLat: cLat + BOX_SIZE,
                minLng: cLng - BOX_SIZE,
                maxLng: cLng + BOX_SIZE
            };

            if (segmentIntersectsBox(lat1, lng1, lat2, lng2, box)) {
                if (!closure.endTime || closure.endTime > Date.now()) {
                    if (!blockedClosures.find(c => c.id === closure.id)) {
                        blockedClosures.push(closure);
                        console.log(`⛔ Verified Blockage: ${closure.type}`);
                    }
                }
            }
        });
    }

    return blockedClosures;
}

/**
 * Checks if a line segment (p1-p2) intersects an Axis-Aligned Bounding Box.
 */
function segmentIntersectsBox(lat1, lng1, lat2, lng2, box) {
    // 1. Trivial Reject (Segment is completely outside the box on one axis)
    const segMinLat = Math.min(lat1, lat2);
    const segMaxLat = Math.max(lat1, lat2);
    const segMinLng = Math.min(lng1, lng2);
    const segMaxLng = Math.max(lng1, lng2);

    if (segMaxLat < box.minLat || segMinLat > box.maxLat ||
        segMaxLng < box.minLng || segMinLng > box.maxLng) {
        return false;
    }

    // 2. Check if either endpoint is INSIDE the box
    if ((lat1 >= box.minLat && lat1 <= box.maxLat && lng1 >= box.minLng && lng1 <= box.maxLng) ||
        (lat2 >= box.minLat && lat2 <= box.maxLat && lng2 >= box.minLng && lng2 <= box.maxLng)) {
        return true;
    }

    // 3. Geometric Intersection Tests (Liang-Barsky simplified)
    if (segmentIntersectsHorizontalLine(lat1, lng1, lat2, lng2, box.maxLat, box.minLng, box.maxLng)) return true;
    if (segmentIntersectsHorizontalLine(lat1, lng1, lat2, lng2, box.minLat, box.minLng, box.maxLng)) return true;
    if (segmentIntersectsVerticalLine(lat1, lng1, lat2, lng2, box.minLng, box.minLat, box.maxLat)) return true;
    if (segmentIntersectsVerticalLine(lat1, lng1, lat2, lng2, box.maxLng, box.minLat, box.maxLat)) return true;

    return false;
}

function segmentIntersectsHorizontalLine(lat1, lng1, lat2, lng2, y, xMin, xMax) {
    if ((lat1 < y && lat2 < y) || (lat1 > y && lat2 > y)) return false;
    const t = (y - lat1) / (lat2 - lat1);
    const x = lng1 + t * (lng2 - lng1);
    return x >= xMin && x <= xMax;
}


function segmentIntersectsVerticalLine(lat1, lng1, lat2, lng2, x, yMin, yMax) {
    if ((lng1 < x && lng2 < x) || (lng1 > x && lng2 > x)) return false;
    const t = (x - lng1) / (lng2 - lng1);
    const y = lat1 + t * (lat2 - lat1);
    return y >= yMin && y <= yMax;
}

/**
 * Calculate distance between two points in meters (Haversine)
 */
// End Helper Functions


/**
 * Fallback route for when API is not available
 * Creates a simple straight line route with estimated values
 */
function getFallbackRoute(origin, destination, mode) {
    // Calculate straight-line distance (Haversine formula)
    const R = 6371; // Earth's radius in km
    const dLat = toRad(destination.latitude - origin.latitude);
    const dLon = toRad(destination.longitude - origin.longitude);
    const lat1 = toRad(origin.latitude);
    const lat2 = toRad(destination.latitude);

    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;

    // Estimate duration based on mode
    const speeds = { car: 40, walk: 5, bike: 15 }; // km/h
    const speed = speeds[mode] || speeds.car;
    const duration = (distance / speed) * 3600; // seconds

    // Create simple straight line
    const coordinates = [
        { latitude: origin.latitude, longitude: origin.longitude },
        { latitude: destination.latitude, longitude: destination.longitude }
    ];

    return {
        coordinates,
        distance,
        duration,
        steps: [{
            instruction: `Head towards destination (${distance.toFixed(2)} km)`,
            distance,
            duration,
            type: 0
        }],
        mode,
        isFallback: true
    };
}

function toRad(degrees) {
    return degrees * Math.PI / 180;
}

/**
 * Format distance for display
 * @param {number} km - Distance in kilometers
 * @returns {string} Formatted distance string
 */
export function formatDistance(km) {
    if (km < 1) {
        return `${Math.round(km * 1000)} m`;
    }
    return `${km.toFixed(1)} km`;
}

/**
 * Format duration for display
 * @param {number} seconds - Duration in seconds
 * @returns {string} Formatted duration string
 */
export function formatDuration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes} min`;
}

// --- Navigation Geometry Helpers ---

/**
 * Calculate distance from point P to line segment AB
 * @returns {Object} { distance: number (meters), point: {latitude, longitude} }
 */
function getDistanceFromPointToLine(p, a, b) {
    const R = 6371e3; // meters

    // Simplified Projection Logic:
    const x = p.longitude;
    const y = p.latitude;
    const x1 = a.longitude;
    const y1 = a.latitude;
    const x2 = b.longitude;
    const y2 = b.latitude;

    const A = x - x1;
    const B = y - y1;
    const C = x2 - x1;
    const D = y2 - y1;

    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    if (lenSq !== 0) // in case of 0 length line
        param = dot / lenSq;

    let xx, yy;

    if (param < 0) {
        xx = x1;
        yy = y1;
    }
    else if (param > 1) {
        xx = x2;
        yy = y2;
    }
    else {
        xx = x1 + param * C;
        yy = y1 + param * D;
    }

    // Now calculate Haversine distance from p to (xx, yy)
    const projectedPoint = { latitude: yy, longitude: xx };
    const dist = getHaversineDistance(p, projectedPoint);

    return {
        distance: dist,
        point: projectedPoint,
        fraction: param // 0..1 along segment
    };
}

/**
 * Get the remaining distance along the route from the user's current position
 */
export function getNavigationMetrics(userLocation, routeCoordinates) {
    // 1. Find the closest segment
    let minDistance = Infinity;
    let closestIndex = -1;
    let closestPoint = null;

    for (let i = 0; i < routeCoordinates.length - 1; i++) {
        const p1 = routeCoordinates[i];
        const p2 = routeCoordinates[i + 1];

        // Ensure format
        const a = { latitude: p1.latitude || p1[1], longitude: p1.longitude || p1[0] };
        const b = { latitude: p2.latitude || p2[1], longitude: p2.longitude || p2[0] };
        const u = { latitude: userLocation.coords.latitude, longitude: userLocation.coords.longitude };

        const res = getDistanceFromPointToLine(u, a, b);
        if (res.distance < minDistance) {
            minDistance = res.distance;
            closestIndex = i;
            closestPoint = res.point;
        }
    }

    // 2. Check Deviation
    const isOffRoute = minDistance > 50; // 50 meters tolerance

    if (isOffRoute) {
        return { isOffRoute: true, distanceRemaining: 0, distanceToRoute: minDistance };
    }

    // 3. Sum remaining distance
    // Distance from projected point to end of current segment
    // + sum of all subsequent segments

    let remaining = 0;

    // Add distance from projected point to segment end
    const currentSegmentEnd = routeCoordinates[closestIndex + 1];
    const segEnd = {
        latitude: currentSegmentEnd.latitude || currentSegmentEnd[1],
        longitude: currentSegmentEnd.longitude || currentSegmentEnd[0]
    };
    remaining += getHaversineDistance(closestPoint, segEnd);

    // Sum rest
    for (let i = closestIndex + 1; i < routeCoordinates.length - 1; i++) {
        const p1 = routeCoordinates[i];
        const p2 = routeCoordinates[i + 1];
        const a = { latitude: p1.latitude || p1[1], longitude: p1.longitude || p1[0] };
        const b = { latitude: p2.latitude || p2[1], longitude: p2.longitude || p2[0] };
        remaining += getHaversineDistance(a, b);
    }

    return {
        isOffRoute: false,
        distanceRemaining: remaining / 1000, // km
        distanceToRoute: minDistance
    };
}

// Export to enable usage in components
export function getHaversineDistance(p1, p2) {
    const R = 6371e3; // meters
    const lat1 = p1.latitude * Math.PI / 180;
    const lat2 = p2.latitude * Math.PI / 180;
    const dLat = (p2.latitude - p1.latitude) * Math.PI / 180;
    const dLon = (p2.longitude - p1.longitude) * Math.PI / 180;

    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1) * Math.cos(lat2) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

/**
 * Check if a point is inside a polygon using ray casting algorithm.
 */
export function isPointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].longitude, yi = polygon[i].latitude;
        const xj = polygon[j].longitude, yj = polygon[j].latitude;

        const intersect = ((yi > point.latitude) !== (yj > point.latitude))
            && (point.longitude < (xj - xi) * (point.latitude - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}


