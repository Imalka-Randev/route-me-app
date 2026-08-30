import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';

const CrossingButton = ({ transportMode, nearbyCrossing, currentUser, onCrossRoad, myHelpRequest, onHelpRequest }) => {
    return (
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
                onPress={(transportMode === 'walk' && nearbyCrossing) ? onCrossRoad : null}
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
                onPress={onHelpRequest}
            >
                <Text style={styles.toolbarIcon}>{myHelpRequest ? '❌' : '👋'}</Text>
                <Text style={styles.toolbarButtonText}>
                    {myHelpRequest ? 'Cancel Help' : 'Help Me'}
                </Text>
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    floatingToolbar: {
        position: 'absolute',
        bottom: 30, // Above tab bar if any
        left: 20,
        right: 20,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: 10,
        zIndex: 10,
    },
    toolbarButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        paddingHorizontal: 15,
        borderRadius: 25,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        flex: 1, // take equal space
        marginHorizontal: 5,
    },
    toolbarButtonDisabled: {
        backgroundColor: '#ecf0f1', // light gray
    },
    toolbarButtonReady: {
        backgroundColor: '#2ecc71', // Green
    },
    toolbarButtonActive: {
        backgroundColor: '#e74c3c', // Red (Cancel)
    },
    toolbarButtonActiveOther: {
        backgroundColor: '#f39c12', // Orange (Requested by someone else)
    },
    toolbarButtonHelp: {
        backgroundColor: '#f39c12', // Orange for Help Me
    },
    toolbarButtonCancel: {
        backgroundColor: '#c0392b', // Dark Red for Cancel Help
    },
    toolbarIcon: {
        fontSize: 20,
        marginRight: 8,
    },
    toolbarButtonText: {
        fontSize: 16,
        fontWeight: 'bold',
    },
    toolbarButtonTextDisabled: {
        color: '#95a5a6',
    },
    toolbarButtonTextActive: {
        color: 'white',
    },
});

export default CrossingButton;
