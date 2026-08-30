import { useState, useEffect } from 'react';
import { fetchClosures, fetchBusStops, subscribeToHelpRequests } from '../services/firebase';

export const useClosures = () => {
    const [closures, setClosures] = useState([]);
    const [busStops, setBusStops] = useState([]);
    const [helpRequests, setHelpRequests] = useState([]);

    useEffect(() => {
        // Fetch Closures
        const unsubscribeClosures = fetchClosures((data) => {
            console.log(`Loaded ${data.length} active closures`);
            setClosures(data);
        });

        // Fetch Bus Stops
        const unsubscribeBusStops = fetchBusStops((data) => {
            console.log(`Loaded ${data.length} bus stops`);
            setBusStops(data);
        });

        // Fetch Help Requests
        const unsubscribeHelpRequests = subscribeToHelpRequests((data) => {
            console.log(`Loaded ${data.length} active help requests`);
            setHelpRequests(data);
        });

        return () => {
            unsubscribeClosures();
            unsubscribeBusStops();
            unsubscribeHelpRequests();
        };
    }, []);

    return { closures, busStops, helpRequests };
};
