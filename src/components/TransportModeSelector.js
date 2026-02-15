import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';

const TransportModeSelector = ({ activeMode, onModeChange }) => {
    const modes = [
        { id: 'car', icon: '🚗', label: 'Car' },
        { id: 'heavy', icon: '🚛', label: 'Heavy' },
        { id: 'bus', icon: '🚌', label: 'Bus' },
        { id: 'walk', icon: '🚶', label: 'Walk' },
    ];

    return (
        <View style={styles.container}>
            {modes.map((mode) => (
                <TouchableOpacity
                    key={mode.id}
                    style={[
                        styles.modeButton,
                        activeMode === mode.id && styles.activeModeButton,
                    ]}
                    onPress={() => onModeChange(mode.id)}
                >
                    <Text style={styles.icon}>{mode.icon}</Text>
                    <Text
                        style={[
                            styles.label,
                            activeMode === mode.id && styles.activeLabel,
                        ]}
                    >
                        {mode.label}
                    </Text>
                </TouchableOpacity>
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        position: 'absolute',
        top: 120,
        right: 20,
        backgroundColor: 'white',
        borderRadius: 15,
        padding: 10,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    modeButton: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        borderRadius: 10,
        marginVertical: 4,
        minWidth: 100,
    },
    activeModeButton: {
        backgroundColor: '#4A90E2',
    },
    icon: {
        fontSize: 24,
        marginRight: 10,
    },
    label: {
        fontSize: 14,
        color: '#333',
        fontWeight: '500',
    },
    activeLabel: {
        color: 'white',
        fontWeight: '600',
    },
});

export default TransportModeSelector;
