import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp } from '@react-navigation/native';
import { useShoko } from '../context/ShokoContext';
import { noteColorBg, theme } from '../theme';
import { ProjectsStackParamList } from './ProjectsScreen';

interface Props {
  route: RouteProp<ProjectsStackParamList, 'ProjectDetail'>;
}

export const ProjectDetailScreen: React.FC<Props> = ({ route }) => {
  const { slug } = route.params;
  const { projects, addProjectQuickNote } = useShoko();
  const overview = projects.find((p) => p.project.slug === slug);

  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  if (!overview) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Project not found.</Text>
      </View>
    );
  }

  const { project, rqs, experiments } = overview;
  const quickNotes = project.quick_notes || [];
  const deadlines = project.deadlines || [];

  const handleAddQuickNote = async () => {
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      await addProjectQuickNote(project.slug, noteText, 'yellow');
      setNoteText('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {!!project.objective && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Objective</Text>
          <Text style={styles.body}>{project.objective}</Text>
        </View>
      )}

      {/* Quick Idea Notes (Editable on Mobile -> Syncs back to Desktop) */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Idea Notes ({quickNotes.length})</Text>
        <View style={styles.noteComposer}>
          <TextInput
            value={noteText}
            onChangeText={setNoteText}
            placeholder="Capture an idea or experiment thought..."
            placeholderTextColor={theme.muted}
            multiline
            style={styles.noteInput}
          />
          <TouchableOpacity
            style={[styles.addBtn, !noteText.trim() && { opacity: 0.5 }]}
            disabled={saving || !noteText.trim()}
            onPress={handleAddQuickNote}
          >
            <Text style={styles.addBtnText}>{saving ? 'Saving...' : 'Add Note'}</Text>
          </TouchableOpacity>
        </View>
        {quickNotes.map((n) => (
          <View
            key={n.id}
            style={[styles.noteCard, { backgroundColor: noteColorBg[n.color || 'yellow'] || theme.subtle }]}
          >
            <Text style={styles.noteBody}>{n.content}</Text>
            <Text style={styles.noteMeta}>{n.created_at?.slice(0, 10)}</Text>
          </View>
        ))}
      </View>

      {/* Research Questions */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Research Questions ({rqs.length})</Text>
        {rqs.length === 0 ? (
          <Text style={styles.muted}>No research questions yet.</Text>
        ) : (
          rqs.map((rq) => (
            <View key={rq.id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>
                  {rq.id}: {rq.title}
                </Text>
                <Text style={styles.badge}>{rq.status}</Text>
              </View>
              {!!rq.conclusion && <Text style={styles.itemSub}>{rq.conclusion}</Text>}
            </View>
          ))
        )}
      </View>

      {/* Deadlines */}
      {deadlines.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Deadlines ({deadlines.length})</Text>
          {deadlines.map((d) => (
            <View key={d.id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>{d.title}</Text>
                <Text style={styles.badge}>{d.date}</Text>
              </View>
              {!!d.note && <Text style={styles.itemSub}>{d.note}</Text>}
            </View>
          ))}
        </View>
      )}

      {/* Experiments */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Experiments ({experiments.length})</Text>
        {experiments.length === 0 ? (
          <Text style={styles.muted}>No experiments recorded yet.</Text>
        ) : (
          experiments.map((exp) => (
            <View key={exp.id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>
                  {exp.starred ? '★ ' : ''}
                  {exp.name}
                </Text>
                <Text style={styles.badge}>{exp.status}</Text>
              </View>
              {exp.metrics && Object.keys(exp.metrics).length > 0 && (
                <View style={styles.metricsRow}>
                  {Object.entries(exp.metrics).map(([k, v]) => (
                    <Text key={k} style={styles.metricPill}>
                      {k}: {v}
                    </Text>
                  ))}
                </View>
              )}
              {!!exp.takeaway && <Text style={styles.itemSub}>{exp.takeaway}</Text>}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  muted: { fontSize: 13, color: theme.muted },
  section: {
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.ink },
  body: { fontSize: 14, color: theme.ink, lineHeight: 20 },
  noteComposer: { gap: 8, marginBottom: 4 },
  noteInput: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    color: theme.ink,
    textAlignVertical: 'top',
  },
  addBtn: {
    backgroundColor: theme.ink,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  addBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  noteCard: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 4,
  },
  noteBody: { fontSize: 13, color: theme.ink, lineHeight: 19 },
  noteMeta: { fontSize: 11, color: theme.muted },
  itemCard: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: theme.subtle,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: theme.ink },
  badge: { fontSize: 11, color: theme.muted, textTransform: 'capitalize' },
  itemSub: { fontSize: 12, color: theme.muted, lineHeight: 17 },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  metricPill: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.accent,
    backgroundColor: theme.accentSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
