package updater

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestSelectCandidate(t *testing.T) {
	const version = "1.10.0"
	const name = "Shoko-" + version + "-macOS-universal.dmg"
	valid := release{
		Tag: "v" + version,
		Assets: []asset{{
			Name: name, State: "uploaded", Size: 42,
			URL:    repository + "/releases/download/v" + version + "/" + name,
			Digest: "sha256:" + strings.Repeat("a", 64),
		}},
	}
	got, err := selectCandidate(valid, "1.9.0")
	if err != nil || got == nil || got.version != version {
		t.Fatalf("candidate = %v, error = %v", got, err)
	}
	for _, installed := range []string{version, "2.0.0"} {
		if got, err := selectCandidate(valid, installed); got != nil || err != nil {
			t.Fatalf("offered a non-upgrade from %s: %v, %v", installed, got, err)
		}
	}
	prerelease := valid
	prerelease.Prerelease = true
	if got, err := selectCandidate(prerelease, "1.9.0"); got != nil || err != nil {
		t.Fatalf("offered a prerelease: %v, %v", got, err)
	}
	for _, change := range []func(*asset){
		func(a *asset) { a.Digest = "" },
		func(a *asset) { a.Size = maxImageSize + 1 },
		func(a *asset) { a.URL = "https://example.org/" + name },
	} {
		invalid := valid
		file := valid.Assets[0]
		change(&file)
		invalid.Assets = []asset{file}
		if got, err := selectCandidate(invalid, "1.9.0"); got != nil || err == nil {
			t.Fatalf("accepted invalid asset: %+v", file)
		}
	}
}

func TestDownloadIntegrity(t *testing.T) {
	content := "fixture DMG contents"
	u := New()
	defer u.Close()
	u.client.Transport = testTransport(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(content))}, nil
	})
	file := asset{
		URL: repository, Size: int64(len(content)),
		Digest: fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(content))),
	}
	var out bytes.Buffer
	if err := u.download(context.Background(), &out, file); err != nil || out.String() != content {
		t.Fatalf("valid download: %v, %q", err, out.String())
	}
	badDigest := file
	badDigest.Digest = "sha256:" + strings.Repeat("0", 64)
	badSize := file
	badSize.Size--
	for _, invalid := range []asset{badDigest, badSize} {
		if err := u.download(context.Background(), io.Discard, invalid); err == nil {
			t.Fatalf("accepted an invalid download: %+v", invalid)
		}
	}
}

type testTransport func(*http.Request) (*http.Response, error)

func (send testTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return send(req)
}
