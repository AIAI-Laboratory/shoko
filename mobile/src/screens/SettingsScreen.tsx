import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useShoko } from '../context/ShokoContext';
import { theme } from '../theme';

export const SettingsScreen: React.FC = () => {
  const {
    syncConfig,
    syncing,
    lastReport,
    library,
    projects,
    updateSyncConfig,
    verifyConnection,
    syncNow,
  } = useShoko();

  const [url, setUrl] = useState(syncConfig.url);
  const [username, setUsername] = useState(syncConfig.username);
  const [password, setPassword] = useState(syncConfig.password);
  const [showPass, setShowPass] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setUrl(syncConfig.url);
    setUsername(syncConfig.username);
    setPassword(syncConfig.password);
  }, [syncConfig.url, syncConfig.username, syncConfig.password]);

  const currentCfg = () => ({
    url: url.trim(),
    username: username.trim(),
    password,
    lastSyncAt: syncConfig.lastSyncAt,
  });

  const handleSave = async () => {
    await updateSyncConfig(currentCfg());
    setStatusMsg({ ok: true, text: 'WebDAV credentials saved securely on device.' });
  };

  const handleVerify = async () => {
    const cfg = currentCfg();
    if (!cfg.url) {
      setStatusMsg({ ok: false, text: 'Enter a WebDAV URL first.' });
      return;
    }
    setVerifying(true);
    setStatusMsg(null);
    try {
      await updateSyncConfig(cfg);
      const msg = await verifyConnection(cfg);
      setStatusMsg({ ok: true, text: msg });
    } catch (err: any) {
      setStatusMsg({ ok: false, text: err?.message || String(err) });
    } finally {
      setVerifying(false);
    }
  };

  const handleSync = async () => {
    const cfg = currentCfg();
    if (!cfg.url) {
      setStatusMsg({ ok: false, text: 'Enter a WebDAV URL first.' });
      return;
    }
    setStatusMsg(null);
    try {
      await updateSyncConfig(cfg);
      const rep = await syncNow(cfg);
      setStatusMsg({
        ok: true,
        text: `Synced: ↑${rep.uploaded} uploaded, ↓${rep.downloaded} downloaded, ⇄${rep.merged} merged, ${rep.skipped} unchanged.`,
      });
    } catch (err: any) {
      setStatusMsg({ ok: false, text: err?.message || String(err) });
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Ionicons name="cloud-outline" size={20} color={theme.accent} />
          <Text style={styles.cardTitle}>Shoko Workspace Sync (WebDAV)</Text>
        </View>
        <Text style={styles.desc}>
          Use the same WebDAV folder configured in Shoko Desktop (Settings → Shoko Workspace Sync)
          to keep your Projects, Library, and PDF Notes in sync. PDFs download on demand when opened.
        </Text>

        <Text style={styles.label}>WebDAV URL</Text>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://app.koofr.net/dav/Koofr/shoko/"
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={styles.input}
        />

        <Text style={styles.label}>Username</Text>
        <TextInput
          value={username}
          onChangeText={setUsername}
          placeholder="you@example.com"
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <Text style={styles.label}>Password / App Password</Text>
        <View style={styles.passRow}>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={theme.muted}
            secureTextEntry={!showPass}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { flex: 1, marginBottom: 0 }]}
          />
          <TouchableOpacity onPress={() => setShowPass(!showPass)} style={styles.eyeBtn}>
            <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color={theme.muted} />
          </TouchableOpacity>
        </View>

        <View style={styles.btnRow}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={handleSave}>
            <Text style={styles.secondaryBtnText}>Save</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            disabled={verifying}
            onPress={handleVerify}
          >
            <Text style={styles.secondaryBtnText}>
              {verifying ? 'Verifying...' : 'Verify Server'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, syncing && { opacity: 0.7 }]}
          disabled={syncing}
          onPress={handleSync}
        >
          {syncing ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Ionicons name="sync" size={18} color="#ffffff" />
          )}
          <Text style={styles.primaryBtnText}>
            {syncing ? 'Syncing Workspace...' : 'Sync Workspace Now'}
          </Text>
        </TouchableOpacity>

        {statusMsg && (
          <View
            style={[
              styles.alertBox,
              statusMsg.ok ? styles.alertOk : styles.alertErr,
            ]}
          >
            <Text style={statusMsg.ok ? styles.alertOkText : styles.alertErrText}>
              {statusMsg.text}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Local Cache Summary</Text>
        <View style={styles.statLine}>
          <Text style={styles.statLabel}>Synced Projects</Text>
          <Text style={styles.statValue}>{projects.length}</Text>
        </View>
        <View style={styles.statLine}>
          <Text style={styles.statLabel}>Synced Papers</Text>
          <Text style={styles.statValue}>{library.papers.length}</Text>
        </View>
        <View style={styles.statLine}>
          <Text style={styles.statLabel}>Last Sync</Text>
          <Text style={styles.statValue}>
            {syncConfig.lastSyncAt
              ? new Date(syncConfig.lastSyncAt).toLocaleString()
              : 'Never'}
          </Text>
        </View>
        {lastReport && lastReport.warnings.length > 0 && (
          <Text style={styles.warnText}>
            Warnings: {lastReport.warnings.join('; ')}
          </Text>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 14, gap: 14, paddingBottom: 40 },
  card: {
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: theme.ink },
  desc: { fontSize: 12.5, color: theme.muted, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '600', color: theme.ink, marginTop: 2 },
  input: {
    height: 40,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13.5,
    color: theme.ink,
    backgroundColor: '#ffffff',
  },
  passRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyeBtn: {
    height: 40,
    width: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    backgroundColor: theme.subtle,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '600', color: theme.ink },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 10,
    backgroundColor: theme.accent,
    marginTop: 2,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  alertBox: { padding: 10, borderRadius: 8, borderWidth: 1 },
  alertOk: { backgroundColor: theme.emeraldSoft, borderColor: '#a7f3d0' },
  alertErr: { backgroundColor: theme.roseSoft, borderColor: '#fecdd3' },
  alertOkText: { fontSize: 12.5, color: theme.emerald },
  alertErrText: { fontSize: 12.5, color: theme.rose },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: theme.subtle,
  },
  statLabel: { fontSize: 13, color: theme.muted },
  statValue: { fontSize: 13, fontWeight: '600', color: theme.ink },
  warnText: { fontSize: 12, color: theme.amber, marginTop: 4 },
});
