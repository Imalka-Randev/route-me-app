export const isClosureActiveForMode = (closure, mode) => {
    if (closure.type !== 'block' && closure.type !== 'road_closed') return true; // Always active for non-block types
    if (!closure.affectedVehicles || !Array.isArray(closure.affectedVehicles)) return true; // Default to active if undefined

    return closure.affectedVehicles.includes(mode) ||
        (mode === 'heavy' && closure.affectedVehicles.includes('heavy')) ||
        (mode === 'bus' && closure.affectedVehicles.includes('bus'));
};

export const isTimeActive = (start, end) => {
    if (!start || !end) return true; // Always active if no time set
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;

    if (startMinutes <= endMinutes) {
        return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
    } else {
        // Overnight (e.g. 18:00 to 06:00)
        return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
    }
};

export const rotatePoint = (point, origin, angle) => {
    const rad = (angle * Math.PI) / 180;
    const rx = Math.cos(rad) * (point.lng - origin.lng) - Math.sin(rad) * (point.lat - origin.lat) + origin.lng;
    const ry = Math.sin(rad) * (point.lng - origin.lng) + Math.cos(rad) * (point.lat - origin.lat) + origin.lat;
    return { latitude: ry, longitude: rx };
};

export const createAvoidPolygons = (closureList) => {
    return closureList.map(c => {
        const dLat = c.deltaLat || 0.001;
        const dLng = c.deltaLng || 0.001;
        const rotation = c.rotation || 0;
        const center = { lat: c.latitude, lng: c.longitude };

        const nw = { lat: center.lat + dLat, lng: center.lng - dLng };
        const ne = { lat: center.lat + dLat, lng: center.lng + dLng };
        const se = { lat: center.lat - dLat, lng: center.lng + dLng };
        const sw = { lat: center.lat - dLat, lng: center.lng - dLng };

        const corners = [
            rotatePoint({ lat: nw.lat, lng: nw.lng }, center, rotation),
            rotatePoint({ lat: ne.lat, lng: ne.lng }, center, rotation),
            rotatePoint({ lat: se.lat, lng: se.lng }, center, rotation),
            rotatePoint({ lat: sw.lat, lng: sw.lng }, center, rotation),
            rotatePoint({ lat: nw.lat, lng: nw.lng }, center, rotation)
        ];

        return [corners.map(p => [p.longitude, p.latitude])];
    });
};
