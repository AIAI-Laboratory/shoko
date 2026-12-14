import React from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useShoko } from '../context/ShokoContext';
import { ProjectOverview } from '../types';
import { theme } from '../theme';

export type ProjectsStackParamList = {
  ProjectsList: undefined;
  ProjectDetail: { slug: string; title: string };
};

interface Props {
  navigation: NativeStackNavigationProp<ProjectsStackParamList, 'ProjectsList'>;
}

export const ProjectsScreen: React.FC<Props> = ({ navigation }) => {
  const { projects, syncing, syncConfig, syncNow } = useShoko();

  const onRefresh = async () => {
    if (!syncConfig.url.trim()) {
      Alert.alert('WebDAV not configured', 'Open the Sync tab to connect your WebDAV server.');
      return;
    }
    try {
      await syncNow();
    } catch (err: any) {
      Alert.alert('Sync failed', err?.message || String(err));
    }
  };

  const renderItem = ({ item }: { item: ProjectOverview }) => {
    const p = item.project;
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('ProjectDetail', { slug: p.slug, title: p.title })}
      >
        <View style={styles.rowBetween}>
          <Text style={styles.title} numberOfLines={2}>
            {p.title}
          </Text>
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{p.status || 'active'}</Text>
          </View>
        </View>
        {!!p.objective && (
          <Text style={styles.objective} numberOfLines={2}>
            {p.objective}
          </Text>
        )}
        <View style={styles.statsRow}>
          {!!p.venue && <Text style={styles.statText}>{p.venue}</Text>}
          {!!p.deadline && <Text style={styles.statText}>Due {p.deadline}</Text>}
          <Text style={styles.statText}>{item.rqs.length} RQs</Text>
          <Text style={styles.statText}>{item.experiments.length} Runs</Text>
          <Text style={styles.statText}>{(p.quick_notes || []).length} Notes</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.listContent}
      data={projects}
      keyExtractor={(item) => item.project.slug}
      renderItem={renderItem}
      refreshControl={<RefreshControl refreshing={syncing} onRefresh={onRefresh} />}
      ListEmptyComponent={
        <View style={styles.emptyBox}>
          <Ionicons name="folder-open-outline" size={36} color={theme.muted} />
          <Text style={styles.emptyTitle}>No projects synced yet</Text>
          <Text style={styles.emptySub}>
            Connect your WebDAV server in the Sync tab and pull down to sync your research projects.
          </Text>
        </View>
      }
    />
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  listContent: { padding: 14, gap: 10 },
  card: {
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 6,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: theme.ink },
  statusPill: {
    backgroundColor: theme.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusText: { fontSize: 11, fontWeight: '600', color: theme.accent, textTransform: 'capitalize' },
  objective: { fontSize: 13, color: theme.muted, lineHeight: 18 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  statText: { fontSize: 12, color: theme.muted, fontWeight: '500' },
  emptyBox: { alignItems: 'center', paddingTop: 64, paddingHorizontal: 28, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: theme.ink },
  emptySub: { fontSize: 13, color: theme.muted, textAlign: 'center', lineHeight: 19 },
});
