import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, PanResponder, LayoutAnimation, UIManager, Platform } from 'react-native';
import { formatDistance, formatDuration } from '../services/routeService';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}

const RouteSummaryCard = ({
    route,
    activeMode,
    onModeChange,
    onClearRoute,
    onShowDirections,
    showDirections,
    hasWarnings,
    incidentsOnRoute,
    incidentsOnOriginalRoute,
    onZoomToIncident,
    isNavigating,
    onToggleNavigation,
    liveDistance,
    liveDuration,
    nearbyCrossing, // New Prop
    onRequestCrossing, // New Prop
    activeHelpRequest, // Help Request
    onHelpRequest // Help Request Handler
}) => {
    const [isMinimized, setIsMinimized] = React.useState(false);
    const [showIncidents, setShowIncidents] = React.useState(false);

    // Layout Animation Config
    const configureAnimation = () => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    };

    // Pan Responder for Swiping
    const panResponder = React.useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: (_, gestureState) => {
                // Only trigger if vertical swipe is significant
                return Math.abs(gestureState.dy) > 10;
            },
            onPanResponderRelease: (_, gestureState) => {
                if (gestureState.dy > 50) {
                    configureAnimation();
                    setIsMinimized(true); // Swipe Down -> Minimize
                } else if (gestureState.dy < -50) {
                    configureAnimation();
                    setIsMinimized(false); // Swipe Up -> Expand
                }
            }
        })
    ).current;

    if (!route) return null;

    // Determine stats to show: Live vs Static
    const displayDistance = isNavigating && liveDistance !== undefined ? liveDistance : route.summary.distance;
    const displayDuration = isNavigating && liveDuration !== undefined ? liveDuration : route.summary.duration;

    // Calculate Arrival Time
    const arrivalTime = new Date(Date.now() + displayDuration * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const modes = [
        { id: 'car', icon: '🚗', label: 'Car' },
        { id: 'heavy', icon: '🚛', label: 'Heavy' },
        { id: 'bus', icon: '🚌', label: 'Bus' },
        { id: 'walk', icon: '🚶', label: 'Walk' },
    ];

    const renderIncidentItem = (item, index, source) => {
        let emoji = '⚠️';
        let color = '#f1c40f';
        if (item.type === 'block' || item.type === 'road_closed') { emoji = '⛔'; color = '#e74c3c'; }
        else if (item.type === 'accident') { emoji = '💥'; color = '#e67e22'; }
        else if (item.type === 'construction') { emoji = '🚧'; color = '#f39c12'; }

        return (
            <View key={`${source}-${index}`} style={styles.incidentItem}>
                <View style={styles.incidentLeft}>
                    <Text style={styles.incidentEmoji}>{emoji}</Text>
                    <View>
                        <Text style={[styles.incidentType, { color }]}>{item.type}</Text>
                        <Text style={styles.incidentDesc}>{item.description}</Text>
                    </View>
                </View>
                <TouchableOpacity
                    style={styles.lensButton}
                    onPress={() => onZoomToIncident({ latitude: item.latitude, longitude: item.longitude })}
                >
                    <Text style={styles.lensIcon}>🔍</Text>
                </TouchableOpacity>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            {/* Gesture Handle Bar (Swipe Here) */}
            <View {...panResponder.panHandlers} style={styles.handleContainer}>
                <View style={styles.handleBar} />
            </View>

            {/* Header: Navigation Control & Mode */}
            <View style={styles.header}>
                <View style={styles.modeSelector}>
                    {modes.map((m) => (
                        <TouchableOpacity
                            key={m.id}
                            style={[styles.modeBtn, activeMode === m.id && styles.activeModeBtn]}
                            onPress={() => onModeChange(m.id)}
                            disabled={isNavigating} // Lock mode while navigating
                        >
                            <Text style={styles.modeBtnText}>{m.icon}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                {/* Nav Button */}
                <TouchableOpacity
                    style={[styles.navButton, isNavigating ? styles.stopNav : styles.startNav]}
                    onPress={onToggleNavigation}
                >
                    <Text style={styles.navButtonText}>{isNavigating ? "Exit" : "Start"}</Text>
                    <Text style={styles.navIcon}>{isNavigating ? "✕" : "➤"}</Text>
                </TouchableOpacity>

                {/* Close/Clear Button (Absolute Top Right) */}
                <TouchableOpacity style={styles.closeButton} onPress={onClearRoute}>
                    <Text style={{ color: '#666', fontWeight: 'bold' }}>✕</Text>
                </TouchableOpacity>
            </View>

            {!isMinimized && (
                <>
                    {/* Stats */}
                    <View style={[styles.statsContainer, isNavigating && styles.navStats]}>
                        <View style={styles.stat}>
                            <Text style={styles.statLabel}>{isNavigating ? "Remaining" : "Distance"}</Text>
                            <Text style={styles.statValue}>{formatDistance(displayDistance)}</Text>
                        </View>
                        <View style={styles.divider} />
                        <View style={styles.stat}>
                            <Text style={styles.statLabel}>{isNavigating ? "Arrival" : "Duration"}</Text>
                            <Text style={styles.statValue}>
                                {isNavigating ? arrivalTime : formatDuration(displayDuration)}
                            </Text>
                        </View>
                    </View>

                    {/* Actions */}
                    {!isNavigating && (
                        <View style={styles.actionsContainer}>
                            {activeMode === 'walk' ? (
                                <TouchableOpacity
                                    style={[
                                        styles.button,
                                        nearbyCrossing ? styles.crossingButtonActive : styles.crossingButtonInactive
                                    ]}
                                    onPress={nearbyCrossing ? onRequestCrossing : null}
                                    activeOpacity={nearbyCrossing ? 0.7 : 1}
                                >
                                    <Text style={[
                                        styles.buttonText,
                                        nearbyCrossing ? styles.crossingButtonTextActive : styles.crossingButtonTextInactive
                                    ]}>
                                        {nearbyCrossing && nearbyCrossing.isRequesting ? "🚸 Cancel" : "🚸 Cross Road"}
                                    </Text>
                                </TouchableOpacity>
                            ) : (
                                <TouchableOpacity
                                    style={[styles.button, activeHelpRequest ? styles.helpButtonActive : styles.helpButtonInactive]}
                                    onPress={onHelpRequest}
                                >
                                    <Text style={[styles.buttonText, activeHelpRequest ? styles.helpButtonTextActive : styles.helpButtonTextInactive]}>
                                        {activeHelpRequest ? '❌ Cancel Help' : '👋 Help Me'}
                                    </Text>
                                </TouchableOpacity>
                            )}

                            <TouchableOpacity
                                style={[styles.button, styles.primaryButton]}
                                onPress={() => setShowIncidents(!showIncidents)}
                            >
                                <Text style={styles.primaryButtonText}>
                                    {showIncidents ? 'Hide Incidents' : `Incidents (${incidentsOnRoute.length})`}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Incidents List Panel */}
                    {(showIncidents || isNavigating) && !isMinimized && (
                        <ScrollView style={styles.directionsPanel} nestedScrollEnabled={true}>
                            {incidentsOnRoute.length > 0 ? (
                                <View style={styles.section}>
                                    <Text style={styles.sectionTitle}>On This Route</Text>
                                    {incidentsOnRoute.map((item, index) => renderIncidentItem(item, index, 'main'))}
                                </View>
                            ) : (
                                isNavigating && <Text style={styles.noIncidentsText}>Route is clear.</Text>
                            )}
                        </ScrollView>
                    )}
                </>
            )}

        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        position: 'absolute',
        bottom: 0, left: 0, right: 0,
        backgroundColor: 'white',
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 20,
        paddingTop: 10, // Reduced top padding for handle
        elevation: 10,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    // Handle Bar Styles
    handleContainer: {
        alignItems: 'center',
        paddingBottom: 15,
        width: '100%',
    },
    handleBar: {
        width: 40,
        height: 5,
        borderRadius: 2.5,
        backgroundColor: '#ccc',
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    closeButton: {
        padding: 8,
        backgroundColor: '#f0f4f8',
        borderRadius: 20,
        marginLeft: 8,
    },
    modeSelector: {
        flexDirection: 'row',
        backgroundColor: '#f0f4f8',
        borderRadius: 20,
        padding: 4,
    },
    modeBtn: {
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 16,
    },
    activeModeBtn: {
        backgroundColor: '#fff',
        elevation: 2,
    },
    modeBtnText: { fontSize: 18 },

    // Nav Button
    navButton: {
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 25,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 3,
        marginLeft: 10
    },
    startNav: { backgroundColor: '#2ecc71' },
    stopNav: { backgroundColor: '#e74c3c' },
    navButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16, marginRight: 5 },
    navIcon: { color: 'white', fontSize: 18 },

    routeTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#333',
    },
    statsContainer: {
        flexDirection: 'row',
        backgroundColor: '#f0f4f8',
        borderRadius: 12,
        padding: 16,
        marginBottom: 16,
    },
    navStats: {
        backgroundColor: '#e8f6f3', // Light green bg when navigating
        borderWidth: 1,
        borderColor: '#2ecc71',
    },
    stat: { flex: 1, alignItems: 'center' },
    divider: { width: 1, backgroundColor: '#ddd', marginHorizontal: 16 },
    statLabel: { fontSize: 12, color: '#666', marginBottom: 4, textTransform: 'uppercase' },
    statValue: { fontSize: 24, fontWeight: '700', color: '#2c3e50' },

    actionsContainer: {
        flexDirection: 'row',
        gap: 10,
    },
    button: {
        flex: 1, padding: 14, borderRadius: 12, alignItems: 'center',
    },
    primaryButton: { backgroundColor: '#4A90E2' },
    primaryButtonText: { color: 'white', fontSize: 15, fontWeight: '600' },
    warningButton: { backgroundColor: '#f39c12' },
    warningButtonText: { color: 'white', fontSize: 15, fontWeight: '600' },

    // Help Button Styles
    helpButtonActive: {
        backgroundColor: '#e74c3c',
        borderColor: '#c0392b',
        borderWidth: 1,
    },
    helpButtonInactive: {
        backgroundColor: '#f39c12',
        borderColor: '#e67e22',
        borderWidth: 1,
    },
    helpButtonTextActive: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 15,
    },
    helpButtonTextInactive: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 15,
    },

    // Crossing Button Styles
    crossingButtonActive: {
        backgroundColor: '#f1c40f', // Yellow for Active
        borderColor: '#f39c12',
        borderWidth: 1,
    },
    crossingButtonInactive: {
        backgroundColor: '#ecf0f1', // Light Gray
        borderColor: '#bdc3c7',
        borderWidth: 1,
    },
    crossingButtonTextActive: {
        color: '#2c3e50',
        fontWeight: 'bold',
        fontSize: 15,
    },
    crossingButtonTextInactive: {
        color: '#95a5a6', // Gray text
        fontWeight: 'bold',
        fontSize: 15,
    },

    // Incidents
    directionsPanel: { marginTop: 16, maxHeight: 200 },
    sectionTitle: { fontSize: 14, fontWeight: '700', color: '#4A90E2', marginBottom: 8 },
    incidentItem: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        backgroundColor: '#f8f9fa', padding: 12, borderRadius: 12, marginBottom: 8,
        borderLeftWidth: 4, borderLeftColor: '#f1c40f',
    },
    incidentLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    incidentEmoji: { fontSize: 20, marginRight: 10 },
    incidentType: { fontSize: 14, fontWeight: '700' },
    incidentDesc: { fontSize: 12, color: '#666' },
    lensButton: { padding: 8, backgroundColor: '#fff', borderRadius: 20, marginLeft: 8, elevation: 2 },
    lensIcon: { fontSize: 16 },

    noIncidentsText: { textAlign: 'center', color: '#999', fontStyle: 'italic', marginTop: 10 },
});

export default RouteSummaryCard;
