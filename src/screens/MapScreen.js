import React, { useState, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, Platform, Keyboard, Alert } from 'react-native';
import MapView, { PROVIDER_GOOGLE, PROVIDER_DEFAULT, Marker, Polyline, Callout, Polygon, UrlTile } from 'react-native-maps';
import TransportModeSelector from '../components/TransportModeSelector';
import RouteSummaryCard from '../components/RouteSummaryCard';
import HelpRequestModal from '../components/HelpRequestModal';
import AlertBanner from '../components/AlertBanner';
import NavigationPanel from '../components/NavigationPanel';
import CrossingButton from '../components/CrossingButton';
import { useLocation } from '../hooks/useLocation';
import { useClosures } from '../hooks/useClosures';
import { useRouting } from '../hooks/useRouting';
import { useProximityAlerts } from '../hooks/useProximityAlerts';
import { checkRouteIntersections } from '../services/routeService';
import { updateClosure, createHelpRequest, cancelHelpRequest } from '../services/firebase';
import { rotatePoint, isClosureActiveForMode } from '../utils/mapUtils';

const MapScreen = ({ navigation }) => {
    const [currentUser, setCurrentUser] = useState('user1');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [selectedLocation, setSelectedLocation] = useState(null);
    const [isSearching, setIsSearching] = useState(false);
    const [transportMode, setTransportMode] = useState('walk');
    const [showDirections, setShowDirections] = useState(false);
    const [isNavigating, setIsNavigating] = useState(false);
    const [showHelpModal, setShowHelpModal] = useState(false);
    
    const mapRef = useRef(null);
    const searchRequestId = useRef(0);

    // Hooks
    const { location, errorMsg, loading } = useLocation();
    const { closures, busStops, helpRequests } = useClosures();
    
    const { 
        route, 
        alternateRoute, 
        isCalculatingRoute, 
        routeAlert, 
        setRouteAlert,
        warningBlocks, 
        criticalBlocks, 
        calculateSmartRoute, 
        handleShowAlternatives,
        clearRouteData,
        setRoute
    } = useRouting(location, selectedLocation, transportMode, closures, mapRef);

    const { 
        nearbyCrossing, 
        activeCrossingAlert, 
        setActiveCrossingAlert,
        activeAnimalAlert, 
        setActiveAnimalAlert,
        liveDistance, 
        setLiveDistance,
        liveDuration,
        setLiveDuration
    } = useProximityAlerts(location, isNavigating, transportMode, closures, route, calculateSmartRoute, setRouteAlert);

    const myHelpRequest = helpRequests.find(r => r.userId === currentUser);

    const handleSearch = async (text) => {
        setSearchQuery(text);
        const currentRequestId = ++searchRequestId.current;

        if (text.length > 2) {
            setIsSearching(true);
            try {
                const response = await fetch(
                    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&format=json&limit=5`,
                    { headers: { 'User-Agent': 'RouteMeApp/1.0' } }
                );
                const data = await response.json();
                if (currentRequestId === searchRequestId.current) {
                    setSearchResults(data);
                }
            } catch (error) {
                console.error("Search error:", error);
            } finally {
                if (currentRequestId === searchRequestId.current) setIsSearching(false);
            }
        } else {
            setSearchResults([]);
            setIsSearching(false);
        }
    };

    const handleSelectLocation = (item) => {
        searchRequestId.current++; 
        setSelectedLocation({
            latitude: parseFloat(item.lat),
            longitude: parseFloat(item.lon),
            title: item.display_name
        });
        setSearchQuery(item.display_name.split(',')[0]);
        setSearchResults([]);
        Keyboard.dismiss();
    };

    const handleClearSearch = () => {
        setSearchQuery('');
        setSearchResults([]);
        Keyboard.dismiss();
    };

    const handleHelpRequest = () => {
        if (myHelpRequest) {
            Alert.alert(
                'Cancel Help Request',
                'Are you sure you want to cancel your help request?',
                [
                    { text: 'No', style: 'cancel' },
                    { text: 'Yes', onPress: async () => await cancelHelpRequest(myHelpRequest.id) }
                ]
            );
        } else {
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
                userId: currentUser
            });
            Alert.alert('Help Request Sent', 'Nearby travelers will be notified of your location.');
        } catch (error) {
            Alert.alert('Error', 'Failed to send help request. Please try again.');
        }
    };

    const handleModeChange = (mode) => {
        setTransportMode(mode);
        setShowDirections(false);
    };

    const handleClearRoute = () => {
        clearRouteData();
        setSelectedLocation(null);
        setSearchQuery('');
        setShowDirections(false);
        if (location) {
            mapRef.current?.animateToRegion({
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
                latitudeDelta: 0.0922,
                longitudeDelta: 0.0421,
            }, 1000);
        }
    };

    const handleRequestCrossing = async () => {
        if (!nearbyCrossing) return;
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
                {Platform.OS === 'ios' && (
                    <UrlTile
                        urlTemplate={TILE_URL}
                        maximumZ={19}
                        flipY={false}
                        tileSize={256}
                        offlineMode={false}
                    />
                )}

                {closures.map((closure) => {
                    let color = '#3498db'; 
                    let emoji = '⚠️';

                    if (closure.type === 'block' || closure.type === 'road_closed') {
                        const isActive = isClosureActiveForMode(closure, transportMode);
                        if (isActive) {
                            color = '#e74c3c';
                            emoji = '⛔';
                        } else {
                            color = '#52c41a';
                            emoji = '✅'; 
                        }
                    } else if (closure.type === 'accident') { color = '#e67e22'; emoji = '💥';
                    } else if (closure.type === 'traffic') { color = '#f1c40f'; emoji = '⚠️';
                    } else if (closure.type === 'construction') { color = '#f39c12'; emoji = '🚧';
                    } else if (closure.type === 'crossing') { color = '#9b59b6'; emoji = '🚸';
                    } else if (closure.type === 'danger_road') { color = '#f1c40f'; emoji = '🛣️';
                    } else if (closure.type === 'danger_area') { color = '#e74c3c'; emoji = '⛔';
                    } else if (closure.type === 'railway_gate') { color = '#c0392b'; emoji = '🚧';
                    } else if (closure.type === 'animal') {
                        color = '#e67e22'; 
                        switch (closure.animalType) {
                            case 'elephant': emoji = '🐘'; break;
                            case 'leopard': emoji = '🐆'; break;
                            case 'deer': emoji = '🦌'; break;
                            case 'peacock': emoji = '🦚'; break;
                            case 'boar': emoji = '🐗'; break;
                            default: emoji = '🐾';
                        }
                    }

                    const dLat = closure.deltaLat || 0.0009;
                    const dLng = closure.deltaLng || 0.0009;
                    const rotation = closure.rotation || 0;
                    const center = { lat: closure.latitude, lng: closure.longitude };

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
                        const isWalker = transportMode === 'walk';
                        if (isWalker) {
                            const createCirclePolygon = (center, radiusInMeters, numPoints = 32) => {
                                const points = [];
                                const earthRadius = 6371000;
                                const lat = center.latitude * Math.PI / 180;
                                const lng = center.longitude * Math.PI / 180;

                                for (let i = 0; i <= numPoints; i++) {
                                    const angle = (i * 360 / numPoints) * Math.PI / 180;
                                    const dx = radiusInMeters * Math.cos(angle);
                                    const dy = radiusInMeters * Math.sin(angle);
                                    const deltaLat = dy / earthRadius;
                                    const deltaLng = dx / (earthRadius * Math.cos(lat));
                                    points.push({
                                        latitude: (lat + deltaLat) * 180 / Math.PI,
                                        longitude: (lng + deltaLng) * 180 / Math.PI
                                    });
                                }
                                return points;
                            };

                            const circlePolygon = createCirclePolygon(
                                { latitude: closure.latitude, longitude: closure.longitude },
                                30
                            );

                            return (
                                <React.Fragment key={closure.id}>
                                    <Polygon
                                        coordinates={circlePolygon}
                                        fillColor="rgba(46, 204, 113, 0.3)"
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
                            return (
                                <React.Fragment key={closure.id}>
                                    <Polygon coordinates={corners} fillColor={`${color}66`} strokeColor={`${color}CC`} strokeWidth={2} />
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
                            <Polygon coordinates={corners} fillColor={`${color}66`} strokeColor={`${color}CC`} strokeWidth={2} />
                            <Marker
                                coordinate={{ latitude: closure.latitude, longitude: closure.longitude }}
                                title={closure.type}
                                description={closure.description}
                                anchor={{ x: 0.5, y: 0.5 }}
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

                {selectedLocation && (
                    <Marker
                        coordinate={{ latitude: selectedLocation.latitude, longitude: selectedLocation.longitude }}
                        title={selectedLocation.title}
                        pinColor="red"
                    />
                )}

                {route && route.alternatives && route.alternatives.map((alt, index) => (
                    <Polyline
                        key={`alt-${index}`}
                        coordinates={alt.coordinates}
                        strokeColor="#95a5a6"
                        strokeWidth={6}
                        tappable={true}
                        onPress={() => {
                            const newMain = { ...alt, alternatives: [...route.alternatives] };
                            newMain.alternatives = newMain.alternatives.filter((_, i) => i !== index);
                            newMain.alternatives.push({ ...route, alternatives: undefined });
                            setRoute(newMain);
                            setRouteAlert({
                                title: "Route Selected",
                                message: `Switched to alternative path.`
                            });
                        }}
                    />
                ))}

                {route && route.coordinates && route.coordinates.length > 0 && (
                    <Polyline
                        coordinates={route.coordinates}
                        strokeColor={
                            transportMode === 'car' ? '#4A90E2' :
                                transportMode === 'walk' ? '#27ae60' :
                                    '#e67e22'
                        }
                        strokeWidth={5}
                        zIndex={10}
                    />
                )}
                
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

            {activeAnimalAlert && (
                <AlertBanner
                    alert={activeAnimalAlert}
                    onDismiss={() => setActiveAnimalAlert(null)}
                    isCrossingAlert={true}
                />
            )}

            {routeAlert && (
                <AlertBanner
                    alert={routeAlert}
                    onDismiss={() => setRouteAlert(null)}
                />
            )}

            <NavigationPanel
                searchQuery={searchQuery}
                isSearching={isSearching}
                isCalculatingRoute={isCalculatingRoute}
                searchResults={searchResults}
                currentUser={currentUser}
                onSearch={handleSearch}
                onClearSearch={handleClearSearch}
                onSelectLocation={handleSelectLocation}
                onToggleUser={() => setCurrentUser(currentUser === 'user1' ? 'user2' : 'user1')}
            />

            {route && (
                <RouteSummaryCard
                    route={route}
                    activeMode={transportMode}
                    onModeChange={handleModeChange}
                    onClearRoute={handleClearRoute}
                    onShowDirections={() => setShowDirections(!showDirections)}
                    showDirections={showDirections}
                    hasWarnings={true}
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
                    isNavigating={isNavigating}
                    onToggleNavigation={() => {
                        setIsNavigating(!isNavigating);
                        if (isNavigating) {
                            setLiveDistance(undefined);
                            setLiveDuration(undefined);
                        }
                    }}
                    liveDistance={liveDistance}
                    liveDuration={liveDuration}
                    nearbyCrossing={nearbyCrossing}
                    onRequestCrossing={handleRequestCrossing}
                    activeHelpRequest={myHelpRequest}
                    onHelpRequest={handleHelpRequest}
                />
            )}

            {!route && !loading && (
                <CrossingButton 
                    transportMode={transportMode}
                    nearbyCrossing={nearbyCrossing}
                    currentUser={currentUser}
                    myHelpRequest={myHelpRequest}
                    onCrossRoad={handleRequestCrossing}
                    onHelpRequest={handleHelpRequest}
                />
            )}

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

            {isCalculatingRoute && (
                <View style={styles.calculatingOverlay}>
                    <View style={styles.calculatingCard}>
                        <ActivityIndicator size="large" color="#4A90E2" />
                        <Text style={styles.calculatingText}>{alternateRoute ? "Recalculating detour..." : "Checking for obstacles..."}</Text>
                    </View>
                </View>
            )}

            {!route && !loading && (
                <View style={styles.modeSelectorContainer}>
                    <TransportModeSelector
                        activeMode={transportMode}
                        onModeChange={handleModeChange}
                    />
                </View>
            )}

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
        borderRadius: 15,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        elevation: 5,
    },
    calculatingText: {
        marginTop: 10,
        fontSize: 16,
        fontWeight: 'bold',
        color: '#333',
    },
    modeSelectorContainer: {
        position: 'absolute',
        bottom: 110,
        left: 20,
        right: 20,
        alignItems: 'center',
    },
    incidentMarker: {
        backgroundColor: 'white',
        borderRadius: 20,
        borderWidth: 3,
        padding: 5,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        elevation: 5,
        minWidth: 40,
        minHeight: 40,
    },
    incidentText: {
        fontSize: 18,
    },
    busStopMarker: {
        backgroundColor: 'white',
        borderRadius: 20,
        borderWidth: 2,
        borderColor: '#3498db',
        padding: 3,
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 5,
    },
    callout: {
        width: 220,
        padding: 10,
    },
    calloutTitle: {
        fontWeight: 'bold',
        fontSize: 16,
        marginBottom: 5,
    },
    calloutLabel: {
        fontSize: 12,
        color: '#7f8c8d',
        marginTop: 4,
    },
    calloutDesc: {
        fontSize: 14,
        color: '#34495e',
    },
    calloutTime: {
        fontSize: 12,
        color: '#7f8c8d',
        marginTop: 5,
        fontStyle: 'italic',
    },
});

export default MapScreen;