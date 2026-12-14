import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useShoko } from '../context/ShokoContext';
import { LibraryPaper } from '../types';
import { theme } from '../theme';

export type LibraryStackParamList = {
  LibraryList: undefined;
  PaperDetail: { paper: LibraryPaper };
};

interface Props {
  navigation: NativeStackNavigationProp<LibraryStackParamList, 'LibraryList'>;
}

export const LibraryScreen: React.FC<Props> = ({ navigation }) => {
  const { library, syncing, syncConfig, syncNow } = useShoko();
  const [query, setQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return library.papers.filter((p) => {
      if (selectedFolder !== 'ALL' && p.folder_id !== selectedFolder) return false;
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.authors || '').toLowerCase().includes(q) ||
        (p.venue || '').toLowerCase().includes(q) ||
        (p.cite_key || '').toLowerCase().includes(q) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [library.papers, query, selectedFolder]);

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

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <Ionicons name="search" size={16} color={theme.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search title, authors, venue, tags..."
          placeholderTextColor={theme.muted}
          style={styles.searchInput}
          clearButtonMode="while-editing"
        />
      </View>

      {library.folders.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.folderBar}
        >
          <TouchableOpacity
            onPress={() => setSelectedFolder('ALL')}
            style={[styles.chip, selectedFolder === 'ALL' && styles.chipActive]}
          >
            <Text style={[styles.chipText, selectedFolder === 'ALL' && styles.chipTextActive]}>
              All ({library.papers.length})
            </Text>
          </TouchableOpacity>
          {library.folders.map((f) => (
            <TouchableOpacity
              key={f.id}
              onPress={() => setSelectedFolder(f.id)}
              style={[styles.chip, selectedFolder === f.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, selectedFolder === f.id && styles.chipTextActive]}>
                {f.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="library-outline" size={36} color={theme.muted} />
            <Text style={styles.emptyTitle}>
              {library.papers.length === 0 ? 'No papers synced yet' : 'No matching papers'}
            </Text>
            <Text style={styles.emptySub}>
              {library.papers.length === 0
                ? 'Configure WebDAV in the Sync tab and pull to sync your Shoko Library.'
                : 'Try a different search query or collection filter.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('PaperDetail', { paper: item })}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.title} numberOfLines={2}>
                {item.title || '(Untitled Paper)'}
              </Text>
              {!!item.pdf_file && (
                <View style={styles.pdfBadge}>
                  <Ionicons name="document-text-outline" size={12} color={theme.accent} />
                  <Text style={styles.pdfBadgeText}>PDF</Text>
                </View>
              )}
            </View>
            {!!item.authors && (
              <Text style={styles.authors} numberOfLines={1}>
                {item.authors}
              </Text>
            )}
            <View style={styles.metaRow}>
              {!!item.year && <Text style={styles.metaText}>{item.year}</Text>}
              {!!item.venue && (
                <Text style={styles.metaText} numberOfLines={1}>
                  · {item.venue}
                </Text>
              )}
            </View>
            {item.tags && item.tags.length > 0 && (
              <View style={styles.tagRow}>
                {item.tags.slice(0, 4).map((t) => (
                  <View key={t} style={styles.tag}>
                    <Text style={styles.tagText}>#{t}</Text>
                  </View>
                ))}
              </View>
            )}
          </TouchableOpacity>
        )}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.ink },
  folderBar: { paddingHorizontal: 14, paddingBottom: 8, gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: theme.subtle,
    borderWidth: 1,
    borderColor: theme.border,
  },
  chipActive: { backgroundColor: theme.ink, borderColor: theme.ink },
  chipText: { fontSize: 12, fontWeight: '500', color: theme.ink },
  chipTextActive: { color: '#ffffff' },
  listContent: { padding: 14, paddingTop: 6, gap: 10 },
  card: {
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 4,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '600', color: theme.ink, lineHeight: 20 },
  pdfBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pdfBadgeText: { fontSize: 11, fontWeight: '600', color: theme.accent },
  authors: { fontSize: 13, color: theme.muted },
  metaRow: { flexDirection: 'row', gap: 4, marginTop: 2 },
  metaText: { fontSize: 12, color: theme.muted },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  tag: { backgroundColor: theme.subtle, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5 },
  tagText: { fontSize: 11, color: theme.muted },
  emptyBox: { alignItems: 'center', paddingTop: 64, paddingHorizontal: 28, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: theme.ink },
  emptySub: { fontSize: 13, color: theme.muted, textAlign: 'center', lineHeight: 19 },
});
