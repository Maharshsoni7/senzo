import { Tabs } from 'expo-router';

// No tab bar until earnings and profile (C09, C12) exist; the calendar opens from home.
export default function TabsLayout() {
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="calendar" />
    </Tabs>
  );
}
