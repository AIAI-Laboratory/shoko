import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp } from '@react-navigation/native';
import * as Sharing from 'expo-sharing';
import { WebView } from 'react-native-webview';
import { useShoko } from '../context/ShokoContext';
import { LibraryHighlight } from '../types';
import { hasLocalPDF, localUriFor } from '../storage/workspace';
import { noteColorBg, theme } from '../theme';
import { LibraryStackParamList } from './LibraryScreen';

interface Props {
  route: RouteProp<LibraryStackParamList, 'PaperDetail'>;
}

export const PaperDetailScreen: React.FC<Props> = ({ route }) => {
  const { paper } = route.params;
  const { fetchPaperPDF, getHighlights, addPaperNote, syncConfig } = useShoko();

  const [pdfCached, setPdfCached] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [pdfViewerUri, setPdfViewerUri] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<LibraryHighlight[]>([]);

  const [notePage, setNotePage] = useState('1');
  const [noteText, setNoteText] = useState('');
  const [noteComment, setNoteComment] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    (async () => {
      if (paper.pdf_file) {
        setPdfCached(await hasLocalPDF(paper.pdf_file));
      }
      setHighlights(await getHighlights(paper.id));
    })();
  }, [paper.id, paper.pdf_file, getHighlights]);

  const handleOpenPDF = async () => {
    if (!paper.pdf_file) return;
    try {
      let uri = localUriFor(`library/pdfs/${paper.pdf_file}`);
      const exists = await hasLocalPDF(paper.pdf_file);
      if (!exists) {
        if (!syncConfig.url.trim()) {
          Alert.alert('WebDAV required', 'Configure WebDAV in the Sync tab to download PDFs.');
          return;
        }
        setDownloading(true);
        uri = await fetchPaperPDF(paper.pdf_file);
        setPdfCached(true);
      }

      if (Platform.OS === 'ios') {
        setPdfViewerUri(uri);
      } else {
        // Android WebView does not natively render file:// PDFs; open in system PDF viewer
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: paper.title });
        } else {
          Alert.alert('PDF Saved', `Downloaded to ${uri}`);
        }
      }
    } catch (err: any) {
      Alert.alert('Could not open PDF', err?.message || String(err));
    } finally {
      setDownloading(false);
    }
  };

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    setSavingNote(true);
    try {
      const updated = await addPaperNote(
        paper.id,
        parseInt(notePage, 10) || 1,
        noteText,
        noteComment,
        'yellow'
      );
      setHighlights(updated);
      setNoteText('');
      setNoteComment('');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{paper.title}</Text>
      {!!paper.authors && <Text style={styles.authors}>{paper.authors}</Text>}

      <View style={styles.metaBar}>
        {!!paper.year && <Text style={styles.metaPill}>{paper.year}</Text>}
        {!!paper.venue && <Text style={styles.metaPill}>{paper.venue}</Text>}
        {!!paper.cite_key && <Text style={styles.metaPill}>@{paper.cite_key}</Text>}
      </View>

      {!!paper.pdf_file && (
        <TouchableOpacity
          style={styles.pdfButton}
          disabled={downloading}
          onPress={handleOpenPDF}
        >
          {downloading ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Ionicons
              name={pdfCached ? 'document-text' : 'cloud-download-outline'}
              size={18}
              color="#ffffff"
            />
          )}
          <Text style={styles.pdfButtonText}>
            {downloading
              ? 'Downloading PDF...'
              : pdfCached
                ? 'Open PDF (Offline Ready)'
                : 'Download & Open PDF'}
          </Text>
        </TouchableOpacity>
      )}

      {!!paper.abstract && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Abstract</Text>
          <Text style={styles.body}>{paper.abstract}</Text>
        </View>
      )}

      {!!paper.summary && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Summary</Text>
          <Text style={styles.body}>{paper.summary}</Text>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Highlights & Reading Notes ({highlights.length})</Text>
        <View style={styles.noteForm}>
          <View style={styles.noteFormRow}>
            <Text style={styles.pageLabel}>Page</Text>
            <TextInput
              value={notePage}
              onChangeText={setNotePage}
              keyboardType="number-pad"
              style={styles.pageInput}
            />
          </View>
          <TextInput
            value={noteText}
            onChangeText={setNoteText}
            placeholder="Quote or key takeaway..."
            placeholderTextColor={theme.muted}
            multiline
            style={styles.noteInput}
          />
          <TextInput
            value={noteComment}
            onChangeText={setNoteComment}
            placeholder="Optional comment..."
            placeholderTextColor={theme.muted}
            style={styles.commentInput}
          />
          <TouchableOpacity
            style={[styles.saveNoteBtn, !noteText.trim() && { opacity: 0.5 }]}
            disabled={savingNote || !noteText.trim()}
            onPress={handleAddNote}
          >
            <Text style={styles.saveNoteBtnText}>
              {savingNote ? 'Saving...' : 'Add Note (Syncs to Desktop)'}
            </Text>
          </TouchableOpacity>
        </View>

        {highlights.map((h) => (
          <View
            key={h.id}
            style={[styles.hlCard, { backgroundColor: noteColorBg[h.color] || theme.card }]}
          >
            <View style={styles.hlHeader}>
              <Text style={styles.hlPage}>p. {h.page}</Text>
              <Text style={styles.hlKind}>{h.kind}</Text>
            </View>
            <Text style={styles.hlText}>{h.text}</Text>
            {!!h.comment && <Text style={styles.hlComment}>Note: {h.comment}</Text>}
          </View>
        ))}
      </View>

      <Modal visible={!!pdfViewerUri} animationType="slide">
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {paper.title}
            </Text>
            <TouchableOpacity onPress={() => setPdfViewerUri(null)} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
          {pdfViewerUri && (
            <WebView
              source={{ uri: pdfViewerUri }}
              originWhitelist={['*']}
              allowFileAccess
              allowUniversalAccessFromFileURLs
              style={{ flex: 1 }}
            />
          )}
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  title: { fontSize: 19, fontWeight: '700', color: theme.ink, lineHeight: 25 },
  authors: { fontSize: 14, color: theme.muted },
  metaBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaPill: {
    fontSize: 12,
    color: theme.ink,
    backgroundColor: theme.subtle,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: 'hidden',
  },
  pdfButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.accent,
    paddingVertical: 12,
    borderRadius: 10,
  },
  pdfButtonText: { color: '#ffffff', fontWeight: '600', fontSize: 14 },
  section: {
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.ink },
  body: { fontSize: 14, color: theme.ink, lineHeight: 21 },
  noteForm: { gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: theme.border },
  noteFormRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pageLabel: { fontSize: 12, color: theme.muted, fontWeight: '600' },
  pageInput: {
    width: 60,
    height: 32,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 13,
    color: theme.ink,
  },
  noteInput: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    color: theme.ink,
    textAlignVertical: 'top',
  },
  commentInput: {
    height: 36,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    color: theme.ink,
  },
  saveNoteBtn: {
    backgroundColor: theme.ink,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  saveNoteBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  hlCard: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 4,
  },
  hlHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  hlPage: { fontSize: 11, fontWeight: '700', color: theme.ink },
  hlKind: { fontSize: 11, color: theme.muted, textTransform: 'capitalize' },
  hlText: { fontSize: 13, color: theme.ink, lineHeight: 19 },
  hlComment: { fontSize: 12, color: theme.muted, fontStyle: 'italic' },
  modalContainer: { flex: 1, backgroundColor: theme.card, paddingTop: 48 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    gap: 12,
  },
  modalTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: theme.ink },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  closeBtnText: { fontSize: 15, fontWeight: '600', color: theme.accent },
});
