import React from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { Home, Bot, FolderGit2, TerminalSquare, Database } from 'lucide-react-native';
import { useI18n } from '../../src/i18n';
import { colors, typeScale, theme } from '../../src/theme';

/**
 * The five tabs the master prompt asks for (§4.1): Home, Agents, Projects,
 * Terminal, Memory. Settings is not one of them; it sits behind the avatar on
 * Home, because the prompt's fifth slot is Memory.
 */
function TabIcon({ children }: { children: React.ReactNode }) {
  return <View style={{ alignItems: 'center', justifyContent: 'center', height: 26 }}>{children}</View>;
}

export default function TabsLayout() {
  const { t } = useI18n();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.bgSecondary,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontFamily: theme.fonts.interfaceMedium,
          fontSize: 10,
        },
        // Five tabs on a narrow phone: give each one an equal share and keep the
        // label inside it, so the fifth does not get clipped at the edge.
        tabBarItemStyle: { flex: 1, paddingHorizontal: 0 },
        tabBarLabelPosition: 'below-icon',
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t('nav_home'),
          tabBarIcon: ({ color }) => (
            <TabIcon>
              <Home size={20} color={String(color ?? '#9BA9BB')} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="agents"
        options={{
          title: t('nav_agents'),
          tabBarIcon: ({ color }) => (
            <TabIcon>
              <Bot size={20} color={String(color ?? '#9BA9BB')} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="projects"
        options={{
          title: t('nav_projects'),
          tabBarIcon: ({ color }) => (
            <TabIcon>
              <FolderGit2 size={20} color={String(color ?? '#9BA9BB')} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="terminal"
        options={{
          title: t('nav_terminal'),
          tabBarIcon: ({ color }) => (
            <TabIcon>
              <TerminalSquare size={20} color={String(color ?? '#9BA9BB')} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="memory"
        options={{
          title: t('nav_memory'),
          tabBarIcon: ({ color }) => (
            <TabIcon>
              <Database size={20} color={String(color ?? '#9BA9BB')} />
            </TabIcon>
          ),
        }}
      />
    </Tabs>
  );
}
