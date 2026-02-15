import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, KeyboardAvoidingView, Platform } from 'react-native';

const HelpRequestModal = ({ visible, onClose, onSubmit, isActive }) => {
    const [helpMessage, setHelpMessage] = useState('');

    const handleSubmit = () => {
        if (helpMessage.trim().length > 0) {
            onSubmit(helpMessage.trim());
            setHelpMessage('');
            onClose();
        }
    };

    const handleCancel = () => {
        setHelpMessage('');
        onClose();
    };

    return (
        <Modal
            visible={visible}
            transparent={true}
            animationType="fade"
            onRequestClose={onClose}
        >
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.overlay}
            >
                <View style={styles.modalContainer}>
                    <View style={styles.header}>
                        <Text style={styles.icon}>👋</Text>
                        <Text style={styles.title}>Request Help</Text>
                    </View>

                    <Text style={styles.description}>
                        Your location and message will be visible to nearby travelers within 5 meters.
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Describe your situation... (e.g., Flat tire, need assistance)"
                        placeholderTextColor="#999"
                        value={helpMessage}
                        onChangeText={setHelpMessage}
                        multiline
                        maxLength={150}
                        textAlignVertical="top"
                    />

                    <Text style={styles.charCount}>
                        {helpMessage.length}/150
                    </Text>

                    <View style={styles.buttonContainer}>
                        <TouchableOpacity
                            style={[styles.button, styles.cancelButton]}
                            onPress={handleCancel}
                        >
                            <Text style={styles.cancelButtonText}>Cancel</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.button,
                                styles.submitButton,
                                helpMessage.trim().length === 0 && styles.disabledButton
                            ]}
                            onPress={handleSubmit}
                            disabled={helpMessage.trim().length === 0}
                        >
                            <Text style={styles.submitButtonText}>Send Request</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    modalContainer: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: 'white',
        borderRadius: 20,
        padding: 24,
        elevation: 10,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    icon: {
        fontSize: 32,
        marginRight: 12,
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        color: '#2c3e50',
    },
    description: {
        fontSize: 14,
        color: '#666',
        marginBottom: 20,
        lineHeight: 20,
    },
    input: {
        backgroundColor: '#f8f9fa',
        borderRadius: 12,
        padding: 16,
        fontSize: 16,
        color: '#2c3e50',
        minHeight: 120,
        borderWidth: 1,
        borderColor: '#e0e0e0',
    },
    charCount: {
        fontSize: 12,
        color: '#999',
        textAlign: 'right',
        marginTop: 8,
        marginBottom: 20,
    },
    buttonContainer: {
        flexDirection: 'row',
        gap: 12,
    },
    button: {
        flex: 1,
        padding: 16,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cancelButton: {
        backgroundColor: '#f0f4f8',
    },
    cancelButtonText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#666',
    },
    submitButton: {
        backgroundColor: '#f39c12',
    },
    submitButtonText: {
        fontSize: 16,
        fontWeight: '700',
        color: 'white',
    },
    disabledButton: {
        backgroundColor: '#ddd',
        opacity: 0.5,
    },
});

export default HelpRequestModal;
