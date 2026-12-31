import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import theme from '../../../packages/design-system/src/index';

export default function Index() {
  // Root layout redirects based on authentication state; this is only shown
  // during that check. No fake progress is displayed.
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={theme.colors.brand} />
    </View>
  );
}
