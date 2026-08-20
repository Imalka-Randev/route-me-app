import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, Platform, TextInput, FlatList, TouchableOpacity, Keyboard, Alert, Animated, PanResponder } from 'react-native';
import MapView, { PROVIDER_GOOGLE, PROVIDER_DEFAULT, Marker, Polyline, Callout, Polygon, UrlTile } from 'react-native-maps';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import TransportModeSelector from '../components/TransportModeSelector';
import RouteSummaryCard from '../components/RouteSummaryCard';
import { getRoute, checkRouteIntersections, formatDuration, getNavigationMetrics, getHaversineDistance, isPointInPolygon } from '../services/routeService';
import { fetchClosures, updateClosure, fetchBusStops, subscribeToHelpRequests, createHelpRequest, cancelHelpRequest } from '../services/firebase';
import HelpRequestModal from '../components/HelpRequestModal';


// Helper: Check if closure is active for current transport mode
const isClosureActiveForMode = (closure, mode) => {
    if (closure.type !== 'block' && closure.type !== 'road_closed') return true; // Always active for non-block types
    if (!closure.affectedVehicles || !Array.isArray(closure.affectedVehicles)) return true; // Default to active if undefined

    return closure.affectedVehicles.includes(mode) ||
        (mode === 'heavy' && closure.affectedVehicles.includes('heavy')) ||
        (mode === 'bus' && closure.affectedVehicles.includes('bus'));
};

// Helper: Check if current time is within range (Handles overnight)
const isTimeActive = (start, end) => {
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

// Helper: Rotate point around center
const rotatePoint = (point, origin, angle) => {
    const rad = (angle * Math.PI) / 180;
    const rx = Math.cos(rad) * (point.lng - origin.lng) - Math.sin(rad) * (point.lat - origin.lat) + origin.lng;
    const ry = Math.sin(rad) * (point.lng - origin.lng) + Math.cos(rad) * (point.lat - origin.lat) + origin.lat;
    return { latitude: ry, longitude: rx };
};

// Alert Banner Component with swipe gesture and auto-dismiss
const AlertBanner = ({ alert, onDismiss, isCrossingAlert = false, customIcon }) => {
    const translateY = useRef(new Animated.Value(0)).current;

    // Auto-dismiss after 10 seconds
    useEffect(() => {
        const timer = setTimeout(() => {
            dismissAlert();
        }, 10000);

        return () => clearTimeout(timer);
    }, []);

    const dismissAlert = () => {
        Animated.timing(translateY, {
            toValue: -200,
            duration: 300,
            useNativeDriver: true,
        }).start(() => onDismiss());
    };

    // Pan responder for swipe up gesture
    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: (_, gestureState) => {
                return Math.abs(gestureState.dy) > 5;
            },
            onPanResponderMove: (_, gestureState) => {
                if (gestureState.dy < 0) { // Only allow upward swipe
                    translateY.setValue(gestureState.dy);
                }
            },
            onPanResponderRelease: (_, gestureState) => {
                if (gestureState.dy < -50) { // Swipe threshold
                    dismissAlert();
                } else {
                    // Snap back if not swiped enough
                    Animated.spring(translateY, {
                        toValue: 0,
                        useNativeDriver: true,
                    }).start();
                }
            },
        })
    ).current;


    const getAlertContent = () => {
        if (alert.title && alert.message) return alert;

        // Check explicit types FIRST (to override generic crossing message if needed)
        if (alert.type === 'animal') {
            return {
                title: 'SLOW DOWN!',
                message: `You are entering ${alert.animalType ? alert.animalType.toLowerCase() : 'animal'} road crossing area.`
            };
        }
        if (alert.type === 'danger_road') {
            return {
                title: '🛣️ DANGER ROAD',
                message: 'Danger road ahead. Please slow down.'
            };
        }
        if (alert.type === 'danger_area') {
            return {
                title: '⛔ DANGER AREA',
                message: alert.warningMessage || 'Warning. Danger area ahead.'
            };
        }
        if (alert.type === 'railway_gate') {
            if (alert.gateStatus && alert.gateStatus.toLowerCase() === 'closed') {
                return {
                    title: '🛑 RAILWAY GATE CLOSED',
                    message: 'Please stop. Train is expected at ' + (alert.arrivalTime || 'soon') + '.'
                };
            } else {
                return {
                    title: '🚧 RAILWAY CROSSING',
                    message: 'Railway crossing ahead. Proceed with caution.'
                };
            }
        }

        // Generic Checks LAST
        if (isCrossingAlert) return { title: 'CAUTION: PEDESTRIAN CROSSING', message: 'Please slow down' };

        return { title: 'ALERT', message: 'Caution ahead.' };
    };

    const content = getAlertContent();
    const getIcon = () => {
        if (customIcon) return customIcon;
        if (isCrossingAlert && !alert.type) return "🚸"; // Default for generic crossing

        if (alert.type === 'danger_road') return "🛣️";
        if (alert.type === 'danger_area') return "⛔";
        if (alert.type === 'railway_gate') return "🚧";
        if (alert.type === 'animal') {
            switch (alert.animalType) {
                case 'elephant': return '🐘';
                case 'leopard': return '🐆';
                case 'deer': return '🦌';
                case 'peacock': return '🦚';
                case 'boar': return '🐗';
                default: return '🐾';
            }
        }
        return "⚠️";
    };

    const icon = getIcon();

    return (
        <Animated.View
            style={[
                isCrossingAlert ? styles.crossingAlertBanner : styles.alertBanner,
                { transform: [{ translateY }] }
            ]}
            {...panResponder.panHandlers}
        >
            <View style={styles.alertContent}>
                <View style={styles.alertTextContainer}>
                    <Text style={styles.alertTitle}>{icon} {content.title}</Text>
                    <Text style={styles.alertMessage}>{content.message}</Text>
                </View>
                <TouchableOpacity onPress={dismissAlert} style={styles.alertCloseButton}>
                    <Text style={styles.alertCloseText}>✕</Text>
                </TouchableOpacity>
            </View>
            <View style={styles.swipeIndicator} />
        </Animated.View>
    );
};


const MapScreen = ({ navigation }) => {
    const [currentUser, setCurrentUser] = useState('user1');
    const [location, setLocation] = useState(null);
    const [errorMsg, setErrorMsg] = useState(null);
    const [loading, setLoading] = useState(true);

    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [selectedLocation, setSelectedLocation] = useState(null);
    const [isSearching, setIsSearching] = useState(false);

    // Routing State
    const [route, setRoute] = useState(null);
    const [alternateRoute, setAlternateRoute] = useState(null); // For comparing blocked vs new
    const [transportMode, setTransportMode] = useState('walk');
    const [isCalculatingRoute, setIsCalculatingRoute] = useState(false);
    const [showDirections, setShowDirections] = useState(false);
    const [routeAlert, setRouteAlert] = useState(null); // Warning message
    const [busStops, setBusStops] = useState([]); // Bus stops data
    const [activeAnimalAlert, setActiveAnimalAlert] = useState(null); // Animal Alert

    // Navigation Mode State
    const [isNavigating, setIsNavigating] = useState(false);
    const [liveDistance, setLiveDistance] = useState(0);
    const [liveDuration, setLiveDuration] = useState(0);
    const [offRouteCounter, setOffRouteCounter] = useState(0); // To debounce reroutes

    // Road Closures State
    const [closures, setClosures] = useState([]);
    const [warningBlocks, setWarningBlocks] = useState([]); // Non-critical incidents on route
    const [criticalBlocks, setCriticalBlocks] = useState([]); // Mandatory blocks we are avoiding

    // Crossing System State
    const [nearbyCrossing, setNearbyCrossing] = useState(null); // For Walkers
    const [activeCrossingAlert, setActiveCrossingAlert] = useState(null); // For Drivers
    const lastAlertTime = useRef(0);
    const lastAnimalAlertTime = useRef(0); // Separate cooldown for animals

    // Ref for MapView to animate changes
    const mapRef = React.useRef(null);
    const searchRequestId = useRef(0); // Track search requests to prevent race conditions

    // Help Request State
    const [helpRequests, setHelpRequests] = useState([]);
    const myHelpRequest = helpRequests.find(r => r.userId === currentUser);
    const [showHelpModal, setShowHelpModal] = useState(false);
    const [nearbyHelpAlert, setNearbyHelpAlert] = useState(null);

    useEffect(() => {
        (async () => {
            let { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                setErrorMsg('Permission to access location was denied');
                setLoading(false);
                return;
            }

            let currentLocation = await Location.getCurrentPositionAsync({});
            setLocation(currentLocation);
            setLoading(false);
        })();

        // Fetch Closures & Bus Stops
        const unsubscribeClosures = fetchClosures((data) => {
            console.log(`Loaded ${data.length} active closures`);
            setClosures(data);
        });

        const unsubscribeBusStops = fetchBusStops((data) => {
            console.log(`Loaded ${data.length} bus stops`);
            setBusStops(data);
        });

        const unsubscribeHelpRequests = subscribeToHelpRequests((data) => {
            console.log(`Loaded ${data.length} active help requests`);
            setHelpRequests(data);
        });

        return () => {
            clearInterval(locationSubscription);
            unsubscribeClosures();
            unsubscribeBusStops();
            unsubscribeHelpRequests();
        };
    }, []);

    // NAVIGATION LOOP: Updates Live Metrics & Checks Deviation
    useEffect(() => {
        if (!location) return;

        // --- SAFE CROSSING LOGIC ---
        const userPoint = { latitude: location.coords.latitude, longitude: location.coords.longitude };

        // 1. WALKER LOGIC: Check proximity to 'crossing' points
        if (transportMode === 'walk') {
            const nearestCrossing = closures.find(c => {
                if (c.type !== 'crossing') return false;
                const dist = getHaversineDistance(userPoint, { latitude: c.latitude, longitude: c.longitude });
                const inZone = dist < 30; // Within 30 meters
                if (inZone) {
                    console.log(`🚶 Walker in Crossing Zone! Distance: ${dist.toFixed(1)}m`);
                }
                return inZone;
            });
            setNearbyCrossing(nearestCrossing || null);
            setActiveCrossingAlert(null); // Walkers don't get the driver alert
        }

        // 2. DRIVER LOGIC: Check if inside 'crossing' effect area AND request is active
        else if (transportMode === 'car' || transportMode === 'bike') {
            setNearbyCrossing(null);

            const activeCrossing = closures.find(c => {
                if (c.type !== 'crossing') return false;
                // Removed !c.isRequesting check here to allow logging for ALL crossings first

                if (c.type !== 'crossing') return false;

                // Let's reuse the logic:
                const dLat = c.deltaLat || 0.0009;
                const dLng = c.deltaLng || 0.0009;

                // Quick approx: inside bounding box?
                const latDiff = Math.abs(c.latitude - userPoint.latitude);
                const lngDiff = Math.abs(c.longitude - userPoint.longitude);

                const inEffectArea = latDiff < dLat && lngDiff < dLng;

                // Detailed Logging
                if (inEffectArea) {
                    console.log(`🚗 Driver in Effect Area (Purple Zone)! Request Active: ${c.isRequesting} | LatDiff: ${latDiff.toFixed(6)} LngDiff: ${lngDiff.toFixed(6)} (Limit: ${dLat})`);
                }

                // Only return TRUE (to set activeCrossing) if Request IS Active AND In Area
                if (inEffectArea && c.isRequesting) return true;
                return false;
            });

            if (activeCrossing) {
                setActiveCrossingAlert(activeCrossing);
                // Trigger Voice if new or cooldown
                const now = Date.now();
                if (now - lastAlertTime.current > 10000) { // 10s cooldown
                    console.log("🔊 Triggering Voice Alert: Caution Crossing!");
                    Speech.speak("Caution. Pedestrian crossing ahead. Please slow down.", {
                        language: 'en',
                        pitch: 1.0,
                        rate: 0.9
                    });
                    lastAlertTime.current = now;
                }
            } else {
            }

        }

        // 3. ZONE LOGIC (Animal + Danger + Road Blocks)
        const activeZone = closures.find(c => {
            if (!['animal', 'danger_road', 'danger_area', 'block', 'road_closed', 'railway_gate'].includes(c.type)) return false;

            // --- VEHICLE FILTERING ---
            if (c.type === 'block' || c.type === 'road_closed') {
                // If affectedVehicles is defined, check if current mode is included
                if (c.affectedVehicles && Array.isArray(c.affectedVehicles)) {
                    // Map 'bus' to 'heavy' if needed, but let's stick to direct match first based on form
                    const isAffected = c.affectedVehicles.includes(transportMode) ||
                        (transportMode === 'heavy' && c.affectedVehicles.includes('heavy')) ||
                        (transportMode === 'bus' && c.affectedVehicles.includes('bus'));

                    // Debug Log
                    console.log(`[Filter] Block ${c.id}: Mode=${transportMode} Affected=${c.affectedVehicles} => IsActive? ${isAffected}`);

                    if (!isAffected) {
                        return false;
                    }
                }
            }

            // Check Time Schedule
            // Time check deferred to after zone check for debugging

            // Check Zone (Exact Polygon Intersection)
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

            // Use isPointInPolygon (imported from routeService)
            const inZone = isPointInPolygon(userPoint, corners);

            if (inZone) {
                const timeActive = isTimeActive(c.startTime, c.endTime);
                console.log(`🦄 ZONE FOUND: ${c.type} (ID: ${c.id})`);
                console.log(`   InZone: ${inZone} | TimeActive: ${timeActive}`);
                if (c.type === 'danger_road') console.log('   ⚠️ Danger Road Detected');
                if (c.type === 'danger_area') console.log(`   ⛔ Danger Area: ${c.warningMessage}`);
                if (c.type === 'railway_gate') console.log(`   🛤️ Railway Gate: Status ${c.gateStatus}`);
                return timeActive;
            }

            return false;
        });

        if (activeZone) {
            console.log("🔔 Active Zone Detected. Checking Cooldown...");

            setActiveAnimalAlert(activeZone);
            // Voice Alert with dedicated cooldown
            const now = Date.now();
            if (now - lastAnimalAlertTime.current > 15000) { // 15s cooldown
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
            // Dismiss if not in zone
            // setActiveAnimalAlert(null); // Optional: keep until manual dismiss or timeout
            // But AlertBanner auto-dismisses after 10s.
            setActiveAnimalAlert(null);
        }

        if (!isNavigating || !route) return;
        // ... (Existing Navigation Logic below) ...

        const { isOffRoute, distanceRemaining, distanceToRoute } = getNavigationMetrics(
            location,
            route.coordinates
        );

        console.log(`📍 Nav: OffRoute=${isOffRoute} DistRoute=${Math.round(distanceToRoute)}m Remaining=${distanceRemaining.toFixed(2)}km`);

        if (isOffRoute) {
            setOffRouteCounter(prev => prev + 1);
            if (offRouteCounter > 2) { // 3 strikes (approx 3-5 sec) -> Reroute
                console.log("⚠️ Deviation Detected! Recalculating...");
                setRouteAlert({ title: "Rerouting", message: "You are off route. Recalculating..." });
                calculateSmartRoute();
                setOffRouteCounter(0);
            }
        } else {
            setOffRouteCounter(0);

            // Update UI
            setLiveDistance(distanceRemaining);

            // --- Dynamic ETA Calculation ---
            // 1. Get Current Speed (m/s)
            // Location object provides 'speed' (m/s) if available.
            // If < 0 or too slow (< 0.5 m/s approx 1.8km/h), use average fallback.
            let currentSpeed = location.coords.speed; // m/s

            // Fallback Speeds (m/s)
            // Car: 40km/h ~= 11.1 m/s
            // Bike: 15km/h ~= 4.1 m/s
            // Walk: 5km/h ~= 1.4 m/s
            const fallbackSpeeds = { car: 11.1, bike: 4.1, walk: 1.4 };
            const defaultSpeed = fallbackSpeeds[transportMode] || 11.1;

            if (!currentSpeed || currentSpeed < 0.5) {
                // User is stationary or GPS not providing speed
                currentSpeed = defaultSpeed;
            }

            // 2. Calculate Live Duration
            // Time = Distance / Speed
            const timeLeftSeconds = distanceRemaining * 1000 / currentSpeed; // km -> m / m/s

            setLiveDuration(timeLeftSeconds);
        }

    }, [location, isNavigating, transportMode, closures]); // Updates whenever location, mode, or closures change

    // Calculate route when destination or transport mode changes
    useEffect(() => {
        if (selectedLocation && location) {
            calculateSmartRoute();
        }
    }, [selectedLocation, transportMode, closures]); // Re-calc if closures change too!

    const calculateSmartRoute = async () => {
        if (!location || !selectedLocation) return;
        setIsCalculatingRoute(true);
        setRouteAlert(null);
        setAlternateRoute(null);

        try {
            const origin = { latitude: location.coords.latitude, longitude: location.coords.longitude };
            const destination = { latitude: selectedLocation.latitude, longitude: selectedLocation.longitude };

            // 1. Calculate Standard Route
            const standardRoute = await getRoute(origin, destination, transportMode);

            // 2. Check Intersections & Filter
            // Filter: Auto-reroute ONLY for 'block' or 'road_closed'. 
            // Others (accident, traffic) are just warnings.
            const allIntersections = checkRouteIntersections(standardRoute.coordinates, closures);

            // FILTER HERE: Only consider blocks that affect the ACTIVE transport mode
            console.log(`🔍 [DEBUG] Current Mode: ${transportMode}`);
            const activeCriticalBlocks = allIntersections.filter(c => {
                const isActive = isClosureActiveForMode(c, transportMode);
                console.log(`   - Block ${c.id} (${c.type}): Affected=${JSON.stringify(c.affectedVehicles)} => Active? ${isActive}`);
                return (c.type === 'block' || c.type === 'road_closed') && isActive;
            });

            const warnings = allIntersections.filter(c => c.type !== 'block' && c.type !== 'road_closed');
            setWarningBlocks(warnings);
            setCriticalBlocks(activeCriticalBlocks);

            if (activeCriticalBlocks.length > 0) {
                console.log(`⚠️ Route Hits ${activeCriticalBlocks.length} Critical Blocks. Initiating Reroute...`);

                let attempt = 0;
                let validDetourFound = false;
                let currentDetour = null;
                // Accumulate polygons to avoid
                let accumulatedPolygons = createAvoidPolygons(activeCriticalBlocks);

                while (attempt < 3 && !validDetourFound) {
                    attempt++;
                    console.log(`🔄 Reroute Attempt ${attempt}...`);

                    try {
                        // Calculate Detour with current avoidance list
                        const detourRoute = await getRoute(origin, destination, transportMode, {
                            options: { avoid_polygons: { type: "MultiPolygon", coordinates: accumulatedPolygons } }
                        });

                        // Verify the NEW route
                        const detourIntersections = checkRouteIntersections(detourRoute.coordinates, closures);
                        const detourCritical = detourIntersections.filter(c => c.type === 'block' || c.type === 'road_closed');

                        if (detourCritical.length === 0) {
                            // Success! Route is clear of critical blocks
                            validDetourFound = true;
                            currentDetour = detourRoute;
                        } else {
                            // Failure: New route hit NEW blocks. Add them to list and retry.
                            console.log(`❌ Attempt ${attempt} failed. Hit ${detourCritical.length} new blocks.`);
                            const newPolygons = createAvoidPolygons(detourCritical);
                            accumulatedPolygons = [...accumulatedPolygons, ...newPolygons];
                        }
                    } catch (err) {
                        console.warn("Detour calculation failed:", err);
                        break; // Stop if API fails
                    }
                }

                if (validDetourFound && currentDetour) {
                    const timeDiff = currentDetour.duration - standardRoute.duration;
                    setRouteAlert({
                        title: "Route Optimized",
                        message: `Rerouted around ${activeCriticalBlocks.length} road block(s). (+${formatDuration(Math.abs(timeDiff))})`
                    });
                    setAlternateRoute(standardRoute);
                    setRoute(currentDetour);
                } else {
                    setRouteAlert({
                        title: "⚠️ Unavoidable Blockage",
                        message: `Could not find a completely clear path. Proceed with caution.`
                    });
                    setRoute(standardRoute);
                }

            } else {
                // No critical blocks. Check for warnings.
                if (warnings.length > 0) {
                    const firstWarning = warnings[0];
                    let warnMessage = `Route contains ${firstWarning.type}. Drive carefully.`;
                    
                    if (firstWarning.type === 'railway_gate') {
                        if (firstWarning.gateStatus && firstWarning.gateStatus.toLowerCase() === 'closed') {
                            warnMessage = `Route has a CLOSED railway gate. Train expected at ${firstWarning.arrivalTime || 'soon'}.`;
                        } else {
                            warnMessage = `Route crosses a railway gate. Proceed with caution.`;
                        }
                    } else if (firstWarning.type === 'danger_road') {
                        warnMessage = `Route contains a danger road. Drive carefully.`;
                    } else if (firstWarning.type === 'danger_area') {
                        warnMessage = `Route passes through a danger area.`;
                    } else if (firstWarning.type === 'animal') {
                        const animal = firstWarning.animalType || 'animal';
                        warnMessage = `Route crosses an ${animal} area.`;
                    }

                    setRouteAlert({
                        title: "⚠️ Caution: Incidents Ahead",
                        message: warnMessage
                    });
                }
                setRoute(standardRoute);
            }

            // Fit map
            const targetRoute = (typeof validDetourFound !== 'undefined' && validDetourFound) ? currentDetour : standardRoute;
            if (targetRoute?.coordinates?.length > 0) {
                const coordinates = targetRoute.coordinates.map(c => ({ latitude: c.latitude, longitude: c.longitude }));
                mapRef.current?.fitToCoordinates(coordinates, {
                    edgePadding: { top: 100, right: 50, bottom: 300, left: 50 },
                    animated: true,
                });
            }

        } catch (error) {
            console.error('Error calculating route:', error);
            Alert.alert("Error", "Could not calculate route");
        } finally {
            setIsCalculatingRoute(false);
        }
    };



    // Helper: Convert closures to GeoJSON Polygons (Squares/Rectangles) - ROTATED
    const createAvoidPolygons = (closureList) => {
        return closureList.map(c => {
            const dLat = c.deltaLat || 0.001;
            const dLng = c.deltaLng || 0.001;
            const rotation = c.rotation || 0;
            const center = { lat: c.latitude, lng: c.longitude };

            // Unrotated corners
            const nw = { lat: center.lat + dLat, lng: center.lng - dLng };
            const ne = { lat: center.lat + dLat, lng: center.lng + dLng };
            const se = { lat: center.lat - dLat, lng: center.lng + dLng };
            const sw = { lat: center.lat - dLat, lng: center.lng - dLng };

            const corners = [
                rotatePoint({ lat: nw.lat, lng: nw.lng }, center, rotation),
                rotatePoint({ lat: ne.lat, lng: ne.lng }, center, rotation),
                rotatePoint({ lat: se.lat, lng: se.lng }, center, rotation),
                rotatePoint({ lat: sw.lat, lng: sw.lng }, center, rotation),
                rotatePoint({ lat: nw.lat, lng: nw.lng }, center, rotation) // Close loop using NW again
            ];

            return [corners.map(p => [p.longitude, p.latitude])];
        });
    };

    const handleSearch = async (text) => {
        setSearchQuery(text);
        const currentRequestId = ++searchRequestId.current;

        if (text.length > 2) {
            setIsSearching(true);
            try {
                // Nominatim API for OpenStreetMap search
                const response = await fetch(
                    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&format=json&limit=5`,
                    {
                        headers: {
                            'User-Agent': 'RouteMeApp/1.0' // Required by Nominatim
                        }
                    }
                );
                const data = await response.json();

                // Only update if this is still the latest request
                if (currentRequestId === searchRequestId.current) {
                    setSearchResults(data);
                }
            } catch (error) {
                console.error("Search error:", error);
            } finally {
                if (currentRequestId === searchRequestId.current) {
                    setIsSearching(false);
                }
            }
        } else {
            setSearchResults([]);
            setIsSearching(false);
        }
    };

    const handleSelectLocation = (item) => {
        searchRequestId.current++; // Invalidate any pending searches
        const latitude = parseFloat(item.lat);
        const longitude = parseFloat(item.lon);

        setSelectedLocation({
            latitude,
            longitude,
            title: item.display_name
        });

        // Clear search
        setSearchQuery(item.display_name.split(',')[0]); // Keep simplified name
        setSearchResults([]);
        Keyboard.dismiss();
    };

    const handleClearSearch = () => {
        setSearchQuery('');
        setSearchResults([]);
        Keyboard.dismiss();
    };

    // Help Request Handlers
    const handleHelpRequest = () => {
        if (myHelpRequest) {
            // Cancel existing request
            Alert.alert(
                'Cancel Help Request',
                'Are you sure you want to cancel your help request?',
                [
                    { text: 'No', style: 'cancel' },
                    {
                        text: 'Yes',
                        onPress: async () => {
                            await cancelHelpRequest(myHelpRequest.id);
                        }
                    }
                ]
            );
        } else {
            // Show modal to create new request
            setShowHelpModal(true);
        }
    };

    const handleCreateHelpRequest = async (message) => {
        if (!location) return;
        try {
            await createHelpRequest({
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
                message,
                userId: currentUser // Use tracked user
            });
            Alert.alert('Help Request Sent', 'Nearby travelers will be notified of your location.');
        } catch (error) {
            Alert.alert('Error', 'Failed to send help request. Please try again.');
        }
    };

    const handleModeChange = (mode) => {
        setTransportMode(mode);
        setShowDirections(false); // Close directions when changing mode
    };

    const handleClearRoute = () => {
        setRoute(null);
        setAlternateRoute(null);
        setRouteAlert(null);
        setSelectedLocation(null);
        setSearchQuery('');
        setShowDirections(false);
        setWarningBlocks([]);

        // Zoom back to current location
        if (location) {
            mapRef.current?.animateToRegion({
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
                latitudeDelta: 0.0922,
                longitudeDelta: 0.0421,
            }, 1000);
        }
    };

    const handleShowAlternatives = async () => {
        if (!route) return;
        setIsCalculatingRoute(true);

        try {
            // We ALWAYS avoid critical blocks (Red).
            // We DO NOT force avoid warnings (Yellow) - we let the user see alternatives.
            const avoidPolygons = createAvoidPolygons(criticalBlocks);

            const origin = { latitude: location.coords.latitude, longitude: location.coords.longitude };
            const destination = { latitude: selectedLocation.latitude, longitude: selectedLocation.longitude };

            // Request 3 alternatives
            const resultRoute = await getRoute(origin, destination, transportMode, {
                options: {
                    avoid_polygons: { type: "MultiPolygon", coordinates: avoidPolygons },
                    alternative_routes: { target_count: 3 }
                }
            });

            // If alternatives exist, show them
            if (resultRoute.alternatives && resultRoute.alternatives.length > 0) {
                // Set the Main Route (Best)
                setRoute(resultRoute);

                // Alert only
                const altCount = resultRoute.alternatives.length;
                setRouteAlert({
                    title: "Routes Found",
                    message: `Found ${altCount} alternative path(s). Tap a grey line to select it.`
                });
            } else {
                Alert.alert("No Alternatives", "Only one valid path found to your destination.");
            }

            setWarningBlocks([]); // Hide the warning button as we are now exploring

        } catch (error) {
            Alert.alert("Error", "Could not calculate alternative routes.");
            console.error(error);
        } finally {
            setIsCalculatingRoute(false);
        }
    };

    const handleRequestCrossing = async () => {
        if (!nearbyCrossing) return;

        // Toggle Request State
        const isCurrentlyActive = nearbyCrossing.isRequesting;
        
        if (isCurrentlyActive && nearbyCrossing.requestingUserId !== currentUser) {
            Alert.alert("Active Request", "Another user has already requested this crossing.");
            return;
        }

        try {
            await updateClosure(nearbyCrossing.id, {
                isRequesting: !isCurrentlyActive,
                requestingUserId: !isCurrentlyActive ? currentUser : null,
                lastRequestTime: Date.now()
            });
            Alert.alert(!isCurrentlyActive ? "Crossing Requested" : "Request Cancelled",
                !isCurrentlyActive ? "Drivers near the crossing will be alerted." : "Drivers will no longer be alerted.");
        } catch (error) {
            Alert.alert("Error", "Could not send request.");
        }
    };

    if (loading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#4A90E2" />
                <Text style={styles.loadingText}>Finding your location...</Text>
            </View>
        );
    }

    if (errorMsg) {
        return (
            <View style={styles.centerContainer}>
                <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
        );
    }

    // Define the tile URL
    const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    return (
        <View style={styles.container}>
            <MapView
                ref={mapRef}
                provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
                style={styles.map}
                mapType={Platform.OS === 'ios' ? "none" : "standard"}
                initialRegion={{
                    latitude: location ? location.coords.latitude : 37.78825,
                    longitude: location ? location.coords.longitude : -122.4324,
                    latitudeDelta: 0.0922,
                    longitudeDelta: 0.0421,
                }}
                showsUserLocation={true}
                showsMyLocationButton={true}
            >
                {/* OSM Tiles for iOS only - Android uses Google Maps */}
                {Platform.OS === 'ios' && (
                    <UrlTile
                        urlTemplate={TILE_URL}
                        maximumZ={19}
                        flipY={false}
                        tileSize={256}
                        offlineMode={false}
                    />
                )}



                {/* Render Road Closures/Incidents - Polygons & Markers */}
                {closures.map((closure) => {
                    // Determine Color & Icon
                    let color = '#3498db'; // Default Blue
                    let emoji = '⚠️';

                    if (closure.type === 'block' || closure.type === 'road_closed') {
                        // Check if active for user
                        const isActive = isClosureActiveForMode(closure, transportMode);
                        if (isActive) {
                            color = '#e74c3c'; // Red (Blocked)
                            emoji = '⛔';
                        } else {
                            color = '#52c41a'; // Green (Passable)
                            emoji = '✅'; // Or keep it simple
                        }
                    } else if (closure.type === 'accident') {
                        color = '#e67e22'; // Dark Orange
                        emoji = '💥';
                    } else if (closure.type === 'traffic') {
                        color = '#f1c40f'; // Yellow
                        emoji = '⚠️';
                    } else if (closure.type === 'construction') {
                        color = '#f39c12'; // Orange
                        emoji = '🚧';
                    } else if (closure.type === 'crossing') {
                        color = '#9b59b6'; // Purple
                        emoji = '🚸';
                    } else if (closure.type === 'danger_road') {
                        color = '#f1c40f';
                        emoji = '🛣️';
                    } else if (closure.type === 'danger_area') {
                        color = '#e74c3c';
                        emoji = '⛔';
                    } else if (closure.type === 'railway_gate') {
                        color = '#c0392b';
                        emoji = '🚧';
                    } else if (closure.type === 'animal') {
                        color = '#e67e22'; // Orange/Brown
                        switch (closure.animalType) {
                            case 'elephant': emoji = '🐘'; break;
                            case 'leopard': emoji = '🐆'; break;
                            case 'deer': emoji = '🦌'; break;
                            case 'peacock': emoji = '🦚'; break;
                            case 'boar': emoji = '🐗'; break;
                            default: emoji = '🐾';
                        }
                    }

                    // Calculate dynamic bounds (default to ~100m if not set)
                    const dLat = closure.deltaLat || 0.0009;
                    const dLng = closure.deltaLng || 0.0009;
                    const rotation = closure.rotation || 0;
                    const center = { lat: closure.latitude, lng: closure.longitude };

                    // Pre-calc constants to avoid redundant lookups in loop if needed, but here simple:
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

                    if (closure.type === 'crossing') {
                        // CROSSING SPECIFIC RENDERING
                        const isWalker = transportMode === 'walk';

                        // Walker: Green Circle (Safe Zone / Detection Area)
                        if (isWalker) {
                            // Create circle as polygon for Android compatibility
                            const createCirclePolygon = (center, radiusInMeters, numPoints = 32) => {
                                const points = [];
                                const earthRadius = 6371000; // meters
                                const lat = center.latitude * Math.PI / 180;
                                const lng = center.longitude * Math.PI / 180;

                                for (let i = 0; i <= numPoints; i++) {
                                    const angle = (i * 360 / numPoints) * Math.PI / 180;
                                    const dx = radiusInMeters * Math.cos(angle);
                                    const dy = radiusInMeters * Math.sin(angle);

                                    const deltaLat = dy / earthRadius;
                                    const deltaLng = dx / (earthRadius * Math.cos(lat));

                                    const pointLat = lat + deltaLat;
                                    const pointLng = lng + deltaLng;

                                    points.push({
                                        latitude: pointLat * 180 / Math.PI,
                                        longitude: pointLng * 180 / Math.PI
                                    });
                                }
                                return points;
                            };

                            const circlePolygon = createCirclePolygon(
                                { latitude: closure.latitude, longitude: closure.longitude },
                                30 // 30m radius
                            );

                            return (
                                <React.Fragment key={closure.id}>
                                    <Polygon
                                        coordinates={circlePolygon}
                                        fillColor="rgba(46, 204, 113, 0.3)" // Green transparent
                                        strokeColor="rgba(46, 204, 113, 0.8)"
                                        strokeWidth={2}
                                    />
                                    <Marker
                                        coordinate={{ latitude: closure.latitude, longitude: closure.longitude }}
                                        title="Crossing"
                                        anchor={{ x: 0.5, y: 0.5 }}
                                    >
                                        <View style={[styles.incidentMarker, { borderColor: '#2ecc71' }]}>
                                            <Text style={styles.incidentText}>🚸</Text>
                                        </View>
                                    </Marker>
                                </React.Fragment>
                            );
                        } else {
                            // Driver: Purple Polygon (Warning Area) + Icon
                            return (
                                <React.Fragment key={closure.id}>
                                    <Polygon
                                        coordinates={corners}
                                        fillColor={`${color}66`}
                                        strokeColor={`${color}CC`}
                                        strokeWidth={2}
                                    />
                                    <Marker
                                        coordinate={{ latitude: closure.latitude, longitude: closure.longitude }}
                                        title="Crossing"
                                        anchor={{ x: 0.5, y: 0.5 }}
                                    >
                                        <View style={[styles.incidentMarker, { borderColor: color }]}>
                                            <Text style={styles.incidentText}>🚸</Text>
                                        </View>
                                    </Marker>
                                </React.Fragment>
                            );
                        }
                    }

                    return (
                        <React.Fragment key={closure.id}>
                            {/* The "Blocked Area" Visual (Standard) */}
                            <Polygon
                                coordinates={corners}
                                fillColor={`${color}66`} // 40% opacity (hex 66)
                                strokeColor={`${color}CC`} // 80% opacity
                                strokeWidth={2}
                            />

                            {/* The Icon */}
                            <Marker
                                coordinate={{
                                    latitude: closure.latitude,
                                    longitude: closure.longitude
                                }}
                                title={closure.type}
                                description={closure.description}
                                anchor={{ x: 0.5, y: 0.5 }} // Center icon in square
                            >
                                <View style={[styles.incidentMarker, { borderColor: color }]}>
                                    <Text style={styles.incidentText}>{emoji}</Text>
                                </View>
                                <Callout>
                                    <View style={styles.callout}>
                                        <Text style={[styles.calloutTitle, { color: color }]}>{closure.type ? closure.type.toUpperCase() : 'INCIDENT'}</Text>

                                        <Text style={styles.calloutLabel}>Description:</Text>
                                        <Text style={styles.calloutDesc}>{closure.description || closure.reason || 'No description provided.'}</Text>

                                        <Text style={styles.calloutLabel}>Severity:</Text>
                                        <Text style={{ color: closure.severity === 'high' ? '#e74c3c' : '#f39c12', fontWeight: 'bold' }}>
                                            {closure.severity ? closure.severity : 'High'}
                                        </Text>

                                        {closure.type === 'railway_gate' && (
                                            <>
                                                <Text style={styles.calloutLabel}>Gate Status:</Text>
                                                <Text style={{ color: closure.gateStatus === 'closed' ? '#e74c3c' : '#2ecc71', fontWeight: 'bold' }}>
                                                    {closure.gateStatus ? closure.gateStatus.toUpperCase() : 'UNKNOWN'}
                                                </Text>
                                                {closure.arrivalTime && (
                                                    <>
                                                        <Text style={styles.calloutLabel}>Train Expected At:</Text>
                                                        <Text style={styles.calloutDesc}>{closure.arrivalTime}</Text>
                                                    </>
                                                )}
                                            </>
                                        )}

                                        {closure.startTime && closure.type !== 'railway_gate' && (
                                            <Text style={styles.calloutTime}>
                                                Start: {new Date(closure.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </Text>
                                        )}
                                    </View>
                                </Callout>
                            </Marker>
                        </React.Fragment>
                    );
                })}

                {/* Render Selected Location Marker */}
                {selectedLocation && (
                    <Marker
                        coordinate={{
                            latitude: selectedLocation.latitude,
                            longitude: selectedLocation.longitude
                        }}
                        title={selectedLocation.title}
                        pinColor="red"
                    />
                )}


                {/* Previous blocked route hidden - only show optimized route */}


                {/* Render Alternative Routes (Grey) */}
                {route && route.alternatives && route.alternatives.map((alt, index) => (
                    <Polyline
                        key={`alt-${index}`}
                        coordinates={alt.coordinates}
                        strokeColor="#95a5a6" // Grey
                        strokeWidth={6}
                        tappable={true}
                        onPress={() => {
                            // Swap Main Route with this Alternative
                            const newMain = { ...alt, alternatives: [...route.alternatives] };
                            // Remove self from alternatives
                            newMain.alternatives = newMain.alternatives.filter((_, i) => i !== index);
                            // Add old main to alternatives
                            newMain.alternatives.push({ ...route, alternatives: undefined });

                            setRoute(newMain);
                            setRouteAlert({
                                title: "Route Selected",
                                message: `Switched to ${formatDuration(alt.duration)} path.`
                            });
                        }}
                    />
                ))}

                {/* Render Main Route Polyline - BLUE */}
                {route && route.coordinates && route.coordinates.length > 0 && (
                    <Polyline
                        coordinates={route.coordinates}
                        strokeColor={
                            transportMode === 'car' ? '#4A90E2' :
                                transportMode === 'walk' ? '#27ae60' :
                                    '#e67e22'
                        }
                        strokeWidth={5} // Slightly thicker to stand out
                        zIndex={10} // On top
                    />
                )}
                {/* Render Bus Stops */}
                {busStops.map((stop) => (
                    <Marker
                        key={stop.id}
                        coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
                        title="Bus Stop"
                        tracksViewChanges={false}
                    >
                        <View style={styles.busStopMarker}>
                            <Text style={{ fontSize: 20 }}>🚏</Text>
                        </View>
                    </Marker>
                ))}

                {/* Help Request Markers */}
                {helpRequests.map((request) => (
                    <Marker
                        key={request.id}
                        coordinate={{ latitude: request.latitude, longitude: request.longitude }}
                        title="Help Requested"
                        description={request.message}
                    >
                        <View style={[styles.incidentMarker, { borderColor: '#f39c12', backgroundColor: '#fff' }]}>
                            <Text style={styles.incidentText}>👋</Text>
                        </View>
                        <Callout>
                            <View style={styles.callout}>
                                <Text style={styles.calloutTitle}>🆘 Someone Needs Help!</Text>
                                <Text style={styles.calloutDescription}>{request.message}</Text>
                            </View>
                        </Callout>
                    </Marker>
                ))}

            </MapView>

            {/* Animal Alert Banner */}
            {/* Unified Alert Banner (Animal, Danger Road, Danger Area) */}
            {activeAnimalAlert && (
                <AlertBanner
                    alert={activeAnimalAlert}
                    onDismiss={() => setActiveAnimalAlert(null)}
                    isCrossingAlert={true}
                />
            )}

            {/* Alert Banner for Rerouting - Enhanced with gestures */}
            {routeAlert && (
                <AlertBanner
                    alert={routeAlert}
                    onDismiss={() => setRouteAlert(null)}
                />
            )}

            {/* Search Bar Overlay */}
            <View style={styles.searchContainer}>
                <View style={styles.searchBarRow}>
                    <View style={styles.searchInputWrapper}>
                        <TextInput
                            style={styles.searchInputInside}
                            placeholder="Search for a destination..."
                            value={searchQuery}
                            onChangeText={handleSearch}
                            autoCapitalize="none"
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity onPress={handleClearSearch} style={styles.clearSearchBtn}>
                                <Text style={styles.clearSearchText}>✕</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                    <TouchableOpacity
                        style={[styles.profileButton, { backgroundColor: currentUser === 'user1' ? '#4A90E2' : '#2ecc71' }]}
                        onPress={() => setCurrentUser(currentUser === 'user1' ? 'user2' : 'user1')}
                    >
                        <Text style={styles.profileIcon}>👤</Text>
                    </TouchableOpacity>
                </View>
                {(isSearching || isCalculatingRoute) && (
                    <ActivityIndicator style={styles.loadingIndicator} size="small" color="#4A90E2" />
                )}

                {/* Search Results List */}
                {searchResults.length > 0 && (
                    <View style={styles.resultsList}>
                        <FlatList
                            data={searchResults}
                            keyExtractor={(item) => item.place_id.toString()}
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    style={styles.resultItem}
                                    onPress={() => handleSelectLocation(item)}
                                >
                                    <Text style={styles.resultText}>{item.display_name}</Text>
                                </TouchableOpacity>
                            )}
                        />
                    </View>
                )}
            </View>

            {/* Route Summary Card (Now handles Mode Selection) */}
            {route && (
                <RouteSummaryCard
                    route={route}
                    activeMode={transportMode}
                    onModeChange={handleModeChange}
                    onClearRoute={handleClearRoute}
                    onShowDirections={() => setShowDirections(!showDirections)}
                    showDirections={showDirections}
                    hasWarnings={true} // Always show button
                    incidentsOnRoute={checkRouteIntersections(route.coordinates, closures)}
                    incidentsOnOriginalRoute={alternateRoute ? checkRouteIntersections(alternateRoute.coordinates, closures) : []}
                    onZoomToIncident={(coordinate) => {
                        mapRef.current?.animateToRegion({
                            latitude: coordinate.latitude,
                            longitude: coordinate.longitude,
                            latitudeDelta: 0.005,
                            longitudeDelta: 0.005,
                        }, 1000);
                    }}
                    // Navigation Props
                    isNavigating={isNavigating}
                    onToggleNavigation={() => {
                        if (isNavigating) {
                            setIsNavigating(false);
                            setLiveDistance(undefined);
                            setLiveDuration(undefined);
                        } else {
                            setIsNavigating(true);
                        }
                    }}
                    liveDistance={liveDistance}
                    liveDuration={liveDuration}
                    // Crossing Props
                    nearbyCrossing={nearbyCrossing}
                    onRequestCrossing={handleRequestCrossing}
                    // Help Request Props
                    activeHelpRequest={myHelpRequest}
                    onHelpRequest={handleHelpRequest}
                />
            )}

            {/* --- SAFE CROSSING UI --- */}

            {/* Floating Action Toolbar (when no route) */}
            {!route && !loading && (
                <View style={styles.floatingToolbar}>
                    {/* Crossing Request Button (gray when disabled) */}
                    <TouchableOpacity
                        style={[
                            styles.toolbarButton,
                            (transportMode === 'walk' && nearbyCrossing)
                                ? (nearbyCrossing.isRequesting 
                                    ? (nearbyCrossing.requestingUserId === currentUser ? styles.toolbarButtonActive : styles.toolbarButtonActiveOther)
                                    : styles.toolbarButtonReady)
                                : styles.toolbarButtonDisabled
                        ]}
                        onPress={(transportMode === 'walk' && nearbyCrossing) ? handleRequestCrossing : null}
                        disabled={!(transportMode === 'walk' && nearbyCrossing)}
                    >
                        <Text style={styles.toolbarIcon}>{nearbyCrossing?.isRequesting ? (nearbyCrossing.requestingUserId === currentUser ? '❌' : '⏳') : '🚸'}</Text>
                        <Text style={[
                            styles.toolbarButtonText,
                            (transportMode === 'walk' && nearbyCrossing)
                                ? styles.toolbarButtonTextActive
                                : styles.toolbarButtonTextDisabled
                        ]}>
                            {nearbyCrossing?.isRequesting ? (nearbyCrossing.requestingUserId === currentUser ? "Cancel" : "Requested") : "Cross Road"}
                        </Text>
                    </TouchableOpacity>

                    {/* Help Me Button (always available) */}
                    <TouchableOpacity
                        style={[
                            styles.toolbarButton,
                            myHelpRequest ? styles.toolbarButtonCancel : styles.toolbarButtonHelp
                        ]}
                        onPress={handleHelpRequest}
                    >
                        <Text style={styles.toolbarIcon}>{myHelpRequest ? '❌' : '👋'}</Text>
                        <Text style={styles.toolbarButtonText}>
                            {myHelpRequest ? 'Cancel Help' : 'Help Me'}
                        </Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* Driver: Crossing Alert Banner */}
            {activeCrossingAlert && (
                <AlertBanner
                    alert={{
                        title: "SLOW DOWN!",
                        message: "Pedestrians crossing ahead."
                    }}
                    onDismiss={() => setActiveCrossingAlert(false)}
                    isCrossingAlert={true}
                />
            )}

            {/* Calculating Route Overlay */}
            {isCalculatingRoute && (
                <View style={styles.calculatingOverlay}>
                    <View style={styles.calculatingCard}>
                        <ActivityIndicator size="large" color="#4A90E2" />
                        <Text style={styles.calculatingText}>{alternateRoute ? "Recalculating detour..." : "Checking for obstacles..."}</Text>
                    </View>
                </View>
            )}

            {/* Mode Selector (When no route and not calculating) */}
            {!route && !loading && (
                <View style={styles.modeSelectorContainer}>
                    <TransportModeSelector
                        activeMode={transportMode}
                        onModeChange={handleModeChange}
                    />
                </View>
            )}

            {/* Help Request Modal */}
            <HelpRequestModal
                visible={showHelpModal}
                onClose={() => setShowHelpModal(false)}
                onSubmit={handleCreateHelpRequest}
                isActive={!!myHelpRequest}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1 },
    map: { width: '100%', height: '100%' },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#f5f5f5',
    },
    loadingText: {
        marginTop: 10,
        fontSize: 16,
        color: '#333',
    },
    errorText: {
        fontSize: 16,
        color: '#e74c3c',
        textAlign: 'center',
        padding: 20,
    },

    // Alert Banner
    alertBanner: {
        position: 'absolute',
        top: 100, // Below search bar
        left: 20,
        right: 20,
        backgroundColor: '#fff9c4', // Light yellow
        borderRadius: 12,
        padding: 16,
        zIndex: 5,
        elevation: 6,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        borderLeftWidth: 4,
        borderLeftColor: '#ffc107', // Darker yellow accent
    },
    alertContent: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
    },
    alertTextContainer: {
        flex: 1,
        marginRight: 10,
    },
    alertTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#f57c00', // Orange text
        marginBottom: 4,
    },
    alertMessage: {
        fontSize: 14,
        color: '#5d4037', // Brown text
        lineHeight: 20,
    },
    alertCloseButton: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: 'rgba(0,0,0,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    alertCloseText: {
        fontSize: 18,
        color: '#5d4037',
        fontWeight: 'bold',
    },
    swipeIndicator: {
        width: 40,
        height: 4,
        backgroundColor: 'rgba(0,0,0,0.2)',
        borderRadius: 2,
        alignSelf: 'center',
        marginTop: 8,
    },
    crossingAlertBanner: {
        position: 'absolute',
        top: '40%', // Middle of screen
        left: 20,
        right: 20,
        backgroundColor: '#fff9c4', // Light yellow like other alerts
        borderRadius: 12,
        padding: 18,
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.3,
        shadowRadius: 3.84,
        borderLeftWidth: 5,
        borderLeftColor: '#f39c12', // Orange accent
        zIndex: 999,
    },
    crossingAlertIcon: {
        fontSize: 32,
        marginRight: 15,
        marginBottom: 5,
    },

    // Search Styles
    searchContainer: {
        position: 'absolute',
        top: 50,
        left: 20,
        right: 20,
        zIndex: 1,
    },
    searchInputWrapper: {
        flex: 1,
        backgroundColor: 'white',
        borderRadius: 25,
        flexDirection: 'row',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        elevation: 5,
    },
    searchInputInside: {
        flex: 1,
        padding: 15,
        fontSize: 16,
    },
    clearSearchBtn: {
        padding: 15,
        justifyContent: 'center',
        alignItems: 'center',
    },
    clearSearchText: {
        fontSize: 16,
        color: '#999',
    },
    searchBarRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    searchInput: {
        flex: 1,
        backgroundColor: 'white',
        padding: 15,
        borderRadius: 25,
        fontSize: 16,
        elevation: 5,
        shadowColor: '#000000ff',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    profileButton: {
        width: 50,
        height: 50,
        backgroundColor: 'white',
        borderRadius: 25,
        justifyContent: 'center',
        alignItems: 'center',
        marginLeft: 12, // Space between search bar and profile icon
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    profileIcon: {
        fontSize: 24,
    },
    loadingIndicator: {
        position: 'absolute',
        right: 15,
        top: 15,
    },
    resultsList: {
        backgroundColor: 'white',
        marginTop: 10,
        borderRadius: 15,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        maxHeight: 200,
    },
    resultItem: {
        padding: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#eee',
    },
    resultText: {
        fontSize: 14,
        color: '#333',
    },

    // Calculating Overlay
    calculatingOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.3)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 100,
    },
    calculatingCard: {
        backgroundColor: 'white',
        padding: 20,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        elevation: 5,
    },
    calculatingText: {
        fontWeight: '500',
    },
    // Incident Marker Styles
    incidentMarker: {
        backgroundColor: 'rgba(255, 255, 255, 0.8)',
        borderRadius: 15,
        padding: 5,
        borderWidth: 1,
        borderColor: '#e74c3c',
    },
    incidentText: {
        fontSize: 20,
    },
    callout: {
        padding: 10,
        width: 250,
    },
    calloutTitle: {
        fontWeight: 'bold',
        fontSize: 16,
        marginBottom: 5,
    },
    calloutLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: '#444',
        marginTop: 4,
    },
    calloutValue: {
        fontSize: 14,
        color: '#333',
    },
    calloutDesc: {
        fontSize: 13,
        color: '#666',
        fontStyle: 'italic',
        marginBottom: 4,
    },
    calloutTime: {
        fontSize: 11,
        color: '#999',
        marginTop: 6,
        textAlign: 'right',
    },

    // Mode Selector Overlay
    modeSelectorContainer: {
        position: 'absolute',
        bottom: 40,
        left: 20,
        right: 20,
        alignItems: 'center',
    },

    // Floating Action Toolbar (Glassmorphism)
    floatingToolbar: {
        position: 'absolute',
        bottom: 40,
        left: 20,
        right: 20,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.25)', // Glassmorphism
        backdropFilter: 'blur(10px)',
        borderRadius: 20,
        padding: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
        elevation: 8,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.3)',
    },
    toolbarButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderRadius: 15,
        marginHorizontal: 6,
        minWidth: 140,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    toolbarButtonReady: {
        backgroundColor: '#f1c40f', // Yellow - Ready to request
    },
    toolbarButtonActive: {
        backgroundColor: '#ffeaa7',
        borderColor: '#f1c40f',
    },
    toolbarButtonActiveOther: {
        backgroundColor: '#ecf0f1',
        borderColor: '#bdc3c7',
    },
    toolbarButtonDisabled: {
        backgroundColor: '#95a5a6', // Gray - Disabled
        opacity: 0.6,
    },
    toolbarButtonHelp: {
        backgroundColor: '#f39c12', // Orange - Help Me
    },
    toolbarButtonCancel: {
        backgroundColor: '#e74c3c', // Red - Cancel Help
    },
    toolbarIcon: {
        fontSize: 24,
        marginRight: 8,
    },
    toolbarButtonText: {
        color: '#fff',
        fontSize: 15,
        fontWeight: '700',
    },
    toolbarButtonTextActive: {
        color: '#fff',
    },
    toolbarButtonTextDisabled: {
        color: '#ddd',
    },

    // Old Standalone Crossing Button Styles (can be removed if not used elsewhere)
    standaloneCrossingContainer: {
        position: 'absolute',
        bottom: 120, // Above Mode Selector
        alignSelf: 'center',
        zIndex: 999,
        elevation: 10,
    },
    standaloneCrossingButton: {
        backgroundColor: '#f1c40f', // Yellow
        paddingVertical: 16,
        paddingHorizontal: 24,
        borderRadius: 30,
        flexDirection: 'row',
        alignItems: 'center',
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 5,
        borderWidth: 2,
        borderColor: '#f39c12',
    },

    // Crossing UI (Check zIndex)
    crossingContainer: {
        position: 'absolute',
        bottom: 220, // Above Route Card
        right: 20,
        zIndex: 999, // Max zIndex
        elevation: 10,
    },
    crossingButton: {
        backgroundColor: 'white',
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderRadius: 30,
        flexDirection: 'row',
        alignItems: 'center',
        // gap: 8, // Removed
        marginRight: 8, // Added
        elevation: 6,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
        borderWidth: 2,
        borderColor: '#9b59b6', // Purple
    },
    crossingButtonActive: {
        backgroundColor: '#9b59b6', // Active Purple
    },
    crossingIcon: {
        fontSize: 24,
        marginRight: 8,
    },
    crossingText: {
        fontWeight: 'bold',
        fontSize: 16,
        color: '#333',
    },

    crossingAlertBanner: {
        position: 'absolute',
        top: 180, // mid-screen prominent
        alignSelf: 'center',
        backgroundColor: '#e74c3c', // Red Warning
        padding: 15,
        borderRadius: 15,
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 999,
        elevation: 10,
        borderWidth: 3,
        borderColor: '#fff',
        width: '85%',
    },
    crossingAlertIcon: {
        fontSize: 32,
        marginRight: 15,
    },
    crossingAlertTitle: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 20,
    },
    crossingAlertText: {
        color: 'white',
        fontSize: 16,
    },
    busStopMarker: {
        backgroundColor: 'white',
        borderRadius: 15,
        padding: 4,
        elevation: 4,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        borderWidth: 1,
        borderColor: '#52c41a',
    },
});

export default MapScreen;