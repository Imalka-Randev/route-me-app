import { useState, useEffect } from 'react';
import { Alert } from 'react-native';
import { getRoute, checkRouteIntersections, formatDuration } from '../services/routeService';
import { isClosureActiveForMode, createAvoidPolygons } from '../utils/mapUtils';

export const useRouting = (location, selectedLocation, transportMode, closures, mapRef) => {
    const [route, setRoute] = useState(null);
    const [alternateRoute, setAlternateRoute] = useState(null); // For comparing blocked vs new
    const [isCalculatingRoute, setIsCalculatingRoute] = useState(false);
    const [routeAlert, setRouteAlert] = useState(null); // Warning message
    const [warningBlocks, setWarningBlocks] = useState([]); // Non-critical incidents on route
    const [criticalBlocks, setCriticalBlocks] = useState([]); // Mandatory blocks we are avoiding

    useEffect(() => {
        if (selectedLocation && location) {
            calculateSmartRoute();
        }
    }, [selectedLocation, transportMode, closures]);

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
            const allIntersections = checkRouteIntersections(standardRoute.coordinates, closures);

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
                let accumulatedPolygons = createAvoidPolygons(activeCriticalBlocks);

                while (attempt < 3 && !validDetourFound) {
                    attempt++;
                    console.log(`🔄 Reroute Attempt ${attempt}...`);

                    try {
                        const detourRoute = await getRoute(origin, destination, transportMode, {
                            options: { avoid_polygons: { type: "MultiPolygon", coordinates: accumulatedPolygons } }
                        });

                        const detourIntersections = checkRouteIntersections(detourRoute.coordinates, closures);
                        const detourCritical = detourIntersections.filter(c => c.type === 'block' || c.type === 'road_closed');

                        if (detourCritical.length === 0) {
                            validDetourFound = true;
                            currentDetour = detourRoute;
                        } else {
                            console.log(`❌ Attempt ${attempt} failed. Hit ${detourCritical.length} new blocks.`);
                            const newPolygons = createAvoidPolygons(detourCritical);
                            accumulatedPolygons = [...accumulatedPolygons, ...newPolygons];
                        }
                    } catch (err) {
                        console.warn("Detour calculation failed:", err);
                        break; 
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

    const handleShowAlternatives = async () => {
        if (!route) return;
        setIsCalculatingRoute(true);

        try {
            const avoidPolygons = createAvoidPolygons(criticalBlocks);
            const origin = { latitude: location.coords.latitude, longitude: location.coords.longitude };
            const destination = { latitude: selectedLocation.latitude, longitude: selectedLocation.longitude };

            const resultRoute = await getRoute(origin, destination, transportMode, {
                options: {
                    avoid_polygons: { type: "MultiPolygon", coordinates: avoidPolygons },
                    alternative_routes: { target_count: 3 }
                }
            });

            if (resultRoute.alternatives && resultRoute.alternatives.length > 0) {
                setRoute(resultRoute);
                const altCount = resultRoute.alternatives.length;
                setRouteAlert({
                    title: "Routes Found",
                    message: `Found ${altCount} alternative path(s). Tap a grey line to select it.`
                });
            } else {
                Alert.alert("No Alternatives", "Only one valid path found to your destination.");
            }

            setWarningBlocks([]); 

        } catch (error) {
            Alert.alert("Error", "Could not calculate alternative routes.");
            console.error(error);
        } finally {
            setIsCalculatingRoute(false);
        }
    };

    const clearRouteData = () => {
        setRoute(null);
        setAlternateRoute(null);
        setRouteAlert(null);
        setWarningBlocks([]);
    };

    return { 
        route, 
        setRoute,
        alternateRoute, 
        isCalculatingRoute, 
        routeAlert, 
        setRouteAlert,
        warningBlocks, 
        criticalBlocks, 
        calculateSmartRoute, 
        handleShowAlternatives,
        clearRouteData
    };
};
