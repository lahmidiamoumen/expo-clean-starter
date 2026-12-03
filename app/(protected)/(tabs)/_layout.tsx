import { NativeTabs } from 'expo-router/native-tabs';

export default function ProtectedTabsLayout() {
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="features">
        <NativeTabs.Trigger.Label>Features</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="square.grid.2x2" md="grid_view" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
