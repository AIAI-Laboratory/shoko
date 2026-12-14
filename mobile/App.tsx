import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { ShokoProvider } from './src/context/ShokoContext';
import { LibraryScreen, LibraryStackParamList } from './src/screens/LibraryScreen';
import { PaperDetailScreen } from './src/screens/PaperDetailScreen';
import { ProjectsScreen, ProjectsStackParamList } from './src/screens/ProjectsScreen';
import { ProjectDetailScreen } from './src/screens/ProjectDetailScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { theme } from './src/theme';

const Tab = createBottomTabNavigator();
const LibraryStack = createNativeStackNavigator<LibraryStackParamList>();
const ProjectsStack = createNativeStackNavigator<ProjectsStackParamList>();

function LibraryNavigator() {
  return (
    <LibraryStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.card },
        headerTintColor: theme.ink,
        headerShadowVisible: false,
      }}
    >
      <LibraryStack.Screen
        name="LibraryList"
        component={LibraryScreen}
        options={{ title: 'Shoko Library' }}
      />
      <LibraryStack.Screen
        name="PaperDetail"
        component={PaperDetailScreen}
        options={{ title: 'Paper Details' }}
      />
    </LibraryStack.Navigator>
  );
}

function ProjectsNavigator() {
  return (
    <ProjectsStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.card },
        headerTintColor: theme.ink,
        headerShadowVisible: false,
      }}
    >
      <ProjectsStack.Screen
        name="ProjectsList"
        component={ProjectsScreen}
        options={{ title: 'Research Projects' }}
      />
      <ProjectsStack.Screen
        name="ProjectDetail"
        component={ProjectDetailScreen}
        options={({ route }) => ({ title: route.params.title })}
      />
    </ProjectsStack.Navigator>
  );
}

export default function App() {
  return (
    <ShokoProvider>
      <NavigationContainer>
        <StatusBar style="dark" />
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: route.name === 'Sync',
            headerStyle: { backgroundColor: theme.card },
            headerTintColor: theme.ink,
            tabBarActiveTintColor: theme.accent,
            tabBarInactiveTintColor: theme.muted,
            tabBarStyle: {
              backgroundColor: theme.card,
              borderTopColor: theme.border,
            },
            tabBarIcon: ({ color, size }) => {
              const iconName: keyof typeof Ionicons.glyphMap =
                route.name === 'Library'
                  ? 'library-outline'
                  : route.name === 'Projects'
                    ? 'folder-outline'
                    : 'sync-outline';
              return <Ionicons name={iconName} size={size} color={color} />;
            },
          })}
        >
          <Tab.Screen name="Library" component={LibraryNavigator} />
          <Tab.Screen name="Projects" component={ProjectsNavigator} />
          <Tab.Screen name="Sync" component={SettingsScreen} options={{ title: 'WebDAV Sync' }} />
        </Tab.Navigator>
      </NavigationContainer>
    </ShokoProvider>
  );
}
