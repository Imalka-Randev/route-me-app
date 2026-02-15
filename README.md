# RouteMe - Smart Safety Navigation App

RouteMe is a React Native mobile application designed to enhance road safety for drivers and pedestrians in Sri Lanka. It goes beyond standard navigation by actively warning users about local hazards like animal crossings, dangerous road sections, and real-time accidents.

## 🔄 The RouteMe Ecosystem

RouteMe is the client-side application of a complete road safety platform.
*   **Mobile App (This Repo):** Used by drivers and pedestrians to navigate safely and receive alerts.
*   **Admin Dashboard (`routeAdmin`):** A web-based command center used by authorities (Road Development Authority, Police) to manage road data. Incidents active in the Admin Dashboard are instantly synced to this app.

## � Key Features

### 🗺️ Smart Navigation
*   **Optimal Routing:** Calculates the best route for **Cars**, **Bikes**, or **Walking**.
*   **Dynamic Rerouting:** Automatically finds a new path if the original route is blocked by a road closure or severe accident.
*   **Live Metrics:** Displays real-time distance, duration, and speed.
*   **Voice Alerts:** Uses Text-to-Speech to warn drivers without them needing to look at the screen.

### ⚠️ Advanced Safety Alerts
The app actively monitors your location and warns you about:
*   **Animal Crossings:** Specific audio/visual warnings for **Elephants, Leopards, Deer, Peacocks, and Boars**.
*   **Danger Roads:** Alerts when approaching known accident-prone areas.
*   **Pedestrian Crossings:**
    *   **For Drivers:** Get alerted if a pedestrian is actively waiting to cross.
    *   **For Pedestrians:** "Request Crossing" button to notify nearby drivers.

### 🆘 Emergency Features
*   **Help Requests:** Users can broadcast a help request (SOS) visible to other users and authorities on the map.
*   **Active Incidents:** View real-time reports of floods, landslides, and construction sites.

## 🛠 Tech Stack
*   **Frontend:** React Native (Expo)
*   **Maps:** `react-native-maps`
*   **Routing API:** OpenRouteService
*   **Backend:** Firebase Realtime Database
*   **Features:** Expo Location, Expo Speech (TTS)




