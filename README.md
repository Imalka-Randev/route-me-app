# RouteMe - Smart Safety Navigation App

RouteMe is a React Native mobile application designed to enhance road safety for drivers and pedestrians in Sri Lanka. It goes beyond standard navigation by actively warning users about local hazards like animal crossings, dangerous road sections, and real-time accidents.

## 🔄 The RouteMe Ecosystem

RouteMe is the client-side application of a complete road safety platform.
*   **Mobile App (This Repo):** Used by drivers and pedestrians to navigate safely and receive alerts.
*   **Admin Dashboard (`routeAdmin`):** A web-based command center used by authorities (Road Development Authority, Police, Railway Dept) to manage road data. Incidents active in the Admin Dashboard are instantly synced to this app.

## ✨ Key Features

### 🗺️ Smart Navigation
*   **Optimal Routing:** Calculates the best route for **Cars**, **Bikes**, or **Walking**.
*   **Dynamic Rerouting:** Automatically finds a new path if the original route is blocked by a road closure or severe accident.
*   **Intelligent Route Warnings:** Instead of just generating a route, the app actively checks your intended path against the Firebase database and warns you beforehand about specific hazards (e.g., explicitly warning if a railway gate on the route is currently closed).
*   **Live Metrics:** Displays real-time distance, duration, and speed.
*   **Voice Alerts (TTS):** Uses Text-to-Speech to warn drivers without them needing to look at the screen.

### ⚠️ Advanced Safety Alerts
The app actively monitors your location and warns you about:
*   **Animal Crossings:** Specific audio/visual warnings for **Elephants, Leopards, Deer, Peacocks, and Boars**.
*   **Danger Roads / Areas:** Alerts when approaching known accident-prone areas.
*   **Railway Gates:** Seamless integration with Authority data to detect if a railway crossing is currently **Open** or **Closed**. The TTS engine dynamically announces the status and estimated train arrival time to drivers approaching the gate.
*   **Pedestrian Crossings:**
    *   **For Drivers:** Get alerted if a pedestrian is actively waiting to cross.
    *   **For Pedestrians:** "Request Crossing" button to notify nearby drivers, which automatically expires after a set time if not manually cancelled.

### 🆘 Emergency Features & User Management
*   **Multi-User Profiles:** Easily switch between User 1 (Blue) and User 2 (Green) using the profile icon to simulate different user states on the same device.
*   **Help Requests (SOS):** Users can broadcast a help request visible to other users and authorities on the map. The app tracks which user initiated the request so only they can cancel it (with built-in auto-cancellation safety nets).
*   **Active Incidents:** View real-time reports of floods, landslides, construction sites, and more.

## 🏗 Architecture & Code Structure

The application follows a highly modular architecture, separating UI components from business logic to ensure maintainability and testability.

*   `src/screens/MapScreen.js`: The main map view controller. It wires together hooks and components but contains minimal business logic.
*   `src/hooks/`: Contains all the heavy lifting and state management:
    *   `useLocation.js`: Background location tracking and permission handling.
    *   `useClosures.js`: Firebase Realtime Database listeners for live incidents.
    *   `useRouting.js`: OpenRouteService integration, alternative routes, and smart dynamic rerouting.
    *   `useProximityAlerts.js`: The "Navigation Loop" that performs spatial math to warn users about nearby hazards.
*   `src/components/`: Modular UI overlays like `AlertBanner.js`, `NavigationPanel.js`, and `CrossingButton.js`.
*   `src/utils/mapUtils.js`: Shared geometric helper functions for map calculations.

## 🛠 Tech Stack
*   **Frontend:** React Native (Expo)
*   **Maps:** `react-native-maps`
*   **Routing API:** OpenRouteService
*   **Backend:** Firebase Realtime Database
*   **Features:** Expo Location, Expo Speech (TTS)
