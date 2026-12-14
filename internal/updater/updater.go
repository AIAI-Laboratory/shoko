package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
)

const repository = "https://github.com/AIAI-Laboratory/shoko"
const latestRelease = "https://api.github.com/repos/AIAI-Laboratory/shoko/releases/latest"
const maxImageSize = 512 << 20

var stableVersion = regexp.MustCompile(`^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`)

type Status struct {
	CurrentVersion   string `json:"currentVersion"`
	AvailableVersion string `json:"availableVersion"`
	ReleaseURL       string `json:"releaseUrl"`
	Ready            bool   `json:"ready"`
	Supported        bool   `json:"supported"`
}

type asset struct {
	Name   string `json:"name"`
	State  string `json:"state"`
	URL    string `json:"browser_download_url"`
	Size   int64  `json:"size"`
	Digest string `json:"digest"`
}

type release struct {
	Tag        string  `json:"tag_name"`
	Draft      bool    `json:"draft"`
	Prerelease bool    `json:"prerelease"`
	Assets     []asset `json:"assets"`
}

type candidate struct {
	version string
	asset   asset
}

type Updater struct {
	mu        sync.Mutex
	client    *http.Client
	ctx       context.Context
	cancel    context.CancelFunc
	install   *installation
	available *candidate
	staged    string
}

func New() *Updater {
	ctx, cancel := context.WithCancel(context.Background())
	return &Updater{
		ctx: ctx, cancel: cancel,
		client: &http.Client{
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 5 || req.URL.Scheme != "https" || req.URL.User != nil || req.URL.Port() != "" {
					return errors.New("refused an unexpected update download redirect")
				}
				switch req.URL.Hostname() {
				case "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com":
					return nil
				}
				return errors.New("refused a download outside GitHub")
			},
		},
	}
}

func (u *Updater) Check() (Status, error) {
	u.mu.Lock()
	defer u.mu.Unlock()

	if u.install == nil {
		u.install = currentInstallation()
	}
	if u.install == nil || u.staged != "" {
		return u.status(), nil
	}
	ctx, cancel := context.WithTimeout(u.ctx, 12*time.Second)
	defer cancel()
	resp, err := u.get(ctx, latestRelease, "application/vnd.github+json")
	if err != nil {
		return u.status(), err
	}
	defer resp.Body.Close()

	var rel release
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&rel); err != nil {
		return u.status(), fmt.Errorf("read GitHub release: %w", err)
	}
	next, err := selectCandidate(rel, u.install.version)
	if err != nil {
		return u.status(), err
	}
	u.available = next
	return u.status(), nil
}

func (u *Updater) Prepare(version string) (Status, error) {
	u.mu.Lock()
	defer u.mu.Unlock()

	if u.install == nil || u.available == nil || u.available.version != version {
		return u.status(), errors.New("check for updates before downloading")
	}
	if u.staged != "" {
		return u.status(), nil
	}
	ctx, cancel := context.WithTimeout(u.ctx, 5*time.Minute)
	defer cancel()
	temp, err := os.MkdirTemp("", "shoko-update-")
	if err != nil {
		return u.status(), err
	}
	defer os.RemoveAll(temp)
	image, err := os.CreateTemp(temp, "*.dmg")
	if err != nil {
		return u.status(), err
	}
	err = u.download(ctx, image, u.available.asset)
	closeErr := image.Close()
	if err != nil || closeErr != nil {
		return u.status(), errors.Join(err, closeErr)
	}
	u.staged, err = u.install.stage(ctx, image.Name(), temp, version)
	return u.status(), err
}

func (u *Updater) Install() error {
	u.mu.Lock()
	defer u.mu.Unlock()

	if u.staged == "" {
		return errors.New("download the update before installing")
	}
	replaced, err := u.install.replaceAndRestart(u.staged, u.available.version)
	if replaced {
		// Leave the old bundle available to the restart helper or manual recovery.
		u.staged = ""
	}
	return err
}

func (u *Updater) Close() {
	u.cancel()
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.staged != "" {
		_ = os.RemoveAll(u.staged)
		u.staged = ""
	}
}

func (u *Updater) status() Status {
	status := Status{Supported: u.install != nil, Ready: u.staged != ""}
	if u.install != nil {
		status.CurrentVersion = u.install.version
	}
	if u.available != nil {
		status.AvailableVersion = u.available.version
		status.ReleaseURL = repository + "/releases/tag/v" + u.available.version
	}
	return status
}

func selectCandidate(rel release, installed string) (*candidate, error) {
	version, tagged := strings.CutPrefix(rel.Tag, "v")
	if !tagged || rel.Draft || rel.Prerelease || !newerVersion(version, installed) {
		return nil, nil
	}
	filename := "Shoko-" + version + "-macOS-universal.dmg"
	expectedURL := repository + "/releases/download/" + rel.Tag + "/" + filename
	for _, file := range rel.Assets {
		digest, sha := strings.CutPrefix(file.Digest, "sha256:")
		decoded, err := hex.DecodeString(digest)
		if file.Name == filename && file.State == "uploaded" && file.URL == expectedURL &&
			file.Size > 0 && file.Size <= maxImageSize && sha && err == nil && len(decoded) == sha256.Size {
			return &candidate{version: version, asset: file}, nil
		}
	}
	return nil, fmt.Errorf("Shoko %s has no verifiable macOS installer. Check GitHub Releases.", version)
}

func newerVersion(candidate, current string) bool {
	if !stableVersion.MatchString(candidate) || !stableVersion.MatchString(current) {
		return false
	}
	old := strings.Split(current, ".")
	for i, part := range strings.Split(candidate, ".") {
		if len(part) != len(old[i]) {
			return len(part) > len(old[i])
		}
		if part != old[i] {
			return part > old[i]
		}
	}
	return false
}

func (u *Updater) get(ctx context.Context, url, accept string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", "Shoko-Updater")
	resp, err := u.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("connect to GitHub Releases: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("GitHub Releases returned HTTP %d", resp.StatusCode)
	}
	return resp, nil
}

func (u *Updater) download(ctx context.Context, dest io.Writer, file asset) error {
	resp, err := u.get(ctx, file.URL, "application/octet-stream")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	hash := sha256.New()
	size, err := io.Copy(io.MultiWriter(dest, hash), io.LimitReader(resp.Body, file.Size+1))
	if err != nil {
		return fmt.Errorf("download update: %w", err)
	}
	if size != file.Size || !strings.EqualFold("sha256:"+hex.EncodeToString(hash.Sum(nil)), file.Digest) {
		return errors.New("the downloaded installer failed its SHA-256 verification")
	}
	return nil
}
