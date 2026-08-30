import { useState, useEffect } from 'react';
import * as Location from 'expo-location';

export const useLocation = () => {
    const [location, setLocation] = useState(null);
    const [errorMsg, setErrorMsg] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;

        (async () => {
            let { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                if (isMounted) {
                    setErrorMsg('Permission to access location was denied');
                    setLoading(false);
                }
                return;
            }

            try {
                let currentLocation = await Location.getCurrentPositionAsync({});
                if (isMounted) {
                    setLocation(currentLocation);
                    setLoading(false);
                }
            } catch (error) {
                if (isMounted) {
                    setErrorMsg('Failed to get location');
                    setLoading(false);
                }
            }
        })();

        return () => {
            isMounted = false;
        };
    }, []);

    return { location, errorMsg, loading };
};
