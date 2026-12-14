//go:build !darwin

package updater

import (
	"context"
	"errors"
)

type installation struct {
	version string
}

func currentInstallation() *installation { return nil }

func (*installation) stage(context.Context, string, string, string) (string, error) {
	return "", errors.New("automatic updates are only available on macOS")
}

func (*installation) replaceAndRestart(string, string) (bool, error) {
	return false, errors.New("automatic updates are only available on macOS")
}
