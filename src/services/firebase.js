import { initializeApp } from 'firebase/app';
import { getDatabase, ref, onValue, update, set } from 'firebase/database';

// TODO: Replace with your specific Firebase configuration
const firebaseConfig = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    databaseURL: process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID
};

let app;
let db;

try {
    app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    console.log("✅ Mobile Firebase initialized");
} catch (error) {
    console.error("❌ Mobile Firebase init failed:", error);
}

/**
 * Fetch active road closures
 * @param {function} callback - Function to call with array of closures
 * @returns {function} Unsubscribe function
 */
export const fetchClosures = (callback) => {
    if (!db) return () => { };

    const closuresRef = ref(db, 'closures');
    return onValue(closuresRef, (snapshot) => {
        const data = snapshot.val();
        const activeClosures = [];

        if (data) {
            Object.keys(data).forEach(key => {
                const closure = data[key];
                if (closure.active) {
                    activeClosures.push({
                        id: key,
                        latitude: parseFloat(closure.lat),
                        longitude: parseFloat(closure.lng),
                        description: closure.description,
                        type: closure.type,
                        reason: closure.reason,
                        severity: closure.severity,
                        startTime: closure.startTime,
                        deltaLat: closure.deltaLat,
                        deltaLng: closure.deltaLng,
                        rotation: closure.rotation || 0,
                        isRequesting: closure.isRequesting || false, // Crossing Request State
                        lastRequestTime: closure.lastRequestTime || 0,
                        animalType: closure.animalType,
                        endTime: closure.endTime,
                        sensitivity: closure.sensitivity,
                        gateStatus: closure.gateStatus,
                        arrivalTime: closure.arrivalTime,
                        affectedVehicles: closure.affectedVehicles || [] // Ensure it exists
                    });
                }
            });
        }
        callback(activeClosures);
    }, (error) => {
        console.error("Error fetching closures:", error);
        callback([]);
    });
};

/**
 * Update an existing closure (e.g., for crossing requests)
 */
export const updateClosure = async (id, updates) => {
    if (!db) return;
    try {
        const closureRef = ref(db, `closures/${id}`);
        await update(closureRef, updates);
        console.log(`Updated closure ${id}`);
    } catch (error) {
        console.error("Error updating closure:", error);
    }
};

/**
 * Fetch all bus stops
 * @param {function} callback - Function to call with array of bus stops
 * @returns {function} Unsubscribe function
 */
export const fetchBusStops = (callback) => {
    if (!db) return () => { };

    const busStopsRef = ref(db, 'busstops');
    return onValue(busStopsRef, (snapshot) => {
        const data = snapshot.val();
        const busStops = [];

        if (data) {
            Object.keys(data).forEach(key => {
                const stop = data[key];
                busStops.push({
                    id: key,
                    latitude: parseFloat(stop.lat),
                    longitude: parseFloat(stop.lng),
                    timestamp: stop.timestamp
                });
            });
        }
        callback(busStops);
    }, (error) => {
        console.error("Error fetching bus stops:", error);
        callback([]);
    });
};

/**
 * Create a help request
 * @param {object} requestData - { latitude, longitude, message, userId }
 */
export const createHelpRequest = async (requestData) => {
    if (!db) return;
    try {
        const requestId = Date.now().toString();
        const helpRequestRef = ref(db, `helpRequests/${requestId}`);
        await set(helpRequestRef, {
            ...requestData,
            active: true,
            timestamp: Date.now(),
            id: requestId
        });
        console.log('Help request created:', requestId);
        return requestId;
    } catch (error) {
        console.error('Error creating help request:', error);
        throw error;
    }
};

/**
 * Fetch active help requests
 * @param {function} callback - Function to call with array of help requests
 * @returns {function} Unsubscribe function
 */
export const subscribeToHelpRequests = (callback) => {
    if (!db) return () => { };

    const helpRequestsRef = ref(db, 'helpRequests');
    return onValue(helpRequestsRef, (snapshot) => {
        const data = snapshot.val();
        const activeRequests = [];

        if (data) {
            Object.keys(data).forEach(key => {
                const request = data[key];
                if (request.active) {
                    activeRequests.push({
                        id: key,
                        latitude: parseFloat(request.latitude),
                        longitude: parseFloat(request.longitude),
                        message: request.message,
                        userId: request.userId,
                        timestamp: request.timestamp
                    });
                }
            });
        }
        callback(activeRequests);
    }, (error) => {
        console.warn('Warning fetching help requests (check Firebase rules):', error);
        callback([]);
    });
};

/**
 * Cancel a help request (set active to false)
 */
export const cancelHelpRequest = async (requestId) => {
    if (!db) return;
    try {
        const helpRequestRef = ref(db, `helpRequests/${requestId}`);
        await update(helpRequestRef, { active: false });
        console.log(`Cancelled help request ${requestId}`);
    } catch (error) {
        console.error('Error cancelling help request:', error);
    }
};
