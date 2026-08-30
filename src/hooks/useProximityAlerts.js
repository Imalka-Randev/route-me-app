import { useState, useEffect, useRef } from 'react';
import * as Speech from 'expo-speech';
import { getHaversineDistance, isPointInPolygon, getNavigationMetrics } from '../services/routeService';
import { rotatePoint, isTimeActive } from '../utils/mapUtils';

export const useProximityAlerts = (location, isNavigating, transportMode, closures, route, calculateSmartRoute, setRouteAlert) => {
    const [nearbyCrossing, setNearbyCrossing] = useState(null); // For Walkers
    const [activeCrossingAlert, setActiveCrossingAlert] = useState(null); // For Drivers
    const [activeAnimalAlert, setActiveAnimalAlert] = useState(null); // Animal/Danger Alert
    
    const [liveDistance, setLiveDistance] = useState(0);
    const [liveDuration, setLiveDuration] = useState(0);
    const [offRouteCounter, setOffRouteCounter] = useState(0);

    const lastAlertTime = useRef(0);
    const lastAnimalAlertTime = useRef(0);

    useEffect(() => {
        if (!location) return;

        const userPoint = { latitude: location.coords.latitude, longitude: location.coords.longitude };

        // 1. WALKER LOGIC
        if (transportMode === 'walk') {
            const nearestCrossing = closures.find(c => {
                if (c.type !== 'crossing') return false;
                const dist = getHaversineDistance(userPoint, { latitude: c.latitude, longitude: c.longitude });
                const inZone = dist < 30; // Within 30 meters
                return inZone;
            });
            setNearbyCrossing(nearestCrossing || null);
            setActiveCrossingAlert(null); 
        } 
        // 2. DRIVER LOGIC
        else if (transportMode === 'car' || transportMode === 'bike') {
            setNearbyCrossing(null);

            const activeCrossing = closures.find(c => {
                if (c.type !== 'crossing') return false;
                const dLat = c.deltaLat || 0.0009;
                const dLng = c.deltaLng || 0.0009;
                const latDiff = Math.abs(c.latitude - userPoint.latitude);
                const lngDiff = Math.abs(c.longitude - userPoint.longitude);
                const inEffectArea = latDiff < dLat && lngDiff < dLng;

                if (inEffectArea && c.isRequesting) return true;
                return false;
            });

            if (activeCrossing) {
                setActiveCrossingAlert(activeCrossing);
                const now = Date.now();
                if (now - lastAlertTime.current > 10000) { 
                    Speech.speak("Caution. Pedestrian crossing ahead. Please slow down.", {
                        language: 'en',
                        pitch: 1.0,
                        rate: 0.9
                    });
                    lastAlertTime.current = now;
                }
            } else {
                setActiveCrossingAlert(null);
            }
        }

        // 3. ZONE LOGIC
        const activeZone = closures.find(c => {
            if (!['animal', 'danger_road', 'danger_area', 'block', 'road_closed', 'railway_gate'].includes(c.type)) return false;

            if (c.type === 'block' || c.type === 'road_closed') {
                if (c.affectedVehicles && Array.isArray(c.affectedVehicles)) {
                    const isAffected = c.affectedVehicles.includes(transportMode) ||
                        (transportMode === 'heavy' && c.affectedVehicles.includes('heavy')) ||
                        (transportMode === 'bus' && c.affectedVehicles.includes('bus'));

                    if (!isAffected) return false;
                }
            }

            const defaultDelta = c.type === 'animal' ? 0.002 : 0.0009;
            const dLat = c.deltaLat || defaultDelta;
            const dLng = c.deltaLng || defaultDelta;
            const center = { lat: c.latitude, lng: c.longitude };
            const rotation = c.rotation || 0;

            const nw = { lat: center.lat + dLat, lng: center.lng - dLng };
            const ne = { lat: center.lat + dLat, lng: center.lng + dLng };
            const se = { lat: center.lat - dLat, lng: center.lng + dLng };
            const sw = { lat: center.lat - dLat, lng: center.lng - dLng };

            const corners = [
                rotatePoint({ lat: nw.lat, lng: nw.lng }, center, rotation),
                rotatePoint({ lat: ne.lat, lng: ne.lng }, center, rotation),
                rotatePoint({ lat: se.lat, lng: se.lng }, center, rotation),
                rotatePoint({ lat: sw.lat, lng: sw.lng }, center, rotation)
            ];

            const inZone = isPointInPolygon(userPoint, corners);

            if (inZone) {
                return isTimeActive(c.startTime, c.endTime);
            }
            return false;
        });

        if (activeZone) {
            setActiveAnimalAlert(activeZone);
            const now = Date.now();
            if (now - lastAnimalAlertTime.current > 15000) { 
                let message = "";
                if (activeZone.type === 'animal') {
                    const animalName = activeZone.animalType ? activeZone.animalType.charAt(0).toUpperCase() + activeZone.animalType.slice(1) : 'Animal';
                    message = `Warning. You are entering ${animalName} road crossing area. Please be careful.`;
                } else if (activeZone.type === 'danger_road') {
                    message = "Danger road ahead. Please slow down and be careful.";
                } else if (activeZone.type === 'danger_area') {
                    message = activeZone.warningMessage || "Warning. Danger area ahead.";
                } else if (activeZone.type === 'railway_gate') {
                    if (activeZone.gateStatus && activeZone.gateStatus.toLowerCase() === 'closed') {
                        message = "Railway gate closed. Please stop. Train is expected at " + (activeZone.arrivalTime || "soon") + ".";
                    } else {
                        message = "Railway crossing ahead. Proceed with caution.";
                    }
                } else if (activeZone.type === 'block' || activeZone.type === 'road_closed') {
                    message = "Warning. Road block ahead for your vehicle type.";
                }

                if (message) {
                    Speech.speak(message, {
                        language: 'en',
                        pitch: 1.0,
                        rate: 0.9
                    });
                }
                lastAnimalAlertTime.current = now;
            }
        } else {
            setActiveAnimalAlert(null);
        }

        // NAVIGATION LOGIC
        if (!isNavigating || !route) return;

        const { isOffRoute, distanceRemaining, distanceToRoute } = getNavigationMetrics(
            location,
            route.coordinates
        );

        if (isOffRoute) {
            setOffRouteCounter(prev => prev + 1);
            if (offRouteCounter > 2) { 
                setRouteAlert({ title: "Rerouting", message: "You are off route. Recalculating..." });
                calculateSmartRoute();
                setOffRouteCounter(0);
            }
        } else {
            setOffRouteCounter(0);
            setLiveDistance(distanceRemaining);

            let currentSpeed = location.coords.speed;
            const fallbackSpeeds = { car: 11.1, bike: 4.1, walk: 1.4 };
            const defaultSpeed = fallbackSpeeds[transportMode] || 11.1;

            if (!currentSpeed || currentSpeed < 0.5) {
                currentSpeed = defaultSpeed;
            }

            const timeLeftSeconds = distanceRemaining * 1000 / currentSpeed;
            setLiveDuration(timeLeftSeconds);
        }

    }, [location, isNavigating, transportMode, closures]);

    return { 
        nearbyCrossing, 
        activeCrossingAlert, 
        setActiveCrossingAlert,
        activeAnimalAlert, 
        setActiveAnimalAlert,
        liveDistance, 
        setLiveDistance,
        liveDuration,
        setLiveDuration
    };
};
