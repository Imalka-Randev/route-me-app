import React from 'react';
import { View, TextInput, TouchableOpacity, Text, FlatList, ActivityIndicator, StyleSheet } from 'react-native';

const NavigationPanel = ({ 
    searchQuery, 
    isSearching, 
    isCalculatingRoute, 
    searchResults, 
    currentUser, 
    onSearch, 
    onClearSearch, 
    onSelectLocation, 
    onToggleUser 
}) => {
    return (
        <View style={styles.searchContainer}>
            <View style={styles.searchBarRow}>
                <View style={styles.searchInputWrapper}>
                    <TextInput
                        style={styles.searchInputInside}
                        placeholder="Search for a destination..."
                        value={searchQuery}
                        onChangeText={onSearch}
                        autoCapitalize="none"
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={onClearSearch} style={styles.clearSearchBtn}>
                            <Text style={styles.clearSearchText}>✕</Text>
                        </TouchableOpacity>
                    )}
                </View>
                <TouchableOpacity
                    style={[styles.profileButton, { backgroundColor: currentUser === 'user1' ? '#4A90E2' : '#2ecc71' }]}
                    onPress={onToggleUser}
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
                                onPress={() => onSelectLocation(item)}
                            >
                                <Text style={styles.resultText}>{item.display_name}</Text>
                            </TouchableOpacity>
                        )}
                        keyboardShouldPersistTaps="handled"
                    />
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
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
});

export default NavigationPanel;
