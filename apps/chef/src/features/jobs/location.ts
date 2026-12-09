import * as Location from 'expo-location';

/** Foreground only, never stored on the phone (business rules §3). Null if the chef says no. */
export async function readLocationOnce() {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}
