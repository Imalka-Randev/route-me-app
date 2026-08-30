import React, { useRef, useEffect } from 'react';
import { View, Text, StyleSheet, Animated, PanResponder, TouchableOpacity } from 'react-native';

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

const styles = StyleSheet.create({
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
});

export default AlertBanner;
